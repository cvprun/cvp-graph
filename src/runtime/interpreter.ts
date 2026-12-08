import {
  CONTROL_FLOW_BY_KIND,
  emptyValue,
  skippedOutputs,
  TICK_MAX_COUNT,
} from '@/core/control';
import type {GraphFunction, GraphVariable} from '@/core/document';
import {
  calledFunctionId,
  createDefResolver,
  DEFAULT_MAX_CALL_DEPTH,
  FUNCTION_CALL,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
  type DefResolver,
} from '@/core/functions';
import {NodeFailure} from '@/core/errors';
import type {ExecutionLogEntry, GraphEdge, GraphNode} from '@/core/graph';
import type {ResolvedHost} from '@/core/host';
import {EVENT_PAYLOAD_VARIABLE} from '@/core/schema';
import type {ExecutionContext, LogLevel, NodeDef} from '@/core/schema';
import {isolationOf, type Isolation, type IsolationReason} from '@/runtime/isolation';
import {WorkerPool, WorkerTaskError} from '@/runtime/worker-pool';
import {isPortable, type WorkerProgram} from '@/runtime/worker-protocol';

/**
 * 그래프를 따라가며 실행하는 인터프리터. 실행선을 따라 노드를 하나씩 돌리고, 값 입력은 이어진 순수 노드를 그때그때
 * 계산한다. 반복 · 시퀀스 · 이벤트 호출 같은 구조 노드는 `STRUCTURAL` 의 처리기가 맡는다.
 */

export interface EngineHooks {
  signal?: AbortSignal;
  maxSteps?: number;
  /** 함수 호출 깊이의 상한. 기본 256. */
  maxCallDepth?: number;
  onNodeStart?: (nodeId: string) => void;
  onNodeEnd?: (nodeId: string) => void;
  onEdgeActive?: (edgeId: string) => void;
  onLog?: (entry: ExecutionLogEntry) => void;
  /** 병렬 맵의 진행: 줄마다 요소를 맡을 때 · 끝낼 때. 편집기의 스레드 패널이 쓴다. */
  onParallel?: (event: ParallelProgress) => void;
  /** 디버그 세션(`DebugSession`). 없으면 중단점 · 조사식을 보지 않는다. */
  debug?: DebugController;
}

/**
 * 병렬 맵의 진행. `lane` 은 한 번에 도는 줄(스레드 방식이면 작업자 하나)의 번호(0 부터, `lanes` 개), `item` 은
 * 맡은 요소의 차례다. 스레드로 돌 수 없어 동시 실행으로 바꾸면 `mode` 는 `'concurrent'` 다.
 */
export interface ParallelProgress {
  nodeId: string;
  graphId: string;
  mode: 'thread' | 'concurrent';
  lane: number;
  lanes: number;
  item: number;
  total: number;
  state: 'start' | 'done' | 'error';
}

/** 인터프리터가 노드마다 부르는 디버거. `src/runtime/debug.ts` 의 `DebugSession` 이 이것이다. */
export interface DebugController {
  /** 실행 노드를 돌기 전. 멈추면 계속할 때까지 기다린다. */
  beforeNode(run: Interpreter, node: GraphNode, frame: Frame): Promise<void> | void;
  /** 노드(순수 노드 포함)를 돈 뒤. */
  afterNode(run: Interpreter, node: GraphNode, frame: Frame): void;
  /**
   * 병렬 맵을 작업자 스레드로 보내도 되는가(중단점 · 조사식 · 한 단계 · 멈춤 요청이 없을 때). 없으면 디버그 중에는
   * 늘 주 스레드에서 돈다.
   */
  allowsThreads?(): boolean;
}

export interface EngineResult {
  logs: ExecutionLogEntry[];
  variables: Map<string, unknown>;
  nodeOutputs: Map<string, Record<string, unknown>>;
  stepCount: number;
  error?: Error;
}

/** 실행 중에 난 오류. 어느 노드에서 났는지 싣는다. */
export class GraphRuntimeError extends Error {
  readonly nodeId: string;
  readonly code: string;

  constructor(
    message: string,
    nodeId: string,
    code = 'node-failed',
    options?: {cause?: unknown}
  ) {
    super(message, options);
    this.name = 'GraphRuntimeError';
    this.nodeId = nodeId;
    this.code = code;
  }
}

export const DEFAULT_MAX_STEPS = 10000;

/** 함수 호출 하나. 병렬 가지가 프레임을 나눠 가져도 반환은 이것 하나에 담긴다. */
export interface CallRecord {
  returned?: Record<string, unknown>;
}

/** 반환 노드가 자기 함수 호출에 보내는 신호. */
export class ReturnSignal extends Error {
  readonly call: CallRecord;

  constructor(call: CallRecord) {
    super('Return');
    this.name = 'ReturnSignal';
    this.call = call;
  }
}

/** 중단 · 계속 노드가 가장 가까운 루프에 보내는 신호. 루프 밖으로 나가면 오류가 된다. */
export class LoopSignal extends Error {
  readonly jump: 'break' | 'continue';
  readonly nodeId: string;

  constructor(jump: 'break' | 'continue', nodeId: string) {
    super(`${jump === 'break' ? 'Break' : 'Continue'} outside a loop`);
    this.name = 'LoopSignal';
    this.jump = jump;
    this.nodeId = nodeId;
  }
}

/** 루프 밖에 닿은 중단 · 계속을 오류로 바꾼다. */
function jumpError(signal: LoopSignal): GraphRuntimeError {
  return new GraphRuntimeError(signal.message, signal.nodeId, 'jump-outside-loop');
}

