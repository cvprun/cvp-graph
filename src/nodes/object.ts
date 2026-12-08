import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const OBJECT = {category: 'Object', color: '#0E7490', shape: 'pure'} as const;

type Plain = Record<string, unknown>;

/**
 * 키 하나를 더한 새 객체. 계산된 키로 만드므로 `__proto__` 같은 키도 프로토타입을 바꾸지 않고 자기 속성이 된다.
 */
function withKey(object: Plain, key: string, value: unknown): Plain {
  return {...object, [key]: value};
}

const create = defineNode({
  ...OBJECT,
  kind: 'object/create',
  label: 'Make Object',
  description: '키와 값 세 쌍으로 객체를 만듭니다. 키가 비면 그 쌍은 뺍니다.',
  inputs: {
    key0: t.string({default: '', label: 'Key 0'}),
    value0: t.any({label: 'Value 0'}),
    key1: t.string({default: '', label: 'Key 1'}),
    value1: t.any({label: 'Value 1'}),
    key2: t.string({default: '', label: 'Key 2'}),
    value2: t.any({label: 'Value 2'}),
  },
  outputs: {object: t.object()},
  run: ({inputs}) => {
    let object: Plain = {};
    const pairs: [string, unknown][] = [
      [inputs.key0, inputs.value0],
      [inputs.key1, inputs.value1],
      [inputs.key2, inputs.value2],
    ];
    for (const [key, value] of pairs)
      if (key !== '') object = withKey(object, key, value);
    return {object};
  },
});

const get = defineNode({
  ...OBJECT,
  kind: 'object/get',
  label: 'Get Property',
  description: '객체의 속성을 읽습니다. 자기 속성만 봅니다.',
  inputs: {object: t.object(), key: t.string({default: ''})},
  outputs: {value: t.any(), found: t.boolean()},
  run: ({inputs}) => {
    const found = Object.hasOwn(inputs.object, inputs.key);
    return {value: found ? (inputs.object as Plain)[inputs.key] : undefined, found};
  },
});

const set = defineNode({
  ...OBJECT,
  kind: 'object/set',
  label: 'Set Property',
  description: '속성을 바꾼 새 객체를 반환합니다.',
  inputs: {object: t.object(), key: t.string({default: ''}), value: t.any()},
  outputs: {object: t.object()},
  run: ({inputs}) => ({
    object: withKey(inputs.object as Plain, inputs.key, inputs.value),
  }),
});

const keys = defineNode({
  ...OBJECT,
  kind: 'object/keys',
  label: 'Keys',
  description: '객체의 키 목록을 반환합니다.',
  inputs: {object: t.object()},
  outputs: {array: t.array()},
  run: ({inputs}) => ({array: Object.keys(inputs.object)}),
});

const merge = defineNode({
  ...OBJECT,
  kind: 'object/merge',
  label: 'Merge',
  description:
    '두 객체를 합친 새 객체를 반환합니다. 같은 키는 b 가 이깁니다(얕은 병합).',
  inputs: {a: t.object(), b: t.object()},
  outputs: {object: t.object()},
  run: ({inputs}) => ({object: {...inputs.a, ...inputs.b}}),
});

export const objectNodes: NodeDef[] = [create, get, set, keys, merge];
