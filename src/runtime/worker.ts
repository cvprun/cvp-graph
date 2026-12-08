import {createNodeRegistry} from '@/core/registry';
import type {RuntimeHost} from '@/core/host';
import {resolveHost} from '@/core/host';
import type {NodeDef} from '@/core/schema';
import {
  GraphRuntimeError,
  Interpreter,
  type FunctionModel,
} from '@/runtime/interpreter';
import {
  isMainToWorker,
  WORKER_PROTOCOL_VERSION,
  type WorkerToMain,
} from '@/runtime/worker-protocol';

/** 작업자 스레드의 전역(`self`)에서 쓰는 것. 표준 `DedicatedWorkerGlobalScope` 가 그대로 맞는다. */
export interface WorkerPort {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: {data: unknown}) => void): void;
}

export interface GraphWorkerOptions {
  /** 쓸 노드. 주 스레드와 같은 것을 준다(`[...baseNodes, myNode]`). */
  nodes: readonly NodeDef[];
  /** 작업자 안의 호스트. `environment` 는 `worker` 다. 로그 · 계량은 주 스레드로 넘긴다. */
  host?: Omit<RuntimeHost, 'environment' | 'log' | 'meter' | 'spawnWorker'>;
  /** 메시지를 주고받는 곳. 기본은 작업자의 전역이다. */
  port?: WorkerPort;
}

/**
 * 작업자 스레드 안에서 함수를 받아 실행한다(`@cvprun/graph/worker`). 작업자 파일에서 엔진 진입점의 `baseNodes`
 * (와 커스텀 노드)를 넘겨 한 번 부른다: `startGraphWorker({nodes: baseNodes})`.
 */
export function startGraphWorker(options: GraphWorkerOptions): void {
  const port = options.port ?? (globalThis as unknown as WorkerPort);
  const registry = createNodeRegistry(options.nodes);
  const programs = new Map<number, FunctionModel[]>();
  const running = new Map<number, AbortController>();
  const post = (message: WorkerToMain) => port.postMessage(message);

  port.addEventListener('message', event => {
    const message = event.data;
    if (!isMainToWorker(message)) return;
    if (message.type === 'cancel') {
      running.get(message.id)?.abort();
      return;
    }
    if (message.program) programs.set(message.programId, message.program.functions);
    const functions = programs.get(message.programId) ?? [];
    const controller = new AbortController();
    running.set(message.id, controller);
    const {id} = message;
    const interpreter = new Interpreter({
      lookup: kind => registry.get(kind),
      host: resolveHost({
        ...options.host,
        environment: 'worker',
        meter: (kind, cost) =>
          post({v: WORKER_PROTOCOL_VERSION, type: 'meter', id, kind, cost}),
      }),
      hooks: {
        signal: controller.signal,
        maxSteps: message.maxSteps,
        maxCallDepth: message.maxCallDepth,
        onLog: entry => post({v: WORKER_PROTOCOL_VERSION, type: 'log', id, entry}),
      },
      variables: [],
      functions,
    });
    void interpreter
      .runFunction(message.functionId, message.args)
      .then(
        outputs =>
          post({
            v: WORKER_PROTOCOL_VERSION,
            type: 'done',
            id,
            outputs,
            steps: interpreter.stepCount,
          }),
        (err: unknown) => {
          const error = err instanceof Error ? err : new Error(String(err));
          post({
            v: WORKER_PROTOCOL_VERSION,
            type: 'error',
            id,
            steps: interpreter.stepCount,
            error: {
              message: error.message,
              code: error instanceof GraphRuntimeError ? error.code : 'node-failed',
              nodeId: error instanceof GraphRuntimeError ? error.nodeId : '',
            },
          });
        }
      )
      .finally(() => running.delete(id));
  });
}
