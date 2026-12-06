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
import { ReactFlowState, useStore } from '@xyflow/react';
import { RefObject, useContext, useRef, useState } from 'react';
import Draggable, { DraggableCore, DraggableData } from 'react-draggable';
import { DiagramContext } from '../../contexts/DiagramContext';
import { DiagramContextValue } from '../../contexts/DiagramContext.types';
import { BendPointProps, TemporaryMovingLineProps } from './BendPoint.types';

const zoomSelector = (state: ReactFlowState) => state.panZoom?.getViewport().zoom || 1;

export const BendPoint = ({ x, y, index, direction, onDragStart, onDrag, onDragStop, temporary }: BendPointProps) => {
  const zoom = useStore(zoomSelector);
  const nodeRef = useRef<SVGCircleElement>(null);
  const { readOnly } = useContext<DiagramContextValue>(DiagramContext);

  if (readOnly) {
    return null;
  }
  const minCircleRadius: number = 3;
  const baseCircleRadius: number = 20;
  const bendPointSelectionCircleRadius: number = Math.max(minCircleRadius, baseCircleRadius / zoom);

  return (
    <Draggable
      position={{ x: x, y: y }}
      scale={zoom}
      onStart={(_e, eventData: DraggableData) => onDragStart(eventData, index, direction)}
      onDrag={(_e, eventData: DraggableData) => onDrag(eventData, index, direction)}
      onStop={(_e, eventData: DraggableData) => onDragStop(eventData, index)}
      nodeRef={nodeRef as unknown as RefObject<HTMLElement>}>
      <g ref={nodeRef} data-testid={`bend-point-${index}`}>
        <circle style={{ pointerEvents: 'all' }} r={bendPointSelectionCircleRadius} fill={'transparent'} />
        <circle
          style={{ pointerEvents: 'none' }}
          r={minCircleRadius}
          fill={temporary ? 'white' : 'black'}
          stroke={temporary ? 'black' : 'none'}
        />
      </g>
    </Draggable>
  );
};

export const TemporaryMovingLine = ({
  x,
  y,
  direction,
  segmentLength,
  index,
  onDragStart,
  onDrag,
  onDragStop,
}: TemporaryMovingLineProps) => {
  const zoom = useStore(zoomSelector);
  const nodeRef = useRef<SVGRectElement>(null);
  const moved = useRef(false);
  const [dragging, setDragging] = useState(false);
  const origin = useRef({ x, y, pointerX: 0, pointerY: 0 });
  // Anchor the gesture to absolute pointer coordinates, independently of React commits.
  const position = (data: DraggableData): DraggableData => ({
    ...data,
    x: origin.current.x + (direction === 'y' ? data.x - origin.current.pointerX : 0),
    y: origin.current.y + (direction === 'x' ? data.y - origin.current.pointerY : 0),
  });
  const { readOnly } = useContext<DiagramContextValue>(DiagramContext);

  if (readOnly) {
    return null;
  }

  const segmentLengthWithoutBoundaries = Math.max(0, segmentLength - 12);

  const minSegmentSize: number = 1;
  const baseSegmentSize: number = 8;
  const segmentSize: number = Math.max(minSegmentSize, baseSegmentSize / zoom);

  const width = direction === 'x' ? segmentLengthWithoutBoundaries : segmentSize;
  const height = direction === 'y' ? segmentLengthWithoutBoundaries : segmentSize;

  const offsetX = direction === 'x' ? -width / 2 : -segmentSize / 2;
  const offsetY = direction === 'y' ? -height / 2 : -segmentSize / 2;
  return (
    <DraggableCore
      scale={zoom}
      onStart={(_e, eventData: DraggableData) => {
        setDragging(true);
        moved.current = false;
        origin.current = { x, y, pointerX: eventData.x, pointerY: eventData.y };
        onDragStart(position(eventData), index, direction);
      }}
      onDrag={(_event, eventData) => {
        moved.current ||= eventData.deltaX !== 0 || eventData.deltaY !== 0;
        onDrag(position(eventData), index, direction);
      }}
      onStop={(event, eventData) => {
        setDragging(false);
        const ownerDocument = nodeRef.current?.ownerDocument;
        if (moved.current && ownerDocument && event.type === 'mouseup' && 'button' in event) {
          // A segment can shrink beneath the pointer. Ignore the resulting pane click, not the next user click.
          const { button, clientX, clientY } = event;
          const suppressReleaseClick = (click: MouseEvent) => {
            if (click.detail > 0 && click.button === button && click.clientX === clientX && click.clientY === clientY) {
              click.preventDefault();
              click.stopPropagation();
              cleanup();
            }
          };
          const cleanup = () => ownerDocument.removeEventListener('click', suppressReleaseClick, true);
          ownerDocument.addEventListener('click', suppressReleaseClick, true);
          setTimeout(cleanup, 0);
        }
        onDragStop(position(eventData), index);
      }}
      nodeRef={nodeRef as unknown as RefObject<HTMLElement>}>
      <rect
        className={dragging ? 'react-draggable react-draggable-dragging' : 'react-draggable'}
        transform={`translate(${x + offsetX}, ${y + offsetY})`}
        style={{
          pointerEvents: segmentLengthWithoutBoundaries > 0 ? 'all' : 'none',
          visibility: segmentLengthWithoutBoundaries > 0 ? 'visible' : 'hidden',
          cursor: `${direction === 'x' ? 'ns-resize' : 'ew-resize'}`,
        }}
        width={width}
        height={height}
        ref={nodeRef}
        fill={'transparent'}
        data-testid={`temporary-moving-line-${index}`}
      />
    </DraggableCore>
  );
};
