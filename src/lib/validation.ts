import type {BlueprintEdge, BlueprintNode} from '@/types/graph';

import {findConversion} from '@/lib/nodes/cast';

import type {NodeDef, PortType} from '@/lib/schema';
import type {Connection} from '@xyflow/react';

const TYPE_COMPATIBILITY: Record<PortType, Set<PortType>> = {
  exec: new Set<PortType>(['exec']),
  boolean: new Set<PortType>(['boolean', 'any']),
  integer: new Set<PortType>(['integer', 'float', 'any']),
  float: new Set<PortType>(['float', 'any']),
  string: new Set<PortType>(['string', 'any']),
  array: new Set<PortType>(['array', 'any']),
  object: new Set<PortType>(['object', 'any']),
  any: new Set<PortType>([
    'boolean',
    'integer',
    'float',
    'string',
    'array',
    'object',
    'any',
  ]),
};

export function areTypesCompatible(source: PortType, target: PortType): boolean {
  return (
    TYPE_COMPATIBILITY[source]?.has(target) === true ||
    TYPE_COMPATIBILITY[target]?.has(source) === true
  );
}

export function hasPath(fromId: string, toId: string, edges: BlueprintEdge[]): boolean {
  if (fromId === toId) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.source) ?? [];
    list.push(edge.target);
    adjacency.set(edge.source, list);
  }
  const visited = new Set<string>();
  const stack = [fromId];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === toId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const neighbors = adjacency.get(current);
    if (neighbors) stack.push(...neighbors);
  }
  return false;
}

interface ValidationDeps {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  getNodeDef: (kind: string) => NodeDef | undefined;
}

export function isValidConnection(
  connection: Connection,
  {nodes, edges, getNodeDef}: ValidationDeps
): boolean {
  if (!connection.source || !connection.target) return false;
  if (connection.source === connection.target) return false;
  if (!connection.sourceHandle || !connection.targetHandle) return false;

  const sourceNode = nodes.find(n => n.id === connection.source);
  const targetNode = nodes.find(n => n.id === connection.target);
  if (!sourceNode || !targetNode) return false;

  const sourceDef = getNodeDef(sourceNode.data.kind);
  const targetDef = getNodeDef(targetNode.data.kind);
  if (!sourceDef || !targetDef) return false;

  const sourcePort = sourceDef.outputs.find(p => p.id === connection.sourceHandle);
  const targetPort = targetDef.inputs.find(p => p.id === connection.targetHandle);
  if (!sourcePort || !targetPort) return false;

  if (
    !areTypesCompatible(sourcePort.type, targetPort.type) &&
    !findConversion(sourcePort.type, targetPort.type)
  ) {
    return false;
  }

  if (sourcePort.type === 'exec') {
    const alreadyUsed = edges.some(
      e => e.source === connection.source && e.sourceHandle === connection.sourceHandle
    );
    if (alreadyUsed) return false;
  } else {
    const alreadyUsed = edges.some(
      e => e.target === connection.target && e.targetHandle === connection.targetHandle
    );
    if (alreadyUsed) return false;
  }

  if (hasPath(connection.target, connection.source, edges)) return false;

  return true;
}
