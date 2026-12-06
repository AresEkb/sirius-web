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

import { InternalNode, Node, Position } from '@xyflow/react';
import { expect, test } from 'vitest';
import { NodeData } from '../../DiagramRenderer.types';
import { getEdgeEndpointCoordinates, getHandleCoordinatesByPosition, getUpdatedHandleForNode } from '../EdgeLayout';

function createNode(side: Position): InternalNode<Node<NodeData>> {
  return {
    id: 'node',
    width: 200,
    height: 100,
    internals: { positionAbsolute: { x: 10, y: 20 }, handleBounds: { source: [] } },
    data: { connectionHandles: [{ id: 'handle', position: side, XYPosition: null }] },
  } as unknown as InternalNode<Node<NodeData>>;
}
for (const side of [Position.Left, Position.Right, Position.Top, Position.Bottom]) {
  test.each([0, 1, 3])(`handle round trips preserve ${side} endpoint with parent border %s`, (border) => {
    const node = createNode(side);
    const point =
      side === Position.Left
        ? { x: 10, y: 70 }
        : side === Position.Right
        ? { x: 210, y: 70 }
        : side === Position.Top
        ? { x: 100, y: 20 }
        : { x: 100, y: 120 };
    for (let i = 0; i < 5; i++) {
      node.data.connectionHandles = getUpdatedHandleForNode(node, 'edge', 'handle', point, side);
      const stored = node.data.connectionHandles[0].XYPosition;
      if (!stored || !node.internals.handleBounds) throw new Error('Missing handle data');
      node.internals.handleBounds.source = [
        {
          id: 'handle',
          position: side,
          type: 'source',
          width: 6,
          height: 6,
          x: (side === Position.Right ? node.width ?? 0 : 0) + stored.x + border,
          y: (side === Position.Bottom ? node.height ?? 0 : 0) + stored.y + border,
        },
      ];
      expect(getEdgeEndpointCoordinates(node, side, 'handle', undefined, undefined)).toEqual(point);
    }
  });
}

test('unsaved handles use measured bounds, while custom node handlers retain precedence', () => {
  const node = createNode(Position.Left);
  if (!node.internals.handleBounds) throw new Error('Missing handle bounds');
  node.internals.handleBounds.source = [
    { id: 'handle', x: 0, y: 50, position: Position.Left, width: 6, height: 6, type: 'source' },
  ];
  expect(getHandleCoordinatesByPosition(node, Position.Left, 'handle', undefined)).toEqual({ x: 12, y: 73 });
  node.data.connectionHandles[0].XYPosition = { x: 0, y: 17 };
  expect(getHandleCoordinatesByPosition(node, Position.Left, 'handle', () => ({ x: 77, y: 88 }))).toEqual({
    x: 87,
    y: 108,
  });
});
