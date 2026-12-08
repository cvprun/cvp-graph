import type {
  GraphDocument,
  GraphFunction,
  SerializedEdge,
  SerializedNode,
} from '@/core/document';
import type {HostFetch, HostResponse} from '@/core/host';
import type {NodeDef, PortType} from '@/core/schema';

/**
 * 코드 내보내기의 일치 시험이 함께 쓰는 문서(JavaScript · Python). 시험마다 인터프리터와 만든 코드를 같은 호스트로 돌려
 * 기록을 견준다(`js/equivalence.test.ts` · `python/equivalence.test.ts`).
 */

// ── 문서 만들기 ──
let edgeCount = 0;
export const node = (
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
export function wire(spec: string, portType = 'exec'): SerializedEdge {
  const [from, to] = spec.split('>');
  const [source, sourceHandle = 'exec'] = from.split('.');
  const [target, targetHandle = 'exec'] = to.split('.');
  return {
    id: `q${++edgeCount}`,
    source,
    sourceHandle,
    target,
    targetHandle,
    portType: portType as SerializedEdge['portType'],
  };
}
export const body = (id: string, nodes: SerializedNode[], edges: SerializedEdge[]) => ({
  id,
  nodes,
  edges,
  viewport: {x: 0, y: 0, zoom: 1},
});
export function doc(
  nodes: SerializedNode[],
  edges: SerializedEdge[],
  extra: Partial<GraphDocument> = {}
): GraphDocument {
  return {
    version: 2,
    graphs: [body('main', nodes, edges), ...(extra.graphs ?? [])],
    functions: extra.functions ?? [],
    variables: extra.variables ?? [],
  };
}
export const print = (id: string, message?: unknown) =>
  node(id, 'debug/print', message === undefined ? {} : {message});

/** 시작 → 실행 노드들을 차례로 잇는다. */
export function chain(ids: string[]): SerializedEdge[] {
  const all = ['s', ...ids];
  return all.slice(1).map((id, i) => wire(`${all[i]}>${id}`));
}

// ── 값 노드 ──
export const VALUES: Record<PortType, unknown[]> = {
  exec: [],
  float: [0, 2.5, -3, 7, 1e21, 0.1],
  integer: [0, 2, -1, 5, 3],
  string: ['', 'a,b', 'Hello World', 'héllo😀', '{0}-{1}', '3'],
  boolean: [true, false],
  array: [[], [3, 1, 2], ['b', 'a', 10], [{k: 2}, {k: 1}], [2.5, '7', null]],
  object: [{}, {a: 1, b: 'x'}, {k: [1]}],
  any: [undefined, 0, 'x', [1, 2], {a: 1}, null, true, '3', 2.5, -4],
};

/** 값 노드 하나를 여러 입력으로 돌려 출력마다 찍는다. `connected` 면 입력을 미리보기 노드로 잇는다. */
export function valueDoc(
  def: NodeDef,
  cases: number,
  connected: boolean,
  pools: Record<PortType, unknown[]> = VALUES
): GraphDocument {
  const nodes: SerializedNode[] = [node('s', 'event/on-start')];
  const edges: SerializedEdge[] = [];
  const prints: string[] = [];
  const optionSets = def.options?.length
    ? def.options[0].choices.map(c => ({[def.options?.[0].id ?? 'op']: c.value}))
    : [{}];
  let n = 0;
  for (const options of optionSets) {
    for (let c = 0; c < cases; c++) {
      const id = `v${n++}`;
      const values: Record<string, unknown> = {...options};
      def.inputs.forEach((port, p) => {
        if (port.type === 'exec') return;
        const pool = pools[port.type];
        const value = pool[(c + p * 2) % pool.length];
        if (connected) {
          const src = `${id}_${port.id}`;
          nodes.push(node(src, 'debug/preview', {value}));
          edges.push(wire(`${src}.value>${id}.${port.id}`, 'any'));
        } else if (value !== undefined) {
          values[port.id] = value;
        }
      });
      nodes.push(node(id, def.kind, values));
      for (const out of def.outputs) {
        if (out.type === 'exec') continue;
        const pid = `${id}_print_${out.id}`;
        nodes.push(print(pid));
        prints.push(pid);
        edges.push(wire(`${id}.${out.id}>${pid}.message`, 'any'));
      }
    }
  }
  return doc(nodes, [...edges, ...chain(prints)]);
}

const vars = (...names: [string, unknown][]) =>
  names.map(([name, value]) => ({id: name, name, type: 'any' as const, value}));

const fib: GraphFunction = {
  id: 'fib',
  name: 'fib',
  description: 'Fibonacci',
  inputs: [{id: 'n', name: 'n', type: 'integer'}],
  outputs: [{id: 'r', name: 'r', type: 'integer'}],
  pure: false,
  graph: 'fib',
  variables: [{id: 'tmp', name: 'tmp', type: 'integer', value: 0}],
};
const fibGraph = body(
  'fib',
  [
    node('in', 'fn/entry'),
    node('small', 'compare/less', {b: 2}),
    node('br', 'flow/branch'),
    node('retN', 'fn/return'),
    node('m1', 'math/subtract', {b: 1}),
    node('m2', 'math/subtract', {b: 2}),
    node('c1', 'fn/call', {functionId: 'fib'}),
    node('c2', 'fn/call', {functionId: 'fib'}),
    node('setTmp', 'var/set', {variableId: 'tmp'}),
    node('add', 'math/add'),
    node('getTmp', 'var/get', {variableId: 'tmp'}),
    node('ret', 'fn/return'),
  ],
  [
    wire('in>br'),
    wire('in.n>small.a', 'float'),
    wire('small.result>br.condition', 'boolean'),
    wire('br.exec-true>retN'),
    wire('in.n>retN.r', 'integer'),
    wire('br.exec-false>c1'),
    wire('in.n>m1.a', 'float'),
    wire('m1.result>c1.n', 'float'),
    wire('c1>setTmp'),
    wire('c1.r>setTmp.value', 'integer'),
    wire('setTmp>c2'),
    wire('in.n>m2.a', 'float'),
    wire('m2.result>c2.n', 'float'),
    wire('c2>ret'),
    wire('getTmp.value>add.a', 'any'),
    wire('c2.r>add.b', 'integer'),
    wire('add.result>ret.r', 'float'),
  ]
);
const stats: GraphFunction = {
  id: 'stats',
  name: 'min and max',
  description: '',
  inputs: [{id: 'xs', name: 'xs', type: 'array'}],
  outputs: [
    {id: 'lo', name: 'lo', type: 'float'},
    {id: 'hi', name: 'hi', type: 'float', default: -1},
  ],
  pure: true,
  graph: 'stats',
  variables: [],
};
const statsGraph = body(
  'stats',
  [
    node('in', 'fn/entry'),
    node('min', 'array/reduce', {op: 'min'}),
    node('ret', 'fn/return'),
  ],
  [wire('in.xs>min.array', 'array'), wire('min.result>ret.lo', 'any')]
);

export function mapDoc(mode: string): GraphDocument {
  {
    const square: GraphFunction = {
      id: 'sq',
      name: 'square',
      description: '',
      inputs: [
        {id: 'x', name: 'x', type: 'float'},
        {id: 'i', name: 'i', type: 'integer'},
      ],
      outputs: [{id: 'y', name: 'y', type: 'float'}],
      pure: false,
      graph: 'sq',
      variables: [],
    };
    const sqGraph = body(
      'sq',
      [
        node('in', 'fn/entry'),
        node('wait', 'flow/delay'),
        node('mul', 'math/multiply'),
        node('ret', 'fn/return'),
      ],
      [
        wire('in>wait'),
        wire('in.x>wait.duration', 'float'),
        wire('wait.exec-completed>ret'),
        wire('in.x>mul.a', 'float'),
        wire('in.x>mul.b', 'float'),
        wire('mul.result>ret.y', 'float'),
      ]
    );
    return doc(
      [
        node('s', 'event/on-start'),
        node('par', 'parallel/branches'),
        node('d0', 'flow/delay', {duration: 0.03}),
        node('d1', 'flow/delay', {duration: 0.01}),
        print('p0', 'zero'),
        print('p1', 'one'),
        node('race', 'parallel/race'),
        node('r0', 'flow/delay', {duration: 0.03}),
        node('r2', 'flow/delay', {duration: 0.005}),
        print('won'),
        node('arr', 'array/create', {item0: 0.02, item1: 0.01, item2: 0.005}),
        node('map', 'parallel/map', {
          functionId: 'sq',
          concurrency: 2,
          mode,
        }),
        print('mapped'),
      ],
      [
        wire('s>par'),
        wire('par.exec-branch0>d0'),
        wire('par.exec-branch1>d1'),
        wire('d0.exec-completed>p0'),
        wire('d1.exec-completed>p1'),
        wire('par.exec-completed>race'),
        wire('race.exec-branch0>r0'),
        wire('race.exec-branch2>r2'),
        wire('race.exec-completed>won'),
        wire('race.winner>won.message', 'any'),
        wire('won>map'),
        wire('arr.array>map.array', 'array'),
        wire('map>mapped'),
        wire('map.results>mapped.message', 'any'),
      ],
      {graphs: [sqGraph], functions: [square]}
    );
  }
}

export interface FlowCase {
  name: string;
  doc: () => GraphDocument;
  /** 가짜 HTTP(`fakeFetch`)가 필요하다. */
  http?: boolean;
}

/** 실행 흐름 · 함수 · 병렬 · HTTP 의 문서. */
export const FLOW_CASES: readonly FlowCase[] = [
  {
    name: 'branches, chains and switches',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: -1, last: 3}),
          node('br', 'flow/branch'),
          node('gt', 'compare/greater', {b: 0}),
          print('yes', 'positive'),
          print('no', 'not positive'),
          node('chain', 'flow/if-else'),
          node('eq1', 'compare/equal', {b: 1}),
          node('eq2', 'compare/equal', {b: 2}),
          print('one', 'one'),
          print('two', 'two'),
          print('other', 'other'),
          node('sw', 'flow/switch', {case0: '-1', case1: '3'}),
          print('m1', 'minus one'),
          print('three', 'three'),
          print('def', 'default'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>br'),
          wire('loop.index>gt.a', 'integer'),
          wire('gt.result>br.condition', 'boolean'),
          wire('br.exec-true>yes'),
          wire('br.exec-false>no'),
          wire('yes>chain'),
          wire('no>chain'),
          wire('loop.index>eq1.a', 'any'),
          wire('loop.index>eq2.a', 'any'),
          wire('eq1.result>chain.cond0', 'boolean'),
          wire('eq2.result>chain.cond1', 'boolean'),
          wire('chain.exec-then0>one'),
          wire('chain.exec-then1>two'),
          wire('chain.exec-else>other'),
          wire('one>sw'),
          wire('two>sw'),
          wire('other>sw'),
          wire('loop.index>sw.value', 'any'),
          wire('sw.exec-case0>m1'),
          wire('sw.exec-case1>three'),
          wire('sw.exec-default>def'),
        ]
      ),
  },
  {
    name: 'loops with break and continue, nested, while and do-while',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('outer', 'flow/for-loop', {first: 1, last: 3}),
          node('inner', 'flow/for-each', {array: ['a', 'b', 'c', 'd']}),
          node('isB', 'compare/equal', {b: 'b'}),
          node('isD', 'compare/equal', {b: 'd'}),
          node('br1', 'flow/branch'),
          node('br2', 'flow/branch'),
          node('cont', 'flow/continue'),
          node('stop', 'flow/break'),
          node('fmt', 'string/format', {template: '{0}{1}'}),
          print('p'),
          print('afterInner', 'inner done'),
          node('w', 'flow/while'),
          node('lt', 'compare/less', {b: 3}),
          node('get', 'var/get', {variableId: 'n'}),
          node('inc', 'var/increment', {variableId: 'n'}),
          node('dw', 'flow/do-while', {condition: false}),
          print('once', 'do-while once'),
          print('end', 'end'),
        ],
        [
          wire('s>outer'),
          wire('outer.exec-body>inner'),
          wire('inner.exec-body>br1'),
          wire('inner.element>isB.a', 'any'),
          wire('isB.result>br1.condition', 'boolean'),
          wire('br1.exec-true>cont'),
          wire('br1.exec-false>br2'),
          wire('inner.element>isD.a', 'any'),
          wire('isD.result>br2.condition', 'boolean'),
          wire('br2.exec-true>stop'),
          wire('br2.exec-false>p'),
          wire('outer.index>fmt.arg0', 'any'),
          wire('inner.element>fmt.arg1', 'any'),
          wire('fmt.result>p.message', 'string'),
          wire('inner.exec-completed>afterInner'),
          wire('outer.exec-completed>w'),
          wire('get.value>lt.a', 'float'),
          wire('lt.result>w.condition', 'boolean'),
          wire('w.exec-body>inc'),
          wire('w.exec-completed>dw'),
          wire('dw.exec-body>once'),
          wire('dw.exec-completed>end'),
        ],
        {variables: vars(['n', 0])}
      ),
  },
  {
    name: 'breaks out of a loop from a node reached from two places',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 0, last: 5}),
          node('seq', 'flow/sequence'),
          node('gt', 'compare/greater', {b: 2}),
          node('br', 'flow/branch'),
          print('a', 'path a'),
          print('b', 'path b'),
          print('shared', 'shared'),
          node('stop', 'flow/break'),
          print('done', 'done'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>br'),
          wire('loop.index>gt.a', 'integer'),
          wire('gt.result>br.condition', 'boolean'),
          wire('br.exec-true>a'),
          wire('br.exec-false>b'),
          wire('a>shared'),
          wire('b>seq'),
          wire('seq.exec-0>shared'),
          wire('shared>stop'),
          wire('loop.exec-completed>done'),
        ]
      ),
  },
  {
    name: 'catches errors, keeps state and skips nodes',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 1, last: 4}),
          node('try', 'flow/try-catch'),
          node('odd', 'math/modulo', {b: 2}),
          node('isOdd', 'compare/equal', {b: 1}),
          node('check', 'debug/assert', {message: 'even number'}),
          print('fine', 'odd ok'),
          print('caught'),
          node('once', 'flow/do-once'),
          print('first', 'only once'),
          node('ff', 'flow/flip-flop'),
          print('A', 'A'),
          print('B', 'B'),
          node('seq', 'flow/sequence'),
          node('gate', 'flow/gate', {startClosed: true}),
          print('through', 'through the gate'),
          node('skip', 'math/add', {a: 5, b: 6}, true),
          print('skipped'),
          node('skipPrint', 'debug/print', {message: 'never'}, true),
          node('log', 'debug/log', {message: {x: 1}, level: 'error'}),
          print('end', 'end'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>try'),
          wire('loop.index>odd.a', 'integer'),
          wire('odd.result>isOdd.a', 'any'),
          wire('isOdd.result>check.condition', 'boolean'),
          wire('try.exec-try>check'),
          wire('check>fine'),
          wire('try.exec-catch>caught'),
          wire('try.error>caught.message', 'string'),
          wire('try.exec-completed>once'),
          wire('once>first'),
          wire('loop.exec-completed>ff'),
          wire('ff.exec-a>A'),
          wire('ff.exec-b>B'),
          wire('A>seq'),
          wire('B>seq'),
          wire('seq.exec-0>gate'),
          wire('seq.exec-1>gate.exec-toggle'),
          wire('seq.exec-2>skipped'),
          wire('gate>through'),
          wire('skip.result>skipped.message', 'any'),
          wire('skipped>skipPrint'),
          wire('skipPrint>log'),
          wire('log>end'),
        ]
      ),
  },
  {
    name: 'runs custom events, ticks, timers, variables and delays',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('call', 'event/call', {eventName: 'hi', payload: {who: 'x'}}),
          node('missing', 'event/call', {eventName: 'nope'}),
          node('timer', 'debug/timer', {label: 'work'}),
          node('wait', 'flow/delay', {duration: 0.01}),
          print('after', 'after'),
          node('ev', 'event/custom', {eventName: 'hi'}),
          print('got'),
          node('tick', 'event/tick', {interval: 0.01, count: 3}),
          node('dec', 'var/decrement', {variableId: 'n', by: 2}),
          print('t'),
          node('unknown', 'var/set', {variableId: 'ghost', value: 1}),
          node('w', 'debug/watch', {value: 5}),
          print('watched'),
        ],
        [
          wire('s>call'),
          wire('call>missing'),
          wire('missing>timer'),
          wire('timer.exec-body>wait'),
          wire('timer.exec-completed>after'),
          wire('ev>got'),
          wire('ev.payload>got.message', 'any'),
          wire('tick>dec'),
          wire('dec>t'),
          wire('tick.tick>t.message', 'any'),
          wire('t>unknown'),
          wire('unknown>w'),
          wire('w>watched'),
          wire('w.value>watched.message', 'any'),
        ],
        {variables: vars(['n', 10])}
      ),
  },
  {
    name: 'stops with an error log',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          print('a', 'before'),
          node('no', 'debug/assert', {condition: false, message: 'nope'}),
          print('b', 'never'),
        ],
        chain(['a', 'no', 'b'])
      ),
  },
  {
    name: 'calls recursive, pure and multi-output functions',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('loop', 'flow/for-loop', {first: 0, last: 7}),
          node('call', 'fn/call', {functionId: 'fib'}),
          print('p'),
          node('st', 'fn/call', {functionId: 'stats', xs: [4, -2, 9]}),
          node('fmt', 'string/format', {template: '{0}/{1}'}),
          print('q'),
        ],
        [
          wire('s>loop'),
          wire('loop.exec-body>call'),
          wire('loop.index>call.n', 'integer'),
          wire('call>p'),
          wire('call.r>p.message', 'any'),
          wire('loop.exec-completed>q'),
          wire('st.lo>fmt.arg0', 'any'),
          wire('st.hi>fmt.arg1', 'any'),
          wire('fmt.result>q.message', 'string'),
        ],
        {graphs: [fibGraph, statsGraph], functions: [fib, stats]}
      ),
  },
  {
    name: 'returns from inside loops and parallel branches',
    doc: () => {
      const find: GraphFunction = {
        id: 'find',
        name: 'find',
        description: '',
        inputs: [],
        outputs: [{id: 'v', name: 'v', type: 'any'}],
        pure: false,
        graph: 'find',
        variables: [],
      };
      const findGraph = body(
        'find',
        [
          node('in', 'fn/entry'),
          node('par', 'parallel/branches'),
          node('slow', 'flow/delay', {duration: 0.03}),
          print('late', 'late'),
          node('loop', 'flow/for-loop', {first: 1, last: 9}),
          node('big', 'compare/greater', {b: 3}),
          node('br', 'flow/branch'),
          node('ret', 'fn/return'),
        ],
        [
          wire('in>par'),
          wire('par.exec-branch0>slow'),
          wire('slow.exec-completed>late'),
          wire('par.exec-branch1>loop'),
          wire('loop.exec-body>br'),
          wire('loop.index>big.a', 'integer'),
          wire('big.result>br.condition', 'boolean'),
          wire('br.exec-true>ret'),
          wire('loop.index>ret.v', 'any'),
        ]
      );
      return doc(
        [
          node('s', 'event/on-start'),
          node('call', 'fn/call', {functionId: 'find'}),
          print('p'),
        ],
        [wire('s>call'), wire('call>p'), wire('call.v>p.message', 'any')],
        {graphs: [findGraph], functions: [find]}
      );
    },
  },
  {name: 'runs branches, races and maps', doc: () => mapDoc('concurrent')},
  {
    name: 'succeeds, fails and posts JSON',
    http: true,
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('h1', 'net/http', {url: '/user', method: 'POST', body: {a: 1}}),
          node('get', 'object/get', {key: 'name'}),
          print('ok'),
          node('h2', 'net/http', {url: '/missing'}),
          print('bad'),
          node('h3', 'net/http', {url: '/down'}),
          print('down'),
        ],
        [
          wire('s>h1'),
          wire('h1.exec-success>ok'),
          wire('h1.data>get.object', 'any'),
          wire('get.value>ok.message', 'any'),
          wire('ok>h2'),
          wire('h2.exec-failure>bad'),
          wire('h2.error>bad.message', 'string'),
          wire('bad>h3'),
          wire('h3.exec-failure>down'),
          wire('h3.error>down.message', 'string'),
        ]
      ),
  },
  {
    name: 'sends PUT, PATCH and DELETE',
    http: true,
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('put', 'net/http', {url: '/user', method: 'PUT', body: {name: 'Ada'}}),
          node('putOk', 'debug/print'),
          node('patch', 'net/http', {url: '/user', method: 'PATCH', body: 'raw'}),
          node('patchOk', 'debug/print'),
          node('del', 'net/http', {url: '/user', method: 'DELETE'}),
          node('delOk', 'debug/print'),
          node('delBad', 'net/http', {url: '/missing', method: 'DELETE'}),
          print('bad'),
        ],
        [
          wire('s>put'),
          wire('put.exec-success>putOk'),
          wire('put.status>putOk.message', 'integer'),
          wire('putOk>patch'),
          wire('patch.exec-success>patchOk'),
          wire('patch.data>patchOk.message', 'any'),
          wire('patchOk>del'),
          wire('del.exec-success>delOk'),
          wire('del.status>delOk.message', 'integer'),
          wire('delOk>delBad'),
          wire('delBad.exec-failure>bad'),
          wire('delBad.error>bad.message', 'string'),
        ]
      ),
  },
  {
    name: 'pushes, logs at every level, passes breakpoints and reroutes, skips notes',
    doc: () =>
      doc(
        [
          node('s', 'event/on-start'),
          node('p1', 'array/push', {array: [1, 2], item: 3}),
          node('p2', 'array/push', {item: 'x'}),
          node('p3', 'array/push'),
          node('r', 'util/reroute'),
          node('arr', 'debug/print'),
          node('empty', 'debug/print'),
          node('bp', 'debug/breakpoint'),
          node('info', 'debug/log', {message: 'plain', level: 'info'}),
          node('warn', 'debug/log', {message: 'careful'}),
          node('error', 'debug/log', {message: {code: 1}, level: 'error'}),
          node('bp2', 'debug/breakpoint', {}, true),
          node('note', 'util/comment', {text: 'a note'}),
          node('memo', 'util/memo', {text: 'remember'}),
          node('mark', 'util/bookmark'),
          print('end', 'end'),
        ],
        [
          wire('s>p1'),
          wire('p1>p2'),
          wire('p1.array>p2.array', 'array'),
          wire('p2>arr'),
          wire('p2.array>r.value', 'any'),
          wire('r.value>arr.message', 'any'),
          wire('arr>p3'),
          wire('p3>empty'),
          wire('p3.array>empty.message', 'array'),
          wire('empty>bp'),
          wire('bp>info'),
          wire('info>warn'),
          wire('warn>error'),
          wire('error>bp2'),
          wire('bp2>end'),
        ]
      ),
  },
];

