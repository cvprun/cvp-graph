import {describe, expect, it} from 'vitest';

import {edgeCurve} from '@/editor/canvas/geometry';
import {curveCrosses, segmentsCross, snapRect} from '@/editor/snap';
import {alignRects} from '@/editor/useQuickEdit';

describe('snapping', () => {
  it('snaps to the nearest line of other nodes and draws a guide', () => {
    const moving = {x: 103, y: 50, width: 100, height: 40};
    const other = {x: 100, y: 200, width: 120, height: 60};
    const snap = snapRect(moving, [other], 6);
    expect(snap.dx).toBe(-3);
    expect(snap.dy).toBe(0);
    expect(snap.guides).toEqual([{axis: 'x', at: 100, from: 50, to: 260}]);
    // 가운데끼리도 맞춘다.
    expect(snapRect({x: 0, y: 228, width: 10, height: 6}, [other], 6).dy).toBe(-1);
    expect(snapRect(moving, [other], 2).guides).toEqual([]);
  });
});

describe('cutting', () => {
  it('finds wires that cross a cut line', () => {
    expect(
      segmentsCross({x: 0, y: 0}, {x: 10, y: 10}, {x: 0, y: 10}, {x: 10, y: 0})
    ).toBe(true);
    expect(
      segmentsCross({x: 0, y: 0}, {x: 10, y: 0}, {x: 0, y: 5}, {x: 10, y: 5})
    ).toBe(false);
    const wire = edgeCurve({x: 0, y: 0}, {x: 300, y: 0});
    expect(curveCrosses(wire, {x: 150, y: -20}, {x: 150, y: 20})).toBe(true);
    expect(curveCrosses(wire, {x: 150, y: 10}, {x: 150, y: 40})).toBe(false);
  });
});

describe('align', () => {
  const rects = new Map([
    ['a', {x: 0, y: 0, width: 100, height: 40}],
    ['b', {x: 300, y: 100, width: 50, height: 20}],
    ['c', {x: 120, y: 300, width: 100, height: 60}],
  ]);

  it('aligns edges and centers', () => {
    expect(alignRects(rects, 'left').get('b')).toEqual({x: 0, y: 100});
    expect(alignRects(rects, 'right').get('a')).toEqual({x: 250, y: 0});
    expect(alignRects(rects, 'center').get('b')).toEqual({x: 150, y: 100});
    expect(alignRects(rects, 'bottom').get('a')).toEqual({x: 0, y: 320});
    expect(alignRects(rects, 'middle').get('c')).toEqual({x: 120, y: 150});
  });

  it('spreads with equal gaps', () => {
    const spread = alignRects(rects, 'spread-x');
    // 너비 합 250, 전체 350 → 틈 50.
    expect(spread.get('a')).toEqual({x: 0, y: 0});
    expect(spread.get('c')).toEqual({x: 150, y: 300});
    expect(spread.get('b')).toEqual({x: 300, y: 100});
    expect(
      alignRects(new Map([['a', {x: 0, y: 0, width: 1, height: 1}]]), 'left').size
    ).toBe(0);
  });
});
