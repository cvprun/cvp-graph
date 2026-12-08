/**
 * 자동 정렬. 층 배치(Sugiyama 식)를 직접 구현한다: 묶음 만들기 → 순환 끊기 → 층 나누기 → 층 안의 순서(무게중심
 * 왕복) → 좌표. 같은 입력에는 같은 결과를 낸다(난수를 쓰지 않는다). React · DOM 에 기대지 않는다.
 */

export interface LayoutInputNode {
  id: string;
  width?: number;
  height?: number;
  /** 지금 위치. 묶음(`parentId`) 안의 상대 위치를 지킬 때 쓴다. 없으면 (0, 0). */
  position?: {x: number; y: number};
  /**
   * 함께 옮길 묶음의 머리(프레임 등). 머리와 그 아래 노드들은 지금의 상대 위치를 지키며 한 덩어리로 놓인다.
   * 머리가 입력에 없으면 무시한다.
   */
  parentId?: string;
}

export interface LayoutInputEdge {
  id: string;
  source: string;
  target: string;
  /** 실행선이면 참. 층과 순서를 정할 때 값 선보다 무겁게 본다. */
  exec?: boolean;
}

export interface LayoutOptions {
  /** 층 사이의 가로 간격. 기본 80. */
  layerGap?: number;
  /** 한 층 안의 노드 사이 세로 간격. 기본 40. */
  nodeGap?: number;
  /** 이어지지 않은 덩어리 사이의 간격. 기본 120. */
  componentGap?: number;
}

export interface LaidOutPosition {
  id: string;
  position: {x: number; y: number};
}

const DEFAULT_WIDTH = 180;
const DEFAULT_HEIGHT = 100;
const DUMMY_HEIGHT = 8;
const ORDER_SWEEPS = 8;
const PLACE_SWEEPS = 6;
const EXEC_WEIGHT = 3;
/** 한 줄에 늘어놓는 외톨이 노드의 줄 폭 하한. */
const SHELF_MIN_WIDTH = 1200;

interface Unit {
  id: string;
  index: number;
  width: number;
  height: number;
  /** 묶음 안의 노드와 묶음 왼쪽 위로부터의 거리. */
  members: {id: string; dx: number; dy: number}[];
}

interface Link {
  from: number;
  to: number;
  weight: number;
}

/** 층 그래프의 꼭짓점. 노드 묶음이거나, 여러 층을 건너는 선을 잇는 가짜 점이다. */
interface Vertex {
  unit: number | null;
  layer: number;
  height: number;
  y: number;
  order: number;
  preds: {v: number; w: number}[];
  succs: {v: number; w: number}[];
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/** 노드를 묶음으로 모은다. 머리를 따라 맨 위까지 올라간 노드가 묶음이다. */
function buildUnits(nodes: LayoutInputNode[]): {
  units: Unit[];
  unitOf: Map<string, number>;
} {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const topOf = (node: LayoutInputNode): string => {
    let current = node;
    const seen = new Set<string>([current.id]);
    while (
      current.parentId &&
      byId.has(current.parentId) &&
      !seen.has(current.parentId)
    ) {
      current = byId.get(current.parentId)!;
      seen.add(current.id);
    }
    return current.id;
  };
  const groups = new Map<string, LayoutInputNode[]>();
  for (const node of nodes) {
    const top = topOf(node);
    const list = groups.get(top);
    if (list) list.push(node);
    else groups.set(top, [node]);
  }
  const units: Unit[] = [];
  const unitOf = new Map<string, number>();
  for (const [id, members] of groups) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const m of members) {
      const x = m.position?.x ?? 0;
      const y = m.position?.y ?? 0;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + finite(m.width, DEFAULT_WIDTH));
      maxY = Math.max(maxY, y + finite(m.height, DEFAULT_HEIGHT));
    }
    const index = units.length;
    units.push({
      id,
      index,
      width: maxX - minX,
      height: maxY - minY,
      members: members.map(m => ({
        id: m.id,
        dx: (m.position?.x ?? 0) - minX,
        dy: (m.position?.y ?? 0) - minY,
      })),
    });
    for (const m of members) unitOf.set(m.id, index);
  }
  return {units, unitOf};
}

