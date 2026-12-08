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
import { Box, Dimensions, InternalNode, Node, NodePositionChange, Rect, XYPosition } from '@xyflow/react';
import { boxToRect, NodeLookup, rectToBox } from '@xyflow/system';
import { GQLReferencePosition } from '../../graphql/subscription/diagramEventSubscription.types';
import { GQLArrangeLayoutDirection } from '../../representation/DiagramRepresentation.types';
import { InsideLabel, NodeData } from '../DiagramRenderer.types';
import { DiagramNodeType } from '../node/NodeTypes.types';
import { computePreviousPosition } from './bounds';
import { INodeLayoutHandler } from './LayoutEngine.types';
import {
  getBorderNodeExtent,
  getNewlyAddedBorderNodePosition,
  isEastBorderNode,
  isNorthBorderNode,
  isSouthBorderNode,
  isWestBorderNode,
} from './layoutBorderNodes';
import {
  borderNodeOffset,
  defaultHeight,
  defaultNodeMargin,
  defaultWidth,
  gap,
  maxOverflowIteration,
  rectangularNodePadding,
} from './layoutParams';

/**
 * It requires that nodes are already positioned
 */
export const computeNodesBox = (
  allVisibleNodes: Node<NodeData>[],
  nodes: Node<NodeData>[],
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): Rect => {
  if (nodes.length <= 0) {
    return boxToRect({ x: 0, y: 0, x2: 0, y2: 0 });
  }

  const contentBox: Box = nodes.reduce<Box>(
    (currentBox, node) => {
      const bounds = getNodeFootprint(allVisibleNodes, node, childrenByParent);
      const nodeBox = rectToBox({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width ?? 0,
        height: bounds.height ?? 0,
      });

      return getBoundsOfBoxes(currentBox, nodeBox);
    },
    { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }
  );
  return boxToRect(contentBox);
};

const getBoundsOfBoxes = (box1: Box, box2: Box): Box => {
  return {
    x: Math.min(box1.x, box2.x),
    y: Math.min(box1.y, box2.y),
    x2: Math.max(box1.x2, box2.x2),
    y2: Math.max(box1.y2, box2.y2),
  };
};

export const getDefaultOrMinWidth = (minWidth: number | undefined, node: Node<NodeData>): number => {
  return Math.max(minWidth ?? -Infinity, node.data.defaultWidth ?? defaultWidth);
};

export const getDefaultOrMinHeight = (minHeight: number | undefined, node: Node<NodeData>): number => {
  return Math.max(minHeight ?? -Infinity, node.data.defaultHeight ?? defaultHeight);
};

export const getChildNodePosition = (
  allVisibleNodes: Node<NodeData>[],
  child: Node<NodeData>,
  headerHeightFootprint: number,
  borderWidth: number,
  previousSibling?: Node<NodeData>,
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): XYPosition => {
  const maxWestBorderNodeWidth = getChildren(child, allVisibleNodes, childrenByParent)
    .filter(isWestBorderNode)
    .map((borderNode) => getNodeFootprint(allVisibleNodes, borderNode, childrenByParent).width || 0)
    .reduce((a, b) => Math.max(a, b), 0);

  const maxNorthBorderNodeHeight = getChildren(child, allVisibleNodes, childrenByParent)
    .filter(isNorthBorderNode)
    .map((borderNode) => getNodeFootprint(allVisibleNodes, borderNode, childrenByParent).height || 0)
    .reduce((a, b) => Math.max(a, b), 0);

  if (!previousSibling) {
    return {
      x: borderWidth + rectangularNodePadding + maxWestBorderNodeWidth,
      y: borderWidth + rectangularNodePadding + headerHeightFootprint + maxNorthBorderNodeHeight,
    };
  } else {
    const previousSiblingsMaxEastBorderNodeWidth = getChildren(previousSibling, allVisibleNodes, childrenByParent)
      .filter(isEastBorderNode)
      .map((borderNode) => getNodeFootprint(allVisibleNodes, borderNode, childrenByParent).width || 0)
      .reduce((a, b) => Math.max(a, b), 0);

    return {
      ...child.position,
      x:
        previousSibling.position.x +
        previousSiblingsMaxEastBorderNodeWidth +
        maxWestBorderNodeWidth +
        (previousSibling.width ?? 0) +
        gap,
    };
  }
};

