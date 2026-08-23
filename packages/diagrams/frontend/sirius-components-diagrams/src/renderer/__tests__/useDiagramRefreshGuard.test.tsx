/*******************************************************************************
 * Copyright (c) 2026 Denis Nikiforov.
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

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useDiagramRefreshGuard } from '../useDiagramRefreshGuard';

beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

const mountGuard = () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  let guard: ReturnType<typeof useDiagramRefreshGuard>;
  const Harness = () => {
    guard = useDiagramRefreshGuard();
    return null;
  };
  act(() => root.render(<Harness />));
  const unmount = () => act(() => root.unmount());
  cleanups.push(unmount);
  return {
    get current() {
      return guard;
    },
    rerender: () => act(() => root.render(<Harness />)),
    unmount: () => {
      cleanups.splice(cleanups.indexOf(unmount), 1);
      unmount();
    },
  };
};

describe('diagram refresh ordering', () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    it(`applies only the latest undo/redo result when callbacks finish ${order.join(', ')}`, () => {
      const hook = mountGuard();
      const complete = [hook.current.beginRefresh('undo'), hook.current.beginRefresh('redo')];
      hook.rerender();
      const applied: number[] = [];
      order.forEach((index) => {
        if (complete[index]()) {
          applied.push(index);
        }
      });
      expect(applied).toEqual([1]);
    });
  }

  it('ignores a previous layout echo while a newer creation is being laid out', () => {
    const hook = mountGuard();
    expect(hook.current.beginRefresh('appearance')()).toBe(true);
    const completeCreation = hook.current.beginRefresh('creation');
    expect(hook.current.canApplyLayout('appearance')).toBe(false);
    expect(completeCreation()).toBe(true);
  });

  it('ignores obsolete layout echoes even after the latest refresh completes', () => {
    const hook = mountGuard();
    expect(hook.current.beginRefresh('undo')()).toBe(true);
    expect(hook.current.beginRefresh('redo')()).toBe(true);
    expect(hook.current.canApplyLayout('undo')).toBe(false);
    expect(hook.current.canApplyLayout('redo')).toBe(true);
  });

  it('applies independent user layout updates when no refresh is pending', () => {
    const hook = mountGuard();
    expect(hook.current.canApplyLayout('drag-before-refresh')).toBe(true);
    const complete = hook.current.beginRefresh('refresh');
    expect(hook.current.canApplyLayout('refresh')).toBe(false);
    expect(complete()).toBe(true);
    expect(hook.current.canApplyLayout('user-drag')).toBe(true);
  });

  it('does not apply or persist a pending layout after unmount', () => {
    const hook = mountGuard();
    const complete = hook.current.beginRefresh('pending');
    hook.unmount();
    expect(complete()).toBe(false);
  });

  it('allows only one completion of a refresh', () => {
    const hook = mountGuard();
    const complete = hook.current.beginRefresh('refresh');
    expect(complete()).toBe(true);
    expect(complete()).toBe(false);
  });
});
