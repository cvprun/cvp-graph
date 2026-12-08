import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const STRING = {category: 'String', color: '#3B7A3B', shape: 'pure'} as const;

const concat = defineNode({
  ...STRING,
  kind: 'string/concat',
  label: 'Concat',
  description: '두 문자열을 이어 붙입니다',
  inputs: {a: t.string({default: ''}), b: t.string({default: ''})},
  outputs: {result: t.string()},
  run: ({inputs}) => ({result: inputs.a + inputs.b}),
});

const length = defineNode({
  ...STRING,
  kind: 'string/length',
  label: 'Length',
  description: '문자열의 길이를 반환합니다',
  inputs: {value: t.string({default: ''})},
  outputs: {result: t.integer()},
  run: ({inputs}) => ({result: inputs.value.length}),
});

const contains = defineNode({
  ...STRING,
  kind: 'string/contains',
  label: 'Contains',
  description: '문자열이 특정 부분 문자열을 포함하는지 검사합니다',
  inputs: {haystack: t.string({default: ''}), needle: t.string({default: ''})},
  outputs: {result: t.boolean()},
  run: ({inputs}) => ({result: inputs.haystack.includes(inputs.needle)}),
});

const format = defineNode({
  ...STRING,
  kind: 'string/format',
  label: 'Format',
  description: '{0}, {1} 플레이스홀더를 인자로 치환합니다',
  inputs: {
    template: t.string({default: ''}),
    arg0: t.any({label: 'Arg 0'}),
    arg1: t.any({label: 'Arg 1'}),
    arg2: t.any({label: 'Arg 2'}),
  },
  outputs: {result: t.string()},
  run: ({inputs}) => {
    const args = [inputs.arg0, inputs.arg1, inputs.arg2];
    return {
      result: inputs.template.replace(/\{(\d+)\}/g, (_, index) => {
        const idx = Number(index);
        return idx >= 0 && idx < args.length ? asString(args[idx]) : '';
      }),
    };
  },
});

const toString = defineNode({
  ...STRING,
  kind: 'string/to-string',
  label: 'To String',
  description: '임의의 값을 문자열로 변환합니다',
  inputs: {value: t.any()},
  outputs: {result: t.string()},
  run: ({inputs}) => ({result: asString(inputs.value)}),
});

/** `string` 핀이 값을 바꾸는 규칙과 같다(JSON 으로 쓸 수 있으면 JSON). */
export function asString(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const split = defineNode({
  ...STRING,
  kind: 'string/split',
  label: 'Split',
  description: '구분자로 문자열을 나눕니다. 구분자가 비면 글자마다 나눕니다.',
  inputs: {value: t.string({default: ''}), separator: t.string({default: ','})},
  outputs: {array: t.array()},
  run: ({inputs}) => ({
    array:
      inputs.separator === ''
        ? Array.from(inputs.value)
        : inputs.value.split(inputs.separator),
  }),
});

const join = defineNode({
  ...STRING,
  kind: 'string/join',
  label: 'Join',
  description: '배열의 요소를 문자열로 바꿔 구분자로 잇습니다.',
  inputs: {array: t.array(), separator: t.string({default: ','})},
  outputs: {result: t.string()},
  run: ({inputs}) => ({result: inputs.array.map(asString).join(inputs.separator)}),
});

const substring = defineNode({
  ...STRING,
  kind: 'string/substring',
  label: 'Substring',
  description: 'start 부터 length 글자를 잘라냅니다. length 가 음수면 끝까지입니다.',
  inputs: {
    value: t.string({default: ''}),
    start: t.integer({default: 0}),
    length: t.integer({default: -1}),
  },
  outputs: {result: t.string()},
  run: ({inputs}) => {
    const chars = Array.from(inputs.value);
    const start = clampIndex(inputs.start, chars.length);
    const end =
      inputs.length < 0 ? chars.length : Math.min(chars.length, start + inputs.length);
    return {result: chars.slice(start, end).join('')};
  },
});

const replace = defineNode({
  ...STRING,
  kind: 'string/replace',
  label: 'Replace',
  description: '찾은 문자열을 모두 바꿉니다. 찾을 문자열이 비면 그대로 둡니다.',
  inputs: {
    value: t.string({default: ''}),
    search: t.string({default: ''}),
    replacement: t.string({default: ''}),
  },
  outputs: {result: t.string()},
  run: ({inputs}) => ({
    result:
      inputs.search === ''
        ? inputs.value
        : inputs.value.split(inputs.search).join(inputs.replacement),
  }),
});

const changeCase = defineNode({
  ...STRING,
  kind: 'string/case',
  label: 'Change Case',
  description: '대문자 · 소문자 · 첫 글자만 대문자로 바꿉니다.',
  inputs: {value: t.string({default: ''})},
  outputs: {result: t.string()},
  options: [
    {
      id: 'op',
      label: 'Case',
      default: 'upper',
      choices: [
        {value: 'upper', label: 'UPPER'},
        {value: 'lower', label: 'lower'},
        {value: 'capitalize', label: 'Capitalize'},
      ],
    },
  ],
  run: ({inputs, values}) => {
    const value = inputs.value;
    switch (values.op) {
      case 'lower':
        return {result: value.toLowerCase()};
      case 'capitalize':
        return {result: value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()};
      default:
        return {result: value.toUpperCase()};
    }
  },
});

/** 음수 위치는 끝에서 센다. 범위를 넘으면 양 끝으로 자른다. */
function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return 0;
  const at = index < 0 ? length + index : index;
  return Math.max(0, Math.min(length, at));
}

export const stringNodes: NodeDef[] = [
  concat,
  length,
  contains,
  format,
  toString,
  split,
  join,
  substring,
  replace,
  changeCase,
];
