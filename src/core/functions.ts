import {
  DEFAULT_VIEWPORT,
  GRAPH_MAX_FUNCTIONS,
  type FunctionPin,
  type GraphBody,
  type GraphDocument,
  type GraphFunction,
  type GraphPortType,
  type SerializedEdge,
  type SerializedNode,
} from '@/core/document';
import type {NodeDef, PortDef} from '@/core/schema';

/**
 * 함수(docs/guides/document-format.md 의 "함수"). 함수 호출 · 함수 입력 · 반환 노드의 핀은 문서의 함수 서명에서
 * 나온다 — 노드 정의는 핀이 없는 자리표시이고, 실제 정의는 `createDefResolver` 가 서명으로 만든다. 서명 고치기와
 * 함수로 묶기도 여기 있다. 모두 문서를 고치지 않고 새 문서를 돌려준다.
 */

export const FUNCTION_CALL = 'fn/call';
export const FUNCTION_ENTRY = 'fn/entry';
export const FUNCTION_RETURN = 'fn/return';
export const FUNCTION_KINDS: ReadonlySet<string> = new Set([
  FUNCTION_CALL,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
]);

/** 함수 호출 깊이의 기본 상한. 재귀가 이보다 깊으면 `call-depth` 오류다. */
export const DEFAULT_MAX_CALL_DEPTH = 256;

export const FUNCTION_CATEGORY = 'Functions';
export const FUNCTION_COLOR = '#0EA5E9';

const EXEC: PortDef = {id: 'exec', label: '', type: 'exec'};

function pinPorts(pins: readonly FunctionPin[]): PortDef[] {
  return pins.map(p => ({
    id: p.id,
    label: p.name,
    type: p.type,
    ...(p.default !== undefined ? {default: p.default} : {}),
  }));
}

function notDirect(): never {
  throw new Error('Function nodes run inside the interpreter');
}

/** 서명에서 함수 노드의 정의를 만든다. */
export function functionNodeDef(
  fn: GraphFunction,
  kind: typeof FUNCTION_CALL | typeof FUNCTION_ENTRY | typeof FUNCTION_RETURN
): NodeDef {
  const exec = fn.pure ? [] : [EXEC];
  const base = {
    kind,
    category: fn.category || FUNCTION_CATEGORY,
    color: fn.color || FUNCTION_COLOR,
    description: fn.description,
    isEvent: false,
    compute: notDirect,
  };
  switch (kind) {
    case FUNCTION_CALL:
      return {
        ...base,
        label: fn.name,
        inputs: [...exec, ...pinPorts(fn.inputs)],
        outputs: [...exec, ...pinPorts(fn.outputs)],
        isPure: fn.pure,
        ...(fn.pure ? {shape: 'pure' as const} : {}),
      };
    case FUNCTION_ENTRY:
      return {
        ...base,
        label: 'Function Entry',
        inputs: [],
        outputs: [...exec, ...pinPorts(fn.inputs)],
        isPure: fn.pure,
        shape: 'event',
      };
    default:
      return {
        ...base,
        label: 'Return',
        inputs: [...exec, ...pinPorts(fn.outputs)],
        outputs: [],
        isPure: false,
      };
  }
}

interface NodeLike {
  kind?: string;
  data?: {kind?: string; values?: unknown};
}

export function kindOfNode(node: NodeLike): string {
  return node.kind ?? node.data?.kind ?? '';
}

/** 함수 호출 노드가 부르는 함수 id. */
export function calledFunctionId(node: NodeLike): string {
  const values = node.data?.values as Record<string, unknown> | undefined;
  return typeof values?.functionId === 'string' ? values.functionId : '';
}

export interface DefResolver {
  readonly functions: ReadonlyMap<string, GraphFunction>;
  /**
   * 노드의 정의. 함수 노드는 서명으로 만든다(호출은 부르는 함수, 입력 · 반환은 `functionId` 의 함수). 함수를 찾지
   * 못하면 핀 없는 자리표시 정의다.
   */
  def(node: NodeLike, functionId?: string): NodeDef | undefined;
}

