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
import { Edge, Node, ReactFlowProps } from '@xyflow/react';
import { useInsertionEffect, useMemo, useRef } from 'react';
import { EdgeData, NodeData } from './DiagramRenderer.types';

type Props = ReactFlowProps<Node<NodeData>, Edge<EdgeData>>;
const callbackKeys = [
  'onNodeClick',
  'onNodeDoubleClick',
  'onNodeMouseEnter',
  'onNodeMouseMove',
  'onNodeMouseLeave',
  'onNodeContextMenu',
  'onEdgeClick',
  'onEdgeDoubleClick',
  'onEdgeMouseEnter',
  'onEdgeMouseMove',
  'onEdgeMouseLeave',
  'onEdgeContextMenu',
  'onReconnect',
  'onReconnectStart',
  'onReconnectEnd',
  'onNodesChange',
  'onEdgesChange',
] as const;

/** Stable renderer props delegate to the latest committed handlers, including customizers. */
export const useStableDiagramCallbacks = (props: Props): Props => {
  const latest = useRef(props);
  useInsertionEffect(() => {
    latest.current = props;
  }, [props]);
  const callbacks = useMemo(
    () =>
      Object.fromEntries(
        callbackKeys.map((key) => [
          key,
          (...args: unknown[]) => {
            const callback = latest.current[key];
            if (typeof callback === 'function') return Reflect.apply(callback, undefined, args);
          },
        ])
      ),
    []
  );
  return {
    ...props,
    ...Object.fromEntries(
      callbackKeys.map((key) => [key, typeof props[key] === 'function' ? callbacks[key] : props[key]])
    ),
  };
};
