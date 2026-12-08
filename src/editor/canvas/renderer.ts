import type {GraphPortType} from '@/core/document';
import type {Rect} from '@/editor/canvas/geometry';
import {
  COMPACT_SYMBOLS,
  headerColors,
  pinPolygon,
  pinShape,
} from '@/editor/canvas/node-style';
import {
  HEADER_HEIGHT,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from '@/editor/canvas/scene';
import type {CanvasTheme} from '@/editor/canvas/theme';
import {gridSpacing, visibleRect, type Viewport} from '@/editor/canvas/viewport';

/**
 * 캔버스 한 장에 그린다: 바탕 · 격자 · 프레임 · 연결선 · DOM 으로 그리지 않는 노드. 한 프레임에 한 번 부른다
 * (`GraphCanvasNext` 가 `requestAnimationFrame` 으로 모은다). 화면 밖은 색인으로 거른다.
 *
 * 단계(docs/plans/blueprint-editor.md 의 "단계별 그리기"): 확대 0.6 이상은 전체(화면 안의 노드를 DOM 으로), 0.25 ~ 0.6
 * 은 요약(머리와 핀만 캔버스에), 0.25 미만은 블록(범주 색 사각형과 곧은 연결선)이다. DOM 노드가 상한을 넘으면 요약으로
 * 내린다.
 */

/** 이 확대 이상이면 화면 안의 노드를 DOM 으로 그린다. */
export const DOM_ZOOM = 0.6;
/** 이 확대 미만이면 노드를 범주 색 블록으로만 그린다. */
export const BLOCK_ZOOM = 0.25;
/** DOM 으로 그리는 노드 수의 상한. 넘으면 요약으로 그린다. */
export const DOM_NODE_LIMIT = 300;

export type DrawLevel = 'full' | 'summary' | 'block';

export function drawLevel(zoom: number): DrawLevel {
  if (zoom >= DOM_ZOOM) return 'full';
  if (zoom >= BLOCK_ZOOM) return 'summary';
  return 'block';
}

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

/** 화면의 상태(고름 · 실행 중 · 오류 · 중단점). 문서에는 들지 않는다. */
export interface CanvasDecor {
  selectedNodes?: ReadonlySet<string>;
  selectedEdges?: ReadonlySet<string>;
  runningNodes?: ReadonlySet<string>;
  runningEdges?: ReadonlySet<string>;
  /** 노드 id → 오류 글. */
  errorNodes?: ReadonlyMap<string, string>;
  errorEdges?: ReadonlySet<string>;
  breakpoints?: ReadonlySet<string>;
  /** 디버거가 멈춘 노드. */
  pausedNode?: string;
  /** 노드 위에 붙이는 마지막 값(짧은 글). */
  values?: ReadonlyMap<string, string>;
  /** 밝혀 보일 연결선(노드를 놓으면 끼울 선 등). 고른 선처럼 그린다. */
  highlightEdges?: ReadonlySet<string>;
  /** 잇는 중에 핀마다 받을 수 있는지(`ok` · `convert` 는 밝게, `no` 는 흐리게). */
  pinState?(
    node: string,
    handle: string,
    side: 'in' | 'out',
    type: GraphPortType
  ): PinState | undefined;
}

export type PinState = 'ok' | 'convert' | 'no';

export const NO_DECOR: CanvasDecor = {};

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
  decor?: CanvasDecor;
  /** 밀리초. 실행 중인 연결선의 흐름을 움직인다. */
  time?: number;
}

