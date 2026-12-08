import type {
  GraphBody,
  GraphPortType,
  GraphVariable,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import type {DefResolver} from '@/core/functions';
import type {NodeDef, PortDef} from '@/core/schema';
import {
  curveBounds,
  edgeCurve,
  inflate,
  unionRects,
  type Curve,
  type Point,
  type Rect,
} from '@/editor/canvas/geometry';
import {
  nodeBadges,
  nodeForm,
  type NodeBadge,
  type NodeForm,
} from '@/editor/canvas/node-style';
import {SpatialIndex} from '@/editor/canvas/spatial-index';

/**
 * 장면: 그래프 하나를 그리기 좋은 꼴로 바꾼 것. 노드의 상자 · 핀 자리 · 연결선 곡선과 공간 색인을 갖는다. 노드 크기는
 * 정의에서 어림하고(`estimateNodeSize`), DOM 으로 그린 노드는 잰 크기로 고친다(`resizeNode`). 핀의 높이는 줄 높이로
 * 정해지므로 DOM 노드도 같은 줄 높이로 그린다(`NodeView`).
 */

export const HEADER_HEIGHT = 30;
export const ROW_HEIGHT = 24;
export const OPTION_ROW_HEIGHT = 28;
export const NODE_PADDING = 6;
export const REROUTE_SIZE = 16;
export const PILL_HEIGHT = 28;
export const COMPACT_PADDING = 6;
export const DEFAULT_FRAME_SIZE = {width: 400, height: 240};
export const DEFAULT_MEMO_SIZE = {width: 220, height: 120};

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
  form: NodeForm;
  badges: NodeBadge[];
  /** 범주 색. */
  color: string;
  rect: Rect;
  inputs: ScenePort[];
  outputs: ScenePort[];
  /** 노드에 붙은 값(핀 값 · 선택지 · 메모 글). */
  values: Record<string, unknown>;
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
  /** 그리는 타입. `any` 는 상대 핀의 타입을 따른다. */
  drawType: GraphPortType;
  /** 한쪽 끝이 건너뛴 노드다. */
  skipped: boolean;
  curve: Curve;
  bounds: Rect;
}

export interface SceneOptions {
  /** 함수 그래프면 그 함수(입력 · 반환 노드의 핀). */
  functionId?: string;
  /** 변수 노드의 이름을 보이는 데 쓴다. */
  variables?: readonly GraphVariable[];
  /** 노드 이름(번역). 없으면 정의의 이름. */
  nodeLabel?(def: NodeDef): string;
  /** 핀 이름(번역). 없으면 정의의 이름. */
  portLabel?(port: PortDef): string;
}

/** 핀 줄이 시작하는 높이. */
function rowsTop(form: NodeForm, def: NodeDef | undefined): number {
  if (form === 'compact') return COMPACT_PADDING;
  return HEADER_HEIGHT + (def?.options?.length ?? 0) * OPTION_ROW_HEIGHT;
}

/** 정의로 어림한 노드 크기. */
export function estimateNodeSize(
  node: Pick<SerializedNode, 'kind' | 'size' | 'data'>,
  def: NodeDef | undefined
): {width: number; height: number} {
  const form = nodeForm(node.kind, def);
  if (form === 'frame') return node.size ?? DEFAULT_FRAME_SIZE;
  if (form === 'memo') return node.size ?? DEFAULT_MEMO_SIZE;
  if (form === 'reroute') return {width: REROUTE_SIZE, height: REROUTE_SIZE};
  if (form === 'pill') return {width: 132, height: PILL_HEIGHT};
  const rows = Math.max(def?.inputs.length ?? 0, def?.outputs.length ?? 0);
  if (form === 'compact') {
    return {width: 88, height: Math.max(2, rows) * ROW_HEIGHT + COMPACT_PADDING * 2};
  }
  const width = form === 'pure' ? 168 : 220;
  if (node.data.collapsed) return {width, height: HEADER_HEIGHT};
  return {width, height: rowsTop(form, def) + rows * ROW_HEIGHT + NODE_PADDING};
}

function ports(
  def: NodeDef | undefined,
  side: 'inputs' | 'outputs',
  form: NodeForm,
  height: number,
  label: (port: PortDef) => string
): ScenePort[] {
  const list = def?.[side] ?? [];
  const center = (p: PortDef) => ({
    id: p.id,
    type: p.type,
    label: label(p),
    offsetY: height / 2,
  });
  if (form === 'reroute' || form === 'pill') return list.map(center);
  if (form === 'compact' && list.length === 1) return list.map(center);
  const top = rowsTop(form, def);
  return list.map((p, i) => ({
    id: p.id,
    type: p.type,
    label: label(p),
    offsetY: top + i * ROW_HEIGHT + ROW_HEIGHT / 2,
  }));
}

function variableName(
  node: SerializedNode,
  variables: ReadonlyMap<string, GraphVariable>
): string | undefined {
  const id = node.data.values.variableId;
  return typeof id === 'string' ? variables.get(id)?.name : undefined;
}

