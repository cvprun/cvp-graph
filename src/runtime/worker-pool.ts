import type {WorkerLike} from '@/core/host';
import type {ExecutionLogEntry} from '@/core/graph';
import {
  isWorkerToMain,
  WORKER_PROTOCOL_VERSION,
  type MainToWorker,
  type WorkerError,
  type WorkerProgram,
} from '@/runtime/worker-protocol';

/** 작업자에게 맡긴 일 하나. */
export interface WorkerTask {
  programId: number;
  program: WorkerProgram;
  functionId: string;
  args: Record<string, unknown>;
  maxSteps: number;
  maxCallDepth: number;
  signal?: AbortSignal;
  onLog?: (entry: ExecutionLogEntry) => void;
  onMeter?: (kind: string, cost: number) => void;
}

export interface WorkerTaskResult {
  outputs: Record<string, unknown>;
  steps: number;
}

/** 작업자가 낸 오류. 주 스레드가 `GraphRuntimeError` 로 바꾼다. */
export class WorkerTaskError extends Error {
  readonly error: WorkerError;
  readonly steps: number;

  constructor(error: WorkerError, steps: number) {
    super(error.message);
    this.name = 'WorkerTaskError';
    this.error = error;
    this.steps = steps;
  }
}

interface Pending {
  task: WorkerTask;
  resolve: (result: WorkerTaskResult) => void;
  reject: (err: Error) => void;
}

interface PooledWorker {
  worker: WorkerLike;
  programs: Set<number>;
  current?: {id: number} & Pending;
}

/**
 * 작업자 풀. `spawn` 으로 작업자를 만들어 두고 다시 쓴다. 일이 멈추면(멈춤 신호) 그 작업자를 끝내고 버린다. 실행이
 * 끝나면 `terminate` 로 모두 끝낸다.
 */
export class WorkerPool {
  private readonly spawn: () => WorkerLike;
  private readonly idle: PooledWorker[] = [];
  private readonly all = new Set<PooledWorker>();
  private nextId = 1;

  constructor(spawn: () => WorkerLike) {
    this.spawn = spawn;
  }

  /** 지금 있는 작업자 수. */
  get size(): number {
    return this.all.size;
  }

  run(task: WorkerTask): Promise<WorkerTaskResult> {
    return new Promise((resolve, reject) => {
      if (task.signal?.aborted) {
        reject(new Error('aborted'));
        return;
      }
      const pooled = this.idle.pop() ?? this.create();
      const id = this.nextId++;
      pooled.current = {id, task, resolve, reject};
      const onAbort = () => {
        if (pooled.current?.id !== id) return;
        pooled.current = undefined;
        pooled.worker.postMessage({v: WORKER_PROTOCOL_VERSION, type: 'cancel', id});
        this.discard(pooled);
        reject(new Error('aborted'));
      };
      task.signal?.addEventListener('abort', onAbort, {once: true});
      const finish = () => task.signal?.removeEventListener('abort', onAbort);
      pooled.current.resolve = result => {
        finish();
        resolve(result);
      };
      pooled.current.reject = err => {
        finish();
        reject(err);
      };
      const message: MainToWorker = {
        v: WORKER_PROTOCOL_VERSION,
        type: 'run',
        id,
        programId: task.programId,
        functionId: task.functionId,
        args: task.args,
        maxSteps: task.maxSteps,
        maxCallDepth: task.maxCallDepth,
      };
      if (!pooled.programs.has(task.programId)) {
        message.program = task.program;
        pooled.programs.add(task.programId);
      }
      try {
        pooled.worker.postMessage(message);
      } catch (err) {
        pooled.current = undefined;
        this.discard(pooled);
        pooled.programs.delete(task.programId);
        finish();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  terminate(): void {
    for (const pooled of [...this.all]) this.discard(pooled);
  }

  private create(): PooledWorker {
    const pooled: PooledWorker = {worker: this.spawn(), programs: new Set()};
    this.all.add(pooled);
    pooled.worker.addEventListener('message', event =>
      this.receive(pooled, event.data)
    );
    pooled.worker.addEventListener('error', event => {
      const current = pooled.current;
      pooled.current = undefined;
      this.discard(pooled);
      const message =
        typeof event === 'object' && event !== null && 'message' in event
          ? String((event as {message: unknown}).message)
          : 'The worker failed';
      current?.reject(new Error(message));
    });
    return pooled;
  }

  private receive(pooled: PooledWorker, data: unknown): void {
    if (!isWorkerToMain(data)) return;
    const current = pooled.current;
    if (!current || current.id !== data.id) return;
    switch (data.type) {
      case 'log':
        current.task.onLog?.(data.entry);
        return;
      case 'meter':
        current.task.onMeter?.(data.kind, data.cost);
        return;
      case 'done':
        pooled.current = undefined;
        if (this.all.has(pooled)) this.idle.push(pooled);
        current.resolve({outputs: data.outputs, steps: data.steps});
        return;
      case 'error':
        pooled.current = undefined;
        if (this.all.has(pooled)) this.idle.push(pooled);
        current.reject(new WorkerTaskError(data.error, data.steps));
        return;
    }
  }

  private discard(pooled: PooledWorker): void {
    this.all.delete(pooled);
    const at = this.idle.indexOf(pooled);
    if (at >= 0) this.idle.splice(at, 1);
    pooled.worker.terminate();
  }
}
