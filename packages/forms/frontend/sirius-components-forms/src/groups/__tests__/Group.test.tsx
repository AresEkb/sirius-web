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
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { GQLGroup } from '../../form/FormEventFragments.types';
import { CollapsibleGroupsContext, Group } from '../Group';

vi.mock('../../propertysections/PropertySection', () => ({ PropertySection: () => <div>Widget</div> }));
vi.mock('../../toolbaraction/ToolbarAction', () => ({
  ToolbarAction: () => <button>Action</button>,
}));

afterEach(cleanup);

const group: GQLGroup = {
  id: 'group',
  label: 'Properties',
  displayMode: 'LIST',
  toolbarActions: [],
  widgets: [],
  borderStyle: { color: null, lineStyle: 'solid', size: 0, radius: 0 },
  __typename: 'Group',
};

const content = <Group editingContextId="context" formId="form" group={group} readOnly={false} />;

test('keeps the boolean context compatible and leaves the first group expanded', () => {
  const { container, rerender } = render(
    <CollapsibleGroupsContext.Provider value={true}>{content}</CollapsibleGroupsContext.Provider>
  );
  expect(container.querySelector('details')?.open).toBe(true);
  rerender(
    <CollapsibleGroupsContext.Provider value={true}>
      <Group editingContextId="context" formId="form" group={group} readOnly={false} firstGroup />
    </CollapsibleGroupsContext.Provider>
  );
  expect(container.querySelector('details')).toBeNull();
  rerender(content);
  expect(container.querySelector('details')).toBeNull();
  expect(screen.getByText('Properties')).toBeDefined();
});

test('restores controlled collapse state on refresh and remount and reports toggles', () => {
  const setGroupCollapsed = vi.fn();
  const value = { collapsedGroups: new Set(['group']), setGroupCollapsed };
  const { container, rerender, unmount } = render(
    <CollapsibleGroupsContext.Provider value={value}>{content}</CollapsibleGroupsContext.Provider>
  );
  const details = container.querySelector('details')!;
  expect(details.open).toBe(false);
  details.open = true;
  fireEvent(details, new Event('toggle'));
  expect(setGroupCollapsed).toHaveBeenLastCalledWith('group', false);
  rerender(
    <CollapsibleGroupsContext.Provider value={{ ...value, collapsedGroups: new Set() }}>
      <Group editingContextId="context" formId="form" group={{ ...group }} readOnly={false} />
    </CollapsibleGroupsContext.Provider>
  );
  expect(details.open).toBe(true);
  unmount();
  const remounted = render(
    <CollapsibleGroupsContext.Provider value={value}>{content}</CollapsibleGroupsContext.Provider>
  );
  expect(remounted.container.querySelector('details')?.open).toBe(false);
});

test('keeps toolbar actions in the summary of a collapsed group', () => {
  render(
    <CollapsibleGroupsContext.Provider value={{ collapsedGroups: new Set(['group']), setGroupCollapsed: vi.fn() }}>
      <Group
        editingContextId="context"
        formId="form"
        group={{ ...group, toolbarActions: [{ id: 'action' } as GQLGroup['toolbarActions'][number]] }}
        readOnly={false}
      />
    </CollapsibleGroupsContext.Provider>
  );
  expect(screen.getByRole('button', { name: 'Action' }).closest('summary')).not.toBeNull();
});
