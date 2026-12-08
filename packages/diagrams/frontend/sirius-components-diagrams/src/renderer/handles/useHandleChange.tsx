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
import { Edge, Node, NodeChange, Position, getConnectedEdges, useStoreApi } from '@xyflow/react';
import { useCallback } from 'react';
import { useDiagramDescription } from '../../contexts/useDiagramDescription';
import { createHandlePositionUpdateBatch } from './handlePositionUpdateBatch';
import { useStore } from '../../representation/useStore';
import { BorderNodePosition, EdgeData, NodeData } from '../DiagramRenderer.types';
import { getEdgeParameters, getEdgeParametersWhileMoving, getHandlePositionFromNodeAndPath } from '../edge/EdgeLayout';
import {
  computeBorderNodeXYPositionFromBorderNodePosition,
  convertPositionToBorderNodePosition,
  getBorderNodeParentIfExist,
} from '../layout/layoutBorderNodes';
import { EdgeAnchorNodeData, isEdgeAnchorNode } from '../node/EdgeAnchorNode.types';
import { isMoving } from '../node/nodeChangePredicates';
import { DiagramNodeType } from '../node/NodeTypes.types';
import { ConnectionHandle } from './ConnectionHandles.types';
import { UseHandleChangeValue } from './useHandleChange.types';

export const getEdgeAnchorNodePosition = (
  position: Position,
  edgeAnchorNode: Node<EdgeAnchorNodeData>,
  baseEdge: Edge<EdgeData> | undefined,
  movingNode: Node<NodeData>
): Position => {
  if (baseEdge && baseEdge.data && baseEdge.data.edgePath) {
    var svgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svgPath.setAttribute('d', baseEdge.data.edgePath);
    const pathLength = svgPath.getTotalLength();
    let points = svgPath.getPointAtLength(pathLength * 0.5);
    if (edgeAnchorNode.data.isLayouted && edgeAnchorNode.data.positionRatio) {
      points = svgPath.getPointAtLength(pathLength * edgeAnchorNode.data.positionRatio);
    }
    return getHandlePositionFromNodeAndPath(baseEdge.data.edgePath, points, movingNode);
  } else {
    return position;
  }
};

