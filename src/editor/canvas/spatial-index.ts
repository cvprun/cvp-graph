import {
  containsPoint,
  intersects,
  type Point,
  type Rect,
} from '@/editor/canvas/geometry';

/** 한 항목이 칸에 들어가는 상한. 넘으면 칸 대신 큰 항목 목록에 둔다. */
const MAX_CELLS_PER_ITEM = 64;

/**
 * 균일 격자 공간 색인. 항목(노드 · 연결선)의 경계 상자를 칸마다 담아 범위 · 점 질의를 화면 안의 칸만 보고 끝낸다.
 * 칸 크기는 흔한 노드보다 조금 크게 잡는다(기본 256 세계 단위). 칸을 많이 덮는 큰 항목(멀리 가는 연결선 등)은
 * 칸에 넣지 않고 따로 두어 질의마다 훑는다. 칸에 넣으면 넣고 빼는 데 칸 수만큼 걸린다(phase 23).
 */
export class SpatialIndex {
  readonly cellSize: number;
  private readonly cells = new Map<string, Set<string>>();
  private readonly rects = new Map<string, Rect>();
  private readonly large = new Set<string>();

  constructor(cellSize = 256) {
    this.cellSize = cellSize;
  }

  /** 항목이 든 칸 수(큰 항목은 세지 않는다). 시험이 본다. */
  get cellCount(): number {
    return this.cells.size;
  }

  private isLarge(r: Rect): boolean {
    const {x0, y0, x1, y1} = this.range(r);
    return (x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS_PER_ITEM;
  }

  get size(): number {
    return this.rects.size;
  }

  has(id: string): boolean {
    return this.rects.has(id);
  }

  rect(id: string): Rect | undefined {
    return this.rects.get(id);
  }

  private range(r: Rect) {
    const s = this.cellSize;
    return {
      x0: Math.floor(r.x / s),
      y0: Math.floor(r.y / s),
      x1: Math.floor((r.x + r.width) / s),
      y1: Math.floor((r.y + r.height) / s),
    };
  }

  private *keys(r: Rect): Generator<string> {
    const {x0, y0, x1, y1} = this.range(r);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) yield `${cx},${cy}`;
  }

  insert(id: string, rect: Rect): void {
    if (this.rects.has(id)) this.remove(id);
    this.rects.set(id, rect);
    if (this.isLarge(rect)) {
      this.large.add(id);
      return;
    }
    for (const k of this.keys(rect)) {
      let cell = this.cells.get(k);
      if (!cell) {
        cell = new Set();
        this.cells.set(k, cell);
      }
      cell.add(id);
    }
  }

  remove(id: string): void {
    const rect = this.rects.get(id);
    if (!rect) return;
    this.rects.delete(id);
    if (this.large.delete(id)) return;
    for (const k of this.keys(rect)) {
      const cell = this.cells.get(k);
      if (!cell) continue;
      cell.delete(id);
      if (cell.size === 0) this.cells.delete(k);
    }
  }

  clear(): void {
    this.cells.clear();
    this.rects.clear();
    this.large.clear();
  }

  /** `area` 와 겹치는 항목. 순서는 정해지지 않는다. */
  query(area: Rect): string[] {
    const out = new Set<string>();
    const {x0, y0, x1, y1} = this.range(area);
    // 넓은 범위는 칸 대신 항목을 훑는다(칸 수가 항목 수보다 많을 때).
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > this.rects.size) {
      for (const [id, r] of this.rects) if (intersects(r, area)) out.add(id);
      return [...out];
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const cell = this.cells.get(`${cx},${cy}`);
        if (!cell) continue;
        for (const id of cell) {
          if (out.has(id)) continue;
          const r = this.rects.get(id);
          if (r && intersects(r, area)) out.add(id);
        }
      }
    }
    for (const id of this.large) {
      const r = this.rects.get(id);
      if (r && intersects(r, area)) out.add(id);
    }
    return [...out];
  }

  /** 점을 품은 항목. */
  queryPoint(p: Point): string[] {
    const cell = this.cells.get(
      `${Math.floor(p.x / this.cellSize)},${Math.floor(p.y / this.cellSize)}`
    );
    const out: string[] = [];
    for (const id of [...(cell ?? []), ...this.large]) {
      const r = this.rects.get(id);
      if (r && containsPoint(r, p)) out.push(id);
    }
    return out;
  }
}