export const getHeaderHeightFootprint = (
  insideLabel: InsideLabel | null,
  headerPosition: string | null,
  borderWith: number = 0
): number => {
  let headerHeightFootprint = 0;
  const withHeader: boolean = insideLabel?.isHeader ?? false;
  const displayHeaderSeparator: boolean = insideLabel?.displayHeaderSeparator ?? false;

  if (withHeader && insideLabel?.headerPosition === headerPosition) {
    headerHeightFootprint = insideLabel.height;
    if (displayHeaderSeparator) {
      headerHeightFootprint += borderWith;
    }
  }

  return headerHeightFootprint;
};

export const getInsideLabelWidthConstraint = (insideLabel: InsideLabel | null): number => {
  if (insideLabel) {
    // for other strategies, label width has no effect on node size
    if (insideLabel.overflowStrategy === 'NONE') {
      return insideLabel.width ?? 0;
    }
  }
  return 0;
};

/**
 * Returns the node footprint.
 * It requires node border nodes to be positioned.
 *
 * WARN: It takes only node border nodes into account, it will be updated to support outside label and the margin
 *
 * @param allVisibleNodes all diagram visible nodes
 * @param node the node used to compute the footprint
 * @returns the rect that represents the node footprint
 */
const getNodeFootprint = (
  allVisibleNodes: Node<NodeData>[],
  node: Node<NodeData>,
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): Rect => {
  const borderNodes = getChildren(node, allVisibleNodes, childrenByParent).filter(
    (visibleNode) => visibleNode.data.isBorderNode
  );

  const footPrint: Box = [node, ...borderNodes].reduce<Box>(
    (currentFootPrint, child) => {
      let outsideLabelFootPrint = 0;
      if (!child.data.isBorderNode) {
        const bottomOutsideLabel = child.data.outsideLabels?.BOTTOM_MIDDLE;
        if (
          bottomOutsideLabel &&
          !bottomOutsideLabel.movedByUser &&
          (!bottomOutsideLabel.style.visibility || bottomOutsideLabel.style.visibility === 'visible')
        ) {
          outsideLabelFootPrint = bottomOutsideLabel.height;
        }
      }
      const nodeBox = rectToBox({
        x: node !== child && child.data.isBorderNode ? node.position.x + child.position.x : child.position.x,
        y: node !== child && child.data.isBorderNode ? node.position.y + child.position.y : child.position.y,
        width: child.width ?? 0,
        height: (child.height ?? 0) + outsideLabelFootPrint,
      });

      return getBoundsOfBoxes(currentFootPrint, nodeBox);
    },
    { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }
  );
  return boxToRect(footPrint);
};

const spreadPositionedNodesFromNonPositionedNodes = (
  nodes: Node<NodeData>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>
): { positionedNodes: Node<NodeData>[]; nonPositionedNodes: Node<NodeData>[] } => {
  const positionedNodes: Node<NodeData>[] = [];
  const nonPositionedNodes: Node<NodeData>[] = [];

  nodes.forEach((borderNode) => {
    const previousNode = previousNodesById.get(borderNode.id);
    if (previousNode) {
      positionedNodes.push(previousNode);
    } else {
      nonPositionedNodes.push(borderNode);
    }
  });

  return {
    positionedNodes,
    nonPositionedNodes,
  };
};

/**
 * A side-local maximum, initialized only when a new port needs placement.
 * Previous nodes can alias children being laid out: update one deduplicated leaf
 * after each write instead of rescanning every previous sibling for every port.
 * Ordered ties and the original reduction's first/seed NaN behavior are retained.
 */