export const useHandleChange = (): UseHandleChangeValue => {
  const { getEdges } = useStore();
  const { diagramDescription } = useDiagramDescription();
  const storeApi = useStoreApi<Node<NodeData>, Edge<EdgeData>>();
  const { nodeLookup } = storeApi.getState();
  const applyHandleChange = useCallback(
    (
      changes: NodeChange<Node<NodeData>>[],
      nodes: Node<NodeData, DiagramNodeType>[]
    ): Node<NodeData, DiagramNodeType>[] => {
      const nodeId2ConnectionHandles = new Map<string, ConnectionHandle[]>();
      const borderNodeId2NewPosition = new Map<string, BorderNodePosition>();
      const borderNodeId2ConnectionHandles = new Map<string, ConnectionHandle[]>();
      const handles = createHandlePositionUpdateBatch();
      const movingChanges = changes.filter(isMoving);
      let lastChangeIndex: Map<string, number> | undefined;
      let eligibleById: Map<string, Node<NodeData>> | undefined;
      let firstBorderChild: Map<string | undefined, Node<NodeData>> | undefined;
      let incidentEdges: Map<string, Edge<EdgeData>[]> | undefined;
      if (movingChanges.length > 1) {
        lastChangeIndex = new Map();
        movingChanges.forEach((change, index) => lastChangeIndex!.set(change.id, index));
        if (lastChangeIndex.size > 1) {
          eligibleById = new Map();
          firstBorderChild = new Map();
          for (const node of nodes) {
            if (!node.data.pinned && !eligibleById.has(node.id)) eligibleById.set(node.id, node);
            if (node.data.isBorderNode && !firstBorderChild.has(node.parentId))
              firstBorderChild.set(node.parentId, node);
          }
        }
      }
      const incidentFor = (node: Node<NodeData>) => {
        if (!eligibleById) return getConnectedEdges([node], getEdges());
        if (!incidentEdges) {
          incidentEdges = new Map();
          for (const edge of getEdges()) {
            let outgoing = incidentEdges.get(edge.source);
            if (!outgoing) incidentEdges.set(edge.source, (outgoing = []));
            outgoing.push(edge);
            if (edge.target !== edge.source) {
              let incoming = incidentEdges.get(edge.target);
              if (!incoming) incidentEdges.set(edge.target, (incoming = []));
              incoming.push(edge);
            }
          }
        }
        return incidentEdges.get(node.id) ?? [];
      };
      movingChanges.forEach((nodeDraggingChange, index) => {
        if (lastChangeIndex && lastChangeIndex.get(nodeDraggingChange.id) !== index) return;
        const movingNode = eligibleById
          ? eligibleById.get(nodeDraggingChange.id)
          : nodes.find((node) => nodeDraggingChange.id === node.id && !node.data.pinned);
        if (movingNode) {
          const borderNodeChild = firstBorderChild
            ? firstBorderChild.get(movingNode.id)
            : nodes.find((node) => node.data.isBorderNode && node.parentId === movingNode.id);
          if (borderNodeChild) {
            const connectedEdges = incidentFor(borderNodeChild);
            connectedEdges.forEach((edge) => {
              const { sourceHandle, targetHandle } = edge;
              const sourceNode = nodeLookup.get(edge.source);
              const targetNode = nodeLookup.get(edge.target);
              if (sourceNode && targetNode && sourceHandle && targetHandle && edge.data && edge.data.bendingPoints) {
                const sourceReferenceNode = getBorderNodeParentIfExist(sourceNode, nodeLookup);
                const targetReferenceNode = getBorderNodeParentIfExist(targetNode, nodeLookup);
                let { sourcePosition, targetPosition } = getEdgeParameters(
                  sourceReferenceNode,
                  targetReferenceNode,
                  storeApi.getState().nodeLookup,
                  diagramDescription.arrangeLayoutDirection,
                  edge.data.bendingPoints
                );
                if (sourceNode?.data.isBorderNode && !sourceNode.data.movedByUser) {
                  borderNodeId2ConnectionHandles.set(
                    sourceNode.id,
                    handles.update(sourceNode, sourcePosition, sourceHandle, 'source')
                  );
                  borderNodeId2NewPosition.set(sourceNode.id, convertPositionToBorderNodePosition(sourcePosition));
                }
                if (targetNode?.data.isBorderNode && !targetNode.data.movedByUser) {
                  borderNodeId2ConnectionHandles.set(
                    targetNode.id,
                    handles.update(targetNode, targetPosition, targetHandle, 'target')
                  );
                  borderNodeId2NewPosition.set(targetNode.id, convertPositionToBorderNodePosition(targetPosition));
                }
              }
            });
          }
          const connectedEdges = incidentFor(movingNode);
          connectedEdges.forEach((edge) => {
            const { sourceHandle, targetHandle } = edge;
            const sourceNode = nodeLookup.get(edge.source);
            const targetNode = nodeLookup.get(edge.target);

            if (
              sourceNode &&
              targetNode &&
              sourceHandle &&
              targetHandle &&
              edge.data &&
              edge.data.bendingPoints &&
              edge.data.bendingPoints.length === 0
            ) {
              let { sourcePosition, targetPosition } = getEdgeParametersWhileMoving(
                nodeDraggingChange,
                sourceNode,
                targetNode,
                storeApi.getState().nodeLookup,
                diagramDescription.arrangeLayoutDirection
              );

              if (isEdgeAnchorNode(sourceNode)) {
                const baseEdge = storeApi.getState().edgeLookup.get(sourceNode.data.sourceTargetEdgeId);
                sourcePosition = getEdgeAnchorNodePosition(sourcePosition, sourceNode, baseEdge, movingNode);
              } else if (isEdgeAnchorNode(targetNode)) {
                const baseEdge = storeApi.getState().edgeLookup.get(targetNode.data.sourceTargetEdgeId);
                targetPosition = getEdgeAnchorNodePosition(targetPosition, targetNode, baseEdge, movingNode);
              }

              const sourceConnectionHandles = handles.update(sourceNode, sourcePosition, sourceHandle, 'source');
              const targetConnectionHandles = handles.update(targetNode, targetPosition, targetHandle, 'target');

              nodeId2ConnectionHandles.set(sourceNode.id, sourceConnectionHandles);
              nodeId2ConnectionHandles.set(targetNode.id, targetConnectionHandles);
            }
          });
        }
      });

      const updatedNodes: Node<NodeData, DiagramNodeType>[] = [];
      for (const node of nodes) {
        const connectionHandles = nodeId2ConnectionHandles.get(node.id);
        if (connectionHandles) {
          updatedNodes.push({ ...node, data: { ...node.data, connectionHandles } });
          continue;
        }
        const newBorderNodePosition = borderNodeId2NewPosition.get(node.id);
        if (newBorderNodePosition !== undefined) {
          const position = computeBorderNodeXYPositionFromBorderNodePosition(
            node,
            nodes,
            updatedNodes,
            newBorderNodePosition,
            nodeLookup
          );
          if (position) {
            updatedNodes.push({
              ...node,
              position,
              data: {
                ...node.data,
                connectionHandles: borderNodeId2ConnectionHandles.get(node.id) ?? node.data.connectionHandles,
                borderNodePosition: newBorderNodePosition,
              },
            });
            continue;
          }
        }
        updatedNodes.push(node);
      }
      return updatedNodes;
    },
    [getEdges]
  );

  return { applyHandleChange };
};
