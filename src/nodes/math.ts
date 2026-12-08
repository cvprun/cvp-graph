import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const MATH = {category: 'Math', color: '#3B7A3B', shape: 'pure'} as const;

const add = defineNode({
  ...MATH,
  kind: 'math/add',
  label: 'Add',
  description: '두 수를 더합니다 (a + b)',
  inputs: {a: t.float({default: 0}), b: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: inputs.a + inputs.b}),
});

const subtract = defineNode({
  ...MATH,
  kind: 'math/subtract',
  label: 'Subtract',
  description: '두 수를 뺍니다 (a - b)',
  inputs: {a: t.float({default: 0}), b: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: inputs.a - inputs.b}),
});

const multiply = defineNode({
  ...MATH,
  kind: 'math/multiply',
  label: 'Multiply',
  description: '두 수를 곱합니다 (a × b)',
  inputs: {a: t.float({default: 1}), b: t.float({default: 1})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: inputs.a * inputs.b}),
});

const divide = defineNode({
  ...MATH,
  kind: 'math/divide',
  label: 'Divide',
  description: '두 수를 나눕니다 (a / b). b=0이면 0을 반환합니다.',
  inputs: {a: t.float({default: 0}), b: t.float({default: 1})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: inputs.b === 0 ? 0 : inputs.a / inputs.b}),
});

const modulo = defineNode({
  ...MATH,
  kind: 'math/modulo',
  label: 'Modulo',
  description: '두 정수의 나머지를 계산합니다 (a % b)',
  inputs: {a: t.integer({default: 0}), b: t.integer({default: 1})},
  outputs: {result: t.integer()},
  run: ({inputs}) => ({result: inputs.b === 0 ? 0 : inputs.a % inputs.b}),
});

const negate = defineNode({
  ...MATH,
  kind: 'math/negate',
  label: 'Negate',
  description: '부호를 반전합니다 (-value)',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: -inputs.value}),
});

const abs = defineNode({
  ...MATH,
  kind: 'math/abs',
  label: 'Abs',
  description: '절댓값을 계산합니다',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: Math.abs(inputs.value)}),
});

const min = defineNode({
  ...MATH,
  kind: 'math/min',
  label: 'Min',
  description: '두 수 중 작은 값을 반환합니다',
  inputs: {a: t.float({default: 0}), b: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: Math.min(inputs.a, inputs.b)}),
});

const max = defineNode({
  ...MATH,
  kind: 'math/max',
  label: 'Max',
  description: '두 수 중 큰 값을 반환합니다',
  inputs: {a: t.float({default: 0}), b: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: Math.max(inputs.a, inputs.b)}),
});

const clamp = defineNode({
  ...MATH,
  kind: 'math/clamp',
  label: 'Clamp',
  description: '값을 [min, max] 범위로 제한합니다',
  inputs: {
    value: t.float({default: 0}),
    min: t.float({default: 0}),
    max: t.float({default: 1}),
  },
  outputs: {result: t.float()},
  run: ({inputs}) => ({
    result: Math.min(Math.max(inputs.value, inputs.min), inputs.max),
  }),
});

/** 난수는 호스트에서 받는다(시험에서 고정할 수 있다). */
const random = defineNode({
  ...MATH,
  kind: 'math/random',
  label: 'Random',
  description: '[min, max) 범위의 난수를 생성합니다',
  inputs: {min: t.float({default: 0}), max: t.float({default: 1})},
  outputs: {result: t.float()},
  run: ({inputs, host}) => ({
    result: inputs.min + host.random() * (inputs.max - inputs.min),
  }),
});

const power = defineNode({
  ...MATH,
  kind: 'math/power',
  label: 'Power',
  description: '거듭제곱을 계산합니다 (base ^ exponent). 수가 아니면 0 을 반환합니다.',
  inputs: {base: t.float({default: 2}), exponent: t.float({default: 2})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: finite(inputs.base ** inputs.exponent)}),
});

const sqrt = defineNode({
  ...MATH,
  kind: 'math/sqrt',
  label: 'Square Root',
  description: '제곱근을 계산합니다. 음수면 0 을 반환합니다.',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: inputs.value < 0 ? 0 : Math.sqrt(inputs.value)}),
});

const round = defineNode({
  ...MATH,
  kind: 'math/round',
  label: 'Round',
  description: '소수 digits 자리에서 반올림합니다. 0.5 는 0 에서 먼 쪽으로 갑니다.',
  inputs: {value: t.float({default: 0}), digits: t.integer({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: roundHalfAway(inputs.value, inputs.digits)}),
});

const floor = defineNode({
  ...MATH,
  kind: 'math/floor',
  label: 'Floor',
  description: '작거나 같은 가장 큰 정수를 반환합니다.',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.integer()},
  run: ({inputs}) => ({result: Math.floor(inputs.value)}),
});

const ceil = defineNode({
  ...MATH,
  kind: 'math/ceil',
  label: 'Ceil',
  description: '크거나 같은 가장 작은 정수를 반환합니다.',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.integer()},
  run: ({inputs}) => ({result: Math.ceil(inputs.value)}),
});

const sin = defineNode({
  ...MATH,
  kind: 'math/sin',
  label: 'Sin',
  description: '사인을 계산합니다(라디안).',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: Math.sin(inputs.value)}),
});

const cos = defineNode({
  ...MATH,
  kind: 'math/cos',
  label: 'Cos',
  description: '코사인을 계산합니다(라디안).',
  inputs: {value: t.float({default: 0})},
  outputs: {result: t.float()},
  run: ({inputs}) => ({result: Math.cos(inputs.value)}),
});

/** 무한대 · NaN 을 0 으로 바꾼다(나누기의 0 나누기와 같은 규칙). */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * 0.5 를 0 에서 먼 쪽으로 반올림한다. JavaScript 의 `Math.round` 는 음수에서 위로, Python 의 `round` 는 짝수로 가서
 * 내보낸 코드와 결과가 갈리므로 규칙을 하나로 정했다. 수의 10진 표기(`String`)를 옮겨 반올림하므로 2.675 같은 이진
 * 오차에 흔들리지 않는다(Python 의 `repr` 과 같은 표기다). 자릿수는 -15 ~ 15 로 자른다.
 */
export function roundHalfAway(value: number, digits: number): number {
  if (!Number.isFinite(value)) return 0;
  const d = Math.max(
    -15,
    Math.min(15, Number.isFinite(digits) ? Math.trunc(digits) : 0)
  );
  const abs = Math.abs(value);
  // 이만큼 크면 그 자리 아래가 이미 없다.
  if (abs * 10 ** d >= 2 ** 52) return value;
  const text = String(abs);
  const exact = !text.includes('e');
  const shifted = exact ? Number(`${text}e${d}`) : abs * 10 ** d;
  const rounded = Math.floor(shifted + 0.5);
  const back = exact ? Number(`${rounded}e${-d}`) : rounded / 10 ** d;
  return Math.sign(value) * back || 0;
}

export const mathNodes: NodeDef[] = [
  add,
  subtract,
  multiply,
  divide,
  modulo,
  negate,
  abs,
  min,
  max,
  clamp,
  random,
  power,
  sqrt,
  round,
  floor,
  ceil,
  sin,
  cos,
];
