/*******************************************************************************
 * Copyright (c) 2026 Obeo.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Obeo - initial API and implementation
 *******************************************************************************/
import { Node, Position, HandleType } from '@xyflow/react';
import { NodeData } from '../DiagramRenderer.types';
import { ConnectionHandle } from './ConnectionHandles.types';
export const createHandlePositionUpdateBatch = () => {
  type Record = {
    first: Map<ConnectionHandle['id'], ConnectionHandle> | null;
    typed: Map<ConnectionHandle['id'], Map<HandleType, ConnectionHandle[]>> | null;
    handles: ConnectionHandle[] | null;
  };
  const records = new WeakMap<Node<NodeData>, Record>();
  const recordFor = (node: Node<NodeData>): Record => {
    let record = records.get(node);
    if (record) return record;
    if (node.data.connectionHandles.length <= 2) {
      record = { first: null, typed: null, handles: null };
      records.set(node, record);
      return record;
    }
    const first = new Map<ConnectionHandle['id'], ConnectionHandle>();
    const typed = new Map<ConnectionHandle['id'], Map<HandleType, ConnectionHandle[]>>();
    for (const handle of node.data.connectionHandles) {
      const { id, type } = handle;
      if (!first.has(id)) first.set(id, handle);
      let types = typed.get(id);
      if (!types) typed.set(id, (types = new Map()));
      let matches = types.get(type);
      if (!matches) types.set(type, (matches = []));
      matches.push(handle);
    }
    record = { first, typed, handles: null };
    records.set(node, record);
    return record;
  };
  return {
    get: (node: Node<NodeData>, id: string) => {
      // Ordinary chains have at most an incoming and an outgoing handle.
      // Keep their no-change layout path free of per-node index allocations.
      if (node.data.connectionHandles.length <= 2)
        return node.data.connectionHandles.find((handle) => handle.id === id);
      return recordFor(node).first!.get(id);
    },
    update: (node: Node<NodeData>, position: Position, id: string, type: HandleType) => {
      const record = recordFor(node);
      if (!record.handles) record.handles = node.data.connectionHandles.slice();
      if (record.typed) {
        for (const handle of record.typed.get(id)?.get(type) ?? []) {
          if (!handle.XYPosition) handle.position = position;
        }
      } else {
        for (const handle of record.handles) {
          if (handle.id === id && handle.type === type && !handle.XYPosition) handle.position = position;
        }
      }
      return record.handles;
    },
  };
};
