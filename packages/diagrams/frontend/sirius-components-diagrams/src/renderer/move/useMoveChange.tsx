/*******************************************************************************
 * Copyright (c) 2023, 2026 Obeo.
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
import { Node, NodeChange, NodePositionChange } from '@xyflow/react';
import { useCallback } from 'react';
import { useStore } from '../../representation/useStore';
import { NodeData } from '../DiagramRenderer.types';
import { UseMoveChangeValue } from './useMoveChange.types';

// A batch owns its first-ID index and its memoized undraggable host lookup.
const createMoveNodeLookup = (nodes: Node<NodeData>[]) => {
  const byId = new Map<string, Node<NodeData>>();
  for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node);
  const hosts = new Map<Node<NodeData>, Node<NodeData> | null>();
  const host = (node: Node<NodeData>): Node<NodeData> => {
    const trail: Node<NodeData>[] = [];
    let current = node;
    while (!hosts.has(current)) {
      hosts.set(current, null);
      trail.push(current);
      const parent = current.parentId === undefined ? undefined : byId.get(current.parentId);
      if (!parent || parent.data.areChildNodesDraggable !== false) {
        hosts.set(current, current);
        break;
      }
      current = parent;
    }
    const target = hosts.get(current);
    if (!target) throw new Error('Cyclic diagram containment at node ' + current.id);
    for (const visited of trail) hosts.set(visited, target);
    return target;
  };
  return { byId, host };
};

const isMove = (change: NodeChange<Node<NodeData>>): change is NodePositionChange =>
  change.type === 'position' && typeof change.dragging === 'boolean';

export const useMoveChange = (): UseMoveChangeValue => {
  const { getNodes } = useStore();

  const transformUndraggableListNodeChanges = useCallback(
    (changes: NodeChange<Node<NodeData>>[]): NodeChange<Node<NodeData>>[] => {
      let nodes: Node<NodeData>[] | undefined;
      let lookup: ReturnType<typeof createMoveNodeLookup> | undefined;
      return changes.map((change) => {
        if (isMove(change)) {
          nodes ??= getNodes();
          const movedNode =
            changes.length === 1
              ? nodes.find((node) => node.id === change.id)
              : (lookup ??= createMoveNodeLookup(nodes)).byId.get(change.id);
          if (movedNode?.parentId && !movedNode.data.isBorderNode && change.position) {
            lookup ??= createMoveNodeLookup(nodes);
            const parent = lookup.byId.get(movedNode.parentId);
            if (parent?.data.areChildNodesDraggable === false) {
              if (change.dragging) {
                const target = lookup.host(movedNode);
                change.id = target.id;
                change.position.x = target.position.x + (change.position.x - movedNode.position.x);
                change.position.y = target.position.y + (change.position.y - movedNode.position.y);
              } else change.position = undefined;
            }
          }
          if (movedNode?.data.pinned) {
            change.position = undefined; // canceled move if node is pinned
          }
        }
        return change;
      });
    },
    [getNodes]
  );

  const applyMoveChange = (changes: NodeChange<Node<NodeData>>[], nodes: Node<NodeData>[]): Node<NodeData>[] => {
    let lookup: ReturnType<typeof createMoveNodeLookup> | undefined;
    changes.forEach((change) => {
      if (isMove(change)) {
        const movedNode =
          changes.length === 1
            ? nodes.find((node) => node.id === change.id)
            : (lookup ??= createMoveNodeLookup(nodes)).byId.get(change.id);
        if (movedNode) {
          movedNode.zIndex = 1;
          movedNode.data.movedByUser = true;
        }
      }
    });
    return nodes;
  };

  return { transformUndraggableListNodeChanges, applyMoveChange };
};
