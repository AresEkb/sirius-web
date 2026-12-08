/*******************************************************************************
 * Copyright (c) 2025, 2026 Obeo.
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
import { Edge, EdgeChange, Node, useStoreApi } from '@xyflow/react';
import { useStore } from '../../representation/useStore';
import { EdgeData, NodeData } from '../DiagramRenderer.types';
import { UseSelectEdgeChangeValue } from './useSelectEdgeChange.types';

export const useSelectEdgeChange = (): UseSelectEdgeChangeValue => {
  const reactFlowStore = useStoreApi<Node<NodeData>, Edge<EdgeData>>();
  const { setNodes, setEdges } = useStore();
  const onEdgeSelectedChange = (changes: EdgeChange<Edge<EdgeData>>[]) => {
    const { edgeLookup, nodeLookup } = reactFlowStore.getState();
    const firstChangeById = new Map<string, EdgeChange<Edge<EdgeData>>>();
    const selected = new Set<string>(),
      unselected = new Set<string>();
    for (const change of changes) {
      if ('id' in change && !firstChangeById.has(change.id)) firstChangeById.set(change.id, change);
      if (change.type === 'select') (change.selected ? selected : unselected).add(change.id);
    }
    const incidentChanges = new Map<string, Map<string, EdgeChange<Edge<EdgeData>>>>();
    for (const id of new Set([...selected, ...unselected])) {
      const edge = edgeLookup.get(id);
      if (!edge || !nodeLookup.has(edge.source) || !nodeLookup.has(edge.target)) continue;
      for (const nodeId of [edge.source, edge.target]) {
        let byEdge = incidentChanges.get(nodeId);
        if (!byEdge) incidentChanges.set(nodeId, (byEdge = new Map()));
        byEdge.set(id, firstChangeById.get(id)!);
      }
    }
    setNodes((previousNodes) => {
      let changed = false;
      const updated = previousNodes.map((node) => {
        const byEdge = incidentChanges.get(node.id);
        if (!byEdge) return node;
        let handlesChanged = false;
        const connectionHandles = node.data.connectionHandles.map((handle) => {
          const change = byEdge.get(handle.edgeId);
          if (!change) return handle;
          const isHidden = !(change.type === 'select' && change.selected);
          if (handle.isHidden === isHidden) return handle;
          handlesChanged = true;
          return { ...handle, isHidden };
        });
        if (!handlesChanged) return node;
        changed = true;
        return { ...node, data: { ...node.data, connectionHandles } };
      });
      return changed ? updated : previousNodes;
    });
    setEdges((previousEdges) => {
      let changed = false;
      const updated = previousEdges.map((edge) => {
        const value = selected.has(edge.id) ? true : unselected.has(edge.id) ? false : null;
        if (value === null || (edge.selected === value && edge.reconnectable === value)) return edge;
        changed = true;
        return { ...edge, selected: value, reconnectable: value };
      });
      return changed ? updated : previousEdges;
    });
  };

  return { onEdgeSelectedChange };
};
