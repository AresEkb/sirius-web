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

import { Edge, Node, useStore as useReactFlowStore } from '@xyflow/react';
import { useContext, useEffect, useMemo, useRef } from 'react';
import { DiagramContext } from '../../../contexts/DiagramContext';
import { DiagramContextValue } from '../../../contexts/DiagramContext.types';
import { EdgeGeometryContext } from '../../../contexts/EdgeGeometryContext';
import { EdgeGeometryContextValue } from '../../../contexts/EdgeGeometryContext.types';
import { NodeTypeContext } from '../../../contexts/NodeContext';
import { NodeTypeContextValue } from '../../../contexts/NodeContext.types';
import { useStore } from '../../../representation/useStore';
import { EdgeData, NodeData } from '../../DiagramRenderer.types';
import { RenderedDiagram } from './edgeGeometry.types';
import { createEdgeMeasurementSelector } from './edgeMeasurementSelector';
import { getRenderedDiagram, RenderedEdgeCache, MeasurementCache } from './resolveEdgeGeometry';
import { setConnectionHandlesHidden } from './useEdgeDragStopHandler';

/** Derives drawing geometry and cleans up transient edge interactions. */
export const useRenderedEdgeGeometry = (nodes: Node<NodeData>[], edges: Edge<EdgeData>[]): RenderedDiagram => {
  const renderedEdgeCache = useRef<RenderedEdgeCache>(new WeakMap());
  const measurementCache = useRef<MeasurementCache>(new Map());
  const previousRendered = useRef<RenderedDiagram | null>(null);
  const { readOnly } = useContext<DiagramContextValue>(DiagramContext);
  const { cancelDrag } = useContext<EdgeGeometryContextValue>(EdgeGeometryContext);
  const { setNodes } = useStore();
  const draggedEdge = edges.find((edge) => {
    return !!edge.data?.edgeDragData;
  });
  const dragData = draggedEdge?.data?.edgeDragData ?? null;
  const originalGeometry = dragData?.originalGeometry ?? null;
  const isSegmentDragged = dragData?.isSegmentDragged ?? false;

  useEffect(() => {
    return cancelDrag;
  }, [cancelDrag]);

  useEffect(() => {
    return () => {
      if (originalGeometry && isSegmentDragged) {
        setNodes((previousNodes) => {
          return setConnectionHandlesHidden(previousNodes, originalGeometry, false);
        });
      }
    };
  }, [originalGeometry, isSegmentDragged, setNodes]);

  useEffect(() => {
    if (dragData && (readOnly || draggedEdge?.selected === false)) {
      cancelDrag();
    }
  }, [dragData?.edgeId, readOnly, draggedEdge?.selected, cancelDrag]);
  const { nodeLayoutHandlers } = useContext<NodeTypeContextValue>(NodeTypeContext);
  const measurementSelector = useMemo(
    () =>
      createEdgeMeasurementSelector(
        new Set(edges.filter((edge) => edge.type === 'manhattan').flatMap((edge) => [edge.source, edge.target]))
      ),
    [edges]
  );
  const measuredNodes = useReactFlowStore(measurementSelector);

  return useMemo(() => {
    const next = getRenderedDiagram(
      nodes,
      edges,
      measuredNodes,
      nodeLayoutHandlers,
      dragData,
      renderedEdgeCache.current,
      measurementCache.current
    );
    const previous = previousRendered.current;
    if (previous) {
      if (
        next.nodes.length === previous.nodes.length &&
        next.nodes.every((node, index) => node === previous.nodes[index])
      )
        next.nodes = previous.nodes;
      if (
        next.edges.length === previous.edges.length &&
        next.edges.every((edge, index) => edge === previous.edges[index])
      )
        next.edges = previous.edges;
    }
    previousRendered.current = next;
    return next;
  }, [nodes, edges, measuredNodes, nodeLayoutHandlers, dragData]);
};
