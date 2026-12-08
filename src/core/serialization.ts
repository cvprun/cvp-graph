import {portTypeToEdgeType, shapeToNodeType, type NodeDef} from '@/core/schema';
import type {GraphEdge, GraphNode} from '@/core/graph';
import {
  DEFAULT_VIEWPORT,
  GRAPH_DOCUMENT_VERSION,
  MAIN_GRAPH_ID,
  upgradeDocumentV1,
  type GraphBody,
  type GraphDocument,
  type GraphDocumentBody,
  type GraphDocumentV1,
  type GraphVariable,
  type GraphViewport,
  type SerializedEdge,
  type SerializedNode,
} from '@/core/document';

export type {GraphDocumentBody, GraphViewport};

function serializeNode(node: GraphNode): SerializedNode {
  const out: SerializedNode = {
    id: node.id,
    kind: node.data.kind,
    position: {x: node.position.x, y: node.position.y},
    data: {values: node.data.values ?? {}},
  };
  if (node.data.label !== undefined) out.data.label = node.data.label;
  if (node.data.collapsed !== undefined) out.data.collapsed = node.data.collapsed;
  if (node.data.skipped) out.data.skipped = true;
  if (node.width !== undefined && node.height !== undefined) {
    out.size = {width: node.width, height: node.height};
  }
  if (node.parentId !== undefined) out.parentId = node.parentId;
  return out;
}

function serializeEdge(edge: GraphEdge): SerializedEdge {
  return {
    id: edge.id,
    source: edge.source,
    sourceHandle: edge.sourceHandle ?? '',
    target: edge.target,
    targetHandle: edge.targetHandle ?? '',
    portType: edge.data?.portType ?? 'any',
  };
}

/**
 * 편집기의 그래프 하나를 문서로 쓴다. `base` 를 주면 그 문서의 다른 그래프 · 함수를 지키고 `graphId`(기본
 * `main`)의 본문과 변수만 바꾼다.
 */
export function serializeGraph(
  input: {
    nodes: GraphNode[];
    edges: GraphEdge[];
    variables: GraphVariable[];
    viewport?: GraphViewport;
  },
  base?: GraphDocument,
  graphId: string = MAIN_GRAPH_ID
): GraphDocument {
  const previous = base?.graphs.find(g => g.id === graphId);
  const body: GraphBody = {
    id: graphId,
    nodes: input.nodes.map(serializeNode),
    edges: input.edges.map(serializeEdge),
    viewport: input.viewport ?? previous?.viewport ?? DEFAULT_VIEWPORT,
  };
  const graphs = base ? base.graphs.filter(g => g.id !== graphId) : [];
  // 이벤트 그래프를 맨 앞에 둔다.
  if (graphId === MAIN_GRAPH_ID) graphs.unshift(body);
  else {
    const at = base?.graphs.findIndex(g => g.id === graphId) ?? -1;
    graphs.splice(at < 0 ? graphs.length : at, 0, body);
  }
  return {
    version: GRAPH_DOCUMENT_VERSION,
    graphs,
    functions: base ? base.functions : [],
    variables: input.variables.map(v => ({...v})),
  };
}

/**
 * 개명된 노드의 구 kind → 현 kind.
 * 저장된 문서는 그대로 두고 읽을 때만 옮긴다 (문서 마이그레이션 없음). 이 앱에는 아직 개명이 없다 — app.cvp.run
 * 의 문서를 옮겨 오지 않았으므로 옛 kind 가 없다. 다음 개명 때 여기에 더한다.
 */
const RENAMED_KINDS: Record<string, string> = {};

export function migrateKind(kind: string): string {
  return RENAMED_KINDS[kind] ?? kind;
}

function deserializeNode(
  serialized: SerializedNode,
  getDef: (kind: string) => NodeDef | undefined
): GraphNode {
  const kind = migrateKind(serialized.kind);
  const def = getDef(kind);
  const node: GraphNode = {
    id: serialized.id,
    type: shapeToNodeType(def?.shape),
    position: serialized.position,
    data: {
      kind,
      values: serialized.data.values ?? {},
      ...(serialized.data.label !== undefined ? {label: serialized.data.label} : {}),
      ...(serialized.data.collapsed !== undefined
        ? {collapsed: serialized.data.collapsed}
        : {}),
      ...(serialized.data.skipped ? {skipped: true} : {}),
    },
  };
  if (serialized.size) {
    node.width = serialized.size.width;
    node.height = serialized.size.height;
    node.style = {width: serialized.size.width, height: serialized.size.height};
  }
  if (serialized.parentId) node.parentId = serialized.parentId;
  return node;
}

