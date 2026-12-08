import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const ARRAY = {category: 'Array', color: '#8B5CF6'} as const;

const create = defineNode({
  ...ARRAY,
  kind: 'array/create',
  label: 'Create Array',
  description: '여러 요소로 새 배열을 만듭니다',
  shape: 'pure',
  inputs: {
    item0: t.any({label: 'Item 0'}),
    item1: t.any({label: 'Item 1'}),
    item2: t.any({label: 'Item 2'}),
  },
  outputs: {array: t.array()},
  run: ({inputs}) => ({
    array: [inputs.item0, inputs.item1, inputs.item2].filter(v => v !== undefined),
  }),
});

const getIndex = defineNode({
  ...ARRAY,
  kind: 'array/get',
  label: 'Get Index',
  description: '배열에서 index 위치의 요소를 가져옵니다',
  shape: 'pure',
  inputs: {array: t.array(), index: t.integer({default: 0})},
  outputs: {element: t.any()},
  run: ({inputs}) => ({element: inputs.array[inputs.index]}),
});

const arrayLength = defineNode({
  ...ARRAY,
  kind: 'array/length',
  label: 'Length',
  description: '배열의 길이를 반환합니다',
  shape: 'pure',
  inputs: {array: t.array()},
  outputs: {result: t.integer()},
  run: ({inputs}) => ({result: inputs.array.length}),
});

const push = defineNode({
  ...ARRAY,
  kind: 'array/push',
  label: 'Push',
  description: '배열 끝에 요소를 추가한 새 배열을 반환합니다',
  inputs: {exec: t.exec(), array: t.array(), item: t.any()},
  outputs: {exec: t.exec(), array: t.array()},
  run: ({inputs}) => ({exec: true, array: [...inputs.array, inputs.item]}),
});

/** 비교값이 없어도 되는 연산. 나머지는 `value` 포트를 함께 쓴다. */
function testValue(op: string, item: unknown, operand: unknown): boolean {
  switch (op) {
    case 'not-empty':
      return item !== undefined && item !== null && item !== '';
    case 'equal':
      return item === operand;
    case 'not-equal':
      return item !== operand;
    case 'greater':
      return Number(item) > Number(operand);
    case 'greater-equal':
      return Number(item) >= Number(operand);
    case 'less':
      return Number(item) < Number(operand);
    case 'less-equal':
      return Number(item) <= Number(operand);
    default:
      return Boolean(item);
  }
}

function transformValue(op: string, item: unknown, operand: unknown): unknown {
  switch (op) {
    case 'add':
      return Number(item) + Number(operand);
    case 'multiply':
      return Number(item) * Number(operand);
    case 'get-property': {
      if (typeof item !== 'object' || item === null) return undefined;
      return (item as Record<string, unknown>)[String(operand)];
    }
    default:
      return String(item);
  }
}

const filter = defineNode({
  ...ARRAY,
  kind: 'array/filter',
  label: 'Filter',
  description: '조건에 맞는 요소만 남깁니다',
  shape: 'pure',
  inputs: {array: t.array(), value: t.any()},
  outputs: {array: t.array()},
  options: [
    {
      id: 'op',
      label: 'Test',
      // 기본값은 예전 하드코딩 동작(truthy)이라 저장된 문서가 그대로 동작한다.
      default: 'truthy',
      choices: [
        {value: 'truthy', label: 'is truthy'},
        {value: 'not-empty', label: 'is not empty'},
        {value: 'equal', label: '='},
        {value: 'not-equal', label: '!='},
        {value: 'greater', label: '>'},
        {value: 'greater-equal', label: '>='},
        {value: 'less', label: '<'},
        {value: 'less-equal', label: '<='},
      ],
    },
  ],
  run: ({inputs, values}) => {
    const op = String(values.op ?? 'truthy');
    return {array: inputs.array.filter(item => testValue(op, item, inputs.value))};
  },
});

const map = defineNode({
  ...ARRAY,
  kind: 'array/map',
  label: 'Map',
  description: '각 요소를 변환합니다',
  shape: 'pure',
  inputs: {array: t.array(), value: t.any()},
  outputs: {array: t.array()},
  options: [
    {
      id: 'op',
      label: 'Transform',
      default: 'to-string',
      choices: [
        {value: 'to-string', label: 'to string'},
        {value: 'add', label: '+'},
        {value: 'multiply', label: 'x'},
        {value: 'get-property', label: 'property'},
      ],
    },
  ],
  run: ({inputs, values}) => {
    const op = String(values.op ?? 'to-string');
    return {array: inputs.array.map(item => transformValue(op, item, inputs.value))};
  },
});

export const arrayNodes: NodeDef[] = [create, getIndex, arrayLength, push, filter, map];
