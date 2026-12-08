import {describe, expect, it} from 'vitest';

import {
  layoutGraphSync,
  type LaidOutPosition,
  type LayoutInputEdge,
  type LayoutInputNode,
} from '@/editor/layout';

const W = 180;
const H = 100;

function rects(nodes: LayoutInputNode[], positions: LaidOutPosition[]) {
  const byId = new Map(positions.map(p => [p.id, p.position]));
  return nodes.map(n => {
    const p = byId.get(n.id)!;
    return {id: n.id, x: p.x, y: p.y, w: n.width ?? W, h: n.height ?? H};
  });
}

function overlaps(list: ReturnType<typeof rects>): string[] {
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) {
        out.push(`${a.id}/${b.id}`);
      }
    }
  }
  return out;
}

/** 같은 씨앗에 같은 수를 내는 작은 난수(시험 자료용). */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomGraph(nodeCount: number, edgeCount: number, seed: number) {
  const rand = mulberry32(seed);
  const nodes: LayoutInputNode[] = Array.from({length: nodeCount}, (_, i) => ({
    id: `n${i}`,
    width: 120 + Math.floor(rand() * 120),
    height: 60 + Math.floor(rand() * 80),
  }));
  const edges: LayoutInputEdge[] = [];
  for (let i = 0; i < edgeCount; i++) {
    const a = Math.floor(rand() * nodeCount);
    const span = 1 + Math.floor(rand() * 6);
    const b = Math.min(nodeCount - 1, a + span);
    if (a !== b)
      edges.push({id: `e${i}`, source: `n${a}`, target: `n${b}`, exec: rand() < 0.4});
  }
  return {nodes, edges};
}

describe('layoutGraphSync', () => {
  it('returns nothing for an empty graph', () => {
    expect(layoutGraphSync([], [])).toEqual([]);
  });

  it('lays a chain out from left to right on one row', () => {
    const nodes = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
    const edges = [
      {id: 'ab', source: 'a', target: 'b', exec: true},
      {id: 'bc', source: 'b', target: 'c', exec: true},
    ];
    const [a, b, c] = rects(nodes, layoutGraphSync(nodes, edges));
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    expect(new Set([a.y, b.y, c.y]).size).toBe(1);
  });

  it('keeps every exec wire pointing right and no node overlapping', () => {
    const {nodes, edges} = randomGraph(120, 160, 7);
    const positions = layoutGraphSync(nodes, edges);
    const list = rects(nodes, positions);
    expect(overlaps(list)).toEqual([]);
    const byId = new Map(list.map(r => [r.id, r]));
    // 순환이 없는 입력(앞 번호 → 뒤 번호)이므로 모든 선이 오른쪽으로 간다.
    for (const e of edges) {
      expect(byId.get(e.source)!.x).toBeLessThan(byId.get(e.target)!.x);
    }
  });

  it('breaks cycles and still places every node', () => {
    const nodes = [{id: 'a'}, {id: 'b'}, {id: 'c'}];
    const edges = [
      {id: 'ab', source: 'a', target: 'b'},
      {id: 'bc', source: 'b', target: 'c'},
      {id: 'ca', source: 'c', target: 'a'},
    ];
    const list = rects(nodes, layoutGraphSync(nodes, edges));
    expect(list).toHaveLength(3);
    expect(overlaps(list)).toEqual([]);
  });

  it('puts a value producer right before the node that reads it', () => {
    const nodes = [{id: 'start'}, {id: 'a'}, {id: 'b'}, {id: 'print'}, {id: 'value'}];
    const edges = [
      {id: '1', source: 'start', target: 'a', exec: true},
      {id: '2', source: 'a', target: 'b', exec: true},
      {id: '3', source: 'b', target: 'print', exec: true},
      {id: '4', source: 'value', target: 'print'},
    ];
    const byId = new Map(
      rects(nodes, layoutGraphSync(nodes, edges)).map(r => [r.id, r])
    );
    expect(byId.get('value')!.x).toBe(byId.get('b')!.x);
  });

  it('moves a frame together with the nodes inside it', () => {
    const nodes: LayoutInputNode[] = [
      {id: 'frame', width: 400, height: 300, position: {x: 1000, y: 1000}},
      {id: 'inner', parentId: 'frame', position: {x: 1040, y: 1060}},
      {id: 'outside', position: {x: 0, y: 0}},
    ];
    const edges = [{id: 'e', source: 'outside', target: 'inner', exec: true}];
    const byId = new Map(layoutGraphSync(nodes, edges).map(p => [p.id, p.position]));
    const frame = byId.get('frame')!;
    const inner = byId.get('inner')!;
    expect(inner.x - frame.x).toBe(40);
    expect(inner.y - frame.y).toBe(60);
    expect(byId.get('outside')!.x).toBeLessThan(frame.x);
  });

  it('stacks unconnected parts below the connected ones', () => {
    const nodes = [{id: 'a'}, {id: 'b'}, {id: 'lonely'}];
    const edges = [{id: 'ab', source: 'a', target: 'b'}];
    const byId = new Map(
      rects(nodes, layoutGraphSync(nodes, edges)).map(r => [r.id, r])
    );
    expect(byId.get('lonely')!.y).toBeGreaterThanOrEqual(byId.get('a')!.y + H);
  });

  it('gives the same result for the same input', () => {
    const {nodes, edges} = randomGraph(300, 400, 42);
    expect(layoutGraphSync(nodes, edges)).toEqual(layoutGraphSync(nodes, edges));
  });

  it('lays out 5,000 nodes and 6,000 wires without overlaps', () => {
    const {nodes, edges} = randomGraph(5000, 6000, 20261208);
    const started = performance.now();
    const positions = layoutGraphSync(nodes, edges);
    const elapsed = performance.now() - started;
    expect(positions).toHaveLength(5000);
    // 겹침 검사는 무거우므로 층(같은 x)마다 이웃끼리만 본다.
    const columns = new Map<number, ReturnType<typeof rects>>();
    for (const r of rects(nodes, positions)) {
      const list = columns.get(r.x) ?? [];
      list.push(r);
      columns.set(r.x, list);
    }
    for (const list of columns.values()) {
      list.sort((a, b) => a.y - b.y);
      for (let i = 1; i < list.length; i++) {
        expect(list[i].y).toBeGreaterThanOrEqual(list[i - 1].y + list[i - 1].h);
      }
    }
    // 느린 기계에서도 넘지 않을 넉넉한 상한. 잰 값은 docs/plans/blueprint-editor.md 의 phase 2 에 있다.
    expect(elapsed).toBeLessThan(20_000);
  });
});