const createSiblingIndex = (
  siblings: Node<NodeData>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  axis: 'x' | 'y'
) => {
  const dimension = axis === 'x' ? 'width' : 'height';
  const end = (node: Node<NodeData>) => node.position[axis] + (node[dimension] ?? 0);
  let indexes: Map<Node<NodeData>, number> | undefined;
  let first: Node<NodeData> | undefined;
  let offset = 1;
  let tree: (Node<NodeData> | undefined)[] = [];
  const maximum = (left: Node<NodeData> | undefined, right: Node<NodeData> | undefined) =>
    !left || (right && end(right) > end(left)) ? right : left;
  const leaf = (node: Node<NodeData>) => (Number.isNaN(end(node)) ? undefined : node);
  const initialize = () => {
    indexes = new Map();
    for (const sibling of siblings) {
      const previous = previousNodesById.get(sibling.id);
      if (previous && !indexes.has(previous)) indexes.set(previous, indexes.size);
    }
    while (offset < indexes.size) offset *= 2;
    tree = new Array(offset * 2);
    for (const [previous, index] of indexes) {
      if (!first) first = previous;
      tree[offset + index] = leaf(previous);
    }
    for (let i = offset - 1; i > 0; i--) tree[i] = maximum(tree[i * 2], tree[i * 2 + 1]);
  };
  const update = (node: Node<NodeData>) => {
    const index = indexes?.get(node);
    if (index !== undefined) {
      let i = offset + index;
      tree[i] = leaf(node);
      while (i > 1) {
        i = Math.floor(i / 2);
        tree[i] = maximum(tree[i * 2], tree[i * 2 + 1]);
      }
    }
  };
  return {
    update,
    get: (seed: Node<NodeData> | undefined, child: Node<NodeData>) => {
      if (!indexes) initialize();
      update(child); // The caller has already assigned the new child's initial position.
      if (seed && Number.isNaN(end(seed))) return seed;
      if (!seed && first && Number.isNaN(end(first))) return first;
      return maximum(seed, tree[1]);
    },
  };
};

/**
 * Updates border node extents and positions using the optional custom node geometry.
 *
 * @since v2026.11.0
 */
export const updateBorderNodesLayout = (
  node: Node<NodeData>,
  borderNodes: Node<NodeData, DiagramNodeType>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  calculateCustomNodeBorderNodePosition?: INodeLayoutHandler<NodeData>['calculateCustomNodeBorderNodePosition']
): void => {
  borderNodes.forEach((borderNode) => {
    borderNode.extent = getBorderNodeExtent(node, borderNode);
  });
  setBorderNodesPosition(borderNodes, node, previousNodesById, calculateCustomNodeBorderNodePosition);
};

