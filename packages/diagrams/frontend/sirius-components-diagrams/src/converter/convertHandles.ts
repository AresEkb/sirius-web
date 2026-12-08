/*******************************************************************************
 * Copyright (c) 2023, 2026 Obeo.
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
import { HandleType, Position } from '@xyflow/react';
import { GQLEdgeAnchorLayoutData, GQLHandleLayoutData } from '../graphql/subscription/diagramFragment.types';
import { GQLEdge } from '../graphql/subscription/edgeFragment.types';
import { GQLViewModifier } from '../graphql/subscription/nodeFragment.types';
import { ConnectionHandle } from '../renderer/handles/ConnectionHandles.types';

export const convertEdgeAnchorNodeHandles = (
  edge: GQLEdge,
  type: HandleType,
  edgeAnchorLayoutData: GQLEdgeAnchorLayoutData | undefined
): ConnectionHandle[] => {
  return [
    {
      id: `handle--${type}--${edge.id}--${0}`,
      edgeId: edge.id,
      index: 0,
      nodeId: edge.id,
      position: edgeAnchorLayoutData ? edgeAnchorLayoutData.handlePosition : Position.Left,
      XYPosition: null,
      type: type,
      isVirtualHandle: edge.state === GQLViewModifier.Hidden,
      isHidden: true,
      handleStyleTransform: null,
    },
  ];
};

export const convertHandles = (
  elementId: string,
  gqlEdges: GQLEdge[],
  handleLayoutData: GQLHandleLayoutData[]
): ConnectionHandle[] => {
  let sourceLayoutByEdge: Map<string, GQLHandleLayoutData> | undefined;
  let targetLayoutByEdge: Map<string, GQLHandleLayoutData> | undefined;
  if (handleLayoutData.length > 2) {
    sourceLayoutByEdge = new Map();
    targetLayoutByEdge = new Map();
    for (const layout of handleLayoutData) {
      const byEdge =
        layout.type === 'source' ? sourceLayoutByEdge : layout.type === 'target' ? targetLayoutByEdge : null;
      if (byEdge && !byEdge.has(layout.edgeId)) byEdge.set(layout.edgeId, layout);
    }
  }
  const connectionHandles: ConnectionHandle[] = [];
  let sourceHandlesCounter = 0;
  let targetHandlesCounter = 0;

  gqlEdges.forEach((edge) => {
    if (edge.sourceId === elementId) {
      const alreadyLaidOutSourceHandle = sourceLayoutByEdge
        ? sourceLayoutByEdge.get(edge.id)
        : handleLayoutData.find(
            (handleLayoutData) => handleLayoutData.edgeId === edge.id && handleLayoutData.type === 'source'
          );

      connectionHandles.push({
        id: `handle--source--${elementId}--${sourceHandlesCounter}`,
        edgeId: edge.id,
        index: 0,
        nodeId: elementId,
        position: alreadyLaidOutSourceHandle ? <Position>alreadyLaidOutSourceHandle.handlePosition : Position.Left,
        XYPosition:
          alreadyLaidOutSourceHandle && (alreadyLaidOutSourceHandle.position.x || alreadyLaidOutSourceHandle.position.y)
            ? alreadyLaidOutSourceHandle.position
            : null,
        type: 'source',
        isVirtualHandle: edge.state === GQLViewModifier.Hidden,
        isHidden: true,
        handleStyleTransform: null,
      });
      sourceHandlesCounter += 1;
    }

    if (edge.targetId === elementId) {
      const alreadyLaidOutTargetHandle = targetLayoutByEdge
        ? targetLayoutByEdge.get(edge.id)
        : handleLayoutData.find(
            (handleLayoutData) => handleLayoutData.edgeId === edge.id && handleLayoutData.type === 'target'
          );

      connectionHandles.push({
        id: `handle--target--${elementId}--${targetHandlesCounter}`,
        edgeId: edge.id,
        index: 0,
        nodeId: elementId,
        position: alreadyLaidOutTargetHandle ? <Position>alreadyLaidOutTargetHandle.handlePosition : Position.Left,
        XYPosition:
          alreadyLaidOutTargetHandle && (alreadyLaidOutTargetHandle.position.x || alreadyLaidOutTargetHandle.position.y)
            ? alreadyLaidOutTargetHandle.position
            : null,
        type: 'target',
        isVirtualHandle: edge.state === GQLViewModifier.Hidden,
        isHidden: true,
        handleStyleTransform: null,
      });
      targetHandlesCounter += 1;
    }
  });

  connectionHandles.push({
    id: `handle--source--${elementId}--${sourceHandlesCounter}`,
    edgeId: '',
    index: 0,
    nodeId: elementId,
    position: Position.Right,
    type: 'source',
    XYPosition: null,
    isVirtualHandle: true,
    isHidden: true,
    handleStyleTransform: null,
  });

  connectionHandles.push({
    id: `handle--target--${elementId}--${targetHandlesCounter}`,
    edgeId: '',
    index: 0,
    nodeId: elementId,
    position: Position.Left,
    type: 'target',
    XYPosition: null,
    isVirtualHandle: true,
    isHidden: true,
    handleStyleTransform: null,
  });

  return connectionHandles;
};
