import {describe, expect, it} from 'vitest';

import type {
  GraphDocument,
  GraphFunction,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import {
  createFunction,
  extractFunction,
  updateFunctionSignature,
} from '@/core/functions';
import {validateDocument} from '@/core/issues';
import {baseNodes} from '@/nodes';
import {getNodeDef} from '@/nodes/registry';
import {createRuntime, GraphRuntimeError} from '@/runtime/engine';

let edgeCount = 0;
const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {}
): SerializedNode => ({
  id,
  kind,
  position: {x: 0, y: 0},
  data: {values},
});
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
const graph = (id: string, nodes: SerializedNode[], edges: SerializedEdge[]) => ({
  id,
  nodes,
  edges,
  viewport: {x: 0, y: 0, zoom: 1},
});
const fn = (
  spec: Partial<GraphFunction> & Pick<GraphFunction, 'id'>
): GraphFunction => ({
  name: spec.id,
  description: '',
  inputs: [],
  outputs: [],
  pure: false,
  graph: spec.id,
  variables: [],
  ...spec,
});

async function run(doc: GraphDocument, maxCallDepth?: number) {
  const runtime = createRuntime({nodes: baseNodes, host: {environment: 'server'}});
  const result = await runtime.run(doc, maxCallDepth ? {maxCallDepth} : {});
  return {...result, messages: result.logs.map(l => l.message)};
}

/** fact(n): n <= 1 이면 1, 아니면 n * fact(n - 1). 반환이 둘이다. */
const factorial = fn({
  id: 'fact',
  name: 'factorial',
  inputs: [{id: 'n', name: 'n', type: 'integer', default: 1}],
  outputs: [{id: 'result', name: 'result', type: 'integer'}],
});
const factorialBody = graph(
  'fact',
  [
    node('in', 'fn/entry'),
    node('le', 'compare/lte', {b: 1}),
    node('br', 'flow/branch'),
    node('one', 'fn/return', {result: 1}),
    node('dec', 'math/subtract', {b: 1}),
    node('rec', 'fn/call', {functionId: 'fact'}),
    node('mul', 'math/multiply'),
    node('ret', 'fn/return'),
  ],
  [
    wire('in>br'),
    wire('in.n>le.a', 'integer'),
    wire('le.result>br.condition', 'boolean'),
    wire('br.exec-true>one'),
    wire('br.exec-false>rec'),
    wire('in.n>dec.a', 'integer'),
    wire('dec.result>rec.n', 'float'),
    wire('rec>ret'),
    wire('in.n>mul.a', 'integer'),
    wire('rec.result>mul.b', 'integer'),
    wire('mul.result>ret.result', 'float'),
  ]
);

function factorialDoc(n: number): GraphDocument {
  return {
    version: 2,
    graphs: [
      graph(
        'main',
        [
          node('s', 'event/on-start'),
          node('call', 'fn/call', {functionId: 'fact', n}),
          node('p', 'debug/print'),
        ],
        [wire('s>call'), wire('call>p'), wire('call.result>p.message', 'integer')]
      ),
      factorialBody,
    ],
    functions: [factorial],
    variables: [],
  };
}

