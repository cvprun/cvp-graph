import {allNodeDefs} from '@/lib/nodes';

import type {NodeDef} from '@/lib/schema';

const registry = new Map<string, NodeDef>();
for (const def of allNodeDefs) {
  registry.set(def.kind, def);
}

export function getNodeDef(kind: string): NodeDef | undefined {
  return registry.get(kind);
}

export function getAllNodeDefs(): NodeDef[] {
  return Array.from(registry.values());
}

export function getNodeDefsByCategory(): Record<string, NodeDef[]> {
  const byCategory: Record<string, NodeDef[]> = {};
  for (const def of registry.values()) {
    (byCategory[def.category] ??= []).push(def);
  }
  return byCategory;
}

export function registerNodeDef(def: NodeDef): void {
  registry.set(def.kind, def);
}
