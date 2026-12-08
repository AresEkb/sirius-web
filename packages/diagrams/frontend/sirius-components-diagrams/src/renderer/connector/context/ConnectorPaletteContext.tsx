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

import { ReactFlowState, useStore } from '@xyflow/react';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ConnectorPaletteContextProviderProps,
  ConnectorPaletteContextProviderState,
  ConnectorPaletteContextValue,
} from './ConnectorPaletteContext.types';

const defaultValue: ConnectorPaletteContextValue = {
  x: null,
  y: null,
  isOpened: false,
  sourceDiagramElementId: null,
  targetDiagramElementId: null,
  candidateDescriptionIds: [],
  isConnectionInProgress: false,
  setCandidateDescriptionIds: () => {},
  hideConnectorPalette: () => {},
  showConnectorPalette: () => {},
};

const isConnectionInProgressSelector = (state: ReactFlowState) =>
  state.connection.inProgress && !!state.connection.fromHandle.id?.startsWith('creation');
export const ConnectorPaletteContext = React.createContext<ConnectorPaletteContextValue>(defaultValue);

export const ConnectorPaletteContextProvider = ({ children }: ConnectorPaletteContextProviderProps) => {
  const [state, setState] = useState<ConnectorPaletteContextProviderState>({
    x: null,
    y: null,
    isOpened: false,
    sourceDiagramElementId: null,
    targetDiagramElementId: null,
    candidateDescriptionIds: [],
  });

  const showPalette = useCallback(
    (x: number, y: number, sourceDiagramElementId: string, targetDiagramElementId: string) => {
      setState((prevState) => ({ ...prevState, x, y, isOpened: true, sourceDiagramElementId, targetDiagramElementId }));
    },
    []
  );

  const hidePalette = useCallback(() => {
    if (state.isOpened) {
      setState((prevState) => ({
        ...prevState,
        x: null,
        y: null,
        isOpened: false,
        sourceDiagramElementId: null,
        targetDiagramElementId: null,
      }));
    }
  }, [state.isOpened]);

  const setCandidateDescriptionIds = useCallback((candidateDescriptionIds: string[]) => {
    setState((prevState) => {
      const previous = prevState.candidateDescriptionIds;
      if (
        previous.length === candidateDescriptionIds.length &&
        previous.every((id, index) => id === candidateDescriptionIds[index])
      )
        return prevState;
      return { ...prevState, candidateDescriptionIds };
    });
  }, []);

  const isConnectionInProgress = useStore((state) => isConnectionInProgressSelector(state));
  return (
    <ConnectorPaletteContext.Provider
      value={useMemo(
        () => ({
          x: state.x,
          y: state.y,
          isOpened: state.isOpened,
          sourceDiagramElementId: state.sourceDiagramElementId,
          targetDiagramElementId: state.targetDiagramElementId,
          candidateDescriptionIds: state.candidateDescriptionIds,
          isConnectionInProgress,
          showConnectorPalette: showPalette,
          hideConnectorPalette: hidePalette,
          setCandidateDescriptionIds,
        }),
        [state, isConnectionInProgress, showPalette, hidePalette, setCandidateDescriptionIds]
      )}>
      {children}
    </ConnectorPaletteContext.Provider>
  );
};
