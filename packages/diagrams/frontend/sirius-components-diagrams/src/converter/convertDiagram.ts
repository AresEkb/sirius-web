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

import { Edge, HandleType, Node, ReactFlowState } from '@xyflow/react';
import { GQLNodeDescription } from '../graphql/query/nodeDescriptionFragment.types';
import { GQLReferencePosition } from '../graphql/subscription/diagramEventSubscription.types';
import { GQLDiagram, GQLLabelLayoutData, GQLNodeLayoutData } from '../graphql/subscription/diagramFragment.types';
import { GQLEdge } from '../graphql/subscription/edgeFragment.types';
import { GQLLabel } from '../graphql/subscription/labelFragment.types';
import {
  GQLNode,
  GQLNodeStyle,
  GQLViewModifier,
  ILayoutStrategy,
  ListLayoutStrategy,
} from '../graphql/subscription/nodeFragment.types';
import { Diagram, EdgeData, EdgeLabel, NodeData } from '../renderer/DiagramRenderer.types';
import { MultiLabelEdgeData } from '../renderer/edge/MultiLabelEdge.types';
import { updateHandleFromReferencePosition } from '../renderer/layout/UpdateHandleFromReferencePosition';
import { RawDiagram } from '../renderer/layout/layout.types';
import {
  computeBorderNodeExtents,
  computeBorderNodeLabelPosition,
  computeBorderNodePositions,
} from '../renderer/layout/layoutBorderNodes';
import { layoutHandles } from '../renderer/layout/layoutHandles';
import { updateHandleViewModifier } from '../renderer/layout/updateHandleViewModifier';
import { GQLEdgeLayoutData } from '../renderer/layout/useSynchronizeLayoutData.types';
import { EdgeAnchorNodeData } from '../renderer/node/EdgeAnchorNode.types';
import { HandleNodeData, isHandleNode } from '../renderer/node/HandleNode.types';
import { DiagramNodeType } from '../renderer/node/NodeTypes.types';
import { GQLDiagramDescription } from '../representation/DiagramRepresentation.types';
import { IConvertEngine, INodeConverter } from './ConvertEngine.types';
import { IconLabelNodeConverter } from './IconLabelNodeConverter';
import { ImageNodeConverter } from './ImageNodeConverter';
import { ListNodeConverter } from './ListNodeConverter';
import { RectangleNodeConverter } from './RectangleNodeConverter';
import { convertEdgeType } from './convertEdge';
import { convertContentStyle, convertLabelStyle } from './convertLabel';
import {
  indexConversionLayout,
  indexConversionHandleLayouts,
  createConversionDescriptionLookup,
  createConvertedNodeLookup,
  createUnusedConversionHandleSelector,
} from './conversionLookup';
import { createEdgeAnchorNode } from './edgeAnchorNodeFactory';

const convertEdgeLabel = (
  gqlEdgeLabel: GQLLabel,
  gqlLabelLayoutData: ReadonlyMap<string, GQLLabelLayoutData>
): EdgeLabel => {
  const labelLayoutData = gqlLabelLayoutData.get(gqlEdgeLabel.id);
  return {
    id: gqlEdgeLabel.id,
    text: gqlEdgeLabel.text,
    iconURL: gqlEdgeLabel.style.iconURL,
    style: {
      ...convertLabelStyle(gqlEdgeLabel.style),
    },
    contentStyle: {
      ...convertContentStyle(gqlEdgeLabel.style),
    },
    position: labelLayoutData?.position ?? {
      x: 0,
      y: 0,
    },
    appearanceData: {
      customizedStyleProperties: gqlEdgeLabel.customizedStyleProperties,
      gqlStyle: gqlEdgeLabel.style,
    },
    width: labelLayoutData?.size.width ?? 0,
    height: labelLayoutData?.size.height ?? 0,
    resizedByUser: labelLayoutData?.resizedByUser ?? false,
    movedByUser: labelLayoutData?.movedByUser ?? false,
    overflowStrategy: 'WRAP', // all edge labels use the wrap strategy
  };
};

export const convertLineStyle = (lineStyle: string): string => {
  if (lineStyle === 'Dash') {
    return 'dashed';
  } else if (lineStyle === 'Dot') {
    return 'dotted';
  } else if (lineStyle === 'Dash_Dot') {
    return 'dashed';
  }
  return 'solid';
};

export const isListLayoutStrategy = (strategy: ILayoutStrategy | undefined): strategy is ListLayoutStrategy =>
  strategy?.kind === 'List';

