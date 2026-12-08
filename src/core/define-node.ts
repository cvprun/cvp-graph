import type {NodeRuntime, ResolvedHost} from '@/core/host';
import {
  CATEGORY_COLORS,
  type ExecutionContext,
  type HostCapability,
  type LogLevel,
  type NodeDef,
  type NodeEmit,
  type NodeOptionDef,
  type NodeShape,
  type PortDef,
  type PortType,
} from '@/core/schema';

/**
 * 노드 정의(docs/guides/custom-nodes.md). 기본 노드와 커스텀 노드를 같은 방법으로 만든다.
 *
 * ```ts
 * const double = defineNode({
 *   kind: 'acme/double',
 *   label: 'Double',
 *   category: 'Math',
 *   inputs: {value: t.float()},
 *   outputs: {result: t.float()},
 *   run: ({inputs}) => ({result: inputs.value * 2}),
 * });
 * ```
 */

export interface PortOptions<V = unknown> {
  /** 화면에 보일 이름. 비우면 키에서 만든다(`exec` 는 빈 이름). */
  label?: string;
  /** 이어지지 않았을 때의 값. */
  default?: V;
}

export interface PortSpec<T extends PortType = PortType> extends PortOptions {
  type: T;
}

function port<T extends PortType>(type: T) {
  return (options: PortOptions = {}): PortSpec<T> => ({type, ...options});
}

/** 핀 도우미. 타입마다 하나씩 있다. */
export const t = {
  exec: port('exec'),
  boolean: port('boolean'),
  integer: port('integer'),
  float: port('float'),
  string: port('string'),
  array: port('array'),
  object: port('object'),
  any: port('any'),
};

/** 핀 타입 → `run` 이 받는 값의 타입. */
interface PortValueTypes {
  exec: never;
  boolean: boolean;
  integer: number;
  float: number;
  string: string;
  array: unknown[];
  object: Record<string, unknown>;
  any: unknown;
}

type PortSpecs = Record<string, PortSpec>;

type DataKeys<P extends PortSpecs> = {
  [K in keyof P]: P[K]['type'] extends 'exec' ? never : K;
}[keyof P];

export type InputValues<P extends PortSpecs> = {
  [K in DataKeys<P>]: PortValueTypes[P[K]['type']];
};

/** 출력 핀의 값. 핀이 아닌 키(구조 노드가 엔진에 넘기는 값)도 둘 수 있다. */
export type OutputValues<P extends PortSpecs> = {
  [K in keyof P]?: P[K]['type'] extends 'exec' ? boolean : unknown;
} & Record<string, unknown>;

export interface NodeRunArgs<I extends PortSpecs> {
  /** 입력 핀의 값. 타입에 맞게 바꿔 준다(숫자 · 참거짓 · 문자열 · 배열 · 객체). */
  inputs: InputValues<I>;
  /** 노드에 붙은 고정 값(선택지 · 변수 id 등)과 바꾸기 전의 입력. */
  values: Record<string, unknown>;
  host: ResolvedHost;
  signal?: AbortSignal;
  /** 실행 기록에 이 노드의 이름으로 한 줄을 남긴다. */
  log: (message: string, level?: LogLevel) => void;
  /** 그래프 변수(id → 값). */
  variables: Map<string, unknown>;
  nodeId: string;
  /** 엔진의 실행 문맥 그대로. */
  context: ExecutionContext;
}

export interface NodeSpec<I extends PortSpecs, O extends PortSpecs> {
  /** 겹치지 않는 이름. 커스텀 노드는 `회사/이름` 처럼 앞에 이름공간을 붙인다. */
  kind: string;
  label: string;
  /** 팔레트의 범주. */
  category: string;
  /** 머리 색. 비우면 범주 색이다. */
  color?: string;
  description?: string;
  inputs?: I;
  outputs?: O;
  /** 돌 수 있는 곳. 기본 `any`. */
  runtime?: NodeRuntime;
  /** 실행 핀이 없는 값 노드인가. 비우면 실행 핀이 없을 때 참이다. */
  pure?: boolean;
  /** 이벤트(실행이 시작되는 노드)인가. */
  event?: boolean;
  shape?: NodeShape;
  options?: NodeOptionDef[];
  /** 한 번 실행할 때 `host.meter` 에 넘기는 계량 단위. 기본 1. */
  cost?: number;
  /** 쓰는 호스트 기능(`fetch` 등). 호스트에 없으면 실행 전에 문제로 알린다. */
  requires?: readonly HostCapability[];
  /**
   * 노드가 하는 일. 출력 핀의 값을 돌려준다. 실행 출력은 참인 것을 따라가고, 하나도 돌려주지 않으면 첫 실행 출력을
   * 따라간다. Promise 를 돌려주면 비동기 노드다.
   */
  run: (args: NodeRunArgs<I>) => OutputValues<O> | Promise<OutputValues<O>>;
  emit?: NodeEmit;
}

