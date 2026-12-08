import type {
  GraphBody,
  GraphDocument,
  GraphPortType,
  GraphVariable,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import {findConversion} from '@/core/conversions';
import type {DefResolver} from '@/core/functions';
import {areTypesCompatible} from '@/core/validation';

/**
 * 문서를 고치는 순수 함수. 새 편집기의 스토어(`src/editor/store.ts`)가 쓴다. 바꾼 노드 · 연결선만 새 객체이고 나머지는
 * 그대로 둔다(장면이 객체가 같은지로 바뀐 것을 안다).
 */

export interface Pin {
  node: string;
  handle: string;
}

export type IdMaker = (prefix: 'n' | 'e' | 'v') => string;

let counter = 0;

/** 겹치지 않는 id. 브라우저 · Node 모두 `crypto.randomUUID` 가 있으면 쓴다. */
export const makeId: IdMaker = prefix => {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : `${Date.now().toString(36)}${(counter++).toString(36)}`;
  return `${prefix}_${random}`;
};

export function graphOf(doc: GraphDocument, graphId: string): GraphBody | undefined {
  return doc.graphs.find(g => g.id === graphId);
}

/** 그래프 하나를 바꾼 문서. 그래프가 없으면 문서 그대로. */
export function updateGraph(
  doc: GraphDocument,
  graphId: string,
  update: (body: GraphBody) => GraphBody
): GraphDocument {
  const index = doc.graphs.findIndex(g => g.id === graphId);
  if (index < 0) return doc;
  const next = update(doc.graphs[index]);
  if (next === doc.graphs[index]) return doc;
  const graphs = [...doc.graphs];
  graphs[index] = next;
  return {...doc, graphs};
}

/** 함수 본문 그래프면 그 함수 id(입력 · 반환 노드의 핀을 정한다). */
export function functionOfGraph(
  doc: GraphDocument,
  graphId: string
): string | undefined {
  return doc.functions.find(f => f.graph === graphId)?.id;
}

export function pinType(
  doc: GraphDocument,
  graphId: string,
  resolver: DefResolver,
  pin: Pin,
  side: 'in' | 'out'
): GraphPortType | undefined {
  const node = graphOf(doc, graphId)?.nodes.find(n => n.id === pin.node);
  if (!node) return undefined;
  const def = resolver.def(node, functionOfGraph(doc, graphId));
  return (side === 'in' ? def?.inputs : def?.outputs)?.find(p => p.id === pin.handle)
    ?.type;
}

/** 데이터 연결선만 따라 `from` 에서 `to` 로 갈 수 있는가(값의 순환을 막는다. 실행선의 되돌아옴은 된다). */
function dataPath(edges: readonly SerializedEdge[], from: string, to: string): boolean {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    if (e.portType === 'exec') continue;
    const list = next.get(e.source) ?? [];
    list.push(e.target);
    next.set(e.source, list);
  }
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  return false;
}

/** 출력 핀 타입과 입력 핀 타입을 이을 수 있는가. `convert` 면 변환 노드를 끼운다. */
export function typeMatch(
  source: GraphPortType,
  target: GraphPortType
): 'direct' | 'convert' | null {
  if ((source === 'exec') !== (target === 'exec')) return null;
  if (areTypesCompatible(source, target)) return 'direct';
  return findConversion(source, target) ? 'convert' : null;
}

/** 출력 `from` 에서 입력 `to` 로 이을 수 있는가. */
export function canConnect(
  doc: GraphDocument,
  graphId: string,
  resolver: DefResolver,
  from: Pin,
  to: Pin
): 'direct' | 'convert' | null {
  if (from.node === to.node) return null;
  const source = pinType(doc, graphId, resolver, from, 'out');
  const target = pinType(doc, graphId, resolver, to, 'in');
  if (!source || !target) return null;
  const match = typeMatch(source, target);
  if (!match || source === 'exec') return match;
  const edges = graphOf(doc, graphId)?.edges ?? [];
  return dataPath(edges, to.node, from.node) ? null : match;
}

/**
 * 출력 `from` 에서 입력 `to` 로 잇는다. 실행 출력은 한 곳으로만 가고(전에 이은 선을 지운다), 데이터 입력은 한 곳에서만
 * 받는다. 타입이 다르면 사이에 변환 노드를 끼운다.
 */
