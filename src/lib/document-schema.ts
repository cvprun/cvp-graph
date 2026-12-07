import {z} from 'zod';

import {
  GRAPH_DOCUMENT_VERSION,
  GRAPH_KIND_MAX,
  GRAPH_PORT_TYPE_MAX,
  type GraphDocumentBody,
} from '@/types/document';

/**
 * 그래프 문서 스키마(docs/guides/document-format.md). graph.cvp.run 의 `src/shared/schemas/graph.ts` 에서 문서 부분만
 * 옮겼다. 문서는 모양만 본다. 노드 kind · portType 의 값 목록은 노드 정의가 가지므로 검사하지 않고, 모르는 키는
 * 버리지 않는다(`looseObject`). 바이트 상한(`GRAPH_DOCUMENT_MAX_BYTES`)은 부르는 쪽이 직렬화한 뒤 본다.
 */

function buildGraphDocumentSchema() {
  /** 노드 · 연결선 · 변수의 id. xyflow 가 만든 문자열이다. */
  const idSchema = z.string().min(1).max(256);

  const pointSchema = z.looseObject({x: z.number(), y: z.number()});

  const nodeSchema = z.looseObject({
    id: idSchema,
    kind: z.string().min(1).max(GRAPH_KIND_MAX),
    position: pointSchema,
    data: z.looseObject({
      values: z.record(z.string(), z.unknown()),
      label: z.string().optional(),
      collapsed: z.boolean().optional(),
    }),
    size: z.looseObject({width: z.number(), height: z.number()}).optional(),
    parentId: idSchema.optional(),
  });

  const edgeSchema = z.looseObject({
    id: idSchema,
    source: idSchema,
    sourceHandle: z.string().max(256),
    target: idSchema,
    targetHandle: z.string().max(256),
    portType: z.string().min(1).max(GRAPH_PORT_TYPE_MAX),
  });

  const variableSchema = z.looseObject({
    id: idSchema,
    name: z.string().max(256),
    type: z.string().min(1).max(GRAPH_PORT_TYPE_MAX),
    value: z.unknown(),
    description: z.string().optional(),
  });

  return z.looseObject({
    version: z.literal(GRAPH_DOCUMENT_VERSION),
    nodes: z.array(nodeSchema),
    edges: z.array(edgeSchema),
    variables: z.array(variableSchema),
    viewport: z.looseObject({x: z.number(), y: z.number(), zoom: z.number()}),
  });
}

/**
 * 문서 스키마. 처음 검사할 때 만든다(`z.lazy`). zod 4 는 객체 스키마를 만들 때 `new Function` 으로 eval 이 되는지
 * 떠보고, 엄격한 CSP(`script-src 'self'`)는 그 시도를 위반으로 보고한다. 모듈을 읽기만 해서는 떠보지 않게 하고,
 * 그런 CSP 의 host 는 처음 검사하기 전에 `configureStrictCsp()` 를 부른다(docs/guides/document-format.md).
 */
export const graphDocumentSchema = z.lazy(buildGraphDocumentSchema);

/**
 * 엄격한 CSP(`'unsafe-eval'` 없음)에서 쓸 때 앱을 띄우며 한 번 부른다. 이 패키지가 쓰는 zod 의 JIT(eval 시도)를
 * 끈다. 검사 결과는 같다. zod 설정은 전역이라 같은 zod 를 쓰는 host 의 다른 스키마에도 적용된다.
 */
export function configureStrictCsp(): void {
  z.config({jitless: true});
}

/** 빈 문서. */
export function emptyGraphDocument(): GraphDocumentBody {
  return {
    version: GRAPH_DOCUMENT_VERSION,
    nodes: [],
    edges: [],
    variables: [],
    viewport: {x: 0, y: 0, zoom: 1},
  };
}

export type GraphDocumentInput = z.output<typeof graphDocumentSchema>;
