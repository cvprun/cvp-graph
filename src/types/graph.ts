import type {GraphVariable, SerializedEdge, SerializedNode} from '@/core/document';
import type {ExecutionLogEntry, GraphEdgeData, GraphNodeData} from '@/core/graph';

import type {Edge, Node} from '@xyflow/react';

/**
 * 편집기(xyflow)의 노드 · 연결선 타입. 엔진이 다루는 모델(`@/core/graph`)을 xyflow 의 타입으로 넓힌 것이다.
 * 저장 형식(`SerializedNode` · `SerializedEdge` · `GraphVariable`)은 `@/core/document` 에 있고 여기서 다시
 * 내보낸다.
 */
export type {ExecutionLogEntry, GraphVariable, SerializedEdge, SerializedNode};

export type BlueprintNodeData = GraphNodeData;
export type BlueprintEdgeData = GraphEdgeData;

export type BlueprintNode = Node<BlueprintNodeData>;
export type BlueprintEdge = Edge<BlueprintEdgeData>;
