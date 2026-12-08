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
import { Node } from '@xyflow/react';
import { GQLNodeDescription } from '../graphql/query/nodeDescriptionFragment.types';
import {
  GQLDiagram,
  GQLNodeLayoutData,
  GQLHandleLayoutData,
  GQLLabelLayoutData,
} from '../graphql/subscription/diagramFragment.types';
import { GQLEdge } from '../graphql/subscription/edgeFragment.types';
import { GQLNode, GQLNodeStyle } from '../graphql/subscription/nodeFragment.types';
import { GQLDiagramDescription } from '../representation/DiagramRepresentation.types';

export interface IConvertEngine {
  getConvertedNodes?(nodes: Node[], nodeIds: ReadonlySet<string>): Node[];
  descriptionLookup?: {
    first(descriptions: GQLNodeDescription[], id: string): GQLNodeDescription | undefined;
    expand(descriptions: GQLNodeDescription[], ids: string[]): GQLNodeDescription[];
  };
  layoutLookup?: {
    nodeById: ReadonlyMap<string, GQLNodeLayoutData>;
    handlesByNodeId: ReadonlyMap<string, GQLHandleLayoutData[]>;
    labelById: ReadonlyMap<string, GQLLabelLayoutData>;
  };
  getIncidentEdges?(nodeId: string): GQLEdge[];
  convertNodes(
    gqlDiagram: GQLDiagram,
    gqlNodesToConvert: GQLNode<GQLNodeStyle>[],
    parentNode: GQLNode<GQLNodeStyle> | null,
    nodes: Node[],
    diagramDescription: GQLDiagramDescription,
    nodeDescriptions: GQLNodeDescription[]
  ): void;
}

export interface INodeConverter {
  canHandle(gqlNode: GQLNode<GQLNodeStyle>): boolean;

  handle(
    convertEngine: IConvertEngine,
    gqlDiagram: GQLDiagram,
    gqlNode: GQLNode<GQLNodeStyle>,
    gqlEdges: GQLEdge[],
    parentNode: GQLNode<GQLNodeStyle> | null,
    isBorderNode: boolean,
    nodes: Node[],
    diagramDescription: GQLDiagramDescription,
    nodeDescriptions: GQLNodeDescription[]
  ): void;
}
