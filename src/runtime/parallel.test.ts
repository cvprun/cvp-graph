import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {
  GraphDocument,
  GraphFunction,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import {baseNodes} from '@/nodes';
import {DebugSession} from '@/runtime/debug';
import {createRuntime, type RunOptions} from '@/runtime/engine';
import {parallelLimit, PARALLEL_MAX_CONCURRENCY} from '@/runtime/interpreter';

let edgeCount = 0;
const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {}
): SerializedNode => ({id, kind, position: {x: 0, y: 0}, data: {values}});
function wire(spec: string, portType = 'exec'): SerializedEdge {
  const [from, to] = spec.split('>');
  const [source, sourceHandle = 'exec'] = from.split('.');
  const [target, targetHandle = 'exec'] = to.split('.');
  return {
    id: `p${++edgeCount}`,
    source,
    sourceHandle,
    target,
    targetHandle,
    portType: portType as SerializedEdge['portType'],
  };
}
const body = (id: string, nodes: SerializedNode[], edges: SerializedEdge[]) => ({
  id,
  nodes,
  edges,
  viewport: {x: 0, y: 0, zoom: 1},
});
const single = (
  nodes: SerializedNode[],
  edges: SerializedEdge[],
  extra: Partial<GraphDocument> = {}
): GraphDocument => ({
  version: 2,
  graphs: [body('main', nodes, edges)],
  functions: [],
  variables: [],
  ...extra,
});

const print = (id: string, message: string) => node(id, 'debug/print', {message});
const delay = (id: string, seconds: number) =>
  node(id, 'flow/delay', {duration: seconds});

/** 가지 i: delay(초) → print. */
function branches(kind: string, seconds: number[], extraNodes: SerializedNode[] = []) {
  const nodes = [node('s', 'event/on-start'), node('par', kind), print('done', 'done')];
  const edges = [wire('s>par'), wire('par.exec-completed>done')];
  seconds.forEach((sec, i) => {
    nodes.push(delay(`d${i}`, sec), print(`p${i}`, `branch ${i}`));
    edges.push(wire(`par.exec-branch${i}>d${i}`), wire(`d${i}.exec-completed>p${i}`));
  });
  return {nodes: [...nodes, ...extraNodes], edges};
}

/** 가짜 타이머의 시계를 0 에서 시작해 돌리고, 끝날 때까지 시간을 보낸다. */
async function runWithClock(
  document: GraphDocument,
  options: RunOptions = {},
  ms = 10000
) {
  vi.setSystemTime(0);
  const runtime = createRuntime({
    nodes: baseNodes,
    host: {environment: 'server', now: () => Date.now()},
  });
  const pending = runtime.run(document, options);
  await vi.advanceTimersByTimeAsync(ms);
  const result = await pending;
  return {
    ...result,
    messages: result.logs.map(l => l.message),
    times: result.logs.map(l => l.timestamp),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('parallel branches', () => {
  it('runs the wired branches together and continues when all finish', async () => {
    const {nodes, edges} = branches('parallel/branches', [3, 1, 2]);
    const r = await runWithClock(single(nodes, edges));
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['branch 1', 'branch 2', 'branch 0', 'done']);
    // 함께 돌므로 3 초에 모두 끝난다(차례로라면 6 초).
    expect(r.times).toEqual([1000, 2000, 3000, 3000]);
  });

  it('stops the other branches when one fails and raises its error', async () => {
    const {nodes, edges} = branches('parallel/branches', [3, 1]);
    nodes.push(node('bad', 'debug/assert', {condition: false, message: 'boom'}));
    edges.push(wire('p1>bad'));
    const r = await runWithClock(single(nodes, edges));
    expect(r.error).toMatchObject({code: 'assert-failed', message: 'boom'});
    expect(r.messages).toEqual(['branch 1', 'boom']);
    expect(r.messages).not.toContain('branch 0');
  });

  it('stops every branch with the run signal', async () => {
    const {nodes, edges} = branches('parallel/branches', [3, 1]);
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 1500);
    const r = await runWithClock(single(nodes, edges), {signal: controller.signal});
    expect(r.error?.message).toBe('aborted');
    expect(r.messages).toEqual(['branch 1']);
  });

  it('shares the step limit across branches', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('par', 'parallel/branches'),
      node('l0', 'flow/for-loop', {first: 1, last: 100}),
      node('l1', 'flow/for-loop', {first: 1, last: 100}),
    ];
    const edges = [
      wire('s>par'),
      wire('par.exec-branch0>l0'),
      wire('par.exec-branch1>l1'),
    ];
    const runtime = createRuntime({nodes: baseNodes, host: {environment: 'server'}});
    vi.useRealTimers();
    const ok = await runtime.run(single(nodes, edges), {maxSteps: 300});
    expect(ok.error).toBeUndefined();
    const over = await runtime.run(single(nodes, edges), {maxSteps: 150});
    expect(over.error).toMatchObject({code: 'max-steps'});
  });

  it('shows several nodes running at once through the hooks', async () => {
    const {nodes, edges} = branches('parallel/branches', [2, 2]);
    const running = new Set<string>();
    let most = 0;
    await runWithClock(single(nodes, edges), {
      onNodeStart: id => {
        running.add(id);
        most = Math.max(most, [...running].filter(x => x.startsWith('d')).length);
      },
      onNodeEnd: id => running.delete(id),
    });
    expect(most).toBe(2);
  });
});

