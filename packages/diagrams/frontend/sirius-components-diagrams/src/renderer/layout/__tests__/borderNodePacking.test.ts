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
import { describe, expect, it } from 'vitest';
import { BorderNodePosition, NodeData } from '../../DiagramRenderer.types';
import { DiagramNodeType } from '../../node/NodeTypes.types';
import { computePreviousPosition } from '../bounds';
import { getBorderNodeExtent } from '../layoutBorderNodes';
import { setBorderNodesPosition } from '../layoutNode';

type Port = Node<NodeData, DiagramNodeType>;
const sides = [BorderNodePosition.EAST, BorderNodePosition.WEST, BorderNodePosition.SOUTH, BorderNodePosition.NORTH];
const port = (id: string, side: BorderNodePosition, isNew = true): Port =>
  ({
    id,
    position: { x: 10, y: 20 },
    width: 10,
    height: 12,
    data: { isBorderNode: true, borderNodePosition: side, isNew },
  } as Port);
const parent = (): Port => ({ id: 'parent', position: { x: 0, y: 0 }, width: 300, height: 200, data: {} } as Port);

// Independent, deliberately scanning reference for the original sequential packing contract.
const reference = (ports: Port[], node: Port, previous: Map<string, Port>) => {
  for (const side of sides) {
    const vertical = side === BorderNodePosition.EAST || side === BorderNodePosition.WEST;
    const axis = vertical ? 'y' : 'x';
    const dimension = vertical ? 'height' : 'width';
    const siblings = ports.filter((child) => child.data.isBorderNode && child.data.borderNodePosition === side);
    siblings.forEach((child, index) => {
      const old = previous.get(child.id);
      // Position eligibility belongs to bounds, whose policy may be extended by another independent topic.
      const position = computePreviousPosition(old, child);
      let coordinate = position ? position[axis] : 8;
      if (position && node[dimension] && coordinate > node[dimension]!) coordinate = node[dimension]! - 5;
      child.position = vertical
        ? { x: side === BorderNodePosition.EAST ? node.width ?? 0 : -(child.width ?? 0), y: coordinate }
        : { x: coordinate, y: side === BorderNodePosition.SOUTH ? node.height ?? 0 : -(child.height ?? 0) };
      if (!position) {
        let best: Port | undefined = siblings[index - 1];
        for (const sibling of siblings) {
          const candidate = previous.get(sibling.id);
          if (
            candidate &&
            (!best ||
              candidate.position[axis] + (candidate[dimension] ?? 0) > best.position[axis] + (best[dimension] ?? 0))
          )
            best = candidate;
        }
        if (best) {
          child.position = { ...child.position, [axis]: best.position[axis] + (best[dimension] ?? 0) + 25 };
          if (side === BorderNodePosition.EAST || side === BorderNodePosition.SOUTH)
            child.extent = getBorderNodeExtent(node, child);
        }
      }
      if (vertical) child.position.x += side === BorderNodePosition.EAST ? -5 : 5;
      else child.position.y += side === BorderNodePosition.SOUTH ? -5 : 5;
    });
  }
};

describe('border node packing', () => {
  it('preserves sequential placement, duplicate IDs, aliases, first ties and nonfinite coordinates', () => {
    let state = 123456;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    };
    const values = [0, -0, 10, 10, -20, Infinity, -Infinity, NaN, 400];
    for (let trial = 0; trial < 160; trial++) {
      const ports = Array.from({ length: 32 }, (_, i) => port(`p${i % 23}`, sides[i % 4]!, random() < 0.6));
      const previous = new Map<string, Port>();
      for (const child of ports) {
        child.position = {
          x: values[Math.floor(random() * values.length)]!,
          y: values[Math.floor(random() * values.length)]!,
        };
        child.width = values[Math.floor(random() * values.length)];
        child.height = values[Math.floor(random() * values.length)];
        if (random() < 0.65)
          previous.set(child.id, random() < 0.5 ? child : ports[Math.floor(random() * ports.length)]!);
        else if (random() < 0.5) previous.set(child.id, { ...child, position: { ...child.position } });
      }
      // structuredClone preserves shared object identities between the list and the map.
      const expected = structuredClone({ ports, previous });
      reference(expected.ports, parent(), expected.previous);
      setBorderNodesPosition(ports, parent(), previous);
      expect(ports).toEqual(expected.ports);
      expect(previous).toEqual(expected.previous);
    }
  });

  it.each([64, 128, 256])('does not rescan all previous siblings for each of %i new ports', (size) => {
    for (const side of sides) {
      const ports = Array.from({ length: size }, (_, i) => port(`p${i}`, side));
      const previous = new Map<string, Port>();
      let reads = 0;
      previous.get = (id) => {
        reads++;
        return Map.prototype.get.call(previous, id);
      };
      const expected = structuredClone(ports);
      reference(expected, parent(), new Map());
      setBorderNodesPosition(ports, parent(), previous);
      expect(ports).toEqual(expected);
      expect(reads).toBeLessThanOrEqual(3 * size);
    }
  });

  it('keeps aliased coordinate reads subquadratic, even with repeated previous objects', () => {
    for (const size of [64, 128, 256]) {
      const ports = Array.from({ length: size }, (_, i) => port(`p${i}`, BorderNodePosition.EAST));
      const previous = new Map(
        ports.filter((_child, i) => i % 2 === 0).map((child, i) => [child.id, ports[Math.floor(i / 2)]!])
      );
      let reads = 0;
      for (const child of ports) {
        let position = child.position;
        Object.defineProperty(child, 'position', {
          get: () => {
            reads++;
            return position;
          },
          set: (value) => {
            position = value;
          },
          enumerable: true,
        });
      }
      setBorderNodesPosition(ports, parent(), previous);
      expect(reads).toBeLessThan(30 * size * Math.log2(size));
    }
  });

  it('keeps custom geometry separate and only calls it for positioned nodes', () => {
    const ports = [port('new', BorderNodePosition.EAST), port('old', BorderNodePosition.WEST, false)];
    const calls: unknown[] = [];
    setBorderNodesPosition(ports, parent(), new Map(), (_node, bounds, dragging) => {
      calls.push([bounds, dragging]);
      return { x: 101, y: 202 };
    });
    expect(calls).toEqual([[{ x: 10, y: 20, width: 10, height: 12 }, false]]);
    expect(ports.map((child) => child.position)).toEqual([
      { x: 10, y: 20 },
      { x: 101, y: 202 },
    ]);
  });
});