/** Try-Catch 가 잡는 오류인가. 멈춤 · 걸음 수 상한 · 루프 신호는 잡지 않는다. */
export function isCatchable(err: unknown): err is Error {
  if (
    !(err instanceof Error) ||
    err instanceof LoopSignal ||
    err instanceof ReturnSignal
  ) {
    return false;
  }
  if (err.message === 'aborted') return false;
  return !(err instanceof GraphRuntimeError && err.code === 'max-steps');
}

/** 노드 · 연결선을 id 와 핀으로 바로 찾는 색인. 한 번 실행할 때 한 번 만든다. */
export interface GraphIndex {
  nodes: Map<string, GraphNode>;
  /** `노드\0실행 출력` → 그 출력에서 나가는 첫 연결선. */
  execOut: Map<string, GraphEdge>;
  /** `노드\0입력` → 그 입력으로 들어오는 첫 연결선. */
  dataIn: Map<string, GraphEdge>;
  list: GraphNode[];
}

const key = (id: string, handle: string | null | undefined) =>
  `${id}\u0000${handle ?? ''}`;

export function indexGraph(nodes: GraphNode[], edges: GraphEdge[]): GraphIndex {
  const byId = new Map<string, GraphNode>();
  for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node);
  const execOut = new Map<string, GraphEdge>();
  const dataIn = new Map<string, GraphEdge>();
  for (const edge of edges) {
    const out = key(edge.source, edge.sourceHandle);
    if (!execOut.has(out)) execOut.set(out, edge);
    const into = key(edge.target, edge.targetHandle);
    if (!dataIn.has(into)) dataIn.set(into, edge);
  }
  return {nodes: byId, execOut, dataIn, list: nodes};
}

/** 한 그래프를 도는 동안의 상태. 노드 출력은 여기에 쌓인다. */
export interface Frame {
  index: GraphIndex;
  outputs: Map<string, Record<string, unknown>>;
  /** 한 번만 · 게이트 · 플립플롭의 상태(노드 id → 값). */
  state: Map<string, unknown>;
  /** 노드가 보는 변수. 함수 안에서는 지역 변수를 먼저 본다. */
  scope: Map<string, unknown>;
  /** 지역 변수(함수 안에서만). */
  locals?: Map<string, unknown>;
  /** 이 프레임이 도는 그래프. */
  graphId: string;
  /** 부른 쪽 프레임과 호출 노드. */
  parent?: Frame;
  callSite?: string;
  /** 호출 깊이. 이벤트 그래프가 0 이다. */
  depth: number;
  /** 이 프레임이 도는 함수와 받은 입력. */
  functionId?: string;
  args?: Record<string, unknown>;
  /** 이 프레임의 함수 호출(반환이 담긴다). */
  call?: CallRecord;
  /** 이 가지의 멈춤 신호(병렬 가지). 비우면 실행 전체의 신호다. */
  signal?: AbortSignal;
  /** 계산 중인 순수 노드(순환 찾기). 가지 · 호출마다 따로다. */
  pure?: Set<string>;
}

/** 함수의 실행 모델. */
export interface FunctionModel {
  fn: GraphFunction;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/**
 * 지역 변수를 먼저 보고 없으면 그래프 변수를 보는 변수 표. 변수 노드는 이것을 `Map` 으로 쓴다(지역 변수와 그래프
 * 변수는 id 로 가린다).
 */
export class ScopeMap extends Map<string, unknown> {
  private readonly locals: Map<string, unknown>;
  private readonly globals: Map<string, unknown>;

  constructor(locals: Map<string, unknown>, globals: Map<string, unknown>) {
    super();
    this.locals = locals;
    this.globals = globals;
  }

  override get(key: string): unknown {
    return this.locals.has(key) ? this.locals.get(key) : this.globals.get(key);
  }

  override has(key: string): boolean {
    return this.locals.has(key) || this.globals.has(key);
  }

  override set(key: string, value: unknown): this {
    if (this.locals.has(key)) this.locals.set(key, value);
    else this.globals.set(key, value);
    return this;
  }
}

/** 구조 노드 처리기. 노드의 실행을 통째로 맡는다. */
export type StructuralHandler = (
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame,
  /** 들어온 실행 입력. */
  via: string
) => Promise<void>;

export interface InterpreterOptions {
  lookup: (kind: string) => NodeDef | undefined;
  host: ResolvedHost;
  hooks?: EngineHooks;
  variables: GraphVariable[];
  /** 진입점이 있는 그래프. 기본 `main`. */
  graphId?: string;
  /** 부를 수 있는 함수. */
  functions?: readonly FunctionModel[];
}

export class Interpreter {
  readonly lookup: (kind: string) => NodeDef | undefined;
  readonly host: ResolvedHost;
  readonly hooks: EngineHooks;
  readonly variables = new Map<string, unknown>();
  readonly logs: ExecutionLogEntry[] = [];
  readonly maxSteps: number;
  readonly maxCallDepth: number;
  readonly signal?: AbortSignal;
  readonly resolver: DefResolver;
  private readonly functionModels = new Map<string, FunctionModel>();
  private readonly functionIndexes = new Map<string, GraphIndex>();
  private readonly graphId: string;
  readonly debug?: DebugController;
  /** 지금 도는 프레임. 기록에 그래프를 붙인다. */
  current?: Frame;
  stepCount = 0;
  private readonly baseContext: ExecutionContext;
  private pool?: WorkerPool;
  private readonly programs = new Map<
    string,
    {programId: number; program: WorkerProgram}
  >();

