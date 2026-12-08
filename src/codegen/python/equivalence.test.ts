import {spawnSync} from 'node:child_process';
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import {generateCode, GENERATOR_KINDS} from '@/codegen';
import {
  fakeFetch,
  FLOW_CASES,
  normalizeSampleLogs,
  usesHttp,
  VALUES,
  valueDoc,
} from '@/codegen/equivalence.testing';
import type {GraphDocument} from '@/core/document';
import type {RuntimeHost} from '@/core/host';
import type {PortType} from '@/core/schema';
import {baseNodes} from '@/nodes';
import {createRuntime} from '@/runtime/engine';

/**
 * 일치 시험: 같은 문서를 인터프리터로 돌린 기록과 만든 Python 을 `python3` 로 돌린 기록이 같다. `python3` 가 없으면
 * 건너뛴다. 모든 문서를 한 번의 `python3` 실행으로 돈다. Python 에는 `undefined` 와 `null` 의 구별이 없어
 * 값 묶음에서 둘을 뺀다(docs/guides/codegen.md). 삼각 함수는 C 라이브러리마다 마지막 자리가 달라 수는 상대 오차
 * 1e-15 까지 같게 본다.
 */

const HAS_PYTHON = spawnSync('python3', ['--version']).status === 0;

const POOLS: Record<PortType, unknown[]> = Object.fromEntries(
  Object.entries(VALUES).map(([type, pool]) => [
    type,
    pool
      .filter(v => v !== null && v !== undefined)
      .map(v => (Array.isArray(v) ? v.filter(item => item !== null) : v)),
  ])
) as Record<PortType, unknown[]>;

type Entry = [string, string];

interface Case {
  name: string;
  doc: GraphDocument;
  http?: boolean;
  /** 두 쪽이 다르게 남기는 기록을 맞춘다(견본). */
  normalize?: (logs: Entry[]) => Entry[];
}

const samplesDir = join(__dirname, '../../../public/samples');
const samples: Case[] = readdirSync(samplesDir)
  .filter(f => f.endsWith('.graph.json'))
  .map(f => {
    const doc = JSON.parse(readFileSync(join(samplesDir, f), 'utf8')) as GraphDocument;
    return {
      name: `sample ${f}`,
      doc,
      http: usesHttp(doc),
      normalize: normalizeSampleLogs<Entry>,
    };
  });
const valueDefs = baseNodes.filter(
  def => def.isPure && !GENERATOR_KINDS.has(def.kind) && def.kind !== 'util/comment'
);
const values: Case[] = valueDefs.flatMap(def => [
  {name: `${def.kind} literal`, doc: valueDoc(def, 6, false, POOLS)},
  {name: `${def.kind} connected`, doc: valueDoc(def, 6, true, POOLS)},
]);
const flows: Case[] = FLOW_CASES.map(c => ({name: c.name, doc: c.doc(), http: c.http}));
const ALL = [...samples, ...values, ...flows];

/** 인터프리터와 같은 시계 · 난수 · 기다림 · HTTP. `js/equivalence.test.ts` 의 것과 같다. */
const DRIVER = `
import asyncio, importlib.util, json, sys, traceback

async def fake_fetch(url, init):
    if url.endswith("missing"):
        return {"status": 404, "headers": {"content-type": "text/plain"}, "text": "no"}
    if url.endswith("down"):
        raise Exception("offline")
    return {"status": 200, "headers": {"content-type": "application/json"}, "text": '{"name":"Ada"}'}

async def run(case):
    logs = []
    state = {"t": 0, "seed": 7}
    def now():
        state["t"] += 10
        return state["t"]
    def rand():
        state["seed"] = state["seed"] * 16807 % 2147483647
        return state["seed"] / 2147483647
    async def sleep(ms):
        await asyncio.sleep(min(ms, 40) / 1000)
    host = {"log": lambda m, l: logs.append([m, l]), "now": now, "random": rand, "sleep": sleep}
    if case.get("http"):
        host["fetch"] = fake_fetch
    try:
        spec = importlib.util.spec_from_file_location(case["module"], case["path"])
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        await module.main(host)
    except BaseException:
        logs.append([traceback.format_exc(), "crash"])
    return logs

async def main():
    cases = json.load(open(sys.argv[1]))
    out = {}
    for case in cases:
        out[case["name"]] = await run(case)
    print(json.dumps(out))

asyncio.run(main())
`;

