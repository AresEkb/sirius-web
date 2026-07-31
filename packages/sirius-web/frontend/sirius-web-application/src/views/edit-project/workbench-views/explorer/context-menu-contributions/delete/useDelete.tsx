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
import { gql, useMutation } from '@apollo/client';
import { useDeletionConfirmationDialog, useReporting, useSelection } from '@eclipse-sirius/sirius-components-core';
import { GQLTreeItem } from '@eclipse-sirius/sirius-components-trees';
import { useRef } from 'react';
import {
  GQLDeleteTreeItemData,
  GQLDeleteTreeItemInput,
  GQLDeleteTreeItemVariables,
  UseDeleteValue,
} from './useDelete.types';

const deleteTreeItemMutation = gql`
  mutation deleteTreeItem($input: DeleteTreeItemInput!) {
    deleteTreeItem(input: $input) {
      __typename
      ... on SuccessPayload {
        messages {
          body
          level
        }
      }
      ... on ErrorPayload {
        messages {
          body
          level
        }
      }
    }
  }
`;

export const useDelete = (): UseDeleteValue => {
  const [deleteTreeItem, result] = useMutation<GQLDeleteTreeItemData, GQLDeleteTreeItemVariables>(
    deleteTreeItemMutation
  );
  useReporting(result, (payload) => payload.deleteTreeItem);
  const { selection, setSelection } = useSelection();
  /*
   * The menu closes as soon as the deletion is confirmed, so this hook's owner may be gone by the
   * time the mutation answers: what the selection holds is read from a ref, and the selection is
   * freed of the deleted item on the mutation's own promise rather than in an effect.
   */
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const { showDeletionConfirmation } = useDeletionConfirmationDialog();
  const handleDelete = (editingContextId: string, treeId: string, item: GQLTreeItem) => {
    if (item.deletable) {
      const input: GQLDeleteTreeItemInput = {
        id: crypto.randomUUID(),
        editingContextId,
        representationId: treeId,
        treeItemId: item.id,
      };
      showDeletionConfirmation(() => {
        deleteTreeItem({ variables: { input } }).then((result) => {
          const payload = result.data?.deleteTreeItem;
          if (payload && payload.__typename !== 'ErrorPayload') {
            /*
             * A deleted object cannot be pointed at any more: it leaves the selection, so that no
             * view goes on offering the properties or the tools of an object which is gone.
             */
            const entries = selectionRef.current.entries;
            if (entries.some((entry) => entry.id === item.id)) {
              setSelection({ entries: entries.filter((entry) => entry.id !== item.id) });
            }
          }
        });
      });
    }
  };

  return {
    handleDelete,
  };
};
