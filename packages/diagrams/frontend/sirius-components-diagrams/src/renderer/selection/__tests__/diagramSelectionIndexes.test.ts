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
import { expect, it } from 'vitest';
import { Node, Edge } from '@xyflow/react';
import { EdgeData, NodeData } from '../../DiagramRenderer.types';
import { createDiagramEdgeRevealPredicate, getRequestedDiagramTargetIds } from '../diagramSelectionIndexes';
it('keeps selection order and duplicates while filtering to represented targets', () => {
  const nodes = [{ id: 'node', data: { targetObjectId: 'n' } }] as Node<NodeData>[];
  const edges = [{ id: 'edge', data: { targetObjectId: 'e' } }] as Edge<EdgeData>[];
  expect(
    getRequestedDiagramTargetIds({ entries: [{ id: 'e' }, { id: 'missing' }, { id: 'n' }, { id: 'e' }] }, nodes, edges)
  ).toEqual(['e', 'n', 'e']);
  expect(getRequestedDiagramTargetIds({ entries: [{ id: 'e' }] }, nodes, edges)).toEqual(['e']);
});
it('rebuilds reveal membership from the graph at the actual refresh stage', () => {
  const selection = { entries: [{ id: 'same' }] };
  const nodes = [{ id: 'node', data: { targetObjectId: 'same' } }] as Node<NodeData>[];
  expect(createDiagramEdgeRevealPredicate(selection, [])('same')).toBe(true);
  expect(createDiagramEdgeRevealPredicate(selection, nodes)('same')).toBe(false);
  expect(createDiagramEdgeRevealPredicate(selection, [])('other')).toBe(false);
});
