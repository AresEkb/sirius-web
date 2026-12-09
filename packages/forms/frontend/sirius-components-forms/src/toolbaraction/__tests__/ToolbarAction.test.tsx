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
import { MockedProvider } from '@apollo/client/testing';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { GQLToolbarAction } from '../../form/FormEventFragments.types';
import { ToolbarAction } from '../ToolbarAction';

vi.mock('../../propertysections/HelpTooltip', () => ({
  HelpTooltip: ({ children }: { children: ReactNode }) => <div data-testid="help-tooltip">{children}</div>,
}));

afterEach(cleanup);

const widget: GQLToolbarAction = {
  id: 'action',
  label: 'Run action',
  buttonLabel: null,
  imageURL: null,
  iconURL: [],
  __typename: 'ToolbarAction',
  diagnostics: [],
  hasHelpText: false,
  readOnly: false,
  style: {
    backgroundColor: null,
    foregroundColor: null,
    fontSize: null,
    italic: null,
    bold: null,
    underline: null,
    strikeThrough: null,
  },
};

test.each([false, true])('shows the label tooltip for an icon-only action (readOnly: %s)', async (readOnly) => {
  render(
    <MockedProvider>
      <ToolbarAction editingContextId="context" formId="form" widget={widget} readOnly={readOnly} />
    </MockedProvider>
  );
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Run action' });
  expect(button.disabled).toBe(readOnly);
  expect(screen.queryByTestId('help-tooltip')).toBeNull();
  await userEvent.hover(button.parentElement!);
  expect((await screen.findByRole('tooltip')).textContent).toBe('Run action');
});

test('keeps the help tooltip when help text is available', () => {
  render(
    <MockedProvider>
      <ToolbarAction
        editingContextId="context"
        formId="form"
        widget={{ ...widget, hasHelpText: true }}
        readOnly={false}
      />
    </MockedProvider>
  );
  expect(screen.getByTestId('help-tooltip').contains(screen.getByRole('button', { name: 'Run action' }))).toBe(true);
});
