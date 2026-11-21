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
import { afterEach, expect, it, vi } from 'vitest';
import { useDynamicEdgeSelectionArea } from '../useDynamicEdgeSelectionArea';
const fixture = vi.hoisted(() => ({ state: null as unknown, listener: null as unknown, unsubscribe: vi.fn() }));
vi.mock('@xyflow/react', () => ({
  useStoreApi: () => ({
    getState: () => fixture.state,
    subscribe: (listener) => {
      fixture.listener = listener;
      return fixture.unsubscribe;
    },
  }),
}));
afterEach(cleanup);
it('changes only the edge layer on zoom and cleans up old roots and unmounts', () => {
  const root = document.createElement('div');
  root.innerHTML = '<div class="react-flow__edges"></div><div class="react-flow__nodes"></div>';
  const edge = root.firstElementChild as HTMLElement;
  fixture.state = { domNode: root, transform: [0, 0, 2] };
  const view = renderHook(() => useDynamicEdgeSelectionArea());
  expect(edge.style.getPropertyValue('--edge-selection-width')).toBe('10px');
  expect(root.style.getPropertyValue('--edge-selection-width')).toBe('');
  const update = fixture.listener as (state: unknown, previous: unknown) => void;
  const next = { domNode: root, transform: [0, 0, 4] };
  update(next, fixture.state);
  expect(edge.style.getPropertyValue('--edge-selection-width')).toBe('5px');
  const other = root.cloneNode(true) as HTMLElement;
  const last = other.firstElementChild as HTMLElement;
  update({ domNode: other, transform: [0, 0, 4] }, next);
  expect(edge.style.getPropertyValue('--edge-selection-width')).toBe('');
  expect(last.style.getPropertyValue('--edge-selection-width')).toBe('5px');
  view.unmount();
  expect(last.style.getPropertyValue('--edge-selection-width')).toBe('');
  expect(fixture.unsubscribe).toHaveBeenCalledOnce();
});
