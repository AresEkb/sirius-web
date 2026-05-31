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
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSchema, graphql, print } from 'graphql';
import { describe, expect, it } from 'vitest';
import { invokeSingleClickTreeItemContextMenuEntryMutation } from '../useInvokeSingleClickContextMenuEntry';

// Keep the response union, success payload and input tied to the backend contract.
const treeSchema = readFileSync(
  resolve(
    __dirname,
    '../../../../../../backend/sirius-components-collaborative-trees/src/main/resources/schema/tree.graphqls'
  ),
  'utf8'
);
const coreSchema = readFileSync(
  resolve(
    __dirname,
    '../../../../../../../core/backend/sirius-components-collaborative/src/main/resources/schema/core.graphqls'
  ),
  'utf8'
);
const declarations = (source: string, names: string[]) =>
  names.map((name) => {
    const declaration = source.slice(source.indexOf(name)).split('\n\n')[0];
    if (!declaration.startsWith(name)) throw new Error(`Missing backend schema declaration: ${name}`);
    return declaration;
  });
const definitions = [
  ...declarations(treeSchema, [
    'input InvokeSingleClickTreeItemContextMenuEntryInput',
    'union InvokeSingleClickTreeItemContextMenuEntryPayload',
    'type InvokeSingleClickTreeItemContextMenuEntrySuccessPayload',
  ]),
  ...declarations(coreSchema, ['type ErrorPayload', 'type SuccessPayload', 'type Message', 'enum Level']),
];
const schema = buildSchema(`
  type Query { unused: Boolean }
  type Mutation {
    invokeSingleClickTreeItemContextMenuEntry(input: InvokeSingleClickTreeItemContextMenuEntryInput!): InvokeSingleClickTreeItemContextMenuEntryPayload!
  }
  type WorkbenchSelection { entries: [WorkbenchSelectionEntry!]! }
  type WorkbenchSelectionEntry { id: ID! }
  ${definitions.join('\n')}
`);

describe('tree context-menu mutation', () => {
  it('accepts the backend success type and reads messages, selection and expanded items', async () => {
    const payload = {
      __typename: 'InvokeSingleClickTreeItemContextMenuEntrySuccessPayload',
      id: 'request',
      messages: [{ body: 'Created', level: 'INFO' }],
      newSelection: { entries: [{ id: 'created-object' }] },
      treeItemIdsToExpand: ['parent'],
    };
    const result = await graphql({
      schema,
      source: print(invokeSingleClickTreeItemContextMenuEntryMutation),
      rootValue: { invokeSingleClickTreeItemContextMenuEntry: () => payload },
      variableValues: {
        input: {
          id: 'request',
          editingContextId: 'project',
          representationId: 'tree',
          treeItemId: 'parent',
          menuEntryId: 'create',
        },
      },
    });
    expect(result.errors).toBeUndefined();
    expect(result.data?.invokeSingleClickTreeItemContextMenuEntry).toEqual({
      __typename: payload.__typename,
      messages: payload.messages,
      newSelection: payload.newSelection,
      treeItemIdsToExpand: payload.treeItemIdsToExpand,
    });
  });
});
