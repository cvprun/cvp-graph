import type {NodeDef, PortType} from '@/core/schema';

const COMPARE_COLOR = '#3B7A3B';

function compareNode(
  kind: string,
  label: string,
  description: string,
  aType: PortType,
  bType: PortType,
  fn: (a: unknown, b: unknown) => boolean
): NodeDef {
  return {
    kind,
    label,
    category: 'Comparison',
    color: COMPARE_COLOR,
    description,
    inputs: [
      {id: 'a', label: 'A', type: aType},
      {id: 'b', label: 'B', type: bType},
    ],
    outputs: [{id: 'result', label: 'Result', type: 'boolean'}],
    isPure: true,
    isEvent: false,
    shape: 'pure',
    compute: inputs => ({result: fn(inputs.a, inputs.b)}),
  };
}

function num(value: unknown): number {
  return Number(value ?? 0);
}

const equal = compareNode(
  'compare/equal',
  'Equal',
  '두 값이 같은지 비교합니다 (===)',
  'any',
  'any',
  (a, b) => a === b
);

const notEqual = compareNode(
  'compare/not-equal',
  'Not Equal',
  '두 값이 다른지 비교합니다 (!==)',
  'any',
  'any',
  (a, b) => a !== b
);

const greater = compareNode(
  'compare/greater',
  'Greater',
  'a > b 인지 비교합니다',
  'float',
  'float',
  (a, b) => num(a) > num(b)
);

const less = compareNode(
  'compare/less',
  'Less',
  'a < b 인지 비교합니다',
  'float',
  'float',
  (a, b) => num(a) < num(b)
);

const gte = compareNode(
  'compare/gte',
  'Greater or Equal',
  'a >= b 인지 비교합니다',
  'float',
  'float',
  (a, b) => num(a) >= num(b)
);

const lte = compareNode(
  'compare/lte',
  'Less or Equal',
  'a <= b 인지 비교합니다',
  'float',
  'float',
  (a, b) => num(a) <= num(b)
);

export const comparisonNodes: NodeDef[] = [equal, notEqual, greater, less, gte, lte];
