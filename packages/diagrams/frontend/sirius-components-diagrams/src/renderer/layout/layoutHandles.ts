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
import { Edge, InternalNode, Node, Position, XYPosition } from '@xyflow/react';
import { EdgeLookup, NodeLookup } from '@xyflow/system';
import { GQLDiagramDescription } from '../../representation/DiagramRepresentation.types';
import { EdgeData, NodeData } from '../DiagramRenderer.types';
import { getEdgeParameters, getNodeCenter } from '../edge/EdgeLayout';
import { createHandlePositionUpdateBatch } from '../handles/handlePositionUpdateBatch';
import { ConnectionHandle } from '../handles/ConnectionHandles.types';
import { getEdgeAnchorNodePosition } from '../handles/useHandleChange';
import { isEdgeAnchorNode } from '../node/EdgeAnchorNode.types';
import { evaluateAbsolutePosition } from '../node/NodeUtils';
import { RawDiagram } from './layout.types';
import {
  computeBorderNodeXYPositionFromBorderNodePosition,
  convertBorderNodePositionToPosition,
  convertPositionToBorderNodePosition,
  getBorderNodeParentIfExist,
} from './layoutBorderNodes';

const isOverlap = (
  point: XYPosition,
  node: Node<NodeData>,
  nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>
): boolean => {
  const { width, height } = node;
  const positionAbsolute: XYPosition = evaluateAbsolutePosition(node, nodeLookup);
  return (
    point.x >= positionAbsolute.x &&
    point.x <= positionAbsolute.x + (width ?? 0) &&
    point.y >= positionAbsolute.y &&
    point.y <= positionAbsolute.y + (height ?? 0)
  );
};