describe('race', () => {
  it('goes on with the first branch to finish and stops the rest', async () => {
    const {nodes, edges} = branches('parallel/race', [3, 1, 2]);
    nodes.push(node('w', 'debug/print'));
    edges.push(wire('done>w'), wire('par.winner>w.message', 'integer'));
    const r = await runWithClock(single(nodes, edges));
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['branch 1', 'done', '1']);
    expect(r.times).toEqual([1000, 1000, 1000]);
  });
});

describe('parallel map', () => {
  /** f(item, index): delay(item 초) → return item * 10 + index. */
  const fn: GraphFunction = {
    id: 'f',
    name: 'slow',
    description: '',
    inputs: [
      {id: 'item', name: 'item', type: 'float'},
      {id: 'index', name: 'index', type: 'integer'},
    ],
    outputs: [{id: 'out', name: 'out', type: 'float'}],
    pure: false,
    graph: 'f',
    variables: [],
  };
  const fGraph = body(
    'f',
    [
      node('in', 'fn/entry'),
      node('wait', 'flow/delay'),
      node('mul', 'math/multiply', {b: 10}),
      node('add', 'math/add'),
      node('ret', 'fn/return'),
      node('started', 'debug/print'),
    ],
    [
      wire('in>started'),
      wire('in.item>started.message', 'any'),
      wire('started>wait'),
      wire('in.item>wait.duration', 'float'),
      wire('wait.exec-completed>ret'),
      wire('in.item>mul.a', 'float'),
      wire('mul.result>add.a', 'float'),
      wire('in.index>add.b', 'integer'),
      wire('add.result>ret.out', 'float'),
    ]
  );
  const mapDoc = (concurrency: number): GraphDocument => ({
    version: 2,
    graphs: [
      body(
        'main',
        [
          node('s', 'event/on-start'),
          node('arr', 'array/create', {item0: 3, item1: 1, item2: 2}),
          node('map', 'parallel/map', {functionId: 'f', concurrency}),
          node('out', 'debug/print'),
        ],
        [
          wire('s>map'),
          wire('arr.array>map.array', 'array'),
          wire('map>out'),
          wire('map.results>out.message', 'array'),
        ]
      ),
      fGraph,
    ],
    functions: [fn],
    variables: [],
  });

  it('keeps the original order and limits how many run at once', async () => {
    const all = await runWithClock(mapDoc(4));
    expect(all.error).toBeUndefined();
    expect(all.messages).toEqual(['3', '1', '2', '[30,11,22]']);
    expect(all.times).toEqual([0, 0, 0, 3000]);

    // 둘씩: 3 · 1 이 먼저 돌고, 1 초에 1 이 끝나면 2 가 시작한다 → 3 초.
    const two = await runWithClock(mapDoc(2));
    expect(two.times).toEqual([0, 0, 1000, 3000]);
    expect(two.messages.at(-1)).toBe('[30,11,22]');

    // 하나씩: 차례로 돈다 → 6 초.
    const one = await runWithClock(mapDoc(1));
    expect(one.times).toEqual([0, 3000, 4000, 6000]);
    expect(one.messages.at(-1)).toBe('[30,11,22]');
  });

  it('reports which lane takes each item', async () => {
    const events: string[] = [];
    await runWithClock(mapDoc(2), {
      onParallel: e => {
        expect(e).toMatchObject({
          nodeId: 'map',
          graphId: 'main',
          mode: 'concurrent',
          lanes: 2,
          total: 3,
        });
        events.push(`${e.lane}:${e.item}:${e.state}`);
      },
    });
    // 3 · 1 이 먼저 돌고, 1 이 끝난 줄이 2 를 맡는다.
    expect(events).toEqual([
      '0:0:start',
      '1:1:start',
      '1:1:done',
      '1:2:start',
      '0:0:done',
      '1:2:done',
    ]);
  });

  it('reports an unknown function', async () => {
    const d = mapDoc(2);
    d.graphs[0].nodes[2].data.values.functionId = 'nope';
    const r = await runWithClock(d);
    expect(r.issues.map(i => i.code)).toContain('unknown-function');
  });

  it('clamps the concurrency', () => {
    expect(parallelLimit(0)).toBe(1);
    expect(parallelLimit(1e9)).toBe(PARALLEL_MAX_CONCURRENCY);
    expect(parallelLimit('x')).toBe(4);
  });
});