export function connect(
  doc: GraphDocument,
  graphId: string,
  resolver: DefResolver,
  from: Pin,
  to: Pin,
  id: IdMaker = makeId
): GraphDocument {
  const match = canConnect(doc, graphId, resolver, from, to);
  if (!match) return doc;
  const source = pinType(doc, graphId, resolver, from, 'out') as GraphPortType;
  const target = pinType(doc, graphId, resolver, to, 'in') as GraphPortType;
  return updateGraph(doc, graphId, body => {
    const edges = body.edges.filter(e =>
      source === 'exec'
        ? !(e.source === from.node && e.sourceHandle === from.handle)
        : !(e.target === to.node && e.targetHandle === to.handle)
    );
    const edge = (s: Pin, t: Pin, portType: GraphPortType): SerializedEdge => ({
      id: id('e'),
      source: s.node,
      sourceHandle: s.handle,
      target: t.node,
      targetHandle: t.handle,
      portType,
    });
    if (match === 'direct') {
      return {...body, edges: [...edges, edge(from, to, source)]};
    }
    const castKind = findConversion(source, target) as string;
    const castDef = resolver.def({kind: castKind, data: {values: {}}});
    const a = body.nodes.find(n => n.id === from.node);
    const b = body.nodes.find(n => n.id === to.node);
    if (!castDef || !a || !b) return body;
    const cast: SerializedNode = {
      id: id('n'),
      kind: castKind,
      position: {
        x: Math.round((a.position.x + b.position.x) / 2),
        y: Math.round((a.position.y + b.position.y) / 2),
      },
      data: {values: {}},
    };
    const castIn = {node: cast.id, handle: castDef.inputs[0].id};
    const castOut = {node: cast.id, handle: castDef.outputs[0].id};
    return {
      ...body,
      nodes: [...body.nodes, cast],
      edges: [
        ...edges,
        edge(from, castIn, source),
        edge(castOut, to, castDef.outputs[0].type),
      ],
    };
  });
}

/** 핀에 이은 연결선. */
export function edgesAt(
  body: GraphBody,
  pin: Pin,
  side: 'in' | 'out'
): SerializedEdge[] {
  return body.edges.filter(e =>
    side === 'in'
      ? e.target === pin.node && e.targetHandle === pin.handle
      : e.source === pin.node && e.sourceHandle === pin.handle
  );
}

export function removeEdges(
  doc: GraphDocument,
  graphId: string,
  ids: Iterable<string>
) {
  const drop = new Set(ids);
  if (drop.size === 0) return doc;
  return updateGraph(doc, graphId, body =>
    body.edges.some(e => drop.has(e.id))
      ? {...body, edges: body.edges.filter(e => !drop.has(e.id))}
      : body
  );
}

/** 노드와 그 노드에 이은 연결선을 지운다. 프레임을 지우면 안의 노드의 `parentId` 도 지운다. */
export function removeNodes(
  doc: GraphDocument,
  graphId: string,
  ids: Iterable<string>
) {
  const drop = new Set(ids);
  if (drop.size === 0) return doc;
  return updateGraph(doc, graphId, body => {
    if (!body.nodes.some(n => drop.has(n.id))) return body;
    return {
      ...body,
      nodes: body.nodes
        .filter(n => !drop.has(n.id))
        .map(n => {
          if (!n.parentId || !drop.has(n.parentId)) return n;
          const {parentId: _, ...rest} = n;
          return rest;
        }),
      edges: body.edges.filter(e => !drop.has(e.source) && !drop.has(e.target)),
    };
  });
}

/** 노드를 (dx, dy) 옮긴다. 정수 좌표로 둔다. */
export function moveNodes(
  doc: GraphDocument,
  graphId: string,
  ids: Iterable<string>,
  dx: number,
  dy: number
): GraphDocument {
  const move = new Set(ids);
  if (move.size === 0 || (dx === 0 && dy === 0)) return doc;
  return updateGraph(doc, graphId, body => ({
    ...body,
    nodes: body.nodes.map(n =>
      move.has(n.id)
        ? {
            ...n,
            position: {
              x: Math.round(n.position.x + dx),
              y: Math.round(n.position.y + dy),
            },
          }
        : n
    ),
  }));
}

