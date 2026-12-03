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
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EdgeLabel } from '../../DiagramRenderer.types';
import { MultiLabelEdgeData } from '../../edge/MultiLabelEdge.types';
import { RawDiagram } from '../layout.types';
import { measureMissingEdgeLabels } from '../measureMissingEdgeLabels';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const label = (id: string, extra: Partial<EdgeLabel> = {}): EdgeLabel => ({
  id,
  text: id,
  iconURL: [],
  style: { fontSize: 12, maxWidth: '180px' },
  contentStyle: {},
  position: { x: 17, y: -9 },
  width: 0,
  height: 0,
  resizedByUser: false,
  movedByUser: false,
  overflowStrategy: 'WRAP',
  appearanceData: { gqlStyle: {} as any, customizedStyleProperties: [] },
  ...extra,
});
const diagram = (labels: Partial<MultiLabelEdgeData>, hidden = false): RawDiagram => ({
  nodes: [],
  edges: [
    {
      id: 'edge',
      source: 'source',
      target: 'target',
      hidden,
      selected: false,
      data: { ...labels, bendingPoints: [{ x: 90, y: 120 }] } as MultiLabelEdgeData,
    },
  ],
});

// jsdom has no layout engine. Only the browser's geometry boundary is supplied;
// the production hidden-area component renders the real Label and its styles.
const domMeasurement = () =>
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    if (this.id.endsWith('-label')) {
      expect(this.querySelector('[data-svg="text"]')?.textContent).toBe(this.id.slice(0, -6));
      expect(this.querySelector<HTMLElement>('.nopan')?.style.fontSize).toBe('12px');
      return { x: 0, y: 0, width: 123, height: 24, top: 0, left: 0, right: 123, bottom: 24, toJSON() {} };
    }
    return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON() {} };
  });
afterEach(async () => {
  vi.restoreAllMocks();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 110));
  });
});

