import type {PortType} from '@/lib/schema';
import type {GraphVariable, SerializedEdge, SerializedNode} from '@/types/document';

import type {Edge, Node} from '@xyflow/react';

/**
 * 편집기(xyflow)의 노드 · 연결선 타입. 저장 형식(`SerializedNode` · `SerializedEdge` · `GraphVariable`)은
 * `@/types/document` 에 있고 여기서 다시 내보낸다.
 */
export type {GraphVariable, SerializedEdge, SerializedNode};

export interface BlueprintNodeData extends Record<string, unknown> {
  kind: string;
  values: Record<string, unknown>;
  label?: string;
  collapsed?: boolean;
}

export interface BlueprintEdgeData extends Record<string, unknown> {
  portType: PortType;
}

export type BlueprintNode = Node<BlueprintNodeData>;
export type BlueprintEdge = Edge<BlueprintEdgeData>;

export interface ExecutionLogEntry {
  nodeId: string;
  message: string;
  level: 'info' | 'warn' | 'error';
  timestamp: number;
}
