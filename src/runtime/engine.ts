import type {GraphDocument, GraphDocumentV1, GraphVariable} from '@/core/document';
import type {GraphEdge, GraphNode} from '@/core/graph';
import {resolveHost, type ResolvedHost, type RuntimeHost} from '@/core/host';
import {validateDocument, validateGraph, type GraphIssue} from '@/core/issues';
import {
  createNodeRegistry,
  lookupOf,
  type NodeLookup,
  type NodeRegistry,
} from '@/core/registry';
import type {NodeDef} from '@/core/schema';
import {
  deserializeBody,
  deserializeGraph,
  normalizeDocument,
} from '@/core/serialization';
import {
  indexGraph,
  Interpreter,
  type EngineHooks,
  type EngineResult,
  type FunctionModel,
} from '@/runtime/interpreter';

export {
  customEventName,
  GraphRuntimeError,
  DEFAULT_MAX_STEPS,
  LoopSignal,
  ReturnSignal,
} from '@/runtime/interpreter';
export type {
  DebugController,
  EngineHooks,
  EngineResult,
  FunctionModel,
  ParallelProgress,
} from '@/runtime/interpreter';

export function findEventEntries<N extends GraphNode>(
  nodes: N[],
  getDef: (kind: string) => NodeDef | undefined
): N[] {
  return nodes.filter(n => getDef(n.data.kind)?.isEvent === true);
}

/** ▶ 를 눌렀을 때 실행되는 진입점: 시작 이벤트를 모두 차례로, 그 뒤 틱 이벤트를 차례로 돈다. */
export function findDefaultEntries<N extends GraphNode>(nodes: N[]): N[] {
  return [
    ...nodes.filter(n => n.data.kind === 'event/on-start'),
    ...nodes.filter(n => n.data.kind === 'event/tick'),
  ];
}

export function findCustomEvents<N extends GraphNode>(nodes: N[]): N[] {
  return nodes.filter(n => n.data.kind === 'event/custom');
}

/**
 * 옛 실행 API. `createRuntime` 위의 얇은 층이다. 노드는 `getDef` 함수나 등록부로, 호스트는 두 번째 인자로 받는다.
 */
export class GraphEngine {
  private readonly lookup: (kind: string) => NodeDef | undefined;
  private readonly host: ResolvedHost;

  constructor(nodes: NodeLookup, host: RuntimeHost = {}) {
    this.lookup = lookupOf(nodes);
    this.host = resolveHost(host);
  }

  execute(
    nodes: GraphNode[],
    edges: GraphEdge[],
    variables: GraphVariable[],
    entry: string | string[],
    hooks: EngineHooks = {},
    functions: readonly FunctionModel[] = []
  ): Promise<EngineResult> {
    const interpreter = new Interpreter({
      lookup: this.lookup,
      host: this.host,
      hooks,
      variables,
      functions,
    });
    return interpreter.execute(
      indexGraph(nodes, edges),
      Array.isArray(entry) ? entry : [entry]
    );
  }
}

/** 실행할 그래프: 실행 모델(노드 · 연결선 · 변수)이나 저장 형식의 문서(버전 1 · 2). */
export type RunnableGraph = RunnableModel | GraphDocument | GraphDocumentV1;

/** 실행 모델: 이벤트 그래프의 노드 · 연결선과 변수, 부를 수 있는 함수. */
export interface RunnableModel {
  nodes: GraphNode[];
  edges: GraphEdge[];
  variables: GraphVariable[];
  functions?: readonly FunctionModel[];
}

export interface RunOptions extends EngineHooks {
  /** 시작할 노드. 비우면 모든 '시작 이벤트' 를 차례로 돈다. */
  entry?: string | string[];
}

export interface RunResult extends EngineResult {
  /** 실행 전에 찾은 문제. 오류가 있으면 실행하지 않고 `error` 를 채운다. */
  issues: GraphIssue[];
}

export interface RuntimeOptions {
  /** 쓸 노드(`[...baseNodes, myNode]`). `registry` 와 함께 주면 `registry` 를 쓴다. */
  nodes?: readonly NodeDef[];
  registry?: NodeRegistry;
  host?: RuntimeHost;
}

export interface GraphRuntime {
  readonly registry: NodeRegistry;
  readonly host: ResolvedHost;
  /** 실행 전에 문제를 찾는다. */
  validate(graph: RunnableGraph): GraphIssue[];
  run(graph: RunnableGraph, options?: RunOptions): Promise<RunResult>;
}

/** 문서의 함수를 실행 모델로 읽는다. 본문 그래프가 없는 함수는 빈 본문이다. */
export function functionModels(
  doc: GraphDocument,
  getDef: (kind: string) => NodeDef | undefined
): FunctionModel[] {
  return doc.functions.map(fn => {
    const body = doc.graphs.find(g => g.id === fn.graph) ?? {nodes: [], edges: []};
    return {fn, ...deserializeBody(body, getDef)};
  });
}

function toModel(graph: RunnableGraph, registry: NodeRegistry): RunnableModel {
  if (!('version' in graph)) return graph;
  const getDef = (kind: string) => registry.get(kind);
  const doc = normalizeDocument(graph);
  return {...deserializeGraph(doc, getDef), functions: functionModels(doc, getDef)};
}

/**
 * 그래프를 실행하는 쪽을 만든다(docs/guides/custom-nodes.md). 브라우저 · 작업자 · 서버에서 같다. 바깥 세상은
 * `host` 로만 만진다.
 */
export function createRuntime(options: RuntimeOptions): GraphRuntime {
  const registry = options.registry ?? createNodeRegistry(options.nodes ?? []);
  const host = resolveHost(options.host);
  const validate = (graph: RunnableGraph) =>
    'version' in graph
      ? validateDocument(graph, {nodes: registry, host})
      : validateGraph(graph, {
          nodes: registry,
          host,
          functions: graph.functions?.map(f => f.fn),
        });
  return {
    registry,
    host,
    validate,
    async run(graph, runOptions = {}) {
      const model = toModel(graph, registry);
      const issues = validate(graph);
      const entries =
        runOptions.entry === undefined
          ? findDefaultEntries(model.nodes).map(n => n.id)
          : Array.isArray(runOptions.entry)
            ? runOptions.entry
            : [runOptions.entry];
      const blocking = issues.filter(
        i => i.severity === 'error' && i.code !== 'unknown-node'
      );
      if (blocking.length > 0) {
        return {
          logs: [],
          variables: new Map(model.variables.map(v => [v.id, v.value])),
          nodeOutputs: new Map(),
          stepCount: 0,
          error: new Error(blocking.map(i => i.message).join('\n')),
          issues,
        };
      }
      const interpreter = new Interpreter({
        lookup: kind => registry.get(kind),
        host,
        hooks: runOptions,
        variables: model.variables,
        functions: model.functions,
      });
      const result = await interpreter.execute(
        indexGraph(model.nodes, model.edges),
        entries
      );
      return {...result, issues};
    },
  };
}