describe('server layout with sparse label sizes', () => {
  it('measures all three roles on the first event without mutating the incoming store snapshot', async () => {
    const input = diagram({
      beginLabel: label('begin'),
      label: label('center', { movedByUser: true }),
      endLabel: label('end', { resizedByUser: true }),
    });
    const original = JSON.parse(JSON.stringify(input));
    let live = input.edges;
    const measured = vi.fn((update: (edges: typeof live) => typeof live) => {
      live = update(live);
    });
    const rect = domMeasurement();
    await act(async () => {
      measureMissingEdgeLabels(input, '', measured);
    });
    expect(measured).toHaveBeenCalledTimes(1);
    expect(rect).toHaveBeenCalledTimes(3);
    for (const role of ['beginLabel', 'label', 'endLabel'] as const) {
      const current = (live[0]!.data as MultiLabelEdgeData)[role]!;
      expect([current.width, current.height]).toEqual([123, 24]);
      expect({ ...current, width: 0, height: 0 }).toEqual(original.edges[0].data[role]);
    }
    expect(input).toEqual(original);
    expect(live[0]!.data?.bendingPoints).toEqual(original.edges[0].data.bendingPoints);
    expect(document.getElementById('hidden-container')).toBeNull();
  });

  it('preserves meaningful incoming dimensions and ignores empty/hidden labels and hidden edges', () => {
    const explicit = label('explicit', { width: 70, height: 18, resizedByUser: true, movedByUser: true });
    const input = diagram({
      beginLabel: explicit,
      label: label(''),
      endLabel: label('hidden', { style: { visibility: 'hidden' } }),
    });
    const snapshot = JSON.parse(JSON.stringify(input));
    const measured = vi.fn();
    const rect = domMeasurement();
    measureMissingEdgeLabels(input, '', measured);
    measureMissingEdgeLabels(diagram({ label: label('hiddenEdge') }, true), '', measured);
    expect(input).toEqual(snapshot);
    expect(measured).not.toHaveBeenCalled();
    expect(rect).not.toHaveBeenCalled();
    expect(document.getElementById('hidden-container')).toBeNull();
  });

  it('does not replay stale geometry or clear post-tool selection while measurement is pending', async () => {
    domMeasurement();
    const input = diagram({ label: label('current', { width: 70 }) });
    const original = JSON.parse(JSON.stringify(input));
    let live = input.edges;
    const nodes = [{ id: 'new-node', selected: false, position: { x: 10, y: 20 } }];
    await act(async () => {
      measureMissingEdgeLabels(input, '', (update) => {
        live = update(live);
      });
      // The next renderer effect has selected the newly created object, and an
      // intervening gesture has already updated the live route and a node.
      live = live.map((edge) => ({
        ...edge,
        selected: true,
        data: { ...edge.data!, bendingPoints: [{ x: 400, y: 500 }] },
      }));
      nodes[0] = { id: 'new-node', selected: true, position: { x: 30, y: 40 } };
    });
    expect(live[0]!.selected).toBe(true);
    expect(live[0]!.data?.bendingPoints).toEqual([{ x: 400, y: 500 }]);
    expect(live[0]!.data?.label?.width).toBe(70);
    expect(live[0]!.data?.label?.height).toBe(24);
    expect(nodes).toEqual([{ id: 'new-node', selected: true, position: { x: 30, y: 40 } }]);
    expect(input).toEqual(original);
  });

  it('cancels superseded events and skips a label whose content changed during measurement', async () => {
    domMeasurement();
    const input = diagram({ label: label('current') });
    let live = input.edges;
    const obsoleteDone = vi.fn();
    await act(async () => {
      const cancel = measureMissingEdgeLabels(diagram({ label: label('obsolete') }), '', obsoleteDone);
      cancel();
      measureMissingEdgeLabels(input, '', (update) => {
        live = update(live);
      });
      live = live.map((edge) => ({
        ...edge,
        data: { ...edge.data!, label: { ...edge.data!.label!, text: 'new content' } },
      }));
    });
    expect(obsoleteDone).not.toHaveBeenCalled();
    expect(live[0]!.data?.label?.text).toBe('new content');
    expect(live[0]!.data?.label?.width).toBe(0);
    expect(document.getElementById('hidden-container')).toBeNull();
  });

  it('preserves actual in-place drag/resize changes while filling only dimensions still missing', async () => {
    domMeasurement();
    const moved = label('moved');
    const resized = label('resized');
    const input = diagram({ beginLabel: moved, label: resized });
    let live = input.edges;
    await act(async () => {
      measureMissingEdgeLabels(input, '', (update) => {
        live = update(live);
      });
      // These match the existing useLabelMove/useLabelResize handlers: they
      // mutate the live label object rather than replacing its reference.
      moved.position = { x: 90, y: -70 };
      moved.movedByUser = true;
      resized.width = 200;
      resized.height = 50;
      resized.resizedByUser = true;
    });
    const data = live[0]!.data as MultiLabelEdgeData;
    expect(data.beginLabel?.position).toEqual({ x: 90, y: -70 });
    expect(data.beginLabel?.movedByUser).toBe(true);
    expect([data.beginLabel?.width, data.beginLabel?.height]).toEqual([123, 24]);
    expect(data.label).toBe(resized);
    expect([data.label?.width, data.label?.height, data.label?.resizedByUser]).toEqual([200, 50, true]);
  });

  it('does not read another concurrent measurement area with the same label id', async () => {
    const otherArea = document.createElement('div');
    otherArea.id = 'concurrent-label';
    document.body.appendChild(otherArea);
    domMeasurement();
    const input = diagram({ label: label('concurrent') });
    let live = input.edges;
    try {
      await act(async () => {
        measureMissingEdgeLabels(input, '', (update) => {
          live = update(live);
        });
      });
      expect(live[0]!.data?.label?.width).toBe(123);
    } finally {
      otherArea.remove();
    }
  });
});