  constructor(options: InterpreterOptions) {
    this.lookup = options.lookup;
    this.host = options.host;
    this.hooks = options.hooks ?? {};
    this.maxSteps = this.hooks.maxSteps ?? DEFAULT_MAX_STEPS;
    this.maxCallDepth = this.hooks.maxCallDepth ?? DEFAULT_MAX_CALL_DEPTH;
    this.debug = this.hooks.debug;
    this.graphId = options.graphId ?? 'main';
    this.signal = this.hooks.signal;
    const functions = options.functions ?? [];
    for (const model of functions) this.functionModels.set(model.fn.id, model);
    this.resolver = createDefResolver(
      this.lookup,
      functions.map(m => m.fn)
    );
    for (const v of options.variables) this.variables.set(v.id, v.value);
    this.baseContext = {
      variables: this.variables,
      log: (nodeId, message, level) => this.log(nodeId, message, level),
      setExecutingNode: () => {},
      signal: this.signal,
      host: this.host,
    };
  }

  /** 노드의 정의. 함수 노드는 서명으로 만든다. */
  defOf(node: GraphNode, frame: Frame): NodeDef | undefined {
    return this.resolver.def(node, frame.functionId);
  }

  log(
    nodeId: string,
    message: string,
    level: LogLevel = 'info',
    graphId?: string
  ): void {
    const entry: ExecutionLogEntry = {
      nodeId,
      message,
      level,
      timestamp: this.host.now(),
    };
    const where = graphId ?? this.current?.graphId;
    if (where !== undefined) entry.graphId = where;
    this.logs.push(entry);
    this.host.log?.(entry);
    this.hooks.onLog?.(entry);
  }

  checkAbort(frame?: Frame): void {
    if (this.signal?.aborted || frame?.signal?.aborted) throw new Error('aborted');
  }

  /** 프레임이 따르는 멈춤 신호. */
  signalOf(frame?: Frame): AbortSignal | undefined {
    return frame?.signal ?? this.signal;
  }

  /** 실행 출력에 연결선이 있는가. */
  isWired(frame: Frame, nodeId: string, handle: string): boolean {
    return frame.index.execOut.has(key(nodeId, handle));
  }

  countStep(nodeId = '', steps = 1): void {
    this.stepCount += steps;
    if (this.stepCount > this.maxSteps) {
      throw new GraphRuntimeError(
        `Max execution steps exceeded (${this.maxSteps})`,
        nodeId,
        'max-steps'
      );
    }
  }

  /** 실행선을 따라 `nodeId` 부터 돈다. `via` 는 들어온 실행 입력이다. */
  async runFrom(nodeId: string, frame: Frame, via = 'exec'): Promise<void> {
    this.checkAbort(frame);
    this.countStep(nodeId);
    const node = frame.index.nodes.get(nodeId);
    if (!node) return;
    const def = this.defOf(node, frame);
    if (!def) return;
    // 건너뛴 이벤트는 시작하지 않는다.
    if (node.data.skipped && def.isEvent) return;

    this.current = frame;
    if (this.debug) {
      await this.debug.beforeNode(this, node, frame);
      this.current = frame;
    }
    this.hooks.onNodeStart?.(nodeId);
    try {
      if (node.data.skipped) {
        const inputs = await this.resolveInputs(node, def, frame);
        const {outputs, exec} = skippedOutputs(def, inputs);
        mergeOutputs(frame, node.id, outputs);
        this.debug?.afterNode(this, node, frame);
        if (exec) await this.followExec(node.id, exec, frame);
        return;
      }
      const handler = STRUCTURAL.get(def.kind);
      if (handler) {
        this.charge(def);
        await handler(this, node, def, frame, via);
        return;
      }
      const inputs = await this.resolveInputs(node, def, frame);
      const outputs = await this.invoke(node, def, inputs, frame);
      mergeOutputs(frame, node.id, outputs);
      this.debug?.afterNode(this, node, frame);
      for (const port of def.outputs) {
        if (port.type !== 'exec' || !outputs[port.id]) continue;
        await this.followExec(node.id, port.id, frame);
      }
    } finally {
      this.hooks.onNodeEnd?.(nodeId);
    }
  }

  async followExec(sourceId: string, handle: string, frame: Frame): Promise<void> {
    const edge = frame.index.execOut.get(key(sourceId, handle));
    if (!edge) return;
    this.hooks.onEdgeActive?.(edge.id);
    await this.runFrom(edge.target, frame, edge.targetHandle ?? 'exec');
  }

  /** 노드의 입력: 붙은 고정 값 → 이어진 출력(순수 노드는 지금 계산한다) → 핀 기본값. */
  async resolveInputs(
    node: GraphNode,
    def: NodeDef,
    frame: Frame
  ): Promise<Record<string, unknown>> {
    const result: Record<string, unknown> = {...node.data.values};
    for (const port of def.inputs) {
      if (port.type === 'exec') continue;
      const edge = frame.index.dataIn.get(key(node.id, port.id));
      if (edge) {
        const source = frame.index.nodes.get(edge.source);
        const sourceDef = source ? this.defOf(source, frame) : undefined;
        if (!source || !sourceDef) {
          result[port.id] = node.data.values[port.id] ?? port.default;
          continue;
        }
        if (source.data.kind === FUNCTION_ENTRY) {
          result[port.id] = frame.args?.[edge.sourceHandle ?? ''];
          continue;
        }
        const outs = sourceDef.isPure
          ? await this.evaluatePure(source, sourceDef, frame)
          : (frame.outputs.get(source.id) ?? {});
        result[port.id] = outs[edge.sourceHandle ?? ''];
      } else if (result[port.id] === undefined) {
        result[port.id] = port.default;
      }
    }
    return result;
  }

