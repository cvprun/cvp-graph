import type {ExecutionLogEntry} from '@/core/graph';

/**
 * 노드가 바깥 세상을 만지는 유일한 길(docs/plans/blueprint-editor.md 의 "호스트"). 같은 노드가 브라우저 · 작업자
 * 스레드 · 서버에서 도는 근거다. 모든 칸은 고를 수 있고, 비우면 `resolveHost` 가 기본값을 채운다.
 */

/** 그래프가 도는 곳. */
export type RuntimeEnvironment = 'browser' | 'worker' | 'server';

/** 노드가 돌 수 있는 곳. `any` 는 어디서나, `frontend` 는 브라우저에서만, `backend` 는 서버에서만 돈다. */
export type NodeRuntime = 'any' | 'frontend' | 'backend';

/** 편집기(브라우저)가 서버 전용 노드를 서버에 맡길 때 넘기는 것. */
export interface BackendCall {
  kind: string;
  nodeId: string;
  inputs: Record<string, unknown>;
  signal?: AbortSignal;
}

/** `host.fetch` 가 받는 요청의 모양. 표준 `fetch` 의 부분집합이다. */
export interface HostFetchInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

/** `host.fetch` 가 돌려주는 응답의 모양. 표준 `Response` 가 그대로 맞는다. */
export interface HostResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly url: string;
  readonly headers: {
    get(name: string): string | null;
    forEach(fn: (value: string, key: string) => void): void;
  };
  text(): Promise<string>;
}

export type HostFetch = (url: string, init?: HostFetchInit) => Promise<HostResponse>;

/** 작업자 스레드 하나. 표준 `Worker` 가 그대로 맞는다(phase 11). */
export interface WorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  addEventListener(type: 'message', listener: (event: {data: unknown}) => void): void;
  addEventListener(type: 'error', listener: (event: unknown) => void): void;
}

export interface RuntimeHost {
  /** 그래프가 도는 곳. 비우면 전역을 보고 고른다(`detectEnvironment`). */
  environment?: RuntimeEnvironment;
  /** HTTP 요청 노드가 쓴다. 없으면 그 노드를 쓸 수 없다. */
  fetch?: HostFetch;
  /** 출력 · 기록 노드의 기록을 받는다. 실행 결과의 `logs` 에도 같은 것이 든다. */
  log?: (entry: ExecutionLogEntry) => void;
  /** 밀리초 시각. 시험에서 고정한다. 기본 `Date.now`. */
  now?: () => number;
  /** [0, 1) 난수. 시험에서 고정한다. 기본 `Math.random`. */
  random?: () => number;
  /** 기다린다. 멈춤 신호가 오면 `aborted` 오류로 끝난다. 시험에서 가짜 시계로 바꾼다. 기본 `setTimeout`. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** 서버 바인딩과 비밀 값. 커스텀 노드가 읽는다. */
  env?: Readonly<Record<string, unknown>>;
  /** 노드가 실행될 때마다 불린다. 과금은 나중에 여기에 건다. */
  meter?: (kind: string, cost: number) => void;
  /** 서버 전용 노드를 서버에 맡긴다. 없으면 서버 밖에서 그 노드를 쓸 수 없다. */
  callBackend?: (call: BackendCall) => Promise<Record<string, unknown>>;
  /** 스레드 병렬. 없으면 동시 실행으로 바꾼다. */
  spawnWorker?: () => WorkerLike;
}

/** 기본값을 채운 호스트. */
export interface ResolvedHost extends RuntimeHost {
  environment: RuntimeEnvironment;
  now: () => number;
  random: () => number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  env: Readonly<Record<string, unknown>>;
}

/** 전역을 보고 도는 곳을 고른다. 브라우저 문서가 있으면 브라우저, 작업자 전역이면 작업자, 아니면 서버다. */
export function detectEnvironment(): RuntimeEnvironment {
  const scope = globalThis as Record<string, unknown>;
  if ('document' in scope && scope['document']) return 'browser';
  if (typeof scope['importScripts'] === 'function') return 'worker';
  return 'server';
}

/** 멈춤 신호를 따르는 기본 `sleep`. */
export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('aborted'));
    };
    const timer = setTimeout(
      () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      },
      Math.max(0, ms)
    );
    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

const EMPTY_ENV: Readonly<Record<string, unknown>> = Object.freeze({});

/** 비운 칸에 기본값을 채운다. 이미 채운 호스트는 그대로 돌려준다. */
export function resolveHost(host: RuntimeHost = {}): ResolvedHost {
  return {
    ...host,
    environment: host.environment ?? detectEnvironment(),
    now: host.now ?? (() => Date.now()),
    random: host.random ?? (() => Math.random()),
    sleep: host.sleep ?? defaultSleep,
    env: host.env ?? EMPTY_ENV,
  };
}
