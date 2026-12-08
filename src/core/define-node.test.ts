import {describe, expect, it} from 'vitest';

import {coerceInput, defineNode, t} from '@/core/define-node';
import {resolveHost} from '@/core/host';
import {createNodeRegistry} from '@/core/registry';
import type {ExecutionContext} from '@/core/schema';

function context(): ExecutionContext & {lines: string[]} {
  const lines: string[] = [];
  return {
    variables: new Map(),
    log: (nodeId, message) => lines.push(`${nodeId}:${message}`),
    setExecutingNode: () => {},
    host: resolveHost({environment: 'server'}),
    nodeId: 'n1',
    lines,
  };
}

describe('defineNode', () => {
  it('builds ports from keys and labels them', () => {
    const def = defineNode({
      kind: 'acme/greet',
      label: 'Greet',
      category: 'String',
      inputs: {exec: t.exec(), 'first-name': t.string({default: 'you'})},
      outputs: {'exec-done': t.exec(), greeting: t.string({label: 'Text'})},
      run: ({inputs}) => ({greeting: `hi ${inputs['first-name']}`}),
    });
    expect(def.inputs).toEqual([
      {id: 'exec', label: '', type: 'exec'},
      {id: 'first-name', label: 'First Name', type: 'string', default: 'you'},
    ]);
    expect(def.outputs).toEqual([
      {id: 'exec-done', label: 'Done', type: 'exec'},
      {id: 'greeting', label: 'Text', type: 'string'},
    ]);
    expect(def.isPure).toBe(false);
    expect(def.isEvent).toBe(false);
    expect(def.color).toBe('#3B7A3B');
  });

  it('marks nodes without exec pins as pure and coerces inputs', () => {
    const def = defineNode({
      kind: 'acme/twice',
      label: 'Twice',
      category: 'Acme',
      inputs: {value: t.integer()},
      outputs: {result: t.integer()},
      run: ({inputs}) => ({result: inputs.value * 2}),
    });
    expect(def.isPure).toBe(true);
    expect(def.color).toBe('#6B7280');
    expect(def.compute({value: '21.9'}, context())).toEqual({result: 42});
  });

  it('follows the first exec output when run names none and logs with the node id', async () => {
    const ctx = context();
    const def = defineNode({
      kind: 'acme/log',
      label: 'Log',
      category: 'Debug',
      inputs: {exec: t.exec(), text: t.string()},
      outputs: {exec: t.exec(), other: t.exec()},
      run: async ({inputs, log}) => {
        log(inputs.text);
        return {};
      },
    });
    await expect(def.compute({text: 'hello'}, ctx)).resolves.toEqual({exec: true});
    expect(ctx.lines).toEqual(['n1:hello']);
  });

  it('keeps runtime, cost and emit', () => {
    const emit = {js: () => 'x', python: null};
    const def = defineNode({
      kind: 'acme/kv',
      label: 'KV',
      category: 'Storage',
      runtime: 'backend',
      cost: 3,
      emit,
      run: () => ({}),
    });
    expect(def.runtime).toBe('backend');
    expect(def.cost).toBe(3);
    expect(def.emit).toBe(emit);
  });
});

describe('coerceInput', () => {
  it('converts values to the pin type', () => {
    expect(coerceInput('boolean', 'x')).toBe(true);
    expect(coerceInput('integer', '7.8')).toBe(7);
    expect(coerceInput('float', undefined)).toBe(0);
    expect(coerceInput('string', {a: 1})).toBe('{"a":1}');
    expect(coerceInput('string', null)).toBe('');
    expect(coerceInput('array', 'x')).toEqual([]);
    expect(coerceInput('object', [1])).toEqual({});
    const any = {a: 1};
    expect(coerceInput('any', any)).toBe(any);
  });
});

describe('createNodeRegistry', () => {
  const a = defineNode({kind: 'x/a', label: 'A', category: 'One', run: () => ({})});
  const b = defineNode({kind: 'x/b', label: 'B', category: 'Two', run: () => ({})});
  const a2 = defineNode({kind: 'x/a', label: 'A2', category: 'One', run: () => ({})});

  it('lets a later definition replace an earlier one in place', () => {
    const registry = createNodeRegistry([a, b, a2]);
    expect(registry.all().map(d => d.label)).toEqual(['A2', 'B']);
    expect(registry.get('x/a')).toBe(a2);
    expect(registry.has('x/c')).toBe(false);
    expect(Object.keys(registry.byCategory())).toEqual(['One', 'Two']);
  });
});