export const setBorderNodesPosition = (
  borderNodes: Node<NodeData, DiagramNodeType>[],
  nodeToLayout: Node<NodeData>,
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  calculateCustomNodeBorderNodePosition?:
    | ((node: Node<NodeData>, borderNode: XYPosition & Dimensions, isDragging: boolean) => XYPosition)
    | undefined
): void => {
  if (calculateCustomNodeBorderNodePosition) {
    borderNodes.forEach((child) => {
      const previousBorderNode = previousNodesById.get(child.id);
      const previousPosition = computePreviousPosition(previousBorderNode, child);
      if (previousPosition) {
        child.position = calculateCustomNodeBorderNodePosition(
          nodeToLayout,
          {
            ...previousPosition,
            width: child.width ?? 0,
            height: child.height ?? 0,
          },
          false
        );
      }
    });
  } else {
    const borderNodesEast = borderNodes.filter(isEastBorderNode);
    const siblingsEast = createSiblingIndex(borderNodesEast, previousNodesById, 'y');
    borderNodesEast.forEach((child, index) => {
      const previousBorderNode = previousNodesById.get(child.id);
      const previousPosition = computePreviousPosition(previousBorderNode, child);
      if (previousPosition) {
        let newY = previousPosition.y;
        if (nodeToLayout.height && newY > nodeToLayout.height) {
          newY = nodeToLayout.height - borderNodeOffset;
        }
        child.position = {
          x: nodeToLayout.width ?? 0,
          y: newY,
        };
      } else {
        child.position = { x: nodeToLayout.width ?? 0, y: defaultNodeMargin };
        const previousSibling = siblingsEast.get(borderNodesEast[index - 1], child);
        if (previousSibling) {
          child.position = { ...child.position, y: previousSibling.position.y + (previousSibling.height ?? 0) + gap };
          child.extent = getBorderNodeExtent(nodeToLayout, child);
        }
      }
      child.position.x = child.position.x - borderNodeOffset;
      siblingsEast.update(child);
    });

    const borderNodesWest = borderNodes.filter(isWestBorderNode);
    const siblingsWest = createSiblingIndex(borderNodesWest, previousNodesById, 'y');
    borderNodesWest.forEach((child, index) => {
      const previousBorderNode = previousNodesById.get(child.id);
      const previousPosition = computePreviousPosition(previousBorderNode, child);
      if (previousPosition) {
        let newY = previousPosition.y;
        if (nodeToLayout.height && newY > nodeToLayout.height) {
          newY = nodeToLayout.height - borderNodeOffset;
        }
        child.position = {
          x: 0 - (child.width ?? 0),
          y: newY,
        };
      } else {
        child.position = { x: 0 - (child.width ?? 0), y: defaultNodeMargin };
        const previousSibling = siblingsWest.get(borderNodesWest[index - 1], child);
        if (previousSibling) {
          child.position = { ...child.position, y: previousSibling.position.y + (previousSibling.height ?? 0) + gap };
        }
      }
      child.position.x = child.position.x + borderNodeOffset;
      siblingsWest.update(child);
    });

    const borderNodesSouth = borderNodes.filter(isSouthBorderNode);
    const siblingsSouth = createSiblingIndex(borderNodesSouth, previousNodesById, 'x');
    borderNodesSouth.forEach((child, index) => {
      const previousBorderNode = previousNodesById.get(child.id);
      const previousPosition = computePreviousPosition(previousBorderNode, child);
      if (previousPosition) {
        let newX = previousPosition.x;
        if (nodeToLayout.width && newX > nodeToLayout.width) {
          newX = nodeToLayout.width - borderNodeOffset;
        }
        child.position = {
          x: newX,
          y: nodeToLayout.height ?? 0,
        };
      } else {
        child.position = { x: defaultNodeMargin, y: nodeToLayout.height ?? 0 };
        const previousSibling = siblingsSouth.get(borderNodesSouth[index - 1], child);
        if (previousSibling) {
          child.position = { ...child.position, x: previousSibling.position.x + (previousSibling.width ?? 0) + gap };
          child.extent = getBorderNodeExtent(nodeToLayout, child);
        }
      }
      child.position.y = child.position.y - borderNodeOffset;
      siblingsSouth.update(child);
    });

    const borderNodesNorth = borderNodes.filter(isNorthBorderNode);
    const siblingsNorth = createSiblingIndex(borderNodesNorth, previousNodesById, 'x');
    borderNodesNorth.forEach((child, index) => {
      const previousBorderNode = previousNodesById.get(child.id);
      const previousPosition = computePreviousPosition(previousBorderNode, child);
      if (previousPosition) {
        let newX = previousPosition.x;
        if (nodeToLayout.width && newX > nodeToLayout.width) {
          newX = nodeToLayout.width - borderNodeOffset;
        }
        child.position = {
          x: newX,
          y: 0 - (child.height ?? 0),
        };
      } else {
        child.position = { x: defaultNodeMargin, y: 0 - (child.height ?? 0) };
        const previousSibling = siblingsNorth.get(borderNodesNorth[index - 1], child);
        if (previousSibling) {
          child.position = { ...child.position, x: previousSibling.position.x + (previousSibling.width ?? 0) + gap };
        }
      }
      child.position.y = child.position.y + borderNodeOffset;
      siblingsNorth.update(child);
    });
  }
};

/**
 * Returns the footprint width of north border nodes from given border nodes.
 *
 * It relies on _computeNodesBox_ to compute the width of already positioned border nodes.
 * Then it considers new border nodes by adding their width and a gap if necessary.
 *
 * @param allVisibleNodes all diagram visible nodes
 * @param borderNodes The border nodes used to compute the footprint width
 * @param previousNodesById Map use to retrieve the previous node
 * @returns the footprint width of north border nodes from given border nodes
 */