describe('returns and debugging inside branches', () => {
  it('returns from a function out of a parallel branch', async () => {
    const fn: GraphFunction = {
      id: 'g',
      name: 'g',
      description: '',
      inputs: [],
      outputs: [{id: 'v', name: 'v', type: 'integer'}],
      pure: false,
      graph: 'g',
      variables: [],
    };
    const d: GraphDocument = {
      version: 2,
      graphs: [
        body(
          'main',
          [
            node('s', 'event/on-start'),
            node('call', 'fn/call', {functionId: 'g'}),
            node('p', 'debug/print'),
          ],
          [wire('s>call'), wire('call>p'), wire('call.v>p.message', 'integer')]
        ),
        body(
          'g',
          [
            node('in', 'fn/entry'),
            node('par', 'parallel/branches'),
            node('wait', 'flow/delay', {duration: 5}),
            node('ret', 'fn/return', {v: 7}),
          ],
          [wire('in>par'), wire('par.exec-branch0>wait'), wire('par.exec-branch1>ret')]
        ),
      ],
      functions: [fn],
      variables: [],
    };
    const r = await runWithClock(d);
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['7']);
    expect(r.times).toEqual([0]);
  });

  it('pauses one branch at a time', async () => {
    const {nodes, edges} = branches('parallel/branches', [1, 1]);
    const stops: string[] = [];
    const session: DebugSession = new DebugSession({
      breakpoints: [
        {graphId: 'main', nodeId: 'p0'},
        {graphId: 'main', nodeId: 'p1'},
      ],
      onPause: state => {
        stops.push(state.nodeId);
        // 멈춘 동안 다른 가지는 기다린다.
        setTimeout(() => {
          expect(session.paused?.nodeId).toBe(state.nodeId);
          session.resume();
        }, 500);
      },
    });
    const r = await runWithClock(single(nodes, edges), {debug: session});
    expect(r.error).toBeUndefined();
    expect(stops).toEqual(['p0', 'p1']);
    expect(r.messages).toEqual(['branch 0', 'branch 1', 'done']);
  });
});
