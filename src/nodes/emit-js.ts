import type {NodeDef, NodeEmitFn} from '@/core/schema';

/**
 * 기본 노드의 JavaScript 내보내기(docs/guides/codegen.md). 입력은 이미 괄호로 싼 식이고 핀 타입에 맞춰져 있다
 * (`context.raw` 는 맞추기 전). 입력 식은 한 번씩만 쓴다(두 번 쓰면 두 번 계산된다). 도우미(`helper`)의 뜻은
 * `src/codegen/js/helpers.ts` 에 있다. 흐름 · 변수 · 이벤트 · 함수 · 병렬 노드는 생성기가 직접 쓴다.
 */
const pure =
  (fn: (i: Record<string, string>) => string): NodeEmitFn =>
  i =>
    fn(i);
const call =
  (helper: string, ...ports: string[]): NodeEmitFn =>
  (i, c) =>
    `${c.helper(helper)}(${ports.map(p => i[p]).join(', ')})`;
/** 끝의 `undefined` 인자를 뺀다(그 도우미는 빠진 인자를 `undefined` 와 같게 본다). */
const variadic =
  (helper: string, ...ports: string[]): NodeEmitFn =>
  (i, c) => {
    const args = ports.map(p => i[p]);
    while (args.length > 0 && args[args.length - 1] === 'undefined') args.pop();
    return `${c.helper(helper)}(${args.join(', ')})`;
  };
const op = (
  c: {values: Record<string, unknown>; literal: (v: unknown) => string},
  fallback: string
) => c.literal(String(c.values.op ?? fallback));