export const getNorthBorderNodeFootprintWidth = (
  allVisibleNodes: Node<NodeData>[],
  borderNodes: Node<NodeData>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): number => {
  const northBorderNodes = borderNodes.filter(isNorthBorderNode);
  const { positionedNodes: previousBorderNodes, nonPositionedNodes: nonPositionedBorderNode } =
    spreadPositionedNodesFromNonPositionedNodes(northBorderNodes, previousNodesById);
  const previousBorderNodeFootprint = computeNodesBox(allVisibleNodes, previousBorderNodes, childrenByParent);

  return nonPositionedBorderNode.reduce<number>(
    (accumulatedSideWidth, currentBorderNode, currentBordernodeIndex) =>
      accumulatedSideWidth +
      (getNodeFootprint(allVisibleNodes, currentBorderNode, childrenByParent).width ?? 0) +
      (currentBordernodeIndex < nonPositionedBorderNode.length - 1 ? gap : 0), // WARN: Once getNodeFootprint will take the margin into account, we will have to merge the footprint margin of two siblings next to each other and remove the next line under.
    // WARN: Because computeNodeBox rely on getNodeFootprint which do not take the margin into account we must add the margin twice.
    // This will be updated once footprint will take the margin into account
    previousBorderNodeFootprint.width + defaultNodeMargin * 2
  );
};

/**
 * Returns the footprint width of south border nodes from given border nodes.
 *
 * It relies on _computeNodesBox_ to compute the width of already positioned border nodes.
 * Then it considers new border nodes by adding their width and a gap if necessary.
 *
 * @param allVisibleNodes all diagram visible nodes
 * @param borderNodes The border nodes used to compute the footprint width
 * @param previousNodesById Map use to retrieve the previous node
 * @returns the footprint width of south border nodes from given border nodes
 */
export const getSouthBorderNodeFootprintWidth = (
  allVisibleNodes: Node<NodeData>[],
  borderNodes: Node<NodeData>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): number => {
  const southBorderNodes = borderNodes.filter(isSouthBorderNode);
  const { positionedNodes: previousBorderNodes, nonPositionedNodes: nonPositionedBorderNode } =
    spreadPositionedNodesFromNonPositionedNodes(southBorderNodes, previousNodesById);
  const previousBorderNodeFootprint = computeNodesBox(allVisibleNodes, previousBorderNodes, childrenByParent);

  return nonPositionedBorderNode.reduce<number>(
    (accumulatedSideWidth, currentBorderNode, currentBordernodeIndex) =>
      accumulatedSideWidth +
      (getNodeFootprint(allVisibleNodes, currentBorderNode, childrenByParent).width ?? 0) + // WARN: Once getNodeFootprint will take the margin into account, we will have to merge the footprint margin of two siblings next to each other and remove the next line under.
      (currentBordernodeIndex < nonPositionedBorderNode.length - 1 ? gap : 0),
    // WARN: Because computeNodeBox rely on getNodeFootprint which do not take the margin into account we must add the margin twice.
    // This will be updated once footprint will take the margin into account
    previousBorderNodeFootprint.width + defaultNodeMargin * 2
  );
};

/**
 * Returns the footprint height of east border nodes from given border nodes.
 *
 * It relies on _computeNodesBox_ to compute the height of already positioned border nodes.
 * Then it considers new border nodes by adding their height and a gap if necessary.
 *
 * @param allVisibleNodes all diagram visible nodes
 * @param borderNodes The border nodes used to compute the footprint height
 * @param previousNodesById Map use to retrieve the previous node
 * @returns the footprint height of east border nodes from given border nodes
 */
