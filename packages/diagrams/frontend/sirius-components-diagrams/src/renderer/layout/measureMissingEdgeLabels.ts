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
import { EdgeLabel } from '../DiagramRenderer.types';
import { MultiLabelEdgeData } from '../edge/MultiLabelEdge.types';
import { cleanLayoutArea, prepareLayoutArea } from './layout';
import { RawDiagram } from './layout.types';

const positive = (value: number): boolean => Number.isFinite(value) && value > 0;
const roles = ['beginLabel', 'label', 'endLabel'] as const;
type EdgeUpdate = (edges: RawDiagram['edges']) => RawDiagram['edges'];

/**
 * Measure sparse server-layout captions with the ordinary offscreen Label renderer.
 * Geometry and selection must already be applied before this asynchronous pass.
 * Its result only fills missing dimensions of labels that still match the input;
 * it never runs another layout, mutates store snapshots or synchronizes a write.
 */
export const measureMissingEdgeLabels = (
  diagram: RawDiagram,
  httpOrigin: string,
  onMeasured: (updateEdges: EdgeUpdate) => void
): (() => void) => {
  const missing = new Map<string, { original: EdgeLabel; width: number; height: number }>();
  const measure = (label: EdgeLabel | null | undefined): EdgeLabel | undefined => {
    if (
      label &&
      (!label.style.visibility || label.style.visibility === 'visible') &&
      (label.text.length > 0 || label.iconURL.length > 0) &&
      (!positive(label.width) || !positive(label.height))
    ) {
      missing.set(label.id, { original: label, width: 0, height: 0 });
      return label;
    }
    return undefined;
  };
  const edges = diagram.edges
    .filter((edge) => !edge.hidden)
    .map((edge) => {
      const data = edge.data as MultiLabelEdgeData | undefined;
      return {
        ...edge,
        data: data
          ? {
              ...data,
              beginLabel: measure(data.beginLabel),
              label: measure(data.label) ?? null,
              endLabel: measure(data.endLabel),
            }
          : data,
      };
    });
  if (missing.size === 0) {
    return () => {};
  }
  let active = true;
  const area = prepareLayoutArea(
    { nodes: [], edges },
    () => {
      if (!active) {
        return;
      }
      try {
        const elements = new Map(
          Array.from(area.hiddenContainer.querySelectorAll('[id]'), (element) => [element.id, element])
        );
        for (const [id, measurement] of missing) {
          const bounds = elements.get(`${id}-label`)?.getBoundingClientRect();
          measurement.width = bounds?.width ?? 0;
          measurement.height = bounds?.height ?? 0;
        }
        onMeasured((currentEdges) =>
          currentEdges.map((edge) => {
            if (edge.hidden || !edge.data) {
              return edge;
            }
            const data = edge.data as MultiLabelEdgeData;
            let updated = data;
            for (const role of roles) {
              const label = data[role];
              const measurement = label && missing.get(label.id);
              if (!label || !measurement || label !== measurement.original) {
                continue;
              }
              const width = positive(label.width) ? label.width : measurement.width;
              const height = positive(label.height) ? label.height : measurement.height;
              if (positive(width) && positive(height) && (width !== label.width || height !== label.height)) {
                updated = { ...updated, [role]: { ...label, width, height } };
              }
            }
            return updated === data ? edge : { ...edge, data: updated };
          })
        );
      } finally {
        cleanLayoutArea(area.hiddenContainer, area.root);
      }
    },
    httpOrigin
  );
  return () => {
    active = false;
    cleanLayoutArea(area.hiddenContainer, area.root);
  };
};
