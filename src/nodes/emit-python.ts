import type {NodeEmitFn} from '@/core/schema';

/**
 * 기본 노드의 Python 내보내기(docs/guides/codegen.md). `emit-js.ts` 와 같은 꼴이고, JavaScript 와 뜻이 다른 곳
 * (나눗셈 · 나머지 · 같음 · 글자 길이 · 수의 글자)은 도우미(`src/codegen/python/helpers.ts`)가 맞춘다.
 */
const pure =
  (fn: (i: Record<string, string>) => string): NodeEmitFn =>
  i =>
    fn(i);
const call =
  (helper: string, ...ports: string[]): NodeEmitFn =>
  (i, c) =>
    `${c.helper(helper)}(${ports.map(p => i[p]).join(', ')})`;
/** 끝의 `None` 인자를 뺀다(그 도우미는 빠진 인자를 `None` 과 같게 본다). */
const variadic =
  (helper: string, ...ports: string[]): NodeEmitFn =>
  (i, c) => {
    const args = ports.map(p => i[p]);
    while (args.length > 0 && args[args.length - 1] === 'None') args.pop();
    return `${c.helper(helper)}(${args.join(', ')})`;
  };
const op = (
  c: {values: Record<string, unknown>; literal: (v: unknown) => string},
  fallback: string
) => c.literal(String(c.values.op ?? fallback));

export const PY_EMIT: Readonly<Record<string, NodeEmitFn>> = {
  // 산술
  'math/add': pure(i => `${i.a} + ${i.b}`),
  'math/subtract': pure(i => `${i.a} - ${i.b}`),
  'math/multiply': pure(i => `${i.a} * ${i.b}`),
  'math/divide': call('divide', 'a', 'b'),
  'math/modulo': call('modulo', 'a', 'b'),
  'math/negate': pure(i => `-${i.value}`),
  'math/abs': pure(i => `abs(${i.value})`),
  'math/min': call('min', 'a', 'b'),
  'math/max': call('max', 'a', 'b'),
  'math/clamp': (i, c) =>
    `${c.helper('min')}(${c.helper('max')}(${i.value}, ${i.min}), ${i.max})`,
  'math/random': call('randomIn', 'min', 'max'),
  'math/power': call('power', 'base', 'exponent'),
  'math/sqrt': call('sqrt', 'value'),
  'math/round': call('roundHalfAway', 'value', 'digits'),
  'math/floor': call('floor', 'value'),
  'math/ceil': call('ceil', 'value'),
  'math/sin': call('sin', 'value'),
  'math/cos': call('cos', 'value'),
  // 비교 · 논리
  'compare/equal': call('same', 'a', 'b'),
  'compare/not-equal': (i, c) => `not ${c.helper('same')}(${i.a}, ${i.b})`,
  'compare/greater': pure(i => `${i.a} > ${i.b}`),
  'compare/less': pure(i => `${i.a} < ${i.b}`),
  'compare/gte': pure(i => `${i.a} >= ${i.b}`),
  'compare/lte': pure(i => `${i.a} <= ${i.b}`),
  'logic/and': pure(i => `${i.a} and ${i.b}`),
  'logic/or': pure(i => `${i.a} or ${i.b}`),
  'logic/not': pure(i => `not ${i.value}`),
  'logic/xor': pure(i => `${i.a} != ${i.b}`),
  'logic/select': pure(i => `${i.a} if ${i.condition} else ${i.b}`),
  // 문자열
  'string/concat': pure(i => `${i.a} + ${i.b}`),
  'string/length': call('len16', 'value'),
  'string/contains': pure(i => `${i.needle} in ${i.haystack}`),
  'string/format': variadic('format', 'template', 'arg0', 'arg1', 'arg2'),
  'string/to-string': call('str', 'value'),
  'string/split': call('split', 'value', 'separator'),
  'string/join': call('join', 'array', 'separator'),
  'string/substring': call('substring', 'value', 'start', 'length'),
  'string/replace': call('replace', 'value', 'search', 'replacement'),
  'string/case': (i, c) => `${c.helper('changeCase')}(${i.value}, ${op(c, 'upper')})`,
  // 배열
  'array/create': variadic('arrayCreate', 'item0', 'item1', 'item2'),
  'array/get': call('at', 'array', 'index'),
  'array/length': pure(i => `len(${i.array})`),
  'array/push': (i, c) => `${c.outputs.array} = [*${i.array}, ${i.item}]`,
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
  'object/set': pure(i => `{**${i.object}, ${i.key}: ${i.value}}`),
  'object/keys': call('keys', 'object'),
  'object/merge': pure(i => `{**${i.a}, **${i.b}}`),
  // 형 변환(받은 값 그대로를 바꾼다)
  'cast/float-to-int': (_i, c) => `${c.helper('int')}(${c.raw.value})`,
  'cast/to-string': (_i, c) => `${c.helper('toString')}(${c.raw.value})`,
  'cast/to-bool': (_i, c) => `${c.helper('truthy')}(${c.raw.value})`,
  'cast/string-to-int': (_i, c) => `${c.helper('parseInt')}(${c.raw.value})`,
  'cast/string-to-float': (_i, c) => `${c.helper('parseFloat')}(${c.raw.value})`,
  'util/reroute': pure(i => i.value),
  // 디버그
  'debug/print': (i, c) => `${c.helper('log')}(${c.helper('printText')}(${i.message}))`,
  'debug/watch': (i, c) => `${c.outputs.value} = ${i.value}`,
  'debug/breakpoint': () => '',
  'debug/assert': (i, c) =>
    `if not ${i.condition}: raise ${c.helper('Failure')}(${i.message} or "Assertion failed", "assert-failed")`,
  'debug/preview': pure(i => i.value),
  'debug/log': (i, c) => {
    const level =
      c.values.level === 'info' || c.values.level === 'error' ? c.values.level : 'warn';
    return `${c.helper('log')}(${c.helper('str')}(${i.message}), ${c.literal(level)})`;
  },
  // 흐름 · 네트워크
  'flow/delay': (i, c) => `await ${c.helper('sleep')}(max(0, ${i.duration}) * 1000)`,
  'net/http': (i, c) => {
    const r = c.temp('response');
    const o = c.outputs;
    const method = c.literal(
      ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(String(c.values.method))
        ? c.values.method
        : 'GET'
    );
    return [
      `${r} = await ${c.helper('http')}(${i.url}, ${method}, ${i.headers}, ${i.body}, ${i.timeout})`,
      `${o.status} = ${r}["status"]`,
      `${o.data} = ${r}["data"]`,
      `${o.responseHeaders} = ${r}["headers"]`,
      `${o.error} = ${r}["error"]`,
      `${o['exec-success']} = ${r}["ok"]`,
      `${o['exec-failure']} = not ${r}["ok"]`,
    ].join('\n');
  },
};