const expected = new Map<string, Entry[]>();
const codes = new Map<string, string>();
let actual: Record<string, Entry[]> = {};
let dir = '';

beforeAll(async () => {
  for (const c of ALL) {
    const runtime = createRuntime({
      nodes: baseNodes,
      host: {
        environment: 'server',
        ...testHost(),
        ...(c.http ? {fetch: fakeFetch()} : {}),
      } as RuntimeHost,
    });
    const result = await runtime.run(c.doc);
    expected.set(
      c.name,
      result.logs.map(l => [l.message, l.level])
    );
    const generated = generateCode(c.doc, {language: 'python'});
    expect(
      generated.issues.filter(i => i.severity === 'error'),
      c.name
    ).toEqual([]);
    codes.set(c.name, generated.code);
  }
  if (!HAS_PYTHON) return;
  dir = mkdtempSync(join(tmpdir(), 'cvp-graph-py-'));
  const list = ALL.map((c, i) => {
    const path = join(dir, `case_${i}.py`);
    writeFileSync(path, codes.get(c.name) ?? '');
    return {name: c.name, module: `case_${i}`, path, http: c.http ?? false};
  });
  writeFileSync(join(dir, 'cases.json'), JSON.stringify(list));
  writeFileSync(join(dir, 'driver.py'), DRIVER);
  const run = spawnSync(
    'python3',
    ['-I', join(dir, 'driver.py'), join(dir, 'cases.json')],
    {
      encoding: 'utf8',
      timeout: 120_000,
      maxBuffer: 64 * 1024 * 1024,
    }
  );
  if (run.status !== 0) throw new Error(`python3 failed: ${run.stderr}`);
  actual = JSON.parse(run.stdout) as Record<string, Entry[]>;
}, 180_000);

afterAll(() => {
  if (dir) rmSync(dir, {recursive: true, force: true});
});

function testHost() {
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
  };
}

/** 마지막 자리만 다른 수는 기대한 글자로 바꾼다. */
function closeNumbers(got: Entry[] | undefined, want: Entry[] | undefined) {
  return got?.map((entry, i): Entry => {
    const other = want?.[i];
    if (!other || entry[0] === other[0] || entry[1] !== other[1]) return entry;
    const a = Number(entry[0]);
    const b = Number(other[0]);
    const near =
      /^-?[\d.e+-]+$/.test(entry[0]) &&
      Number.isFinite(a) &&
      Number.isFinite(b) &&
      Math.abs(a - b) <= 1e-15 * Math.max(1, Math.abs(b));
    return near ? other : entry;
  });
}

describe.skipIf(!HAS_PYTHON)('python3 runs the generated code', () => {
  it.each(ALL.map(c => [c.name, c.normalize ?? ((logs: Entry[]) => logs)] as const))(
    '%s',
    (name, normalize) => {
      const want = expected.get(name);
      const got = closeNumbers(actual[name], want);
      expect(got && normalize(got), codes.get(name)).toEqual(want && normalize(want));
    }
  );
});

describe('generated Python', () => {
  it.each(samples.map(c => [c.name] as const))('%s matches the snapshot', name => {
    expect(codes.get(name)).toMatchSnapshot();
  });

  it('every base node can be exported', () => {
    const missing = baseNodes
      .filter(def => !GENERATOR_KINDS.has(def.kind) && !def.emit?.python)
      .map(def => def.kind);
    expect(missing).toEqual([]);
  });
});
