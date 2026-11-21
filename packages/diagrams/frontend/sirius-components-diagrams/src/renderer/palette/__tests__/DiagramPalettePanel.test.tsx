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

import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DiagramContext } from '../../../contexts/DiagramContext';
import { DiagramContextValue } from '../../../contexts/DiagramContext.types';
import { DiagramPalette } from '../DiagramPalette';

const fixture = vi.hoisted(() => ({
  renderPalette: vi.fn(),
  appearance: () => null,
  tools: [
    { id: 'create', __typename: 'SingleClickOnDiagramElementTool' },
    { id: 'connect', __typename: 'SingleClickOnTwoDiagramElementsTool' },
    { id: 'delete', __typename: 'DeleteTool' },
    {
      id: 'mixed',
      __typename: 'ToolSection',
      tools: [
        { id: 'nested-create', __typename: 'SingleClickOnDiagramElementTool' },
        { id: 'nested-delete', __typename: 'DeleteTool' },
      ],
    },
    {
      id: 'creation-only',
      __typename: 'ToolSection',
      tools: [{ id: 'nested-connect', __typename: 'SingleClickOnTwoDiagramElementsTool' }],
    },
  ],
}));
vi.mock('@xyflow/react', () => ({
  useStore: (selector: (state: object) => unknown) =>
    selector({ nodeLookup: new Map([['node', {}]]), edgeLookup: new Map() }),
  useViewport: () => ({ x: 0, y: 0, zoom: 1 }),
  useReactFlow: () => ({ getNode: vi.fn(), getEdge: vi.fn(), getViewport: () => ({ x: 0, y: 0, zoom: 1 }) }),
}));
vi.mock('@eclipse-sirius/sirius-components-palette', () => ({
  usePalette: () => ({ isOpened: true, x: 100, y: 100, representationElementIds: ['node'], hidePalette: vi.fn() }),
  isToolSection: (entry: { __typename: string }) => entry.__typename === 'ToolSection',
  PaletteExtensionSection: () => null,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../direct-edit/useDiagramDirectEdit', () => ({ useDiagramDirectEdit: () => ({}) }));
vi.mock('../usePaletteContents', () => ({
  usePaletteContents: () => ({ palette: { paletteEntries: fixture.tools } }),
}));
vi.mock('../appearance/PaletteAppearanceSection', () => ({ PaletteAppearanceSection: fixture.appearance }));
vi.mock('../DraggablePalette', () => ({
  DraggablePalette: (props: unknown) => {
    fixture.renderPalette(props);
    return null;
  },
}));
vi.mock('../GroupPaletteLayoutSection', () => ({ GroupPaletteLayoutSection: () => null }));
vi.mock('../PalettePortal', () => ({ PalettePortal: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('../ShowInSection', () => ({ ShowInSection: () => null }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function show(contextActionsOnly?: boolean) {
  render(
    <DiagramContext.Provider value={{ readOnly: false } as DiagramContextValue}>
      <DiagramPalette diagramId="diagram" diagramTargetObjectId="root" contextActionsOnly={contextActionsOnly} />
    </DiagramContext.Provider>
  );
  return fixture.renderPalette.mock.lastCall![0] as {
    palette: { paletteEntries: { id: string; tools: { id: string }[] }[] };
    paletteToolListExtensions: { props: { id: string } }[];
  };
}

it('keeps creation tools and appearance by default', () => {
  const props = show();
  expect(props.palette.paletteEntries).toBe(fixture.tools);
  expect(props.paletteToolListExtensions.map((section) => section.props.id)).toEqual(['appearance', 'show_in']);
});

it('filters creation tools and empty sections without mutating the shared palette', () => {
  const props = show(true);
  expect(props.palette.paletteEntries.map((entry) => entry.id)).toEqual(['delete', 'mixed']);
  expect(props.palette.paletteEntries[1]?.tools.map((tool) => tool.id)).toEqual(['nested-delete']);
  expect(fixture.tools[3]?.tools).toHaveLength(2);
  expect(fixture.tools).toHaveLength(5);
  expect(props.paletteToolListExtensions.map((section) => section.props.id)).toEqual(['show_in']);
});
