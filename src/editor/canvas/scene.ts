import type {GraphBody, GraphPortType, SerializedNode} from '@/core/document';
import type {DefResolver} from '@/core/functions';
import type {NodeDef, NodeShape} from '@/core/schema';
import {
  curveBounds,
  edgeCurve,
  inflate,
  unionRects,
  type Curve,
  type Point,
  type Rect,
} from '@/editor/canvas/geometry';
import {SpatialIndex} from '@/editor/canvas/spatial-index';

/**
 * 장면: 그래프 하나를 그리기 좋은 꼴로 바꾼 것. 노드의 상자 · 핀 자리 · 연결선 곡선과 공간 색인을 갖는다. 노드 크기는
 * 정의에서 어림하고(`estimateNodeSize`), DOM 으로 그린 노드는 잰 크기로 고친다(`resizeNode`).
 */

export const HEADER_HEIGHT = 30;
export const ROW_HEIGHT = 24;
export const OPTION_ROW_HEIGHT = 28;
export const NODE_PADDING_BOTTOM = 8;
export const REROUTE_SIZE = 16;
export const DEFAULT_FRAME_SIZE = {width: 400, height: 240};

export interface ScenePort {
  id: string;
  type: GraphPortType;
  label: string;
  /** 노드 위쪽에서 핀 가운데까지(세계 단위). */
  offsetY: number;
}

export interface SceneNode {
  id: string;
  kind: string;
  label: string;
  def?: NodeDef;
  shape: NodeShape;
  /** 범주 색. */
  color: string;
  rect: Rect;
  inputs: ScenePort[];
  outputs: ScenePort[];
  skipped: boolean;
  collapsed: boolean;
  parentId?: string;
  /** 노드 크기를 DOM 으로 잰 적이 있다. */
  measured: boolean;
}

export interface SceneEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  type: GraphPortType;
  curve: Curve;
  bounds: Rect;
}

function shapeOf(def: NodeDef | undefined): NodeShape {
  if (!def) return 'default';
  if (def.shape) return def.shape;
  if (def.isEvent) return 'event';
  if (def.isPure) return 'pure';
  return 'default';
}

/** 정의로 어림한 노드 크기. */
export function estimateNodeSize(
  node: SerializedNode,
  def: NodeDef | undefined
): {
  width: number;
  height: number;
} {
  const shape = shapeOf(def);
  if (shape === 'comment') return node.size ?? DEFAULT_FRAME_SIZE;
  if (shape === 'reroute') return {width: REROUTE_SIZE, height: REROUTE_SIZE};
  if (node.size) return node.size;
  const width = shape === 'pure' ? 168 : 220;
  if (node.data.collapsed) return {width, height: HEADER_HEIGHT};
  const rows = Math.max(def?.inputs.length ?? 0, def?.outputs.length ?? 0);
  const options = def?.options?.length ?? 0;
  return {
    width,
    height:
      HEADER_HEIGHT +
      rows * ROW_HEIGHT +
      options * OPTION_ROW_HEIGHT +
      NODE_PADDING_BOTTOM,
  };
}

function ports(
  def: NodeDef | undefined,
  side: 'inputs' | 'outputs',
  shape: NodeShape,
  height: number
) {
  const list = def?.[side] ?? [];
  if (shape === 'reroute') {
    return list.map(p => ({
      id: p.id,
      type: p.type,
      label: p.label,
      offsetY: height / 2,
    }));
  }
  const top = HEADER_HEIGHT + (def?.options?.length ?? 0) * OPTION_ROW_HEIGHT;
  return list.map((p, i) => ({
    id: p.id,
    type: p.type,
    label: p.label,
    offsetY: top + i * ROW_HEIGHT + ROW_HEIGHT / 2,
  }));
}

export class Scene {
  readonly graphId: string;
  readonly nodes = new Map<string, SceneNode>();
  readonly edges = new Map<string, SceneEdge>();
  readonly nodeIndex = new SpatialIndex();
  readonly edgeIndex = new SpatialIndex();
  /** 노드마다 이어진 연결선(움직이면 다시 잰다). */
  private readonly edgesOf = new Map<string, Set<string>>();
  /** 그린 차례: 프레임이 먼저다. */
  order: string[] = [];

  constructor(graphId: string) {
    this.graphId = graphId;
  }

