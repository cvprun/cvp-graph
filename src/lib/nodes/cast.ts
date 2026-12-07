import type {NodeDef, PortType} from '@/lib/schema';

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
  return {
    kind,
    label,
    category: CAST_CATEGORY,
    color: CAST_COLOR,
    description,
    inputs: [{id: 'value', label: 'Value', type: inputType}],
    outputs: [{id: 'result', label: 'Result', type: outputType}],
    isPure: true,
    isEvent: false,
    shape: 'pure',
    compute: inputs => ({result: fn(inputs.value)}),
  };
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
export function findConversion(from: PortType, to: PortType): string | null {
  if (from === to) return null;
  if (from === 'any' || to === 'any') return null;
  const key = `${from}:${to}`;
  return CONVERSION_MAP.get(key) ?? null;
}

const CONVERSION_MAP = new Map<string, string>([
  ['float:integer', 'cast/float-to-int'],
  ['integer:string', 'cast/to-string'],
  ['float:string', 'cast/to-string'],
  ['boolean:string', 'cast/to-string'],
  ['integer:boolean', 'cast/to-bool'],
  ['float:boolean', 'cast/to-bool'],
  ['string:boolean', 'cast/to-bool'],
  ['string:integer', 'cast/string-to-int'],
  ['string:float', 'cast/string-to-float'],
]);
