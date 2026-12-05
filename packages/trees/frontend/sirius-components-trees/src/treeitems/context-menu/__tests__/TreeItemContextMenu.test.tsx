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

import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TreeItemContextMenu } from '../TreeItemContextMenu';
import { TreeItemContextMenuProps } from '../TreeItemContextMenu.types';

const state = vi.hoisted(() => ({ loading: false }));
vi.mock('@eclipse-sirius/sirius-components-core', () => ({
  useComponents: () => [],
  useData: () => ({ data: [] }),
  useSelectionTargets: () => ({ selectionTargets: [] }),
}));
vi.mock('@eclipse-sirius/sirius-components-palette', () => ({ usePalette: () => ({ isOpened: true }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../useContextMenuEntries', () => ({
  useContextMenuEntries: () => ({ loading: state.loading, contextMenuEntries: [] }),
}));
vi.mock('../DefaultMenuItem', () => ({ DefaultMenuItem: () => null }));
vi.mock('../DeleteMenuItem', () => ({ DeleteMenuItem: () => null }));
vi.mock('../RenameMenuItem', () => ({ RenameMenuItem: () => null }));
vi.mock('../../palette/TreeItemPalette', () => ({ TreeItemPalette: () => null }));

let root: Root;
let container: HTMLDivElement;
let anchor: HTMLButtonElement;
let height: number;
let props: TreeItemContextMenuProps;
const observers: {
  callback: ResizeObserverCallback;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}[] = [];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(public callback: ResizeObserverCallback) {
        observers.push(this);
      }
    }
  );
  state.loading = false;
  height = 40;
  container = document.createElement('div');
  anchor = document.createElement('button');
  document.body.append(container, anchor);
  root = createRoot(container);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = this === anchor ? window.innerHeight - 28 : Number.parseFloat(this.style.top) || 0;
    return { top, bottom: top, left: 20, right: 20, width: 0, height: 0, x: 20, y: top, toJSON: () => ({}) };
  });
  props = {
    menuAnchor: anchor,
    editingContextId: 'project',
    treeId: 'tree',
    item: {
      id: 'object',
      label: { styledStringFragments: [] },
      kind: 'object',
      iconURL: ['icon.svg'],
      hasChildren: false,
      children: [],
      expanded: false,
      editable: true,
      deletable: true,
      selectable: true,
    },
    readOnly: false,
    depth: 0,
    expanded: [],
    maxDepth: 0,
    selectedTreeItemIds: [],
    useTreePalette: false,
    selectTreeItems: vi.fn(),
    onExpandedElementChange: vi.fn(),
    enterEditingMode: vi.fn(),
    onClose: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  anchor.remove();
  observers.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function paper(): HTMLElement {
  const element = document.querySelector<HTMLElement>('#treeitem-contextmenu .MuiPaper-root');
  if (!element) throw new Error('Menu paper is missing');
  return element;
}

function growMenu() {
  const element = paper();
  const initialTop = Number.parseFloat(element.style.top);
  const observer = observers.find((observer) => observer.observe.mock.calls.some(([target]) => target === element));
  height = 200;
  act(() => observer?.callback([], observer as unknown as ResizeObserver));
  expect(Number.parseFloat(element.style.top)).toBeLessThan(initialTop);
  expect(Number.parseFloat(element.style.top) + height).toBeLessThanOrEqual(window.innerHeight - 16);
}

test('keeps asynchronously growing menu entries inside the viewport', () => {
  act(() => root.render(<TreeItemContextMenu {...props} />));
  growMenu();
});

test('observes the menu paper when it mounts after the initial query', () => {
  state.loading = true;
  act(() => root.render(<TreeItemContextMenu {...props} />));
  expect(observers).toHaveLength(0);
  state.loading = false;
  act(() => root.render(<TreeItemContextMenu {...props} />));
  growMenu();
});

test('disconnects the observer when switching to the tree palette', () => {
  act(() => root.render(<TreeItemContextMenu {...props} />));
  const observer = observers.find((observer) => observer.observe.mock.calls.some(([target]) => target === paper()));
  expect(observer).toBeDefined();
  act(() => root.render(<TreeItemContextMenu {...props} useTreePalette />));
  expect(observer!.disconnect).toHaveBeenCalled();
  expect(document.querySelector('#treeitem-contextmenu')).toBeNull();
});
