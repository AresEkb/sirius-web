/*******************************************************************************
 * Copyright (c) 2024, 2026 Obeo.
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

import { DataExtension, useData } from '@eclipse-sirius/sirius-components-core';
import Box from '@mui/material/Box';
import List from '@mui/material/List';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useRef, useState } from 'react';
import { makeStyles } from 'tss-react/mui';
import { PaletteToolContributionProps } from '../extensions/PaletteToolContribution.types';
import { paletteToolExtensionPoint } from '../extensions/PaletteToolExtensionPoints';
import { PaletteToolOverriddenContributionProps } from '../extensions/PaletteToolOverrideContribution.types';
import { paletteToolOverrideExtensionPoint } from '../extensions/PaletteToolOverrideExtensionPoints';
import { isTool, isToolSection } from '../Palette';
import { GQLPaletteEntry, GQLTool } from '../Palette.types';
import { useTool } from '../tool-section/useTool';
import { usePalette } from '../usePalette';
import { fuzzyMatch } from './fuzzyMatch';
import { PaletteSearchResultProps } from './PaletteSearchResult.types';

const convertToList = (entry: GQLPaletteEntry): GQLTool[] => {
  if (isTool(entry)) {
    return [entry];
  } else if (isToolSection(entry)) {
    return entry.tools.filter(isTool);
  } else {
    return [];
  }
};

const flatToolsFromPaletteEntries = (paletteEntries: GQLPaletteEntry[]): GQLTool[] => {
  return paletteEntries.filter((entry) => isToolSection(entry) || isTool(entry)).flatMap(convertToList);
};

const useStyle = makeStyles()(() => ({
  container: {
    display: 'grid',
    gridTemplateRows: `repeat(2,min-content) 1fr`,
    overflowY: 'auto',
    overflowX: 'hidden',
  },
  toolListContainer: {
    display: 'grid',
    overflowY: 'auto',
    overflowX: 'hidden',
    gridTemplateColumns: '100%',
  },
  toolList: {
    gridRowStart: 1,
    gridColumnStart: 1,
    width: '100%',
    padding: 0,
  },
}));

export const PaletteSearchResult = ({
  palette,
  onToolClick,
  searchedValue,
  representationElementIds,
  representationKind,
}: PaletteSearchResultProps) => {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [scrollTop, setScrollTop] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowHeight = 32;
  const viewportHeight = 280;
  const overscan = 4;
  const { getRenderedTool } = useTool();
  const { setLastToolInvokedId } = usePalette();
  const { classes } = useStyle();
  const paletteToolOverriddenData: DataExtension<PaletteToolOverriddenContributionProps[]> = useData(
    paletteToolOverrideExtensionPoint
  );
  const toolList: GQLTool[] = useMemo(() => flatToolsFromPaletteEntries(palette.paletteEntries), [palette]);
  const filteredToolList: GQLTool[] = toolList.filter((tool) => {
    const overriddenTool = paletteToolOverriddenData.data.find((contributedTool) =>
      contributedTool.canHandle(representationKind, tool)
    );
    // If the tool is overridden then the contribution handles if the tool appears in the search result or not
    if (!!overriddenTool) {
      return true;
    } else {
      return fuzzyMatch(tool.label, searchedValue).matches;
    }
  });

  const virtualize = !filteredToolList.some((tool) =>
    paletteToolOverriddenData.data.some((contribution) => contribution.canHandle(representationKind, tool))
  );
  const firstVisible = virtualize
    ? Math.max(0, Math.min(Math.floor(scrollTop / rowHeight) - overscan, filteredToolList.length - 1))
    : 0;
  const endVisible = virtualize
    ? Math.min(filteredToolList.length, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan)
    : filteredToolList.length;

  useEffect(() => {
    setSelectedIndex(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [palette, searchedValue]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !virtualize) return;
    const top = selectedIndex * rowHeight;
    const height = element.clientHeight || viewportHeight;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + rowHeight > element.scrollTop + height) element.scrollTop = top + rowHeight - height;
    setScrollTop(element.scrollTop);
  }, [selectedIndex, virtualize]);

  // Tools contributions
  const paletteToolData: DataExtension<PaletteToolContributionProps[]> = useData(paletteToolExtensionPoint);
  const filteredContributions: React.JSX.Element[] = paletteToolData.data
    .filter((contributedTool) => contributedTool.canHandle(representationKind))
    .map((contributedTool, index) => {
      const ContributedComponent = contributedTool.component;
      return (
        <ContributedComponent
          representationElementIds={representationElementIds}
          key={`contribution_${index}`}
          onInvoked={() => setLastToolInvokedId(palette.id, contributedTool.id)}
          asLastToolUsed={false}
          searchedValue={searchedValue}></ContributedComponent>
      );
    });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (filteredToolList.length === 0) return;
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev === 0 ? filteredToolList.length - 1 : prev - 1));
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev === filteredToolList.length - 1 ? 0 : prev + 1));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        // Execute the tool
        const selectedTool = filteredToolList[selectedIndex];
        if (selectedTool) {
          onToolClick(selectedTool);
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedIndex, filteredToolList]);

  const convertToListItem = (tool: GQLTool, index: number): React.JSX.Element | null => {
    const selected = index === selectedIndex;
    return getRenderedTool(
      palette,
      tool.id,
      representationElementIds,
      representationKind,
      false,
      selected,
      searchedValue,
      onToolClick
    );
  };

  return (
    <Box className={classes.container}>
      <Box
        className={classes.toolListContainer}
        ref={scrollRef}
        sx={{ minHeight: 0, maxHeight: viewportHeight }}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
        {filteredToolList.length > 0 || filteredContributions.length > 0 ? (
          <List className={classes.toolList} component="nav">
            {firstVisible > 0 ? <div aria-hidden="true" style={{ height: firstVisible * rowHeight }} /> : null}
            {filteredToolList.slice(firstVisible, endVisible).map((tool, index) =>
              virtualize ? (
                <Box
                  key={tool.id}
                  sx={{
                    height: rowHeight,
                    '& .MuiListItemButton-root': { height: rowHeight, minHeight: rowHeight, boxSizing: 'border-box' },
                  }}>
                  {convertToListItem(tool, firstVisible + index)}
                </Box>
              ) : (
                convertToListItem(tool, index)
              )
            )}
            {endVisible < filteredToolList.length ? (
              <div aria-hidden="true" style={{ height: (filteredToolList.length - endVisible) * rowHeight }} />
            ) : null}
            {filteredContributions}
          </List>
        ) : (
          <Typography variant="body2" align="center">
            No result
          </Typography>
        )}
      </Box>
    </Box>
  );
};
