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
import { InternalNode, Node, ReactFlowState } from '@xyflow/react';
import { NodeData } from '../../DiagramRenderer.types';
export const createEdgeMeasurementSelector = (ids: ReadonlySet<string>) => {
  // One reusable scalar buffer per mounted selector, not one large array per notification.
  const values: unknown[] = [];
  const handleTypes = ['source', 'target'] as const;
  let index = 0;
  let changed = false;
  let snapshot: Map<string, InternalNode<Node<NodeData>>> | undefined;
  const record = (value: unknown) => {
    if (!Object.is(value, values[index])) changed = true;
    values[index++] = value;
  };
  return (flow: ReactFlowState) => {
    const previousLength = values.length;
    index = 0;
    changed = false;
    for (const id of ids) {
      const node = flow.nodeLookup.get(id);
      record(node?.width);
      record(node?.height);
      record(node?.internals.positionAbsolute?.x);
      record(node?.internals.positionAbsolute?.y);
      for (const type of handleTypes) {
        const handles = node?.internals.handleBounds?.[type];
        record(handles?.length);
        if (handles)
          for (const handle of handles) {
            record(handle.id);
            record(handle.nodeId);
            record(handle.type);
            record(handle.position);
            record(handle.x);
            record(handle.y);
            record(handle.width);
            record(handle.height);
          }
      }
    }
    values.length = index;
    if (!snapshot || changed || previousLength !== index)
      snapshot = new Map(flow.nodeLookup) as Map<string, InternalNode<Node<NodeData>>>;
    return snapshot;
  };
};
