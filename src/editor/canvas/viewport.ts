import type {Point, Rect} from '@/editor/canvas/geometry';

/**
 * 뷰포트: 세계 좌표를 화면 좌표로 옮기는 이동과 확대. `화면 = 세계 × zoom + (x, y)` 다. 문서의 `viewport` 와 같은 꼴이다.
 */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function toWorld(v: Viewport, p: Point): Point {
  return {x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom};
}

export function toScreen(v: Viewport, p: Point): Point {
  return {x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y};
}

/** 화면의 `at` 아래 세계 점을 그대로 둔 채 `factor` 배 확대한다. */
export function zoomAt(v: Viewport, at: Point, factor: number): Viewport {
  const zoom = clampZoom(v.zoom * factor);
  const world = toWorld(v, at);
  return {zoom, x: at.x - world.x * zoom, y: at.y - world.y * zoom};
}

export function panBy(v: Viewport, dx: number, dy: number): Viewport {
  return {...v, x: v.x + dx, y: v.y + dy};
}

/** 화면(`width` × `height`)에 보이는 세계의 사각형. */
export function visibleRect(v: Viewport, width: number, height: number): Rect {
  const topLeft = toWorld(v, {x: 0, y: 0});
  return {x: topLeft.x, y: topLeft.y, width: width / v.zoom, height: height / v.zoom};
}

/** `rect` 가 화면 가운데에 다 보이는 뷰포트. 확대는 `maxZoom` 을 넘지 않는다. */
export function fitRect(
  rect: Rect,
  width: number,
  height: number,
  padding = 48,
  maxZoom = 1
): Viewport {
  const w = Math.max(1, width - padding * 2);
  const h = Math.max(1, height - padding * 2);
  const zoom = clampZoom(
    Math.min(maxZoom, w / Math.max(1, rect.width), h / Math.max(1, rect.height))
  );
  return {
    zoom,
    x: width / 2 - (rect.x + rect.width / 2) * zoom,
    y: height / 2 - (rect.y + rect.height / 2) * zoom,
  };
}

/** 격자 간격(세계 단위). 작은 칸이 화면에서 `minPx` 보다 작아지지 않게 5배씩 키운다. */
export function gridSpacing(
  zoom: number,
  base = 16,
  minPx = 8
): {minor: number; major: number} {
  let minor = base;
  while (minor * zoom < minPx) minor *= 5;
  return {minor, major: minor * 5};
}

export function sameViewport(a: Viewport, b: Viewport): boolean {
  return a.x === b.x && a.y === b.y && a.zoom === b.zoom;
}
