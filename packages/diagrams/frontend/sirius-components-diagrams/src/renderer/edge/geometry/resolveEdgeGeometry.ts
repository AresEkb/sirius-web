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
import { DiagramNodeType } from '../../node/NodeTypes.types';
import { getNodeHandleLookup, HandleLookupCache } from '../nodeHandleLookup';
import { getEdgeEndpointCoordinates } from '../EdgeLayout';
import { EdgeDragData, EdgeGeometry, EdgeGeometryInput, RenderedDiagram } from './edgeGeometry.types';
import { computeEdgeGeometry, getBendingPoints } from './edgeGeometry';

export interface MeasurementSnapshot {
  values: unknown[];
  key: object;
}
export type MeasurementCache = Map<string, MeasurementSnapshot>;
export type RenderedEdgeCache = WeakMap<
  Edge<EdgeData>,
  {
    geometryKey: string;
    edge: Edge<EdgeData>;
    sourceNode: Node<NodeData> | undefined;
    targetNode: Node<NodeData> | undefined;
    sourceKey: object | undefined;
    targetKey: object | undefined;
    handlers: INodeLayoutHandler<NodeData>[];
    activeGeometry: EdgeGeometry | null;
    input: EdgeGeometryInput;
  }
>;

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
  const absolutePositions = new Map<string, XYPosition | null>();
  const resolvePosition = (node: Node<NodeData>): XYPosition => {
    const known = absolutePositions.get(node.id);
    if (known) return known;
    const trail: Node<NodeData>[] = [];
    let current: Node<NodeData> | undefined = node;
    while (current) {
      const position = absolutePositions.get(current.id);
      if (position !== undefined) {
        if (position === null) throw new Error('Cyclic diagram containment at node ' + current.id);
        break;
      }
      absolutePositions.set(current.id, null);
      trail.push(current);
      current = current.parentId ? lookup.get(current.parentId) : undefined;
    }
    let parentPosition = current ? absolutePositions.get(current.id) : null;
    while (trail.length) {
      const child = trail.pop()!;
      const position = { ...child.position };
      if (parentPosition) {
        position.x = parentPosition.x + position.x;
        position.y = parentPosition.y + position.y;
      }
      absolutePositions.set(child.id, position);
      parentPosition = position;
    }
    return absolutePositions.get(node.id)!;
  };
  nodes.forEach((node) => {
    const internal = lookup.get(node.id);
    if (internal) {
      lookup.set(node.id, {
        ...internal,
        internals: { ...internal.internals, positionAbsolute: resolvePosition(node) },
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
  const sourceHandles = getNodeHandleLookup(sourceNode, handleLookup);
  const targetHandles = getNodeHandleLookup(targetNode, handleLookup);
  const sourceHandle = sourceHandles.measured.get(sourceHandleId);
  const targetHandle = targetHandles.measured.get(targetHandleId);
  if (!sourceHandle || !targetHandle) {
    return null;
  }
  const sourcePosition = sourceHandle.position;
  const targetPosition = targetHandle.position;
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

  const rawSource = { x: sourceX, y: sourceY };
  const rawTarget = { x: targetX, y: targetY };
  let alignedX = false;
  let alignedY = false;

  const threshold = 10;
  if (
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
    const [smoothEdgePath] = getSmoothStepPath({
      sourceX: roundToDecimal(sourceX),
      sourceY: roundToDecimal(sourceY),
      sourcePosition,
      targetX: roundToDecimal(targetX),
      targetY: roundToDecimal(targetY),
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
  dragData: EdgeDragData | null,
  renderedEdgeCache: RenderedEdgeCache = new WeakMap(),
  measurementCache: MeasurementCache = new Map()
): RenderedDiagram => {
  const lookup = createGeometryNodeLookup(nodes, measuredNodes);
  const handleLookup: HandleLookupCache = new WeakMap();
  const canonicalNodes = new Map(nodes.map((node) => [node.id, node]));
  // Keep only primitive measurements of current endpoints; mutable XYflow objects
  // cannot serve as cache keys. Unchanged endpoints retain an opaque revision token.
  const measurementKeys = new Map<string, object | undefined>();
  let snapshot: MeasurementSnapshot;
  let index: number;
  let changed: boolean;
  const record = (value: unknown) => {
    if (!Object.is(snapshot.values[index], value)) changed = true;
    snapshot.values[index++] = value;
  };
  const getMeasurementKey = (id: string): object | undefined => {
    if (measurementKeys.has(id)) return measurementKeys.get(id);
    const node = lookup.get(id);
    if (!node) {
      measurementCache.delete(id);
      measurementKeys.set(id, void 0);
      return void 0;
    }
    const existing = measurementCache.get(id);
    changed = !existing;
    snapshot = existing ?? { values: [], key: {} };
    if (!existing) {
      snapshot = { values: [], key: {} };
      measurementCache.set(id, snapshot);
    }
    index = 0;
    const previousLength = snapshot.values.length;
    record(node.width);
    record(node.height);
    record(node.internals?.positionAbsolute?.x);
    record(node.internals?.positionAbsolute?.y);
    for (const type of ['source', 'target'] as const) {
      const handles = node.internals?.handleBounds?.[type];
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
    if (previousLength !== index) changed = true;
    snapshot.values.length = index;
    if (changed) snapshot.key = {};
    measurementKeys.set(id, snapshot.key);
    return snapshot.key;
  };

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
    const sourceNode = canonicalNodes.get(edge.source),
      targetNode = canonicalNodes.get(edge.target);
    const sourceKey = getMeasurementKey(edge.source),
      targetKey = getMeasurementKey(edge.target);
    const activeGeometry = dragData?.edgeId === edge.id ? dragData.geometry : null;
    const previous = renderedEdgeCache.get(edge);
    if (
      previous &&
      previous.sourceNode === sourceNode &&
      previous.targetNode === targetNode &&
      previous.sourceKey === sourceKey &&
      previous.targetKey === targetKey &&
      previous.handlers === nodeLayoutHandlers &&
      previous.activeGeometry === activeGeometry
    ) {
      addOffset(edge.source, edge.sourceHandle, previous.input.sourceAlignmentOffset);
      addOffset(edge.target, edge.targetHandle, previous.input.targetAlignmentOffset);
      return previous.edge;
    }
    const input = resolveEdgeGeometryInput(edge, lookup, nodeLayoutHandlers, handleLookup);
    if (!input) {
      return edge;
    }
    addOffset(edge.source, edge.sourceHandle, input.sourceAlignmentOffset);
    addOffset(edge.target, edge.targetHandle, input.targetAlignmentOffset);
    const geometry = dragData?.edgeId === edge.id ? dragData.geometry : computeEdgeGeometry(input);
    const geometryKey = JSON.stringify(geometry);
    const reconnectable = dragData?.edgeId === edge.id ? false : edge.reconnectable;
    const cached = renderedEdgeCache.get(edge);
    if (cached?.geometryKey === geometryKey && cached.edge.reconnectable === reconnectable) {
      renderedEdgeCache.set(edge, {
        ...cached,
        sourceNode,
        targetNode,
        sourceKey,
        targetKey,
        handlers: nodeLayoutHandlers,
        activeGeometry,
        input,
      });
      return cached.edge;
    }
    const rendered = {
      ...edge,
      reconnectable,
      data: { ...edge.data, edgePath: geometry.path, rectilinearGeometry: geometry },
    };
    renderedEdgeCache.set(edge, {
      geometryKey,
      edge: rendered,
      sourceNode,
      targetNode,
      sourceKey,
      targetKey,
      handlers: nodeLayoutHandlers,
      activeGeometry,
      input,
    });
    return rendered;
  });
  for (const id of measurementCache.keys()) if (!measurementKeys.has(id)) measurementCache.delete(id);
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
