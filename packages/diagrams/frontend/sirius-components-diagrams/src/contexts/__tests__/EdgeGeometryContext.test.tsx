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
import { act, cleanup, render } from '@testing-library/react';
import { Position } from '@xyflow/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EdgeGeometryContext, EdgeGeometryContextProvider } from '../EdgeGeometryContext';
import { EdgeGeometryContextValue } from '../EdgeGeometryContext.types';

const fixture = vi.hoisted(() => ({ store: () => ({}), save: vi.fn() }));
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@xyflow/react')>()),
  useStoreApi: () => ({ getState: () => ({ nodeLookup: new Map() }) }),
}));
vi.mock('../../representation/useStore', () => ({ useStore: () => fixture.store() }));
vi.mock('../../renderer/edge/geometry/resolveEdgeGeometry', () => ({
  resolveEdgeGeometryInput: () => ({
    edgeId: 'edge',
    source: { x: 100, y: 50 },
    target: { x: 300, y: 50 },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
    customEdge: false,
    bendingPoints: [],
    sourceNode: { id: 'source', width: 100, height: 100, internals: { positionAbsolute: { x: 0, y: 0 } } },
    targetNode: { id: 'target', width: 100, height: 100, internals: { positionAbsolute: { x: 300, y: 0 } } },
  }),
}));
vi.mock('../../renderer/edge/geometry/useEdgeDragStopHandler', () => ({
  useEdgeDragStopHandler: () => ({ handleDragStop: fixture.save }),
  setConnectionHandlesHidden: (nodes) => nodes,
}));

afterEach(cleanup);

describe('auto-routed edge gestures', () => {
  for (const segment of [false, true]) {
    for (const moved of [false, true]) {
      it(`persists only actual movement (segment=${segment}, moved=${moved})`, () => {
        fixture.save.mockReset();
        let controls: EdgeGeometryContextValue;
        let edges: any[];
        function Probe() {
          controls = React.useContext(EdgeGeometryContext);
          return null;
        }
        function Editor() {
          const [currentEdges, setEdges] = React.useState([
            { id: 'edge', type: 'manhattan', selected: true, data: { bendingPoints: [] } },
          ]);
          edges = currentEdges;
          fixture.store = () => ({ getEdges: () => currentEdges, setEdges, setNodes: () => {} });
          return (
            <EdgeGeometryContextProvider>
              <Probe />
            </EdgeGeometryContextProvider>
          );
        }
        render(<Editor />);
        const originalBends = edges![0].data.bendingPoints;
        act(() => controls!.onDragStart('edge', 0, 'x', segment));
        if (moved) {
          act(() => {
            if (segment) controls!.onTemporaryLineDrag('edge', { x: 200, y: 60 }, 0, 'x');
            else controls!.onBendingPointDrag('edge', { x: 200, y: 60 }, 0, 'x');
          });
        }
        act(() => {
          if (segment) controls!.onTemporaryLineDragStop('edge', { x: 200, y: 60 }, 0);
          else controls!.onBendingPointDragStop('edge', { x: 200, y: 60 }, 0);
        });
        expect(fixture.save).toHaveBeenCalledTimes(moved ? 1 : 0);
        if (!moved) {
          expect(edges![0].data.bendingPoints).toBe(originalBends);
          expect(edges![0].data.edgeDragData).toBeUndefined();
        }
      });
    }
  }
});
