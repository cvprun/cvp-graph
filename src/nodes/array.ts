import type {NodeDef} from '@/core/schema';

const ARRAY_COLOR = '#8B5CF6';

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const create: NodeDef = {
  kind: 'array/create',
  label: 'Create Array',
  category: 'Array',
  color: ARRAY_COLOR,
  description: '여러 요소로 새 배열을 만듭니다',
  inputs: [
    {id: 'item0', label: 'Item 0', type: 'any'},
    {id: 'item1', label: 'Item 1', type: 'any'},
    {id: 'item2', label: 'Item 2', type: 'any'},
  ],
  outputs: [{id: 'array', label: 'Array', type: 'array'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => {
    const items = [inputs.item0, inputs.item1, inputs.item2].filter(
      v => v !== undefined
    );
    return {array: items};
  },
};

const getIndex: NodeDef = {
  kind: 'array/get',
  label: 'Get Index',
  category: 'Array',
  color: ARRAY_COLOR,
  description: '배열에서 index 위치의 요소를 가져옵니다',
  inputs: [
    {id: 'array', label: 'Array', type: 'array'},
    {id: 'index', label: 'Index', type: 'integer', default: 0},
  ],
  outputs: [{id: 'element', label: 'Element', type: 'any'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => {
    const arr = asArray(inputs.array);
    const index = Math.trunc(Number(inputs.index ?? 0));
    return {element: arr[index]};
  },
};

const arrayLength: NodeDef = {
  kind: 'array/length',
  label: 'Length',
  category: 'Array',
  color: ARRAY_COLOR,
  description: '배열의 길이를 반환합니다',
  inputs: [{id: 'array', label: 'Array', type: 'array'}],
  outputs: [{id: 'result', label: 'Result', type: 'integer'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: asArray(inputs.array).length}),
};

const push: NodeDef = {
  kind: 'array/push',
  label: 'Push',
  category: 'Array',
  color: ARRAY_COLOR,
  description: '배열 끝에 요소를 추가한 새 배열을 반환합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'array', label: 'Array', type: 'array'},
    {id: 'item', label: 'Item', type: 'any'},
  ],
  outputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'array', label: 'Array', type: 'array'},
  ],
  isPure: false,
  isEvent: false,
  compute: inputs => ({
    exec: true,
    array: [...asArray(inputs.array), inputs.item],
  }),
};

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

const filter: NodeDef = {
  kind: 'array/filter',
  label: 'Filter',
  category: 'Array',
  color: ARRAY_COLOR,
  description: '조건에 맞는 요소만 남깁니다',
  inputs: [
    {id: 'array', label: 'Array', type: 'array'},
    {id: 'value', label: 'Value', type: 'any'},
  ],
  outputs: [{id: 'array', label: 'Array', type: 'array'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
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
  compute: inputs => {
    const op = String(inputs.op ?? 'truthy');
    return {
      array: asArray(inputs.array).filter(item => testValue(op, item, inputs.value)),
    };
  },
};

const map: NodeDef = {
  kind: 'array/map',
  label: 'Map',
  category: 'Array',
  color: ARRAY_COLOR,
  description: '각 요소를 변환합니다',
  inputs: [
    {id: 'array', label: 'Array', type: 'array'},
    {id: 'value', label: 'Value', type: 'any'},
  ],
  outputs: [{id: 'array', label: 'Array', type: 'array'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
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
  compute: inputs => {
    const op = String(inputs.op ?? 'to-string');
    return {
      array: asArray(inputs.array).map(item => transformValue(op, item, inputs.value)),
    };
  },
};

export const arrayNodes: NodeDef[] = [create, getIndex, arrayLength, push, filter, map];