export interface DrawStats {
  nodes: number;
  edges: number;
  /** 화면 안의 노드(DOM 포함). */
  visibleNodes: number;
  level: DrawLevel;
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

/** 핀 하나(세계 좌표의 가운데). 이어진 핀은 채우고 빈 핀은 테두리만 긋는다. */
export function drawPin(
  ctx: Ctx,
  x: number,
  y: number,
  type: GraphPortType,
  linked: boolean,
  theme: CanvasTheme,
  r = 4.5
): void {
  const color = theme.pins[type];
  const points = pinPolygon(pinShape(type), r);
  ctx.beginPath();
  if (points.length === 0) ctx.arc(x, y, r, 0, Math.PI * 2);
  else {
    ctx.moveTo(x + points[0][0], y + points[0][1]);
    for (const [px, py] of points.slice(1)) ctx.lineTo(x + px, y + py);
    ctx.closePath();
  }
  if (linked) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.fillStyle = theme.nodeSurface;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
}

/** 프레임 색(`values.color`, `#rrggbb`)이 있으면 그 색을 옅게 깐다. */
export function frameColor(node: SceneNode): string | undefined {
  const color = node.values.color;
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
}

function drawFrame(
  ctx: Ctx,
  node: SceneNode,
  theme: CanvasTheme,
  zoom: number,
  selected: boolean
) {
  const color = frameColor(node);
  ctx.beginPath();
  roundRect(ctx, node.rect, 6);
  ctx.fillStyle = color ? `${color}2e` : theme.frameSurface;
  ctx.fill();
  ctx.lineWidth = Math.max(selected ? 2 : 1, (selected ? 2 : 1) / zoom);
  ctx.strokeStyle = selected
    ? theme.nodeSelected
    : color
      ? `${color}aa`
      : theme.frameBorder;
  ctx.stroke();
  // 멀리서도 읽히게 글자를 화면 기준 14px 이상으로 키운다.
  const size = Math.max(14, 14 / zoom);
  if (size < node.rect.height / 2) {
    ctx.fillStyle = theme.frameText;
    ctx.font = `600 ${size}px sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(node.label, node.rect.x + 10, node.rect.y + 8, node.rect.width - 20);
  }
}

function wrapLines(ctx: Ctx, text: string, width: number, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const next = line + word;
      if (line && ctx.measureText(next).width > width) {
        out.push(line.trimEnd());
        line = word.trimStart();
      } else line = next;
      if (out.length >= max) return out;
    }
    out.push(line);
    if (out.length >= max) return out;
  }
  return out;
}

function drawMemo(ctx: Ctx, node: SceneNode, theme: CanvasTheme, zoom: number) {
  const r = node.rect;
  ctx.beginPath();
  roundRect(ctx, r, 4);
  ctx.fillStyle = theme.memoSurface;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1 / zoom);
  ctx.strokeStyle = theme.memoBorder;
  ctx.stroke();
  if (zoom < BLOCK_ZOOM) return;
  const text = typeof node.values.text === 'string' ? node.values.text : '';
  ctx.fillStyle = theme.memoText;
  ctx.font = '13px sans-serif';
  ctx.textBaseline = 'top';
  const lines = wrapLines(ctx, text, r.width - 20, Math.floor((r.height - 16) / 18));
  lines.forEach((line, i) => ctx.fillText(line, r.x + 10, r.y + 10 + i * 18));
}

function drawNodeBody(
  ctx: Ctx,
  node: SceneNode,
  scene: Scene,
  theme: CanvasTheme,
  zoom: number,
  decor: CanvasDecor
) {
  const r = node.rect;
  const header = node.form !== 'compact' && node.form !== 'pill';
  ctx.beginPath();
  roundRect(
    ctx,
    r,
    node.form === 'pill' ? r.height / 2 : node.form === 'event' ? 10 : 6
  );
  ctx.fillStyle = theme.nodeSurface;
  ctx.fill();
  ctx.lineWidth = Math.max(1, 1 / zoom);
  ctx.strokeStyle = node.form === 'pill' ? node.color : theme.nodeBorder;
  ctx.stroke();
  const textVisible = zoom * 12 >= 5;
  if (header) {
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, r, node.form === 'event' ? 10 : 6);
    ctx.clip();
    const colors = headerColors(node.color);
    ctx.fillStyle = colors.background;
    ctx.fillRect(r.x, r.y, r.width, Math.min(HEADER_HEIGHT, r.height));
    ctx.restore();
    if (textVisible) {
      ctx.fillStyle = colors.text;
      ctx.font = '600 12px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.label, r.x + 10, r.y + HEADER_HEIGHT / 2, r.width - 20);
    }
  } else if (textVisible) {
    ctx.fillStyle = theme.nodeText;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (node.form === 'compact') {
      ctx.font = '600 18px sans-serif';
      ctx.fillText(
        COMPACT_SYMBOLS[node.kind] ?? node.label,
        r.x + r.width / 2,
        r.y + r.height / 2
      );
    } else {
      ctx.font = '600 12px sans-serif';
      ctx.fillText(node.label, r.x + r.width / 2, r.y + r.height / 2, r.width - 24);
    }
    ctx.textAlign = 'start';
  }
  if (node.collapsed) return;
  const alpha = ctx.globalAlpha;
  for (const [side, list] of [
    ['in', node.inputs],
    ['out', node.outputs],
  ] as const) {
    for (const port of list) {
      const point = scene.portPoint(node.id, port.id, side);
      if (!point) continue;
      const state = decor.pinState?.(node.id, port.id, side, port.type);
      const x = side === 'in' ? point.x + 8 : point.x - 8;
      ctx.globalAlpha = state === 'no' ? alpha * 0.25 : alpha;
      drawPin(
        ctx,
        x,
        point.y,
        port.type,
        scene.isLinked(node.id, port.id, side),
        theme
      );
      if (state === 'ok' || state === 'convert') {
        ctx.beginPath();
        ctx.arc(x, point.y, 8, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = theme.nodeSelected;
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = alpha;
}

function drawNode(
  ctx: Ctx,
  node: SceneNode,
  scene: Scene,
  theme: CanvasTheme,
  zoom: number,
  decor: CanvasDecor
) {
  const r = node.rect;
  if (zoom < BLOCK_ZOOM && node.form !== 'memo') {
    ctx.fillStyle = node.color;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    return;
  }
  if (node.form === 'reroute') {
    const linked = scene.isLinked(node.id, node.inputs[0]?.id ?? '', 'in');
    drawPin(
      ctx,
      r.x + r.width / 2,
      r.y + r.height / 2,
      node.inputs[0]?.type ?? 'any',
      linked,
      theme,
      r.width / 2
    );
    return;
  }
  if (node.form === 'memo') {
    drawMemo(ctx, node, theme, zoom);
    return;
  }
  ctx.globalAlpha = node.skipped ? 0.45 : 1;
  drawNodeBody(ctx, node, scene, theme, zoom, decor);
  ctx.globalAlpha = 1;
}

/** 노드 위의 상태 표시(고름 · 실행 중 · 오류 · 중단점). DOM 노드는 스스로 그린다. */
function drawNodeDecor(
  ctx: Ctx,
  node: SceneNode,
  decor: CanvasDecor,
  theme: CanvasTheme,
  zoom: number
) {
  const r = node.rect;
  const ring = (color: string, width: number, gap: number) => {
    ctx.beginPath();
    roundRect(
      ctx,
      {
        x: r.x - gap,
        y: r.y - gap,
        width: r.width + gap * 2,
        height: r.height + gap * 2,
      },
      8
    );
    ctx.lineWidth = width / zoom;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  if (decor.runningNodes?.has(node.id)) ring(theme.running, 3, 3 / zoom);
  if (decor.errorNodes?.has(node.id)) ring(theme.error, 2, 1 / zoom);
  if (decor.selectedNodes?.has(node.id)) ring(theme.nodeSelected, 2, 1 / zoom);
  if (decor.pausedNode === node.id) {
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ring(theme.running, 3, 6 / zoom);
    ctx.setLineDash([]);
  }
  if (decor.breakpoints?.has(node.id)) {
    ctx.beginPath();
    ctx.arc(r.x, r.y, Math.max(5, 5 / zoom), 0, Math.PI * 2);
    ctx.fillStyle = theme.error;
    ctx.fill();
  }
  const value = decor.values?.get(node.id);
  if (value !== undefined && zoom >= BLOCK_ZOOM) drawValueBadge(ctx, r, value, zoom);
}

/** 노드 오른쪽 위에 붙는 마지막 값. 크기는 화면 기준으로 같다. */
function drawValueBadge(ctx: Ctx, r: Rect, text: string, zoom: number) {
  const size = 11 / zoom;
  ctx.font = `600 ${size}px ui-monospace, monospace`;
  const width = (ctx.measureText?.(text).width ?? text.length * size * 0.6) + 10 / zoom;
  const height = 18 / zoom;
  const box = {x: r.x + r.width - width, y: r.y - height - 4 / zoom, width, height};
  ctx.beginPath();
  roundRect(ctx, box, 4 / zoom);
  ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
  ctx.fill();
  ctx.fillStyle = '#f9fafb';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, box.x + 5 / zoom, box.y + height / 2);
}

type EdgeState = 'normal' | 'skipped' | 'selected' | 'error' | 'running';

function edgeState(edge: SceneEdge, decor: CanvasDecor): EdgeState {
  if (decor.errorEdges?.has(edge.id)) return 'error';
  if (decor.selectedEdges?.has(edge.id) || decor.highlightEdges?.has(edge.id))
    return 'selected';
  if (decor.runningEdges?.has(edge.id)) return 'running';
  if (edge.skipped) return 'skipped';
  return 'normal';
}

function traceEdges(ctx: Ctx, edges: SceneEdge[], straight: boolean): void {
  ctx.beginPath();
  for (const {curve: c} of edges) {
    ctx.moveTo(c.from.x, c.from.y);
    if (straight) ctx.lineTo(c.to.x, c.to.y);
    else ctx.bezierCurveTo(c.c1.x, c.c1.y, c.c2.x, c.c2.y, c.to.x, c.to.y);
  }
}

function drawEdges(
  ctx: Ctx,
  p: DrawParams,
  edges: SceneEdge[],
  level: DrawLevel
): void {
  const {theme, viewport: v} = p;
  const decor = p.decor ?? NO_DECOR;
  const straight = level === 'block';
  // 타입 · 상태마다 한 길로 모아 긋는다.
  const groups = new Map<string, SceneEdge[]>();
  for (const edge of edges) {
    const key = `${edgeState(edge, decor)}|${edge.drawType}`;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    list.push(edge);
  }
  const order: EdgeState[] = ['skipped', 'normal', 'running', 'selected', 'error'];
  for (const state of order) {
    for (const [key, list] of groups) {
      const [s, type] = key.split('|') as [EdgeState, GraphPortType];
      if (s !== state) continue;
      const width = Math.max(EDGE_WIDTH[type], 1 / v.zoom);
      if (state === 'selected' || state === 'error') {
        traceEdges(ctx, list, straight);
        ctx.strokeStyle = state === 'error' ? theme.error : theme.nodeSelected;
        ctx.lineWidth = width + 4;
        ctx.globalAlpha = 0.55;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      traceEdges(ctx, list, straight);
      ctx.strokeStyle = state === 'error' ? theme.error : theme.pins[type];
      ctx.lineWidth = width;
      if (state === 'skipped') {
        ctx.globalAlpha = 0.35;
        ctx.setLineDash([6, 6]);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      if (state === 'running') {
        traceEdges(ctx, list, straight);
        ctx.strokeStyle = theme.running;
        ctx.lineWidth = width;
        ctx.setLineDash([8, 12]);
        ctx.lineDashOffset = -((p.time ?? 0) / 25) % 20;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
      }
    }
  }
}

export function drawScene(ctx: Ctx, p: DrawParams): DrawStats {
  const {scene, viewport: v, theme, dpr} = p;
  const decor = p.decor ?? NO_DECOR;
  const level = drawLevel(v.zoom);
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
    if (node.form === 'frame') frames.push(node);
    else if (!p.domNodes.has(id)) nodes.push(node);
  }
  for (const frame of frames) {
    drawFrame(ctx, frame, theme, v.zoom, decor.selectedNodes?.has(frame.id) === true);
  }
  const edges: SceneEdge[] = [];
  for (const id of scene.edgeIndex.query(area)) {
    const edge = scene.edges.get(id);
    if (edge) edges.push(edge);
  }
  drawEdges(ctx, p, edges, level);
  for (const node of nodes) drawNode(ctx, node, scene, theme, v.zoom, decor);
  for (const node of nodes) drawNodeDecor(ctx, node, decor, theme, v.zoom);
  return {
    nodes: nodes.length + frames.length,
    edges: edges.length,
    visibleNodes: visible.length,
    level,
  };
}

/** DOM 으로 그릴 노드: 전체 단계이고 화면 안의 노드가 상한 이하일 때 그 노드들(프레임 · 리라우트 빼고). */
export function pickDomNodes(scene: Scene, area: Rect, zoom: number): string[] {
  if (drawLevel(zoom) !== 'full') return [];
  const ids = scene.nodeIndex.query(area).filter(id => {
    const form = scene.nodes.get(id)?.form;
    return form !== 'frame' && form !== 'reroute';
  });
  return ids.length > DOM_NODE_LIMIT ? [] : ids.sort();
}