describe('function calls', () => {
  it('calls a recursive function with two returns', async () => {
    const r = await run(factorialDoc(5));
    expect(r.error).toBeUndefined();
    expect(r.messages).toEqual(['120']);
  });

  it('stops recursion deeper than the call depth limit', async () => {
    const r = await run(factorialDoc(50), 10);
    expect(r.error).toBeInstanceOf(GraphRuntimeError);
    expect((r.error as GraphRuntimeError).code).toBe('call-depth');
  });

  it('gives every call its own local variables and outputs', async () => {
    // counter(): 지역 변수 n 을 1 늘려 돌려준다. 그래프 변수 total 에 더한다.
    const counter = fn({
      id: 'counter',
      outputs: [{id: 'n', name: 'n', type: 'float'}],
      variables: [{id: 'local_n', name: 'n', type: 'integer', value: 10}],
    });
    const doc: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('c1', 'fn/call', {functionId: 'counter'}),
            node('c2', 'fn/call', {functionId: 'counter'}),
            node('p1', 'debug/print'),
            node('p2', 'debug/print'),
            node('tg', 'var/get', {variableId: 'total'}),
            node('p3', 'debug/print'),
          ],
          [
            wire('s>c1'),
            wire('c1>p1'),
            wire('c1.n>p1.message', 'float'),
            wire('p1>c2'),
            wire('c2>p2'),
            wire('c2.n>p2.message', 'float'),
            wire('p2>p3'),
            wire('tg.value>p3.message', 'any'),
          ]
        ),
        graph(
          'counter',
          [
            node('in', 'fn/entry'),
            node('inc', 'var/increment', {variableId: 'local_n'}),
            node('add', 'var/increment', {variableId: 'total', by: 5}),
            node('ret', 'fn/return'),
          ],
          [
            wire('in>inc'),
            wire('inc>add'),
            wire('add>ret'),
            wire('inc.value>ret.n', 'float'),
          ]
        ),
      ],
      functions: [counter],
      variables: [{id: 'total', name: 'total', type: 'integer', value: 0}],
    };
    const r = await run(doc);
    expect(r.error).toBeUndefined();
    // 지역 변수는 호출마다 새로 10 에서 시작하고, 그래프 변수는 함께 쓴다.
    expect(r.messages).toEqual(['11', '11', '10']);
  });

  it('evaluates a pure function without exec pins, once per read', async () => {
    const square = fn({
      id: 'sq',
      pure: true,
      inputs: [{id: 'x', name: 'x', type: 'float', default: 3}],
      outputs: [{id: 'y', name: 'y', type: 'float'}],
    });
    const doc: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('sq', 'fn/call', {functionId: 'sq'}),
            node('sq2', 'fn/call', {functionId: 'sq', x: 4}),
            node('add', 'math/add'),
            node('p', 'debug/print'),
          ],
          [
            wire('s>p'),
            wire('sq.y>add.a', 'float'),
            wire('sq2.y>add.b', 'float'),
            wire('add.result>p.message', 'float'),
          ]
        ),
        graph(
          'sq',
          [
            node('in', 'fn/entry'),
            node('m', 'math/multiply'),
            node('ret', 'fn/return'),
          ],
          [
            wire('in.x>m.a', 'float'),
            wire('in.x>m.b', 'float'),
            wire('m.result>ret.y', 'float'),
          ]
        ),
      ],
      functions: [square],
      variables: [],
    };
    const r = await run(doc);
    expect(r.messages).toEqual(['25']);
  });

  it('keeps output defaults when the body ends without a return', async () => {
    const f = fn({
      id: 'f',
      outputs: [{id: 'v', name: 'v', type: 'string', default: 'none'}],
    });
    const doc: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('c', 'fn/call', {functionId: 'f'}),
            node('p', 'debug/print'),
          ],
          [wire('s>c'), wire('c>p'), wire('c.v>p.message', 'string')]
        ),
        graph(
          'f',
          [node('in', 'fn/entry'), node('x', 'debug/print', {message: 'inside'})],
          [wire('in>x')]
        ),
      ],
      functions: [f],
      variables: [],
    };
    const r = await run(doc);
    expect(r.messages).toEqual(['inside', 'none']);
    const issues = validateDocument(doc, {nodes: baseNodes});
    expect(issues.map(i => [i.code, i.nodeId, i.graphId])).toEqual([
      ['no-return-path', 'x', 'f'],
    ]);
  });

  it('does not let break leave a function', async () => {
    const f = fn({id: 'f'});
    const doc: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('loop', 'flow/for-loop', {first: 0, last: 3}),
            node('c', 'fn/call', {functionId: 'f'}),
          ],
          [wire('s>loop'), wire('loop.exec-body>c')]
        ),
        graph('f', [node('in', 'fn/entry'), node('b', 'flow/break')], [wire('in>b')]),
      ],
      functions: [f],
      variables: [],
    };
    const r = await run(doc);
    expect((r.error as GraphRuntimeError).code).toBe('jump-outside-loop');
  });
});

