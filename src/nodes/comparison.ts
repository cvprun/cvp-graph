import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const COMPARE = {category: 'Comparison', color: '#3B7A3B', shape: 'pure'} as const;

function anyCompare(
  kind: string,
  label: string,
  description: string,
  fn: (a: unknown, b: unknown) => boolean
) {
  return defineNode({
    ...COMPARE,
    kind,
    label,
    description,
    inputs: {a: t.any(), b: t.any()},
    outputs: {result: t.boolean()},
    run: ({inputs}) => ({result: fn(inputs.a, inputs.b)}),
  });
}

function numberCompare(
  kind: string,
  label: string,
  description: string,
  fn: (a: number, b: number) => boolean
) {
  return defineNode({
    ...COMPARE,
    kind,
    label,
    description,
    inputs: {a: t.float(), b: t.float()},
    outputs: {result: t.boolean()},
    run: ({inputs}) => ({result: fn(inputs.a, inputs.b)}),
  });
}

export const comparisonNodes: NodeDef[] = [
  anyCompare(
    'compare/equal',
    'Equal',
    '두 값이 같은지 비교합니다 (===)',
    (a, b) => a === b
  ),
  anyCompare(
    'compare/not-equal',
    'Not Equal',
    '두 값이 다른지 비교합니다 (!==)',
    (a, b) => a !== b
  ),
  numberCompare('compare/greater', 'Greater', 'a > b 인지 비교합니다', (a, b) => a > b),
  numberCompare('compare/less', 'Less', 'a < b 인지 비교합니다', (a, b) => a < b),
  numberCompare(
    'compare/gte',
    'Greater or Equal',
    'a >= b 인지 비교합니다',
    (a, b) => a >= b
  ),
  numberCompare(
    'compare/lte',
    'Less or Equal',
    'a <= b 인지 비교합니다',
    (a, b) => a <= b
  ),
];
