import type {GraphPortType} from '@/core/document';
import {
  containsPoint,
  distanceToCurve,
  type Point,
  type Rect,
} from '@/editor/canvas/geometry';
import {HEADER_HEIGHT, type Scene} from '@/editor/canvas/scene';

/**
 * 세계 좌표의 점 아래에 무엇이 있는가. 핀 → 노드 → 프레임 머리 → 연결선 → 빈 곳 차례로 본다. 핀은 노드 가장자리에서
 * `PIN_INSET` 안쪽에 그린다(캔버스 · DOM 모두).
 */

export const PIN_INSET = 8;
/** 핀 · 연결선을 맞히는 거리(화면 화소). */
export const PIN_HIT_PX = 10;
export const EDGE_HIT_PX = 6;
/** 프레임은 머리(이 높이)를 잡아야 고르고 옮긴다. 안쪽은 빈 곳처럼 상자 고르기가 된다. */
export const FRAME_GRIP = 32;

export type Hit =
  | {kind: 'pin'; node: string; handle: string; side: 'in' | 'out'; type: GraphPortType}
  | {kind: 'node'; node: string}
  | {kind: 'edge'; edge: string}
  | {kind: 'empty'};

/** 핀 그림의 가운데(세계 좌표). */
export function pinCenter(
  scene: Scene,
  node: string,
  handle: string,
  side: 'in' | 'out'
): Point | null {
  const p = scene.portPoint(node, handle, side);
  if (!p) return null;
  const n = scene.nodes.get(node);
  if (n?.form === 'reroute') return p;
  return {x: side === 'in' ? p.x + PIN_INSET : p.x - PIN_INSET, y: p.y};
}

export function hitTest(scene: Scene, p: Point, zoom: number): Hit {
  const pinRadius = Math.max(6, PIN_HIT_PX / zoom);
  const around: Rect = {
    x: p.x - pinRadius - PIN_INSET,
    y: p.y - pinRadius,
    width: (pinRadius + PIN_INSET) * 2,
    height: pinRadius * 2,
  };
  const near = scene.nodeIndex.query(around);
  let bestPin: Extract<Hit, {kind: 'pin'}> | null = null;
  let bestDistance = Infinity;
  for (const id of near) {
    const node = scene.nodes.get(id);
    if (!node || node.collapsed || node.form === 'frame' || node.form === 'memo')
      continue;
    for (const [side, list] of [
      ['in', node.inputs],
      ['out', node.outputs],
    ] as const) {
      for (const port of list) {
        const c = pinCenter(scene, id, port.id, side);
        if (!c) continue;
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d <= pinRadius && d < bestDistance) {
          bestDistance = d;
          bestPin = {kind: 'pin', node: id, handle: port.id, side, type: port.type};
        }
      }
    }
  }
  if (bestPin) return bestPin;

  // 위에 그린 것이 먼저다: 프레임이 아닌 노드, 그다음 프레임 머리(작은 프레임 먼저).
  const under = scene.nodeIndex
    .queryPoint(p)
    .map(id => scene.nodes.get(id))
    .filter(n => n !== undefined);
  const node = under.find(n => n.form !== 'frame');
  if (node) return {kind: 'node', node: node.id};

  const edgeRadius = Math.max(3, EDGE_HIT_PX / zoom);
  let bestEdge: string | null = null;
  bestDistance = Infinity;
  for (const id of scene.edgeIndex.queryPoint(p)) {
    const edge = scene.edges.get(id);
    if (!edge) continue;
    const d = distanceToCurve(edge.curve, p);
    if (d <= edgeRadius && d < bestDistance) {
      bestDistance = d;
      bestEdge = id;
    }
  }
  if (bestEdge) return {kind: 'edge', edge: bestEdge};

  const frame = under
    .filter(n => n.form === 'frame')
    .sort((a, b) => a.rect.width * a.rect.height - b.rect.width * b.rect.height)
    .find(n => p.y - n.rect.y <= Math.max(FRAME_GRIP, HEADER_HEIGHT / zoom));
  if (frame) return {kind: 'node', node: frame.id};
  return {kind: 'empty'};
}

/** 상자 고르기: 상자와 겹치는 노드(프레임은 다 들어야 한다). */
export function nodesInRect(scene: Scene, area: Rect): string[] {
  return scene.nodeIndex.query(area).filter(id => {
    const node = scene.nodes.get(id);
    if (!node) return false;
    if (node.form !== 'frame') return true;
    return (
      containsPoint(area, node.rect) &&
      containsPoint(area, {
        x: node.rect.x + node.rect.width,
        y: node.rect.y + node.rect.height,
      })
    );
  });
}

/** 프레임 안에 다 든 노드(프레임을 옮기면 함께 옮긴다). */
export function nodesInFrame(scene: Scene, frameId: string): string[] {
  const frame = scene.nodes.get(frameId);
  if (!frame || frame.form !== 'frame') return [];
  const r = frame.rect;
  return scene.nodeIndex.query(r).filter(id => {
    if (id === frameId) return false;
    const n = scene.nodes.get(id)?.rect;
    return (
      n !== undefined &&
      n.x >= r.x &&
      n.y >= r.y &&
      n.x + n.width <= r.x + r.width &&
      n.y + n.height <= r.y + r.height
    );
  });
}
