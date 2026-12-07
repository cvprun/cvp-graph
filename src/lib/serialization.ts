import {portTypeToEdgeType, shapeToNodeType, type NodeDef} from '@/lib/schema';
import type {BlueprintEdge, BlueprintNode} from '@/types/graph';
import type {
  GraphDocumentBody,
  GraphVariable,
  GraphViewport,
  SerializedEdge,
  SerializedNode,
} from '@/types/document';

/** 문서 형식은 Worker 와 함께 쓰는 `src/shared/types/graphs.ts` 에 있다. 화면은 다시 내보낸다. */
export type {GraphDocumentBody, GraphViewport};

const DEFAULT_VIEWPORT: GraphViewport = {x: 0, y: 0, zoom: 1};

function serializeNode(node: BlueprintNode): SerializedNode {
  const out: SerializedNode = {
    id: node.id,
    kind: node.data.kind,
    position: {x: node.position.x, y: node.position.y},
    data: {values: node.data.values ?? {}},
  };
  if (node.data.label !== undefined) out.data.label = node.data.label;
  if (node.data.collapsed !== undefined) out.data.collapsed = node.data.collapsed;
  if (node.width !== undefined && node.height !== undefined) {
    out.size = {width: node.width, height: node.height};
  }
  if (node.parentId !== undefined) out.parentId = node.parentId;
  return out;
}

function serializeEdge(edge: BlueprintEdge): SerializedEdge {
  return {
    id: edge.id,
    source: edge.source,
    sourceHandle: edge.sourceHandle ?? '',
    target: edge.target,
    targetHandle: edge.targetHandle ?? '',
    portType: edge.data?.portType ?? 'any',
  };
}

export function serializeGraph(input: {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  variables: GraphVariable[];
  viewport?: GraphViewport;
}): GraphDocumentBody {
  return {
    version: 1,
    nodes: input.nodes.map(serializeNode),
    edges: input.edges.map(serializeEdge),
    variables: input.variables.map(v => ({...v})),
    viewport: input.viewport ?? DEFAULT_VIEWPORT,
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
): BlueprintNode {
  const kind = migrateKind(serialized.kind);
  const def = getDef(kind);
  const node: BlueprintNode = {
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

function deserializeEdge(serialized: SerializedEdge): BlueprintEdge {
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
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  variables: GraphVariable[];
  viewport: GraphViewport;
}

export function deserializeGraph(
  body: GraphDocumentBody,
  getDef: (kind: string) => NodeDef | undefined
): DeserializedGraph {
  return {
    nodes: body.nodes.map(n => deserializeNode(n, getDef)),
    edges: body.edges.map(deserializeEdge),
    variables: body.variables.map(v => ({...v})),
    viewport: body.viewport ?? DEFAULT_VIEWPORT,
  };
}

/**
 * 받은 문서(graph.cvp.run 서버의 문서 JSON · 내보낸 파일)를 안전한 문서 본문으로 정규화한다.
 * 아직 마이그레이션 경로가 없으므로 모르는 버전은 빈 문서로 떨어뜨린다.
 */
export function normalizeDocument(raw: unknown): GraphDocumentBody {
  if (!raw || typeof raw !== 'object') return emptyGraphDocument();
  const candidate = raw as Partial<GraphDocumentBody>;
  if (candidate.version !== 1) return emptyGraphDocument();
  return {
    version: 1,
    nodes: candidate.nodes ?? [],
    edges: candidate.edges ?? [],
    variables: candidate.variables ?? [],
    viewport: candidate.viewport ?? DEFAULT_VIEWPORT,
  };
}

export function emptyGraphDocument(): GraphDocumentBody {
  return {
    version: 1,
    nodes: [],
    edges: [],
    variables: [],
    viewport: DEFAULT_VIEWPORT,
  };
}
