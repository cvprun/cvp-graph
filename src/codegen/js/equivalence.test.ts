import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

import {describe, expect, it} from 'vitest';

import {generateCode, GENERATOR_KINDS} from '@/codegen';
import {
  fakeFetch,
  FLOW_CASES,
  mapDoc,
  normalizeSampleLogs,
  usesHttp,
  valueDoc,
} from '@/codegen/equivalence.testing';
import type {GraphDocument} from '@/core/document';
import type {HostFetch, RuntimeHost} from '@/core/host';
import {baseNodes} from '@/nodes';
import {createRuntime} from '@/runtime/engine';

/**
 * 일치 시험: 같은 문서를 인터프리터로 돌린 기록과 만든 JavaScript 를 돌린 기록이 같다. 만든 코드는 이 프로세스에서
 * 함수로 읽는다(`export` 와 끝의 자동 실행을 뺀다).
 */

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
  body: string
) => () => Promise<unknown>;

type Main = (host: Record<string, unknown>) => Promise<unknown>;

async function load(code: string): Promise<Main> {
  const body = code
    .replace(/^export /gm, '')
    .replace(/\nif \(import\.meta[\s\S]*$/, '\n');
  return (await new AsyncFunction(`${body}\nreturn main;`)()) as Main;
}

/** 두 쪽에 같은 시계 · 난수 · 기다림 · HTTP 를 준다. */
function testHost(fetch?: HostFetch) {
  let t = 0;
  let seed = 7;
  return {
    now: () => (t += 10),
    random: () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    sleep: (ms: number) =>
      new Promise<void>(resolve => setTimeout(resolve, Math.min(ms, 40))),
    ...(fetch ? {fetch} : {}),
  };
}

type Entry = [string, string];

async function expectSame(
  doc: GraphDocument,
  http = false,
  normalize: (logs: Entry[]) => Entry[] = logs => logs
) {
  const sent: unknown[] = [];
  const fetch = http ? fakeFetch(sent) : undefined;
  const runtime = createRuntime({
    nodes: baseNodes,
    host: {environment: 'server', ...testHost(fetch)} as RuntimeHost,
  });
  const expected = normalize(
    (await runtime.run(doc)).logs.map(l => [l.message, l.level] as Entry)
  );
  const result = generateCode(doc, {language: 'js'});
  expect(result.issues.filter(i => i.severity === 'error')).toEqual([]);
  const actual: Entry[] = [];
  const main = await load(result.code);
  await main({
    ...testHost(fetch),
    log: (message: string, level: string) => actual.push([message, level]),
  });
  expect(normalize(actual), result.code).toEqual(expected);
  if (http) expect(sent.slice(0, sent.length / 2)).toEqual(sent.slice(sent.length / 2));
  return expected;
}

describe('samples', () => {
  const dir = join(__dirname, '../../../public/samples');
  const files = readdirSync(dir).filter(f => f.endsWith('.graph.json'));
  it.each(files)('%s', async file => {
    const sample = JSON.parse(readFileSync(join(dir, file), 'utf8')) as GraphDocument;
    const logs = await expectSame(sample, usesHttp(sample), normalizeSampleLogs);
    expect(logs.length).toBeGreaterThan(0);
  });
});

describe('value nodes', () => {
  const pureDefs = baseNodes.filter(
    def => def.isPure && !GENERATOR_KINDS.has(def.kind) && def.kind !== 'util/comment'
  );
  it.each(pureDefs.map(d => [d.kind, d] as const))('%s', async (_kind, def) => {
    await expectSame(valueDoc(def, 6, false));
    await expectSame(valueDoc(def, 6, true));
  });

  it('every base node can be exported', () => {
    const missing = baseNodes
      .filter(def => !GENERATOR_KINDS.has(def.kind) && !def.emit?.js)
      .map(def => def.kind);
    expect(missing).toEqual([]);
  });
});

describe('flow', () => {
  it.each(FLOW_CASES.map(c => [c.name, c] as const))('%s', async (_name, c) => {
    await expectSame(c.doc(), c.http);
  });

  it('ends with the error that stopped the run', async () => {
    const logs = await expectSame(
      FLOW_CASES.find(c => c.name === 'stops with an error log')!.doc()
    );
    expect(logs.at(-1)).toEqual(['nope', 'error']);
  });

  it('notes in a comment that the map ran on threads', () => {
    const {code} = generateCode(mapDoc('thread'), {language: 'js'});
    expect(code).toContain(
      '// Ran on worker threads in the editor; runs concurrently here.'
    );
  });
});
