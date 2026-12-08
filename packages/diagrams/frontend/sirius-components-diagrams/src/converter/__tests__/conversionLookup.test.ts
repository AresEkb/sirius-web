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
import { expect, it, vi } from 'vitest';
import { Node } from '@xyflow/react';
import {
  indexConversionLayout,
  indexConversionHandleLayouts,
  createConversionDescriptionLookup,
  createConvertedNodeLookup,
  createUnusedConversionHandleSelector,
} from '../conversionLookup';
import { GQLNodeDescription } from '../../graphql/query/nodeDescriptionFragment.types';
import { GQLNodeLayoutData } from '../../graphql/subscription/diagramFragment.types';
import { NodeData } from '../../renderer/DiagramRenderer.types';
import { convertDiagram } from '../convertDiagram';
import { INodeConverter } from '../ConvertEngine.types';
vi.mock('../../renderer/layout/layoutBorderNodes', () => ({
  computeBorderNodeExtents: () => {},
  computeBorderNodePositions: () => {},
  computeBorderNodeLabelPosition: () => {},
}));
vi.mock('../../renderer/layout/layoutHandles', () => ({ layoutHandles: () => {} }));
vi.mock('../../renderer/layout/updateHandleViewModifier', () => ({ updateHandleViewModifier: () => {} }));
vi.mock('../../renderer/layout/UpdateHandleFromReferencePosition', () => ({
  updateHandleFromReferencePosition: () => {},
}));
it('preserves first matches, duplicate expansion order and append traversal order', () => {
  const entries = [
    { id: 'a', n: 1 },
    { id: 'a', n: 2 },
    { id: 'b', n: 3 },
  ];
  expect(indexConversionLayout(entries).get('a')).toBe(entries[0]);
  const descriptions = entries as unknown as GQLNodeDescription[];
  const lookup = createConversionDescriptionLookup();
  expect(lookup.first(descriptions, 'a')).toBe(entries[0]);
  expect(lookup.expand(descriptions, ['b', 'a', 'a'])).toEqual([
    entries[2],
    entries[0],
    entries[1],
    entries[0],
    entries[1],
  ]);
  const nodes = entries.map((e) => ({ ...e, data: {}, position: { x: 0, y: 0 } }));
  const converted = createConvertedNodeLookup();
  expect(converted(nodes, new Set(['b', 'a']))).toEqual(nodes);
  const appended = { id: 'a', data: {}, position: { x: 0, y: 0 } };
  nodes.push(appended);
  expect(converted(nodes, new Set(['a']))).toEqual([nodes[0], nodes[1], appended]);
});
it('concatenates duplicate handle layouts without mutating input arrays', () => {
  const first = [{ edgeId: 'one' }],
    second = [{ edgeId: 'two' }];
  const entries = [
    { id: 'a', handleLayoutData: first },
    { id: 'a', handleLayoutData: second },
    { id: 'b', handleLayoutData: first },
  ] as GQLNodeLayoutData[];
  const index = indexConversionHandleLayouts(entries);
  expect(index.get('a')).toEqual([...first, ...second]);
  expect(first).toHaveLength(1);
  expect(index.get('b')).toBe(first);
});
it('does not reserve a handle until both endpoints are available', () => {
  const used = new Set<string>();
  const select = createUnusedConversionHandleSelector(used);
  const node = {
    id: 'node',
    data: {
      connectionHandles: [
        { id: 'a', type: 'source' },
        { id: 'b', type: 'source' },
        { id: 'c', type: 'target' },
      ],
    },
  } as Node<NodeData>;
  expect(select(node, 'source')!.id).toBe('a');
  expect(select(undefined, 'target')).toBeUndefined();
  expect(select(node, 'source')!.id).toBe('a');
  used.add('a');
  expect(select(node, 'source')!.id).toBe('b');
});
it('converts a graph through the real engine and keeps complete edge inputs for contributions', () => {
  const nodes = ['a', 'b'].map((id) => ({ id, style: { __typename: 'Custom' } }));
  const edges = [{ id: 'e', sourceId: 'a', targetId: 'b', style: { edgeType: 'Manhattan' } }];
  const calls: unknown[] = [];
  const converter: INodeConverter = {
    canHandle: () => true,
    handle(engine, diagram, node, allEdges, _parent, _border, output) {
      calls.push(allEdges);
      expect(engine.getIncidentEdges!(node.id)).toEqual(edges);
      output.push({
        id: node.id,
        position: { x: 0, y: 0 },
        data: {
          connectionHandles: [
            { id: node.id + 's', type: 'source' },
            { id: node.id + 't', type: 'target' },
          ],
        },
      });
    },
  };
  const input = {
    nodes,
    edges,
    style: { background: 'white' },
    layoutData: { nodeLayoutData: [], edgeLayoutData: [], labelLayoutData: [], autoLaidOut: false },
  } as unknown as Parameters<typeof convertDiagram>[0];
  const state = { nodes: [], nodeLookup: new Map(), edgeLookup: new Map() } as unknown as Parameters<
    typeof convertDiagram
  >[4];
  const result = convertDiagram(
    input,
    null,
    [converter],
    { nodeDescriptions: [] } as unknown as Parameters<typeof convertDiagram>[3],
    state
  );
  expect(calls).toEqual([edges, edges]);
  expect(result.nodes.map((n) => n.id)).toEqual(['a', 'b']);
  expect(result.edges[0]).toMatchObject({ source: 'a', target: 'b', sourceHandle: 'as', targetHandle: 'bt' });
});

it('reads each description ID once when building a cached index', () => {
  const id = vi.fn(() => 'description');
  const description = {
    get id() {
      return id();
    },
  } as GQLNodeDescription;
  const descriptions = [description];
  const lookup = createConversionDescriptionLookup();
  expect(lookup.first(descriptions, 'description')).toBe(description);
  expect(lookup.expand(descriptions, ['description'])).toEqual([description]);
  expect(id).toHaveBeenCalledTimes(1);
});
it('ignores unsupported handle types when indexing connection handles', () => {
  const node = {
    id: 'node',
    data: {
      connectionHandles: [
        { id: 'unknown', type: 'custom' },
        { id: 'source', type: 'source' },
        { id: 'target', type: 'target' },
      ],
    },
  } as unknown as Node<NodeData>;
  const select = createUnusedConversionHandleSelector(new Set());
  expect(select(node, 'source')!.id).toBe('source');
  expect(select(node, 'target')!.id).toBe('target');
});
