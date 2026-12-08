import {describe, expect, it} from 'vitest';

import {resolveHost} from '@/core/host';
import type {ExecutionContext} from '@/core/schema';
import {roundHalfAway} from '@/nodes/math';
import {compareValues} from '@/nodes/array';
import {getNodeDef} from '@/nodes/registry';

function context(variables = new Map<string, unknown>()) {
  const logs: string[] = [];
  const ctx: ExecutionContext = {
    variables,
    log: (_id, message) => logs.push(message),
    setExecutingNode: () => {},
    host: resolveHost(),
  };
  return {ctx, logs};
}

function run(
  kind: string,
  inputs: Record<string, unknown>,
  ctx = context().ctx
): Record<string, unknown> {
  const def = getNodeDef(kind);
  if (!def) throw new Error(`no def: ${kind}`);
  const result = def.compute(inputs, ctx);
  if (result instanceof Promise) throw new Error('unexpected async');
  return result;
}

const result = (kind: string, inputs: Record<string, unknown>) =>
  run(kind, inputs).result;

describe('math (phase 5)', () => {
  it('power and square root', () => {
    expect(result('math/power', {base: 2, exponent: 10})).toBe(1024);
    expect(result('math/power', {base: 4, exponent: 0.5})).toBe(2);
    expect(result('math/power', {base: 0, exponent: -1})).toBe(0); // 무한대 → 0
    expect(result('math/power', {base: -8, exponent: 1 / 3})).toBe(0); // NaN → 0
    expect(result('math/power', {base: 'x', exponent: 2})).toBe(0);
    expect(result('math/sqrt', {value: 9})).toBe(3);
    expect(result('math/sqrt', {value: -4})).toBe(0);
    expect(result('math/sqrt', {})).toBe(0);
  });

  it('rounds halves away from zero, with digits', () => {
    expect(result('math/round', {value: 2.5})).toBe(3);
    expect(result('math/round', {value: -2.5})).toBe(-3);
    expect(result('math/round', {value: 0.5})).toBe(1);
    expect(result('math/round', {value: 1.005, digits: 2})).toBe(1.01);
    expect(result('math/round', {value: 2.675, digits: 2})).toBe(2.68);
    expect(result('math/round', {value: 1234, digits: -2})).toBe(1200);
    expect(result('math/round', {value: -0.4})).toBe(0);
    expect(Object.is(roundHalfAway(-0.4, 0), 0)).toBe(true);
    expect(roundHalfAway(1.5, 99)).toBe(1.5);
    expect(roundHalfAway(1e-7, 7)).toBe(1e-7);
    expect(roundHalfAway(1.25e-7, 8)).toBe(1.3e-7);
    expect(roundHalfAway(Infinity, 0)).toBe(0);
  });

  it('floor, ceil, sin and cos', () => {
    expect(result('math/floor', {value: -1.5})).toBe(-2);
    expect(result('math/ceil', {value: -1.5})).toBe(-1);
    expect(result('math/floor', {value: 3})).toBe(3);
    expect(result('math/sin', {value: Math.PI / 2})).toBeCloseTo(1);
    expect(result('math/cos', {value: Math.PI})).toBeCloseTo(-1);
    expect(result('math/sin', {})).toBe(0);
  });
});

describe('logic (phase 5)', () => {
  it('xor and select', () => {
    expect(result('logic/xor', {a: true, b: false})).toBe(true);
    expect(result('logic/xor', {a: true, b: true})).toBe(false);
    expect(result('logic/xor', {})).toBe(false);
    expect(result('logic/select', {condition: true, a: 'yes', b: 'no'})).toBe('yes');
    expect(result('logic/select', {condition: 0, a: 'yes', b: 'no'})).toBe('no');
    // 조건의 기본은 참이다.
    expect(result('logic/select', {a: 1, b: 2})).toBe(1);
  });
});

describe('string (phase 5)', () => {
  it('split and join', () => {
    expect(run('string/split', {value: 'a,b,,c'}).array).toEqual(['a', 'b', '', 'c']);
    expect(run('string/split', {value: '한글', separator: ''}).array).toEqual([
      '한',
      '글',
    ]);
    expect(run('string/split', {value: '', separator: ','}).array).toEqual(['']);
    expect(result('string/join', {array: [1, 'a', {b: 2}, null], separator: '-'})).toBe(
      '1-a-{"b":2}-'
    );
    expect(result('string/join', {array: 'not an array'})).toBe('');
  });

  it('substring counts characters, negative start from the end', () => {
    expect(result('string/substring', {value: 'hello', start: 1, length: 3})).toBe(
      'ell'
    );
    expect(result('string/substring', {value: 'hello', start: 2})).toBe('llo');
    expect(result('string/substring', {value: 'hello', start: -2})).toBe('lo');
    expect(result('string/substring', {value: 'hello', start: 10})).toBe('');
    expect(result('string/substring', {value: '😀ab', start: 0, length: 1})).toBe('😀');
  });

  it('replace replaces every match literally', () => {
    expect(
      result('string/replace', {value: 'a.b.c', search: '.', replacement: '/'})
    ).toBe('a/b/c');
    expect(result('string/replace', {value: 'abc', search: '', replacement: 'x'})).toBe(
      'abc'
    );
    expect(
      result('string/replace', {value: '$&', search: '$&', replacement: '$1'})
    ).toBe('$1');
  });

  it('changes case', () => {
    expect(result('string/case', {value: 'heLLo'})).toBe('HELLO');
    expect(result('string/case', {value: 'heLLo', op: 'lower'})).toBe('hello');
    expect(result('string/case', {value: 'heLLo', op: 'capitalize'})).toBe('Hello');
    expect(result('string/case', {value: '', op: 'capitalize'})).toBe('');
  });
});

