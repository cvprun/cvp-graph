import {createNodeRegistry} from '@/core/registry';
import {baseNodes} from '@/nodes';

import type {NodeDef} from '@/core/schema';

/**
 * 기본 노드(`baseNodes`)의 등록부. 커스텀 노드는 여기에 더하지 않고 `createNodeRegistry([...baseNodes, myNode])` ·
 * 편집기의 `nodes` prop · `createRuntime({nodes})` 로 값으로 넘긴다.
 */
const base = createNodeRegistry(baseNodes);

export function getNodeDef(kind: string): NodeDef | undefined {
  return base.get(kind);
}

export function getAllNodeDefs(): NodeDef[] {
  return base.all();
}

export function getNodeDefsByCategory(): Record<string, NodeDef[]> {
  return base.byCategory();
}
