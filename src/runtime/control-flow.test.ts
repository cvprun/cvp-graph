import {describe, expect, it, vi} from 'vitest';

import {CONTROL_FLOW, skippedOutputs, STRUCTURAL_KINDS} from '@/core/control';
import type {GraphDocument, SerializedEdge, SerializedNode} from '@/core/document';
import type {RuntimeHost} from '@/core/host';
import {baseNodes} from '@/nodes';
import {getNodeDef} from '@/nodes/registry';
import {createRuntime, GraphRuntimeError} from '@/runtime/engine';
import {STRUCTURAL, structuralMatchesTable} from '@/runtime/interpreter';

let edgeCount = 0;

const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {},
  extra: Partial<SerializedNode['data']> = {}
): SerializedNode => ({id, kind, position: {x: 0, y: 0}, data: {values, ...extra}});

/** `a.out>b.in` 꼴로 잇는다. 핀을 비우면 `exec`. */
function wire(spec: string, portType = 'exec'): SerializedEdge {
  const [from, to] = spec.split('>');
  const [source, sourceHandle = 'exec'] = from.split('.');
  const [target, targetHandle = 'exec'] = to.split('.');
  return {
    id: `e${++edgeCount}`,
    source,
    sourceHandle,
    target,
    targetHandle,
    portType: portType as SerializedEdge['portType'],
  };
}

function doc(
  nodes: SerializedNode[],
  edges: SerializedEdge[],
  variables: GraphDocument['variables'] = []
): GraphDocument {
  return {
    version: 2,
    graphs: [{id: 'main', nodes, edges, viewport: {x: 0, y: 0, zoom: 1}}],
    functions: [],
    variables,
  };
}

const print = (id: string, message: string) => node(id, 'debug/print', {message});

async function run(document: GraphDocument, host: RuntimeHost = {}, maxSteps?: number) {
  const runtime = createRuntime({
    nodes: baseNodes,
    host: {environment: 'server', sleep: async () => {}, ...host},
  });
  const result = await runtime.run(document, maxSteps ? {maxSteps} : {});
  return {...result, messages: result.logs.map(l => l.message)};
}

describe('control flow table', () => {
  it('lists every control node once and has a handler for exactly the structural ones', () => {
    const kinds = CONTROL_FLOW.map(s => s.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const kind of kinds) expect(getNodeDef(kind), kind).toBeDefined();
    expect([...STRUCTURAL.keys()].sort()).toEqual([...STRUCTURAL_KINDS].sort());
    expect(structuralMatchesTable()).toBe(true);
  });
});

describe('branch nodes', () => {
  it('takes the first true condition of an if-else chain, or else', async () => {
    for (const [values, expected] of [
      [{cond0: false, cond1: true, cond2: true}, '1'],
      [{cond0: true}, '0'],
      [{}, 'else'],
    ] as const) {
      const r = await run(
        doc(
          [
            node('s', 'event/on-start'),
            node('if', 'flow/if-else', values),
            print('p0', '0'),
            print('p1', '1'),
            print('p2', '2'),
            print('pe', 'else'),
          ],
          [
            wire('s>if'),
            wire('if.exec-then0>p0'),
            wire('if.exec-then1>p1'),
            wire('if.exec-then2>p2'),
            wire('if.exec-else>pe'),
          ]
        )
      );
      expect(r.messages).toEqual([expected]);
    }
  });

  it('matches a switch value as a string and falls back to default', async () => {
    const build = (value: unknown) =>
      doc(
        [
          node('s', 'event/on-start'),
          node('sw', 'flow/switch', {value, case0: 'a', case1: '2', case2: ''}),
          print('p0', 'a'),
          print('p1', 'two'),
          print('p2', 'empty'),
          print('pd', 'default'),
        ],
        [
          wire('s>sw'),
          wire('sw.exec-case0>p0'),
          wire('sw.exec-case1>p1'),
          wire('sw.exec-case2>p2'),
          wire('sw.exec-default>pd'),
        ]
      );
    expect((await run(build(2))).messages).toEqual(['two']);
    expect((await run(build('a'))).messages).toEqual(['a']);
    expect((await run(build(null))).messages).toEqual(['empty']);
    expect((await run(build('zzz'))).messages).toEqual(['default']);
  });
});

