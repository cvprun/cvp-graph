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

const setIndex = defineNode({
  ...ARRAY,
  kind: 'array/set',
  label: 'Set Index',
  description:
    'index 위치를 바꾼 새 배열을 반환합니다. index 가 길이와 같으면 끝에 더하고, 범위 밖이면 그대로 둡니다.',
  shape: 'pure',
  inputs: {array: t.array(), index: t.integer({default: 0}), item: t.any()},
  outputs: {array: t.array()},
  run: ({inputs}) => {
    const {array, index, item} = inputs;
    if (!(index >= 0 && index <= array.length)) return {array};
    const next = [...array];
    next[index] = item;
    return {array: next};
  },
});

const removeAt = defineNode({
  ...ARRAY,
  kind: 'array/remove',
  label: 'Remove Index',
  description:
    'index 위치의 요소를 뺀 새 배열과 뺀 요소를 반환합니다. 음수는 끝에서 셉니다.',
  shape: 'pure',
  inputs: {array: t.array(), index: t.integer({default: -1})},
  outputs: {array: t.array(), item: t.any()},
  run: ({inputs}) => {
    const {array} = inputs;
    const index = inputs.index < 0 ? array.length + inputs.index : inputs.index;
    if (!(index >= 0 && index < array.length)) return {array, item: undefined};
    return {
      array: [...array.slice(0, index), ...array.slice(index + 1)],
      item: array[index],
    };
  },
});

function toNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const reduce = defineNode({
  ...ARRAY,
  kind: 'array/reduce',
  label: 'Reduce',
  description:
    '배열을 값 하나로 줄입니다(합 · 곱 · 최솟값 · 최댓값 · 평균 · 개수). 빈 배열이면 initial 을 반환합니다.',
  shape: 'pure',
  inputs: {array: t.array(), initial: t.any({default: 0})},
  outputs: {result: t.any()},
  options: [
    {
      id: 'op',
      label: 'Reduce',
      default: 'sum',
      choices: [
        {value: 'sum', label: 'sum'},
        {value: 'product', label: 'product'},
        {value: 'min', label: 'min'},
        {value: 'max', label: 'max'},
        {value: 'average', label: 'average'},
        {value: 'count', label: 'count'},
      ],
    },
  ],
  run: ({inputs, values}) => {
    const items = inputs.array.map(toNumber);
    const op = String(values.op ?? 'sum');
    if (op === 'count') return {result: inputs.array.length};
    if (items.length === 0) return {result: inputs.initial};
    switch (op) {
      case 'product':
        return {result: items.reduce((a, b) => a * b, 1)};
      case 'min':
        return {result: Math.min(...items)};
      case 'max':
        return {result: Math.max(...items)};
      case 'average':
        return {result: items.reduce((a, b) => a + b, 0) / items.length};
      default:
        return {result: items.reduce((a, b) => a + b, 0)};
    }
  },
});

/**
 * 정렬 비교. 수끼리는 크기로, 나머지는 문자열(코드 포인트 순)로 견준다. 수가 문자열보다 앞이다. 로캘을 쓰지 않아
 * 내보낸 JavaScript · Python 과 결과가 같다.
 */
export function compareValues(a: unknown, b: unknown): number {
  const an = typeof a === 'number';
  const bn = typeof b === 'number';
  if (an && bn) return (a as number) - (b as number);
  if (an !== bn) return an ? -1 : 1;
  const as = typeof a === 'string' ? a : (JSON.stringify(a) ?? '');
  const bs = typeof b === 'string' ? b : (JSON.stringify(b) ?? '');
  return as < bs ? -1 : as > bs ? 1 : 0;
}

const sort = defineNode({
  ...ARRAY,
  kind: 'array/sort',
  label: 'Sort',
  description:
    '정렬한 새 배열을 반환합니다. key 를 주면 객체의 그 속성으로 정렬합니다.',
  shape: 'pure',
  inputs: {array: t.array(), key: t.string({default: ''})},
  outputs: {array: t.array()},
  options: [
    {
      id: 'op',
      label: 'Order',
      default: 'ascending',
      choices: [
        {value: 'ascending', label: 'ascending'},
        {value: 'descending', label: 'descending'},
      ],
    },
  ],
  run: ({inputs, values}) => {
    const key = inputs.key;
    const pick = (item: unknown) =>
      key && typeof item === 'object' && item !== null && Object.hasOwn(item, key)
        ? (item as Record<string, unknown>)[key]
        : item;
    const sign = values.op === 'descending' ? -1 : 1;
    return {
      array: [...inputs.array].sort((a, b) => sign * compareValues(pick(a), pick(b))),
    };
  },
});

export const arrayNodes: NodeDef[] = [
  create,
  getIndex,
  arrayLength,
  push,
  filter,
  map,
  setIndex,
  removeAt,
  reduce,
  sort,
];