/** 노드들을 정한 자리로 둔다(끌기 중에 처음 자리에서 다시 잰다). */
export function placeNodes(
  doc: GraphDocument,
  graphId: string,
  positions: ReadonlyMap<string, {x: number; y: number}>
): GraphDocument {
  if (positions.size === 0) return doc;
  return updateGraph(doc, graphId, body => ({
    ...body,
    nodes: body.nodes.map(n => {
      const p = positions.get(n.id);
      if (!p) return n;
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      return x === n.position.x && y === n.position.y ? n : {...n, position: {x, y}};
    }),
  }));
}

export function setNodeValue(
  doc: GraphDocument,
  graphId: string,
  nodeId: string,
  key: string,
  value: unknown
): GraphDocument {
  return updateGraph(doc, graphId, body => ({
    ...body,
    nodes: body.nodes.map(n =>
      n.id === nodeId
        ? {...n, data: {...n.data, values: {...n.data.values, [key]: value}}}
        : n
    ),
  }));
}

export function addNode(
  doc: GraphDocument,
  graphId: string,
  node: Omit<SerializedNode, 'id'>,
  id: IdMaker = makeId
): {doc: GraphDocument; id: string} {
  const created: SerializedNode = {
    ...node,
    id: id('n'),
    position: {x: Math.round(node.position.x), y: Math.round(node.position.y)},
  };
  return {
    doc: updateGraph(doc, graphId, body => ({
      ...body,
      nodes: [...body.nodes, created],
    })),
    id: created.id,
  };
}

/** 복사한 것: 노드와 그 사이의 연결선. 자리는 맨 왼쪽 위 노드를 (0, 0) 으로 한다. */
export interface GraphClipboard {
  nodes: SerializedNode[];
  edges: SerializedEdge[];
}

export function copyNodes(
  doc: GraphDocument,
  graphId: string,
  ids: Iterable<string>
): GraphClipboard | null {
  const pick = new Set(ids);
  const body = graphOf(doc, graphId);
  if (!body || pick.size === 0) return null;
  const nodes = body.nodes.filter(n => pick.has(n.id));
  if (nodes.length === 0) return null;
  const minX = Math.min(...nodes.map(n => n.position.x));
  const minY = Math.min(...nodes.map(n => n.position.y));
  return {
    nodes: nodes.map(n => ({
      ...structuredClone(n),
      position: {x: n.position.x - minX, y: n.position.y - minY},
    })),
    edges: body.edges
      .filter(e => pick.has(e.source) && pick.has(e.target))
      .map(e => ({...e})),
  };
}

/** 붙여넣는다. 새 id 를 받고 `at` 이 맨 왼쪽 위다. 붙인 노드 id 를 돌려준다. */
export function pasteNodes(
  doc: GraphDocument,
  graphId: string,
  clipboard: GraphClipboard,
  at: {x: number; y: number},
  id: IdMaker = makeId
): {doc: GraphDocument; ids: string[]} {
  const ids = new Map(clipboard.nodes.map(n => [n.id, id('n')]));
  const nodes = clipboard.nodes.map(n => {
    const copy: SerializedNode = {
      ...structuredClone(n),
      id: ids.get(n.id) as string,
      position: {
        x: Math.round(n.position.x + at.x),
        y: Math.round(n.position.y + at.y),
      },
    };
    if (copy.parentId) {
      const parent = ids.get(copy.parentId);
      if (parent) copy.parentId = parent;
      else delete copy.parentId;
    }
    return copy;
  });
  const edges = clipboard.edges.map(e => ({
    ...e,
    id: id('e'),
    source: ids.get(e.source) as string,
    target: ids.get(e.target) as string,
  }));
  return {
    doc: updateGraph(doc, graphId, body => ({
      ...body,
      nodes: [...body.nodes, ...nodes],
      edges: [...body.edges, ...edges],
    })),
    ids: nodes.map(n => n.id),
  };
}

