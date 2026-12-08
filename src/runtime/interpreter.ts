import type {GraphVariable} from '@/core/document';
import type {ExecutionLogEntry, GraphEdge, GraphNode} from '@/core/graph';
import type {ResolvedHost} from '@/core/host';
import {EVENT_PAYLOAD_VARIABLE} from '@/core/schema';
import type {ExecutionContext, LogLevel, NodeDef} from '@/core/schema';

/**
 * 그래프를 따라가며 실행하는 인터프리터. 실행선을 따라 노드를 하나씩 돌리고, 값 입력은 이어진 순수 노드를 그때그때
 * 계산한다. 반복 · 시퀀스 · 이벤트 호출 같은 구조 노드는 `STRUCTURAL` 의 처리기가 맡는다.
 */

export interface EngineHooks {
  signal?: AbortSignal;
  maxSteps?: number;
  onNodeStart?: (nodeId: string) => void;
  onNodeEnd?: (nodeId: string) => void;
  onEdgeActive?: (edgeId: string) => void;
  onLog?: (entry: ExecutionLogEntry) => void;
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
}

/** 구조 노드 처리기. 노드의 실행을 통째로 맡는다. */
export type StructuralHandler = (
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) => Promise<void>;

export interface InterpreterOptions {
  lookup: (kind: string) => NodeDef | undefined;
  host: ResolvedHost;
  hooks?: EngineHooks;
  variables: GraphVariable[];
}

export class Interpreter {
  readonly lookup: (kind: string) => NodeDef | undefined;
  readonly host: ResolvedHost;
  readonly hooks: EngineHooks;
  readonly variables = new Map<string, unknown>();
  readonly logs: ExecutionLogEntry[] = [];
  readonly maxSteps: number;
  readonly signal?: AbortSignal;
  stepCount = 0;
  private readonly pureStack = new Set<string>();
  private readonly baseContext: ExecutionContext;

  constructor(options: InterpreterOptions) {
    this.lookup = options.lookup;
    this.host = options.host;
    this.hooks = options.hooks ?? {};
    this.maxSteps = this.hooks.maxSteps ?? DEFAULT_MAX_STEPS;
    this.signal = this.hooks.signal;
    for (const v of options.variables) this.variables.set(v.id, v.value);
    this.baseContext = {
      variables: this.variables,
      log: (nodeId, message, level) => this.log(nodeId, message, level),
      setExecutingNode: () => {},
      signal: this.signal,
      host: this.host,
    };
  }

  log(nodeId: string, message: string, level: LogLevel = 'info'): void {
    const entry: ExecutionLogEntry = {
      nodeId,
      message,
      level,
      timestamp: this.host.now(),
    };
    this.logs.push(entry);
    this.host.log?.(entry);
    this.hooks.onLog?.(entry);
  }

  checkAbort(): void {
    if (this.signal?.aborted) throw new Error('aborted');
  }

  countStep(): void {
    this.stepCount++;
    if (this.stepCount > this.maxSteps) {
      throw new Error(`Max execution steps exceeded (${this.maxSteps})`);
    }
  }

  /** 실행선을 따라 `nodeId` 부터 돈다. */
  async runFrom(nodeId: string, frame: Frame): Promise<void> {
    this.checkAbort();
    this.countStep();
    const node = frame.index.nodes.get(nodeId);
    if (!node) return;
    const def = this.lookup(node.data.kind);
    if (!def) return;

    this.hooks.onNodeStart?.(nodeId);
    try {
      const handler = STRUCTURAL.get(def.kind);
      if (handler) {
        this.charge(def);
        await handler(this, node, def, frame);
        return;
      }
      const inputs = await this.resolveInputs(node, def, frame);
      const outputs = await this.invoke(node, def, inputs);
      mergeOutputs(frame, node.id, outputs);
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
    await this.runFrom(edge.target, frame);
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
        const sourceDef = source ? this.lookup(source.data.kind) : undefined;
        if (!source || !sourceDef) {
          result[port.id] = node.data.values[port.id] ?? port.default;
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
    if (this.pureStack.has(node.id)) {
      throw new GraphRuntimeError(
        `Cycle detected in pure evaluation at ${node.id}`,
        node.id,
        'pure-cycle'
      );
    }
    this.pureStack.add(node.id);
    try {
      const inputs = await this.resolveInputs(node, def, frame);
      const outputs = await this.invoke(node, def, inputs);
      mergeOutputs(frame, node.id, outputs);
      return outputs;
    } finally {
      this.pureStack.delete(node.id);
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
    inputs: Record<string, unknown>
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
        signal: this.signal,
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
      return await def.compute(inputs, {...this.baseContext, nodeId: node.id});
    } catch (err) {
      if (err instanceof GraphRuntimeError) throw err;
      const error = err instanceof Error ? err : new Error(String(err));
      if (error.message === 'aborted') throw error;
      throw new GraphRuntimeError(error.message, node.id, 'node-failed', {cause: err});
    }
  }

  /** 진입점들을 차례로 돈다. 오류는 결과에 담는다. */
  async execute(index: GraphIndex, entries: string[]): Promise<EngineResult> {
    const frame: Frame = {index, outputs: new Map()};
    try {
      for (const entry of entries) await this.runFrom(entry, frame);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (error.message !== 'aborted') {
        this.log(
          error instanceof GraphRuntimeError ? error.nodeId : '',
          error.message,
          'error'
        );
      }
      return this.result(frame, error);
    }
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
    run.checkAbort();
    mergeOutputs(frame, node.id, {index: i});
    await run.followExec(node.id, 'exec-body', frame);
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
    run.checkAbort();
    mergeOutputs(frame, node.id, {element: array[i], index: i});
    await run.followExec(node.id, 'exec-body', frame);
  }
  await run.followExec(node.id, 'exec-completed', frame);
}

async function runWhile(run: Interpreter, node: GraphNode, def: NodeDef, frame: Frame) {
  while (true) {
    run.checkAbort();
    if (run.stepCount > run.maxSteps) {
      throw new Error(`Max execution steps exceeded (${run.maxSteps})`);
    }
    const inputs = await run.resolveInputs(node, def, frame);
    if (!inputs.condition) break;
    await run.followExec(node.id, 'exec-body', frame);
  }
  await run.followExec(node.id, 'exec-completed', frame);
}

async function runSequence(
  run: Interpreter,
  node: GraphNode,
  def: NodeDef,
  frame: Frame
) {
  for (const port of def.outputs) {
    if (port.type !== 'exec') continue;
    run.checkAbort();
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
    } finally {
      run.variables.set(EVENT_PAYLOAD_VARIABLE, previous);
    }
  }
  mergeOutputs(frame, node.id, {exec: true});
  await run.followExec(node.id, 'exec', frame);
}

/** 실행을 엔진이 맡는 구조 노드. */
export const STRUCTURAL = new Map<string, StructuralHandler>([
  ['flow/for-loop', runForLoop],
  ['flow/for-each', runForEach],
  ['flow/while', runWhile],
  ['flow/sequence', runSequence],
  ['event/call', runCall],
]);
