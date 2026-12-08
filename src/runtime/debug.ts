import type {GraphNode} from '@/core/graph';
import type {DebugController, Frame, Interpreter} from '@/runtime/interpreter';

/**
 * 디버그 세션(docs/guides/document-format.md 의 "디버그"). 실행 옵션 `debug` 로 넘기면 인터프리터가 실행 노드마다
 * `beforeNode` 를 불러 중단점 · 한 단계에서 멈추고, 노드마다 `afterNode` 를 불러 조사식을 기록한다. 넘기지 않은
 * 실행은 중단점 · 조사식을 보지 않는다. 멈추는 곳은 실행 노드뿐이다(순수 노드는 값을 읽을 때 계산된다).
 */

/** 중단점의 자리. */
export interface NodeRef {
  graphId: string;
  nodeId: string;
}

export type WatchSpec =
  | {id: string; kind: 'pin'; graphId: string; nodeId: string; pin: string}
  | {id: string; kind: 'variable'; variableId: string};

/** 조사식 기록 한 줄. 값이 바뀔 때마다(처음 본 값 포함) 하나다. 조사식 노드는 지날 때마다 하나다. */
export interface WatchEntry {
  /** 조사식 id. 조사식 노드면 `node:<노드 id>`. */
  watchId: string;
  /** 조사식 노드의 이름표. */
  label?: string;
  value: unknown;
  /** 값을 바꾼(지나간) 노드와 그 그래프. */
  graphId: string;
  nodeId: string;
  step: number;
  timestamp: number;
}

/** 호출 스택의 한 칸. 맨 앞이 지금 도는 프레임이다. */
export interface CallFrameInfo {
  graphId: string;
  functionId?: string;
  /** 이 프레임을 부른 호출 노드(바깥 프레임에 있다). */
  callSite?: string;
  depth: number;
}

/** 멈춘 자리의 상태. */
export interface PausedState {
  graphId: string;
  nodeId: string;
  /** 멈춘 까닭. */
  reason: 'breakpoint' | 'breakpoint-node' | 'step' | 'pause';
  step: number;
  callStack: CallFrameInfo[];
  /** 그래프 변수(id → 값). */
  variables: Record<string, unknown>;
  /** 지금 프레임의 지역 변수(함수 안에서만). */
  locals: Record<string, unknown>;
  /** 지금 프레임에서 계산된 핀 값(노드 id → 핀 → 값). */
  pins: Record<string, Record<string, unknown>>;
}

export type DebugCommand = 'continue' | 'step-over' | 'step-into' | 'step-out';

export interface DebugSessionOptions {
  breakpoints?: Iterable<NodeRef>;
  watches?: Iterable<WatchSpec>;
  /** 처음 실행 노드에서 멈춘다. */
  pauseOnStart?: boolean;
  onPause?: (state: PausedState) => void;
  onResume?: () => void;
  onWatch?: (entry: WatchEntry) => void;
}

const refKey = (graphId: string, nodeId: string) => `${graphId}\u0000${nodeId}`;

/** 기록할 만큼 값이 바뀌었는가. 배열 · 객체는 JSON 으로 견준다(노드가 새 값을 만들므로). */
function changed(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return false;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null)
    return true;
  try {
    return JSON.stringify(a) !== JSON.stringify(b);
  } catch {
    return true;
  }
}

function plain(map: Map<string, unknown> | undefined): Record<string, unknown> {
  return map ? Object.fromEntries(map) : {};
}

export class DebugSession implements DebugController {
  private readonly breakpointKeys = new Set<string>();
  private readonly watchList = new Map<string, WatchSpec>();
  private readonly lastValues = new Map<string, unknown>();
  private readonly options: DebugSessionOptions;
  /** 다음에 멈출 조건. */
  private mode: 'run' | 'step-over' | 'step-into' | 'step-out' = 'run';
  /** 한 단계를 시작한 프레임의 깊이. */
  private anchorDepth = 0;
  private stopped = false;
  /** 다음 실행 노드에서 멈추라는 요청(`pause` · `pauseOnStart`). */
  private pauseRequested = false;
  private resumeWaiting?: {resolve: () => void; reject: (err: Error) => void};
  /** 멈춰 있는 동안의 약속. 병렬 가지는 이것이 풀릴 때까지 기다린다(한 번에 한 곳에서만 멈춘다). */
  private pending?: Promise<void>;
  private pausedState: PausedState | null = null;
  readonly watchLog: WatchEntry[] = [];

  constructor(options: DebugSessionOptions = {}) {
    this.options = options;
    for (const ref of options.breakpoints ?? []) this.setBreakpoint(ref, true);
    for (const watch of options.watches ?? []) this.addWatch(watch);
    if (options.pauseOnStart) this.pauseRequested = true;
  }

  get paused(): PausedState | null {
    return this.pausedState;
  }

  get breakpoints(): NodeRef[] {
    return [...this.breakpointKeys].map(key => {
      const [graphId, nodeId] = key.split('\u0000');
      return {graphId, nodeId};
    });
  }

  setBreakpoint(ref: NodeRef, on = true): void {
    const key = refKey(ref.graphId, ref.nodeId);
    if (on) this.breakpointKeys.add(key);
    else this.breakpointKeys.delete(key);
  }

  clearBreakpoints(): void {
    this.breakpointKeys.clear();
  }

  addWatch(watch: WatchSpec): void {
    this.watchList.set(watch.id, watch);
    this.lastValues.delete(watch.id);
  }

  removeWatch(id: string): void {
    this.watchList.delete(id);
    this.lastValues.delete(id);
  }

