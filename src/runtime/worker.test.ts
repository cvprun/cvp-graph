import {describe, expect, it, vi} from 'vitest';

import type {
  GraphDocument,
  GraphFunction,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import type {RuntimeHost, WorkerLike} from '@/core/host';
import {baseNodes} from '@/nodes';
import {DebugSession} from '@/runtime/debug';
import {createRuntime, type RunOptions} from '@/runtime/engine';
import {startGraphWorker, type WorkerPort} from '@/runtime/worker';
import {WorkerPool} from '@/runtime/worker-pool';
import {
  isMainToWorker,
  isPortable,
  isWorkerToMain,
  WORKER_PROTOCOL_VERSION,
} from '@/runtime/worker-protocol';

/**
 * 같은 스레드의 가짜 작업자. 메시지는 구조화 복제로 건너가고 다음 마이크로태스크에 닿는다. 작업자 쪽은 실제
 * `startGraphWorker` 다.
 */
class FakeWorker implements WorkerLike {
  static spawned: FakeWorker[] = [];
  readonly sent: unknown[] = [];
  terminated = false;
  private readonly toMain: ((event: {data: unknown}) => void)[] = [];
  private readonly toWorker: ((event: {data: unknown}) => void)[] = [];

  constructor() {
    FakeWorker.spawned.push(this);
    const port: WorkerPort = {
      postMessage: message => {
        const data = structuredClone(message);
        queueMicrotask(() => {
          if (!this.terminated) for (const l of this.toMain) l({data});
        });
      },
      addEventListener: (_type, listener) => this.toWorker.push(listener),
    };
    startGraphWorker({nodes: baseNodes, port});
  }

  postMessage(message: unknown): void {
    this.sent.push(message);
    const data = structuredClone(message);
    queueMicrotask(() => {
      if (!this.terminated) for (const l of this.toWorker) l({data});
    });
  }

  terminate(): void {
    this.terminated = true;
  }

  addEventListener(type: 'message' | 'error', listener: (event: never) => void): void {
    if (type === 'message')
      this.toMain.push(listener as (event: {data: unknown}) => void);
  }
}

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
    id: `w${++edgeCount}`,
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

/** square(item, index): 로그를 남기고 item * item 을 돌려준다. 안에서 helper 를 부른다. */
const square: GraphFunction = {
  id: 'sq',
  name: 'square',
  description: '',
  inputs: [
    {id: 'item', name: 'item', type: 'float'},
    {id: 'index', name: 'index', type: 'integer'},
  ],
  outputs: [{id: 'out', name: 'out', type: 'float'}],
  pure: false,
  graph: 'sq',
  variables: [{id: 'tmp', name: 'tmp', type: 'float', value: 0}],
};
const helper: GraphFunction = {
  id: 'h',
  name: 'helper',
  description: '',
  inputs: [{id: 'x', name: 'x', type: 'float'}],
  outputs: [{id: 'y', name: 'y', type: 'float'}],
  pure: true,
  graph: 'h',
  variables: [],
};

function mapDoc(
  mode: string,
  squareNodes: SerializedNode[] = [],
  variables: GraphDocument['variables'] = []
): GraphDocument {
  return {
    version: 2,
    graphs: [
      body(
        'main',
        [
          node('s', 'event/on-start'),
          node('arr', 'array/create', {item0: 1, item1: 2, item2: 3}),
          node('map', 'parallel/map', {functionId: 'sq', concurrency: 2, mode}),
          node('out', 'debug/print'),
        ],
        [
          wire('s>map'),
          wire('arr.array>map.array', 'array'),
          wire('map>out'),
          wire('map.results>out.message', 'array'),
        ]
      ),
      body(
        'sq',
        [
          node('in', 'fn/entry'),
          node('log', 'debug/print'),
          node('set', 'var/set', {variableId: 'tmp'}),
          node('call', 'fn/call', {functionId: 'h'}),
          node('ret', 'fn/return'),
          ...squareNodes,
        ],
        [
          wire('in>log'),
          wire('in.index>log.message', 'integer'),
          wire('log>set'),
          wire('in.item>set.value', 'float'),
          wire('set>ret'),
          wire('in.item>call.x', 'float'),
          wire('call.y>ret.out', 'float'),
        ]
      ),
      body(
        'h',
        [
          node('in', 'fn/entry'),
          node('mul', 'math/multiply'),
          node('ret', 'fn/return'),
        ],
        [
          wire('in.x>mul.a', 'float'),
          wire('in.x>mul.b', 'float'),
          wire('mul.result>ret.y', 'float'),
        ]
      ),
    ],
    functions: [square, helper],
    variables,
  };
}

async function run(
  document: GraphDocument,
  options: RunOptions = {},
  spawn: (() => WorkerLike) | null = () => new FakeWorker(),
  extra: RuntimeHost = {}
) {
  FakeWorker.spawned = [];
  const meter = vi.fn();
  const runtime = createRuntime({
    nodes: baseNodes,
    host: {
      environment: 'browser',
      meter,
      ...extra,
      ...(spawn ? {spawnWorker: spawn} : {}),
    },
  });
  const result = await runtime.run(document, options);
  return {...result, messages: result.logs.map(l => l.message), meter};
}

describe('parallel map on worker threads', () => {
  it('runs the function on pooled workers and keeps the order', async () => {
    const r = await run(mapDoc('thread'));
    expect(r.error).toBeUndefined();
    expect(r.messages.at(-1)).toBe('[1,4,9]');
    // 작업자의 기록이 주 스레드로 온다(그래프는 함수의 것이다).
    expect(
      r.logs
        .filter(l => l.graphId === 'sq')
        .map(l => l.message)
        .sort()
    ).toEqual(['0', '1', '2']);
    // 둘을 만들어 다시 쓰고, 실행이 끝나면 끝낸다. 프로그램은 작업자마다 한 번만 보낸다.
    expect(FakeWorker.spawned).toHaveLength(2);
    expect(FakeWorker.spawned.every(w => w.terminated)).toBe(true);
    const runs = FakeWorker.spawned.flatMap(w => w.sent).filter(isMainToWorker);
    expect(runs).toHaveLength(3);
    expect(runs.filter(m => m.type === 'run' && m.program)).toHaveLength(2);
    // 계량이 주 스레드로 온다.
    expect(r.meter).toHaveBeenCalledWith('math/multiply', 1);
    // 걸음 수가 더해진다.
    const concurrent = await run(mapDoc('concurrent'));
    expect(r.stepCount).toBe(concurrent.stepCount);
  });

  it('reports the progress of each worker', async () => {
    const events: string[] = [];
    const r = await run(mapDoc('thread'), {
      onParallel: e => {
        expect(e).toMatchObject({mode: 'thread', lanes: 2, total: 3});
        events.push(`${e.item}:${e.state}`);
      },
    });
    expect(r.error).toBeUndefined();
    expect(events.filter(e => e.endsWith('start')).sort()).toEqual([
      '0:start',
      '1:start',
      '2:start',
    ]);
    expect(events.filter(e => e.endsWith('done')).sort()).toEqual([
      '0:done',
      '1:done',
      '2:done',
    ]);
  });

  it('uses threads under an idle debug session but not with breakpoints', async () => {
    const idle = await run(mapDoc('thread'), {debug: new DebugSession()});
    expect(idle.messages.at(-1)).toBe('[1,4,9]');
    expect(FakeWorker.spawned.length).toBeGreaterThan(0);

    const watched = await run(mapDoc('thread'), {
      debug: new DebugSession({
        watches: [{id: 'w', kind: 'variable', variableId: 'x'}],
      }),
    });
    expect(FakeWorker.spawned).toHaveLength(0);
    expect(watched.logs.find(l => l.level === 'warn')?.message).toBe(
      'Running concurrently instead of on threads: debugging runs on the main thread'
    );
  });

  it('falls back to running concurrently and says why', async () => {
    const noWorkers = await run(mapDoc('thread'), {}, null);
    expect(noWorkers.messages.at(-1)).toBe('[1,4,9]');
    expect(noWorkers.logs.find(l => l.level === 'warn')?.message).toBe(
      'Running concurrently instead of on threads: the host has no spawnWorker'
    );

    const globals = mapDoc(
      'thread',
      [node('g', 'var/get', {variableId: 'count'})],
      [{id: 'count', name: 'count', type: 'float', value: 0}]
    );
    const usesGlobal = await run(globals);
    expect(FakeWorker.spawned).toHaveLength(0);
    expect(usesGlobal.logs.find(l => l.level === 'warn')?.message).toBe(
      'Running concurrently instead of on threads: the function uses a graph variable (sq/g)'
    );
    expect(usesGlobal.messages.at(-1)).toBe('[1,4,9]');

    const http = await run(
      mapDoc('thread', [node('net', 'net/http')]),
      {},
      () => new FakeWorker(),
      {fetch: async () => Promise.reject(new Error('unused'))}
    );
    expect(http.logs.find(l => l.level === 'warn')?.message).toMatch(
      /needs the host \(sq\/net\)/
    );
  });

  it('raises a worker error as a runtime error of that node', async () => {
    const failing = mapDoc('thread', [
      node('bad', 'debug/assert', {condition: false, message: 'no'}),
    ]);
    // 반환 대신 단언으로 간다.
    const sq = failing.graphs[1];
    sq.edges = sq.edges.map(e => (e.source === 'set' ? {...e, target: 'bad'} : e));
    const r = await run(failing);
    expect(r.error).toMatchObject({
      code: 'assert-failed',
      nodeId: 'bad',
      message: 'no',
    });
    expect(FakeWorker.spawned.every(w => w.terminated)).toBe(true);
  });

  it('stops the workers with the run signal', async () => {
    const slow = mapDoc('thread', [node('wait', 'flow/delay', {duration: 60})]);
    const sq = slow.graphs[1];
    sq.edges = sq.edges.map(e => (e.source === 'set' ? {...e, target: 'wait'} : e));
    sq.edges.push(wire('wait.exec-completed>ret'));
    const controller = new AbortController();
    const pending = run(slow, {signal: controller.signal});
    await new Promise(resolve => setTimeout(resolve, 20));
    controller.abort();
    const r = await pending;
    expect(r.error?.message).toBe('aborted');
    expect(FakeWorker.spawned.length).toBeGreaterThan(0);
    expect(FakeWorker.spawned.every(w => w.terminated)).toBe(true);
    const cancels = FakeWorker.spawned
      .flatMap(w => w.sent)
      .filter(isMainToWorker)
      .filter(m => m.type === 'cancel');
    expect(cancels.length).toBe(2);
  });
});

describe('worker protocol', () => {
  it('only accepts messages of its version', () => {
    expect(isWorkerToMain({v: WORKER_PROTOCOL_VERSION, type: 'done', id: 1})).toBe(
      true
    );
    expect(isWorkerToMain({v: 99, type: 'done', id: 1})).toBe(false);
    expect(isWorkerToMain({v: WORKER_PROTOCOL_VERSION, type: 'other', id: 1})).toBe(
      false
    );
    expect(isMainToWorker({v: WORKER_PROTOCOL_VERSION, type: 'cancel', id: 1})).toBe(
      true
    );
    expect(isMainToWorker('run')).toBe(false);
  });

  it('only copies plain values', () => {
    expect(isPortable([1, 'a', true, null, {a: [{b: 2}]}])).toBe(true);
    expect(isPortable({f: () => 1})).toBe(false);
    expect(isPortable(new Date())).toBe(false);
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(isPortable(loop)).toBe(false);
  });

  it('rejects the task when a worker crashes', async () => {
    let fire: ((event: unknown) => void) | undefined;
    const crashing: WorkerLike = {
      postMessage: () => queueMicrotask(() => fire?.({message: 'boom'})),
      terminate: vi.fn(),
      addEventListener: (type: string, listener: (event: never) => void) => {
        if (type === 'error') fire = listener as (event: unknown) => void;
      },
    };
    const pool = new WorkerPool(() => crashing);
    await expect(
      pool.run({
        programId: 1,
        program: {functions: []},
        functionId: 'x',
        args: {},
        maxSteps: 10,
        maxCallDepth: 10,
      })
    ).rejects.toThrow('boom');
    expect(crashing.terminate).toHaveBeenCalled();
    expect(pool.size).toBe(0);
  });
});
