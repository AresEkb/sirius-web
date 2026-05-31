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
import { Selection } from '@eclipse-sirius/sirius-components-core';
import { Edge, Node } from '@xyflow/react';
import { EdgeData, NodeData } from '../DiagramRenderer.types';
/** Membership belongs to a synchronous refresh stage, not to an asynchronous layout request. */
export const getRequestedDiagramTargetIds = (
  selection: Selection,
  nodes: Node<NodeData>[],
  edges: Edge<EdgeData>[]
): string[] => {
  if (selection.entries.length <= 1)
    return selection.entries
      .map((entry) => entry.id)
      .filter(
        (id) =>
          nodes.some((node) => node.data.targetObjectId === id) ||
          edges.some((edge) => edge.data?.targetObjectId === id)
      );
  const known = new Set(nodes.map((node) => node.data.targetObjectId));
  for (const edge of edges) if (edge.data) known.add(edge.data.targetObjectId);
  return selection.entries.map((entry) => entry.id).filter((id) => known.has(id));
};
export const createDiagramEdgeRevealPredicate = (selection: Selection, nodes: Node<NodeData>[]) => {
  const requested = new Set(selection.entries.map((entry) => entry.id));
  const represented = new Set(nodes.map((node) => node.data.targetObjectId));
  return (id: string | undefined): boolean => !!id && requested.has(id) && !represented.has(id);
};