export function createDefResolver(
  lookup: (kind: string) => NodeDef | undefined,
  functions: readonly GraphFunction[] = []
): DefResolver {
  const byId = new Map(functions.map(f => [f.id, f]));
  const cache = new Map<string, NodeDef>();
  const build = (fn: GraphFunction, kind: string) => {
    const key = `${fn.id}\u0000${kind}`;
    let def = cache.get(key);
    if (!def) {
      def = functionNodeDef(fn, kind as typeof FUNCTION_CALL);
      cache.set(key, def);
    }
    return def;
  };
  return {
    functions: byId,
    def(node, functionId) {
      const kind = kindOfNode(node);
      if (!FUNCTION_KINDS.has(kind)) return lookup(kind);
      const fn = byId.get(
        kind === FUNCTION_CALL ? calledFunctionId(node) : (functionId ?? '')
      );
      return fn ? build(fn, kind) : lookup(kind);
    },
  };
}

/** 핀 타입끼리 바로 이을 수 있는가(변환 노드 없이). */
export function typesFit(from: GraphPortType, to: GraphPortType): boolean {
  if (from === 'exec' || to === 'exec') return from === to;
  return (
    from === to ||
    from === 'any' ||
    to === 'any' ||
    (from === 'integer' && to === 'float')
  );
}

/** 서명 핀 id 로 쓸 수 있는가: 비지 않고 `exec` 로 시작하지 않으며 겹치지 않는다. */
export function pinIdsValid(pins: readonly FunctionPin[]): boolean {
  const ids = pins.map(p => p.id);
  return (
    new Set(ids).size === ids.length &&
    ids.every(id => id.length > 0 && !id.startsWith('exec'))
  );
}

function withoutParent(node: SerializedNode): SerializedNode {
  const copy = {...node};
  delete copy.parentId;
  return copy;
}

function uniqueId(prefix: string, taken: ReadonlySet<string>): string {
  for (let i = 1; ; i++) {
    const id = `${prefix}${i}`;
    if (!taken.has(id)) return id;
  }
}

function uniqueName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
}

function graphIds(doc: GraphDocument): Set<string> {
  return new Set([...doc.graphs.map(g => g.id), ...doc.functions.map(f => f.id)]);
}

function nodeIds(doc: GraphDocument): Set<string> {
  return new Set(doc.graphs.flatMap(g => g.nodes.map(n => n.id)));
}

function edgeIds(doc: GraphDocument): Set<string> {
  return new Set(doc.graphs.flatMap(g => g.edges.map(e => e.id)));
}

export interface NewFunction {
  name: string;
  description?: string;
  inputs?: FunctionPin[];
  outputs?: FunctionPin[];
  pure?: boolean;
}

/** 빈 함수를 더한다. 본문에는 함수 입력과 반환(순수가 아니면 실행선으로 이은 것)이 있다. */
export function createFunction(
  doc: GraphDocument,
  spec: NewFunction
): {doc: GraphDocument; functionId: string} {
  if (doc.functions.length >= GRAPH_MAX_FUNCTIONS)
    throw new Error('Too many functions');
  const taken = graphIds(doc);
  const id = uniqueId('fn_', taken);
  const nodes = nodeIds(doc);
  const entryId = uniqueId(`${id}_in`, nodes);
  const returnId = uniqueId(`${id}_out`, nodes);
  const fn: GraphFunction = {
    id,
    name: uniqueName(spec.name, new Set(doc.functions.map(f => f.name))),
    description: spec.description ?? '',
    inputs: spec.inputs ?? [],
    outputs: spec.outputs ?? [],
    pure: spec.pure ?? false,
    graph: id,
    variables: [],
  };
  const graph: GraphBody = {
    id,
    nodes: [
      {id: entryId, kind: FUNCTION_ENTRY, position: {x: 0, y: 0}, data: {values: {}}},
      {
        id: returnId,
        kind: FUNCTION_RETURN,
        position: {x: 480, y: 0},
        data: {values: {}},
      },
    ],
    edges: fn.pure
      ? []
      : [
          {
            id: uniqueId(`${id}_e`, edgeIds(doc)),
            source: entryId,
            sourceHandle: 'exec',
            target: returnId,
            targetHandle: 'exec',
            portType: 'exec',
          },
        ],
    viewport: DEFAULT_VIEWPORT,
  };
  return {
    doc: {...doc, graphs: [...doc.graphs, graph], functions: [...doc.functions, fn]},
    functionId: id,
  };
}