  async evaluatePure(
    node: GraphNode,
    def: NodeDef,
    frame: Frame
  ): Promise<Record<string, unknown>> {
    const pureStack = (frame.pure ??= new Set());
    if (pureStack.has(node.id)) {
      throw new GraphRuntimeError(
        `Cycle detected in pure evaluation at ${node.id}`,
        node.id,
        'pure-cycle'
      );
    }
    pureStack.add(node.id);
    try {
      const inputs = await this.resolveInputs(node, def, frame);
      let outputs: Record<string, unknown>;
      if (node.data.skipped) outputs = skippedOutputs(def, inputs).outputs;
      else if (node.data.kind === FUNCTION_CALL) {
        this.charge(def);
        outputs = await this.callFunction(node, inputs, frame);
      } else outputs = await this.invoke(node, def, inputs, frame);
      mergeOutputs(frame, node.id, outputs);
      this.debug?.afterNode(this, node, frame);
      return outputs;
    } finally {
      pureStack.delete(node.id);
    }
  }

  /** 계량 훅을 부른다. */
  charge(def: NodeDef): void {
    const cost = def.cost ?? 1;
    if (cost > 0) this.host.meter?.(def.kind, cost);
  }

  /**
   * 노드 하나를 계산한다. 실행 위치를 보고, 서버 전용 노드는 서버에 맡긴다. 노드가 던진 오류에는 노드 id 를 붙인다.
   */
  async invoke(
    node: GraphNode,
    def: NodeDef,
    inputs: Record<string, unknown>,
    frame?: Frame
  ): Promise<Record<string, unknown>> {
    const where = def.runtime ?? 'any';
    if (where === 'backend' && this.host.environment !== 'server') {
      if (!this.host.callBackend) {
        throw new GraphRuntimeError(
          `${def.label} (${def.kind}) runs only on a server, and no server is connected`,
          node.id,
          'backend-unavailable'
        );
      }
      return this.host.callBackend({
        kind: def.kind,
        nodeId: node.id,
        inputs,
        signal: this.signalOf(frame),
      });
    }
    if (where === 'frontend' && this.host.environment !== 'browser') {
      throw new GraphRuntimeError(
        `${def.label} (${def.kind}) runs only in a browser`,
        node.id,
        'frontend-only'
      );
    }
    this.charge(def);
    try {
      return await def.compute(inputs, {
        ...this.baseContext,
        log: (nodeId, message, level) =>
          this.log(nodeId, message, level, frame?.graphId),
        variables: frame?.scope ?? this.variables,
        nodeId: node.id,
        signal: this.signalOf(frame),
      });
    } catch (err) {
      if (err instanceof GraphRuntimeError) throw err;
      if (err instanceof NodeFailure) {
        throw new GraphRuntimeError(err.message, node.id, err.code, {cause: err});
      }
      const error = err instanceof Error ? err : new Error(String(err));
      if (error.message === 'aborted') throw error;
      throw new GraphRuntimeError(error.message, node.id, 'node-failed', {cause: err});
    }
  }

  /**
   * 함수를 부른다. 호출마다 새 프레임(입력 · 지역 변수 · 노드 출력 · 상태)을 만든다. 순수 함수는 첫 반환 노드의
   * 입력을 계산하고, 아니면 함수 입력에서 실행해 반환 노드에 닿으면 끝낸다. 반환에 닿지 않고 끝나면 출력은 핀의
   * 기본값이다.
   */
  async callFunction(
    node: GraphNode,
    inputs: Record<string, unknown>,
    frame: Frame
  ): Promise<Record<string, unknown>> {
    const functionId = calledFunctionId(node);
    const fn = this.functionModels.get(functionId)?.fn;
    const args: Record<string, unknown> = {};
    for (const pin of fn?.inputs ?? []) args[pin.id] = inputs[pin.id];
    return this.invokeFunction(functionId, args, frame, node.id);
  }

  /** 부를 수 있는 함수. */
  functionModel(functionId: string): FunctionModel | undefined {
    return this.functionModels.get(functionId);
  }

  /** 함수 id 와 입력(핀 id → 값)으로 함수를 부른다. 출력은 핀 id → 값이다. */
  async invokeFunction(
    functionId: string,
    args: Record<string, unknown>,
    frame: Frame,
    callSite: string
  ): Promise<Record<string, unknown>> {
    const model = this.functionModels.get(functionId);
    if (!model) {
      throw new GraphRuntimeError(
        `Unknown function "${functionId}"`,
        callSite,
        'unknown-function'
      );
    }
    if (frame.depth + 1 > this.maxCallDepth) {
      throw new GraphRuntimeError(
        `Function calls nested deeper than ${this.maxCallDepth}`,
        callSite,
        'call-depth'
      );
    }
    const {fn} = model;
    let index = this.functionIndexes.get(functionId);
    if (!index) {
      index = indexGraph(model.nodes, model.edges);
      this.functionIndexes.set(functionId, index);
    }
    const locals = new Map(fn.variables.map(v => [v.id, v.value]));
    const call: CallRecord = {};
    const child: Frame = {
      index,
      outputs: new Map(),
      state: new Map(),
      scope: new ScopeMap(locals, this.variables),
      locals,
      graphId: fn.graph,
      parent: frame,
      callSite,
      depth: frame.depth + 1,
      functionId,
      args,
      call,
    };
    if (frame.signal) child.signal = frame.signal;
    if (fn.pure) {
      const ret = index.list.find(n => n.data.kind === FUNCTION_RETURN);
      const retDef = ret ? this.defOf(ret, child) : undefined;
      if (ret && retDef) call.returned = await this.resolveInputs(ret, retDef, child);
    } else {
      const entry = index.list.find(n => n.data.kind === FUNCTION_ENTRY);
      try {
        if (entry) await this.runFrom(entry.id, child);
      } catch (err) {
        if (err instanceof LoopSignal) throw jumpError(err);
        if (!(err instanceof ReturnSignal && err.call === call)) throw err;
      }
    }
    const outputs: Record<string, unknown> = {};
    for (const pin of fn.outputs) {
      const value = call.returned?.[pin.id];
      outputs[pin.id] =
        value !== undefined ? value : (pin.default ?? emptyValue(pin.type));
    }
    return outputs;
  }