const layoutHandleIndex = (diagram: RawDiagram, nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>) => {
  const nodesById = new Map<string, Node<NodeData>>();
  const ownedHandles = new Set<string>();
  for (const node of diagram.nodes) {
    if (!nodesById.has(node.id)) nodesById.set(node.id, node);
    for (const handle of node.data.connectionHandles) if (handle.id) ownedHandles.add(handle.id);
  }
  const otherEnds = new Map<string, Node<NodeData>>();
  for (const edge of diagram.edges) {
    if (!edge.source || !edge.target || !edge.sourceHandle || !edge.targetHandle) continue;
    const target = nodesById.get(edge.target);
    const source = nodesById.get(edge.source);
    if (target && ownedHandles.has(edge.sourceHandle)) otherEnds.set(edge.sourceHandle, target);
    if (source && ownedHandles.has(edge.targetHandle)) otherEnds.set(edge.targetHandle, source);
  }
  // Converted nodes may not have measured internals yet. Resolve their ancestry
  // once per pass, iteratively, using the same parent-first arithmetic as the canvas.
  const absolutePositions = new Map<string, XYPosition | null>();
  const resolvePosition = (node: Node<NodeData>): XYPosition => {
    const trail: Node<NodeData>[] = [];
    let current: Node<NodeData> | undefined = node;
    while (current) {
      const known = absolutePositions.get(current.id);
      if (known !== void 0) {
        if (known === null) throw new Error('Cyclic diagram containment at node ' + current.id);
        break;
      }
      absolutePositions.set(current.id, null);
      trail.push(current);
      current = current.parentId ? nodeLookup.get(current.parentId) : void 0;
    }
    let parentPosition = current ? absolutePositions.get(current.id) : null;
    while (trail.length) {
      const child = trail.pop()!;
      const position = { x: child.position?.x ?? 0, y: child.position?.y ?? 0 };
      if (parentPosition) {
        position.x = parentPosition.x + position.x;
        position.y = parentPosition.y + position.y;
      }
      absolutePositions.set(child.id, position);
      parentPosition = position;
    }
    return absolutePositions.get(node.id)!;
  };
  const centers = new Map<string, XYPosition>();
  for (const node of diagram.nodes) {
    const current = nodeLookup.get(node.id);
    if (!current) continue;
    if (current.internals || !current.parentId) {
      centers.set(node.id, getNodeCenter(current, nodeLookup));
      continue;
    }
    const position = resolvePosition(current);
    centers.set(node.id, { x: position.x + (current.width ?? 0) / 2, y: position.y + (current.height ?? 0) / 2 });
  }
  const centerFor = (id: string) => centers.get(otherEnds.get(id)?.id ?? '');
  const sides = new Set(Object.values(Position));
  const updated = new Map<string, ConnectionHandle[]>();
  // A node can be the other end of many handles; rank its handles just once.
  for (const node of otherEnds.values()) {
    if (updated.has(node.id)) continue;
    const groups = new Map<Position, { count: number; ids: Map<string, number>; coordinates: number[] }>();
    for (const handle of node.data.connectionHandles) {
      if (!handle.id || handle.hidden || !sides.has(handle.position)) continue;
      let group = groups.get(handle.position);
      if (!group) {
        group = { count: 0, ids: new Map(), coordinates: [] };
        groups.set(handle.position, group);
      }
      group.count++;
      group.ids.set(handle.id, (group.ids.get(handle.id) ?? 0) + 1);
      const center = centerFor(handle.id);
      if (center) {
        const coordinate =
          handle.position === Position.Top || handle.position === Position.Bottom ? center.x : center.y;
        if (!Number.isNaN(coordinate)) group.coordinates.push(coordinate);
      }
    }
    for (const group of groups.values()) group.coordinates.sort((a, b) => a - b);
    const handles = node.data.connectionHandles.map((handle) => {
      if (!handle.id || !sides.has(handle.position)) return handle;
      const center = centerFor(handle.id);
      const group = groups.get(handle.position);
      let index = 0;
      if (center && group) {
        const coordinate =
          handle.position === Position.Top || handle.position === Position.Bottom ? center.x : center.y;
        let low = 0;
        let high = group.coordinates.length;
        while (low < high) {
          const middle = Math.floor((low + high) / 2);
          if (group.coordinates[middle]! < coordinate) low = middle + 1;
          else high = middle;
        }
        // Equal IDs are excluded entirely; missing centers count as not less.
        index = 2 * low - group.count + (group.ids.get(handle.id) ?? 0);
      }
      handle.index = index;
      return handle;
    });
    updated.set(node.id, handles);
  }
  diagram.nodes = diagram.nodes.map((node) => {
    const handles = updated.get(node.id);
    if (handles) node.data = { ...node.data, connectionHandles: handles };
    return node;
  });
};
const layoutHandlePosition = (
  diagram: RawDiagram,
  diagramDescription: GQLDiagramDescription,
  nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>,
  edgeLookup: EdgeLookup<Edge<EdgeData>>
) => {
  const handles = createHandlePositionUpdateBatch();
  let indicesById: Map<string, number[]> | undefined;
  diagram.edges
    .filter((edge) => !edge.hidden)
    .forEach((edge) => {
      const { source: sourceEdgeNode, target: targetEdgeNode, sourceHandle, targetHandle } = edge;
      const sourceNode = nodeLookup.get(sourceEdgeNode);
      const targetNode = nodeLookup.get(targetEdgeNode);
      if (sourceNode && targetNode && sourceHandle && targetHandle) {
        const sourceReferenceNode = getBorderNodeParentIfExist(sourceNode, nodeLookup);
        const targetReferenceNode = getBorderNodeParentIfExist(targetNode, nodeLookup);
        let { sourcePosition, targetPosition } = getEdgeParameters(
          sourceReferenceNode,
          targetReferenceNode,
          nodeLookup,
          diagramDescription.arrangeLayoutDirection,
          edge.data?.bendingPoints ?? []
        );

        const nodeSourceConnectionHandle = handles.get(sourceNode, sourceHandle);
        const nodeTargetConnectionHandle = handles.get(targetNode, targetHandle);

        if (isEdgeAnchorNode(sourceNode)) {
          const otherEndNode = nodeLookup.get(sourceNode.data.sourceTargetNodeId);
          const baseEdge = edgeLookup.get(sourceNode.data.sourceTargetEdgeId);
          if (otherEndNode && baseEdge) {
            sourcePosition = getEdgeAnchorNodePosition(sourcePosition, sourceNode, baseEdge, otherEndNode);
          }
        } else if (isEdgeAnchorNode(targetNode)) {
          const otherEndNode = nodeLookup.get(targetNode.data.sourceTargetNodeId);
          const baseEdge = edgeLookup.get(targetNode.data.sourceTargetEdgeId);
          if (otherEndNode && baseEdge) {
            targetPosition = getEdgeAnchorNodePosition(sourcePosition, targetNode, baseEdge, otherEndNode);
          }
        }

        if (
          nodeSourceConnectionHandle?.position !== sourcePosition ||
          nodeTargetConnectionHandle?.position !== targetPosition
        ) {
          const sourceConnectionHandles = handles.update(sourceNode, sourcePosition, sourceHandle, 'source');
          const targetConnectionHandles = handles.update(targetNode, targetPosition, targetHandle, 'target');

          if (!indicesById) {
            indicesById = new Map();
            for (let index = 0; index < diagram.nodes.length; index++) {
              const id = diagram.nodes[index]!.id;
              let indices = indicesById.get(id);
              if (!indices) indicesById.set(id, (indices = []));
              indices.push(index);
            }
            diagram.nodes = diagram.nodes.slice();
          }
          const nodeArray = diagram.nodes;
          const sources = indicesById.get(edge.source) ?? [];
          const targets = edge.target === edge.source ? [] : indicesById.get(edge.target) ?? [];
          let sourceIndex = 0,
            targetIndex = 0;
          while (sourceIndex < sources.length || targetIndex < targets.length) {
            const index =
              (sources[sourceIndex] ?? Infinity) < (targets[targetIndex] ?? Infinity)
                ? sources[sourceIndex++]!
                : targets[targetIndex++]!;
            const node = nodeArray[index]!;
            if (edge.source && edge.target) {
              if (edge.source === node.id) {
                if (node.data.isBorderNode) {
                  if (!node.data.movedByUser) {
                    const newBorderNodePosition = convertPositionToBorderNodePosition(sourcePosition);
                    const newXYPosition =
                      node.data.borderNodePosition === newBorderNodePosition
                        ? null
                        : computeBorderNodeXYPositionFromBorderNodePosition(
                            node,
                            nodeArray,
                            nodeArray.slice(0, index),
                            newBorderNodePosition,
                            nodeLookup
                          );
                    if (newXYPosition) {
                      node.position = newXYPosition;
                    }
                    node.data = {
                      ...node.data,
                      borderNodePosition: newBorderNodePosition,
                      connectionHandles: sourceConnectionHandles,
                    };
                  } else {
                    const borderNodeConnectionHandles = handles.update(
                      sourceNode,
                      convertBorderNodePositionToPosition(node.data.borderNodePosition),
                      sourceHandle,
                      'source'
                    );
                    node.data = { ...node.data, connectionHandles: borderNodeConnectionHandles };
                  }
                } else {
                  node.data = { ...node.data, connectionHandles: sourceConnectionHandles };
                }
              }

              if (edge.target === node.id) {
                if (node.data.isBorderNode) {
                  if (!node.data.movedByUser) {
                    const newBorderNodePosition = convertPositionToBorderNodePosition(targetPosition);
                    const newXYPosition =
                      node.data.borderNodePosition === newBorderNodePosition
                        ? null
                        : computeBorderNodeXYPositionFromBorderNodePosition(
                            node,
                            nodeArray,
                            nodeArray.slice(0, index),
                            newBorderNodePosition,
                            nodeLookup
                          );
                    if (newXYPosition) {
                      node.position = newXYPosition;
                    }
                    node.data = {
                      ...node.data,
                      borderNodePosition: newBorderNodePosition,
                      connectionHandles: targetConnectionHandles,
                    };
                  } else {
                    const borderNodeConnectionHandles = handles.update(
                      targetNode,
                      convertBorderNodePositionToPosition(node.data.borderNodePosition),
                      targetHandle,
                      'target'
                    );
                    node.data = { ...node.data, connectionHandles: borderNodeConnectionHandles };
                  }
                } else {
                  node.data = { ...node.data, connectionHandles: targetConnectionHandles };
                }
              }
            }
          }
        }
      }
    });
};

const resetEdgePathWhenOverlapping = (diagram: RawDiagram, nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>) => {
  diagram.edges.map((edge) => {
    const { source: sourceEdgeNode, target: targetEdgeNode } = edge;
    const sourceNode = nodeLookup.get(sourceEdgeNode);
    const targetNode = nodeLookup.get(targetEdgeNode);
    if (targetNode && sourceNode && (edge.data?.bendingPoints?.length ?? 0) > 0) {
      if (
        edge.data?.bendingPoints?.some((point) => isOverlap(point, targetNode, nodeLookup)) ||
        edge.data?.bendingPoints?.some((point) => isOverlap(point, sourceNode, nodeLookup))
      ) {
        edge.data.bendingPoints = [];
      }
    }
    return edge;
  });
};

export const layoutHandles = (
  diagram: RawDiagram,
  diagramDescription: GQLDiagramDescription,
  nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>,
  edgeLookup: EdgeLookup<Edge<EdgeData>>
) => {
  resetEdgePathWhenOverlapping(diagram, nodeLookup);
  layoutHandlePosition(diagram, diagramDescription, nodeLookup, edgeLookup);
  layoutHandleIndex(diagram, nodeLookup);
};