const getOrCreateAnchorNodeEdge = (
  _gqlDiagram: GQLDiagram,
  state: ReactFlowState<Node<NodeData>, Edge<EdgeData>>,
  type: HandleType,
  gqlEdge: GQLEdge,
  nodeLayoutById: ReadonlyMap<string, GQLNodeLayoutData>,
  edgeLayoutById: ReadonlyMap<string, GQLEdgeLayoutData>
): Node<NodeData | EdgeAnchorNodeData> => {
  const id = gqlEdge.id;
  // This can be used to pre calculate the position of the edgeAnchorNode
  const existingSourceTargetEdge =
    state.edgeLookup.get(gqlEdge.sourceId) || state.edgeLookup.get(gqlEdge.targetId) || null;

  // Today, we only have one EdgeAnchorNode per edge on edge (an edge can't have both its source and target on another edge)
  const edgeLayoutData = edgeLayoutById.get(id)?.edgeAnchorLayoutData[0];

  // We need to use the already rendered node in order to preserve its position and avoid flickering after a refresh
  const nodeLayoutData = nodeLayoutById.get(id);
  const edgeAnchorNode =
    state.nodeLookup.get(id) ||
    createEdgeAnchorNode(
      gqlEdge,
      existingSourceTargetEdge,
      type,
      nodeLayoutData ? [nodeLayoutData] : [],
      edgeLayoutData
    );

  return edgeAnchorNode;
};

const defaultNodeConverters: INodeConverter[] = [
  new RectangleNodeConverter(),
  new ImageNodeConverter(),
  new IconLabelNodeConverter(),
  new ListNodeConverter(),
];