  /** 함수 하나를 바로 부른다(작업자 스레드). 오류는 던진다. */
  async runFunction(
    functionId: string,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const frame: Frame = {
      index: indexGraph([], []),
      outputs: new Map(),
      state: new Map(),
      scope: this.variables,
      graphId: this.graphId,
      depth: 0,
    };
    try {
      return await this.invokeFunction(functionId, args, frame, '');
    } catch (err) {
      throw err instanceof LoopSignal ? jumpError(err) : err;
    }
  }

  /** 작업자 풀. `host.spawnWorker` 가 있을 때 처음 쓸 때 만든다. 실행이 끝나면 모두 끝낸다. */
  workerPool(): WorkerPool | undefined {
    if (!this.host.spawnWorker) return undefined;
    this.pool ??= new WorkerPool(this.host.spawnWorker);
    return this.pool;
  }

  /** 작업자로 보낼 함수들. 같은 실행에서는 한 번 만든다. */
  workerProgram(functionIds: readonly string[]): {
    programId: number;
    program: WorkerProgram;
  } {
    const key = [...functionIds].sort().join('\u0000');
    let entry = this.programs.get(key);
    if (!entry) {
      const functions = functionIds
        .map(id => this.functionModels.get(id))
        .filter((m): m is FunctionModel => m !== undefined);
      entry = {programId: this.programs.size + 1, program: {functions}};
      this.programs.set(key, entry);
    }
    return entry;
  }

  /** 함수를 작업자 스레드로 보낼 수 있는가. 보낼 수 있으면 보낼 함수 id 들. */
  isolation(functionId: string): Isolation {
    return isolationOf(functionId, this.functionModels, (_kind, fid, node) =>
      this.resolver.def(node, fid)
    );
  }

  /** 진입점들을 차례로 돈다. 오류는 결과에 담는다. */
  async execute(index: GraphIndex, entries: string[]): Promise<EngineResult> {
    const frame: Frame = {
      index,
      outputs: new Map(),
      state: new Map(),
      scope: this.variables,
      graphId: this.graphId,
      depth: 0,
    };
    try {
      for (const entry of entries) await this.runFrom(entry, frame);
    } catch (err) {
      this.pool?.terminate();
      const error =
        err instanceof LoopSignal
          ? jumpError(err)
          : err instanceof Error
            ? err
            : new Error(String(err));
      if (error.message !== 'aborted') {
        this.log(
          error instanceof GraphRuntimeError ? error.nodeId : '',
          error.message,
          'error'
        );
      }
      return this.result(frame, error);
    }
    this.pool?.terminate();
    return this.result(frame);
  }

  private result(frame: Frame, error?: Error): EngineResult {
    const out: EngineResult = {
      logs: this.logs,
      variables: this.variables,
      nodeOutputs: frame.outputs,
      stepCount: this.stepCount,
    };
    if (error) out.error = error;
    return out;
  }
}

export function mergeOutputs(
  frame: Frame,
  nodeId: string,
  outputs: Record<string, unknown>
): void {
  const existing = frame.outputs.get(nodeId);
  frame.outputs.set(nodeId, existing ? {...existing, ...outputs} : {...outputs});
}

export function customEventName(node: GraphNode): string {
  return String(node.data.values.eventName ?? '').trim();
}

/**
 * 루프 본문을 한 번 돈다. 중단이면 false 를 돌려준다. 차례마다 한 걸음을 센다(본문이 비어도 상한에 걸리게).
 */
async function iterate(
  run: Interpreter,
  node: GraphNode,
  frame: Frame
): Promise<boolean> {
  run.checkAbort(frame);
  run.countStep(node.id);
  try {
    await run.followExec(node.id, 'exec-body', frame);
  } catch (err) {
    if (!(err instanceof LoopSignal)) throw err;
    if (err.jump === 'break') return false;
  }
  return true;
}

async function runForLoop(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const inputs = await run.resolveInputs(node, def, frame);
  const first = Math.trunc(Number(inputs.first ?? 0));
  const last = Math.trunc(Number(inputs.last ?? 0));
  for (let i = first; i <= last; i++) {
    mergeOutputs(frame, node.id, {index: i});
    if (!(await iterate(run, node, frame))) break;
  }
  await run.followExec(node.id, 'exec-completed', frame);
}

async function runForEach(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const inputs = await run.resolveInputs(node, def, frame);
  const array = Array.isArray(inputs.array) ? inputs.array : [];
  for (let i = 0; i < array.length; i++) {
    mergeOutputs(frame, node.id, {element: array[i], index: i});
    if (!(await iterate(run, node, frame))) break;
  }
  await run.followExec(node.id, 'exec-completed', frame);
}

async function runWhile(run: Interpreter, node: GraphNode, def: NodeDef, frame: Frame) {
  while ((await run.resolveInputs(node, def, frame)).condition) {
    if (!(await iterate(run, node, frame))) break;
  }
  await run.followExec(node.id, 'exec-completed', frame);
}

async function runDoWhile(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  do {
    if (!(await iterate(run, node, frame))) break;
  } while ((await run.resolveInputs(node, def, frame)).condition);
  await run.followExec(node.id, 'exec-completed', frame);
}

async function runJump(_run: Interpreter, node: GraphNode, def: NodeDef) {
  throw new LoopSignal(def.kind === 'flow/break' ? 'break' : 'continue', node.id);
}

/** 본문에서 난 오류를 잡아 Catch 로 간다. 그 뒤(잡았든 아니든) Completed 로 간다. */
async function runTryCatch(
  run: Interpreter,
  node: GraphNode,
  _def: NodeDef,
  frame: Frame
) {
  try {
    await run.followExec(node.id, 'exec-try', frame);
  } catch (err) {
    if (!isCatchable(err)) throw err;
    const at = err instanceof GraphRuntimeError ? err.nodeId : node.id;
    run.log(at, err.message, 'warn');
    mergeOutputs(frame, node.id, {error: err.message});
    await run.followExec(node.id, 'exec-catch', frame);
  }
  await run.followExec(node.id, 'exec-completed', frame);
}

/** 처음 한 번만 지나간다. `exec-reset` 으로 다시 연다. */
async function runDoOnce(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame,
  via: string
) {
  if (!frame.state.has(node.id)) {
    const inputs = await run.resolveInputs(node, def, frame);
    frame.state.set(node.id, Boolean(inputs.startClosed));
  }
  if (via === 'exec-reset') {
    frame.state.set(node.id, false);
    return;
  }
  if (frame.state.get(node.id)) return;
  frame.state.set(node.id, true);
  await run.followExec(node.id, 'exec', frame);
}

/** 열려 있을 때만 들어온 실행을 지나보낸다. */
async function runGate(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame,
  via: string
) {
  if (!frame.state.has(node.id)) {
    const inputs = await run.resolveInputs(node, def, frame);
    frame.state.set(node.id, !inputs.startClosed);
  }
  const open = frame.state.get(node.id) === true;
  if (via === 'exec-open') frame.state.set(node.id, true);
  else if (via === 'exec-close') frame.state.set(node.id, false);
  else if (via === 'exec-toggle') frame.state.set(node.id, !open);
  else if (open) await run.followExec(node.id, 'exec', frame);
}

/** A 와 B 를 번갈아 간다. 처음은 A 다. */
async function runFlipFlop(
  run: Interpreter,
  node: GraphNode,
  _def: NodeDef,
  frame: Frame
) {
  const isA = frame.state.get(node.id) !== true;
  frame.state.set(node.id, isA);
  mergeOutputs(frame, node.id, {isA});
  await run.followExec(node.id, isA ? 'exec-a' : 'exec-b', frame);
}

/** 바로 한 번 돌고, interval 초씩 기다리며 count 번까지 돈다. 기다림은 멈춤 신호를 따른다. */
async function runTick(run: Interpreter, node: GraphNode, def: NodeDef, frame: Frame) {
  const inputs = await run.resolveInputs(node, def, frame);
  const wanted = Math.trunc(Number(inputs.count ?? 0));
  const count = Number.isFinite(wanted)
    ? Math.max(0, Math.min(TICK_MAX_COUNT, wanted))
    : 0;
  const seconds = Number(inputs.interval ?? 0);
  const ms = Number.isFinite(seconds) ? Math.max(0, seconds) * 1000 : 0;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      await run.host.sleep(ms, run.signalOf(frame));
      run.countStep(node.id);
    }
    run.checkAbort(frame);
    mergeOutputs(frame, node.id, {exec: true, tick: i});
    await run.followExec(node.id, 'exec', frame);
  }
}