export const getEastBorderNodeFootprintHeight = (
  allVisibleNodes: Node<NodeData>[],
  borderNodes: Node<NodeData>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): number => {
  const eastBorderNodes = borderNodes.filter(isEastBorderNode);
  const { positionedNodes: previousBorderNodes, nonPositionedNodes: nonPositionedBorderNode } =
    spreadPositionedNodesFromNonPositionedNodes(eastBorderNodes, previousNodesById);
  const previousBorderNodeFootprint = computeNodesBox(allVisibleNodes, previousBorderNodes, childrenByParent);

  return nonPositionedBorderNode.reduce<number>(
    (accumulatedSideHeight, currentBorderNode, currentBordernodeIndex) =>
      accumulatedSideHeight +
      (getNodeFootprint(allVisibleNodes, currentBorderNode, childrenByParent).height ?? 0) +
      (currentBordernodeIndex < nonPositionedBorderNode.length - 1 ? gap : 0), // WARN: Once getNodeFootprint will take the margin into account, we will have to merge the footprint margin of two siblings next to each other and remove the next line under.
    // WARN: Because computeNodeBox rely on getNodeFootprint which do not take the margin into account we must add the margin twice.
    // This will be updated once footprint will take the margin into account
    previousBorderNodeFootprint.height + defaultNodeMargin * 2
  );
};

/**
 * Returns the footprint height of west border nodes from given border nodes.
 *
 * It relies on _computeNodesBox_ to compute the height of already positioned border nodes.
 * Then it considers new border nodes by adding their height and a gap if necessary.
 *
 * @param allVisibleNodes all diagram visible nodes
 * @param borderNodes The border nodes used to compute the footprint height
 * @param previousNodesById Map use to retrieve the previous node
 * @returns the footprint height of west border nodes from given border nodes
 */
export const getWestBorderNodeFootprintHeight = (
  allVisibleNodes: Node<NodeData>[],
  borderNodes: Node<NodeData>[],
  previousNodesById: Map<string, Node<NodeData, DiagramNodeType>>,
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): number => {
  const westBorderNodes = borderNodes.filter(isWestBorderNode);
  const { positionedNodes: previousBorderNodes, nonPositionedNodes: nonPositionedBorderNode } =
    spreadPositionedNodesFromNonPositionedNodes(westBorderNodes, previousNodesById);
  const previousBorderNodeFootprint = computeNodesBox(allVisibleNodes, previousBorderNodes, childrenByParent);

  return nonPositionedBorderNode.reduce<number>(
    (accumulatedSideHeight, currentBorderNode, currentBordernodeIndex) =>
      accumulatedSideHeight +
      (getNodeFootprint(allVisibleNodes, currentBorderNode, childrenByParent).height ?? 0) +
      (currentBordernodeIndex < nonPositionedBorderNode.length - 1 ? gap : 0), // WARN: Once getNodeFootprint will take the margin into account, we will have to merge the footprint margin of two siblings next to each other and remove the next line under.
    // WARN: Because computeNodeBox rely on getNodeFootprint which do not take the margin into account we must add the margin twice.
    // This will be updated once footprint will take the margin into account
    previousBorderNodeFootprint.height + defaultNodeMargin * 2
  );
};

export const getChildren = (
  node: Node<NodeData>,
  allVisibleNodes: Node<NodeData>[],
  childrenByParent?: ReadonlyMap<string, readonly Node<NodeData>[]>
): Node<NodeData>[] => {
  return childrenByParent
    ? [...(childrenByParent.get(node.id) ?? [])]
    : allVisibleNodes.filter((child) => child.parentId === node.id);
};

export const applyRatioOnNewNodeSizeValue = (node: Node<NodeData>) => {
  const initRatio = (node.data.defaultWidth || defaultWidth) / (node.data.defaultHeight || defaultHeight);
  if (node.width && node.height) {
    const newRatio = node.width / node.height;
    if (initRatio > newRatio) {
      node.width = node.height * initRatio;
    }
    if (initRatio < newRatio) {
      node.height = node.width / initRatio;
    }
  }
};

