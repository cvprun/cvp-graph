import type {GraphPortType} from '@/core/document';
import type {NodeRuntime, ResolvedHost} from '@/core/host';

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

export type NodeShape = 'default' | 'event' | 'pure' | 'comment' | 'memo' | 'reroute';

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

export type LogLevel = 'info' | 'warn' | 'error';

/** 노드가 쓸 수 있는 호스트 기능. */
export type HostCapability = 'fetch' | 'spawnWorker' | 'callBackend';

/**
 * 노드 compute 가 받는 실행 문맥. 바깥 세상(시각 · 난수 · 기다림 · 요청 · 서버)은 `host` 로만 만진다.
 */
export interface ExecutionContext {
  variables: Map<string, unknown>;
  /** 실행 기록에 한 줄을 남긴다. `nodeId` 를 비우면 지금 도는 노드다. */
  log: (nodeId: string, message: string, level?: LogLevel) => void;
  setExecutingNode: (nodeId: string | null) => void;
  signal?: AbortSignal;
  /** 기본값을 채운 호스트. */
  host: ResolvedHost;
  /** 지금 도는 노드. 엔진 밖에서 compute 를 부르면 빈 문자열이다. */
  nodeId?: string;
}

/**
 * 코드 내보내기에서 노드 하나를 코드로 쓰는 함수. `inputs` 는 입력 핀마다 이미 만든 식이다. 돌려준 글자는 값 노드면
 * 식, 실행 노드면 문장이다(docs/guides/codegen.md).
 */
export type NodeEmitFn = (
  inputs: Record<string, string>,
  context: NodeEmitContext
) => string;

export interface NodeEmitContext {
  /** 노드에 붙은 고정 값(선택지 · 변수 id 등). */
  values: Record<string, unknown>;
  /** 출력 핀마다 값을 담을 변수 이름. 실행 노드가 값을 내면 여기에 넣는다. */
  outputs: Record<string, string>;
  /** 이름으로 도우미를 파일에 넣고 그 이름을 돌려준다. */
  helper: (name: string) => string;
  /** 값을 그 언어의 글자로 쓴다. */
  literal: (value: unknown) => string;
  /** 핀 타입에 맞추기 전의 입력 식(형 변환 노드처럼 받은 값 그대로 쓰는 노드). */
  raw: Record<string, string>;
  /** 이 자리에서 쓸 새 이름. */
  temp: (label: string) => string;
  nodeId: string;
}

export interface NodeEmit {
  /** 없거나 null 이면 그 언어로 내보낼 수 없다. */
  js?: NodeEmitFn | null;
  python?: NodeEmitFn | null;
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
  /** 돌 수 있는 곳. 기본 `any`. */
  runtime?: NodeRuntime;
  /** 한 번 실행할 때 `host.meter` 에 넘기는 계량 단위. 기본 1. */
  cost?: number;
  /** 코드 내보내기. 없으면 그 노드는 내보낼 수 없다. */
  emit?: NodeEmit;
  /** 노드가 쓰는 호스트 기능. 호스트에 없으면 검증이 `host-missing` 으로 알린다. */
  requires?: readonly HostCapability[];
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
    case 'memo':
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
  Functions: '#0EA5E9',
  Math: '#3B7A3B',
  Comparison: '#3B7A3B',
  Logic: '#3B7A3B',
  String: '#3B7A3B',
  Array: '#3B7A3B',
  Object: '#0E7490',
  Debug: '#2563EB',
  Network: '#0F766E',
  Parallel: '#7C3AED',
  Utility: '#6B7280',
};
