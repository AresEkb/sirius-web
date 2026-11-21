/*******************************************************************************
 * Copyright (c) 2019, 2026 Obeo.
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
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import ArrowRightIcon from '@mui/icons-material/ArrowRight';
import { getCSSColor, IconOverlay } from '@eclipse-sirius/sirius-components-core';
import { useTheme } from '@mui/material/styles';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { createContext, useContext, useEffect, useState } from 'react';
import { makeStyles } from 'tss-react/mui';
import { PropertySection } from '../propertysections/PropertySection';
import { ToolbarAction } from '../toolbaraction/ToolbarAction';
import { GroupProps, GroupStyleProps } from './Group.types';

const useGroupStyles = makeStyles<GroupStyleProps>()((theme, { borderStyle }) => ({
  group: {
    display: 'flex',
    flexDirection: 'column',
    margin: borderStyle ? theme.spacing(0.5) : 0,
    padding: borderStyle ? theme.spacing(0.5) : 0,
    borderWidth: borderStyle?.size || 0,
    borderColor: borderStyle?.color ? getCSSColor(borderStyle.color, theme) : 'transparent',
    borderStyle: borderStyle?.lineStyle || 'solid',
    borderRadius: borderStyle?.radius || 0,
  },
  disclosure: {
    display: 'flex',
    alignItems: 'center',
    cursor: 'pointer',
    listStyle: 'none',
    '&::-webkit-details-marker': { display: 'none' },
    '& .group-disclosure-open': { display: 'none' },
    'details[open] > & .group-disclosure-open': { display: 'inline-flex' },
    'details[open] > & .group-disclosure-closed': { display: 'none' },
  },
  groupLabelAndToolbar: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  toolbar: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  toolbarAction: {
    paddingRight: theme.spacing(1),
    whiteSpace: 'nowrap',
  },
  title: {
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  verticalSections: {
    display: 'flex',
    flexDirection: 'column',
    '& > *': {
      marginBottom: theme.spacing(1),
    },
  },
  adaptableSections: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
    gap: theme.spacing(2),
    '& > *': {
      marginBottom: theme.spacing(2),
    },
  },
  button: {
    paddingTop: '1px',
    paddingBottom: '0px',
  },
}));

export const CollapsibleGroupsContext = createContext<
  boolean | { collapsedGroups: ReadonlySet<string>; setGroupCollapsed: (group: string, collapsed: boolean) => void }
>(false);

export const Group = ({ editingContextId, formId, group, readOnly, firstGroup = false }: GroupProps) => {
  const collapsibleGroups = useContext(CollapsibleGroupsContext);
  const props: GroupStyleProps = {
    borderStyle: group.borderStyle,
  };

  const { classes } = useGroupStyles(props);
  const theme = useTheme();
  const [visibleWidgetIds, setVisibleWidgetIds] = useState<string[]>([]);

  useEffect(() => {
    setVisibleWidgetIds(group.widgets.map((widget) => widget.id));
  }, [group]);

  let widgetSelector: React.JSX.Element | null = null;
  if (group.displayMode === 'TOGGLEABLE_AREAS') {
    widgetSelector = (
      <ToggleButtonGroup value={visibleWidgetIds} onChange={(_, newVisibleIds) => setVisibleWidgetIds(newVisibleIds)}>
        {group.widgets.map((widget) => {
          return (
            <ToggleButton className={classes.button} value={widget.id} key={widget.id}>
              <IconOverlay
                iconURLs={widget.iconURL}
                alt={widget.label}
                customIconStyle={{ marginRight: theme.spacing(1) }}
              />
              {widget.label}
            </ToggleButton>
          );
        })}
      </ToggleButtonGroup>
    );
  }

  let toolbar: React.JSX.Element | null = null;
  if (group.toolbarActions?.length > 0) {
    toolbar = (
      <div className={classes.toolbar}>
        {group.toolbarActions.map((toolbarAction) => (
          <div className={classes.toolbarAction} key={toolbarAction.id}>
            <ToolbarAction
              editingContextId={editingContextId}
              formId={formId}
              readOnly={readOnly}
              widget={toolbarAction}
            />
          </div>
        ))}
      </div>
    );
  }
  const title = (
    <Typography variant="subtitle1" className={classes.title} gutterBottom>
      {group.label}
    </Typography>
  );
  const widgets = (
    <div className={group.displayMode === 'LIST' ? classes.verticalSections : classes.adaptableSections}>
      {group.widgets
        .filter((widget) => visibleWidgetIds.includes(widget.id))
        .map((widget, index) => (
          <PropertySection
            editingContextId={editingContextId}
            formId={formId}
            widget={widget}
            readOnly={readOnly}
            key={`${widget.id}#${index}`}
          />
        ))}
    </div>
  );

  if (collapsibleGroups && !firstGroup) {
    return (
      <details
        open={typeof collapsibleGroups === 'object' ? !collapsibleGroups.collapsedGroups.has(group.id) : true}
        onToggle={
          typeof collapsibleGroups === 'object'
            ? (event) => {
                if (event.target === event.currentTarget) {
                  collapsibleGroups.setGroupCollapsed(group.id, !event.currentTarget.open);
                }
              }
            : undefined
        }
        className={classes.group}
        data-testid={`group-${group.label}`}>
        <summary
          className={classes.disclosure}
          onKeyDown={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
              event.stopPropagation();
            }
          }}>
          <ArrowDropDownIcon className="group-disclosure-open" fontSize="small" />
          <ArrowRightIcon className="group-disclosure-closed" fontSize="small" />
          {title}
          {toolbar}
        </summary>
        {widgetSelector && <div className={classes.groupLabelAndToolbar}>{widgetSelector}</div>}
        {widgets}
      </details>
    );
  }

  return (
    <div className={classes.group} data-testid={`group-${group.label}`}>
      {(!collapsibleGroups || widgetSelector || toolbar) && (
        <div className={classes.groupLabelAndToolbar}>
          {group.displayMode === 'TOGGLEABLE_AREAS' ? widgetSelector : !collapsibleGroups ? title : null}
          {toolbar}
        </div>
      )}
      {widgets}
    </div>
  );
};
