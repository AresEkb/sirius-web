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
import { HandleType, Node } from '@xyflow/react';
import { GQLNodeDescription } from '../graphql/query/nodeDescriptionFragment.types';
import { GQLNodeLayoutData, GQLHandleLayoutData } from '../graphql/subscription/diagramFragment.types';
import { NodeData } from '../renderer/DiagramRenderer.types';
import { ConnectionHandle } from '../renderer/handles/ConnectionHandles.types';

/** First-match indexes are owned by one synchronous conversion, never a model snapshot. */
export const indexConversionLayout = <T extends { id: string }>(entries: readonly T[]): Map<string, T> => {
  const byId = new Map<string, T>();
  for (const entry of entries) if (!byId.has(entry.id)) byId.set(entry.id, entry);
  return byId;
};
export const indexConversionHandleLayouts = (entries: GQLNodeLayoutData[]) => {
  const byId = new Map<string, GQLHandleLayoutData[]>(),
    copied = new Set<string>();
  for (const entry of entries) {
    const id = entry.id;
    if (!byId.has(id)) byId.set(id, entry.handleLayoutData);
    else {
      let handles = byId.get(id)!;
      if (!copied.has(id)) {
        handles = handles.slice();
        byId.set(id, handles);
        copied.add(id);
      }
      for (const handle of entry.handleLayoutData) handles.push(handle);
    }
  }
  return byId;
};
export const createConversionDescriptionLookup = () => {
  const indexes = new WeakMap<GQLNodeDescription[], Map<string, GQLNodeDescription[]>>();
  const index = (descriptions: GQLNodeDescription[]) => {
    let byId = indexes.get(descriptions);
    if (!byId) {
      byId = new Map();
      for (const description of descriptions) {
        const id = description.id;
        let matches = byId.get(id);
        if (!matches) byId.set(id, (matches = []));
        matches.push(description);
      }
      indexes.set(descriptions, byId);
    }
    return byId;
  };
  return {
    first: (descriptions: GQLNodeDescription[], id: string) => index(descriptions).get(id)?.[0],
    expand: (descriptions: GQLNodeDescription[], ids: string[]) =>
      ids.flatMap((id) => index(descriptions).get(id) ?? []),
  };
};
export const createConvertedNodeLookup = () => {
  const indexes = new WeakMap<Node[], { length: number; byId: Map<string, { node: Node; order: number }[]> }>();
  return (nodes: Node[], ids: ReadonlySet<string>): Node[] => {
    if (!ids.size) return [];
    let index = indexes.get(nodes);
    if (!index || index.length > nodes.length) {
      index = { length: 0, byId: new Map() };
      indexes.set(nodes, index);
    }
    for (; index.length < nodes.length; index.length++) {
      const node = nodes[index.length]!;
      let entries = index.byId.get(node.id);
      if (!entries) index.byId.set(node.id, (entries = []));
      entries.push({ node, order: index.length });
    }
    const entries: { node: Node; order: number }[] = [];
    for (const id of ids) for (const entry of index.byId.get(id) ?? []) entries.push(entry);
    entries.sort((a, b) => a.order - b.order);
    return entries.map((entry) => entry.node);
  };
};
export const createUnusedConversionHandleSelector = (usedHandles: Set<string | null | undefined>) => {
  type Queue = { handles: ConnectionHandle[]; index: number };
  const byNode = new WeakMap<Node<NodeData>, Record<HandleType, Queue>>();
  return (node: Node<NodeData> | undefined, type: HandleType): ConnectionHandle | undefined => {
    if (!node) return;
    if (node.data.connectionHandles.length <= 2)
      return node.data.connectionHandles.find((handle) => handle.type === type && !usedHandles.has(handle.id));
    let queues = byNode.get(node);
    if (!queues) {
      queues = { source: { handles: [], index: 0 }, target: { handles: [], index: 0 } };
      for (const handle of node.data.connectionHandles) queues[handle.type]?.handles.push(handle);
      byNode.set(node, queues);
    }
    const queue = queues[type];
    // Reserve only after both endpoints were found, so missing opposites do not consume handles.
    while (queue.index < queue.handles.length && usedHandles.has(queue.handles[queue.index]!.id)) queue.index++;
    return queue.handles[queue.index];
  };
};
