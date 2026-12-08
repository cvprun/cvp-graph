import {describe, expect, it} from 'vitest';

import type {
  GraphDocument,
  GraphFunction,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import {baseNodes} from '@/nodes';
import {
  DebugSession,
  type DebugCommand,
  type DebugSessionOptions,
  type PausedState,
} from '@/runtime/debug';
import {createRuntime, GraphRuntimeError, type RunOptions} from '@/runtime/engine';

let edgeCount = 0;
const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {},
  skipped = false
): SerializedNode => ({
  id,
  kind,
  position: {x: 0, y: 0},
  data: skipped ? {values, skipped} : {values},
});
function wire(spec: string, portType = 'exec'): SerializedEdge {
  const [from, to] = spec.split('>');
  const [source, sourceHandle = 'exec'] = from.split('.');
  const [target, targetHandle = 'exec'] = to.split('.');
  return {
    id: `d${++edgeCount}`,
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

/** 가짜 시계: now 는 부를 때마다 10 씩 간다. */
function fakeClock() {
  let t = 0;
  return () => (t += 10);
}

function runtime() {
  return createRuntime({
    nodes: baseNodes,
    host: {environment: 'server', now: fakeClock()},
  });
}

/** start → a → call f → b. f: entry → inner → return. count 를 a 에서 1, inner 에서 10 늘린다. */
const fn: GraphFunction = {
  id: 'f',
  name: 'f',
  description: '',
  inputs: [],
  outputs: [],
  pure: false,
  graph: 'f',
  variables: [{id: 'local', name: 'local', type: 'integer', value: 7}],
};
const doc: GraphDocument = {
  version: 2,
  graphs: [
    body(
      'main',
      [
        node('s', 'event/on-start'),
        node('a', 'var/increment', {variableId: 'count'}),
        node('call', 'fn/call', {functionId: 'f'}),
        node('b', 'debug/print', {message: 'b'}),
      ],
      [wire('s>a'), wire('a>call'), wire('call>b')]
    ),
    body(
      'f',
      [
        node('in', 'fn/entry'),
        node('inner', 'var/increment', {variableId: 'count', by: 10}),
        node('ret', 'fn/return'),
      ],
      [wire('in>inner'), wire('inner>ret')]
    ),
  ],
  functions: [fn],
  variables: [{id: 'count', name: 'count', type: 'float', value: 0}],
};

/** 멈출 때마다 기록하고 `next` 가 고른 명령으로 이어간다. */
async function drive(
  options: DebugSessionOptions,
  next: (state: PausedState) => DebugCommand,
  runOptions: RunOptions = {}
) {
  const stops: PausedState[] = [];
  const session: DebugSession = new DebugSession({
    ...options,
    onPause: state => {
      stops.push(state);
      // 멈춘 뒤 다음 마이크로태스크에 명령을 준다(화면이 단추를 누르는 것과 같다).
      queueMicrotask(() => session.resume(next(state)));
    },
  });
  const result = await runtime().run(doc, {...runOptions, debug: session});
  return {result, stops, session};
}

describe('DebugSession', () => {
  it('pauses at a breakpoint and shows the call stack, variables and pins', async () => {
    const {result, stops} = await drive(
      {breakpoints: [{graphId: 'f', nodeId: 'inner'}]},
      () => 'continue'
    );
    expect(result.error).toBeUndefined();
    expect(stops).toHaveLength(1);
    const [stop] = stops;
    expect(stop).toMatchObject({graphId: 'f', nodeId: 'inner', reason: 'breakpoint'});
    expect(stop.callStack).toEqual([
      {graphId: 'f', functionId: 'f', callSite: 'call', depth: 1},
      {graphId: 'main', depth: 0},
    ]);
    expect(stop.variables).toEqual({count: 1});
    expect(stop.locals).toEqual({local: 7});
    expect(stop.pins).toEqual({in: {}});
  });

  it('steps over a call, into it and back out', async () => {
    const over = await drive({pauseOnStart: true}, () => 'step-over');
    expect(over.stops.map(s => s.nodeId)).toEqual(['s', 'a', 'call', 'b']);

    const into = await drive({pauseOnStart: true}, () => 'step-into');
    expect(into.stops.map(s => s.nodeId)).toEqual([
      's',
      'a',
      'call',
      'in',
      'inner',
      'ret',
      'b',
    ]);

    const out = await drive(
      {breakpoints: [{graphId: 'f', nodeId: 'in'}]},
      () => 'step-out'
    );
    expect(out.stops.map(s => `${s.graphId}/${s.nodeId}`)).toEqual(['f/in', 'main/b']);
    expect(out.stops.map(s => s.reason)).toEqual(['breakpoint', 'step']);
  });

  it('pauses at breakpoint nodes only while debugging', async () => {
    const withNode: GraphDocument = {
      ...doc,
      graphs: [
        body(
          'main',
          [
            node('s', 'event/on-start'),
            node('bp', 'debug/breakpoint'),
            node('p', 'debug/print', {message: 'x'}),
          ],
          [wire('s>bp'), wire('bp>p')]
        ),
      ],
      functions: [],
    };
    const plain = await runtime().run(withNode);
    expect(plain.logs.map(l => l.message)).toEqual(['x']);

    const stops: string[] = [];
    const session: DebugSession = new DebugSession({
      onPause: state => {
        stops.push(`${state.nodeId}:${state.reason}`);
        queueMicrotask(() => session.resume());
      },
    });
    await runtime().run(withNode, {debug: session});
    expect(stops).toEqual(['bp:breakpoint-node']);
  });

  it('stops the run while paused', async () => {
    const session: DebugSession = new DebugSession({
      pauseOnStart: true,
      onPause: () => queueMicrotask(() => session.stop()),
    });
    const result = await runtime().run(doc, {debug: session});
    expect(result.error?.message).toBe('aborted');
    expect(result.stepCount).toBe(1);
  });

  it('pauses when asked while running', async () => {
    const stops: string[] = [];
    const session: DebugSession = new DebugSession({
      onPause: state => {
        stops.push(state.nodeId);
        queueMicrotask(() => session.resume());
      },
    });
    // 실행 전에 멈추라고 하면 첫 실행 노드에서 멈춘다.
    session.pause();
    await runtime().run(doc, {debug: session});
    expect(stops).toEqual(['s']);
  });

  it('records watches when values change, and watch nodes every time', async () => {
    const watched: GraphDocument = {
      ...doc,
      graphs: [
        body(
          'main',
          [
            node('s', 'event/on-start'),
            node('loop', 'flow/for-loop', {first: 1, last: 3}),
            node('half', 'math/floor'),
            node('div', 'math/divide', {b: 2}),
            node('w', 'debug/watch', {label: 'half'}),
            node('set', 'var/set', {variableId: 'count'}),
          ],
          [
            wire('s>loop'),
            wire('loop.exec-body>w'),
            wire('loop.index>div.a', 'integer'),
            wire('div.result>half.value', 'float'),
            wire('half.result>w.value', 'integer'),
            wire('w>set'),
            wire('half.result>set.value', 'integer'),
          ]
        ),
      ],
      functions: [],
    };
    const session = new DebugSession({
      watches: [
        {id: 'v', kind: 'variable', variableId: 'count'},
        {id: 'p', kind: 'pin', graphId: 'main', nodeId: 'half', pin: 'result'},
      ],
    });
    await runtime().run(watched, {debug: session});
    const byWatch = (id: string) =>
      session.watchLog.filter(e => e.watchId === id).map(e => e.value);
    // floor(1/2)=0, floor(2/2)=1, floor(3/2)=1
    expect(byWatch('node:w')).toEqual([0, 1, 1]);
    expect(byWatch('p')).toEqual([0, 1]);
    expect(byWatch('v')).toEqual([0, 1]);
    expect(session.watchLog.find(e => e.watchId === 'node:w')).toMatchObject({
      label: 'half',
      graphId: 'main',
      nodeId: 'w',
    });

    // 디버그를 켜지 않은 실행은 조사식을 보지 않는다.
    const quiet = new DebugSession({
      watches: [{id: 'v', kind: 'variable', variableId: 'count'}],
    });
    await runtime().run(watched);
    expect(quiet.watchLog).toEqual([]);
  });
});

describe('debug nodes', () => {
  const single = (nodes: SerializedNode[], edges: SerializedEdge[]): GraphDocument => ({
    version: 2,
    graphs: [body('main', nodes, edges)],
    functions: [],
    variables: [],
  });

  it('assert stops the run with assert-failed when false', async () => {
    const r = await runtime().run(
      single(
        [
          node('s', 'event/on-start'),
          node('ok', 'debug/assert', {condition: true}),
          node('no', 'debug/assert', {
            condition: false,
            message: 'count must be positive',
          }),
          node('p', 'debug/print', {message: 'never'}),
        ],
        [wire('s>ok'), wire('ok>no'), wire('no>p')]
      )
    );
    expect(r.error).toBeInstanceOf(GraphRuntimeError);
    expect(r.error).toMatchObject({
      code: 'assert-failed',
      nodeId: 'no',
      message: 'count must be positive',
    });
    expect(r.logs.map(l => l.message)).toEqual(['count must be positive']);
  });

  it('measure time logs the body duration with the host clock', async () => {
    const r = await runtime().run(
      single(
        [
          node('s', 'event/on-start'),
          node('t', 'debug/timer', {label: 'work'}),
          node('p', 'debug/print', {message: 'inside'}),
          node('after', 'debug/print'),
        ],
        [
          wire('s>t'),
          wire('t.exec-body>p'),
          wire('t.exec-completed>after'),
          wire('t.ms>after.message', 'float'),
        ]
      )
    );
    // 시계: 시작 10, 안의 기록 20, 끝 30 → 20 ms.
    expect(r.logs.map(l => l.message)).toEqual(['inside', 'work: 20 ms', '20']);
  });

  it('log writes at the chosen level with its graph', async () => {
    const r = await runtime().run(
      single(
        [
          node('s', 'event/on-start'),
          node('w', 'debug/log', {message: 'careful'}),
          node('e', 'debug/log', {message: {code: 1}, level: 'error'}),
          node('pv', 'debug/preview', {value: 5}),
          node('p', 'debug/print'),
        ],
        [wire('s>w'), wire('w>e'), wire('e>p'), wire('pv.value>p.message', 'any')]
      )
    );
    expect(r.logs.map(l => [l.message, l.level, l.graphId])).toEqual([
      ['careful', 'warn', 'main'],
      ['{"code":1}', 'error', 'main'],
      ['5', 'info', 'main'],
    ]);
    expect(r.error).toBeUndefined();
  });

  it('tags logs inside a function with the function graph', async () => {
    const r = await runtime().run(doc);
    expect(r.logs.map(l => [l.nodeId, l.graphId])).toEqual([['b', 'main']]);
  });
});
