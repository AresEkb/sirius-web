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
import { InternalNode, Node } from '@xyflow/react';
import { Handle } from '@xyflow/system';
import { NodeData } from '../DiagramRenderer.types';
import { ConnectionHandle } from '../handles/ConnectionHandles.types';
export interface NodeHandleLookup {
  measured: ReadonlyMap<string | null | undefined, Handle>;
  saved: ReadonlyMap<string | null | undefined, ConnectionHandle>;
}
export type HandleLookupCache = WeakMap<InternalNode<Node<NodeData>>, NodeHandleLookup>;
/** Measured and canonical handles can mutate; indexes live for one geometry pass only. */
export const getNodeHandleLookup = (node: InternalNode<Node<NodeData>>, cache: HandleLookupCache): NodeHandleLookup => {
  let handles = cache.get(node);
  if (!handles) {
    const measured = new Map<string | null | undefined, Handle>();
    const saved = new Map<string | null | undefined, ConnectionHandle>();
    for (const type of ['source', 'target'] as const)
      for (const handle of node.internals.handleBounds?.[type] ?? [])
        if (!measured.has(handle.id)) measured.set(handle.id, handle);
    for (const handle of node.data.connectionHandles) if (!saved.has(handle.id)) saved.set(handle.id, handle);
    handles = { measured, saved };
    cache.set(node, handles);
  }
  return handles;
};
