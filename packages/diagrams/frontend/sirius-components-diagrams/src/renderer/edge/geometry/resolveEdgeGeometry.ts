/*******************************************************************************
 * Copyright (c) 2024, 2026 Obeo.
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
import { Edge, getSmoothStepPath, InternalNode, Node, Position, XYPosition } from '@xyflow/react';
import { NodeLookup } from '@xyflow/system';
import parse from 'svg-path-parser';
import { EdgeData, NodeData } from '../../DiagramRenderer.types';
import { INodeLayoutHandler } from '../../layout/LayoutEngine.types';
import { evaluateAbsolutePosition } from '../../node/NodeUtils';
import { DiagramNodeType } from '../../node/NodeTypes.types';
import {
  canAlignEdgeHandle,
  resolveFloatingEdgeEndpoints,
  resolveFloatingOrthogonalRoute,
} from '../FloatingEdgeEndpoints';
import { getNodeHandleLookup, HandleLookupCache } from '../nodeHandleLookup';
import { getEdgeEndpointCoordinates, getHandleCoordinatesByPosition } from '../EdgeLayout';
import { EdgeDragData, EdgeGeometryInput, RenderedDiagram } from './edgeGeometry.types';
import { computeEdgeGeometry, getBendingPoints } from './edgeGeometry';

/** Retains DOM handle measurements while resolving current canonical node positions. */
export const createGeometryNodeLookup = (
  nodes: Node<NodeData>[],
  measuredNodes: NodeLookup<InternalNode<Node<NodeData>>>
): NodeLookup<InternalNode<Node<NodeData>>> => {
  const lookup = new Map(measuredNodes);
  nodes.forEach((node) => {
    const measured = lookup.get(node.id);
    if (measured) {
      lookup.set(node.id, { ...measured, ...node });
    }
  });
  nodes.forEach((node) => {
    const internal = lookup.get(node.id);
    if (internal) {
      lookup.set(node.id, {
        ...internal,
        internals: { ...internal.internals, positionAbsolute: evaluateAbsolutePosition(node, lookup) },
      });
    }
  });
  return lookup;
};

const isMultipleOfTwo = (num: number): boolean => {
  return num % 2 === 0;
};

const roundToDecimal = (num: number): number => {
  return Math.round(num * 10) / 10;
};

const isVerticalPosition = (position: Position): boolean => {
  return position === Position.Top || position === Position.Bottom;
};

const isHorizontalPosition = (position: Position): boolean => {
  return position === Position.Left || position === Position.Right;
};

const createSmoothStepBendingPoints = (
  sourceX: number,
  sourceY: number,
  sourcePosition: Position,
  targetX: number,
  targetY: number,
  targetPosition: Position,
  roundCoordinates = true
): XYPosition[] => {
  const bendingPoints: XYPosition[] = [];
  const [smoothEdgePath] = getSmoothStepPath({
    sourceX: roundCoordinates ? roundToDecimal(sourceX) : sourceX,
    sourceY: roundCoordinates ? roundToDecimal(sourceY) : sourceY,
    sourcePosition,
    targetX: roundCoordinates ? roundToDecimal(targetX) : targetX,
    targetY: roundCoordinates ? roundToDecimal(targetY) : targetY,
    targetPosition,
  });

  const quadraticCurvePoints: {
    x: number;
    y: number;
  }[] = smoothEdgePath.includes('NaN') ? [] : parse(smoothEdgePath).filter((segment) => segment.code === 'Q');

  if (quadraticCurvePoints.length > 0) {
    const firstPoint = quadraticCurvePoints[0];
    if (firstPoint) {
      switch (sourcePosition) {
        case Position.Right:
        case Position.Left:
          bendingPoints.push({ x: firstPoint.x, y: sourceY });
          for (let i = 1; i < quadraticCurvePoints.length; i++) {
            const currentPoint = quadraticCurvePoints[i];
            const previousPoint = quadraticCurvePoints[i - 1];
            if (currentPoint && previousPoint) {
              if (isMultipleOfTwo(i)) {
                bendingPoints.push({ x: currentPoint.x, y: previousPoint.y });
              } else {
                bendingPoints.push({ x: previousPoint.x, y: currentPoint.y });
              }
            }
          }
          break;
        case Position.Top:
        case Position.Bottom:
          bendingPoints.push({ x: sourceX, y: firstPoint.y });
          for (let i = 1; i < quadraticCurvePoints.length; i++) {
            const currentPoint = quadraticCurvePoints[i];
            const previousPoint = quadraticCurvePoints[i - 1];
            if (currentPoint && previousPoint) {
              if (isMultipleOfTwo(i)) {
                bendingPoints.push({ x: previousPoint.x, y: currentPoint.y });
              } else {
                bendingPoints.push({ x: currentPoint.x, y: previousPoint.y });
              }
            }
          }
          break;
      }
    }
  }
  return bendingPoints;
};

