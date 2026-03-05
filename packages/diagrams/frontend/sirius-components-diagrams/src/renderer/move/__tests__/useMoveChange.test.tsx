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
import { cleanup, renderHook } from '@testing-library/react';
import { Node, NodePositionChange } from '@xyflow/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NodeData } from '../../DiagramRenderer.types';
import { useMoveChange } from '../useMoveChange';
const fixture = vi.hoisted(() => ({ nodes: [] as Node<NodeData>[] }));
vi.mock('../../../representation/useStore', () => ({ useStore: () => ({ getNodes: () => fixture.nodes }) }));
afterEach(cleanup);
const node = (id: string, parentId?: string, data = {}) =>
  ({ id, parentId, position: { x: 10, y: 20 }, data: { areChildNodesDraggable: false, ...data } } as Node<NodeData>);
it('redirects a nested custom-node drag to its host, clears stop positions and respects pinned nodes', () => {
  fixture.nodes = [
    node('host'),
    node('middle', 'host'),
    node('child', 'middle'),
    node('pinned', undefined, { pinned: true }),
  ];
  const { result } = renderHook(useMoveChange);
  const changes: NodePositionChange[] = [
    { id: 'child', type: 'position', dragging: true, position: { x: 13, y: 26 } },
    { id: 'pinned', type: 'position', dragging: true, position: { x: 13, y: 26 } },
  ];
  result.current.transformUndraggableListNodeChanges(changes);
  expect(changes[0]).toMatchObject({ id: 'host', position: { x: 13, y: 26 } });
  expect(changes[1]!.position).toBeUndefined();
  const stop: NodePositionChange = { id: 'child', type: 'position', dragging: false, position: { x: 13, y: 26 } };
  result.current.transformUndraggableListNodeChanges([stop]);
  expect(stop.position).toBeUndefined();
  expect(result.current.applyMoveChange(changes, fixture.nodes)).toBe(fixture.nodes);
  expect(fixture.nodes[0]!.data.movedByUser).toBe(true);
  expect(fixture.nodes[1]!.data.movedByUser).toBeUndefined();
});
it('uses an iterative host resolution for deep containment and rejects cycles', () => {
  fixture.nodes = Array.from({ length: 3000 }, (_, i) => node(String(i), i ? String(i - 1) : undefined));
  const { result } = renderHook(useMoveChange);
  const change: NodePositionChange = { id: '2999', type: 'position', dragging: true, position: { x: 11, y: 22 } };
  result.current.transformUndraggableListNodeChanges([change]);
  expect(change.id).toBe('0');
  fixture.nodes = [node('a', 'b'), node('b', 'a')];
  expect(() =>
    result.current.transformUndraggableListNodeChanges([
      { id: 'a', type: 'position', dragging: true, position: { x: 1, y: 2 } },
    ])
  ).toThrow('Cyclic diagram containment');
});

it('does not resolve an absent parent to a node with an empty ID', () => {
  fixture.nodes = [node(''), node('host'), node('child', 'host')];
  const { result } = renderHook(useMoveChange);
  const change: NodePositionChange = {
    id: 'child',
    type: 'position',
    dragging: true,
    position: { x: 13, y: 26 },
  };
  result.current.transformUndraggableListNodeChanges([change]);
  expect(change).toMatchObject({ id: 'host', position: { x: 13, y: 26 } });
});
