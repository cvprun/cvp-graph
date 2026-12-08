import {resolveHost} from '@/core/host';
import {describe, expect, it} from 'vitest';

import {getNodeDef} from '@/nodes/registry';

import type {ExecutionContext} from '@/core/schema';

const ctx: ExecutionContext = {
  variables: new Map(),
  log: () => {},
  setExecutingNode: () => {},
  host: resolveHost(),
};

function run(kind: string, inputs: Record<string, unknown>): Record<string, unknown> {
  const def = getNodeDef(kind);
  if (!def) throw new Error(`no def: ${kind}`);
  const result = def.compute(inputs, ctx);
  if (result instanceof Promise) throw new Error('unexpected async');
  return result;
}

describe('string nodes', () => {
  it('concat', () => {
    expect(run('string/concat', {a: 'hi, ', b: 'world'}).result).toBe('hi, world');
  });

  it('length / contains', () => {
    expect(run('string/length', {value: 'abcde'}).result).toBe(5);
    expect(
      run('string/contains', {haystack: 'hello world', needle: 'world'}).result
    ).toBe(true);
    expect(run('string/contains', {haystack: 'abc', needle: 'xyz'}).result).toBe(false);
  });

  it('format replaces indexed placeholders', () => {
    expect(
      run('string/format', {template: '{0} + {1} = {2}', arg0: 1, arg1: 2, arg2: 3})
        .result
    ).toBe('1 + 2 = 3');
  });

  it('to-string coerces arbitrary values', () => {
    expect(run('string/to-string', {value: 42}).result).toBe('42');
    expect(run('string/to-string', {value: true}).result).toBe('true');
  });
});

describe('array nodes', () => {
  it('create filters undefined slots', () => {
    expect(run('array/create', {item0: 1, item1: 2, item2: undefined}).array).toEqual([
      1, 2,
    ]);
  });

  it('get / length', () => {
    expect(run('array/get', {array: [10, 20, 30], index: 1}).element).toBe(20);
    expect(run('array/length', {array: [1, 2, 3]}).result).toBe(3);
  });

  it('push appends and does not mutate', () => {
    const src = [1, 2];
    const out = run('array/push', {array: src, item: 3});
    expect(out.array).toEqual([1, 2, 3]);
    expect(src).toEqual([1, 2]);
  });

  it('filter drops falsy values', () => {
    expect(run('array/filter', {array: [1, 0, '', 'a', null, 2]}).array).toEqual([
      1,
      'a',
      2,
    ]);
  });

  it('map stringifies each element', () => {
    expect(run('array/map', {array: [1, 2, 3]}).array).toEqual(['1', '2', '3']);
  });
});

describe('array filter and map operations', () => {
  const filter = () => getNodeDef('array/filter')!;
  const map = () => getNodeDef('array/map')!;

  it('filters truthy values when no operation is stored', async () => {
    const out = await filter().compute({array: [0, 1, '', 'a', null]}, ctx);
    expect(out.array).toEqual([1, 'a']);
  });

  it('compares against the value port', async () => {
    const out = await filter().compute(
      {array: [1, 5, 9], op: 'greater', value: 4},
      ctx
    );
    expect(out.array).toEqual([5, 9]);
  });

  it('keeps only equal items', async () => {
    const out = await filter().compute(
      {array: ['a', 'b'], op: 'equal', value: 'b'},
      ctx
    );
    expect(out.array).toEqual(['b']);
  });

  it('treats empty string, null and undefined as empty', async () => {
    const out = await filter().compute(
      {array: ['', null, undefined, 0, 'x'], op: 'not-empty'},
      ctx
    );
    expect(out.array).toEqual([0, 'x']);
  });

  it('maps to string when no operation is stored', async () => {
    const out = await map().compute({array: [1, true]}, ctx);
    expect(out.array).toEqual(['1', 'true']);
  });

  it('adds the value to every element', async () => {
    const out = await map().compute({array: [1, 2], op: 'add', value: 10}, ctx);
    expect(out.array).toEqual([11, 12]);
  });

  it('multiplies every element', async () => {
    const out = await map().compute({array: [2, 3], op: 'multiply', value: 3}, ctx);
    expect(out.array).toEqual([6, 9]);
  });

  it('pulls a property out of each object', async () => {
    const out = await map().compute(
      {array: [{name: 'a'}, {name: 'b'}, 7], op: 'get-property', value: 'name'},
      ctx
    );
    expect(out.array).toEqual(['a', 'b', undefined]);
  });
});