/** Derived alignment and routing never change canonical handles or bend points. */
export const resolveEdgeGeometryInput = (
  edge: Edge<EdgeData>,
  nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>,
  nodeLayoutHandlers: INodeLayoutHandler<NodeData>[],
  handleLookup: HandleLookupCache = new WeakMap()
): EdgeGeometryInput | null => {
  const sourceNode = nodeLookup.get(edge.source);
  const targetNode = nodeLookup.get(edge.target);
  if (!sourceNode || !targetNode) {
    return null;
  }
  const sourceHandleId = edge.sourceHandle ?? '';
  const targetHandleId = edge.targetHandle ?? '';
  const sourceHandles = getNodeHandleLookup(sourceNode, handleLookup),
    targetHandles = getNodeHandleLookup(targetNode, handleLookup);
  const sourceHandle = sourceHandles.measured.get(sourceHandleId),
    targetHandle = targetHandles.measured.get(targetHandleId);
  if (!sourceHandle || !targetHandle) {
    return null;
  }
  let sourcePosition = sourceHandle.position;
  let targetPosition = targetHandle.position;
  const data = edge.data;
  const sourceLayoutHandler = nodeLayoutHandlers.find((nodeLayoutHandler) =>
    nodeLayoutHandler.canHandle(sourceNode as Node<NodeData, DiagramNodeType>)
  );
  const targetLayoutHandler = nodeLayoutHandlers.find((nodeLayoutHandler) =>
    nodeLayoutHandler.canHandle(targetNode as Node<NodeData, DiagramNodeType>)
  );

  let { x: sourceX, y: sourceY } = getEdgeEndpointCoordinates(
    sourceNode,
    sourcePosition,
    sourceHandleId ?? '',
    edge.markerStart,
    sourceLayoutHandler?.calculateCustomNodeEdgeHandlePosition,
    sourceHandles
  );
  let { x: targetX, y: targetY } = getEdgeEndpointCoordinates(
    targetNode,
    targetPosition,
    targetHandleId ?? '',
    edge.markerEnd,
    targetLayoutHandler?.calculateCustomNodeEdgeHandlePosition,
    targetHandles
  );

  const sourceInput = {
    node: sourceNode,
    handles: sourceHandles,
    handler: sourceLayoutHandler,
    handleId: sourceHandleId,
    handlePoint: getHandleCoordinatesByPosition(
      sourceNode,
      sourcePosition,
      sourceHandleId,
      sourceLayoutHandler?.calculateCustomNodeEdgeHandlePosition,
      sourceHandles
    ),
    position: sourcePosition,
  };
  const targetInput = {
    node: targetNode,
    handles: targetHandles,
    handler: targetLayoutHandler,
    handleId: targetHandleId,
    handlePoint: getHandleCoordinatesByPosition(
      targetNode,
      targetPosition,
      targetHandleId,
      targetLayoutHandler?.calculateCustomNodeEdgeHandlePosition,
      targetHandles
    ),
    position: targetPosition,
  };
  const staleRelativeRoute = data?.relativePositionBendingPoints && sourceNode.data.moving && targetNode.data.moving;
  const generated =
    !staleRelativeRoute && !data?.bendingPoints?.length
      ? resolveFloatingOrthogonalRoute(sourceInput, targetInput, (from, to) =>
          createSmoothStepBendingPoints(
            from.point.x,
            from.point.y,
            from.position,
            to.point.x,
            to.point.y,
            to.position,
            false
          )
        )
      : undefined;
  const floating = staleRelativeRoute
    ? {}
    : generated?.terminals ??
      resolveFloatingEdgeEndpoints(
        sourceInput,
        targetInput,
        'orthogonal',
        data?.bendingPoints ?? [],
        !data?.bendingPoints?.length
      );
  if (floating.source) {
    ({ x: sourceX, y: sourceY } = floating.source.point);
    sourcePosition = floating.source.position;
  }
  if (floating.target) {
    ({ x: targetX, y: targetY } = floating.target.point);
    targetPosition = floating.target.position;
  }
  const shouldAlign =
    !floating.source &&
    !floating.target &&
    !data?.bendingPoints?.length &&
    canAlignEdgeHandle(sourceNode, sourceHandleId, sourceLayoutHandler, sourceHandles) &&
    canAlignEdgeHandle(targetNode, targetHandleId, targetLayoutHandler, targetHandles);

  const rawSource = { x: sourceX, y: sourceY };
  const rawTarget = { x: targetX, y: targetY };
  let alignedX = false;
  let alignedY = false;

  const threshold = 10;
  if (
    shouldAlign &&
    Math.abs(sourceX - targetX) < threshold &&
    isVerticalPosition(sourcePosition) &&
    isVerticalPosition(targetPosition)
  ) {
    const middleX = (sourceX + targetX) / 2;
    sourceX = middleX;
    targetX = middleX;
    alignedX = true;
  }
  if (
    shouldAlign &&
    Math.abs(sourceY - targetY) < threshold &&
    isHorizontalPosition(sourcePosition) &&
    isHorizontalPosition(targetPosition)
  ) {
    const middleY = (sourceY + targetY) / 2;
    sourceY = middleY;
    targetY = middleY;
    alignedY = true;
  }

  let bendingPoints: XYPosition[] = [];
  const customEdge = !alignedX && !alignedY && !!data?.bendingPoints?.length;
  if (customEdge && data?.bendingPoints) {
    if (data.relativePositionBendingPoints?.length && sourceNode.data.moving && targetNode.data.moving) {
      bendingPoints = data.relativePositionBendingPoints.map((relativePositionBendingPoint) => ({
        x: relativePositionBendingPoint.x + sourceX,
        y: relativePositionBendingPoint.y + sourceY,
      }));
    } else {
      bendingPoints = data.bendingPoints.map((bendingPoint) => ({ ...bendingPoint }));
    }
  } else {
    bendingPoints =
      generated?.bendingPoints ??
      createSmoothStepBendingPoints(sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition);
  }

  return {
    edgeId: edge.id,
    source: { x: sourceX, y: sourceY },
    target: { x: targetX, y: targetY },
    sourcePosition,
    targetPosition,
    sourceNode,
    targetNode,
    bendingPoints,
    customEdge,
    sourceAlignmentOffset: { x: sourceX - rawSource.x, y: sourceY - rawSource.y },
    targetAlignmentOffset: { x: targetX - rawTarget.x, y: targetY - rawTarget.y },
  };
};

