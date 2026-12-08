import type {ExecutionLogEntry} from '@/core/graph';
import type {FunctionModel} from '@/runtime/interpreter';

/**
 * 주 스레드와 작업자 스레드가 주고받는 메시지(docs/guides/custom-nodes.md 의 "작업자 스레드"). 모든 메시지에 규약 버전
 * `v` 가 있고, 버전이 다른 메시지는 받지 않는다. 값은 구조화 복제(`postMessage`)로 건너간다.
 */
export const WORKER_PROTOCOL_VERSION = 1;

/** 작업자가 돌릴 함수들. 처음 쓸 때 한 번만 보낸다(`programId`). */
export interface WorkerProgram {
  functions: FunctionModel[];
}

export type MainToWorker =
  | {
      v: typeof WORKER_PROTOCOL_VERSION;
      type: 'run';
      id: number;
      programId: number;
      /** 이 작업자가 아직 받지 않은 프로그램이면 싣는다. */
      program?: WorkerProgram;
      functionId: string;
      args: Record<string, unknown>;
      /** 남은 걸음 수 · 호출 깊이. */
      maxSteps: number;
      maxCallDepth: number;
    }
  | {v: typeof WORKER_PROTOCOL_VERSION; type: 'cancel'; id: number};

export interface WorkerError {
  message: string;
  code: string;
  nodeId: string;
}

export type WorkerToMain =
  | {
      v: typeof WORKER_PROTOCOL_VERSION;
      type: 'log';
      id: number;
      entry: ExecutionLogEntry;
    }
  | {
      v: typeof WORKER_PROTOCOL_VERSION;
      type: 'meter';
      id: number;
      kind: string;
      cost: number;
    }
  | {
      v: typeof WORKER_PROTOCOL_VERSION;
      type: 'done';
      id: number;
      outputs: Record<string, unknown>;
      steps: number;
    }
  | {
      v: typeof WORKER_PROTOCOL_VERSION;
      type: 'error';
      id: number;
      error: WorkerError;
      steps: number;
    };

function isMessage(value: unknown): value is {v: unknown; type: unknown; id: unknown} {
  return typeof value === 'object' && value !== null && 'v' in value && 'type' in value;
}

export function isWorkerToMain(value: unknown): value is WorkerToMain {
  return (
    isMessage(value) &&
    value.v === WORKER_PROTOCOL_VERSION &&
    typeof value.id === 'number' &&
    ['log', 'meter', 'done', 'error'].includes(String(value.type))
  );
}

export function isMainToWorker(value: unknown): value is MainToWorker {
  return (
    isMessage(value) &&
    value.v === WORKER_PROTOCOL_VERSION &&
    typeof value.id === 'number' &&
    (value.type === 'run' || value.type === 'cancel')
  );
}

/**
 * 작업자로 건너갈 수 있는 값인가: 원시 값 · 배열 · 보통 객체만(함수 · 클래스 인스턴스 · 순환은 안 된다). 구조화 복제가
 * 받는 것보다 좁게 본다 — 돌아온 값이 주 스레드에서 돈 것과 같게.
 */
export function isPortable(value: unknown, seen = new Set<object>()): boolean {
  if (value === null || value === undefined) return true;
  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') return true;
  if (type !== 'object') return false;
  const object = value as object;
  if (seen.has(object)) return false;
  seen.add(object);
  try {
    if (Array.isArray(object)) return object.every(item => isPortable(item, seen));
    const proto = Object.getPrototypeOf(object) as unknown;
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(object).every(item => isPortable(item, seen));
  } finally {
    seen.delete(object);
  }
}