async function runSequence(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  for (const port of def.outputs) {
    if (port.type !== 'exec') continue;
    run.checkAbort(frame);
    await run.followExec(node.id, port.id, frame);
  }
}

/**
 * 이름으로 커스텀 이벤트를 찾아 그 자리에서 실행한다(동기 호출). payload 는 런타임 변수에 잠깐 얹었다가 호출이
 * 끝나면 되돌린다 — 중첩 호출이 서로의 payload 를 덮어쓰지 않게 하기 위해서다.
 */
async function runCall(run: Interpreter, node: GraphNode, def: NodeDef, frame: Frame) {
  const inputs = await run.resolveInputs(node, def, frame);
  const eventName = String(inputs.eventName ?? '').trim();
  const target = eventName
    ? frame.index.list.find(
        n => n.data.kind === 'event/custom' && customEventName(n) === eventName
      )
    : undefined;
  if (!eventName) {
    run.log(node.id, 'Call Event: no event selected');
  } else if (!target) {
    run.log(node.id, `Call Event: no custom event named "${eventName}"`);
  } else {
    const previous = run.variables.get(EVENT_PAYLOAD_VARIABLE);
    run.variables.set(EVENT_PAYLOAD_VARIABLE, inputs.payload);
    try {
      await run.runFrom(target.id, frame);
    } catch (err) {
      // 중단 · 계속은 호출을 넘지 않는다.
      throw err instanceof LoopSignal ? jumpError(err) : err;
    } finally {
      run.variables.set(EVENT_PAYLOAD_VARIABLE, previous);
    }
  }
  mergeOutputs(frame, node.id, {exec: true});
  await run.followExec(node.id, 'exec', frame);
}

/** 본문을 돌고 걸린 시간(ms, `host.now`)을 기록한 뒤 Completed 로 간다. */
async function runMeasure(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const inputs = await run.resolveInputs(node, def, frame);
  const start = run.host.now();
  await run.followExec(node.id, 'exec-body', frame);
  const ms = run.host.now() - start;
  mergeOutputs(frame, node.id, {ms});
  const label = String(inputs.label ?? '').trim() || 'Timer';
  run.log(node.id, `${label}: ${ms} ms`, 'info', frame.graphId);
  await run.followExec(node.id, 'exec-completed', frame);
}

/** 함수 호출(실행 핀이 있는 것). 순수 함수 호출은 `evaluatePure` 가 맡는다. */
async function runFunctionCall(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const inputs = await run.resolveInputs(node, def, frame);
  mergeOutputs(frame, node.id, await run.callFunction(node, inputs, frame));
  await run.followExec(node.id, 'exec', frame);
}

/** 함수 입력: 받은 입력을 출력으로 내고 실행을 잇는다. */
async function runFunctionEntry(
  run: Interpreter,
  node: GraphNode,
  _def: NodeDef,
  frame: Frame
) {
  mergeOutputs(frame, node.id, {...frame.args});
  await run.followExec(node.id, 'exec', frame);
}

