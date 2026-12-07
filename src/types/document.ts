/**
 * 그래프 문서 형식과 상한(docs/guides/document-format.md). graph.cvp.run 의 `src/shared/types/graphs.ts` 에서 문서
 * 부분만 옮겼다(서버 행 타입은 옮기지 않았다). React · xyflow 에 기대지 않는다.
 */

/** 문서(JSON 직렬화)의 UTF-8 바이트 상한. graph.cvp.run 이 D1 한 행에 담는 크기와 같다. */
export const GRAPH_DOCUMENT_MAX_BYTES = 1024 * 1024;

/** 문서 형식의 버전. 형식이 바뀌면 올리고 화면이 옛 버전을 옮겨 읽는다. */
export const GRAPH_DOCUMENT_VERSION = 1;

/** 노드 kind · 연결선 portType 문자열의 상한. 값 목록은 노드 정의(`lib/nodes/`)가 가진다. */
export const GRAPH_KIND_MAX = 128;
export const GRAPH_PORT_TYPE_MAX = 32;

/**
 * 포트 · 변수의 값 타입. app.cvp.run 의 `PortType` 에서 CVP 노드만 쓰던 `image` · `annotation` · `model` 을 뺐다.
 * 문서 스키마(`graphDocumentSchema`)는 이 목록으로 문서를 거르지 않는다(모르는 값도 받는다).
 */
export const GRAPH_PORT_TYPES = [
  'exec',
  'boolean',
  'integer',
  'float',
  'string',
  'array',
  'object',
  'any',
] as const;
export type GraphPortType = (typeof GRAPH_PORT_TYPES)[number];

export interface GraphViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface GraphVariable {
  id: string;
  name: string;
  type: GraphPortType;
  value: unknown;
  description?: string;
}

export interface SerializedNode {
  id: string;
  kind: string;
  position: {x: number; y: number};
  data: {
    values: Record<string, unknown>;
    label?: string;
    collapsed?: boolean;
  };
  size?: {width: number; height: number};
  parentId?: string;
}

export interface SerializedEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  portType: GraphPortType;
}

/** 문서 본문. 내보낸 `.graph.json` 파일과 graph.cvp.run 의 `graphs.document` 가 이 모양이다. */
export interface GraphDocumentBody {
  version: typeof GRAPH_DOCUMENT_VERSION;
  nodes: SerializedNode[];
  edges: SerializedEdge[];
  variables: GraphVariable[];
  viewport: GraphViewport;
}