  get watches(): WatchSpec[] {
    return [...this.watchList.values()];
  }

  /** 도는 중이면 다음 실행 노드에서 멈춘다. */
  /** 중단점 · 조사식이 없고 한 단계 · 멈춤 중이 아니면 작업자 스레드로 보내도 된다. */
  allowsThreads(): boolean {
    return (
      this.breakpointKeys.size === 0 &&
      this.watchList.size === 0 &&
      this.mode === 'run' &&
      !this.pauseRequested &&
      !this.stopped
    );
  }

  pause(): void {
    if (!this.pausedState) this.pauseRequested = true;
  }

  /** 멈춘 뒤 이어간다. `step-over` 는 같은 함수의 다음 노드, `step-into` 는 함수 안이라도 다음 노드, `step-out` 은 부른 쪽의 다음 노드에서 멈춘다. */
  resume(command: DebugCommand = 'continue'): void {
    const waiting = this.resumeWaiting;
    if (!waiting || !this.pausedState) return;
    this.anchorDepth = this.pausedState.callStack[0]?.depth ?? 0;
    this.mode = command === 'continue' ? 'run' : command;
    this.pausedState = null;
    this.resumeWaiting = undefined;
    this.pending = undefined;
    this.options.onResume?.();
    waiting.resolve();
  }

  stepOver(): void {
    this.resume('step-over');
  }

  stepInto(): void {
    this.resume('step-into');
  }

  stepOut(): void {
    this.resume('step-out');
  }

  /** 실행을 멈춘다. 멈춰 있으면 바로, 아니면 다음 노드에서 `aborted` 로 끝난다. */
  stop(): void {
    this.stopped = true;
    const waiting = this.resumeWaiting;
    this.resumeWaiting = undefined;
    this.pausedState = null;
    this.pending = undefined;
    waiting?.reject(new Error('aborted'));
  }

  async beforeNode(run: Interpreter, node: GraphNode, frame: Frame): Promise<void> {
    // 다른 가지가 멈춰 있으면 풀릴 때까지 기다린다.
    while (this.pending) await this.pending.catch(() => undefined);
    if (this.stopped) throw new Error('aborted');
    const reason = this.pauseReason(node, frame);
    if (!reason) return;
    const state: PausedState = {
      graphId: frame.graphId,
      nodeId: node.id,
      reason,
      step: run.stepCount,
      callStack: callStackOf(frame),
      variables: plain(run.variables),
      locals: plain(frame.locals),
      pins: Object.fromEntries(frame.outputs),
    };
    const waiting = new Promise<void>((resolve, reject) => {
      this.resumeWaiting = {resolve, reject};
    });
    this.pausedState = state;
    this.pending = waiting;
    this.options.onPause?.(state);
    await waiting;
  }

  private pauseReason(node: GraphNode, frame: Frame): PausedState['reason'] | null {
    if (this.breakpointKeys.has(refKey(frame.graphId, node.id))) return 'breakpoint';
    if (node.data.kind === 'debug/breakpoint' && !node.data.skipped)
      return 'breakpoint-node';
    if (this.pauseRequested) {
      this.pauseRequested = false;
      return 'pause';
    }
    switch (this.mode) {
      case 'step-into':
        return 'step';
      case 'step-over':
        return frame.depth <= this.anchorDepth ? 'step' : null;
      case 'step-out':
        return frame.depth < this.anchorDepth ? 'step' : null;
      default:
        return null;
    }
  }

  afterNode(run: Interpreter, node: GraphNode, frame: Frame): void {
    if (node.data.kind === 'debug/watch' && !node.data.skipped) {
      const outputs = frame.outputs.get(node.id) ?? {};
      const label = node.data.values.label;
      this.record(run, frame, node, {
        watchId: `node:${node.id}`,
        ...(typeof label === 'string' && label ? {label} : {}),
        value: outputs.value,
      });
    }
    for (const watch of this.watchList.values()) {
      let value: unknown;
      if (watch.kind === 'pin') {
        if (watch.graphId !== frame.graphId || watch.nodeId !== node.id) continue;
        const outputs = frame.outputs.get(node.id);
        if (!outputs || !(watch.pin in outputs)) continue;
        value = outputs[watch.pin];
      } else {
        if (!frame.scope.has(watch.variableId)) continue;
        value = frame.scope.get(watch.variableId);
      }
      const seen = this.lastValues.has(watch.id);
      if (seen && !changed(this.lastValues.get(watch.id), value)) continue;
      this.lastValues.set(watch.id, value);
      this.record(run, frame, node, {watchId: watch.id, value});
    }
  }

  private record(
    run: Interpreter,
    frame: Frame,
    node: GraphNode,
    entry: Pick<WatchEntry, 'watchId' | 'value' | 'label'>
  ): void {
    const full: WatchEntry = {
      ...entry,
      graphId: frame.graphId,
      nodeId: node.id,
      step: run.stepCount,
      timestamp: run.host.now(),
    };
    this.watchLog.push(full);
    this.options.onWatch?.(full);
  }
}

function callStackOf(frame: Frame): CallFrameInfo[] {
  const stack: CallFrameInfo[] = [];
  for (let at: Frame | undefined = frame; at; at = at.parent) {
    stack.push({
      graphId: at.graphId,
      depth: at.depth,
      ...(at.functionId !== undefined ? {functionId: at.functionId} : {}),
      ...(at.callSite !== undefined ? {callSite: at.callSite} : {}),
    });
  }
  return stack;
}
