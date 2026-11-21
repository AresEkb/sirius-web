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
import { expect, it, vi } from 'vitest';
import { NodeData } from '../../DiagramRenderer.types';
import { getHandleCoordinatesByPosition } from '../EdgeLayout';
import { getNodeHandleLookup, HandleLookupCache } from '../nodeHandleLookup';
it('indexes first matching handles per pass, supports fallback and forwards indexes to custom shapes', () => {
  const handle = {
    id: 'h',
    nodeId: 'node',
    type: 'source',
    position: Position.Right,
    x: 20,
    y: 10,
    width: 2,
    height: 2,
  };
  const saved = { id: 'h', type: 'source', position: Position.Right, XYPosition: { x: 5, y: 6 } };
  const node = {
    id: 'node',
    position: { x: 0, y: 0 },
    width: 100,
    height: 50,
    data: { connectionHandles: [saved] },
    internals: {
      positionAbsolute: { x: 20, y: 30 },
      handleBounds: { source: [handle, { ...handle, x: 999 }], target: [] },
    },
  } as unknown as InternalNode<Node<NodeData>>;
  const cache: HandleLookupCache = new WeakMap();
  const index = getNodeHandleLookup(node, cache);
  expect(getNodeHandleLookup(node, cache)).toBe(index);
  expect(index.measured.get('h')).toBe(handle);
  expect(index.saved.get('h')).toBe(saved);
  expect(getHandleCoordinatesByPosition(node, Position.Right, 'h', undefined, index)).toEqual(
    getHandleCoordinatesByPosition(node, Position.Right, 'h', undefined)
  );
  const custom = vi.fn(() => ({ x: 3, y: 4 }));
  getHandleCoordinatesByPosition(node, Position.Right, 'h', custom, index);
  expect(custom).toHaveBeenCalledWith(node, Position.Right, handle, index);
  expect(getNodeHandleLookup(node, new WeakMap())).not.toBe(index);
});
