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
];
