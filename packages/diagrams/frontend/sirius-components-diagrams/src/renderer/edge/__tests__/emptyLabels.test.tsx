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
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DraggableEdgeLabels } from '../DraggableEdgeLabels';
import { DraggableEdgeLabelsProps } from '../DraggableEdgeLabels.types';
const fixture = vi.hoisted(() => ({ edited: null as string | null, mounted: vi.fn() }));
vi.mock('../../direct-edit/useDiagramDirectEdit', () => ({
  useDiagramDirectEdit: () => ({ currentlyEditedLabelId: fixture.edited }),
}));
vi.mock('@xyflow/react', async (original) => ({
  ...(await original<typeof import('@xyflow/react')>()),
  useStore: () => 1,
  EdgeLabelRenderer: ({ children }) => children,
}));
vi.mock('../../move/useLabelMove', () => ({ useLabelMove: () => ({}) }));
vi.mock('../../move/useLabelResize', () => ({ useLabelResize: () => ({}) }));
vi.mock('../DraggableResizableLabel', () => ({
  DraggableResizableLabel: () => {
    fixture.mounted();
    return null;
  },
}));
afterEach(cleanup);
it('skips empty labels but preserves their controller after direct editing', () => {
  const label = { id: 'label', text: '', iconURL: [], style: { visibility: 'visible' }, position: { x: 0, y: 0 } };
  const props = { data: { label }, edgeCenterPosition: { x: 0, y: 0 } } as unknown as DraggableEdgeLabelsProps;
  const view = render(<DraggableEdgeLabels {...props} />);
  expect(fixture.mounted).not.toHaveBeenCalled();
  fixture.edited = 'label';
  view.rerender(<DraggableEdgeLabels {...props} />);
  expect(fixture.mounted).toHaveBeenCalledTimes(1);
  fixture.edited = null;
  view.rerender(<DraggableEdgeLabels {...props} />);
  expect(fixture.mounted).toHaveBeenCalledTimes(2);
  view.unmount();
  fixture.mounted.mockClear();
  const display = render(
    <DraggableEdgeLabels {...props} data={{ ...props.data, label: { ...props.data.label!, text: 'caption' } }} />
  );
  expect(fixture.mounted).toHaveBeenCalledTimes(1);
  display.rerender(<DraggableEdgeLabels {...props} />);
  expect(fixture.mounted).toHaveBeenCalledTimes(1);
});
