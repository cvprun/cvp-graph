import {
  upgradeDocumentV1,
  type GraphDocument,
  type GraphDocumentV1,
  type GraphFunction,
} from '@/core/document';
import {
  calledFunctionId,
  createDefResolver,
  FUNCTION_CALL,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
  kindOfNode,
  pinIdsValid,
} from '@/core/functions';
import type {RuntimeEnvironment, RuntimeHost} from '@/core/host';
import {detectEnvironment} from '@/core/host';
import type {NodeLookup} from '@/core/registry';
import {lookupOf} from '@/core/registry';

/**
 * 실행 전에 그래프를 보고 찾은 문제(docs/guides/document-format.md 의 "문제 목록"). 화면은 `messageKey` 를
 * 번역하고, 번역이 없으면 `message`(영어)를 보인다.
 */

export type GraphIssueCode =
  | 'unknown-node'
  | 'missing-node'
  | 'unknown-port'
  | 'backend-unavailable'
  | 'frontend-only'
  | 'host-missing'
  | 'unknown-function'
  | 'duplicate-function-name'
  | 'function-graph-missing'
  | 'function-pin-invalid'
  | 'pure-side-effect'
  | 'no-return-path';

export interface GraphIssue {
  code: GraphIssueCode;
  severity: 'error' | 'warning';
  /** 문제가 있는 노드. */
  nodeId?: string;
  edgeId?: string;
  /** 문제가 있는 그래프(문서를 검증할 때). */
  graphId?: string;
  /** 문제가 있는 함수. */
  functionId?: string;
  /** 영어 문구. */
  message: string;
  /** 번역 키(`graph.issues.<code>`). */
  messageKey: string;
  /** 번역에 넣을 값. */
  params: Record<string, string>;
}

/** 검증이 보는 그래프의 최소 모양(편집기 노드 · 실행 모델 · 저장 형식 어느 것이든). */
export interface IssueGraph {
  nodes: readonly {
    id: string;
    kind?: string;
    data?: {kind?: string; values?: unknown};
  }[];
  edges: readonly {
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }[];
}

type IssueNode = IssueGraph['nodes'][number];

export interface ValidateOptions {
  nodes: NodeLookup;
  /** 실행할 곳. 서버 전용 · 화면 전용 노드를 이것으로 가린다. */
  host?: RuntimeHost;
  /** 문서의 함수. 함수 노드의 핀을 서명에서 읽는다. */
  functions?: readonly GraphFunction[];
  /** 이 그래프가 본문인 함수. */
  functionId?: string;
}

function issue(
  code: GraphIssueCode,
  severity: GraphIssue['severity'],
  message: string,
  params: Record<string, string>,
  ids: {nodeId?: string; edgeId?: string; functionId?: string}
): GraphIssue {
  return {code, severity, message, messageKey: `graph.issues.${code}`, params, ...ids};
}

/** 함수를 부르는 병렬 노드. */
const PARALLEL_MAP = 'parallel/map';

const kindOf = kindOfNode;

export function validateGraph(
  graph: IssueGraph,
  options: ValidateOptions
): GraphIssue[] {
  const resolver = createDefResolver(lookupOf(options.nodes), options.functions ?? []);
  const getDef = (node: IssueNode) => resolver.def(node, options.functionId);
  const environment: RuntimeEnvironment =
    options.host?.environment ?? detectEnvironment();
  const issues: GraphIssue[] = [];
  const byId = new Map(graph.nodes.map(n => [n.id, n]));

  for (const node of graph.nodes) {
    const kind = kindOf(node);
    const def = getDef(node);
    if (
      (kind === FUNCTION_CALL || kind === PARALLEL_MAP) &&
      options.functions &&
      !resolver.functions.has(calledFunctionId(node))
    ) {
      const functionId = calledFunctionId(node);
      issues.push(
        issue(
          'unknown-function',
          'error',
          functionId
            ? `The called function does not exist (${functionId}).`
            : 'No function is selected.',
          {functionId},
          {nodeId: node.id}
        )
      );
    }
    if (!def) {
      issues.push(
        issue(
          'unknown-node',
          'error',
          `Unknown node "${kind}"`,
          {kind},
          {nodeId: node.id}
        )
      );
      continue;
    }
    const where = def.runtime ?? 'any';
    if (where === 'backend' && environment !== 'server' && !options.host?.callBackend) {
      issues.push(
        issue(
          'backend-unavailable',
          'error',
          `${def.label} runs only on a server, and no server is connected.`,
          {kind, label: def.label},
          {nodeId: node.id}
        )
      );
    }
    for (const capability of def.requires ?? []) {
      if (options.host?.[capability]) continue;
      issues.push(
        issue(
          'host-missing',
          'error',
          `${def.label} needs ${capability} from the host, and the host does not provide it.`,
          {kind, label: def.label, capability},
          {nodeId: node.id}
        )
      );
    }
    if (where === 'frontend' && environment !== 'browser') {
      issues.push(
        issue(
          'frontend-only',
          'error',
          `${def.label} runs only in a browser.`,
          {kind, label: def.label},
          {nodeId: node.id}
        )
      );
    }
  }

  for (const edge of graph.edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) {
      issues.push(
        issue(
          'missing-node',
          'warning',
          'A wire points to a node that does not exist.',
          {},
          {edgeId: edge.id}
        )
      );
      continue;
    }
    const sourceDef = getDef(source);
    const targetDef = getDef(target);
    const badSource =
      sourceDef && !sourceDef.outputs.some(p => p.id === (edge.sourceHandle ?? ''));
    const badTarget =
      targetDef && !targetDef.inputs.some(p => p.id === (edge.targetHandle ?? ''));
    if (badSource || badTarget) {
      const nodeId = badSource ? source.id : target.id;
      const pin = (badSource ? edge.sourceHandle : edge.targetHandle) ?? '';
      issues.push(
        issue(
          'unknown-port',
          'warning',
          `A wire is attached to a pin that does not exist (${pin}).`,
          {pin},
          {nodeId, edgeId: edge.id}
        )
      );
    }
  }
  return issues;
}