interface SceneContext {
  resolver: DefResolver;
  options: SceneOptions;
  variables: ReadonlyMap<string, GraphVariable>;
  portLabel: (port: PortDef) => string;
}

function makeSceneNode(node: SerializedNode, ctx: SceneContext): SceneNode {
  const def = ctx.resolver.def(node, ctx.options.functionId);
  const form = nodeForm(node.kind, def);
  const size = estimateNodeSize(node, def);
  const name = variableName(node, ctx.variables);
  // 함수 노드의 이름은 함수 이름이라 번역하지 않는다.
  const translate = form !== 'call' && ctx.options.nodeLabel;
  const base =
    node.data.label || (def ? (translate ? translate(def) : def.label) : node.kind);
  return {
    id: node.id,
    kind: node.kind,
    label: form === 'pill' ? (name ?? base) : name ? `${base} ${name}` : base,
    def,
    form,
    badges: nodeBadges(node.kind, def),
    color: def?.color ?? '#6B7280',
    rect: {x: node.position.x, y: node.position.y, ...size},
    inputs: ports(def, 'inputs', form, size.height, ctx.portLabel),
    outputs: ports(def, 'outputs', form, size.height, ctx.portLabel),
    values: node.data.values,
    skipped: node.data.skipped === true,
    collapsed: node.data.collapsed === true,
    parentId: node.parentId,
    measured: false,
  };
}

/** 위치만 다른가(같은 노드를 옮긴 것). */
function movedOnly(a: SerializedNode, b: SerializedNode): boolean {
  return (
    a.kind === b.kind &&
    a.data === b.data &&
    a.size === b.size &&
    a.parentId === b.parentId
  );
}

export class Scene {
  readonly graphId: string;
  readonly nodes = new Map<string, SceneNode>();
  readonly edges = new Map<string, SceneEdge>();
  readonly nodeIndex = new SpatialIndex();
  readonly edgeIndex = new SpatialIndex();
  /** 바뀔 때마다 는다(그리기 · DOM 층이 다시 읽는다). */
  version = 0;
  /** 노드마다 이어진 연결선(움직이면 다시 잰다). */
  private readonly edgesOf = new Map<string, Set<string>>();
  /** 이어진 핀(`노드:핀:in|out`)마다 연결선 수. */
  private readonly linked = new Map<string, number>();
  /** 장면을 만든 문서의 노드 · 연결선(객체가 같은지로 바뀐 것을 안다). */
  private readonly nodeSource = new Map<string, SerializedNode>();
  private readonly edgeSource = new Map<string, SerializedEdge>();
  private readonly ctx: SceneContext;

  constructor(graphId: string, resolver: DefResolver, options: SceneOptions = {}) {
    this.graphId = graphId;
    this.ctx = {
      resolver,
      options,
      variables: new Map((options.variables ?? []).map(v => [v.id, v])),
      portLabel: options.portLabel ?? (port => port.label),
    };
  }

  /** 그린 차례: 프레임이 먼저다. */
  get order(): string[] {
    const ids = [...this.nodes.values()];
    return [
      ...ids.filter(n => n.form === 'frame').map(n => n.id),
      ...ids.filter(n => n.form !== 'frame').map(n => n.id),
    ];
  }

  isLinked(nodeId: string, handle: string, side: 'in' | 'out'): boolean {
    return (this.linked.get(`${nodeId}:${handle}:${side}`) ?? 0) > 0;
  }

  /** 핀의 세계 좌표. 접힌 노드는 머리 가운데 높이다. */
  portPoint(nodeId: string, handle: string, side: 'in' | 'out'): Point | null {
    const node = this.nodes.get(nodeId);
    if (!node) return null;
    const list = side === 'in' ? node.inputs : node.outputs;
    const port = list.find(p => p.id === handle);
    if (!port) return null;
    if (node.form === 'reroute') {
      return {
        x: node.rect.x + node.rect.width / 2,
        y: node.rect.y + node.rect.height / 2,
      };
    }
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

  /** DOM 으로 잰 크기로 고친다. 핀 자리는 줄 높이를 그대로 쓴다. 바뀌었으면 true. */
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
    if (node.form === 'pill' || node.form === 'compact') {
      for (const list of [node.inputs, node.outputs]) {
        if (node.form === 'pill' || list.length === 1)
          for (const p of list) p.offsetY = height / 2;
      }
    }
    this.nodeIndex.insert(id, node.rect);
    for (const edgeId of this.edgesOf.get(id) ?? []) this.layoutEdge(edgeId);
    this.version++;
    return true;
  }

  /** 연결선의 곡선을 다시 잰다(끝이 없으면 색인에서 뺀다). */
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

  private link(key: string, by: number) {
    const count = (this.linked.get(key) ?? 0) + by;
    if (count > 0) this.linked.set(key, count);
    else this.linked.delete(key);
  }