/** 반환: 입력을 이 프레임의 출력으로 두고 함수를 끝낸다. */
async function runFunctionReturn(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  if (frame.functionId === undefined) {
    throw new GraphRuntimeError(
      'Return outside a function',
      node.id,
      'return-outside-function'
    );
  }
  const call = frame.call ?? {};
  call.returned = await run.resolveInputs(node, def, frame);
  throw new ReturnSignal(call);
}

/** 병렬 맵이 한 번에 돌리는 수의 상한. */
export const PARALLEL_MAX_CONCURRENCY = 64;

/**
 * 가지들을 함께 돌린다. 가지마다 바깥 신호를 따르는 멈춤 신호와 따로 쓰는 순수 계산 자리를 준다. 한 가지가 실패하면
 * 나머지를 멈추고, 모두 끝난 뒤 그 오류를 올린다. `settle` 이 참을 돌려주면(먼저 끝난 것) 나머지를 멈추고 끝난 것으로
 * 본다. 걸음 수 상한은 실행 전체에 하나다.
 */
export async function runTogether(
  run: Interpreter,
  frame: Frame,
  tasks: readonly ((branch: Frame) => Promise<void>)[],
  settle?: (index: number) => boolean
): Promise<void> {
  const controller = new AbortController();
  const outer = run.signalOf(frame);
  const onAbort = () => controller.abort();
  if (outer?.aborted) controller.abort();
  outer?.addEventListener('abort', onAbort, {once: true});
  let failure: unknown;
  let failed = false;
  let settled = false;
  try {
    await Promise.all(
      tasks.map((task, index) =>
        task({...frame, signal: controller.signal, pure: new Set()}).then(
          () => {
            if (!settled && !failed && settle?.(index)) {
              settled = true;
              controller.abort();
            }
          },
          (err: unknown) => {
            // 멈춘 가지의 'aborted' 는 오류가 아니다(실패 · 먼저 끝난 것 · 바깥 멈춤 때문이다).
            if (settled || failed || outer?.aborted) return;
            failed = true;
            failure = err;
            controller.abort();
          }
        )
      )
    );
  } finally {
    outer?.removeEventListener('abort', onAbort);
  }
  if (failed) throw failure;
  if (outer?.aborted) throw new Error('aborted');
}

/** 이어진 가지 출력(`exec-branch0` …). */
function branchPorts(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
): string[] {
  return def.outputs
    .filter(p => p.type === 'exec' && p.id.startsWith('exec-branch'))
    .map(p => p.id)
    .filter(id => run.isWired(frame, node.id, id));
}

/** 병렬 분기: 이어진 가지를 모두 함께 돌리고 모두 끝나면 Completed 로 간다. */
async function runParallelBranches(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const ports = branchPorts(run, node, def, frame);
  await runTogether(
    run,
    frame,
    ports.map(port => branch => run.followExec(node.id, port, branch))
  );
  await run.followExec(node.id, 'exec-completed', frame);
}

/** 먼저 끝난 것: 가장 먼저 끝난 가지의 번호를 `winner` 로 내고 나머지를 멈춘 뒤 Completed 로 간다. */
async function runParallelRace(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const ports = branchPorts(run, node, def, frame);
  let winner = -1;
  await runTogether(
    run,
    frame,
    ports.map(port => branch => run.followExec(node.id, port, branch)),
    index => {
      winner = Number(ports[index].replace('exec-branch', ''));
      return true;
    }
  );
  mergeOutputs(frame, node.id, {winner});
  await run.followExec(node.id, 'exec-completed', frame);
}

/**
 * 병렬 맵: 배열의 요소마다 함수를 부른다. 함수의 첫 입력에 요소, 둘째 입력에 차례를 준다. 결과는 처음 순서대로
 * 모은다(출력이 하나면 그 값, 여럿이면 핀 이름 → 값). 한 번에 `concurrency` 개까지 돈다.
 */
