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

export const logicNodes: NodeDef[] = [and, or, not];