describe('function validation', () => {
  it('finds missing functions, duplicate names, bad pins and side effects in pure functions', () => {
    const doc: GraphDocument = {
      version: 2,
      graphs: [
        graph('main', [node('c', 'fn/call', {functionId: 'gone'})], []),
        graph(
          'a',
          [node('in', 'fn/entry'), node('p', 'debug/print'), node('ret', 'fn/return')],
          []
        ),
      ],
      functions: [
        fn({
          id: 'a',
          name: 'same',
          pure: true,
          inputs: [{id: 'exec', name: 'x', type: 'any'}],
        }),
        fn({id: 'b', name: 'same'}),
      ],
      variables: [],
    };
    const codes = validateDocument(doc, {nodes: baseNodes}).map(i => i.code);
    expect(codes.sort()).toEqual(
      [
        'unknown-function',
        'duplicate-function-name',
        'function-pin-invalid',
        'function-graph-missing',
        'pure-side-effect',
      ].sort()
    );
  });

  it('reads function node pins from the signature', () => {
    const issues = validateDocument(factorialDoc(3), {nodes: baseNodes});
    expect(issues).toEqual([]);
    const broken = factorialDoc(3);
    broken.graphs[0].edges.push(wire('call.nope>p.message', 'any'));
    expect(validateDocument(broken, {nodes: baseNodes}).map(i => i.code)).toEqual([
      'unknown-port',
    ]);
  });
});

