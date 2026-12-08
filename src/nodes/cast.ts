import {defineNode} from '@/core/define-node';
import type {NodeDef, PortType} from '@/core/schema';

const CAST_COLOR = '#94A3B8';
const CAST_CATEGORY = 'Utility';

function castNode(
  kind: string,
  label: string,
  description: string,
  inputType: PortType,
  outputType: PortType,
  fn: (value: unknown) => unknown
): NodeDef {
  return defineNode({
    kind,
    label,
    category: CAST_CATEGORY,
    color: CAST_COLOR,
    description,
    shape: 'pure',
    inputs: {value: {type: inputType, label: 'Value'}},
    outputs: {result: {type: outputType, label: 'Result'}},
    // 바꾸기 전의 값을 넘긴다(변환이 이 노드의 일이다).
    run: ({values}) => ({result: fn(values.value)}),
  });
}

export const castNodes: NodeDef[] = [
  castNode(
    'cast/float-to-int',
    'Float → Integer',
    'Truncates a float to an integer',
    'float',
    'integer',
    v => Math.trunc(Number(v ?? 0))
  ),
  castNode(
    'cast/to-string',
    'To String',
    'Converts any value to a string',
    'any',
    'string',
    v => (v === undefined || v === null ? '' : String(v))
  ),
  castNode(
    'cast/to-bool',
    'To Boolean',
    'Converts any value to a boolean (truthiness)',
    'any',
    'boolean',
    v => Boolean(v)
  ),
  castNode(
    'cast/string-to-int',
    'String → Integer',
    'Parses a string as an integer (parseInt, base 10)',
    'string',
    'integer',
    v => {
      const n = parseInt(String(v ?? ''), 10);
      return Number.isNaN(n) ? 0 : n;
    }
  ),
  castNode(
    'cast/string-to-float',
    'String → Float',
    'Parses a string as a float (parseFloat)',
    'string',
    'float',
    v => {
      const n = parseFloat(String(v ?? ''));
      return Number.isNaN(n) ? 0 : n;
    }
  ),
];

/**
 * Maps (sourceType → targetType) to a cast node kind when an explicit
 * conversion is meaningful. Returns null when either the types match,
 * the widening is implicit (int → float), or no conversion is defined.
 */

/** 변환 표는 검증과 함께 `@/core/conversions` 에 있다. */
export {findConversion} from '@/core/conversions';