describe('loops', () => {
  it('runs a do-while body once even when the condition is false', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('dw', 'flow/do-while'),
          print('b', 'body'),
          print('d', 'done'),
        ],
        [wire('s>dw'), wire('dw.exec-body>b'), wire('dw.exec-completed>d')]
      )
    );
    expect(r.messages).toEqual(['body', 'done']);
  });

  it('repeats a do-while while a variable stays under a limit', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('dw', 'flow/do-while'),
          node('inc', 'var/increment', {variableId: 'n'}),
          node('get', 'var/get', {variableId: 'n'}),
          node('lt', 'compare/less', {b: 3}),
          node('p', 'debug/print'),
        ],
        [
          wire('s>dw'),
          wire('dw.exec-body>inc'),
          wire('inc>p'),
          wire('inc.value>p.message', 'float'),
          wire('get.value>lt.a', 'any'),
          wire('lt.result>dw.condition', 'boolean'),
        ],
        [{id: 'n', name: 'n', type: 'integer', value: 0}]
      )
    );
    expect(r.messages).toEqual(['1', '2', '3']);
  });

  it('breaks and continues the nearest loop', async () => {
    // 0..5 에서 2 는 건너뛰고 4 에서 멈춘다.
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 0, last: 5}),
          node('sw', 'flow/switch', {case0: '2', case1: '4', case2: 'x'}),
          node('cont', 'flow/continue'),
          node('brk', 'flow/break'),
          node('p', 'debug/print'),
          print('d', 'done'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>sw'),
          wire('loop.index>sw.value', 'integer'),
          wire('sw.exec-case0>cont'),
          wire('sw.exec-case1>brk'),
          wire('sw.exec-default>p'),
          wire('loop.index>p.message', 'integer'),
          wire('loop.exec-completed>d'),
        ]
      )
    );
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['0', '1', '3', 'done']);
  });

  it('for each gives every element with its index, then completes', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('each', 'flow/for-each', {array: ['a', {k: 1}, 3]}),
          node('pe', 'debug/print'),
          node('pi', 'debug/print'),
          print('d', 'done'),
        ],
        [
          wire('s>each'),
          wire('each.exec-body>pe'),
          wire('each.element>pe.message', 'any'),
          wire('pe>pi'),
          wire('each.index>pi.message', 'integer'),
          wire('each.exec-completed>d'),
        ]
      )
    );
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['a', '0', '{"k":1}', '1', '3', '2', 'done']);
  });

  it('for each over an empty or missing array only completes', async () => {
    for (const values of [{array: []}, {}]) {
      const r = await run(
        doc(
          [
            node('s', 'event/on-start'),
            node('each', 'flow/for-each', values),
            print('b', 'body'),
            print('d', 'done'),
          ],
          [wire('s>each'), wire('each.exec-body>b'), wire('each.exec-completed>d')]
        )
      );
      expect(r.error).toBeUndefined();
      expect(r.messages).toEqual(['done']);
    }
  });

  it('for each reads an array through reroutes, skips on continue and stops on break', async () => {
    // 2 는 건너뛰고 4 에서 멈춘다. 배열은 미리보기 노드에서 경유점(reroute) 둘을 지나 받는다.
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('arr', 'debug/preview', {value: [1, 2, 3, 4, 5]}),
          node('r1', 'util/reroute'),
          node('r2', 'util/reroute'),
          node('each', 'flow/for-each'),
          node('sw', 'flow/switch', {case0: '2', case1: '4'}),
          node('cont', 'flow/continue'),
          node('brk', 'flow/break'),
          node('p', 'debug/print'),
          print('d', 'done'),
        ],
        [
          wire('s>each'),
          wire('arr.value>r1.value', 'any'),
          wire('r1.value>r2.value', 'any'),
          wire('r2.value>each.array', 'any'),
          wire('each.exec-body>sw'),
          wire('each.element>sw.value', 'any'),
          wire('sw.exec-case0>cont'),
          wire('sw.exec-case1>brk'),
          wire('sw.exec-default>p'),
          wire('each.element>p.message', 'any'),
          wire('each.exec-completed>d'),
        ]
      )
    );
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['1', '3', 'done']);
  });

  it('breaks only the inner loop of two', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('outer', 'flow/for-loop', {first: 1, last: 2}),
          node('inner', 'flow/for-loop', {first: 1, last: 9}),
          node('p', 'debug/print'),
          node('brk', 'flow/break'),
        ],
        [
          wire('s>outer'),
          wire('outer.exec-body>inner'),
          wire('inner.exec-body>p'),
          wire('outer.index>p.message', 'integer'),
          wire('p>brk'),
        ]
      )
    );
    expect(r.messages).toEqual(['1', '2']);
  });

  it('turns a break outside a loop into an error', async () => {
    const r = await run(
      doc([node('s', 'event/on-start'), node('brk', 'flow/break')], [wire('s>brk')])
    );
    expect(r.error).toBeInstanceOf(GraphRuntimeError);
    expect((r.error as GraphRuntimeError).code).toBe('jump-outside-loop');
    expect((r.error as GraphRuntimeError).nodeId).toBe('brk');
  });

  it('counts a step for every round so an empty body still hits the limit', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 0, last: 1e9}),
        ],
        [wire('s>loop')]
      ),
      {},
      500
    );
    expect((r.error as GraphRuntimeError).code).toBe('max-steps');
    expect(r.stepCount).toBe(501);
  });

  it('stops a loop when the signal aborts', async () => {
    const controller = new AbortController();
    const runtime = createRuntime({nodes: baseNodes, host: {environment: 'server'}});
    let seen = 0;
    const result = await runtime.run(
      doc(
        [
          node('s', 'event/on-start'),
          node('w', 'flow/while', {condition: true}),
          print('p', 'x'),
        ],
        [wire('s>w'), wire('w.exec-body>p')]
      ),
      {
        signal: controller.signal,
        onLog: () => {
          if (++seen === 3) controller.abort();
        },
      }
    );
    expect(result.error?.message).toBe('aborted');
    expect(seen).toBe(3);
  });
});

