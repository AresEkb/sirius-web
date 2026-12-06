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
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { afterEach, expect, test, vi } from 'vitest';
import { EdgeLabel } from '../../DiagramRenderer.types';
import { DraggableResizableLabel } from '../DraggableResizableLabel';

vi.mock('../../Label', () => ({ Label: () => null }));
afterEach(cleanup);
for (const position of [
  { x: 100, y: 80 },
  { x: 0, y: 80 },
  { x: 100, y: 0 },
]) {
  test(`persists zero coordinates and ignores clicks at ${JSON.stringify(position)}`, () => {
    const stopped = vi.fn();
    const props = {
      id: 'edge',
      label: { width: 100, height: 80, text: 'Task', iconURL: [] } as unknown as EdgeLabel,
      position,
      onDragStop: stopped,
      onResizeStop: vi.fn(),
      zoom: 1,
      readOnly: false,
      selected: false,
      faded: false,
      resizeHandlePosition: 'se' as const,
      transform: '',
    };
    const view = render(
      <ReactFlowProvider>
        <DraggableResizableLabel {...props} />
      </ReactFlowProvider>
    );
    const target = view.container.querySelector('.react-draggable');
    if (!target) throw new Error('Missing draggable label');
    const pointer = (dx = 0) => ({ button: 0, clientX: 300 + dx, clientY: 200 });
    fireEvent.mouseDown(target, pointer());
    fireEvent.mouseUp(document, pointer());
    expect(stopped).not.toHaveBeenCalled();
    fireEvent.mouseDown(target, pointer());
    fireEvent.mouseMove(document, pointer(-100));
    fireEvent.mouseUp(document, pointer(-100));
    expect(stopped.mock.calls[0]?.[1]).toMatchObject({ x: position.x - 100, y: position.y });
  });
}
