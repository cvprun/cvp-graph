import {
  upgradeDocumentV1,
  type GraphDocument,
  type GraphDocumentV1,
} from '@/core/document';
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
  | 'frontend-only';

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

export interface ValidateOptions {
  nodes: NodeLookup;
  /** 실행할 곳. 서버 전용 · 화면 전용 노드를 이것으로 가린다. */
  host?: RuntimeHost;
}

function issue(
  code: GraphIssueCode,
  severity: GraphIssue['severity'],
  message: string,
  params: Record<string, string>,
  ids: {nodeId?: string; edgeId?: string}
): GraphIssue {
  return {code, severity, message, messageKey: `graph.issues.${code}`, params, ...ids};
}

function kindOf(node: IssueGraph['nodes'][number]): string {
  return node.kind ?? node.data?.kind ?? '';
}

export function validateGraph(
  graph: IssueGraph,
  options: ValidateOptions
): GraphIssue[] {
  const getDef = lookupOf(options.nodes);
  const environment: RuntimeEnvironment =
    options.host?.environment ?? detectEnvironment();
  const issues: GraphIssue[] = [];
  const byId = new Map(graph.nodes.map(n => [n.id, n]));

  for (const node of graph.nodes) {
    const kind = kindOf(node);
    const def = getDef(kind);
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
    const sourceDef = getDef(kindOf(source));
    const targetDef = getDef(kindOf(target));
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

/** 저장 형식의 문서를 검증한다. 모든 그래프를 보고, 문제마다 `graphId` 를 붙인다. 버전 1 문서도 받는다. */
export function validateDocument(
  source: GraphDocument | GraphDocumentV1,
  options: ValidateOptions
): GraphIssue[] {
  const doc = source.version === 1 ? upgradeDocumentV1(source) : source;
  return doc.graphs.flatMap(graph =>
    validateGraph(graph, options).map(i => ({...i, graphId: graph.id}))
  );
}