/** 노드의 `data` 를 고친다(이름 · 접힘 · 건너뜀 · 값). `values` 는 합친다. */
export function patchNodeData(
  doc: GraphDocument,
  graphId: string,
  ids: Iterable<string>,
  patch: (node: SerializedNode) => Partial<SerializedNode['data']> | null
): GraphDocument {
  const pick = new Set(ids);
  if (pick.size === 0) return doc;
  return updateGraph(doc, graphId, body => {
    let changed = false;
    const nodes = body.nodes.map(n => {
      if (!pick.has(n.id)) return n;
      const p = patch(n);
      if (!p) return n;
      changed = true;
      const data = {
        ...n.data,
        ...p,
        values: p.values ? {...n.data.values, ...p.values} : n.data.values,
      };
      for (const key of ['label', 'collapsed', 'skipped'] as const) {
        if (data[key] === undefined || data[key] === false || data[key] === '')
          delete data[key];
      }
      return {...n, data};
    });
    return changed ? {...body, nodes} : body;
  });
}

/** 노드의 크기를 바꾼다(프레임 · 메모). */
export function resizeNode(
  doc: GraphDocument,
  graphId: string,
  id: string,
  size: {width: number; height: number}
): GraphDocument {
  const width = Math.max(40, Math.round(size.width));
  const height = Math.max(40, Math.round(size.height));
  return updateGraph(doc, graphId, body => ({
    ...body,
    nodes: body.nodes.map(n => (n.id === id ? {...n, size: {width, height}} : n)),
  }));
}

/** 노드에 이은 연결선을 다 지운다(흔들어 빼기). */
export function disconnectNode(
  doc: GraphDocument,
  graphId: string,
  id: string
): GraphDocument {
  const body = graphOf(doc, graphId);
  if (!body) return doc;
  return removeEdges(
    doc,
    graphId,
    body.edges.filter(e => e.source === id || e.target === id).map(e => e.id)
  );
}

/** 노드의 핀 중 `type` 과 이을 수 있는 첫 핀(맞는 타입이 먼저, 변환은 그다음). */
export function firstPin(
  doc: GraphDocument,
  graphId: string,
  resolver: DefResolver,
  nodeId: string,
  side: 'in' | 'out',
  type: GraphPortType
): string | undefined {
  const node = graphOf(doc, graphId)?.nodes.find(n => n.id === nodeId);
  const def = node ? resolver.def(node, functionOfGraph(doc, graphId)) : undefined;
  const list = (side === 'in' ? def?.inputs : def?.outputs) ?? [];
  const match = (p: {type: GraphPortType}) =>
    side === 'in' ? typeMatch(type, p.type) : typeMatch(p.type, type);
  return (
    list.find(p => match(p) === 'direct') ?? list.find(p => match(p) === 'convert')
  )?.id;
}

/**
 * 노드를 연결선 위에 끼운다: 선을 지우고 선의 출발 → 노드의 맞는 입력, 노드의 맞는 출력 → 선의 도착으로 잇는다. 한쪽도
 * 잇지 못하면 문서 그대로다.
 */
export function insertOnEdge(
  doc: GraphDocument,
  graphId: string,
  resolver: DefResolver,
  nodeId: string,
  edgeId: string,
  id: IdMaker = makeId
): GraphDocument {
  const edge = graphOf(doc, graphId)?.edges.find(e => e.id === edgeId);
  if (!edge || edge.source === nodeId || edge.target === nodeId) return doc;
  const type = pinType(
    doc,
    graphId,
    resolver,
    {node: edge.source, handle: edge.sourceHandle},
    'out'
  );
  const targetType = pinType(
    doc,
    graphId,
    resolver,
    {node: edge.target, handle: edge.targetHandle},
    'in'
  );
  if (!type || !targetType) return doc;
  const input = firstPin(doc, graphId, resolver, nodeId, 'in', type);
  const output = firstPin(doc, graphId, resolver, nodeId, 'out', targetType);
  if (!input || !output) return doc;
  let next = removeEdges(doc, graphId, [edgeId]);
  const before = next;
  next = connect(
    next,
    graphId,
    resolver,
    {node: edge.source, handle: edge.sourceHandle},
    {node: nodeId, handle: input},
    id
  );
  if (next === before) return doc;
  const middle = next;
  next = connect(
    next,
    graphId,
    resolver,
    {node: nodeId, handle: output},
    {node: edge.target, handle: edge.targetHandle},
    id
  );
  return next === middle ? doc : next;
}

