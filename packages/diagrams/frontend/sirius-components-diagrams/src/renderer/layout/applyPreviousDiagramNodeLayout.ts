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
import { Node } from '@xyflow/react';
import { GQLNodeLayoutData } from '../../graphql/subscription/diagramFragment.types';
import { NodeData } from '../DiagramRenderer.types';
import { DiagramNodeType } from '../node/NodeTypes.types';
import { positionUnderParentOf } from './bounds';

/** Apply incoming layout in its parent frame without mutating the previous graph. */
export const applyPreviousDiagramNodeLayout = (
  previousNodes: Node<NodeData, DiagramNodeType>[],
  convertedNodes: Node<NodeData, DiagramNodeType>[],
  layoutData: GQLNodeLayoutData[]
): Node<NodeData, DiagramNodeType>[] => {
  const layoutById = new Map<string, GQLNodeLayoutData>();
  for (const entry of layoutData) if (!layoutById.has(entry.id)) layoutById.set(entry.id, entry);
  // Converted duplicate IDs have always used the last match at this refresh stage.
  const convertedById = new Map(convertedNodes.map((node) => [node.id, node]));
  return previousNodes.map((previousNode) => {
    const layout = layoutById.get(previousNode.id);
    if (!layout) return previousNode;
    const converted = convertedById.get(previousNode.id);
    return {
      ...previousNode,
      parentId: converted ? converted.parentId : previousNode.parentId,
      position:
        converted && converted.parentId !== previousNode.parentId
          ? positionUnderParentOf(previousNode, converted, previousNodes)
          : { ...layout.position },
      width: layout.size.width,
      height: layout.size.height,
    };
  });
};
