import {describe, expect, it} from 'vitest';

import {curveBounds, distanceToCurve, edgeCurve} from '@/editor/canvas/geometry';
import {SpatialIndex} from '@/editor/canvas/spatial-index';

describe('spatial index', () => {
  it('answers range and point queries', () => {
    const index = new SpatialIndex(100);
    index.insert('a', {x: 0, y: 0, width: 50, height: 50});
    index.insert('b', {x: 180, y: 180, width: 300, height: 40});
    index.insert('c', {x: -500, y: -500, width: 10, height: 10});
    expect(index.query({x: 0, y: 0, width: 200, height: 200}).sort()).toEqual([
      'a',
      'b',
    ]);
    expect(index.query({x: 400, y: 190, width: 5, height: 5})).toEqual(['b']);
    expect(index.queryPoint({x: 25, y: 25})).toEqual(['a']);
    expect(index.queryPoint({x: 60, y: 25})).toEqual([]);
    expect(
      index.query({x: -10000, y: -10000, width: 20000, height: 20000}).sort()
    ).toEqual(['a', 'b', 'c']);
  });

  it('keeps items that cover many cells out of the cells', () => {
    const index = new SpatialIndex(100);
    const long = {x: -50_000, y: -20_000, width: 100_000, height: 40_000};
    index.insert('long', long);
    index.insert('a', {x: 0, y: 0, width: 50, height: 50});
    expect(index.cellCount).toBe(1);
    expect(index.query({x: 10, y: 10, width: 5, height: 5}).sort()).toEqual([
      'a',
      'long',
    ]);
    expect(index.query({x: 40_000, y: 0, width: 5, height: 5})).toEqual(['long']);
    expect(index.query({x: 60_000, y: 0, width: 5, height: 5})).toEqual([]);
    expect(index.queryPoint({x: 25, y: 25}).sort()).toEqual(['a', 'long']);
    expect(index.queryPoint({x: 49_000, y: 0})).toEqual(['long']);
    // 작아지면 칸으로, 다시 커지면 칸에서 나온다.
    index.insert('long', {x: 200, y: 200, width: 10, height: 10});
    expect(index.cellCount).toBe(2);
    expect(index.queryPoint({x: 49_000, y: 0})).toEqual([]);
    index.insert('long', long);
    expect(index.cellCount).toBe(1);
    index.remove('long');
    expect(index.size).toBe(1);
    expect(index.queryPoint({x: 49_000, y: 0})).toEqual([]);
  });

  it('moves and removes items', () => {
    const index = new SpatialIndex(64);
    index.insert('a', {x: 0, y: 0, width: 10, height: 10});
    index.insert('a', {x: 1000, y: 1000, width: 10, height: 10});
    expect(index.size).toBe(1);
    expect(index.query({x: 0, y: 0, width: 20, height: 20})).toEqual([]);
    expect(index.queryPoint({x: 1005, y: 1005})).toEqual(['a']);
    index.remove('a');
    expect(index.size).toBe(0);
    expect(index.queryPoint({x: 1005, y: 1005})).toEqual([]);
  });

  it('finds the same items as a full scan on random boxes', () => {
    let seed = 3;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const index = new SpatialIndex(128);
    const boxes = new Map<
      string,
      {x: number; y: number; width: number; height: number}
    >();
    for (let i = 0; i < 400; i++) {
      const box = {
        x: rand() * 4000 - 2000,
        y: rand() * 4000 - 2000,
        width: rand() * 300,
        height: rand() * 200,
      };
      boxes.set(`n${i}`, box);
      index.insert(`n${i}`, box);
    }
    for (let q = 0; q < 50; q++) {
      const area = {
        x: rand() * 4000 - 2000,
        y: rand() * 4000 - 2000,
        width: rand() * 900,
        height: rand() * 900,
      };
      const expected = [...boxes]
        .filter(
          ([, b]) =>
            b.x <= area.x + area.width &&
            area.x <= b.x + b.width &&
            b.y <= area.y + area.height &&
            area.y <= b.y + b.height
        )
        .map(([id]) => id)
        .sort();
      expect(index.query(area).sort()).toEqual(expected);
    }
  });
});

describe('edge curves', () => {
  it('bounds the curve itself, including backward loops', () => {
    const forward = edgeCurve({x: 0, y: 0}, {x: 200, y: 100});
    expect(curveBounds(forward)).toEqual({x: 0, y: 0, width: 200, height: 100});
    const back = curveBounds(edgeCurve({x: 300, y: 0}, {x: 0, y: 0}));
    expect(back.x).toBeLessThan(0);
    expect(back.x + back.width).toBeGreaterThan(300);
  });

  it('measures the distance to a curve', () => {
    const c = edgeCurve({x: 0, y: 0}, {x: 200, y: 0});
    expect(distanceToCurve(c, {x: 100, y: 0})).toBeLessThan(0.01);
    expect(distanceToCurve(c, {x: 100, y: 30})).toBeCloseTo(30, 1);
  });
});
