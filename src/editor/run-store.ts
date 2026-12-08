import {createStore, type StoreApi} from 'zustand/vanilla';

import type {GraphDocument} from '@/core/document';
import type {ExecutionLogEntry} from '@/core/graph';
import type {RuntimeHost} from '@/core/host';
import type {NodeDef} from '@/core/schema';
import {
  DebugSession,
  type DebugCommand,
  type NodeRef,
  type PausedState,
  type WatchEntry,
  type WatchSpec,
} from '@/runtime/debug';
import {createRuntime, type ParallelProgress} from '@/runtime/engine';
import {GraphRuntimeError} from '@/runtime/interpreter';

/**
 * 새 편집기의 실행 · 디버그 상태(편집기마다 하나). 문서를 받아 `createRuntime` 과 `DebugSession` 으로 돌리고 기록 ·
 * 오류 · 실행 중인 노드 · 흐르는 선 · 노드의 마지막 값 · 중단점 · 조사식 · 멈춘 자리를 쥔다. 실행은 문서를 바꾸지
 * 않고, 중단점 · 조사식도 문서에 넣지 않는다.
 */

/** 실행선이 빛나는 시간(ms). */
export const EDGE_ACTIVE_MS = 500;

export interface RunFailure {
  nodeId: string;
  /** 노드가 있는 그래프. 문서에서 찾지 못하면 없다. */
  graphId?: string;
  message: string;
}

export interface RunState {
  running: boolean;
  logs: readonly ExecutionLogEntry[];
  error: string | null;
  /** 오류가 난 노드. */
  failure: RunFailure | null;
  /** 실행 중인 노드와 그 노드에 들어간 수(재귀 · 병렬). */
  activeNodes: ReadonlyMap<string, number>;
  /** 방금 지나간 실행선. */
  activeEdges: ReadonlySet<string>;
  /** 노드마다 마지막으로 낸 값(실행 중에도 채운다). */
  outputs: ReadonlyMap<string, Record<string, unknown>>;
  /** 중단점(`graphId` · `nodeId`). */
  breakpoints: readonly NodeRef[];
  watches: readonly WatchSpec[];
  /** 조사식마다 마지막 기록. */
  watchValues: ReadonlyMap<string, WatchEntry>;
  /** 멈춘 자리. 멈추지 않았으면 null. */
  paused: PausedState | null;
  /** 마지막 실행이 끝난 때. */
  finishedAt: number | null;
  /** 병렬 맵 노드마다의 진행(스레드 패널). */
  parallel: ReadonlyMap<string, ParallelRun>;
}

/** 병렬 맵 하나의 진행. `lanes[i]` 는 줄(작업자) i 가 지금 맡은 요소, 쉬면 null. */
export interface ParallelRun {
  nodeId: string;
  graphId: string;
  mode: ParallelProgress['mode'];
  total: number;
  done: number;
  failed: boolean;
  lanes: (number | null)[];
  /** 줄마다 끝낸 요소 수. */
  finished: number[];
}

function applyProgress(
  prev: ParallelRun | undefined,
  e: ParallelProgress
): ParallelRun {
  // 새로 시작한 맵(같은 노드를 다시 돌 때)은 처음부터 센다.
  const fresh =
    !prev ||
    prev.total !== e.total ||
    (e.state === 'start' && prev.done === prev.total);
  const base: ParallelRun = fresh
    ? {
        nodeId: e.nodeId,
        graphId: e.graphId,
        mode: e.mode,
        total: e.total,
        done: 0,
        failed: false,
        lanes: Array.from({length: e.lanes}, () => null),
        finished: Array.from({length: e.lanes}, () => 0),
      }
    : prev;
  const lanes = [...base.lanes];
  const finished = [...base.finished];
  if (e.state === 'start') lanes[e.lane] = e.item;
  else {
    lanes[e.lane] = null;
    if (e.state === 'done') finished[e.lane] = (finished[e.lane] ?? 0) + 1;
  }
  return {
    ...base,
    mode: e.mode,
    lanes,
    finished,
    done: base.done + (e.state === 'done' ? 1 : 0),
    failed: base.failed || e.state === 'error',
  };
}

export interface RunRequest {
  nodes: readonly NodeDef[];
  host?: RuntimeHost;
  /** 비우면 모든 시작 이벤트를 돈다. */
  entry?: string;
}

export interface RunActions {
  run(document: GraphDocument, options: RunRequest): Promise<void>;
  /** 멈추지 않았으면 실행을 끊고, 멈춰 있으면 멈춘 채로 끝낸다. */
  stop(): void;
  /** 멈춘 뒤 이어간다. */
  resume(command?: DebugCommand): void;
  /** 도는 중이면 다음 실행 노드에서 멈춘다. */
  pause(): void;
  toggleBreakpoint(ref: NodeRef): void;
  removeBreakpoint(ref: NodeRef): void;
  clearBreakpoints(): void;
  addWatch(watch: NewWatch): string;
  removeWatch(id: string): void;
  clear(): void;
}

export type RunStore = StoreApi<RunState & RunActions>;

/** 새 조사식(id 는 스토어가 붙인다). */
export type NewWatch =
  | {kind: 'pin'; graphId: string; nodeId: string; pin: string}
  | {kind: 'variable'; variableId: string};

