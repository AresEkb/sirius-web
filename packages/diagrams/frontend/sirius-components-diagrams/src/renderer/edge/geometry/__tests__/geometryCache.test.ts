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
import { InternalNode, Node, Position, ReactFlowState } from '@xyflow/react';
import { adoptUserNodes } from '@xyflow/system';
import { expect, it } from 'vitest';
import { EdgeData, NodeData } from '../../../DiagramRenderer.types';
import {
  createGeometryNodeLookup,
  getRenderedDiagram,
  RenderedEdgeCache,
  MeasurementCache,
} from '../resolveEdgeGeometry';
import { createEdgeMeasurementSelector } from '../edgeMeasurementSelector';
import { Edge } from '@xyflow/react';
const node = (id: string, x = 0, parentId?: string): Node<NodeData> =>
  ({
    id,
    parentId,
    position: { x, y: 0 },
    width: 100,
    height: 50,
    data: { connectionHandles: [] },
  } as unknown as Node<NodeData>);
const measured = (nodes: Node<NodeData>[]) => {
  const lookup = new Map<string, InternalNode<Node<NodeData>>>();
  adoptUserNodes(nodes, lookup, new Map());
  for (const [id, n] of lookup)
    n.internals.handleBounds = {
      source: [
        { id: id + 's', nodeId: id, type: 'source', position: Position.Right, x: 99, y: 24, width: 2, height: 2 },
      ],
      target: [
        { id: id + 't', nodeId: id, type: 'target', position: Position.Left, x: -1, y: 24, width: 2, height: 2 },
      ],
    };
  return lookup;
};
it('resolves shuffled deep containment once without mutating measured positions', () => {
  const nodes = Array.from({ length: 3000 }, (_, i) => node(String(i), 1, i ? String(i - 1) : undefined));
  // Build lightweight measured internals without asking XYFlow to order the deep graph.
  const input = new Map(
    nodes.map((n) => [
      n.id,
      {
        ...n,
        internals: { positionAbsolute: { x: 0, y: 0 }, handleBounds: { source: [], target: [] } },
      } as unknown as InternalNode<Node<NodeData>>,
    ])
  );
  const result = createGeometryNodeLookup([...nodes].reverse(), input);
  expect(result.get('2999')!.internals.positionAbsolute.x).toBe(3000);
  expect(input.get('2999')!.internals.positionAbsolute.x).toBe(0);
  const a = node('a', 1, 'b'),
    b = node('b', 1, 'a');
  expect(() =>
    createGeometryNodeLookup(
      [a, b],
      new Map([
        ['a', { ...a, internals: {} }],
        ['b', { ...b, internals: {} }],
      ]) as unknown as typeof input
    )
  ).toThrow('Cyclic diagram containment');
});
it('reuses unchanged real geometry and invalidates only affected endpoints, including in-place measurements', () => {
  const nodes = [node('a'), node('b', 300), node('c', 600), node('d', 900)];
  const lookup = measured(nodes);
  const edges = [
    ['a', 'b'],
    ['c', 'd'],
  ].map(([source, target]) => ({
    id: source + target!,
    source,
    target,
    type: 'manhattan',
    sourceHandle: source + 's',
    targetHandle: target + 't',
    data: { bendingPoints: [], moving: false },
  })) as Edge<EdgeData>[];
  const edgeCache: RenderedEdgeCache = new WeakMap(),
    measurementCache: MeasurementCache = new Map();
  const handlers: Parameters<typeof getRenderedDiagram>[3] = [];
  const draw = (current = edges) =>
    getRenderedDiagram(nodes, current, lookup, handlers, null, edgeCache, measurementCache);
  const first = draw();
  const second = draw();
  expect(second.edges[0]).toBe(first.edges[0]);
  expect(second.edges[1]).toBe(first.edges[1]);
  lookup.get('a')!.internals.handleBounds!.source![0]!.x += 10;
  const third = draw();
  expect(third.edges[0]).not.toBe(second.edges[0]);
  expect(third.edges[1]).toBe(second.edges[1]);
  draw([edges[0]!]);
  expect([...measurementCache.keys()]).toEqual(['a', 'b']);
  expect(edges[0]!.data!.rectilinearGeometry).toBeUndefined();
});
it('keeps selector snapshots stable for irrelevant state and observes mutated handle scalars', () => {
  const nodes = [node('a'), node('b')];
  const lookup = measured(nodes);
  const state = { nodeLookup: lookup } as unknown as ReactFlowState;
  const select = createEdgeMeasurementSelector(new Set(['a']));
  const first = select(state);
  lookup.get('b')!.width = 200;
  expect(select(state)).toBe(first);
  lookup.get('a')!.internals.handleBounds!.source![0]!.x += 1;
  const changed = select(state);
  expect(changed).not.toBe(first);
  expect(select(state)).toBe(changed);
});