describe('latches', () => {
  /** 시퀀스로 같은 노드에 여러 번 들어간다. */
  function repeated(
    target: SerializedNode,
    inputs: string[],
    outputs: Record<string, string>
  ) {
    const nodes = [
      node('s', 'event/on-start'),
      node('loop', 'flow/for-loop', {first: 0, last: inputs.length - 1}),
      target,
    ];
    const edges = [wire('s>loop')];
    // 루프 본문 → 스위치(차례) → 들어갈 입력.
    nodes.push(node('sw', 'flow/switch', {case0: '0', case1: '1', case2: '2'}));
    edges.push(wire('loop.exec-body>sw'), wire('loop.index>sw.value', 'integer'));
    const cases = ['exec-case0', 'exec-case1', 'exec-case2', 'exec-default'];
    inputs.forEach((input, i) => {
      if (i < 3) edges.push(wire(`sw.${cases[i]}>${target.id}.${input}`));
    });
    for (const [out, message] of Object.entries(outputs)) {
      const id = `p_${out}`;
      nodes.push(print(id, message));
      edges.push(wire(`${target.id}.${out}>${id}`));
    }
    return doc(nodes, edges);
  }

  it('do once passes once and opens again on reset', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('seq', 'flow/sequence'),
          node('once', 'flow/do-once'),
          print('p', 'once'),
        ],
        [
          wire('s>seq'),
          wire('seq.exec-0>once'),
          wire('seq.exec-1>once'),
          wire('seq.exec-2>once.exec-reset'),
          wire('once>p'),
        ]
      )
    );
    expect(r.messages).toEqual(['once']);
    const again = await run(
      repeated(node('once', 'flow/do-once'), ['exec', 'exec-reset', 'exec'], {
        exec: 'pass',
      })
    );
    expect(again.messages).toEqual(['pass', 'pass']);
  });

  it('gate opens, closes and toggles', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('seq', 'flow/sequence'),
          node('seq2', 'flow/sequence'),
          node('gate', 'flow/gate', {startClosed: true}),
          print('p', 'through'),
        ],
        [
          wire('s>seq'),
          wire('seq.exec-0>gate'), // 닫혀 있다
          wire('seq.exec-1>gate.exec-toggle'), // 열린다
          wire('seq.exec-2>seq2'),
          wire('seq2.exec-0>gate'), // 지나간다
          wire('seq2.exec-1>gate.exec-close'),
          wire('seq2.exec-2>gate'), // 닫혀 있다
          wire('gate>p'),
        ]
      )
    );
    expect(r.messages).toEqual(['through']);
  });

  it('flip flop alternates A and B and tells which', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 1, last: 3}),
          node('ff', 'flow/flip-flop'),
          print('a', 'A'),
          print('b', 'B'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>ff'),
          wire('ff.exec-a>a'),
          wire('ff.exec-b>b'),
        ]
      )
    );
    expect(r.messages).toEqual(['A', 'B', 'A']);
    expect(r.nodeOutputs.get('ff')?.isA).toBe(true);
  });
});

