import {describe, expect, it} from 'vitest';

import {
  clampZoom,
  fitRect,
  gridSpacing,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  toScreen,
  toWorld,
  visibleRect,
  zoomAt,
} from '@/editor/canvas/viewport';

describe('viewport', () => {
  const v = {x: 100, y: -50, zoom: 2};

  it('turns screen points into world points and back', () => {
    expect(toWorld(v, {x: 100, y: -50})).toEqual({x: 0, y: 0});
    expect(toWorld(v, {x: 300, y: 150})).toEqual({x: 100, y: 100});
    expect(toScreen(v, toWorld(v, {x: 37, y: 91}))).toEqual({x: 37, y: 91});
  });

  it('keeps the point under the pointer still while zooming', () => {
    const at = {x: 240, y: 130};
    const before = toWorld(v, at);
    const next = zoomAt(v, at, 1.5);
    expect(next.zoom).toBe(3);
    const after = toWorld(next, at);
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
  });

  it('clamps the zoom', () => {
    expect(zoomAt(v, {x: 0, y: 0}, 100).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(v, {x: 0, y: 0}, 1e-6).zoom).toBe(MIN_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it('pans by screen pixels', () => {
    expect(panBy(v, 10, -5)).toEqual({x: 110, y: -55, zoom: 2});
  });

  it('knows the visible world area', () => {
    expect(visibleRect(v, 800, 600)).toEqual({x: -50, y: 25, width: 400, height: 300});
  });

  it('fits a rectangle in the middle without zooming in past 1', () => {
    const fit = fitRect({x: 0, y: 0, width: 100, height: 50}, 800, 600);
    expect(fit.zoom).toBe(1);
    expect(toScreen(fit, {x: 50, y: 25})).toEqual({x: 400, y: 300});
    const big = fitRect({x: -1000, y: 0, width: 4000, height: 1000}, 848, 600, 24);
    expect(big.zoom).toBeCloseTo(0.2, 10);
    expect(toScreen(big, {x: 1000, y: 500})).toEqual({x: 424, y: 300});
  });

  it('grows the grid in steps of five so cells stay at least 8 px', () => {
    expect(gridSpacing(1)).toEqual({minor: 16, major: 80});
    expect(gridSpacing(0.4)).toEqual({minor: 80, major: 400});
    expect(gridSpacing(0.05).minor * 0.05).toBeGreaterThanOrEqual(8);
  });
});
