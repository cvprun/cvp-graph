import type {GraphPortType} from '@/core/document';
import type {Rect} from '@/editor/canvas/geometry';
import {HEADER_HEIGHT, type Scene, type SceneNode} from '@/editor/canvas/scene';
import type {CanvasTheme} from '@/editor/canvas/theme';
import {gridSpacing, visibleRect, type Viewport} from '@/editor/canvas/viewport';

/**
 * 캔버스 한 장에 그린다: 바탕 · 격자 · 프레임 · 연결선 · DOM 으로 그리지 않는 노드. 한 프레임에 한 번 부른다
 * (`GraphCanvasNext` 가 `requestAnimationFrame` 으로 모은다). 화면 밖은 색인으로 거른다.
 */

/** 이 확대 이상이면 화면 안의 노드를 DOM 으로 그린다. */
export const DOM_ZOOM = 0.6;
/** 이 확대 미만이면 노드를 범주 색 블록으로만 그린다. */
export const BLOCK_ZOOM = 0.25;
/** DOM 으로 그리는 노드 수의 상한. 넘으면 캔버스로 그린다. */
export const DOM_NODE_LIMIT = 300;

export const EDGE_WIDTH: Record<GraphPortType, number> = {
  exec: 2.5,
  boolean: 2,
  integer: 2,
  float: 2,
  string: 2,
  array: 3,
  object: 2,
  any: 2,
};

export interface DrawParams {
  scene: Scene;
  viewport: Viewport;
  /** CSS 화소. */
  width: number;
  height: number;
  dpr: number;
  theme: CanvasTheme;
  /** DOM 층이 그리는 노드. 캔버스는 건너뛴다. */
  domNodes: ReadonlySet<string>;
}

export interface DrawStats {
  nodes: number;
  edges: number;
  /** 화면 안의 노드(DOM 포함). */
  visibleNodes: number;
}

type Ctx = CanvasRenderingContext2D;

function roundRect(ctx: Ctx, r: Rect, radius: number): void {
  if (typeof ctx.roundRect === 'function')
    ctx.roundRect(r.x, r.y, r.width, r.height, radius);
  else ctx.rect(r.x, r.y, r.width, r.height);
}

