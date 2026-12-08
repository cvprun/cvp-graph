import {resolveHost} from '@/core/host';
import {describe, expect, it} from 'vitest';

import {getNodeDef} from '@/nodes/registry';
import type {ExecutionContext} from '@/core/schema';

function makeContext(entries: [string, unknown][] = []): {
  context: ExecutionContext;
  logs: string[];
} {
  const logs: string[] = [];
  const context: ExecutionContext = {
    variables: new Map(entries),
    log: (_nodeId, message) => logs.push(message),
    setExecutingNode: () => {},
    host: resolveHost(),
  };
  return {context, logs};
}

describe('variable nodes', () => {
  it('reads the selected variable', async () => {
    const def = getNodeDef('var/get')!;
    const {context, logs} = makeContext([['v1', 42]]);
    const out = await def.compute({variableId: 'v1'}, context);
    expect(out.value).toBe(42);
    expect(logs).toHaveLength(0);
  });

  it('logs when no variable is selected on get', async () => {
    const def = getNodeDef('var/get')!;
    const {context, logs} = makeContext([['v1', 42]]);
    const out = await def.compute({}, context);
    expect(out.value).toBeUndefined();
    expect(logs[0]).toMatch(/no variable selected/i);
  });

  it('logs when the referenced variable no longer exists', async () => {
    const def = getNodeDef('var/get')!;
    const {context, logs} = makeContext([['v1', 42]]);
    const out = await def.compute({variableId: 'gone'}, context);
    expect(out.value).toBeUndefined();
    expect(logs[0]).toMatch(/unknown variable/i);
  });

  it('writes the selected variable', async () => {
    const def = getNodeDef('var/set')!;
    const {context, logs} = makeContext([['v1', 0]]);
    const out = await def.compute({variableId: 'v1', value: 7}, context);
    expect(context.variables.get('v1')).toBe(7);
    expect(out).toEqual({exec: true, value: 7});
    expect(logs).toHaveLength(0);
  });

  it('does not create a variable that was deleted', async () => {
    const def = getNodeDef('var/set')!;
    const {context, logs} = makeContext([['v1', 0]]);
    await def.compute({variableId: 'gone', value: 7}, context);
    expect(context.variables.has('gone')).toBe(false);
    expect(logs[0]).toMatch(/unknown variable/i);
  });

  it('logs when set has no variable selected', async () => {
    const def = getNodeDef('var/set')!;
    const {context, logs} = makeContext();
    const out = await def.compute({value: 1}, context);
    expect(out).toEqual({exec: true, value: 1});
    expect(logs[0]).toMatch(/no variable selected/i);
  });
});