const DEFAULT_COLOR = '#6B7280';

/** 키 → 화면 이름(`exec` 는 빈 이름, `exec-true` → `True`, `max-items` → `Max Items`). */
function labelFromKey(key: string): string {
  if (key === 'exec') return '';
  const words = key
    .replace(/^exec-/, '')
    .split(/[-_\s]+/)
    .filter(Boolean);
  return words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function toPorts(specs: PortSpecs | undefined): PortDef[] {
  return Object.entries(specs ?? {}).map(([id, spec]) => {
    const out: PortDef = {id, label: spec.label ?? labelFromKey(id), type: spec.type};
    if (spec.default !== undefined) out.default = spec.default;
    return out;
  });
}

function stringOf(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** 입력 값을 핀 타입에 맞춘다. `any` 는 그대로 둔다. */
export function coerceInput(type: PortType, value: unknown): unknown {
  switch (type) {
    case 'boolean':
      return Boolean(value);
    case 'integer':
      return Math.trunc(Number(value ?? 0));
    case 'float':
      return Number(value ?? 0);
    case 'string':
      return stringOf(value);
    case 'array':
      return Array.isArray(value) ? value : [];
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value
        : {};
    default:
      return value;
  }
}

function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof (value as {then?: unknown} | null)?.then === 'function';
}

export function defineNode<
  I extends PortSpecs = Record<never, PortSpec>,
  O extends PortSpecs = Record<never, PortSpec>,
>(spec: NodeSpec<I, O>): NodeDef {
  const inputs = toPorts(spec.inputs);
  const outputs = toPorts(spec.outputs);
  const hasExec = [...inputs, ...outputs].some(p => p.type === 'exec');
  const execOutputs = outputs.filter(p => p.type === 'exec').map(p => p.id);
  const dataInputs = inputs.filter(p => p.type !== 'exec');
  const event = spec.event ?? false;
  const finish = (
    result: Record<string, unknown> | undefined
  ): Record<string, unknown> => {
    const out: Record<string, unknown> = {...(result ?? {})};
    if (execOutputs.length > 0 && execOutputs.every(id => out[id] === undefined)) {
      out[execOutputs[0]] = true;
    }
    return out;
  };

  const def: NodeDef = {
    kind: spec.kind,
    label: spec.label,
    category: spec.category,
    color: spec.color ?? CATEGORY_COLORS[spec.category] ?? DEFAULT_COLOR,
    description: spec.description ?? '',
    inputs,
    outputs,
    isPure: spec.pure ?? (!hasExec && !event),
    isEvent: event,
    // `run` 이 값을 바로 돌려주면 compute 도 바로 돌려준다(값 노드를 많이 계산할 때 Promise 를 만들지 않는다).
    compute: (raw, context) => {
      const typed: Record<string, unknown> = {};
      for (const p of dataInputs) {
        typed[p.id] = coerceInput(
          p.type,
          raw[p.id] === undefined ? p.default : raw[p.id]
        );
      }
      const nodeId = context.nodeId ?? '';
      const result = spec.run({
        inputs: typed as InputValues<I>,
        values: raw,
        host: context.host,
        signal: context.signal,
        log: (message, level) => context.log(nodeId, message, level),
        variables: context.variables,
        nodeId,
        context,
      });
      return isPromise(result) ? result.then(finish) : finish(result);
    },
  };
  if (spec.shape) def.shape = spec.shape;
  if (spec.options) def.options = spec.options;
  if (spec.runtime && spec.runtime !== 'any') def.runtime = spec.runtime;
  if (spec.cost !== undefined) def.cost = spec.cost;
  if (spec.emit) def.emit = spec.emit;
  if (spec.requires && spec.requires.length > 0) def.requires = spec.requires;
  return def;
}
