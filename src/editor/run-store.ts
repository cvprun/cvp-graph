import {createStore, type StoreApi} from 'zustand/vanilla';

import type {GraphDocument} from '@/core/document';
import type {ExecutionLogEntry} from '@/core/graph';
import type {RuntimeHost} from '@/core/host';
import type {NodeDef} from '@/core/schema';
import {createRuntime} from '@/runtime/engine';

/**
 * 새 편집기의 실행 상태(편집기마다 하나). 문서를 받아 `createRuntime` 으로 돌리고 기록 · 오류 · 실행 중인 노드를
 * 쥔다. 실행은 문서를 바꾸지 않는다. 중단점 · 한 단계 같은 디버그는 phase 19 에서 더한다.
 */

export interface RunState {
  running: boolean;
  logs: readonly ExecutionLogEntry[];
  error: string | null;
  /** 실행 중인 노드와 그 노드에 들어간 수(재귀 · 병렬). */
  activeNodes: ReadonlyMap<string, number>;
  /** 마지막 실행이 끝난 때. */
  finishedAt: number | null;
}

export interface RunActions {
  /** `entry` 를 비우면 모든 시작 이벤트를 돈다. */
  run(document: GraphDocument, options: RunRequest): Promise<void>;
  stop(): void;
  clear(): void;
}

export type RunStore = StoreApi<RunState & RunActions>;

export interface RunRequest {
  nodes: readonly NodeDef[];
  host?: RuntimeHost;
  entry?: string;
}

export function createRunStore(): RunStore {
  let controller: AbortController | null = null;

  return createStore<RunState & RunActions>()((set, get) => ({
    running: false,
    logs: [],
    error: null,
    activeNodes: new Map(),
    finishedAt: null,

    async run(document, {nodes, host, entry}) {
      if (get().running) return;
      const runtime = createRuntime({nodes, host});
      controller = new AbortController();
      set({running: true, logs: [], error: null, activeNodes: new Map()});
      const bump = (id: string, by: number) => {
        const next = new Map(get().activeNodes);
        const count = (next.get(id) ?? 0) + by;
        if (count > 0) next.set(id, count);
        else next.delete(id);
        set({activeNodes: next});
      };
      try {
        const result = await runtime.run(document, {
          entry,
          signal: controller.signal,
          onLog: log => set({logs: [...get().logs, log]}),
          onNodeStart: id => bump(id, 1),
          onNodeEnd: id => bump(id, -1),
        });
        set({error: result.error?.message ?? null});
      } catch (err) {
        set({error: err instanceof Error ? err.message : String(err)});
      } finally {
        controller = null;
        set({running: false, activeNodes: new Map(), finishedAt: Date.now()});
      }
    },
    stop() {
      controller?.abort();
    },
    clear() {
      set({logs: [], error: null});
    },
  }));
}