export interface SignatureChange {
  name?: string;
  description?: string;
  inputs?: FunctionPin[];
  outputs?: FunctionPin[];
  pure?: boolean;
  category?: string;
  color?: string;
}

/**
 * 서명을 고친다. 핀은 id 로 맞춘다: 이름 · 순서만 바뀐 핀의 연결은 그대로 두고, 지운 핀의 연결과 고정 값은 지우고,
 * 타입이 바뀐 핀의 연결은 새 타입에 맞지 않으면 지운다. 순수로 바꾸면 함수 노드의 실행선을 지운다. 모든 그래프의
 * 호출 노드와 본문의 입력 · 반환 노드를 함께 고친다.
 */
export function updateFunctionSignature(
  doc: GraphDocument,
  functionId: string,
  change: SignatureChange,
  lookup: (kind: string) => NodeDef | undefined
): GraphDocument {
  const before = doc.functions.find(f => f.id === functionId);
  if (!before) throw new Error(`Unknown function: ${functionId}`);
  const after: GraphFunction = {...before, ...change};
  if (!pinIdsValid(after.inputs) || !pinIdsValid(after.outputs)) {
    throw new Error('Function pin ids must be unique and must not start with "exec"');
  }
  const functions = doc.functions.map(f => (f.id === functionId ? after : f));
  const oldResolver = createDefResolver(lookup, doc.functions);
  const newResolver = createDefResolver(lookup, functions);

  const graphs = doc.graphs.map(graph => {
    const owner = doc.functions.find(f => f.graph === graph.id)?.id;
    const touches = (node: SerializedNode) =>
      (node.kind === FUNCTION_CALL && calledFunctionId(node) === functionId) ||
      (owner === functionId &&
        (node.kind === FUNCTION_ENTRY || node.kind === FUNCTION_RETURN));
    const affected = new Map(graph.nodes.filter(touches).map(n => [n.id, n]));
    if (affected.size === 0) return graph;
    const byId = new Map(graph.nodes.map(n => [n.id, n]));
    const portType = (
      resolver: DefResolver,
      nodeId: string,
      handle: string,
      side: 'inputs' | 'outputs'
    ) => {
      const node = byId.get(nodeId);
      const def = node ? resolver.def(node, owner) : undefined;
      return def?.[side].find(p => p.id === handle)?.type;
    };
    const edges = graph.edges.filter(edge => {
      if (!affected.has(edge.source) && !affected.has(edge.target)) return true;
      const from = portType(newResolver, edge.source, edge.sourceHandle, 'outputs');
      const to = portType(newResolver, edge.target, edge.targetHandle, 'inputs');
      if (!from || !to) return false;
      const wasFrom = portType(oldResolver, edge.source, edge.sourceHandle, 'outputs');
      const wasTo = portType(oldResolver, edge.target, edge.targetHandle, 'inputs');
      if (from === wasFrom && to === wasTo) return true;
      return typesFit(from, to);
    });
    const inputIds = new Set(after.inputs.map(p => p.id));
    const nodes = graph.nodes.map(node => {
      if (!affected.has(node.id) || node.kind !== FUNCTION_CALL) return node;
      const values: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(node.data.values)) {
        const wasPin = before.inputs.some(p => p.id === key);
        if (!wasPin || inputIds.has(key)) values[key] = value;
      }
      return {...node, data: {...node.data, values}};
    });
    return {...graph, nodes, edges};
  });
  return {...doc, graphs, functions};
}