function watchKey(w: NewWatch): string {
  return w.kind === 'variable'
    ? `v\u0000${w.variableId}`
    : `p\u0000${w.graphId}\u0000${w.nodeId}\u0000${w.pin}`;
}

const sameRef = (a: NodeRef, b: NodeRef) =>
  a.graphId === b.graphId && a.nodeId === b.nodeId;

let watchCounter = 0;

/** 오류 난 노드가 있는 그래프. */
function graphOfNode(doc: GraphDocument, nodeId: string): string | undefined {
  return doc.graphs.find(g => g.nodes.some(n => n.id === nodeId))?.id;
}

export function createRunStore(): RunStore {
  let controller: AbortController | null = null;
  let session: DebugSession | null = null;
  const edgeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  return createStore<RunState & RunActions>()((set, get) => {
    const bump = (id: string, by: number) => {
      const next = new Map(get().activeNodes);
      const count = (next.get(id) ?? 0) + by;
      if (count > 0) next.set(id, count);
      else next.delete(id);
      set({activeNodes: next});
    };
    const lightEdge = (id: string) => {
      clearTimeout(edgeTimers.get(id));
      if (!get().activeEdges.has(id))
        set({activeEdges: new Set([...get().activeEdges, id])});
      edgeTimers.set(
        id,
        setTimeout(() => {
          edgeTimers.delete(id);
          const next = new Set(get().activeEdges);
          next.delete(id);
          set({activeEdges: next});
        }, EDGE_ACTIVE_MS)
      );
    };

    return {
      running: false,
      logs: [],
      error: null,
      failure: null,
      activeNodes: new Map(),
      activeEdges: new Set(),
      outputs: new Map(),
      breakpoints: [],
      watches: [],
      watchValues: new Map(),
      paused: null,
      finishedAt: null,
      parallel: new Map(),

      async run(document, {nodes, host, entry}) {
        if (get().running) return;
        const runtime = createRuntime({nodes, host});
        controller = new AbortController();
        session = new DebugSession({
          breakpoints: get().breakpoints,
          watches: get().watches,
          onPause: paused => set({paused}),
          onResume: () => set({paused: null}),
          onWatch: entry =>
            set({watchValues: new Map(get().watchValues).set(entry.watchId, entry)}),
        });
        set({
          running: true,
          logs: [],
          error: null,
          failure: null,
          activeNodes: new Map(),
          outputs: new Map(),
          watchValues: new Map(),
          paused: null,
          parallel: new Map(),
        });
        try {
          const result = await runtime.run(document, {
            entry,
            signal: controller.signal,
            debug: session,
            onLog: log => set({logs: [...get().logs, log]}),
            onNodeStart: id => bump(id, 1),
            onNodeEnd: id => bump(id, -1),
            onEdgeActive: lightEdge,
            onParallel: e => {
              const key = `${e.graphId}\u0000${e.nodeId}`;
              const parallel = new Map(get().parallel);
              parallel.set(key, applyProgress(parallel.get(key), e));
              set({parallel});
            },
          });
          const err = result.error;
          // 사용자가 멈춘 것은 오류가 아니다.
          const aborted = controller.signal.aborted || err?.message === 'aborted';
          set({
            outputs: result.nodeOutputs,
            error: err && !aborted ? err.message : null,
            failure:
              err instanceof GraphRuntimeError && !aborted
                ? {
                    nodeId: err.nodeId,
                    graphId: graphOfNode(document, err.nodeId),
                    message: err.message,
                  }
                : null,
          });
        } catch (err) {
          set({error: err instanceof Error ? err.message : String(err)});
        } finally {
          controller = null;
          session = null;
          set({
            running: false,
            activeNodes: new Map(),
            paused: null,
            finishedAt: Date.now(),
          });
        }
      },
      stop() {
        session?.stop();
        controller?.abort();
      },
      resume(command = 'continue') {
        session?.resume(command);
      },
      pause() {
        session?.pause();
      },
      toggleBreakpoint(ref) {
        const on = !get().breakpoints.some(b => sameRef(b, ref));
        session?.setBreakpoint(ref, on);
        set({
          breakpoints: on
            ? [...get().breakpoints, ref]
            : get().breakpoints.filter(b => !sameRef(b, ref)),
        });
      },
      removeBreakpoint(ref) {
        session?.setBreakpoint(ref, false);
        set({breakpoints: get().breakpoints.filter(b => !sameRef(b, ref))});
      },
      clearBreakpoints() {
        session?.clearBreakpoints();
        set({breakpoints: []});
      },
      addWatch(watch) {
        const existing = get().watches.find(w => watchKey(w) === watchKey(watch));
        if (existing) return existing.id;
        const full = {...watch, id: `w${++watchCounter}`} as WatchSpec;
        session?.addWatch(full);
        set({watches: [...get().watches, full]});
        return full.id;
      },
      removeWatch(id) {
        session?.removeWatch(id);
        const values = new Map(get().watchValues);
        values.delete(id);
        set({watches: get().watches.filter(w => w.id !== id), watchValues: values});
      },
      clear() {
        set({logs: [], error: null, failure: null, outputs: new Map()});
      },
    };
  });
}
