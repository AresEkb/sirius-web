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

import { Position } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import type { FloatingEdgeEndpointContext } from '../../layout/LayoutEngine.types';
import {
  canAlignEdgeHandle,
  resolveFloatingEdgeEndpoints,
  resolveFloatingOrthogonalRoute,
} from '../FloatingEdgeEndpoints';

type EndpointInput = Parameters<typeof resolveFloatingEdgeEndpoints>[0];

const endpoint = (x: number, y: number, metadata: boolean): EndpointInput => ({
  // Endpoint resolution only reads geometry and connection handles.
  node: {
    id: `${x},${y}`,
    position: { x, y },
    width: 120,
    height: 80,
    data: { connectionHandles: [] },
    internals: { positionAbsolute: metadata ? { x, y, __typename: 'Position' } : { x, y } },
  } as unknown as EndpointInput['node'],
  handler: {
    resolveFloatingEdgeEndpoint: ({ bounds, reference, endpoint }: FloatingEdgeEndpointContext) => ({
      point: { x: bounds.x + (endpoint === 'source' ? bounds.width : 0), y: reference.y },
      position: endpoint === 'source' ? Position.Right : Position.Left,
    }),
  } as EndpointInput['handler'],
  handleId: 'automatic',
  handlePoint: { x: 0, y: 0 },
  position: Position.Right,
});

describe.each([false, true])('floating endpoints with GraphQL metadata: %s', (metadata) => {
  it('resolves aligned automatic endpoints', () => {
    expect(
      resolveFloatingEdgeEndpoints(endpoint(100, 100, metadata), endpoint(300, 100, metadata), 'orthogonal', [])
    ).toEqual({
      source: { point: { x: 220, y: 140 }, position: Position.Right },
      target: { point: { x: 300, y: 140 }, position: Position.Left },
    });
  });

  it('generates a stable orthogonal route for offset nodes', () => {
    expect(
      resolveFloatingOrthogonalRoute(endpoint(100, 100, metadata), endpoint(300, 110, metadata), (from, to) => [
        { x: 260, y: from.point.y },
        { x: 260, y: to.point.y },
      ])
    ).toEqual({
      terminals: {
        source: { point: { x: 220, y: 140 }, position: Position.Right },
        target: { point: { x: 300, y: 150 }, position: Position.Left },
      },
      bendingPoints: [
        { x: 260, y: 140 },
        { x: 260, y: 150 },
      ],
    });
  });
});

describe.each(['source', 'target'] as const)('invalid %s bounds', (side) => {
  it.each([
    ['x', Number.NaN],
    ['y', Number.POSITIVE_INFINITY],
    ['width', Number.NaN],
    ['height', Number.POSITIVE_INFINITY],
    ['width', 0],
    ['height', -1],
  ] as const)('rejects %s = %s even with metadata', (field, value) => {
    const source = endpoint(100, 100, true);
    const target = endpoint(300, 110, true);
    const invalid = side === 'source' ? source : target;
    if (field === 'x' || field === 'y') invalid.node.internals.positionAbsolute[field] = value;
    else invalid.node[field] = value;
    expect(resolveFloatingEdgeEndpoints(source, target, 'orthogonal', [])).toEqual({});
    expect(resolveFloatingOrthogonalRoute(source, target, () => [])).toBeUndefined();
  });
});

it('uses supplied saved-handle indexes for fixed endpoints and custom alignment', () => {
  const source = endpoint(100, 100, false),
    target = endpoint(300, 100, false);
  const saved = {
    id: 'automatic',
    XYPosition: { x: 1, y: 2 },
  } as unknown as import('../../handles/ConnectionHandles.types').ConnectionHandle;
  const handles = { measured: new Map(), saved: new Map([['automatic', saved]]) };
  expect(canAlignEdgeHandle(source.node, 'automatic', source.handler, handles)).toBe(false);
  const resolve = resolveFloatingEdgeEndpoints({ ...source, handles }, target, 'orthogonal', []);
  expect(resolve.source).toBeUndefined();
  let observed: unknown;
  const handler = {
    ...source.handler,
    canAlignEdgeHandle: (_node, _id, index) => {
      observed = index;
      return true;
    },
  } as NonNullable<typeof source.handler>;
  const automatic = { measured: new Map(), saved: new Map() };
  expect(canAlignEdgeHandle(source.node, 'automatic', handler, automatic)).toBe(true);
  expect(observed).toBe(automatic);
});
