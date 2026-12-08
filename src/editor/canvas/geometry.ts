/** 캔버스의 기하(세계 좌표). 화면 좌표와의 변환은 `viewport.ts` 에 있다. */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const EMPTY_RECT: Rect = {x: 0, y: 0, width: 0, height: 0};

export function rectRight(r: Rect): number {
  return r.x + r.width;
}

export function rectBottom(r: Rect): number {
  return r.y + r.height;
}

/** 두 사각형이 겹치는가(변이 닿아도 겹친다). */
export function intersects(a: Rect, b: Rect): boolean {
  return (
    a.x <= rectRight(b) &&
    b.x <= rectRight(a) &&
    a.y <= rectBottom(b) &&
    b.y <= rectBottom(a)
  );
}

export function containsPoint(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= rectRight(r) && p.y >= r.y && p.y <= rectBottom(r);
}

/** `inner` 가 `outer` 안에 다 들어가는가. */
export function containsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    rectRight(inner) <= rectRight(outer) &&
    rectBottom(inner) <= rectBottom(outer)
  );
}

export function inflate(r: Rect, by: number): Rect {
  return {x: r.x - by, y: r.y - by, width: r.width + by * 2, height: r.height + by * 2};
}

/** 사각형들을 모두 품는 사각형. 없으면 null. */
export function unionRects(rects: Iterable<Rect>): Rect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, rectRight(r));
    maxY = Math.max(maxY, rectBottom(r));
  }
  if (minX === Infinity) return null;
  return {x: minX, y: minY, width: maxX - minX, height: maxY - minY};
}

/** 3차 베지어 곡선(연결선). */
export interface Curve {
  from: Point;
  c1: Point;
  c2: Point;
  to: Point;
}

/** 출력 핀(오른쪽)에서 입력 핀(왼쪽)으로 가는 연결선. 뒤로 가는 선은 더 크게 휜다. */
export function edgeCurve(from: Point, to: Point): Curve {
  const dx = to.x - from.x;
  const bend =
    dx >= 0 ? Math.max(40, dx * 0.5) : Math.max(80, Math.min(240, -dx * 0.5 + 60));
  return {from, c1: {x: from.x + bend, y: from.y}, c2: {x: to.x - bend, y: to.y}, to};
}

export function curvePoint(c: Curve, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return {
    x: a * c.from.x + b * c.c1.x + d * c.c2.x + e * c.to.x,
    y: a * c.from.y + b * c.c1.y + d * c.c2.y + e * c.to.y,
  };
}

/** 한 축의 극값이 되는 t(0~1 사이). */
function extrema(p0: number, p1: number, p2: number, p3: number): number[] {
  // B'(t) = 3[(p1-p0)(1-t)^2 + 2(p2-p1)(1-t)t + (p3-p2)t^2] 의 근.
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const out: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) out.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      out.push((-b + s) / (2 * a), (-b - s) / (2 * a));
    }
  }
  return out.filter(t => t > 0 && t < 1);
}

/** 곡선의 경계 상자(조절점이 아닌 곡선 자체). */
export function curveBounds(c: Curve): Rect {
  const ts = [
    0,
    1,
    ...extrema(c.from.x, c.c1.x, c.c2.x, c.to.x),
    ...extrema(c.from.y, c.c1.y, c.c2.y, c.to.y),
  ];
  const points = ts.map(t => curvePoint(c, t));
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y};
}

/** 점에서 곡선까지의 거리(근사: 곡선을 `steps` 토막으로 나눈다). */
export function distanceToCurve(c: Curve, p: Point, steps = 24): number {
  let best = Infinity;
  let prev = c.from;
  for (let i = 1; i <= steps; i++) {
    const next = curvePoint(c, i / steps);
    best = Math.min(best, distanceToSegment(p, prev, next));
    prev = next;
  }
  return best;
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t =
    len === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
