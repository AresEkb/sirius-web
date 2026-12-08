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
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useStableDiagramCallbacks } from '../useStableDiagramCallbacks';
import { ConnectorPaletteContext, ConnectorPaletteContextProvider } from '../connector/context/ConnectorPaletteContext';
import { useContext } from 'react';
vi.mock('@xyflow/react', async (original) => ({
  ...(await original<typeof import('@xyflow/react')>()),
  useStore: () => false,
}));
afterEach(cleanup);
it('keeps callbacks stable but calls the latest committed handler and preserves absent callbacks', () => {
  const first = vi.fn(),
    second = vi.fn();
  const view = renderHook(({ onNodesChange }) => useStableDiagramCallbacks({ onNodesChange }), {
    initialProps: { onNodesChange: first },
  });
  const callback = view.result.current.onNodesChange!;
  callback([]);
  expect(first).toHaveBeenCalledOnce();
  view.rerender({ onNodesChange: second });
  expect(view.result.current.onNodesChange).toBe(callback);
  callback([]);
  expect(second).toHaveBeenCalledOnce();
  expect(view.result.current.onEdgeClick).toBeUndefined();
});
it('does not republish equal connector candidates or a context on parent rerenders', () => {
  const view = renderHook(() => useContext(ConnectorPaletteContext), { wrapper: ConnectorPaletteContextProvider });
  const initial = view.result.current;
  view.rerender();
  expect(view.result.current).toBe(initial);
  act(() => initial.setCandidateDescriptionIds(['a', 'b']));
  const next = view.result.current;
  act(() => next.setCandidateDescriptionIds(['a', 'b']));
  expect(view.result.current).toBe(next);
  act(() => next.setCandidateDescriptionIds(['b', 'a']));
  expect(view.result.current.candidateDescriptionIds).toEqual(['b', 'a']);
});