describe('editing functions', () => {
  it('creates an empty function with an entry wired to a return', async () => {
    const empty: GraphDocument = {
      version: 2,
      graphs: [graph('main', [], [])],
      functions: [],
      variables: [],
    };
    const {doc, functionId} = createFunction(empty, {name: 'f'});
    const {doc: again} = createFunction(doc, {name: 'f'});
    expect(again.functions.map(f => [f.id, f.name])).toEqual([
      [functionId, 'f'],
      ['fn_2', 'f2'],
    ]);
    expect(validateDocument(again, {nodes: baseNodes})).toEqual([]);
  });

  it('keeps wires of renamed and reordered pins, drops wires of removed and retyped pins', () => {
    const doc = factorialDoc(4);
    // n 의 이름을 바꾸고, 결과의 타입을 문자열로 바꾼다.
    const next = updateFunctionSignature(
      doc,
      'fact',
      {
        inputs: [{id: 'n', name: 'count', type: 'integer', default: 1}],
        outputs: [{id: 'result', name: 'result', type: 'string'}],
      },
      getNodeDef
    );
    const main = next.graphs[0];
    // call.result(string) → print.message(string) 은 맞으므로 남는다.
    expect(
      main.edges.map(e => `${e.source}.${e.sourceHandle}>${e.target}.${e.targetHandle}`)
    ).toContain('call.result>p.message');
    const body = next.graphs[1];
    // mul.result(float) → ret.result(string) 은 맞지 않아 지워진다.
    expect(
      body.edges.some(e => e.target === 'ret' && e.targetHandle === 'result')
    ).toBe(false);
    // rec.result(string) → mul.b(float) 도 지워진다.
    expect(
      body.edges.some(e => e.source === 'rec' && e.sourceHandle === 'result')
    ).toBe(false);

    const removed = updateFunctionSignature(doc, 'fact', {inputs: []}, getNodeDef);
    expect(removed.graphs[0].nodes.find(n => n.id === 'call')?.data.values).toEqual({
      functionId: 'fact',
    });
    expect(
      removed.graphs[1].edges.some(e => e.source === 'in' && e.sourceHandle === 'n')
    ).toBe(false);

    const pure = updateFunctionSignature(doc, 'fact', {pure: true}, getNodeDef);
    expect(
      pure.graphs[0].edges.some(e => e.target === 'call' && e.portType === 'exec')
    ).toBe(false);
    expect(() =>
      updateFunctionSignature(
        doc,
        'fact',
        {inputs: [{id: 'exec', name: 'x', type: 'any'}]},
        getNodeDef
      )
    ).toThrow();
  });

  it('extracts selected nodes into a function and runs the same', async () => {
    // start → print(a + b) → set(total, a * 2) → print(total)
    const before: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('a', 'math/add', {a: 2, b: 3}),
            node('p', 'debug/print'),
            node('m', 'math/multiply', {b: 2}),
            node('set', 'var/set', {variableId: 'total'}),
            node('get', 'var/get', {variableId: 'total'}),
            node('p2', 'debug/print'),
          ],
          [
            wire('s>p'),
            wire('a.result>p.message', 'float'),
            wire('p>set'),
            wire('a.result>m.a', 'float'),
            wire('m.result>set.value', 'float'),
            wire('set>p2'),
            wire('get.value>p2.message', 'any'),
          ]
        ),
      ],
      functions: [],
      variables: [{id: 'total', name: 'total', type: 'float', value: 0}],
    };
    const result = extractFunction(before, 'main', ['p', 'm', 'set'], {
      name: 'work',
      lookup: getNodeDef,
    });
    if (!result.ok) throw new Error(result.reason);
    const {doc} = result;
    expect(doc.functions[0]).toMatchObject({name: 'work', pure: false});
    expect(doc.functions[0].inputs.map(p => p.type)).toEqual(['float']);
    expect(doc.graphs[0].nodes.map(n => n.id).sort()).toEqual(
      ['a', 'get', 'p2', 's', result.callNodeId].sort()
    );
    expect(validateDocument(doc, {nodes: baseNodes})).toEqual([]);
    expect((await run(doc)).messages).toEqual((await run(before)).messages);
    expect((await run(doc)).messages).toEqual(['5', '10']);
  });

  it('extracts pure nodes into a pure function', async () => {
    const before: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('a', 'math/add', {a: 1}),
            node('m', 'math/multiply', {b: 10}),
            node('p', 'debug/print'),
            node('p2', 'debug/print'),
          ],
          [
            wire('s>p'),
            wire('p>p2'),
            wire('a.result>m.a', 'float'),
            wire('m.result>p.message', 'float'),
            wire('a.result>p2.message', 'float'),
          ]
        ),
      ],
      functions: [],
      variables: [],
    };
    const result = extractFunction(before, 'main', ['a', 'm'], {
      name: 'calc',
      lookup: getNodeDef,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.doc.functions[0]).toMatchObject({pure: true, inputs: []});
    expect(result.doc.functions[0].outputs).toHaveLength(2);
    expect((await run(result.doc)).messages).toEqual((await run(before)).messages);
  });

  it('says why a selection cannot become a function', () => {
    const doc: GraphDocument = {
      version: 2,
      graphs: [
        graph(
          'main',
          [
            node('s', 'event/on-start'),
            node('seq', 'flow/sequence'),
            node('p1', 'debug/print'),
            node('p2', 'debug/print'),
            node('p3', 'debug/print'),
          ],
          [wire('s>seq'), wire('seq.exec-0>p1'), wire('seq.exec-1>p2'), wire('p1>p3')]
        ),
      ],
      functions: [],
      variables: [],
    };
    const opts = {name: 'f', lookup: getNodeDef};
    const reason = (ids: string[]) => {
      const r = extractFunction(doc, 'main', ids, opts);
      return r.ok ? 'ok' : r.reason;
    };
    expect(reason([])).toBe('empty');
    expect(reason(['s', 'seq'])).toBe('contains-event');
    expect(reason(['p1', 'p2'])).toBe('multiple-exec-inputs');
    expect(reason(['seq', 'p1'])).toBe('multiple-exec-outputs');
    expect(reason(['p1', 'p3'])).toBe('ok');
  });
});
