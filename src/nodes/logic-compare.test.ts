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

describe('comparison nodes', () => {
  it('equal / not-equal', () => {
    expect(run('compare/equal', {a: 1, b: 1}).result).toBe(true);
    expect(run('compare/equal', {a: 1, b: 2}).result).toBe(false);
    expect(run('compare/not-equal', {a: 'x', b: 'y'}).result).toBe(true);
  });

  it('greater / less / gte / lte', () => {
    expect(run('compare/greater', {a: 3, b: 2}).result).toBe(true);
    expect(run('compare/less', {a: 3, b: 2}).result).toBe(false);
    expect(run('compare/gte', {a: 2, b: 2}).result).toBe(true);
    expect(run('compare/lte', {a: 2, b: 3}).result).toBe(true);
  });
});

describe('logic nodes', () => {
  it('AND / OR / NOT', () => {
    expect(run('logic/and', {a: true, b: true}).result).toBe(true);
    expect(run('logic/and', {a: true, b: false}).result).toBe(false);
    expect(run('logic/or', {a: false, b: true}).result).toBe(true);
    expect(run('logic/or', {a: false, b: false}).result).toBe(false);
    expect(run('logic/not', {value: false}).result).toBe(true);
    expect(run('logic/not', {value: true}).result).toBe(false);
  });
});