export const isDescendantOf = (
  parent: Node,
  candidate: Node,
  nodeLookup: NodeLookup<InternalNode<Node<NodeData>>>
): boolean => {
  if (parent.id === candidate.id) {
    return true;
  } else {
    if (candidate.parentId) {
      const candidateParent: Node | undefined = nodeLookup.get(candidate.parentId);
      return !!candidateParent && isDescendantOf(parent, candidateParent, nodeLookup);
    }
    return false;
  }
};

export const isSiblingOrDescendantOf = (
  sibling: Node,
  candidate: Node,
  nodeLookUp: NodeLookup<InternalNode<Node<NodeData>>>
): boolean => {
  if (sibling.parentId === candidate.id) {
    return true;
  } else {
    if (candidate.parentId) {
      const candidateParent: Node | undefined = nodeLookUp.get(candidate.parentId);
      return !!candidateParent && isSiblingOrDescendantOf(sibling, candidateParent, nodeLookUp);
    }
    return false;
  }
};

export const getPositionAbsoluteFromNodeChange = (
  nodePositionChange: NodePositionChange,
  nodeLookUp: NodeLookup<InternalNode<Node<NodeData>>>
): XYPosition | undefined => {
  const node = nodeLookUp.get(nodePositionChange.id);
  if (node && nodePositionChange?.position?.x && nodePositionChange?.position?.y) {
    let positionAbsolute = {
      x: nodePositionChange.position.x,
      y: nodePositionChange.position.y,
    };

    let parentNode = nodeLookUp.get(node.parentId ?? '');
    while (parentNode) {
      positionAbsolute.x = parentNode.position.x + positionAbsolute.x;
      positionAbsolute.y = parentNode.position.y + positionAbsolute.y;
      parentNode = nodeLookUp.get(parentNode.parentId ?? '');
    }

    return positionAbsolute;
  }
  return undefined;
};

