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
import { afterEach, expect, test, vi } from 'vitest';
import { DiagramRepresentation } from '../DiagramRepresentation';

const { queryResult } = vi.hoisted(() => ({
  queryResult: { loading: false, data: undefined as unknown, error: undefined },
}));

vi.mock('@apollo/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@apollo/client')>()),
  useQuery: () => queryResult,
}));

afterEach(cleanup);

test.each([
  undefined,
  { viewer: null },
  { viewer: { editingContext: null } },
  { viewer: { editingContext: { representation: null } } },
  { viewer: { editingContext: { representation: { description: null } } } },
])('renders an empty placeholder for unavailable diagram data: %j', (data) => {
  queryResult.data = data;
  const { container } = render(
    <DiagramRepresentation
      editingContextId="context"
      representationId="diagram"
      readOnly={false}
      onRepresentationUnavailable={vi.fn()}
    />
  );
  expect(container.innerHTML).toBe('<div></div>');
});
