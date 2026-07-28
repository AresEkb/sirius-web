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
import { expect, it } from 'vitest';
import { applyPreviousDiagramNodeLayout } from '../applyPreviousDiagramNodeLayout';
const node = (id: string, parentId?: string, x = 0) =>
  ({ id, parentId, position: { x, y: 0 }, data: {} } as Parameters<typeof applyPreviousDiagramNodeLayout>[0][number]);
const layout = (id: string, x = 0) =>
  ({ id, position: { x, y: 2 }, size: { width: 40, height: 30 } } as Parameters<
    typeof applyPreviousDiagramNodeLayout
  >[2][number]);
it('uses the first layout and last converted duplicate, preserving unmapped nodes and input positions', () => {
  const oldParent = node('old', undefined, 100),
    newParent = node('new', undefined, 200),
    child = node('child', 'old', 10),
    untouched = node('other');
  const nodes = [oldParent, newParent, child, untouched];
  const result = applyPreviousDiagramNodeLayout(
    nodes,
    [node('child', 'old'), node('child', 'new')],
    [layout('child', 999), layout('child', 888)]
  );
  expect(result[2]).toMatchObject({ parentId: 'new', position: { x: -90, y: 0 }, width: 40, height: 30 });
  expect(result[3]).toBe(untouched);
  expect(child.position).toEqual({ x: 10, y: 0 });
  const same = applyPreviousDiagramNodeLayout(
    [child],
    [node('child', 'old')],
    [layout('child', 7), layout('child', 8)]
  );
  expect(same[0]!.position).toEqual({ x: 7, y: 2 });
  expect(same[0]!.position).not.toBe(child.position);
});