export const JS_EMIT: Readonly<Record<string, NodeEmitFn>> = {
  // 산술
  'math/add': pure(i => `${i.a} + ${i.b}`),
  'math/subtract': pure(i => `${i.a} - ${i.b}`),
  'math/multiply': pure(i => `${i.a} * ${i.b}`),
  'math/divide': call('divide', 'a', 'b'),
  'math/modulo': call('modulo', 'a', 'b'),
  'math/negate': pure(i => `-${i.value}`),
  'math/abs': pure(i => `Math.abs(${i.value})`),
  'math/min': pure(i => `Math.min(${i.a}, ${i.b})`),
  'math/max': pure(i => `Math.max(${i.a}, ${i.b})`),
  'math/clamp': pure(i => `Math.min(Math.max(${i.value}, ${i.min}), ${i.max})`),
  'math/random': call('randomIn', 'min', 'max'),
  'math/power': (i, c) => `${c.helper('finite')}(${i.base} ** ${i.exponent})`,
  'math/sqrt': call('sqrt', 'value'),
  'math/round': call('roundHalfAway', 'value', 'digits'),
  'math/floor': pure(i => `Math.floor(${i.value})`),
  'math/ceil': pure(i => `Math.ceil(${i.value})`),
  'math/sin': pure(i => `Math.sin(${i.value})`),
  'math/cos': pure(i => `Math.cos(${i.value})`),
  // 비교 · 논리
  'compare/equal': pure(i => `${i.a} === ${i.b}`),
  'compare/not-equal': pure(i => `${i.a} !== ${i.b}`),
  'compare/greater': pure(i => `${i.a} > ${i.b}`),
  'compare/less': pure(i => `${i.a} < ${i.b}`),
  'compare/gte': pure(i => `${i.a} >= ${i.b}`),
  'compare/lte': pure(i => `${i.a} <= ${i.b}`),
  'logic/and': pure(i => `${i.a} && ${i.b}`),
  'logic/or': pure(i => `${i.a} || ${i.b}`),
  'logic/not': pure(i => `!${i.value}`),
  'logic/xor': pure(i => `${i.a} !== ${i.b}`),
  'logic/select': pure(i => `${i.condition} ? ${i.a} : ${i.b}`),
  // 문자열
  'string/concat': pure(i => `${i.a} + ${i.b}`),
  'string/length': pure(i => `${i.value}.length`),
  'string/contains': pure(i => `${i.haystack}.includes(${i.needle})`),
  'string/format': variadic('format', 'template', 'arg0', 'arg1', 'arg2'),
  'string/to-string': call('str', 'value'),
  'string/split': call('split', 'value', 'separator'),
  'string/join': call('join', 'array', 'separator'),
  'string/substring': call('substring', 'value', 'start', 'length'),
  'string/replace': call('replace', 'value', 'search', 'replacement'),
  'string/case': (i, c) => `${c.helper('changeCase')}(${i.value}, ${op(c, 'upper')})`,
  // 배열
  'array/create': variadic('arrayCreate', 'item0', 'item1', 'item2'),
  'array/get': pure(i => `${i.array}[${i.index}]`),
  'array/length': pure(i => `${i.array}.length`),
  'array/push': (i, c) => `${c.outputs.array} = [...${i.array}, ${i.item}]`,
  'array/filter': (i, c) =>
    `${c.helper('filter')}(${i.array}, ${op(c, 'truthy')}, ${i.value})`,
  'array/map': (i, c) =>
    `${c.helper('map')}(${i.array}, ${op(c, 'to-string')}, ${i.value})`,
  'array/set': call('setIndex', 'array', 'index', 'item'),
  'array/remove': call('removeAt', 'array', 'index'),
  'array/reduce': (i, c) =>
    `${c.helper('reduce')}(${i.array}, ${op(c, 'sum')}, ${i.initial})`,
  'array/sort': (i, c) =>
    `${c.helper('sort')}(${i.array}, ${i.key}, ${c.literal(c.values.op === 'descending')})`,
  // 객체
  'object/create': call(
    'objectCreate',
    'key0',
    'value0',
    'key1',
    'value1',
    'key2',
    'value2'
  ),
  'object/get': call('objectGet', 'object', 'key'),
  'object/set': call('objectSet', 'object', 'key', 'value'),
  'object/keys': pure(i => `Object.keys(${i.object})`),
  'object/merge': pure(i => `{...${i.a}, ...${i.b}}`),
  // 형 변환(받은 값 그대로를 바꾼다)
  'cast/float-to-int': (_i, c) => `${c.helper('int')}(${c.raw.value})`,
  'cast/to-string': (_i, c) => `${c.helper('toString')}(${c.raw.value})`,
  'cast/to-bool': (_i, c) => `Boolean(${c.raw.value})`,
  'cast/string-to-int': (_i, c) => `${c.helper('parseInt')}(${c.raw.value})`,
  'cast/string-to-float': (_i, c) => `${c.helper('parseFloat')}(${c.raw.value})`,
  'util/reroute': pure(i => i.value),
  // 디버그
  'debug/print': (i, c) => `${c.helper('log')}(${c.helper('printText')}(${i.message}))`,
  'debug/watch': (i, c) => `${c.outputs.value} = ${i.value}`,
  'debug/breakpoint': () => '',
  'debug/assert': (i, c) =>
    `if (!${i.condition}) throw new ${c.helper('Failure')}(${i.message} || 'Assertion failed', 'assert-failed')`,
  'debug/preview': pure(i => i.value),
  'debug/log': (i, c) => {
    const level =
      c.values.level === 'info' || c.values.level === 'error' ? c.values.level : 'warn';
    return `${c.helper('log')}(${c.helper('str')}(${i.message}), ${c.literal(level)})`;
  },
  // 흐름 · 네트워크
  'flow/delay': (i, c) =>
    `await ${c.helper('sleep')}(Math.max(0, ${i.duration}) * 1000)`,
  'net/http': (i, c) => {
    const r = c.temp('response');
    const o = c.outputs;
    const method = c.literal(
      ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(String(c.values.method))
        ? c.values.method
        : 'GET'
    );
    return [
      `const ${r} = await ${c.helper('http')}(${i.url}, ${method}, ${i.headers}, ${i.body}, ${i.timeout});`,
      `${o.status} = ${r}.status;`,
      `${o.data} = ${r}.data;`,
      `${o.responseHeaders} = ${r}.headers;`,
      `${o.error} = ${r}.error;`,
      `${o['exec-success']} = ${r}.ok;`,
      `${o['exec-failure']} = !${r}.ok;`,
    ].join('\n');
  },
};

/** 표의 내보내기를 정의에 붙인다. 이미 있는 것은 두고 언어 하나만 채운다. */
export function attachEmit(
  defs: readonly NodeDef[],
  language: 'js' | 'python',
  table: Readonly<Record<string, NodeEmitFn>>
): void {
  for (const def of defs) {
    const fn = table[def.kind];
    if (fn) def.emit = {...def.emit, [language]: fn};
  }
}
