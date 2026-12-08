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
import { Edge, Node } from '@xyflow/react';
import { BorderNodePosition, EdgeData, NodeData } from '../../DiagramRenderer.types';
import { DiagramNodeType } from '../../node/NodeTypes.types';
import {
  computeBorderNodeExtents,
  computeBorderNodePositions,
  computeBorderNodeLabelPosition,
} from '../layoutBorderNodes';

const node = (id: string, parentId?: string): Node<NodeData, DiagramNodeType> =>
  ({
    id,
    parentId,
    width: 10,
    height: 10,
    position: { x: 120, y: 20 },
    data: {
      isBorderNode: parentId !== undefined,
      borderNodePosition: BorderNodePosition.EAST,
      outsideLabels: { BOTTOM_MIDDLE: { movedByUser: false, width: 20, height: 10, position: { x: 99, y: 99 } } },
    },
  } as unknown as Node<NodeData, DiagramNodeType>);

it('keeps the first duplicate parent and leaves missing parents alone', () => {
  const first = { ...node('p'), width: 120, height: 80 };
  const second = { ...node('p'), width: 500, height: 500 };
  const child = node('child', 'p');
  const orphan = node('orphan', 'missing');
  orphan.extent = 'parent';
  const nodes = [child, orphan, first, second];
  computeBorderNodeExtents(nodes);
  computeBorderNodePositions(nodes);
  expect(child.extent).toEqual([
    [-5, -5],
    [125, 85],
  ]);
  expect(child.data.borderNodePosition).toBe(BorderNodePosition.EAST);
  expect(orphan.extent).toBe('parent');
  expect(orphan.data.borderNodePosition).toBe(BorderNodePosition.EAST);
  first.width = 0;
  computeBorderNodeExtents(nodes);
  expect(child.extent).toBe('parent');
  first.width = 500;
  computeBorderNodePositions(nodes);
  expect(child.data.borderNodePosition).toBe(BorderNodePosition.EAST);
});

it.each([
  [BorderNodePosition.EAST, [17, -10], [17, -20]],
  [BorderNodePosition.WEST, [-17, -10], [-17, -20]],
  [BorderNodePosition.NORTH, [0, -22], [15, -22]],
  [BorderNodePosition.SOUTH, [0, 2], [15, 2]],
])('preserves %s label geometry with incident source or target edges', (side, disconnected, connected) => {
  const a = node('a', 'p');
  a.data.borderNodePosition = side as BorderNodePosition;
  const label = a.data.outsideLabels.BOTTOM_MIDDLE!;
  computeBorderNodeLabelPosition([a], []);
  expect(label.position).toEqual({ x: disconnected[0], y: disconnected[1] });
  for (const edge of [
    { source: 'a', target: 'other' },
    { source: 'other', target: 'a' },
  ]) {
    computeBorderNodeLabelPosition([a], [edge as Edge<EdgeData>]);
    expect(label.position).toEqual({ x: connected[0], y: connected[1] });
  }
  label.movedByUser = true;
  label.position = { x: 41, y: 42 };
  computeBorderNodeLabelPosition([a], []);
  expect(label.position).toEqual({ x: 41, y: 42 });
});

it('indexes parents linearly rather than searching all nodes for every port', () => {
  for (const size of [64, 128, 256]) {
    let reads = 0;
    const nodes = Array.from({ length: size }, (_, i) => {
      const port = node('b' + i, 'p');
      Object.defineProperty(port, 'id', {
        get: () => {
          reads++;
          return 'b' + i;
        },
      });
      return port;
    });
    nodes.push({ ...node('p'), width: 120, height: 80 });
    computeBorderNodeExtents(nodes);
    computeBorderNodePositions(nodes);
    for (const port of nodes.slice(0, -1)) {
      expect(port.extent).toEqual([
        [-5, -5],
        [125, 85],
      ]);
      expect(port.data.borderNodePosition).toBe(BorderNodePosition.EAST);
    }
    expect(reads).toBeLessThanOrEqual(size * 4);
  }
});

it('indexes incident edges linearly, including labels on ports without any edge', () => {
  for (const size of [64, 128, 256]) {
    let reads = 0;
    const nodes = Array.from({ length: size }, (_, i) => node('b' + i, 'p'));
    const edges = Array.from(
      { length: size },
      (_, i) =>
        ({
          get source() {
            reads++;
            return 'other' + i;
          },
          get target() {
            reads++;
            return 'different' + i;
          },
        } as Edge<EdgeData>)
    );
    computeBorderNodeLabelPosition(nodes, edges);
    for (const port of nodes) expect(port.data.outsideLabels.BOTTOM_MIDDLE!.position).toEqual({ x: 17, y: -10 });
    expect(reads).toBeLessThanOrEqual(size * 2);
  }
});

it('does not inspect parent IDs or edges when no border geometry needs them', () => {
  const ordinary = node('ordinary');
  Object.defineProperty(ordinary, 'id', {
    get: () => {
      throw new Error('unnecessary parent lookup');
    },
  });
  computeBorderNodeExtents([ordinary]);
  computeBorderNodePositions([ordinary]);
  const moved = node('moved', 'p');
  moved.data.outsideLabels.BOTTOM_MIDDLE!.movedByUser = true;
  const noLabel = node('noLabel', 'p');
  noLabel.data.outsideLabels = {};
  const edges = [
    {
      get source() {
        throw new Error('unnecessary edge lookup');
      },
    },
  ] as Edge<EdgeData>[];
  computeBorderNodeLabelPosition([ordinary, moved, noLabel], edges);
});
