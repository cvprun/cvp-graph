import type {NodeDef, PortType} from '@/core/schema';

/**
 * 제어 흐름 노드의 목록과 뜻(docs/guides/document-format.md 의 "제어 흐름"). 인터프리터(`src/runtime/`)와 코드 생성
 * (`src/codegen/`)이 이 표 하나를 본다. `structural` 인 노드는 실행을 엔진이 맡는다 — 노드의 `run` 은 부르지 않는다.
 * 나머지는 보통 노드처럼 `run` 이 실행 출력 하나를 고른다.
 */
export type ControlRole =
  /** 실행 출력 하나를 고른다(분기 · If-Else 체인 · 스위치). */
  | 'branch'
  /** 본문을 되풀이한다. 중단 · 계속을 받는다. */
  | 'loop'
  /** 실행 출력을 차례로 모두 돈다. */
  | 'sequence'
  /** 루프를 빠져나가거나 다음 차례로 간다. */
  | 'jump'
  /** 본문의 오류를 잡는다. */
  | 'try'
  /** 실행 사이에 상태를 가진다(한 번만 · 게이트 · 플립플롭). */
  | 'latch'
  /** 같은 그래프의 커스텀 이벤트를 부른다. */
  | 'call'
  /** 간격을 두고 되풀이하는 이벤트. */
  | 'timer'
  /** 함수 호출 · 함수 입력 · 반환. */
  | 'function'
  /** 본문이 걸린 시간을 잰다. */
  | 'measure'
  /** 가지 · 요소를 함께 돌린다. */
  | 'parallel';

export interface ControlSpec {
  kind: string;
  role: ControlRole;
  /** 엔진이 실행을 맡는다. */
  structural: boolean;
  /** 되풀이하거나 감싸는 본문 실행 출력. */
  body?: string;
  /** 본문이 끝난 뒤 따라가는 실행 출력. */
  completed?: string;
  /** 건너뛸 때 따라가는 실행 출력. 비우면 첫 실행 출력이다. */
  skipTo?: string;
}

export const CONTROL_FLOW: readonly ControlSpec[] = [
  {kind: 'flow/branch', role: 'branch', structural: false},
  {kind: 'flow/if-else', role: 'branch', structural: false, skipTo: 'exec-else'},
  {kind: 'flow/switch', role: 'branch', structural: false, skipTo: 'exec-default'},
  {
    kind: 'flow/for-loop',
    role: 'loop',
    structural: true,
    body: 'exec-body',
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {
    kind: 'flow/for-each',
    role: 'loop',
    structural: true,
    body: 'exec-body',
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {
    kind: 'flow/while',
    role: 'loop',
    structural: true,
    body: 'exec-body',
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {
    kind: 'flow/do-while',
    role: 'loop',
    structural: true,
    body: 'exec-body',
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {kind: 'flow/sequence', role: 'sequence', structural: true},
  {kind: 'flow/break', role: 'jump', structural: true},
  {kind: 'flow/continue', role: 'jump', structural: true},
  {
    kind: 'flow/try-catch',
    role: 'try',
    structural: true,
    body: 'exec-try',
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {kind: 'flow/do-once', role: 'latch', structural: true},
  {kind: 'flow/gate', role: 'latch', structural: true},
  {kind: 'flow/flip-flop', role: 'latch', structural: true},
  {kind: 'event/call', role: 'call', structural: true},
  {kind: 'event/tick', role: 'timer', structural: true, body: 'exec'},
  {
    kind: 'debug/timer',
    role: 'measure',
    structural: true,
    body: 'exec-body',
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {
    kind: 'parallel/branches',
    role: 'parallel',
    structural: true,
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {
    kind: 'parallel/race',
    role: 'parallel',
    structural: true,
    completed: 'exec-completed',
    skipTo: 'exec-completed',
  },
  {kind: 'parallel/map', role: 'parallel', structural: true, skipTo: 'exec'},
  {kind: 'fn/call', role: 'function', structural: true},
  {kind: 'fn/entry', role: 'function', structural: true},
  {kind: 'fn/return', role: 'function', structural: true},
];

export const CONTROL_FLOW_BY_KIND: ReadonlyMap<string, ControlSpec> = new Map(
  CONTROL_FLOW.map(spec => [spec.kind, spec])
);

/** 엔진이 실행을 맡는 노드의 kind. */
export const STRUCTURAL_KINDS: readonly string[] = CONTROL_FLOW.filter(
  s => s.structural
).map(s => s.kind);

/** 틱 이벤트가 한 번 실행에 되풀이하는 횟수의 상한. */
export const TICK_MAX_COUNT = 10000;

/** 타입의 빈 값. 건너뛴 노드가 넘길 입력이 없을 때 쓴다. */
export function emptyValue(type: PortType): unknown {
  switch (type) {
    case 'boolean':
      return false;
    case 'integer':
    case 'float':
      return 0;
    case 'string':
      return '';
    case 'array':
      return [];
    case 'object':
      return {};
    default:
      return undefined;
  }
}

/**
 * 건너뛴 노드의 출력. 값 출력은 같은 타입의 첫 값 입력을 넘기고 없으면 빈 값이다. 실행 출력은 하나(`exec`)만 열린다.
 * 이벤트 노드는 건너뛰면 시작하지 않으므로 여기에 오지 않는다.
 */
export function skippedOutputs(
  def: Pick<NodeDef, 'kind' | 'inputs' | 'outputs'>,
  inputs: Record<string, unknown>
): {outputs: Record<string, unknown>; exec?: string} {
  const outputs: Record<string, unknown> = {};
  const dataInputs = def.inputs.filter(p => p.type !== 'exec');
  for (const port of def.outputs) {
    if (port.type === 'exec') continue;
    const same = dataInputs.find(p => p.type === port.type);
    outputs[port.id] = same ? inputs[same.id] : emptyValue(port.type);
  }
  const exec =
    CONTROL_FLOW_BY_KIND.get(def.kind)?.skipTo ??
    def.outputs.find(p => p.type === 'exec')?.id;
  if (exec) outputs[exec] = true;
  return exec ? {outputs, exec} : {outputs};
}
