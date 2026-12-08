import type {NodeDef} from '@/core/schema';

const LOGIC_COLOR = '#3B7A3B';

const and: NodeDef = {
  kind: 'logic/and',
  label: 'AND',
  category: 'Logic',
  color: LOGIC_COLOR,
  description: '두 불린 값의 논리곱을 계산합니다',
  inputs: [
    {id: 'a', label: 'A', type: 'boolean', default: false},
    {id: 'b', label: 'B', type: 'boolean', default: false},
  ],
  outputs: [{id: 'result', label: 'Result', type: 'boolean'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: Boolean(inputs.a) && Boolean(inputs.b)}),
};

const or: NodeDef = {
  kind: 'logic/or',
  label: 'OR',
  category: 'Logic',
  color: LOGIC_COLOR,
  description: '두 불린 값의 논리합을 계산합니다',
  inputs: [
    {id: 'a', label: 'A', type: 'boolean', default: false},
    {id: 'b', label: 'B', type: 'boolean', default: false},
  ],
  outputs: [{id: 'result', label: 'Result', type: 'boolean'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: Boolean(inputs.a) || Boolean(inputs.b)}),
};

const not: NodeDef = {
  kind: 'logic/not',
  label: 'NOT',
  category: 'Logic',
  color: LOGIC_COLOR,
  description: '불린 값을 반전합니다',
  inputs: [{id: 'value', label: 'Value', type: 'boolean', default: false}],
  outputs: [{id: 'result', label: 'Result', type: 'boolean'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: !inputs.value}),
};

export const logicNodes: NodeDef[] = [and, or, not];
