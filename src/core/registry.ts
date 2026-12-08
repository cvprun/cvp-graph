import type {NodeDef} from '@/core/schema';

/**
 * 노드 정의의 모음. 값이라 편집기 · 실행 · 검증마다 다른 모음을 쓸 수 있다. 같은 kind 가 두 번 나오면 뒤의 것이
 * 이긴다(커스텀 노드가 기본 노드를 덮을 수 있다).
 */
export interface NodeRegistry {
  get(kind: string): NodeDef | undefined;
  has(kind: string): boolean;
  /** 넣은 순서대로. */
  all(): NodeDef[];
  /** 범주 → 노드(범주는 처음 나온 순서). */
  byCategory(): Record<string, NodeDef[]>;
}

export function createNodeRegistry(defs: readonly NodeDef[]): NodeRegistry {
  const map = new Map<string, NodeDef>();
  // 덮어써도 처음 자리를 지킨다.
  for (const def of defs) map.set(def.kind, def);
  return {
    get: kind => map.get(kind),
    has: kind => map.has(kind),
    all: () => [...map.values()],
    byCategory: () => {
      const out: Record<string, NodeDef[]> = {};
      for (const def of map.values()) (out[def.category] ??= []).push(def);
      return out;
    },
  };
}

/** 노드를 찾는 곳: 등록부 · 노드 배열 · `getDef` 함수(옛 API). */
export type NodeLookup =
  NodeRegistry | readonly NodeDef[] | ((kind: string) => NodeDef | undefined);

export function lookupOf(source: NodeLookup): (kind: string) => NodeDef | undefined {
  if (typeof source === 'function') return source;
  const registry = isRegistry(source) ? source : createNodeRegistry(source);
  return kind => registry.get(kind);
}

function isRegistry(source: NodeRegistry | readonly NodeDef[]): source is NodeRegistry {
  return !Array.isArray(source);
}