/** Resolves the manual bend data saved at accepted move/resize completion. */
export const getEdgesUpdatedWithGeometry = (
  nodes: Node<NodeData>[],
  edges: Edge<EdgeData>[],
  measuredNodes: NodeLookup<InternalNode<Node<NodeData>>>,
  nodeLayoutHandlers: INodeLayoutHandler<NodeData>[]
): Edge<EdgeData>[] => {
  const lookup = createGeometryNodeLookup(nodes, measuredNodes);
  const handleLookup: HandleLookupCache = new WeakMap();
  let changed = false;
  const prepared = edges.map((edge) => {
    if (edge.type !== 'manhattan' || !edge.data) {
      return edge;
    }
    const input = resolveEdgeGeometryInput(edge, lookup, nodeLayoutHandlers, handleLookup);
    if (!input) {
      return edge;
    }
    const points = edge.data.bendingPoints?.length
      ? input.customEdge
        ? getBendingPoints(input).map((point) => {
            return { x: point.x, y: point.y };
          })
        : []
      : edge.data.bendingPoints;
    const relative =
      points?.map((point) => {
        return { x: point.x - input.source.x, y: point.y - input.source.y };
      }) ?? null;
    if (
      JSON.stringify(points) === JSON.stringify(edge.data.bendingPoints) &&
      JSON.stringify(relative) === JSON.stringify(edge.data.relativePositionBendingPoints)
    ) {
      return edge;
    }
    changed = true;
    return { ...edge, data: { ...edge.data, bendingPoints: points, relativePositionBendingPoints: relative } };
  });
  return changed ? prepared : edges;
};