export const convertDiagram = (
  gqlDiagram: GQLDiagram,
  referencePosition: GQLReferencePosition | null,
  nodeConverterContributions: INodeConverter[],
  diagramDescription: GQLDiagramDescription,
  state: ReactFlowState<Node<NodeData>, Edge<EdgeData>>
): Diagram => {
  const nodes: Node<NodeData, DiagramNodeType>[] = [];
  const edgeLayoutById = indexConversionLayout(gqlDiagram.layoutData.edgeLayoutData);
  const labelLayoutById = indexConversionLayout(gqlDiagram.layoutData.labelLayoutData);
  const nodeLayoutById = indexConversionLayout(gqlDiagram.layoutData.nodeLayoutData);
  const borderIdsByParent = new WeakMap<GQLNode<GQLNodeStyle>, Set<string>>();
  let incidentEdgesByNode: Map<string, GQLEdge[]> | undefined;
  const noIncidentEdges: GQLEdge[] = [];
  const convertEngine: IConvertEngine = {
    layoutLookup: {
      nodeById: nodeLayoutById,
      handlesByNodeId: indexConversionHandleLayouts(gqlDiagram.layoutData.nodeLayoutData),
      labelById: labelLayoutById,
    },
    descriptionLookup: createConversionDescriptionLookup(),
    getConvertedNodes: createConvertedNodeLookup(),
    getIncidentEdges(nodeId) {
      if (!incidentEdgesByNode) {
        incidentEdgesByNode = new Map();
        const add = (id: string, edge: GQLEdge) => {
          let edges = incidentEdgesByNode!.get(id);
          if (!edges) incidentEdgesByNode!.set(id, (edges = []));
          edges.push(edge);
        };
        for (const edge of gqlDiagram.edges) {
          add(edge.sourceId, edge);
          if (edge.targetId !== edge.sourceId) add(edge.targetId, edge);
        }
      }
      return incidentEdgesByNode.get(nodeId) ?? noIncidentEdges;
    },
    convertNodes(
      gqlDiagram: GQLDiagram,
      gqlNodesToConvert: GQLNode<GQLNodeStyle>[],
      parentNode: GQLNode<GQLNodeStyle> | null,
      nodes: Node[],
      diagramDescription: GQLDiagramDescription,
      nodeDescriptions: GQLNodeDescription[]
    ) {
      let borderIds: Set<string> | undefined;
      if (parentNode) {
        borderIds = borderIdsByParent.get(parentNode);
        if (!borderIds) {
          borderIds = new Set((parentNode.borderNodes ?? []).map((node) => node.id));
          borderIdsByParent.set(parentNode, borderIds);
        }
      }
      gqlNodesToConvert.forEach((node) => {
        const nodeConverter: INodeConverter | undefined = [
          ...defaultNodeConverters,
          ...nodeConverterContributions,
        ].find((handler) => handler.canHandle(node));

        if (nodeConverter) {
          const isBorderNode: boolean = borderIds?.has(node.id) ?? false;
          nodeConverter.handle(
            this,
            gqlDiagram,
            node,
            gqlDiagram.edges,
            parentNode,
            isBorderNode,
            nodes,
            diagramDescription,
            nodeDescriptions
          );
        }
      });
    },
  };

  convertEngine.convertNodes(
    gqlDiagram,
    gqlDiagram.nodes,
    null,
    nodes,
    diagramDescription,
    diagramDescription.nodeDescriptions
  );

  const nodeId2node = new Map<string, Node<NodeData>>();
  nodes.forEach((node) => nodeId2node.set(node.id, node));

  const usedHandles = new Set<string | null | undefined>();
  const selectUnusedHandle = createUnusedConversionHandleSelector(usedHandles);

  let edges: Edge<EdgeData>[] = gqlDiagram.edges.map((gqlEdge) => {
    let sourceNode: Node<NodeData> | undefined = nodeId2node.get(gqlEdge.sourceId);
    let targetNode: Node<NodeData> | undefined = nodeId2node.get(gqlEdge.targetId);
    const edgePath = state.edgeLookup.get(gqlEdge.id) ? state.edgeLookup.get(gqlEdge.id)?.data?.edgePath : '';

    //If the node have not been converted, then the source or target is an edge
    if (!sourceNode) {
      //If the node used as an anchor was not converted already
      if (!nodeId2node.get(gqlEdge.sourceId)) {
        sourceNode = getOrCreateAnchorNodeEdge(gqlDiagram, state, 'source', gqlEdge, nodeLayoutById, edgeLayoutById);
        if (sourceNode) {
          nodeId2node.set(sourceNode.id, sourceNode);
          nodes.push(sourceNode);
        }
      }
    }

    if (!targetNode) {
      if (!nodeId2node.get(gqlEdge.targetId)) {
        targetNode = getOrCreateAnchorNodeEdge(gqlDiagram, state, 'target', gqlEdge, nodeLayoutById, edgeLayoutById);
        if (targetNode) {
          nodeId2node.set(targetNode.id, targetNode);
          nodes.push(targetNode);
        }
      }
    }

    const edgeLayoutData: GQLEdgeLayoutData | undefined = edgeLayoutById.get(gqlEdge.id);

    let strokeDasharray: string | undefined = undefined;
    if (gqlEdge.style.lineStyle === 'Dash') {
      strokeDasharray = '5,5';
    } else if (gqlEdge.style.lineStyle === 'Dot') {
      strokeDasharray = '2,2';
    } else if (gqlEdge.style.lineStyle === 'Dash_Dot') {
      strokeDasharray = '10,5,2,2,2,5';
    }

    const data: MultiLabelEdgeData = {
      targetObjectId: gqlEdge.targetObjectId,
      targetObjectKind: gqlEdge.targetObjectKind,
      targetObjectLabel: gqlEdge.targetObjectLabel,
      descriptionId: gqlEdge.descriptionId,
      label: null,
      faded: gqlEdge.state === GQLViewModifier.Faded,
      centerLabelEditable: gqlEdge.centerLabelEditable,
      deletable: gqlEdge.deletable,
      bendingPoints: edgeLayoutData?.bendingPoints ?? null,
      relativePositionBendingPoints: edgeLayoutData?.relativePositionBendingPoints ?? null,
      moving: false,
      edgePath,
      isHovered: false,
      edgeAppearanceData: {
        gqlStyle: gqlEdge.style,
        customizedStyleProperties: gqlEdge.customizedStyleProperties,
      },
    };

    if (gqlEdge.beginLabel) {
      data.beginLabel = convertEdgeLabel(gqlEdge.beginLabel, labelLayoutById);
    }
    if (gqlEdge.centerLabel) {
      data.label = convertEdgeLabel(gqlEdge.centerLabel, labelLayoutById);
    }
    if (gqlEdge.endLabel) {
      data.endLabel = convertEdgeLabel(gqlEdge.endLabel, labelLayoutById);
    }

    const sourceHandle = selectUnusedHandle(sourceNode, 'source');
    const targetHandle = selectUnusedHandle(targetNode, 'target');
    if (sourceHandle?.id && targetHandle?.id) {
      usedHandles.add(sourceHandle.id);
      usedHandles.add(targetHandle.id);
    }

    return {
      id: gqlEdge.id,
      type: convertEdgeType(gqlEdge.style.edgeType),
      source: sourceNode ? sourceNode.id : '',
      target: targetNode ? targetNode.id : '',
      markerEnd: `${gqlEdge.style.targetArrow}--${gqlEdge.id}--markerEnd`,
      markerStart: `${gqlEdge.style.sourceArrow}--${gqlEdge.id}--markerStart`,
      zIndex: 2000,
      data,
      hidden: gqlEdge.state === GQLViewModifier.Hidden,
      sourceHandle: sourceHandle?.id,
      targetHandle: targetHandle?.id,
      sourceNode: sourceNode,
      targetNode: targetNode,
      reconnectable: !!state.edgeLookup.get(gqlEdge.id)?.reconnectable,
      style: {
        stroke: gqlEdge.style.color,
        strokeWidth: gqlEdge.style.size,
        strokeDasharray,
      },
    };
  });

  const rawDiagram: RawDiagram = {
    nodes,
    edges,
  };

  const nodeLookUp = new Map();
  nodes.forEach((node) => {
    nodeLookUp.set(node.id, node);
  });

  updateHandleViewModifier(rawDiagram.nodes, state);
  computeBorderNodeExtents(rawDiagram.nodes);
  computeBorderNodePositions(rawDiagram.nodes);
  layoutHandles(rawDiagram, diagramDescription, nodeLookUp, state.edgeLookup);
  updateHandleFromReferencePosition(rawDiagram, state, referencePosition);
  computeBorderNodeLabelPosition(rawDiagram.nodes, rawDiagram.edges);

  const currentHandleNodes: Node<HandleNodeData>[] = state.nodes.filter(isHandleNode);

  return {
    style: {
      background: gqlDiagram.style.background,
    },
    nodes: rawDiagram.nodes.concat(currentHandleNodes),
    edges: rawDiagram.edges,
    autoLaidOut: gqlDiagram.layoutData.autoLaidOut,
  };
};
