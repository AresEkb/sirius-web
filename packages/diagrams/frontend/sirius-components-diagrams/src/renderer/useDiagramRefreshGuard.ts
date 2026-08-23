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

import { useEffect, useRef } from 'react';

/** Keep delayed layout results and echoes from replacing a newer semantic snapshot. */
export const useDiagramRefreshGuard = () => {
  const pendingRefreshRef = useRef<object | null>(null);
  const latestRefreshIdRef = useRef<string | null>(null);
  const obsoleteRefreshIdsRef = useRef(new Set<string>());

  useEffect(
    () => () => {
      pendingRefreshRef.current = null;
    },
    []
  );

  const canApplyLayout = (inputId: string): boolean =>
    pendingRefreshRef.current === null && !obsoleteRefreshIdsRef.current.has(inputId);

  const beginRefresh = (inputId: string): (() => boolean) => {
    if (latestRefreshIdRef.current !== null && latestRefreshIdRef.current !== inputId) {
      obsoleteRefreshIdsRef.current.add(latestRefreshIdRef.current);
    }
    latestRefreshIdRef.current = inputId;
    const refresh = {};
    pendingRefreshRef.current = refresh;

    return () => {
      if (pendingRefreshRef.current !== refresh) {
        return false;
      }
      pendingRefreshRef.current = null;
      return true;
    };
  };

  return { canApplyLayout, beginRefresh };
};
