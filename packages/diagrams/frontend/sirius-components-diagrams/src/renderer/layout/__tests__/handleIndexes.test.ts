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
import { Node, Position } from '@xyflow/react';
import { NodeData } from '../../DiagramRenderer.types';
import { createHandlePositionUpdateBatch } from '../../handles/handlePositionUpdateBatch';
import { getChildren, computeNodesBox } from '../layoutNode';
import { layoutHandles } from '../layoutHandles';
const node = (id: string, parentId?: string) =>
  ({
    id,
    parentId,
    position: { x: 0, y: 0 },
    width: 100,
    height: 100,
    data: { connectionHandles: [], outsideLabels: {} },
  } as unknown as Node<NodeData>);
it('uses a supplied children index while retaining fallback footprint results', () => {
  const parent = node('p'),
    child = node('c', 'p');
  child.data.isBorderNode = true;
  const nodes = [parent, child];
  const byParent = new Map([['p', [child]]]);
  expect(getChildren(parent, nodes, byParent)).toEqual(byParent.get('p'));
  getChildren(parent, nodes, byParent).pop();
  expect(byParent.get('p')).toEqual([child]);
  expect(computeNodesBox(nodes, [parent], byParent)).toEqual(computeNodesBox(nodes, [parent]));
});
it('copies a handle array once per pass and preserves fixed coordinates and typed duplicates', () => {
  const source = node('source');
  source.data.connectionHandles = [
    { id: 'same', type: 'source', position: Position.Left, XYPosition: null },
    { id: 'same', type: 'target', position: Position.Left, XYPosition: null },
    { id: 'fixed', type: 'source', position: Position.Top, XYPosition: { x: 1, y: 2 } },
  ] as NodeData['connectionHandles'];
  const batch = createHandlePositionUpdateBatch();
  const updated = batch.update(source, Position.Right, 'same', 'source');
  expect(updated).not.toBe(source.data.connectionHandles);
  expect(updated[0]!.position).toBe(Position.Right);
  expect(updated[1]!.position).toBe(Position.Left);
  expect(batch.update(source, Position.Bottom, 'fixed', 'source')).toBe(updated);
  expect(updated[2]!.position).toBe(Position.Top);
  expect(batch.get(source, 'same')).toBe(updated[0]);
});
it('ranks handles by opposite centers, including ties and hidden peer exclusion', () => {
  const center = node('center');
  const peers = [node('a'), node('b'), node('c')];
  peers.forEach((p, i) => {
    p.position.y = i * 100;
    p.data.connectionHandles = [
      { id: p.id + 't', type: 'target', position: Position.Left, XYPosition: null },
    ] as NodeData['connectionHandles'];
  });
  center.data.connectionHandles = peers.map((p) => ({
    id: p.id + 's',
    type: 'source',
    position: Position.Right,
    XYPosition: null,
  })) as NodeData['connectionHandles'];
  const edges = peers.map((p) => ({
    id: p.id,
    source: 'center',
    target: p.id,
    sourceHandle: p.id + 's',
    targetHandle: p.id + 't',
    hidden: true,
  }));
  const nodes = [center, ...peers];
  layoutHandles(
    { nodes, edges } as Parameters<typeof layoutHandles>[0],
    {} as Parameters<typeof layoutHandles>[1],
    new Map(nodes.map((n) => [n.id, n])) as Parameters<typeof layoutHandles>[2],
    new Map()
  );
  expect(center.data.connectionHandles.map((h) => h.index)).toEqual([-2, 0, 2]);
});