/** 묶음 사이의 선. 같은 쌍은 하나로 합치고 무게를 더한다. 자기 자신으로 가는 선은 버린다. */
function buildLinks(edges: LayoutInputEdge[], unitOf: Map<string, number>): Link[] {
  const merged = new Map<string, Link>();
  for (const edge of edges) {
    const from = unitOf.get(edge.source);
    const to = unitOf.get(edge.target);
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${from}>${to}`;
    const weight = edge.exec ? EXEC_WEIGHT : 1;
    const link = merged.get(key);
    if (link) link.weight += weight;
    else merged.set(key, {from, to, weight});
  }
  return [...merged.values()];
}

/** 이어진 덩어리. 처음 나온 묶음의 순서를 지킨다. */
function components(count: number, links: Link[]): number[][] {
  const parent = Array.from({length: count}, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (const {from, to} of links) {
    const a = find(from);
    const b = find(to);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    const list = groups.get(root);
    if (list) list.push(i);
    else groups.set(root, [i]);
  }
  return [...groups.values()];
}

/**
 * 순환을 끊는다. 깊이 우선으로 돌며 되돌아가는 선을 뒤집는다. 들어오는 선이 없는 묶음부터, 무거운(실행) 선부터
 * 따라가므로 실행 흐름이 앞으로 가는 방향으로 남는다.
 */
function acyclic(members: number[], links: Link[]): Link[] {
  const out = new Map<number, Link[]>();
  const indegree = new Map<number, number>();
  for (const m of members) {
    out.set(m, []);
    indegree.set(m, 0);
  }
  for (const link of links) {
    out.get(link.from)!.push(link);
    indegree.set(link.to, indegree.get(link.to)! + 1);
  }
  for (const list of out.values())
    list.sort((a, b) => b.weight - a.weight || a.to - b.to);
  const state = new Map<number, 0 | 1 | 2>();
  const reversed = new Set<Link>();
  const visit = (start: number) => {
    const stack: {node: number; next: number}[] = [{node: start, next: 0}];
    state.set(start, 1);
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const list = out.get(top.node)!;
      if (top.next >= list.length) {
        state.set(top.node, 2);
        stack.pop();
        continue;
      }
      const link = list[top.next++];
      const s = state.get(link.to) ?? 0;
      if (s === 1) reversed.add(link);
      else if (s === 0) {
        state.set(link.to, 1);
        stack.push({node: link.to, next: 0});
      }
    }
  };
  const starts = [...members].sort(
    (a, b) => indegree.get(a)! - indegree.get(b)! || a - b
  );
  for (const m of starts) if (!state.get(m)) visit(m);
  return links.map(link =>
    reversed.has(link) ? {from: link.to, to: link.from, weight: link.weight} : link
  );
}

/** 위상 순서(칸 알고리즘). 같은 입력에 같은 순서가 나온다. */
function topological(members: number[], links: Link[]): number[] {
  const indegree = new Map<number, number>(members.map(m => [m, 0]));
  const out = new Map<number, number[]>(members.map(m => [m, []]));
  for (const {from, to} of links) {
    out.get(from)!.push(to);
    indegree.set(to, indegree.get(to)! + 1);
  }
  const queue = members.filter(m => indegree.get(m) === 0);
  for (let head = 0; head < queue.length; head++) {
    for (const next of out.get(queue[head])!) {
      const d = indegree.get(next)! - 1;
      indegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  return queue;
}

/**
 * 층을 나눈다. 먼저 가장 긴 경로로 왼쪽부터 층을 매기고, 뒤에서부터 노드를 다음 노드 바로 앞 층으로 당긴다. 값을
 * 만드는 노드가 쓰는 노드 옆에 붙는다.
 */
function assignLayers(members: number[], links: Link[]): Map<number, number> {
  const order = topological(members, links);
  const preds = new Map<number, number[]>(members.map(m => [m, []]));
  const succs = new Map<number, number[]>(members.map(m => [m, []]));
  for (const {from, to} of links) {
    preds.get(to)!.push(from);
    succs.get(from)!.push(to);
  }
  const layer = new Map<number, number>();
  for (const node of order) {
    let l = 0;
    for (const p of preds.get(node)!) l = Math.max(l, layer.get(p)! + 1);
    layer.set(node, l);
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const node = order[i];
    const next = succs.get(node)!;
    if (next.length === 0) continue;
    let min = Infinity;
    for (const s of next) min = Math.min(min, layer.get(s)!);
    layer.set(node, Math.max(layer.get(node)!, min - 1));
  }
  return layer;
}

/** 무게중심. 이웃이 없으면 null. */
function barycenter(
  neighbors: {v: number; w: number}[],
  vertices: Vertex[]
): number | null {
  if (neighbors.length === 0) return null;
  let sum = 0;
  let weight = 0;
  for (const {v, w} of neighbors) {
    sum += vertices[v].order * w;
    weight += w;
  }
  return sum / weight;
}

/** 층 안의 순서를 무게중심으로 왕복하며 다듬는다. */
function orderLayers(layers: number[][], vertices: Vertex[]): void {
  const sortLayer = (layer: number[], useSuccs: boolean) => {
    const keyed = layer.map((v, i) => {
      const center = barycenter(
        useSuccs ? vertices[v].succs : vertices[v].preds,
        vertices
      );
      return {v, key: center ?? vertices[v].order, i};
    });
    keyed.sort((a, b) => a.key - b.key || a.i - b.i);
    keyed.forEach(({v}, i) => {
      layer[i] = v;
      vertices[v].order = i;
    });
  };
  for (let sweep = 0; sweep < ORDER_SWEEPS; sweep++) {
    if (sweep % 2 === 0) {
      for (let l = 1; l < layers.length; l++) sortLayer(layers[l], false);
    } else {
      for (let l = layers.length - 2; l >= 0; l--) sortLayer(layers[l], true);
    }
  }
}

/**
 * 순서를 지키며 바라는 위치에 가장 가깝게 세로 위치를 정한다(제곱 오차 최소, 이웃끼리 겹치지 않음). 앞 노드들의
 * 높이와 간격을 빼면 "앞 값 이하" 조건만 남으므로 아이소토닉 회귀(인접 위반 병합)로 푼다.
 */
function placeLayer(
  layer: number[],
  desired: number[],
  vertices: Vertex[],
  gap: number
): void {
  const offsets: number[] = [];
  let offset = 0;
  for (const v of layer) {
    offsets.push(offset);
    offset += vertices[v].height + gap;
  }
  const blocks: {sum: number; count: number; start: number}[] = [];
  for (let i = 0; i < layer.length; i++) {
    blocks.push({sum: desired[i] - offsets[i], count: 1, start: i});
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (prev.sum / prev.count <= last.sum / last.count) break;
      prev.sum += last.sum;
      prev.count += last.count;
      blocks.pop();
    }
  }
  for (let b = 0; b < blocks.length; b++) {
    const value = blocks[b].sum / blocks[b].count;
    const end = b + 1 < blocks.length ? blocks[b + 1].start : layer.length;
    for (let i = blocks[b].start; i < end; i++) {
      vertices[layer[i]].y = value + offsets[i];
    }
  }
}

function placeVertically(layers: number[][], vertices: Vertex[], gap: number): void {
  for (const layer of layers) {
    let y = 0;
    for (const v of layer) {
      vertices[v].y = y;
      y += vertices[v].height + gap;
    }
  }
  const center = (v: number) => vertices[v].y + vertices[v].height / 2;
  const desiredOf = (v: number, neighbors: {v: number; w: number}[]) => {
    if (neighbors.length === 0) return vertices[v].y;
    let sum = 0;
    let weight = 0;
    for (const n of neighbors) {
      sum += center(n.v) * n.w;
      weight += n.w;
    }
    return sum / weight - vertices[v].height / 2;
  };
  for (let sweep = 0; sweep < PLACE_SWEEPS; sweep++) {
    const forward = sweep % 2 === 0;
    const indices = layers.map((_, i) => i);
    if (!forward) indices.reverse();
    for (const l of indices) {
      const layer = layers[l];
      const desired = layer.map(v => {
        const own = forward ? vertices[v].preds : vertices[v].succs;
        const other = forward ? vertices[v].succs : vertices[v].preds;
        return desiredOf(v, own.length > 0 ? own : other);
      });
      placeLayer(layer, desired, vertices, gap);
    }
  }
}

interface ComponentLayout {
  width: number;
  height: number;
  positions: {unit: number; x: number; y: number}[];
}

function layoutComponent(
  members: number[],
  componentLinks: Link[],
  units: Unit[],
  options: Required<LayoutOptions>
): ComponentLayout {
  if (members.length === 1) {
    const unit = units[members[0]];
    return {
      width: unit.width,
      height: unit.height,
      positions: [{unit: unit.index, x: 0, y: 0}],
    };
  }
  const links = acyclic(members, componentLinks);
  const layerOf = assignLayers(members, links);

  const vertices: Vertex[] = [];
  const vertexOf = new Map<number, number>();
  const layerCount = Math.max(...members.map(m => layerOf.get(m)!)) + 1;
  const layers: number[][] = Array.from({length: layerCount}, () => []);
  const addVertex = (unit: number | null, layer: number, height: number) => {
    const v = vertices.length;
    vertices.push({
      unit,
      layer,
      height,
      y: 0,
      order: layers[layer].length,
      preds: [],
      succs: [],
    });
    layers[layer].push(v);
    return v;
  };
  for (const m of members)
    vertexOf.set(m, addVertex(m, layerOf.get(m)!, units[m].height));
  for (const link of links) {
    let prev = vertexOf.get(link.from)!;
    const target = vertexOf.get(link.to)!;
    for (let l = vertices[prev].layer + 1; l < vertices[target].layer; l++) {
      const dummy = addVertex(null, l, DUMMY_HEIGHT);
      vertices[prev].succs.push({v: dummy, w: link.weight});
      vertices[dummy].preds.push({v: prev, w: link.weight});
      prev = dummy;
    }
    vertices[prev].succs.push({v: target, w: link.weight});
    vertices[target].preds.push({v: prev, w: link.weight});
  }

  orderLayers(layers, vertices);
  placeVertically(layers, vertices, options.nodeGap);

  const layerX: number[] = [];
  let x = 0;
  for (const layer of layers) {
    layerX.push(x);
    let width = 0;
    for (const v of layer) {
      const unit = vertices[v].unit;
      if (unit !== null) width = Math.max(width, units[unit].width);
    }
    x += width + options.layerGap;
  }

  let minY = Infinity;
  let maxY = -Infinity;
  let maxX = 0;
  const positions: ComponentLayout['positions'] = [];
  for (const v of vertices) {
    if (v.unit === null) continue;
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y + units[v.unit].height);
    maxX = Math.max(maxX, layerX[v.layer] + units[v.unit].width);
    positions.push({unit: v.unit, x: layerX[v.layer], y: v.y});
  }
  for (const p of positions) p.y -= minY;
  return {width: maxX, height: maxY - minY, positions};
}

/** 같은 입력에 같은 결과를 내는 동기 자동 정렬. */
export function layoutGraphSync(
  nodes: LayoutInputNode[],
  edges: LayoutInputEdge[],
  options: LayoutOptions = {}
): LaidOutPosition[] {
  if (nodes.length === 0) return [];
  const opts: Required<LayoutOptions> = {
    layerGap: options.layerGap ?? 80,
    nodeGap: options.nodeGap ?? 40,
    componentGap: options.componentGap ?? 120,
  };
  const {units, unitOf} = buildUnits(nodes);
  const links = buildLinks(edges, unitOf);
  const groups = components(units.length, links);
  const componentOf = new Map<number, number>();
  groups.forEach((members, i) => members.forEach(m => componentOf.set(m, i)));
  const linksByComponent: Link[][] = groups.map(() => []);
  for (const link of links) linksByComponent[componentOf.get(link.from)!].push(link);

  const laid = groups.map((members, i) => ({
    members,
    layout: layoutComponent(members, linksByComponent[i], units, opts),
  }));
  const connected = laid.filter(c => c.members.length > 1);
  const singles = laid.filter(c => c.members.length === 1);

  const unitPos = new Map<number, {x: number; y: number}>();
  let y = 0;
  let widest = 0;
  for (const {layout} of connected) {
    for (const p of layout.positions) unitPos.set(p.unit, {x: p.x, y: y + p.y});
    y += layout.height + opts.componentGap;
    widest = Math.max(widest, layout.width);
  }
  // 이어지지 않은 외톨이는 아래에 줄지어 놓는다.
  const shelf = Math.max(widest, SHELF_MIN_WIDTH);
  let x = 0;
  let rowHeight = 0;
  for (const {layout} of singles) {
    if (x > 0 && x + layout.width > shelf) {
      x = 0;
      y += rowHeight + opts.nodeGap;
      rowHeight = 0;
    }
    unitPos.set(layout.positions[0].unit, {x, y});
    x += layout.width + opts.layerGap;
    rowHeight = Math.max(rowHeight, layout.height);
  }

  const offsetOf = new Map<string, {dx: number; dy: number}>();
  for (const unit of units) for (const m of unit.members) offsetOf.set(m.id, m);
  const out: LaidOutPosition[] = [];
  for (const node of nodes) {
    const at = unitPos.get(unitOf.get(node.id)!)!;
    const member = offsetOf.get(node.id)!;
    out.push({
      id: node.id,
      position: {x: Math.round(at.x + member.dx), y: Math.round(at.y + member.dy)},
    });
  }
  return out;
}

/**
 * 자동 정렬. 위치는 노드의 왼쪽 위다. 묶음(`parentId`) 안의 노드는 머리와 함께 옮겨진다. 이전 판(elkjs 워커)과
 * 같은 서명을 지키려고 Promise 를 돌려준다.
 */
export async function layoutGraph(
  nodes: LayoutInputNode[],
  edges: LayoutInputEdge[],
  options: LayoutOptions = {}
): Promise<LaidOutPosition[]> {
  return layoutGraphSync(nodes, edges, options);
}
