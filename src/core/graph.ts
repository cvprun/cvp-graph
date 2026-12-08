import type {PortType} from '@/core/schema';

/**
 * 엔진 · 검증 · 직렬화가 다루는 그래프 모델. 편집기 화면의 노드 · 연결선 타입(`@/types/graph`)은 이것을 넓힌
 * 것이라 그대로 넘길 수 있다. React · 화면 라이브러리에 기대지 않는다.
 */

/** 노드가 문서에 싣는 값. */
export interface GraphNodeData extends Record<string, unknown> {
  kind: string;
  values: Record<string, unknown>;
  label?: string;
  collapsed?: boolean;
  /** 건너뜀(phase 6). */
  skipped?: boolean;
}

export interface GraphEdgeData extends Record<string, unknown> {
  portType: PortType;
}

export interface GraphNode<D extends GraphNodeData = GraphNodeData> {
  id: string;
  /** 화면이 고르는 그리기 종류(`blueprint` · `pure` 등). 엔진은 보지 않는다. */
  type?: string;
  position: {x: number; y: number};
  data: D;
  parentId?: string;
  width?: number;
  height?: number;
  style?: {width?: number | string; height?: number | string};
}

export interface GraphEdge<D extends GraphEdgeData = GraphEdgeData> {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  /** 화면이 고르는 그리기 종류(`exec` · `data`). 엔진은 보지 않는다. */
  type?: string;
  data?: D;
}

/** 두 핀을 잇는 요청. */
export interface GraphConnection {
  source: string | null;
  target: string | null;
  sourceHandle: string | null;
  targetHandle: string | null;
}

export interface ExecutionLogEntry {
  nodeId: string;
  message: string;
  level: 'info' | 'warn' | 'error';
  timestamp: number;
  /** 노드가 있는 그래프(이벤트 그래프는 `main`, 함수는 그 본문). */
  graphId?: string;
}
