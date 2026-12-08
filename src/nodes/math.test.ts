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

describe('math nodes', () => {
  it('add / subtract / multiply / divide', () => {
    expect(run('math/add', {a: 2, b: 3}).result).toBe(5);
    expect(run('math/subtract', {a: 10, b: 4}).result).toBe(6);
    expect(run('math/multiply', {a: 3, b: 4}).result).toBe(12);
    expect(run('math/divide', {a: 10, b: 4}).result).toBe(2.5);
    expect(run('math/divide', {a: 10, b: 0}).result).toBe(0);
  });

  it('modulo returns integer', () => {
    expect(run('math/modulo', {a: 10, b: 3}).result).toBe(1);
    expect(run('math/modulo', {a: 10, b: 0}).result).toBe(0);
  });

  it('negate / abs', () => {
    expect(run('math/negate', {value: 5}).result).toBe(-5);
    expect(run('math/abs', {value: -7}).result).toBe(7);
  });

  it('min / max / clamp', () => {
    expect(run('math/min', {a: 2, b: 5}).result).toBe(2);
    expect(run('math/max', {a: 2, b: 5}).result).toBe(5);
    expect(run('math/clamp', {value: 15, min: 0, max: 10}).result).toBe(10);
    expect(run('math/clamp', {value: -5, min: 0, max: 10}).result).toBe(0);
    expect(run('math/clamp', {value: 5, min: 0, max: 10}).result).toBe(5);
  });

  it('random returns value within [min, max)', () => {
    const v = Number(run('math/random', {min: 0, max: 1}).result);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });
});
