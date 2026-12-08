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

export const stringNodes: NodeDef[] = [concat, length, contains, format, toString];