/** 연결선 가운데에 리라우트 노드를 넣는다. 리라우트의 id 를 돌려준다. */
export function insertReroute(
  doc: GraphDocument,
  graphId: string,
  resolver: DefResolver,
  edgeId: string,
  at: {x: number; y: number},
  id: IdMaker = makeId
): {doc: GraphDocument; id: string | null} {
  const edge = graphOf(doc, graphId)?.edges.find(e => e.id === edgeId);
  if (!edge || edge.portType === 'exec') return {doc, id: null};
  const added = addNode(
    doc,
    graphId,
    {kind: 'util/reroute', position: {x: at.x - 8, y: at.y - 8}, data: {values: {}}},
    id
  );
  const next = insertOnEdge(added.doc, graphId, resolver, added.id, edgeId, id);
  return next === added.doc ? {doc, id: null} : {doc: next, id: added.id};
}

/** 전역 변수를 더한다. */
export function addVariable(
  doc: GraphDocument,
  variable: GraphVariable
): GraphDocument {
  return {...doc, variables: [...doc.variables, variable]};
}

/** 전역 변수를 고친다. 바뀐 것이 없으면 같은 문서다. */
export function updateVariable(
  doc: GraphDocument,
  id: string,
  patch: Partial<Omit<GraphVariable, 'id'>>
): GraphDocument {
  const current = doc.variables.find(v => v.id === id);
  if (!current) return doc;
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (keys.every(k => Object.is(current[k], patch[k]))) return doc;
  return {
    ...doc,
    variables: doc.variables.map(v => (v.id === id ? {...v, ...patch} : v)),
  };
}

/** 전역 변수를 지운다. 그 변수를 쓰는 노드는 남고 문제 목록에 뜬다. */
export function removeVariable(doc: GraphDocument, id: string): GraphDocument {
  if (!doc.variables.some(v => v.id === id)) return doc;
  return {...doc, variables: doc.variables.filter(v => v.id !== id)};
}

/** 함수와 그 본문을 지운다. 그 함수를 부르는 노드는 남고 문제 목록에 뜬다. */
export function removeFunction(doc: GraphDocument, functionId: string): GraphDocument {
  const fn = doc.functions.find(f => f.id === functionId);
  if (!fn) return doc;
  return {
    ...doc,
    functions: doc.functions.filter(f => f.id !== functionId),
    graphs: doc.graphs.filter(g => g.id !== fn.graph),
  };
}

/** 함수를 복제한다(새 id · 이름 · 본문). 본문의 노드 · 연결선 id 도 새로 만든다. */
export function duplicateFunction(
  doc: GraphDocument,
  functionId: string,
  makeId: IdMaker
): {doc: GraphDocument; functionId: string} | null {
  const fn = doc.functions.find(f => f.id === functionId);
  const body = fn ? graphOf(doc, fn.graph) : undefined;
  if (!fn || !body) return null;
  const taken = new Set([
    ...doc.graphs.map(g => g.id),
    ...doc.functions.map(f => f.id),
  ]);
  let n = 1;
  while (taken.has(`fn_${n}`)) n++;
  const id = `fn_${n}`;
  const names = new Set(doc.functions.map(f => f.name));
  let name = `${fn.name}_copy`;
  for (let i = 2; names.has(name); i++) name = `${fn.name}_copy${i}`;
  const ids = new Map(body.nodes.map(node => [node.id, makeId('n')]));
  const copy: GraphBody = {
    ...body,
    id,
    nodes: body.nodes.map(node => ({
      ...node,
      id: ids.get(node.id) as string,
      ...(node.parentId ? {parentId: ids.get(node.parentId) ?? node.parentId} : {}),
    })),
    edges: body.edges.map(edge => ({
      ...edge,
      id: makeId('e'),
      source: ids.get(edge.source) ?? edge.source,
      target: ids.get(edge.target) ?? edge.target,
    })),
  };
  return {
    doc: {
      ...doc,
      graphs: [...doc.graphs, copy],
      functions: [...doc.functions, {...fn, id, name, graph: id}],
    },
    functionId: id,
  };
}

/** 함수의 지역 변수를 바꾼다. */
export function setFunctionVariables(
  doc: GraphDocument,
  functionId: string,
  variables: GraphVariable[]
): GraphDocument {
  if (!doc.functions.some(f => f.id === functionId)) return doc;
  return {
    ...doc,
    functions: doc.functions.map(f => (f.id === functionId ? {...f, variables} : f)),
  };
}
