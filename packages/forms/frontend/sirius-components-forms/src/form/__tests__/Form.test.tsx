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
import { createRef } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { Form } from '../Form';
import { FormHandle } from '../Form.types';
import { GQLForm, GQLPage } from '../FormEventFragments.types';

const state = vi.hoisted(() => ({ page: vi.fn() }));
vi.mock('../../pages/Page', () => ({
  Page: (props: { page: GQLPage }) => {
    state.page(props);
    return <div data-testid="page">{props.page.id}</div>;
  },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const page = (id: string, label: string): GQLPage => ({ id, label, groups: [], toolbarActions: [] });

test('mounting a ready form renders its page once, but refreshed pages still appear', () => {
  const form: GQLForm = { id: 'form', pages: [page('p', 'Main')] };
  const view = render(<Form editingContextId="project" form={form} initialSelectedPageLabel={null} readOnly={false} />);
  expect(state.page).toHaveBeenCalledTimes(1);
  const updated: GQLForm = { ...form, pages: [page('refreshed', 'Main')] };
  view.rerender(<Form editingContextId="project" form={updated} initialSelectedPageLabel={null} readOnly={false} />);
  expect(state.page.mock.calls.at(-1)?.[0].page).toBe(updated.pages[0]);
  expect(view.getByTestId('page').textContent).toBe('refreshed');
});

test('preserves selected page by label, falls back when removed, and handles empty pages', () => {
  const ref = createRef<FormHandle>();
  let form: GQLForm = { id: 'form', pages: [page('main', 'Main'), page('details', 'Details')] };
  const renderForm = () => (
    <Form ref={ref} editingContextId="project" form={form} initialSelectedPageLabel="Details" readOnly={false} />
  );
  const view = render(renderForm());
  expect(ref.current?.selectedPageLabel).toBe('Details');
  form = { ...form, pages: [page('new-main', 'Main'), page('new-details', 'Details')] };
  view.rerender(renderForm());
  expect(view.getByTestId('page').textContent).toBe('new-details');
  form = { ...form, pages: [page('fallback', 'Main')] };
  view.rerender(renderForm());
  expect(ref.current?.selectedPageLabel).toBe('Main');
  expect(view.getByTestId('page').textContent).toBe('fallback');
  form = { ...form, pages: [] };
  view.rerender(renderForm());
  expect(ref.current?.selectedPageLabel).toBeNull();
  expect(view.queryByTestId('page')).toBeNull();
});