function deserializeEdge(serialized: SerializedEdge): GraphEdge {
  return {
    id: serialized.id,
    source: serialized.source,
    target: serialized.target,
    sourceHandle: serialized.sourceHandle || undefined,
    targetHandle: serialized.targetHandle || undefined,
    type: portTypeToEdgeType(serialized.portType),
    data: {portType: serialized.portType},
  };
}

export interface DeserializedGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  variables: GraphVariable[];
  viewport: GraphViewport;
}

/** 그래프 본문을 실행 모델로 읽는다. */
export function deserializeBody(
  body: Pick<GraphBody, 'nodes' | 'edges'>,
  getDef: (kind: string) => NodeDef | undefined
): {nodes: GraphNode[]; edges: GraphEdge[]} {
  return {
    nodes: body.nodes.map(n => deserializeNode(n, getDef)),
    edges: body.edges.map(deserializeEdge),
  };
}

/** 문서의 그래프 하나(기본 이벤트 그래프)를 실행 모델로 읽는다. 버전 1 문서도 받는다. */
export function deserializeGraph(
  source: GraphDocument | GraphDocumentV1,
  getDef: (kind: string) => NodeDef | undefined,
  graphId: string = MAIN_GRAPH_ID
): DeserializedGraph {
  const doc = source.version === 1 ? upgradeDocumentV1(source) : source;
  const graph = doc.graphs.find(g => g.id === graphId) ?? {
    id: graphId,
    nodes: [],
    edges: [],
    viewport: DEFAULT_VIEWPORT,
  };
  return {
    ...deserializeBody(graph, getDef),
    variables: doc.variables.map(v => ({...v})),
    viewport: graph.viewport ?? DEFAULT_VIEWPORT,
  };
}

function arrayOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function normalizeBody(raw: Partial<GraphBody>): GraphBody {
  return {
    id: String(raw.id ?? MAIN_GRAPH_ID),
    nodes: arrayOf<SerializedNode>(raw.nodes),
    edges: arrayOf<SerializedEdge>(raw.edges),
    viewport: raw.viewport ?? DEFAULT_VIEWPORT,
  };
}

/**
 * 받은 문서(내보낸 파일 · 서버의 문서 JSON)를 안전한 버전 2 문서로 정규화한다. 버전 1 은 올린다. 이벤트 그래프가
 * 없으면 빈 것을 맨 앞에 둔다. 모르는 버전은 빈 문서로 떨어뜨린다. 모양 검사는 `graphDocumentSchema` 가 한다.
 */
export function normalizeDocument(raw: unknown): GraphDocument {
  if (!raw || typeof raw !== 'object') return emptyGraphDocument();
  const candidate = raw as {version?: unknown} & Record<string, unknown>;
  if (candidate.version === 1) {
    const v1 = candidate as Partial<GraphDocumentV1>;
    return upgradeDocumentV1({
      version: 1,
      nodes: arrayOf(v1.nodes),
      edges: arrayOf(v1.edges),
      variables: arrayOf(v1.variables),
      viewport: v1.viewport ?? DEFAULT_VIEWPORT,
    });
  }
  if (candidate.version !== GRAPH_DOCUMENT_VERSION) return emptyGraphDocument();
  const graphs = arrayOf<Partial<GraphBody>>(candidate.graphs).map(normalizeBody);
  const mainIndex = graphs.findIndex(g => g.id === MAIN_GRAPH_ID);
  if (mainIndex < 0) graphs.unshift(normalizeBody({id: MAIN_GRAPH_ID}));
  else if (mainIndex > 0) graphs.unshift(...graphs.splice(mainIndex, 1));
  return {
    version: GRAPH_DOCUMENT_VERSION,
    graphs,
    functions: arrayOf(candidate.functions),
    variables: arrayOf(candidate.variables),
  };
}

export function emptyGraphDocument(): GraphDocument {
  return {
    version: GRAPH_DOCUMENT_VERSION,
    graphs: [{id: MAIN_GRAPH_ID, nodes: [], edges: [], viewport: DEFAULT_VIEWPORT}],
    functions: [],
    variables: [],
  };
}