/** Supplies drawing geometry without publishing changes to the canonical graph. */
export const getRenderedDiagram = (
  nodes: Node<NodeData>[],
  edges: Edge<EdgeData>[],
  measuredNodes: NodeLookup<InternalNode<Node<NodeData>>>,
  nodeLayoutHandlers: INodeLayoutHandler<NodeData>[],
  dragData: EdgeDragData | null
): RenderedDiagram => {
  const lookup = createGeometryNodeLookup(nodes, measuredNodes);
  const handleLookup: HandleLookupCache = new WeakMap();
  const offsets = new Map<string, Map<string, XYPosition>>();
  const addOffset = (nodeId: string, handleId: string | null | undefined, offset: XYPosition | undefined): void => {
    if (!handleId || !offset) {
      return;
    }
    const handles = offsets.get(nodeId) ?? new Map<string, XYPosition>();
    handles.set(handleId, offset);
    offsets.set(nodeId, handles);
  };
  const renderedEdges = edges.map((edge) => {
    if (edge.type !== 'manhattan' || !edge.data) {
      return edge;
    }
    const input = resolveEdgeGeometryInput(edge, lookup, nodeLayoutHandlers, handleLookup);
    if (!input) {
      return edge;
    }
    addOffset(edge.source, edge.sourceHandle, input.sourceAlignmentOffset);
    addOffset(edge.target, edge.targetHandle, input.targetAlignmentOffset);
    const geometry = dragData?.edgeId === edge.id ? dragData.geometry : computeEdgeGeometry(input);
    return { ...edge, data: { ...edge.data, edgePath: geometry.path, rectilinearGeometry: geometry } };
  });
  const renderedNodes = nodes.map((node) => {
    const handles = offsets.get(node.id);
    let changed = false;
    const connectionHandles = node.data.connectionHandles.map((handle) => {
      const offset = handle.id ? handles?.get(handle.id) : undefined;
      if (!offset || (!offset.x && !offset.y)) {
        // React Flow replacement updates can carry displayed node data back
        // into the graph. Never retain an alignment from an earlier frame.
        if (handle.alignmentOffset !== undefined) {
          const { alignmentOffset: _alignmentOffset, ...baseHandle } = handle;
          changed = true;
          return baseHandle;
        }
        return handle;
      }
      if (handle.alignmentOffset?.x === offset.x && handle.alignmentOffset.y === offset.y) {
        return handle;
      }
      changed = true;
      return { ...handle, alignmentOffset: offset };
    });
    return changed ? { ...node, data: { ...node.data, connectionHandles } } : node;
  });
  return { nodes: renderedNodes, edges: renderedEdges };
};
