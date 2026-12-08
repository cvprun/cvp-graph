import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

import {describe, expect, it} from 'vitest';

import {GENERATOR_KINDS} from '@/codegen';
import {fakeFetch, FLOW_CASES, usesHttp, valueDoc} from '@/codegen/equivalence.testing';
import type {GraphDocument} from '@/core/document';
import type {RuntimeHost} from '@/core/host';
import {baseNodes} from '@/nodes';
import {createRuntime} from '@/runtime/engine';
import type {DebugController} from '@/runtime/interpreter';

/**
 * 감시 시험: 기본 노드는 모두 두 가지로 시험된다.
 *
 * 1. 노드 · 실행 시험(`src/nodes/` · `src/runtime/` 의 `*.test.ts`)이 그 kind 를 이름으로 불러 결과를 본다
 * 2. 코드 내보내기의 일치 시험(`js/` · `python/equivalence.test.ts`)이 쓰는 문서 안에서 그 노드가 실제로 실행된다.
 *    일치 시험은 그 문서를 인터프리터와 만든 JavaScript · Python 으로 돌려 기록을 견준다
 *
 * 새 노드를 더하고 이 시험이 실패하면 두 곳에 시험을 더한다. 실행되지 않는 노드만 까닭과 함께 `NOT_RUN` 에 둔다.
 */

const NOT_RUN: Record<string, string> = {
  'util/comment': '캔버스의 메모 영역이다. 핀이 없고 실행되지 않는다',
  'util/memo': '캔버스에 붙이는 메모다. 핀이 없고 실행되지 않는다',
  'util/bookmark': '그래프 안의 자리 표시다. 핀이 없고 실행되지 않는다',
};

const ROOT = join(__dirname, '../..');
const SAMPLES = join(ROOT, 'public/samples');

/** 일치 시험이 쓰는 문서 전부. 두 일치 시험 파일과 같은 목록이다. */
function equivalenceDocs(): {name: string; doc: GraphDocument; http: boolean}[] {
  const samples = readdirSync(SAMPLES)
    .filter(f => f.endsWith('.graph.json'))
    .map(f => {
      const doc = JSON.parse(readFileSync(join(SAMPLES, f), 'utf8')) as GraphDocument;
      return {name: f, doc, http: usesHttp(doc)};
    });
  const values = baseNodes
    .filter(
      def => def.isPure && !GENERATOR_KINDS.has(def.kind) && def.kind !== 'util/comment'
    )
    .flatMap(def => [
      {name: `${def.kind} literal`, doc: valueDoc(def, 6, false), http: false},
      {name: `${def.kind} connected`, doc: valueDoc(def, 6, true), http: false},
    ]);
  const flows = FLOW_CASES.map(c => ({name: c.name, doc: c.doc(), http: !!c.http}));
  return [...samples, ...values, ...flows];
}

/** 문서들을 인터프리터로 돌려 실행된 kind 와, 문서에 들어 있는 kind 를 모은다. */
async function collectKinds() {
  const ran = new Set<string>();
  const present = new Set<string>();
  // 건너뛴 노드(`skipped`)는 흐름만 넘기므로 실행으로 세지 않는다.
  const record = (node: {data: {kind: string; skipped?: boolean}}) => {
    if (!node.data.skipped) ran.add(node.data.kind);
  };
  const debug: DebugController = {
    beforeNode: (_run, node) => record(node),
    afterNode: (_run, node) => record(node),
  };
  for (const c of equivalenceDocs()) {
    for (const graph of c.doc.graphs) for (const n of graph.nodes) present.add(n.kind);
    const runtime = createRuntime({
      nodes: baseNodes,
      host: {
        environment: 'server',
        sleep: async () => {},
        ...(c.http ? {fetch: fakeFetch()} : {}),
      } as RuntimeHost,
    });
    await runtime.run(c.doc, {debug});
  }
  return {ran, present};
}

/** 노드 · 실행 시험 파일의 글. 노드 목록만 보는 `registry.test.ts` 는 뺀다. */
function unitTestText(): string {
  return ['src/nodes', 'src/runtime']
    .flatMap(dir =>
      readdirSync(join(ROOT, dir))
        .filter(f => f.endsWith('.test.ts') && f !== 'registry.test.ts')
        .map(f => readFileSync(join(ROOT, dir, f), 'utf8'))
    )
    .join('\n');
}

describe('every base node is tested', () => {
  const kinds = baseNodes.map(def => def.kind);
  const runnable = kinds.filter(kind => !(kind in NOT_RUN));

  it('runs in the code export equivalence tests', async () => {
    const {ran, present} = await collectKinds();
    expect(runnable.filter(kind => !ran.has(kind))).toEqual([]);
    // 실행되지 않는 노드도 문서에 섞여 내보내기를 거치고, 정말로 실행되지 않는다.
    expect(Object.keys(NOT_RUN).filter(kind => !present.has(kind))).toEqual([]);
    expect(Object.keys(NOT_RUN).filter(kind => ran.has(kind))).toEqual([]);
  });

  it('is named by a node or runtime test', () => {
    const text = unitTestText();
    expect(runnable.filter(kind => !text.includes(`'${kind}'`))).toEqual([]);
  });

  it('leaves out only nodes that have no pins', () => {
    for (const kind of Object.keys(NOT_RUN)) {
      const def = baseNodes.find(d => d.kind === kind);
      expect(def, kind).toBeDefined();
      expect([...(def?.inputs ?? []), ...(def?.outputs ?? [])], kind).toEqual([]);
    }
  });
});
