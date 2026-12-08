import {createNodeRegistry, type NodeRegistry} from '@/core/registry';
import {baseNodes} from '@/nodes';

import type {NodeDef} from '@/core/schema';

/**
 * 지금의 편집기(React Flow)가 쓰는 모듈 수준의 등록부. `GraphEditor` 의 `nodes` prop 이 `setActiveNodeDefs` 로
 * 바꾼다(편집기는 한 페이지에 하나다). 새 편집기로 바꾸는 phase 22 에서 값으로 넘기는 등록부로 바뀐다.
 */
let active: NodeRegistry = createNodeRegistry(baseNodes);

export function getActiveRegistry(): NodeRegistry {
  return active;
}

/** 편집기가 쓸 노드를 바꾼다. 같은 배열이면 아무것도 하지 않는다. */
let activeDefs: readonly NodeDef[] = baseNodes;
export function setActiveNodeDefs(defs: readonly NodeDef[]): void {
  if (defs === activeDefs) return;
  activeDefs = defs;
  active = createNodeRegistry(defs);
}

export function getNodeDef(kind: string): NodeDef | undefined {
  return active.get(kind);
}

export function getAllNodeDefs(): NodeDef[] {
  return active.all();
}

export function getNodeDefsByCategory(): Record<string, NodeDef[]> {
  return active.byCategory();
}

/** 지금 등록부에 노드 하나를 더한다(옛 API). */
export function registerNodeDef(def: NodeDef): void {
  setActiveNodeDefs([...activeDefs, def]);
}
