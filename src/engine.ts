/**
 * 엔진 · 문서 형식의 공개 진입점(`@cvprun/graph/engine`, docs/guides/api.md). React · DOM 없이 돈다. Worker ·
 * CLI 가 문서를 검증하고 실행할 때 이것만 가져온다. 실행 중에 가져오는 npm 패키지는 `zod` 뿐이다
 * (`src/boundary.test.ts`).
 */

// 실행
export {
  customEventName,
  findCustomEvents,
  findDefaultEntries,
  findEventEntries,
  GraphEngine,
  type EngineHooks,
  type EngineResult,
} from '@/lib/engine';

// 노드 정의와 레지스트리
export {allNodeDefs} from '@/lib/nodes';
export {findConversion} from '@/lib/nodes/cast';
export {getAllNodeDefs, getNodeDef, getNodeDefsByCategory} from '@/lib/registry';
export {
  CATEGORY_COLORS,
  EVENT_PAYLOAD_VARIABLE,
  PORT_COLORS,
  portTypeToEdgeType,
  shapeToNodeType,
  type ExecutionContext,
  type NodeDef,
  type NodeOptionDef,
  type NodeShape,
  type PortDef,
  type PortType,
} from '@/lib/schema';

// 문서
export {
  configureStrictCsp,
  emptyGraphDocument,
  graphDocumentSchema,
  type GraphDocumentInput,
} from '@/lib/document-schema';
export {
  deserializeGraph,
  migrateKind,
  normalizeDocument,
  serializeGraph,
  type DeserializedGraph,
} from '@/lib/serialization';
export {hasDocumentChange, type EditorDocument} from '@/lib/document-change';
export {
  GRAPH_DOCUMENT_MAX_BYTES,
  GRAPH_DOCUMENT_VERSION,
  GRAPH_KIND_MAX,
  GRAPH_PORT_TYPE_MAX,
  GRAPH_PORT_TYPES,
  type GraphDocumentBody,
  type GraphPortType,
  type GraphVariable,
  type GraphViewport,
  type SerializedEdge,
  type SerializedNode,
} from '@/types/document';
export type {
  BlueprintEdge,
  BlueprintEdgeData,
  BlueprintNode,
  BlueprintNodeData,
  ExecutionLogEntry,
} from '@/types/graph';

// 검증 · 변수
export {areTypesCompatible, hasPath, isValidConnection} from '@/lib/validation';
export {defaultValueForType, nextVariableName, VARIABLE_TYPES} from '@/lib/variables';

// 문구 해석(`t` 를 받는 순수 함수)
export {
  resolveCategoryLabel,
  resolveChoiceLabel,
  resolveNodeDescription,
  resolveNodeLabel,
  resolveOptionLabel,
  resolvePortLabel,
} from '@/lib/i18n';
