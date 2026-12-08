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
import { act, cleanup, renderHook } from '@testing-library/react';
import { Edge, Node } from '@xyflow/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EdgeData, NodeData } from '../../DiagramRenderer.types';
import { useSelectEdgeChange } from '../../edgeChange/useSelectEdgeChange';
import { useLastElementSelectedChange } from '../useLastElementSelectedChange';
import { useDiagramSelection } from '../useDiagramSelection';
const fixture = vi.hoisted(() => ({ nodes: [] as Node<NodeData>[], edges: [] as Edge<EdgeData>[] }));
vi.mock('../../../representation/useStore', () => ({
  useStore: () => ({
    setNodes: (fn) => {
      fixture.nodes = fn(fixture.nodes);
    },
    setEdges: (fn) => {
      fixture.edges = fn(fixture.edges);
    },
  }),
}));
vi.mock('@xyflow/react', async (original) => ({
  ...(await original<typeof import('@xyflow/react')>()),
  useStoreApi: () => ({
    getState: () => ({
      nodeLookup: new Map(fixture.nodes.map((n) => [n.id, n])),
      edgeLookup: new Map(fixture.edges.map((e) => [e.id, e])),
    }),
  }),
}));
vi.mock('@eclipse-sirius/sirius-components-core', () => ({ useSelection: () => ({ setSelection: vi.fn() }) }));
afterEach(cleanup);
it('updates only incident handles and reuses an unchanged graph on repeated edge selection', () => {
  fixture.nodes = ['a', 'b', 'other'].map((id) => ({
    id,
    position: { x: 0, y: 0 },
    data: { connectionHandles: [{ id, edgeId: 'edge', isHidden: true }] },
  })) as Node<NodeData>[];
  fixture.edges = [{ id: 'edge', source: 'a', target: 'b', data: {} }] as Edge<EdgeData>[];
  const other = fixture.nodes[2];
  const view = renderHook(useSelectEdgeChange);
  act(() => view.result.current.onEdgeSelectedChange([{ id: 'edge', type: 'select', selected: true }]));
  expect(fixture.nodes[0]!.data.connectionHandles[0]!.isHidden).toBe(false);
  expect(fixture.nodes[2]).toBe(other);
  expect(fixture.edges[0]).toMatchObject({ selected: true, reconnectable: true });
  const nodes = fixture.nodes,
    edges = fixture.edges;
  act(() => view.result.current.onEdgeSelectedChange([{ id: 'edge', type: 'select', selected: true }]));
  expect(fixture.nodes).toBe(nodes);
  expect(fixture.edges).toBe(edges);
  const last = renderHook(useLastElementSelectedChange);
  fixture.nodes = last.result.current.applyLastElementSelected(
    [{ id: 'a', type: 'select', selected: true }],
    fixture.nodes,
    []
  );
  const selected = fixture.nodes;
  expect(
    last.result.current.applyLastElementSelected([{ id: 'a', type: 'select', selected: true }], selected, [])
  ).toBe(selected);
});
it('preserves selection order and its array reference for equal membership', () => {
  const view = renderHook(useDiagramSelection);
  const a = { id: 'a', data: { targetObjectId: 'sa' } },
    b = { id: 'b', data: { targetObjectId: 'sb' } };
  act(() => view.result.current.onSelectionChange({ nodes: [a, b] as Node<NodeData>[], edges: [] }));
  const previous = view.result.current.selectedElementsIds;
  act(() => view.result.current.onSelectionChange({ nodes: [b, a] as Node<NodeData>[], edges: [] }));
  expect(view.result.current.selectedElementsIds).toBe(previous);
  expect(previous).toEqual(['a', 'b']);
});