async function runParallelMap(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  const inputs = await run.resolveInputs(node, def, frame);
  const functionId = calledFunctionId(node);
  const model = run.functionModel(functionId);
  if (!model) {
    throw new GraphRuntimeError(
      `Unknown function "${functionId}"`,
      node.id,
      'unknown-function'
    );
  }
  const items = Array.isArray(inputs.array) ? inputs.array : [];
  const limit = parallelLimit(inputs.concurrency);
  const {fn} = model;
  const results: unknown[] = new Array<unknown>(items.length);
  const argsOf = (i: number) => {
    const args: Record<string, unknown> = {};
    if (fn.inputs[0]) args[fn.inputs[0].id] = items[i];
    if (fn.inputs[1]) args[fn.inputs[1].id] = i;
    return args;
  };
  const collect = (i: number, outputs: Record<string, unknown>) => {
    results[i] =
      fn.outputs.length === 1
        ? outputs[fn.outputs[0].id]
        : Object.fromEntries(fn.outputs.map(p => [p.name, outputs[p.id]]));
  };
  let next = 0;
  const report = (
    lane: number,
    lanes: number,
    item: number,
    mode: ParallelProgress['mode'],
    state: ParallelProgress['state']
  ) =>
    run.hooks.onParallel?.({
      nodeId: node.id,
      graphId: frame.graphId,
      mode,
      lane,
      lanes,
      item,
      total: items.length,
      state,
    });
  if (node.data.values.mode === 'thread') {
    const why = threadBlocker(run, functionId, items);
    if (why) {
      run.log(
        node.id,
        `Running concurrently instead of on threads: ${why}`,
        'warn',
        frame.graphId
      );
    } else {
      const pool = run.workerPool() as WorkerPool;
      const isolation = run.isolation(functionId) as {functionIds: string[]};
      const {programId, program} = run.workerProgram(isolation.functionIds);
      const lanes = Math.min(limit, items.length);
      const thread = async (branch: Frame, lane: number) => {
        while (next < items.length) {
          run.checkAbort(branch);
          const i = next++;
          const progress = (state: ParallelProgress['state']) =>
            report(lane, lanes, i, 'thread', state);
          progress('start');
          try {
            const result = await pool.run({
              programId,
              program,
              functionId,
              args: argsOf(i),
              maxSteps: Math.max(0, run.maxSteps - run.stepCount),
              maxCallDepth: Math.max(0, run.maxCallDepth - branch.depth),
              signal: run.signalOf(branch),
              onLog: entry =>
                run.log(entry.nodeId, entry.message, entry.level, entry.graphId),
              onMeter: (kind, cost) => run.host.meter?.(kind, cost),
            });
            run.countStep(node.id, result.steps);
            if (!isPortable(result.outputs)) {
              throw new GraphRuntimeError(
                'A worker returned a value that cannot be copied',
                node.id,
                'worker-failed'
              );
            }
            collect(i, result.outputs);
            progress('done');
          } catch (err) {
            progress('error');
            if (!(err instanceof WorkerTaskError)) {
              if (err instanceof Error && err.message === 'aborted') throw err;
              throw new GraphRuntimeError(
                err instanceof Error ? err.message : String(err),
                node.id,
                'worker-failed',
                {cause: err}
              );
            }
            run.countStep(
              node.id,
              Math.max(0, Math.min(err.steps, run.maxSteps - run.stepCount))
            );
            throw new GraphRuntimeError(
              err.error.message,
              err.error.nodeId || node.id,
              err.error.code,
              {
                cause: err,
              }
            );
          }
        }
      };
      await runTogether(
        run,
        frame,
        Array.from(
          {length: lanes},
          (_, lane) => (branch: Frame) => thread(branch, lane)
        )
      );
      mergeOutputs(frame, node.id, {results});
      run.debug?.afterNode(run, node, frame);
      await run.followExec(node.id, 'exec', frame);
      return;
    }
  }
  const lanes = Math.min(limit, items.length);
  const worker = async (branch: Frame, lane: number) => {
    while (next < items.length) {
      run.checkAbort(branch);
      const i = next++;
      report(lane, lanes, i, 'concurrent', 'start');
      try {
        collect(i, await run.invokeFunction(functionId, argsOf(i), branch, node.id));
      } catch (err) {
        report(lane, lanes, i, 'concurrent', 'error');
        throw err;
      }
      report(lane, lanes, i, 'concurrent', 'done');
    }
  };
  await runTogether(
    run,
    frame,
    Array.from({length: lanes}, (_, lane) => (branch: Frame) => worker(branch, lane))
  );
  mergeOutputs(frame, node.id, {results});
  run.debug?.afterNode(run, node, frame);
  await run.followExec(node.id, 'exec', frame);
}

/** 병렬 맵을 작업자 스레드로 돌릴 수 없는 까닭. 돌릴 수 있으면 null. */
function threadBlocker(
  run: Interpreter,
  functionId: string,
  items: unknown[]
): string | null {
  if (!run.host.spawnWorker) return 'the host has no spawnWorker';
  if (run.debug && !run.debug.allowsThreads?.())
    return 'debugging runs on the main thread';
  const isolation = run.isolation(functionId);
  if (!isolation.ok) {
    const where = isolation.nodeId
      ? ` (${isolation.functionId}/${isolation.nodeId})`
      : '';
    return `${ISOLATION_TEXT[isolation.reason]}${where}`;
  }
  if (!isPortable(items)) return 'the items cannot be copied to a worker';
  return null;
}

const ISOLATION_TEXT: Record<IsolationReason, string> = {
  'unknown-function': 'a called function does not exist',
  'graph-variable': 'the function uses a graph variable',
  runtime: 'the function uses a node that runs only in a browser or on a server',
  host: 'the function uses a node that needs the host',
  event: 'the function uses an event',
  'unknown-node': 'the function uses an unknown node',
};

/** 병렬 맵의 동시 수: 1 ~ `PARALLEL_MAX_CONCURRENCY`, 기본 4. */
export function parallelLimit(value: unknown): number {
  const wanted = Math.trunc(Number(value ?? 4));
  return Number.isFinite(wanted)
    ? Math.max(1, Math.min(PARALLEL_MAX_CONCURRENCY, wanted))
    : 4;
}

/** 실행을 엔진이 맡는 구조 노드. 목록은 `core/control.ts` 의 표(`STRUCTURAL_KINDS`)와 같다. */
export const STRUCTURAL = new Map<string, StructuralHandler>([
  ['flow/for-loop', runForLoop],
  ['flow/for-each', runForEach],
  ['flow/while', runWhile],
  ['flow/do-while', runDoWhile],
  ['flow/sequence', runSequence],
  ['flow/break', runJump],
  ['flow/continue', runJump],
  ['flow/try-catch', runTryCatch],
  ['flow/do-once', runDoOnce],
  ['flow/gate', runGate],
  ['flow/flip-flop', runFlipFlop],
  ['event/call', runCall],
  ['debug/timer', runMeasure],
  ['parallel/branches', runParallelBranches],
  ['parallel/race', runParallelRace],
  ['parallel/map', runParallelMap],
  [FUNCTION_CALL, runFunctionCall],
  [FUNCTION_ENTRY, runFunctionEntry],
  [FUNCTION_RETURN, runFunctionReturn],
  ['event/tick', runTick],
]);

/** 표에 없는 kind 를 처리기에 넣지 않았는가(시험이 본다). */
export function structuralMatchesTable(): boolean {
  return [...STRUCTURAL.keys()].every(
    kind => CONTROL_FLOW_BY_KIND.get(kind)?.structural
  );
}