const getNodeBorderNodeFootprint = (node: Node<NodeData>, allVisibleNodes: Node<NodeData>[]) => {
  const children = getChildren(node, allVisibleNodes);
  const maxBorderNodeWidthWest = children
    .filter(isWestBorderNode)
    .map((borderNode) => borderNode.width || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  const maxBorderNodeWidthEast = children
    .filter(isEastBorderNode)
    .map((borderNode) => borderNode.width || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  const maxBorderNodeHeightNorth = children
    .filter(isNorthBorderNode)
    .map((borderNode) => borderNode.height || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  const maxBorderNodeHeightSouth = children
    .filter(isSouthBorderNode)
    .map((borderNode) => borderNode.height || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  return {
    northFootprint: maxBorderNodeHeightNorth,
    southFootprint: maxBorderNodeHeightSouth,
    eastFootprint: maxBorderNodeWidthEast,
    westFootprint: maxBorderNodeWidthWest,
  };
};

const getOffsetFromPreviousNewSibling = (
  node: Node<NodeData, DiagramNodeType>,
  nodeIndex: number,
  nodes: Node<NodeData, DiagramNodeType>[],
  newlyAddedNodes: Node<NodeData, DiagramNodeType>[],
  layoutDirection: GQLArrangeLayoutDirection
): { xOffset: number; yOffset: number } => {
  const nodeBorderNodeFootprint = getNodeBorderNodeFootprint(node, nodes);
  const previousSiblingNewNodes = newlyAddedNodes.filter(
    (n, nIndex) => nIndex < nodeIndex && n.parentId === node.parentId
  );
  let xOffset = 0;
  let yOffset = 0;
  previousSiblingNewNodes.forEach((previousSiblingNewNode) => {
    const previousNodeBorderNodeFootprint = getNodeBorderNodeFootprint(previousSiblingNewNode, nodes);
    switch (layoutDirection) {
      case 'DOWN':
        yOffset +=
          (previousSiblingNewNode.height ?? 0) +
          gap +
          previousNodeBorderNodeFootprint.southFootprint +
          nodeBorderNodeFootprint.northFootprint;
        break;
      case 'UP':
        yOffset +=
          -(previousSiblingNewNode.height ?? 0) -
          gap -
          previousNodeBorderNodeFootprint.northFootprint -
          nodeBorderNodeFootprint.southFootprint;
        break;
      case 'LEFT':
        xOffset +=
          -(previousSiblingNewNode.width ?? 0) -
          gap -
          previousNodeBorderNodeFootprint.westFootprint -
          nodeBorderNodeFootprint.eastFootprint;
        break;
      case 'UNDEFINED':
      case 'RIGHT':
        xOffset +=
          (previousSiblingNewNode.width ?? 0) +
          gap +
          previousNodeBorderNodeFootprint.eastFootprint +
          nodeBorderNodeFootprint.westFootprint;
        break;
    }
  });
  return { xOffset, yOffset };
};

const getPositionFromReferencedNode = (
  node: Node<NodeData, DiagramNodeType>,
  referencedNode: Node<NodeData, DiagramNodeType>,
  layoutDirection: GQLArrangeLayoutDirection
) => {
  let newPosition: XYPosition;
  switch (layoutDirection) {
    case 'DOWN':
      newPosition = {
        x: referencedNode.position.x,
        y: referencedNode.position.y + (referencedNode.height ?? 0) + gap,
      };
      break;
    case 'UP':
      newPosition = {
        x: referencedNode.position.x,
        y: referencedNode.position.y - (node.height ?? 0) - gap,
      };
      break;
    case 'LEFT':
      newPosition = {
        x: referencedNode.position.x - (node.width ?? 0) - gap,
        y: referencedNode.position.y,
      };
      break;
    case 'UNDEFINED':
    case 'RIGHT':
      newPosition = {
        x: referencedNode.position.x + (referencedNode.width ?? 0) + gap,
        y: referencedNode.position.y,
      };
      break;
  }
  return newPosition;
};

export const computeNewlyNodePosition = (
  nodes: Node<NodeData, DiagramNodeType>[],
  previousNodes: Node<NodeData, DiagramNodeType>[],
  referencePosition: GQLReferencePosition | null,
  layoutDirection: GQLArrangeLayoutDirection
): Node<NodeData, DiagramNodeType>[] => {
  let newlyAddedNodes: Node<NodeData, DiagramNodeType>[] = [];
  if (referencePosition) {
    const previousIds = new Set(previousNodes.map((node) => node.id));
    const referenceNode = nodes.find((node) => node.id === referencePosition.parentId);
    newlyAddedNodes = nodes
      .filter((node) => !node.id || !previousIds.has(node.id))
      .filter((node) => {
        const referencedNode = referenceNode;
        return (
          (!referencedNode && !node.parentId) ||
          referencedNode?.parentId === node.parentId ||
          referencedNode?.id === node.parentId
        );
      })
      .map((node, index, array) => {
        // We only applied offset, if there is no referencePosition for this index
        const { xOffset, yOffset } = referencePosition.positions[index]
          ? { xOffset: 0, yOffset: 0 }
          : getOffsetFromPreviousNewSibling(node, index, nodes, array, layoutDirection);
        let newPosition: XYPosition = {
          ...(referencePosition.positions[index] ?? referencePosition.positions[0] ?? { x: 0, y: 0 }),
        };

        if (
          (!node.parentId || referencePosition.parentId !== node.parentId) &&
          referencePosition.parentId &&
          referencePosition.parentId !== ''
        ) {
          let referencedNode = nodes.find((n) => n.id === referencePosition?.parentId);
          if (referencedNode) {
            for (let iter = 0; iter <= maxOverflowIteration; iter++) {
              newPosition = getPositionFromReferencedNode(node, referencedNode, layoutDirection);
              const samePositionSibling = nodes.find(
                (n) => n.parentId === node.parentId && n.position.x === newPosition.x && n.position.y === newPosition.y
              );
              if (!samePositionSibling) {
                break;
              }
              referencedNode = samePositionSibling;
            }
          }
        }
        if (node.data.isBorderNode) {
          getNewlyAddedBorderNodePosition(
            node,
            nodes.find((node) => node.id === node?.parentId),
            newPosition
          );
        }
        newPosition.x += xOffset;
        newPosition.y += yOffset;
        return { ...node, position: newPosition };
      });
  }
  return newlyAddedNodes;
};
