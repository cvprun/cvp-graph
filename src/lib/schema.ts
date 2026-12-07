import type {GraphPortType} from '@/types/document';

/**
 * 포트 · 변수의 값 타입. 목록은 `src/shared/types/graphs.ts` 의 `GRAPH_PORT_TYPES` 다(app.cvp.run 에서 CVP 노드만
 * 쓰던 `image` · `annotation` · `model` 을 뺐다).
 */
export type PortType = GraphPortType;

export interface PortDef {
  id: string;
  label: string;
  type: PortType;
  default?: unknown;
  variadic?: boolean;
}

export type NodeShape = 'default' | 'event' | 'pure' | 'comment' | 'reroute';

/**
 * 포트가 아니라 노드에 붙는 고정 선택지 (예: filter 의 비교 연산).
 * 값은 `data.values[id]` 에 저장되고 엔진이 compute 입력으로 그대로 넘긴다.
 */
export interface NodeOptionDef {
  id: string;
  label: string;
  choices: {value: string; label: string}[];
  default: string;
}

/**
 * 노드 compute 가 받는 실행 문맥. 그래프는 브라우저에서만 실행되고 플랫폼에 접근하는 노드가 없으므로
 * app.cvp.run 의 런타임 통로(`runtime` · 접근 토큰)와 로그 미리보기를 뺐다.
 */
export interface ExecutionContext {
  variables: Map<string, unknown>;
  log: (nodeId: string, message: string) => void;
  setExecutingNode: (nodeId: string | null) => void;
  signal?: AbortSignal;
}

export interface NodeDef {
  kind: string;
  label: string;
  category: string;
  color: string;
  description: string;
  inputs: PortDef[];
  outputs: PortDef[];
  isPure: boolean;
  isEvent: boolean;
  shape?: NodeShape;
  options?: NodeOptionDef[];
  compute: (
    inputs: Record<string, unknown>,
    context: ExecutionContext
  ) => Record<string, unknown> | Promise<Record<string, unknown>>;
}

/** 커스텀 이벤트 호출이 payload 를 실어 보내는 런타임 변수 키. */
export const EVENT_PAYLOAD_VARIABLE = '__eventPayload';

export const PORT_COLORS: Record<PortType, string> = {
  exec: '#FFFFFF',
  boolean: '#CC3333',
  integer: '#68A3E0',
  float: '#A3D977',
  string: '#F0B53D',
  array: '#8B5CF6',
  object: '#06B6D4',
  any: '#888888',
};

export function shapeToNodeType(shape: NodeShape | undefined): string {
  switch (shape) {
    case 'event':
      return 'event';
    case 'pure':
      return 'pure';
    case 'comment':
      return 'comment';
    case 'reroute':
      return 'reroute';
    default:
      return 'blueprint';
  }
}

export function portTypeToEdgeType(portType: PortType): 'exec' | 'data' {
  return portType === 'exec' ? 'exec' : 'data';
}

export const CATEGORY_COLORS: Record<string, string> = {
  Events: '#B33030',
  'Flow Control': '#6B7280',
  Variables: '#7C3AED',
  Math: '#3B7A3B',
  Comparison: '#3B7A3B',
  Logic: '#3B7A3B',
  String: '#3B7A3B',
  Array: '#3B7A3B',
  Debug: '#2563EB',
  Utility: '#6B7280',
};