export type ExtractFailure =
  | 'empty'
  | 'unknown-graph'
  | 'contains-event'
  | 'contains-function-node'
  | 'multiple-exec-inputs'
  | 'multiple-exec-outputs'
  | 'too-many-pins'
  | 'too-many-functions';

export type ExtractResult =
  | {ok: true; doc: GraphDocument; functionId: string; callNodeId: string}
  | {ok: false; reason: ExtractFailure};

/**
 * 고른 노드를 함수로 묶는다. 고른 노드는 새 함수의 본문으로 옮기고 그 자리에 호출 노드를 놓는다. 경계를 넘는 값
 * 연결은 입력 · 출력 핀이 된다(같은 출력에서 나온 것은 핀 하나). 들어오는 실행선과 나가는 실행선은 각각 하나까지다.
 * 실행 핀이 있는 노드가 없으면 순수 함수가 된다.
 */
export function extractFunction(
  doc: GraphDocument,
  graphId: string,
  selection: readonly string[],
  options: {name: string; lookup: (kind: string) => NodeDef | undefined}
): ExtractResult {
  const graph = doc.graphs.find(g => g.id === graphId);
  if (!graph) return {ok: false, reason: 'unknown-graph'};
  if (doc.functions.length >= GRAPH_MAX_FUNCTIONS)
    return {ok: false, reason: 'too-many-functions'};
  const picked = new Set(selection.filter(id => graph.nodes.some(n => n.id === id)));
  if (picked.size === 0) return {ok: false, reason: 'empty'};
  const owner = doc.functions.find(f => f.graph === graphId)?.id;
  const resolver = createDefResolver(options.lookup, doc.functions);
  const inside = graph.nodes.filter(n => picked.has(n.id));
  const defs = new Map(inside.map(n => [n.id, resolver.def(n, owner)]));
  if (inside.some(n => defs.get(n.id)?.isEvent))
    return {ok: false, reason: 'contains-event'};
  if (inside.some(n => n.kind === FUNCTION_ENTRY || n.kind === FUNCTION_RETURN)) {
    return {ok: false, reason: 'contains-function-node'};
  }

  const isIn = (id: string) => picked.has(id);
  const internal = graph.edges.filter(e => isIn(e.source) && isIn(e.target));
  const incoming = graph.edges.filter(e => !isIn(e.source) && isIn(e.target));
  const outgoing = graph.edges.filter(e => isIn(e.source) && !isIn(e.target));
  const execIn = incoming.filter(e => e.portType === 'exec');
  const execOut = outgoing.filter(e => e.portType === 'exec');

  const hasExec = inside.some(n =>
    [...(defs.get(n.id)?.inputs ?? []), ...(defs.get(n.id)?.outputs ?? [])].some(
      p => p.type === 'exec'
    )
  );
  // 실행이 들어가는 자리: 경계의 실행선이 가리키는 곳, 없으면 안에서 실행을 받지 않는 실행 노드.
  const heads = new Set(execIn.map(e => `${e.target}\u0000${e.targetHandle}`));
  if (execIn.length === 0 && hasExec) {
    for (const n of inside) {
      const execInputs = defs.get(n.id)?.inputs.filter(p => p.type === 'exec') ?? [];
      if (execInputs.length === 0) continue;
      if (!internal.some(e => e.target === n.id && e.portType === 'exec')) {
        heads.add(`${n.id}\u0000${execInputs[0].id}`);
      }
    }
  }
  if (heads.size > 1) return {ok: false, reason: 'multiple-exec-inputs'};
  // 실행이 나가는 자리: 경계의 실행선이 나오는 곳, 없으면 실행 출력이 모두 비어 있는 실행 노드.
  const tails = new Set(execOut.map(e => `${e.source}\u0000${e.sourceHandle}`));
  if (execOut.length === 0 && hasExec) {
    for (const n of inside) {
      const execOutputs = defs.get(n.id)?.outputs.filter(p => p.type === 'exec') ?? [];
      if (execOutputs.length === 0) continue;
      if (!graph.edges.some(e => e.source === n.id && e.portType === 'exec')) {
        tails.add(`${n.id}\u0000${execOutputs[0].id}`);
      }
    }
    if (tails.size > 1) tails.clear(); // 끝이 여럿이면 반환을 잇지 않는다(본문이 끝나면 호출이 이어간다).
  }
  if (tails.size > 1) return {ok: false, reason: 'multiple-exec-outputs'};

  const pure = !hasExec;
  const usedNodeIds = nodeIds(doc);
  const usedEdgeIds = edgeIds(doc);
  const newEdgeId = () => {
    const id = uniqueId('e_fn', usedEdgeIds);
    usedEdgeIds.add(id);
    return id;
  };
  const pinType = (edge: SerializedEdge, side: 'source' | 'target'): GraphPortType => {
    const node = graph.nodes.find(n => n.id === edge[side]);
    const def = node ? resolver.def(node, owner) : undefined;
    const port =
      side === 'source'
        ? def?.outputs.find(p => p.id === edge.sourceHandle)
        : def?.inputs.find(p => p.id === edge.targetHandle);
    return port?.type ?? edge.portType;
  };
  const pinName = (handle: string, taken: Set<string>) => {
    const name = uniqueName(handle.replace(/[^\p{L}\p{N}_]/gu, '_') || 'value', taken);
    taken.add(name);
    return name;
  };

  // 입력 핀: 바깥 출력(노드 · 핀)마다 하나.
  const inputs: FunctionPin[] = [];
  const inputOf = new Map<string, string>();
  const inputNames = new Set<string>();
  for (const edge of incoming) {
    if (edge.portType === 'exec') continue;
    const key = `${edge.source}\u0000${edge.sourceHandle}`;
    if (inputOf.has(key)) continue;
    const id = `in${inputs.length}`;
    inputOf.set(key, id);
    // 핀 타입은 바깥 출력의 타입이다(같은 출력이 여러 입력으로 가도 하나다).
    const type = pinType(edge, 'source');
    inputs.push({
      id,
      name: pinName(edge.targetHandle, inputNames),
      type: type === 'exec' ? 'any' : type,
    });
  }
  // 출력 핀: 안의 출력(노드 · 핀)마다 하나.
  const outputs: FunctionPin[] = [];
  const outputOf = new Map<string, string>();
  const outputNames = new Set<string>();
  for (const edge of outgoing) {
    if (edge.portType === 'exec') continue;
    const key = `${edge.source}\u0000${edge.sourceHandle}`;
    if (outputOf.has(key)) continue;
    const id = `out${outputs.length}`;
    outputOf.set(key, id);
    const type = pinType(edge, 'source');
    outputs.push({
      id,
      name: pinName(edge.sourceHandle, outputNames),
      type: type === 'exec' ? 'any' : type,
    });
  }
  if (inputs.length > 32 || outputs.length > 32)
    return {ok: false, reason: 'too-many-pins'};

  const functionId = uniqueId('fn_', graphIds(doc));
  const fn: GraphFunction = {
    id: functionId,
    name: uniqueName(options.name, new Set(doc.functions.map(f => f.name))),
    description: '',
    inputs,
    outputs,
    pure,
    graph: functionId,
    variables: [],
  };

  // 본문: 고른 노드를 왼쪽 위가 (240, 0) 에 오게 옮기고 입력 · 반환을 양쪽에 둔다.
  const minX = Math.min(...inside.map(n => n.position.x));
  const minY = Math.min(...inside.map(n => n.position.y));
  const maxX = Math.max(...inside.map(n => n.position.x + (n.size?.width ?? 200)));
  const centerY = inside.reduce((sum, n) => sum + n.position.y, 0) / inside.length;
  const entryId = uniqueId(`${functionId}_in`, usedNodeIds);
  usedNodeIds.add(entryId);
  const returnId = uniqueId(`${functionId}_out`, usedNodeIds);
  usedNodeIds.add(returnId);
  const bodyNodes: SerializedNode[] = [
    {id: entryId, kind: FUNCTION_ENTRY, position: {x: 0, y: 0}, data: {values: {}}},
    ...inside.map(n => {
      const moved = {
        ...n,
        position: {x: n.position.x - minX + 240, y: n.position.y - minY},
      };
      return n.parentId && !picked.has(n.parentId) ? withoutParent(moved) : moved;
    }),
    {
      id: returnId,
      kind: FUNCTION_RETURN,
      position: {x: maxX - minX + 480, y: 0},
      data: {values: {}},
    },
  ];
  const bodyEdges: SerializedEdge[] = [...internal];
  for (const edge of incoming) {
    if (edge.portType === 'exec') continue;
    bodyEdges.push({
      ...edge,
      id: newEdgeId(),
      source: entryId,
      sourceHandle: inputOf.get(`${edge.source}\u0000${edge.sourceHandle}`)!,
    });
  }
  for (const [key, pin] of outputOf) {
    const [source, sourceHandle] = key.split('\u0000');
    const type = outputs.find(p => p.id === pin)!.type;
    bodyEdges.push({
      id: newEdgeId(),
      source,
      sourceHandle,
      target: returnId,
      targetHandle: pin,
      portType: type,
    });
  }
  if (!pure) {
    for (const head of heads) {
      const [target, targetHandle] = head.split('\u0000');
      bodyEdges.push({
        id: newEdgeId(),
        source: entryId,
        sourceHandle: 'exec',
        target,
        targetHandle,
        portType: 'exec',
      });
    }
    for (const tail of tails) {
      const [source, sourceHandle] = tail.split('\u0000');
      bodyEdges.push({
        id: newEdgeId(),
        source,
        sourceHandle,
        target: returnId,
        targetHandle: 'exec',
        portType: 'exec',
      });
    }
  }

  // 바깥: 고른 노드 자리에 호출 노드를 놓고 경계의 연결을 그것에 잇는다.
  const callNodeId = uniqueId('n_call', usedNodeIds);
  const call: SerializedNode = {
    id: callNodeId,
    kind: FUNCTION_CALL,
    position: {x: minX, y: centerY},
    data: {values: {functionId}},
  };
  const outsideEdges: SerializedEdge[] = graph.edges.filter(
    e => !isIn(e.source) && !isIn(e.target)
  );
  const seenInputs = new Set<string>();
  for (const edge of incoming) {
    if (edge.portType === 'exec') {
      outsideEdges.push({...edge, target: callNodeId, targetHandle: 'exec'});
      continue;
    }
    const pin = inputOf.get(`${edge.source}\u0000${edge.sourceHandle}`)!;
    if (seenInputs.has(pin)) continue;
    seenInputs.add(pin);
    outsideEdges.push({...edge, target: callNodeId, targetHandle: pin});
  }
  for (const edge of outgoing) {
    if (edge.portType === 'exec') {
      outsideEdges.push({...edge, source: callNodeId, sourceHandle: 'exec'});
      continue;
    }
    const pin = outputOf.get(`${edge.source}\u0000${edge.sourceHandle}`)!;
    outsideEdges.push({...edge, source: callNodeId, sourceHandle: pin});
  }

  // 고른 프레임 안에 있던 바깥 노드는 프레임에서 뺀다.
  const outsideNodes = graph.nodes
    .filter(n => !picked.has(n.id))
    .map(n => (n.parentId && picked.has(n.parentId) ? withoutParent(n) : n));
  const body: GraphBody = {
    id: functionId,
    nodes: bodyNodes,
    edges: bodyEdges,
    viewport: DEFAULT_VIEWPORT,
  };
  return {
    ok: true,
    functionId,
    callNodeId,
    doc: {
      ...doc,
      graphs: [
        ...doc.graphs.map(g =>
          g.id === graphId
            ? {...g, nodes: [...outsideNodes, call], edges: outsideEdges}
            : g
        ),
        body,
      ],
      functions: [...doc.functions, fn],
    },
  };
}