  /** 핀의 세계 좌표. 접힌 노드는 머리 가운데 높이다. */
  portPoint(nodeId: string, handle: string, side: 'in' | 'out'): Point | null {
    const node = this.nodes.get(nodeId);
    if (!node) return null;
    const list = side === 'in' ? node.inputs : node.outputs;
    const port = list.find(p => p.id === handle);
    if (!port) return null;
    const x = side === 'in' ? node.rect.x : node.rect.x + node.rect.width;
    const y = node.collapsed
      ? node.rect.y + HEADER_HEIGHT / 2
      : node.rect.y + port.offsetY;
    return {x, y};
  }

  /** 모든 노드를 품는 사각형. */
  bounds(): Rect | null {
    return unionRects([...this.nodes.values()].map(n => n.rect));
  }

  /** DOM 으로 잰 크기로 고친다. 핀 자리는 정의의 줄 높이를 그대로 쓴다. 바뀌었으면 true. */
  resizeNode(id: string, width: number, height: number): boolean {
    const node = this.nodes.get(id);
    if (!node) return false;
    node.measured = true;
    if (
      Math.abs(node.rect.width - width) < 0.5 &&
      Math.abs(node.rect.height - height) < 0.5
    )
      return false;
    node.rect = {...node.rect, width, height};
    this.nodeIndex.insert(id, node.rect);
    for (const edgeId of this.edgesOf.get(id) ?? []) this.layoutEdge(edgeId);
    return true;
  }

  /** 연결선의 곡선을 다시 잰다(끝이 없으면 지운다). */
  layoutEdge(id: string): void {
    const edge = this.edges.get(id);
    if (!edge) return;
    const from = this.portPoint(edge.source, edge.sourceHandle, 'out');
    const to = this.portPoint(edge.target, edge.targetHandle, 'in');
    if (!from || !to) {
      this.edgeIndex.remove(id);
      return;
    }
    edge.curve = edgeCurve(from, to);
    edge.bounds = inflate(curveBounds(edge.curve), 4);
    this.edgeIndex.insert(id, edge.bounds);
  }

  addEdgeLink(nodeId: string, edgeId: string): void {
    let set = this.edgesOf.get(nodeId);
    if (!set) {
      set = new Set();
      this.edgesOf.set(nodeId, set);
    }
    set.add(edgeId);
  }
}

/** 그래프 하나의 장면. `functionId` 는 함수 그래프일 때 그 함수(입력 · 반환 노드의 핀). */
export function buildScene(
  body: Pick<GraphBody, 'id' | 'nodes' | 'edges'>,
  resolver: DefResolver,
  functionId?: string
): Scene {
  const scene = new Scene(body.id);
  const frames: string[] = [];
  const others: string[] = [];
  for (const node of body.nodes) {
    if (scene.nodes.has(node.id)) continue;
    const def = resolver.def(node, functionId);
    const shape = shapeOf(def);
    const size = estimateNodeSize(node, def);
    const rect = {x: node.position.x, y: node.position.y, ...size};
    scene.nodes.set(node.id, {
      id: node.id,
      kind: node.kind,
      label: node.data.label || def?.label || node.kind,
      def,
      shape,
      color: def?.color ?? '#6B7280',
      rect,
      inputs: ports(def, 'inputs', shape, size.height),
      outputs: ports(def, 'outputs', shape, size.height),
      skipped: node.data.skipped === true,
      collapsed: node.data.collapsed === true,
      parentId: node.parentId,
      measured: false,
    });
    scene.nodeIndex.insert(node.id, rect);
    (shape === 'comment' ? frames : others).push(node.id);
  }
  scene.order = [...frames, ...others];
  for (const e of body.edges) {
    if (
      scene.edges.has(e.id) ||
      !scene.nodes.has(e.source) ||
      !scene.nodes.has(e.target)
    )
      continue;
    const blank = {x: 0, y: 0};
    scene.edges.set(e.id, {
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
      type: e.portType,
      curve: {from: blank, c1: blank, c2: blank, to: blank},
      bounds: {x: 0, y: 0, width: 0, height: 0},
    });
    scene.addEdgeLink(e.source, e.id);
    scene.addEdgeLink(e.target, e.id);
    scene.layoutEdge(e.id);
  }
  return scene;
}
