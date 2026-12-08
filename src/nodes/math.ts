import type {NodeDef} from '@/core/schema';

const MATH_COLOR = '#3B7A3B';

function numberInput(
  inputs: Record<string, unknown>,
  key: string,
  fallback = 0
): number {
  return Number(inputs[key] ?? fallback);
}

function pureMath(
  kind: string,
  label: string,
  description: string,
  ports: {id: string; label: string; type: 'float' | 'integer'; default?: number}[],
  outputType: 'float' | 'integer',
  fn: (inputs: Record<string, unknown>) => number
): NodeDef {
  return {
    kind,
    label,
    category: 'Math',
    color: MATH_COLOR,
    description,
    inputs: ports.map(p => ({
      id: p.id,
      label: p.label,
      type: p.type,
      default: p.default ?? 0,
    })),
    outputs: [{id: 'result', label: 'Result', type: outputType}],
    isPure: true,
    isEvent: false,
    shape: 'pure',
    compute: inputs => ({result: fn(inputs)}),
  };
}

const add = pureMath(
  'math/add',
  'Add',
  '두 수를 더합니다 (a + b)',
  [
    {id: 'a', label: 'A', type: 'float'},
    {id: 'b', label: 'B', type: 'float'},
  ],
  'float',
  i => numberInput(i, 'a') + numberInput(i, 'b')
);

const subtract = pureMath(
  'math/subtract',
  'Subtract',
  '두 수를 뺍니다 (a - b)',
  [
    {id: 'a', label: 'A', type: 'float'},
    {id: 'b', label: 'B', type: 'float'},
  ],
  'float',
  i => numberInput(i, 'a') - numberInput(i, 'b')
);

const multiply = pureMath(
  'math/multiply',
  'Multiply',
  '두 수를 곱합니다 (a × b)',
  [
    {id: 'a', label: 'A', type: 'float', default: 1},
    {id: 'b', label: 'B', type: 'float', default: 1},
  ],
  'float',
  i => numberInput(i, 'a', 1) * numberInput(i, 'b', 1)
);

const divide = pureMath(
  'math/divide',
  'Divide',
  '두 수를 나눕니다 (a / b). b=0이면 0을 반환합니다.',
  [
    {id: 'a', label: 'A', type: 'float'},
    {id: 'b', label: 'B', type: 'float', default: 1},
  ],
  'float',
  i => {
    const b = numberInput(i, 'b', 1);
    return b === 0 ? 0 : numberInput(i, 'a') / b;
  }
);

const modulo = pureMath(
  'math/modulo',
  'Modulo',
  '두 정수의 나머지를 계산합니다 (a % b)',
  [
    {id: 'a', label: 'A', type: 'integer'},
    {id: 'b', label: 'B', type: 'integer', default: 1},
  ],
  'integer',
  i => {
    const b = Math.trunc(numberInput(i, 'b', 1));
    return b === 0 ? 0 : Math.trunc(numberInput(i, 'a')) % b;
  }
);

const negate = pureMath(
  'math/negate',
  'Negate',
  '부호를 반전합니다 (-value)',
  [{id: 'value', label: 'Value', type: 'float'}],
  'float',
  i => -numberInput(i, 'value')
);

const abs = pureMath(
  'math/abs',
  'Abs',
  '절댓값을 계산합니다',
  [{id: 'value', label: 'Value', type: 'float'}],
  'float',
  i => Math.abs(numberInput(i, 'value'))
);

const min = pureMath(
  'math/min',
  'Min',
  '두 수 중 작은 값을 반환합니다',
  [
    {id: 'a', label: 'A', type: 'float'},
    {id: 'b', label: 'B', type: 'float'},
  ],
  'float',
  i => Math.min(numberInput(i, 'a'), numberInput(i, 'b'))
);

const max = pureMath(
  'math/max',
  'Max',
  '두 수 중 큰 값을 반환합니다',
  [
    {id: 'a', label: 'A', type: 'float'},
    {id: 'b', label: 'B', type: 'float'},
  ],
  'float',
  i => Math.max(numberInput(i, 'a'), numberInput(i, 'b'))
);

const clamp = pureMath(
  'math/clamp',
  'Clamp',
  '값을 [min, max] 범위로 제한합니다',
  [
    {id: 'value', label: 'Value', type: 'float'},
    {id: 'min', label: 'Min', type: 'float'},
    {id: 'max', label: 'Max', type: 'float', default: 1},
  ],
  'float',
  i => {
    const value = numberInput(i, 'value');
    const lo = numberInput(i, 'min');
    const hi = numberInput(i, 'max', 1);
    return Math.min(Math.max(value, lo), hi);
  }
);

const random = pureMath(
  'math/random',
  'Random',
  '[min, max) 범위의 난수를 생성합니다',
  [
    {id: 'min', label: 'Min', type: 'float'},
    {id: 'max', label: 'Max', type: 'float', default: 1},
  ],
  'float',
  i => {
    const lo = numberInput(i, 'min');
    const hi = numberInput(i, 'max', 1);
    return lo + Math.random() * (hi - lo);
  }
);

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