/** 함수마다 본 문제: 본문 그래프 · 핀 id · 순수 함수의 부작용 · 반환에 닿지 않는 끝. */
function validateFunctions(doc: GraphDocument, options: ValidateOptions): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const resolver = createDefResolver(lookupOf(options.nodes), doc.functions);
  const names = new Map<string, string>();
  for (const fn of doc.functions) {
    const ids = {functionId: fn.id};
    const params = {name: fn.name};
    const seen = names.get(fn.name);
    if (seen !== undefined) {
      issues.push(
        issue(
          'duplicate-function-name',
          'error',
          `Two functions are named "${fn.name}".`,
          params,
          ids
        )
      );
    } else names.set(fn.name, fn.id);
    if (!pinIdsValid(fn.inputs) || !pinIdsValid(fn.outputs)) {
      issues.push(
        issue(
          'function-pin-invalid',
          'error',
          `"${fn.name}" has an empty, repeated or reserved pin id.`,
          params,
          ids
        )
      );
    }
    const graph = doc.graphs.find(g => g.id === fn.graph);
    if (!graph) {
      issues.push(
        issue(
          'function-graph-missing',
          'error',
          `The body of "${fn.name}" is missing.`,
          params,
          ids
        )
      );
      continue;
    }
    const defOf = (node: IssueNode) => resolver.def(node, fn.id);
    const hasExec = (node: IssueNode) => {
      const def = defOf(node);
      return !!def && [...def.inputs, ...def.outputs].some(p => p.type === 'exec');
    };
    if (fn.pure) {
      for (const node of graph.nodes) {
        const kind = kindOf(node);
        if (kind === FUNCTION_ENTRY || kind === FUNCTION_RETURN || !hasExec(node))
          continue;
        issues.push(
          issue(
            'pure-side-effect',
            'warning',
            `The pure function "${fn.name}" contains a node that runs on the execution wire.`,
            params,
            {...ids, nodeId: node.id}
          )
        );
      }
      continue;
    }
    if (fn.outputs.length === 0) continue;
    // 함수 입력에서 실행선을 따라가며 나가는 실행선이 없는 끝을 찾는다. 반환 · 중단 · 계속이 아닌 끝은 반환에 닿지 않는다.
    const entry = graph.nodes.find(n => kindOf(n) === FUNCTION_ENTRY);
    if (!entry) continue;
    const execEdges = graph.edges.filter(e => {
      const source = graph.nodes.find(n => n.id === e.source);
      const def = source ? defOf(source) : undefined;
      return def?.outputs.find(p => p.id === e.sourceHandle)?.type === 'exec';
    });
    const next = new Map<string, string[]>();
    for (const edge of execEdges)
      next.set(edge.source, [...(next.get(edge.source) ?? []), edge.target]);
    const visited = new Set<string>();
    const stack = [entry.id];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const node = graph.nodes.find(n => n.id === id);
      if (!node) continue;
      const targets = next.get(id) ?? [];
      const kind = kindOf(node);
      const ends =
        kind === FUNCTION_RETURN || kind === 'flow/break' || kind === 'flow/continue';
      if (targets.length === 0 && !ends) {
        issues.push(
          issue(
            'no-return-path',
            'warning',
            `A path in "${fn.name}" ends without reaching Return, so the outputs keep their defaults.`,
            params,
            {...ids, nodeId: id}
          )
        );
      }
      stack.push(...targets);
    }
  }
  return issues;
}

/**
 * 저장 형식의 문서를 검증한다. 모든 그래프와 함수를 보고, 문제마다 `graphId` 를 붙인다. 버전 1 문서도 받는다.
 */
export function validateDocument(
  source: GraphDocument | GraphDocumentV1,
  options: ValidateOptions
): GraphIssue[] {
  const doc = source.version === 1 ? upgradeDocumentV1(source) : source;
  const owners = new Map(doc.functions.map(f => [f.graph, f.id]));
  return [
    ...doc.graphs.flatMap(graph =>
      validateGraph(graph, {
        ...options,
        functions: doc.functions,
        functionId: owners.get(graph.id),
      }).map(i => ({...i, graphId: graph.id}))
    ),
    ...validateFunctions(doc, options).map(i => ({
      ...i,
      graphId: doc.functions.find(f => f.id === i.functionId)?.graph,
    })),
  ];
}
