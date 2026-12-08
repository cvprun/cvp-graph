import type {NodeDef} from '@/core/schema';

const STRING_COLOR = '#3B7A3B';

function asString(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const concat: NodeDef = {
  kind: 'string/concat',
  label: 'Concat',
  category: 'String',
  color: STRING_COLOR,
  description: '두 문자열을 이어 붙입니다',
  inputs: [
    {id: 'a', label: 'A', type: 'string', default: ''},
    {id: 'b', label: 'B', type: 'string', default: ''},
  ],
  outputs: [{id: 'result', label: 'Result', type: 'string'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: asString(inputs.a) + asString(inputs.b)}),
};

const length: NodeDef = {
  kind: 'string/length',
  label: 'Length',
  category: 'String',
  color: STRING_COLOR,
  description: '문자열의 길이를 반환합니다',
  inputs: [{id: 'value', label: 'Value', type: 'string', default: ''}],
  outputs: [{id: 'result', label: 'Result', type: 'integer'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: asString(inputs.value).length}),
};

const contains: NodeDef = {
  kind: 'string/contains',
  label: 'Contains',
  category: 'String',
  color: STRING_COLOR,
  description: '문자열이 특정 부분 문자열을 포함하는지 검사합니다',
  inputs: [
    {id: 'haystack', label: 'Haystack', type: 'string', default: ''},
    {id: 'needle', label: 'Needle', type: 'string', default: ''},
  ],
  outputs: [{id: 'result', label: 'Result', type: 'boolean'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({
    result: asString(inputs.haystack).includes(asString(inputs.needle)),
  }),
};

const format: NodeDef = {
  kind: 'string/format',
  label: 'Format',
  category: 'String',
  color: STRING_COLOR,
  description: '{0}, {1} 플레이스홀더를 인자로 치환합니다',
  inputs: [
    {id: 'template', label: 'Template', type: 'string', default: ''},
    {id: 'arg0', label: 'Arg 0', type: 'any'},
    {id: 'arg1', label: 'Arg 1', type: 'any'},
    {id: 'arg2', label: 'Arg 2', type: 'any'},
  ],
  outputs: [{id: 'result', label: 'Result', type: 'string'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => {
    const template = asString(inputs.template);
    const args = [inputs.arg0, inputs.arg1, inputs.arg2];
    return {
      result: template.replace(/\{(\d+)\}/g, (_, index) => {
        const idx = Number(index);
        return idx >= 0 && idx < args.length ? asString(args[idx]) : '';
      }),
    };
  },
};

const toString: NodeDef = {
  kind: 'string/to-string',
  label: 'To String',
  category: 'String',
  color: STRING_COLOR,
  description: '임의의 값을 문자열로 변환합니다',
  inputs: [{id: 'value', label: 'Value', type: 'any'}],
  outputs: [{id: 'result', label: 'Result', type: 'string'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: inputs => ({result: asString(inputs.value)}),
};

export const stringNodes: NodeDef[] = [concat, length, contains, format, toString];
