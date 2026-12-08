import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const LOGIC = {category: 'Logic', color: '#3B7A3B', shape: 'pure'} as const;

const and = defineNode({
  ...LOGIC,
  kind: 'logic/and',
  label: 'AND',
  description: '두 불린 값의 논리곱을 계산합니다',
  inputs: {a: t.boolean({default: false}), b: t.boolean({default: false})},
  outputs: {result: t.boolean()},
  run: ({inputs}) => ({result: inputs.a && inputs.b}),
});

const or = defineNode({
  ...LOGIC,
  kind: 'logic/or',
  label: 'OR',
  description: '두 불린 값의 논리합을 계산합니다',
  inputs: {a: t.boolean({default: false}), b: t.boolean({default: false})},
  outputs: {result: t.boolean()},
  run: ({inputs}) => ({result: inputs.a || inputs.b}),
});

const not = defineNode({
  ...LOGIC,
  kind: 'logic/not',
  label: 'NOT',
  description: '불린 값을 반전합니다',
  inputs: {value: t.boolean({default: false})},
  outputs: {result: t.boolean()},
  run: ({inputs}) => ({result: !inputs.value}),
});

const xor = defineNode({
  ...LOGIC,
  kind: 'logic/xor',
  label: 'XOR',
  description: '두 불린 값 중 하나만 참이면 참입니다.',
  inputs: {a: t.boolean({default: false}), b: t.boolean({default: false})},
  outputs: {result: t.boolean()},
  run: ({inputs}) => ({result: inputs.a !== inputs.b}),
});

const select = defineNode({
  ...LOGIC,
  kind: 'logic/select',
  label: 'Select',
  description: '조건이 참이면 a, 거짓이면 b 를 고릅니다.',
  inputs: {condition: t.boolean({default: true}), a: t.any(), b: t.any()},
  outputs: {result: t.any()},
  run: ({inputs}) => ({result: inputs.condition ? inputs.a : inputs.b}),
});

export const logicNodes: NodeDef[] = [and, or, not, xor, select];