const response = (
  status: number,
  text: string,
  type = 'application/json'
): HostResponse => ({
  ok: status < 300,
  status,
  url: '',
  headers: {
    get: name => (name.toLowerCase() === 'content-type' ? type : null),
    forEach: fn => fn(type, 'content-type'),
  },
  text: async () => text,
});

/** `/user` 는 JSON, `…missing` 은 404, `…down` 은 연결 실패. 보낸 요청을 `sent` 에 모은다. */
export function fakeFetch(sent: unknown[] = []): HostFetch {
  return async (url, init) => {
    sent.push([url, init?.method, init?.body ?? null]);
    if (url.endsWith('missing')) return response(404, 'no', 'text/plain');
    if (url.endsWith('down')) throw new Error('offline');
    return response(200, '{"name":"Ada"}');
  };
}

/** 견본이 HTTP 요청 노드를 쓰는가. 쓰면 두 쪽에 `fakeFetch` 를 준다. */
export function usesHttp(doc: GraphDocument): boolean {
  return doc.graphs.some(g => g.nodes.some(n => n.kind === 'net/http'));
}

/**
 * 견본의 기록에서 두 쪽이 다르게 남기는 것을 맞춘다. 인터프리터만 남기는 "스레드 대신 동시 실행" 알림은
 * 빼고(docs/guides/codegen.md), 걸린 시간(`… 12 ms`)은 시계를 부르는 횟수가 달라(인터프리터는 기록마다 시각을
 * 찍는다) 수를 지운다.
 */
export function normalizeSampleLogs<T extends readonly [string, string]>(
  logs: T[]
): T[] {
  return logs
    .filter(
      ([message]) => !message.startsWith('Running concurrently instead of on threads')
    )
    .map(
      entry => [entry[0].replace(/\b\d+(\.\d+)? ms$/, 'N ms'), entry[1]] as unknown as T
    );
}