  private putNode(node: SerializedNode): void {
    const prev = this.nodes.get(node.id);
    const next = makeSceneNode(node, this.ctx);
    // 같은 형태 · 같은 접힘이면 DOM 으로 잰 크기를 이어 쓴다.
    if (
      prev?.measured &&
      prev.kind === next.kind &&
      prev.collapsed === next.collapsed
    ) {
      next.rect = {...next.rect, width: prev.rect.width, height: prev.rect.height};
      next.measured = true;
    }
    this.nodes.set(node.id, next);
    this.nodeSource.set(node.id, node);
    this.nodeIndex.insert(node.id, next.rect);
  }

  private moveNode(node: SerializedNode): void {
    const scene = this.nodes.get(node.id);
    if (!scene) return;
    scene.rect = {...scene.rect, x: node.position.x, y: node.position.y};
    this.nodeSource.set(node.id, node);
    this.nodeIndex.insert(node.id, scene.rect);
  }

  private dropNode(id: string): void {
    this.nodes.delete(id);
    this.nodeSource.delete(id);
    this.nodeIndex.remove(id);
  }

  private putEdge(e: SerializedEdge): void {
    const source = this.nodes.get(e.source);
    const target = this.nodes.get(e.target);
    if (!source || !target) return;
    const sourceType = source.outputs.find(p => p.id === e.sourceHandle)?.type;
    const targetType = target.inputs.find(p => p.id === e.targetHandle)?.type;
    const drawType =
      e.portType !== 'any'
        ? e.portType
        : sourceType && sourceType !== 'any'
          ? sourceType
          : (targetType ?? 'any');
    const blank = {x: 0, y: 0};
    if (this.edges.has(e.id)) this.dropEdge(e.id);
    const edge: SceneEdge = {
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
      type: e.portType,
      drawType,
      skipped: source.skipped || target.skipped,
      curve: {from: blank, c1: blank, c2: blank, to: blank},
      bounds: {x: 0, y: 0, width: 0, height: 0},
    };
    this.edges.set(e.id, edge);
    this.edgeSource.set(e.id, e);
    for (const nodeId of [e.source, e.target]) {
      let set = this.edgesOf.get(nodeId);
      if (!set) {
        set = new Set();
        this.edgesOf.set(nodeId, set);
      }
      set.add(e.id);
    }
    this.link(`${e.source}:${e.sourceHandle}:out`, 1);
    this.link(`${e.target}:${e.targetHandle}:in`, 1);
    this.layoutEdge(e.id);
  }

  private dropEdge(id: string): void {
    const edge = this.edges.get(id);
    if (!edge) return;
    this.edges.delete(id);
    this.edgeSource.delete(id);
    this.edgeIndex.remove(id);
    this.edgesOf.get(edge.source)?.delete(id);
    this.edgesOf.get(edge.target)?.delete(id);
    this.link(`${edge.source}:${edge.sourceHandle}:out`, -1);
    this.link(`${edge.target}:${edge.targetHandle}:in`, -1);
  }

  /**
   * 문서의 그래프를 따라 고친다. 객체가 같은 노드 · 연결선은 건너뛰고, 위치만 바뀐 노드는 옮기기만 한다. 바뀐 것이
   * 있으면 true.
   */
  sync(body: Pick<GraphBody, 'nodes' | 'edges'>): boolean {
    let changed = false;
    const touched = new Set<string>();
    const seenNodes = new Set<string>();
    for (const node of body.nodes) {
      if (seenNodes.has(node.id)) continue;
      seenNodes.add(node.id);
      const prev = this.nodeSource.get(node.id);
      if (prev === node) continue;
      changed = true;
      touched.add(node.id);
      if (prev && movedOnly(prev, node)) this.moveNode(node);
      else this.putNode(node);
    }
    for (const id of [...this.nodes.keys()]) {
      if (seenNodes.has(id)) continue;
      changed = true;
      for (const edgeId of [...(this.edgesOf.get(id) ?? [])]) this.dropEdge(edgeId);
      this.edgesOf.delete(id);
      this.dropNode(id);
    }
    const seenEdges = new Set<string>();
    for (const e of body.edges) {
      if (seenEdges.has(e.id)) continue;
      seenEdges.add(e.id);
      const prev = this.edgeSource.get(e.id);
      if (
        prev === e &&
        this.edges.has(e.id) &&
        !touched.has(e.source) &&
        !touched.has(e.target)
      )
        continue;
      if (prev === e && this.edges.has(e.id)) {
        // 끝 노드만 바뀌었다(옮김 · 건너뜀 등): 그리는 타입과 곡선을 다시 잰다.
        this.putEdge(e);
        continue;
      }
      changed = true;
      this.putEdge(e);
    }
    for (const id of [...this.edges.keys()]) {
      if (seenEdges.has(id)) continue;
      changed = true;
      this.dropEdge(id);
    }
    if (changed) this.version++;
    return changed;
  }
}

/** 그래프 하나의 장면. */
export function buildScene(
  body: Pick<GraphBody, 'id' | 'nodes' | 'edges'>,
  resolver: DefResolver,
  options: SceneOptions = {}
): Scene {
  const scene = new Scene(body.id, resolver, options);
  scene.sync(body);
  return scene;
}
