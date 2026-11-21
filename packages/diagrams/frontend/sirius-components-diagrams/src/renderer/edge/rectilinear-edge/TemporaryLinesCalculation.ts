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

import { InternalNode, Node, XYPosition } from '@xyflow/react';
import { NodeData } from '../../DiagramRenderer.types';
import {
  BendingPointsCalculationInput,
  BendingPointsCalculationValue,
  BendPointData,
} from './BendingPointsCalculation.types';
import { determineSegmentAxis, getMiddlePoint, isOutOfLines } from './RectilinearEdgeCalculation';
import { clipSegmentRoute, projectToNodeBounds } from './SegmentRoute';
import { MiddlePoint } from './TemporaryLinesCalculation.types';

export const calculateTemporaryLines = (
  edgeDragData: BendingPointsCalculationInput,
  eventData: XYPosition
): BendingPointsCalculationValue & { middleBendingPoints: MiddlePoint[] } => {
  const { originalGeometry, index, direction } = edgeDragData;
  const { sourceNode, targetNode } = originalGeometry;
  const initial = [originalGeometry.source, ...originalGeometry.bendingPoints, originalGeometry.target];
  const first = initial[index];
  const second = initial[index + 1];
  const unchanged = {
    source: originalGeometry.source,
    target: originalGeometry.target,
    localBendingPoints: originalGeometry.bendingPoints.map((point, pathOrder) => ({ ...point, pathOrder })),
    isSourceSegment: false,
    isTargetSegment: false,
    middleBendingPoints: computeMiddlePoints(
      originalGeometry.bendingPoints.map((point, pathOrder) => ({ ...point, pathOrder })),
      originalGeometry.source,
      originalGeometry.target
    ),
  };
  if (!first || !second) return unchanged;
  let route = initial.map((point) => ({ ...point }));
  route[0] = projectToNodeBounds(route[0]!, sourceNode);
  route[route.length - 1] = projectToNodeBounds(route[route.length - 1]!, targetNode);
  const coordinate = direction === 'x' ? 'y' : 'x';
  let mergeIndex = -1;
  let nearestDistance = 10;
  for (let i = 0; i < initial.length - 1; i++) {
    if (Math.abs(i - index) <= 1) {
      continue;
    }
    const a = initial[i]!;
    const b = initial[i + 1]!;
    if (a[coordinate] !== b[coordinate] || a[direction] === b[direction]) {
      continue;
    }
    const distance = Math.abs(a[coordinate] - eventData[coordinate]);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      mergeIndex = i;
    }
  }
  if (mergeIndex >= 0) {
    route[mergeIndex]![coordinate] = eventData[coordinate];
    route[mergeIndex + 1]![coordinate] = eventData[coordinate];
  }
  route[index]![coordinate] = eventData[coordinate];
  route[index + 1]![coordinate] = eventData[coordinate];

  const centerTerminal = (point: XYPosition, node: InternalNode<Node<NodeData>>) => {
    if (node.width && node.height && isOutOfLines(eventData.x, eventData.y, direction, node)) {
      point[direction] =
        node.internals.positionAbsolute[direction] + (direction === 'x' ? node.width : node.height) / 2;
    }
  };
  if (index === 0) {
    centerTerminal(route[0]!, sourceNode);
  }
  if (index === route.length - 2) {
    centerTerminal(route[route.length - 1]!, targetNode);
  }
  route = clipSegmentRoute(route, sourceNode, targetNode);
  if (route.length < 2) {
    return unchanged;
  }

  // Keep the active Draggable in its original slot even after another bend disappears.
  let active: MiddlePoint | undefined;
  let largestOverlap = -1;
  const lower = Math.min(first[direction], second[direction]);
  const upper = Math.max(first[direction], second[direction]);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    if (a[coordinate] === eventData[coordinate] && b[coordinate] === a[coordinate] && a[direction] !== b[direction]) {
      const overlap =
        Math.min(upper, Math.max(a[direction], b[direction])) - Math.max(lower, Math.min(a[direction], b[direction]));
      if (overlap > largestOverlap) {
        largestOverlap = overlap;
        active = { ...getMiddlePoint(a, b), direction, segmentLength: Math.abs(a[direction] - b[direction]) };
      }
    }
  }
  return {
    source: route[0]!,
    target: route[route.length - 1]!,
    localBendingPoints: route.slice(1, -1).map((point, pathOrder) => ({ ...point, pathOrder })),
    isSourceSegment: true,
    isTargetSegment: true,
    middleBendingPoints: unchanged.middleBendingPoints.map((point, i) =>
      i === index && active ? active : { ...point, segmentLength: 0 }
    ),
  };
};

export const computeMiddlePoints = (
  localBendingPoints: BendPointData[],
  source: XYPosition,
  target: XYPosition
): MiddlePoint[] => {
  const middlePoints: MiddlePoint[] = [];
  const reorderBendPoint = [...localBendingPoints].sort((a, b) => a.pathOrder - b.pathOrder);
  if (reorderBendPoint.length > 0) {
    for (let i = 0; i < reorderBendPoint.length; i++) {
      const p1 = i === 0 ? { x: source.x, y: source.y } : reorderBendPoint[i - 1];
      const p2 = reorderBendPoint[i];
      if (p1 && p2) {
        const direction = determineSegmentAxis(p1, p2);
        middlePoints.push({
          ...getMiddlePoint(p1, p2),
          direction: direction,
          segmentLength: direction === 'x' ? Math.abs(p1.x - p2.x) : Math.abs(p1.y - p2.y),
        });
      }
    }
    const lastPoint = reorderBendPoint[reorderBendPoint.length - 1];
    if (lastPoint) {
      const direction = determineSegmentAxis(lastPoint, target);
      middlePoints.push({
        ...getMiddlePoint(lastPoint, { x: target.x, y: target.y }),
        direction: direction,
        segmentLength: direction === 'x' ? Math.abs(lastPoint.x - target.x) : Math.abs(lastPoint.y - target.y),
      });
    }
  } else {
    const direction = determineSegmentAxis(source, target);
    middlePoints.push({
      ...getMiddlePoint({ x: source.x, y: source.y }, { x: target.x, y: target.y }),
      direction: direction,
      segmentLength: direction === 'x' ? Math.abs(source.x - target.x) : Math.abs(source.y - target.y),
    });
  }
  return middlePoints;
};