function drawGrid(ctx: Ctx, p: DrawParams, area: Rect): void {
  const {viewport: v, theme} = p;
  const {minor, major} = gridSpacing(v.zoom);
  const line = (step: number, color: string) => {
    ctx.beginPath();
    const x0 = Math.floor(area.x / step) * step;
    const y0 = Math.floor(area.y / step) * step;
    for (let x = x0; x <= area.x + area.width; x += step) {
      const sx = Math.round(x * v.zoom + v.x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, p.height);
    }
    for (let y = y0; y <= area.y + area.height; y += step) {
      const sy = Math.round(y * v.zoom + v.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(p.width, sy);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  line(minor, theme.gridMinor);
  line(major, theme.gridMajor);
}

function drawFrame(ctx: Ctx, node: SceneNode, theme: CanvasTheme, zoom: number): void {
  ctx.beginPath();
  roundRect(ctx, node.rect, 6);
  ctx.fillStyle = theme.frameSurface;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1 / zoom);
  ctx.strokeStyle = theme.frameBorder;
  ctx.stroke();
  if (zoom * 14 >= 5) {
    ctx.fillStyle = theme.frameText;
    ctx.font = '600 14px sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(node.label, node.rect.x + 10, node.rect.y + 8, node.rect.width - 20);
  }
}

function drawNode(ctx: Ctx, node: SceneNode, theme: CanvasTheme, zoom: number): void {
  const r = node.rect;
  if (zoom < BLOCK_ZOOM) {
    ctx.fillStyle = node.color;
    ctx.globalAlpha = node.skipped ? 0.35 : 0.85;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.globalAlpha = 1;
    return;
  }
  if (node.shape === 'reroute') {
    ctx.beginPath();
    ctx.arc(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, 0, Math.PI * 2);
    ctx.fillStyle = theme.pins[node.inputs[0]?.type ?? 'any'];
    ctx.fill();
    return;
  }
  ctx.globalAlpha = node.skipped ? 0.45 : 1;
  ctx.beginPath();
  roundRect(ctx, r, 6);
  ctx.fillStyle = theme.nodeSurface;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1 / zoom);
  ctx.strokeStyle = theme.nodeBorder;
  ctx.stroke();
  // 머리 띠(범주 색).
  ctx.fillStyle = node.color;
  ctx.fillRect(r.x + 1, r.y + 1, r.width - 2, Math.min(4, r.height - 2));
  if (zoom * 12 >= 6) {
    ctx.fillStyle = theme.nodeText;
    ctx.font = '600 12px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.label, r.x + 10, r.y + HEADER_HEIGHT / 2 + 1, r.width - 20);
  }
  if (!node.collapsed) {
    for (const port of node.inputs) {
      ctx.fillStyle = theme.pins[port.type];
      ctx.fillRect(r.x - 3, r.y + port.offsetY - 3, 6, 6);
    }
    for (const port of node.outputs) {
      ctx.fillStyle = theme.pins[port.type];
      ctx.fillRect(r.x + r.width - 3, r.y + port.offsetY - 3, 6, 6);
    }
  }
  ctx.globalAlpha = 1;
}

export function drawScene(ctx: Ctx, p: DrawParams): DrawStats {
  const {scene, viewport: v, theme, dpr} = p;
  const area = visibleRect(v, p.width, p.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, p.width, p.height);
  drawGrid(ctx, p, area);

  ctx.setTransform(dpr * v.zoom, 0, 0, dpr * v.zoom, dpr * v.x, dpr * v.y);
  const visible = scene.nodeIndex.query(area);
  const frames: SceneNode[] = [];
  const nodes: SceneNode[] = [];
  for (const id of visible) {
    const node = scene.nodes.get(id);
    if (!node) continue;
    if (node.shape === 'comment') frames.push(node);
    else if (!p.domNodes.has(id)) nodes.push(node);
  }
  for (const frame of frames) drawFrame(ctx, frame, theme, v.zoom);

  // 연결선은 타입마다 한 길로 모아 긋는다.
  const byType = new Map<GraphPortType, string[]>();
  const edgeIds = scene.edgeIndex.query(area);
  for (const id of edgeIds) {
    const edge = scene.edges.get(id);
    if (!edge) continue;
    let list = byType.get(edge.type);
    if (!list) {
      list = [];
      byType.set(edge.type, list);
    }
    list.push(id);
  }
  for (const [type, ids] of byType) {
    ctx.beginPath();
    for (const id of ids) {
      const c = scene.edges.get(id)?.curve;
      if (!c) continue;
      ctx.moveTo(c.from.x, c.from.y);
      if (v.zoom < BLOCK_ZOOM) ctx.lineTo(c.to.x, c.to.y);
      else ctx.bezierCurveTo(c.c1.x, c.c1.y, c.c2.x, c.c2.y, c.to.x, c.to.y);
    }
    ctx.strokeStyle = theme.pins[type];
    ctx.lineWidth = Math.max(EDGE_WIDTH[type], 1 / v.zoom);
    ctx.stroke();
  }

  for (const node of nodes) drawNode(ctx, node, theme, v.zoom);
  return {
    nodes: nodes.length + frames.length,
    edges: edgeIds.length,
    visibleNodes: visible.length,
  };
}

/** DOM 으로 그릴 노드: 확대가 `DOM_ZOOM` 이상이고 화면 안의 노드가 상한 이하일 때 그 노드들(프레임 · 리라우트 빼고). */
export function pickDomNodes(scene: Scene, area: Rect, zoom: number): string[] {
  if (zoom < DOM_ZOOM) return [];
  const ids = scene.nodeIndex.query(area).filter(id => {
    const shape = scene.nodes.get(id)?.shape;
    return shape !== 'comment' && shape !== 'reroute';
  });
  return ids.length > DOM_NODE_LIMIT ? [] : ids.sort();
}