describe('array (phase 5)', () => {
  it('set index returns a new array and ignores out-of-range indexes', () => {
    const array = [1, 2, 3];
    expect(run('array/set', {array, index: 1, item: 'x'}).array).toEqual([1, 'x', 3]);
    expect(run('array/set', {array, index: 3, item: 4}).array).toEqual([1, 2, 3, 4]);
    expect(run('array/set', {array, index: 9, item: 4}).array).toEqual([1, 2, 3]);
    expect(run('array/set', {array, index: -1, item: 4}).array).toEqual([1, 2, 3]);
    expect(array).toEqual([1, 2, 3]);
  });

  it('remove index returns the rest and the removed item', () => {
    expect(run('array/remove', {array: [1, 2, 3], index: 0})).toEqual({
      array: [2, 3],
      item: 1,
    });
    expect(run('array/remove', {array: [1, 2, 3]})).toEqual({array: [1, 2], item: 3});
    expect(run('array/remove', {array: [1], index: 5})).toEqual({
      array: [1],
      item: undefined,
    });
    expect(run('array/remove', {array: [], index: -1})).toEqual({
      array: [],
      item: undefined,
    });
  });

  it('reduces with every operation', () => {
    const array = [3, '4', 'x', 1];
    expect(result('array/reduce', {array})).toBe(8); // 'x' 는 0
    expect(result('array/reduce', {array: [2, 3, 4], op: 'product'})).toBe(24);
    expect(result('array/reduce', {array: [2, 3, 4], op: 'min'})).toBe(2);
    expect(result('array/reduce', {array: [2, 3, 4], op: 'max'})).toBe(4);
    expect(result('array/reduce', {array: [2, 3, 4], op: 'average'})).toBe(3);
    expect(result('array/reduce', {array, op: 'count'})).toBe(4);
    expect(result('array/reduce', {array: [], initial: 'none', op: 'max'})).toBe(
      'none'
    );
    expect(result('array/reduce', {array: [], op: 'count'})).toBe(0);
  });

  it('sorts numbers before strings, by key, in both orders', () => {
    expect(run('array/sort', {array: [10, 9, 'b', 'a', 1]}).array).toEqual([
      1,
      9,
      10,
      'a',
      'b',
    ]);
    expect(run('array/sort', {array: [1, 3, 2], op: 'descending'}).array).toEqual([
      3, 2, 1,
    ]);
    const people = [{age: 30}, {age: 20}, {name: 'x'}];
    expect(run('array/sort', {array: people, key: 'age'}).array).toEqual([
      {age: 20},
      {age: 30},
      {name: 'x'},
    ]);
    expect(compareValues('B', 'a')).toBeLessThan(0); // 코드 포인트 순
  });
});

describe('object (phase 5)', () => {
  it('makes an object from pairs and skips empty keys', () => {
    expect(
      run('object/create', {
        key0: 'a',
        value0: 1,
        key1: '',
        value1: 2,
        key2: 'b',
        value2: 'x',
      }).object
    ).toEqual({a: 1, b: 'x'});
    expect(run('object/create', {}).object).toEqual({});
  });

  it('reads only own properties', () => {
    expect(run('object/get', {object: {a: 1}, key: 'a'})).toEqual({
      value: 1,
      found: true,
    });
    expect(run('object/get', {object: {a: 1}, key: 'toString'})).toEqual({
      value: undefined,
      found: false,
    });
    expect(run('object/get', {object: [1, 2], key: '0'})).toEqual({
      value: undefined,
      found: false,
    });
  });

  it('sets without touching the prototype or the input', () => {
    const input = {a: 1};
    const out = run('object/set', {
      object: input,
      key: '__proto__',
      value: {polluted: true},
    }).object as Record<string, unknown>;
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.hasOwn(out, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(input).toEqual({a: 1});
    expect(run('object/set', {object: null, key: 'k', value: 2}).object).toEqual({
      k: 2,
    });
  });

  it('lists keys and merges shallowly', () => {
    expect(run('object/keys', {object: {b: 1, a: 2}}).array).toEqual(['b', 'a']);
    expect(run('object/keys', {object: 'nope'}).array).toEqual([]);
    expect(run('object/merge', {a: {x: 1, y: {z: 1}}, b: {y: 2}}).object).toEqual({
      x: 1,
      y: 2,
    });
  });
});

describe('variables (phase 5)', () => {
  it('increments and decrements a variable', () => {
    const variables = new Map<string, unknown>([['v', 5]]);
    const {ctx} = context(variables);
    expect(run('var/increment', {variableId: 'v'}, ctx).value).toBe(6);
    expect(run('var/decrement', {variableId: 'v', by: 2.5}, ctx).value).toBe(3.5);
    expect(variables.get('v')).toBe(3.5);
  });

  it('treats a non-number variable as 0 and logs a missing variable', () => {
    const variables = new Map<string, unknown>([['v', 'abc']]);
    const {ctx, logs} = context(variables);
    expect(run('var/increment', {variableId: 'v'}, ctx).value).toBe(1);
    expect(run('var/increment', {variableId: 'gone'}, ctx).value).toBeUndefined();
    expect(run('var/decrement', {}, ctx).exec).toBe(true);
    expect(logs).toEqual([
      'Increment: unknown variable (gone)',
      'Decrement: no variable selected',
    ]);
  });
});