describe('try-catch', () => {
  // 기본 노드로 오류를 내려고 루프 밖의 중단을 커스텀 이벤트 안에서 쓴다.
  it('catches an error in Try, exposes the message, then completes', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('try', 'flow/try-catch'),
          node('call', 'event/call', {eventName: 'boom'}),
          node('ev', 'event/custom', {eventName: 'boom'}),
          node('brk', 'flow/break'),
          node('p', 'debug/print'),
          print('d', 'done'),
        ],
        [
          wire('s>try'),
          wire('try.exec-try>call'),
          wire('ev>brk'),
          wire('try.exec-catch>p'),
          wire('try.error>p.message', 'string'),
          wire('try.exec-completed>d'),
        ]
      )
    );
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual([
      'Break outside a loop',
      'Break outside a loop',
      'done',
    ]);
    expect(r.logs[0]).toMatchObject({nodeId: 'brk', level: 'warn'});
  });

  it('does not catch the step limit', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('try', 'flow/try-catch'),
          node('w', 'flow/while', {condition: true}),
          print('c', 'caught'),
        ],
        [wire('s>try'), wire('try.exec-try>w'), wire('try.exec-catch>c')]
      ),
      {},
      200
    );
    expect((r.error as GraphRuntimeError).code).toBe('max-steps');
    expect(r.messages).not.toContain('caught');
  });

  it('lets break pass through a try inside a loop', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 0, last: 5}),
          node('try', 'flow/try-catch'),
          node('brk', 'flow/break'),
          print('c', 'caught'),
          print('d', 'done'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>try'),
          wire('try.exec-try>brk'),
          wire('try.exec-catch>c'),
          wire('loop.exec-completed>d'),
        ]
      )
    );
    expect(r.messages).toEqual(['done']);
  });
});

describe('tick event', () => {
  it('fires count times with the interval between and runs after on start', async () => {
    const sleep = vi.fn(async () => {});
    const r = await run(
      doc(
        [
          node('t', 'event/tick', {interval: 0.5, count: 3}),
          node('p', 'debug/print'),
          node('s', 'event/on-start'),
          print('ps', 'start'),
        ],
        [wire('t>p'), wire('t.tick>p.message', 'integer'), wire('s>ps')]
      ),
      {sleep}
    );
    expect(r.messages).toEqual(['start', '0', '1', '2']);
    expect(sleep.mock.calls).toEqual([
      [500, undefined],
      [500, undefined],
    ]);
  });

  it('caps the count and stops while waiting when aborted', async () => {
    const controller = new AbortController();
    const runtime = createRuntime({
      nodes: baseNodes,
      host: {
        environment: 'server',
        sleep: async () => {
          controller.abort();
          throw new Error('aborted');
        },
      },
    });
    const result = await runtime.run(
      doc(
        [node('t', 'event/tick', {interval: 1, count: 1e9}), print('p', 'tick')],
        [wire('t>p')]
      ),
      {signal: controller.signal}
    );
    expect(result.error?.message).toBe('aborted');
    expect(result.logs.map(l => l.message)).toEqual(['tick']);
  });
});

describe('skipped nodes', () => {
  it('pass the flow on and pass a same-typed input through', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('set', 'var/set', {variableId: 'v', value: 'new'}, {skipped: true}),
          node('add', 'math/add', {a: 5, b: 100}, {skipped: true}),
          node('p', 'debug/print'),
          node('get', 'var/get', {variableId: 'v'}),
          node('p2', 'debug/print'),
        ],
        [
          wire('s>set'),
          wire('set>p'),
          wire('add.result>p.message', 'float'),
          wire('p>p2'),
          wire('get.value>p2.message', 'any'),
        ],
        [{id: 'v', name: 'v', type: 'string', value: 'old'}]
      )
    );
    // 더하기는 건너뛰어 a 를 넘기고, 변수 설정은 하지 않는다.
    expect(r.messages).toEqual(['5', 'old']);
  });

  it('skip a loop to its completed output and never start a skipped event', async () => {
    const r = await run(
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 0, last: 3}, {skipped: true}),
          print('b', 'body'),
          print('d', 'done'),
          node('s2', 'event/on-start', {}, {skipped: true}),
          print('x', 'never'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>b'),
          wire('loop.exec-completed>d'),
          wire('s2>x'),
        ]
      )
    );
    expect(r.messages).toEqual(['done']);
  });

  it('gives empty values when no input has the type', () => {
    const def = getNodeDef('string/length')!;
    expect(skippedOutputs(def, {value: 'abc'})).toEqual({outputs: {result: 0}});
    const branch = getNodeDef('flow/if-else')!;
    expect(skippedOutputs(branch, {})).toEqual({
      outputs: {'exec-else': true},
      exec: 'exec-else',
    });
  });
});
