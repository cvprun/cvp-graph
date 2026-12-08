import {
  containsPoint,
  intersects,
  type Point,
  type Rect,
} from '@/editor/canvas/geometry';

/**
 * 균일 격자 공간 색인. 항목(노드 · 연결선)의 경계 상자를 칸마다 담아 범위 · 점 질의를 화면 안의 칸만 보고 끝낸다.
 * 칸 크기는 흔한 노드보다 조금 크게 잡는다(기본 256 세계 단위).
 */
export class SpatialIndex {
  readonly cellSize: number;
  private readonly cells = new Map<string, Set<string>>();
  private readonly rects = new Map<string, Rect>();

  constructor(cellSize = 256) {
    this.cellSize = cellSize;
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
    return [...out];
  }

  /** 점을 품은 항목. */
  queryPoint(p: Point): string[] {
    const cell = this.cells.get(
      `${Math.floor(p.x / this.cellSize)},${Math.floor(p.y / this.cellSize)}`
    );
    if (!cell) return [];
    const out: string[] = [];
    for (const id of cell) {
      const r = this.rects.get(id);
      if (r && containsPoint(r, p)) out.push(id);
    }
    return out;
  }
}
