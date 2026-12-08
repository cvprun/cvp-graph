/**
 * 엔진 · 문서 형식의 공개 진입점(`@cvprun/graph/engine`, docs/guides/api.md). React · DOM 없이 돈다. Worker ·
 * CLI 가 문서를 검증하고 실행할 때 이것만 가져온다. 실행 중에 가져오는 npm 패키지는 `zod` 뿐이다
 * (`src/boundary.test.ts`).
 */

// 실행
export {
  createRuntime,
  customEventName,
  DEFAULT_MAX_STEPS,
  findCustomEvents,
  findDefaultEntries,
  findEventEntries,
  functionModels,
  GraphEngine,
  GraphRuntimeError,
  LoopSignal,
  ReturnSignal,
  type DebugController,
  type EngineHooks,
  type EngineResult,
  type FunctionModel,
  type GraphRuntime,
  type ParallelProgress,
  type RunnableGraph,
  type RunnableModel,
  type RunOptions,
  type RunResult,
  type RuntimeOptions,
} from '@/runtime/engine';

// 디버그
export {
  DebugSession,
  type CallFrameInfo,
  type DebugCommand,
  type DebugSessionOptions,
  type NodeRef,
  type PausedState,
  type WatchEntry,
  type WatchSpec,
} from '@/runtime/debug';
export {NodeFailure} from '@/core/errors';

// 제어 흐름
export {
  CONTROL_FLOW,
  CONTROL_FLOW_BY_KIND,
  emptyValue,
  skippedOutputs,
  STRUCTURAL_KINDS,
  TICK_MAX_COUNT,
  type ControlRole,
  type ControlSpec,
} from '@/core/control';

// 함수
export {
  calledFunctionId,
  createDefResolver,
  createFunction,
  DEFAULT_MAX_CALL_DEPTH,
  extractFunction,
  FUNCTION_CALL,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
  functionNodeDef,
  pinIdsValid,
  typesFit,
  updateFunctionSignature,
  type DefResolver,
  type ExtractFailure,
  type ExtractResult,
  type NewFunction,
  type SignatureChange,
} from '@/core/functions';

// 병렬 · 작업자 스레드
export {isolationOf, type Isolation, type IsolationReason} from '@/runtime/isolation';
export {
  PARALLEL_MAX_CONCURRENCY,
  parallelLimit,
  runTogether,
} from '@/runtime/interpreter';
export {
  WorkerPool,
  WorkerTaskError,
  type WorkerTask,
  type WorkerTaskResult,
} from '@/runtime/worker-pool';
export {
  isPortable,
  WORKER_PROTOCOL_VERSION,
  type MainToWorker,
  type WorkerProgram,
  type WorkerToMain,
} from '@/runtime/worker-protocol';

// HTTP 요청
export {
  DEFAULT_FETCH_MAX_BYTES,
  DEFAULT_FETCH_TIMEOUT_MS,
  FetchPolicyError,
  restrictFetch,
  type FetchPolicy,
  type FetchPolicyCode,
  type StandardFetch,
} from '@/core/fetch';
export {HTTP_MAX_RESPONSE_BYTES} from '@/nodes/network';

// 호스트
export {
  defaultSleep,
  detectEnvironment,
  resolveHost,
  type BackendCall,
  type HostFetch,
  type HostFetchInit,
  type HostResponse,
  type NodeRuntime,
  type ResolvedHost,
  type RuntimeEnvironment,
  type RuntimeHost,
  type WorkerLike,
} from '@/core/host';

// 노드 정의와 레지스트리
export {
  coerceInput,
  defineNode,
  t,
  type InputValues,
  type NodeRunArgs,
  type NodeSpec,
  type OutputValues,
  type PortOptions,
  type PortSpec,
} from '@/core/define-node';
export {createNodeRegistry, type NodeLookup, type NodeRegistry} from '@/core/registry';
export {allNodeDefs, baseNodes} from '@/nodes';
export {findConversion} from '@/nodes/cast';
export {getAllNodeDefs, getNodeDef, getNodeDefsByCategory} from '@/nodes/registry';
export {
  CATEGORY_COLORS,
  EVENT_PAYLOAD_VARIABLE,
  PORT_COLORS,
  portTypeToEdgeType,
  shapeToNodeType,
  type ExecutionContext,
  type HostCapability,
  type LogLevel,
  type NodeDef,
  type NodeEmit,
  type NodeEmitContext,
  type NodeEmitFn,
  type NodeOptionDef,
  type NodeShape,
  type PortDef,
  type PortType,
} from '@/core/schema';

// 문제 목록
export {
  validateDocument,
  validateGraph,
  type GraphIssue,
  type GraphIssueCode,
  type IssueGraph,
  type ValidateOptions,
} from '@/core/issues';

// 문서
export {
  configureStrictCsp,
  emptyGraphDocument,
  graphDocumentSchema,
  type GraphDocumentInput,
} from '@/core/document-schema';
export {
  deserializeBody,
  deserializeGraph,
  migrateKind,
  normalizeDocument,
  serializeGraph,
  type DeserializedGraph,
} from '@/core/serialization';
export {hasDocumentChange, type EditorDocument} from '@/core/document-change';
export {
  DEFAULT_VIEWPORT,
  GRAPH_DESCRIPTION_MAX,
  GRAPH_DOCUMENT_MAX_BYTES,
  GRAPH_DOCUMENT_VERSION,
  GRAPH_FUNCTION_PINS_MAX,
  GRAPH_KIND_MAX,
  GRAPH_MAX_FUNCTIONS,
  GRAPH_MAX_GRAPHS,
  GRAPH_NAME_MAX,
  GRAPH_PORT_TYPE_MAX,
  GRAPH_PORT_TYPES,
  MAIN_GRAPH_ID,
  mainGraph,
  upgradeDocumentV1,
  type FunctionPin,
  type GraphBody,
  type GraphDocument,
  type GraphDocumentBody,
  type GraphDocumentV1,
  type GraphFunction,
  type GraphPortType,
  type GraphVariable,
  type GraphViewport,
  type SerializedEdge,
  type SerializedNode,
} from '@/core/document';
export type {
  ExecutionLogEntry,
  GraphConnection,
  GraphEdge,
  GraphEdgeData,
  GraphNode,
  GraphNodeData,
} from '@/core/graph';
export type {
  BlueprintEdge,
  BlueprintEdgeData,
  BlueprintNode,
  BlueprintNodeData,
} from '@/types/graph';

// 검증 · 변수
export {areTypesCompatible, hasPath, isValidConnection} from '@/core/validation';
export {defaultValueForType, nextVariableName, VARIABLE_TYPES} from '@/core/variables';

// 문구 해석(`t` 를 받는 순수 함수)
export {
  resolveCategoryLabel,
  resolveChoiceLabel,
  resolveNodeDescription,
  resolveNodeLabel,
  resolveOptionLabel,
  resolvePortLabel,
} from '@/core/i18n';
