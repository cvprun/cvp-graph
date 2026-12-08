import {distanceToSegment, type Point, type Rect} from '@/editor/canvas/geometry';
import type {Curve} from '@/editor/canvas/geometry';
import {curvePoint} from '@/editor/canvas/geometry';

/**
 * 끌어 옮길 때의 맞춤 안내선과 달라붙기. 옮기는 상자의 왼쪽 · 가운데 · 오른쪽(위 · 가운데 · 아래)을 다른 노드의 같은
 * 선에 맞춘다.
 */
export interface Guide {
  axis: 'x' | 'y';
  /** 선의 자리(x 축이면 세로선의 x). */
  at: number;
  from: number;
  to: number;
}

export interface Snap {
  dx: number;
  dy: number;
  guides: Guide[];
}

function lines(r: Rect, axis: 'x' | 'y'): number[] {
  return axis === 'x'
    ? [r.x, r.x + r.width / 2, r.x + r.width]
    : [r.y, r.y + r.height / 2, r.y + r.height];
}

export function snapRect(
  moving: Rect,
  others: readonly Rect[],
  threshold: number
): Snap {
  const result: Snap = {dx: 0, dy: 0, guides: []};
  for (const axis of ['x', 'y'] as const) {
    let best: {diff: number; at: number; other: Rect} | null = null;
    for (const other of others) {
      for (const mine of lines(moving, axis)) {
        for (const theirs of lines(other, axis)) {
          const diff = theirs - mine;
          if (
            Math.abs(diff) <= threshold &&
            (!best || Math.abs(diff) < Math.abs(best.diff))
          ) {
            best = {diff, at: theirs, other};
          }
        }
      }
    }
    if (!best) continue;
    const cross = axis === 'x' ? 'y' : 'x';
    const size = cross === 'y' ? 'height' : 'width';
    const shifted = {...moving, [axis]: moving[axis] + best.diff};
    if (axis === 'x') result.dx = best.diff;
    else result.dy = best.diff;
    result.guides.push({
      axis,
      at: best.at,
      from: Math.min(shifted[cross], best.other[cross]),
      to: Math.max(
        shifted[cross] + shifted[size],
        best.other[cross] + best.other[size]
      ),
    });
  }
  return result;
}

/** 선분 ab 와 cd 가 만나는가. */
export function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  )
    return true;
  const near = (p: Point, q: Point, r: Point) => distanceToSegment(r, p, q) < 1e-9;
  return near(c, d, a) || near(c, d, b) || near(a, b, c) || near(a, b, d);
}

/** 곡선이 선분 ab 를 지나는가(곡선을 24 토막으로 나눠 본다). */
export function curveCrosses(curve: Curve, a: Point, b: Point, steps = 24): boolean {
  let prev = curve.from;
  for (let i = 1; i <= steps; i++) {
    const next = curvePoint(curve, i / steps);
    if (segmentsCross(prev, next, a, b)) return true;
    prev = next;
  }
  return false;
}
