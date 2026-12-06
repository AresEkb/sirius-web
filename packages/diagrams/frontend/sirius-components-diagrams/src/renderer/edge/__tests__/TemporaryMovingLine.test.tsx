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
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DraggableData } from 'react-draggable';
import { afterEach, expect, test, vi } from 'vitest';
import { TemporaryMovingLine } from '../BendPoint';

const state = vi.hoisted(() => ({ zoom: 1 }));
vi.mock('@xyflow/react', () => ({ useStore: () => state.zoom }));
afterEach(cleanup);
for (const zoom of [0.5, 1, 2]) {
  for (const direction of ['x', 'y']) {
    test(`${direction} segment follows absolute pointer displacement at zoom ${zoom} with batched moves`, () => {
      state.zoom = zoom;
      const onDrag = vi.fn<(point: DraggableData) => void>();
      const onStop = vi.fn<(point: DraggableData) => void>();
      const props = {
        x: 100,
        y: 80,
        direction,
        segmentLength: 100,
        index: 1,
        onDragStart: vi.fn(),
        onDrag,
        onDragStop: onStop,
      };
      const coordinate = direction === 'y' ? 'x' : 'y';
      const initial = props[coordinate];
      const pointer = (delta: number) => ({
        clientX: 300 + (direction === 'y' ? delta : 0),
        clientY: 200 + (direction === 'x' ? delta : 0),
      });
      const { getByTestId, rerender } = render(
        <svg>
          <TemporaryMovingLine {...props} />
        </svg>
      );
      const rect = getByTestId('temporary-moving-line-1');
      fireEvent.mouseDown(rect, { button: 0, clientX: 300, clientY: 200 });
      expect(rect.classList.contains('react-draggable')).toBe(true);
      expect(rect.classList.contains('react-draggable-dragging')).toBe(true);
      act(() => {
        for (const dx of [30, -40, 60, -20, 50]) {
          document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, ...pointer(dx) }));
        }
      });
      expect(onDrag.mock.calls.map(([point]) => point[coordinate])).toEqual(
        [30, -40, 60, -20, 50].map((delta) => initial + delta / zoom)
      );
      // A geometry update between events must not rebase the gesture's origin.
      rerender(
        <svg>
          <TemporaryMovingLine {...props} {...{ [coordinate]: initial + 50 / zoom }} />
        </svg>
      );
      fireEvent.mouseMove(document, pointer(0));
      expect(onDrag.mock.calls.at(-1)?.[0][coordinate]).toBe(initial);
      fireEvent.mouseUp(document, pointer(0));
      expect(onStop.mock.calls[0]?.[0][coordinate]).toBe(initial);
      expect(rect.classList.contains('react-draggable')).toBe(true);
      expect(rect.classList.contains('react-draggable-dragging')).toBe(false);
    });
  }
}
