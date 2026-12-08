import type {GraphDocument} from '@/core/document';
import {calledFunctionId, createDefResolver, FUNCTION_CALL} from '@/core/functions';
import type {NodeDef} from '@/core/schema';
import {nodeBadges} from '@/editor/canvas/node-style';
import {functionModels} from '@/runtime/engine';
import {isolationOf, type Isolation} from '@/runtime/isolation';

/**
 * 편집기가 함수에서 알아내는 것: 기다리는 노드가 있는가(비동기) · 작업자 스레드로 보낼 수 있는가 · 어디서 도는가 ·
 * 어디서 부르는가. 부르는 함수까지 따라간다.
 */
export type FunctionRuntime = 'any' | 'frontend' | 'backend' | 'mixed';

export interface FunctionInfo {
  async: boolean;
  isolation: Isolation;
  runtime: FunctionRuntime;
  /** 이 함수를 부르는 노드. */
  usages: {graphId: string; nodeId: string}[];
}

const PARALLEL_MAP = 'parallel/map';

export function analyzeFunction(
  doc: GraphDocument,
  functionId: string,
  nodes: readonly NodeDef[]
): FunctionInfo {
  const byKind = new Map(nodes.map(def => [def.kind, def]));
  const lookup = (kind: string) => byKind.get(kind);
  const resolver = createDefResolver(lookup, doc.functions);
  const fnById = new Map(doc.functions.map(f => [f.id, f]));

  let async = false;
  const runtimes = new Set<'frontend' | 'backend'>();
  const seen = new Set<string>();
  const queue = [functionId];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const fn = fnById.get(id);
    const body = fn ? doc.graphs.find(g => g.id === fn.graph) : undefined;
    for (const node of body?.nodes ?? []) {
      if (node.kind === FUNCTION_CALL || node.kind === PARALLEL_MAP) {
        const callee = calledFunctionId(node);
        if (callee) queue.push(callee);
      }
      const def = resolver.def(node, id);
      if (nodeBadges(node.kind, def).includes('async')) async = true;
      if (def?.runtime === 'frontend' || def?.runtime === 'backend')
        runtimes.add(def.runtime);
    }
  }

  const models = new Map(functionModels(doc, lookup).map(m => [m.fn.id, m]));
  const isolation = isolationOf(functionId, models, (_kind, fid, node) =>
    resolver.def(node, fid)
  );

  const usages = doc.graphs.flatMap(g =>
    g.nodes
      .filter(
        n =>
          (n.kind === FUNCTION_CALL || n.kind === PARALLEL_MAP) &&
          calledFunctionId(n) === functionId
      )
      .map(n => ({graphId: g.id, nodeId: n.id}))
  );

  const runtime: FunctionRuntime =
    runtimes.size === 0 ? 'any' : runtimes.size > 1 ? 'mixed' : [...runtimes][0];
  return {async, isolation, runtime, usages};
}
