/**
 * 그래프 문서 형식과 상한(docs/guides/document-format.md). graph.cvp.run 의 `src/shared/types/graphs.ts` 에서 문서
 * 부분만 옮겼다(서버 행 타입은 옮기지 않았다). React · xyflow 에 기대지 않는다.
 */

/**
 * 문서(JSON 직렬화)의 UTF-8 바이트 상한. 노드 5,000 · 연결 6,000 문서가 들어가게 잡았다(phase 4 에서 잰 값은
 * docs/guides/document-format.md 의 "상한").
 */
export const GRAPH_DOCUMENT_MAX_BYTES = 8 * 1024 * 1024;

/** 문서 형식의 버전. 형식이 바뀌면 올리고 옛 버전은 읽을 때 올린다(`normalizeDocument`). */
export const GRAPH_DOCUMENT_VERSION = 2;

/** 한 문서의 그래프 · 함수 수와 이름 · 핀 수의 상한. */
export const GRAPH_MAX_GRAPHS = 256;
export const GRAPH_MAX_FUNCTIONS = 255;
export const GRAPH_NAME_MAX = 128;
export const GRAPH_DESCRIPTION_MAX = 2000;
export const GRAPH_FUNCTION_PINS_MAX = 32;

/** 이벤트 그래프(시작 이벤트가 있는 본 그래프)의 id. */
export const MAIN_GRAPH_ID = 'main';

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
    /** 건너뜀. 실행하지 않고 첫 실행 출력으로 지나간다. */
    skipped?: boolean;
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

/** 그래프 하나의 본문. 이벤트 그래프와 함수 본문이 모두 이 모양이다. */
export interface GraphBody {
  id: string;
  nodes: SerializedNode[];
  edges: SerializedEdge[];
  viewport: GraphViewport;
}

/** 함수의 입력 · 출력 핀. */
export interface FunctionPin {
  id: string;
  name: string;
  type: GraphPortType;
  /** 입력이 이어지지 않았을 때의 값. */
  default?: unknown;
}

/** 함수. 본문은 `graphs` 의 `graph` 를 가리킨다. */
export interface GraphFunction {
  id: string;
  name: string;
  description: string;
  inputs: FunctionPin[];
  outputs: FunctionPin[];
  /** 순수 함수. 호출 노드에 실행 핀이 없다. */
  pure: boolean;
  graph: string;
  /** 지역 변수. 호출마다 새로 만든다. */
  variables: GraphVariable[];
  /** 팔레트의 범주. 비우면 `Functions`. */
  category?: string;
  /** 호출 노드의 머리 색. */
  color?: string;
}

/**
 * 문서(버전 2). 내보낸 `.graph.json` 파일이 이 모양이다. 본문은 모두 `graphs` 에 있고, 이벤트 그래프는 id 가
 * `main` 인 그래프다. 함수는 `graph` 로 본문을 가리킨다.
 */
export interface GraphDocument {
  version: typeof GRAPH_DOCUMENT_VERSION;
  graphs: GraphBody[];
  functions: GraphFunction[];
  /** 그래프 변수. 모든 그래프가 함께 쓴다. */
  variables: GraphVariable[];
}

/** 지금 문서의 다른 이름. */
export type GraphDocumentBody = GraphDocument;

/** 옛 문서(버전 1). 그래프 하나뿐이다. 읽을 때 버전 2 로 올린다. */
export interface GraphDocumentV1 {
  version: 1;
  nodes: SerializedNode[];
  edges: SerializedEdge[];
  variables: GraphVariable[];
  viewport: GraphViewport;
}

export const DEFAULT_VIEWPORT: GraphViewport = {x: 0, y: 0, zoom: 1};

/** 버전 1 을 버전 2 로 올린다. 그래프 하나가 `main` 이 되고 함수는 없다. */
export function upgradeDocumentV1(v1: GraphDocumentV1): GraphDocument {
  return {
    version: GRAPH_DOCUMENT_VERSION,
    graphs: [
      {
        id: MAIN_GRAPH_ID,
        nodes: v1.nodes,
        edges: v1.edges,
        viewport: v1.viewport ?? DEFAULT_VIEWPORT,
      },
    ],
    functions: [],
    variables: v1.variables,
  };
}

/** 이벤트 그래프. 없으면 undefined. */
export function mainGraph(doc: GraphDocument): GraphBody | undefined {
  return doc.graphs.find(g => g.id === MAIN_GRAPH_ID);
}
