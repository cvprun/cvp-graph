import {describe, expect, it} from 'vitest';

import type {GraphDocument, SerializedNode} from '@/core/document';
import {createRunStore} from '@/editor/run-store';
import {baseNodes} from '@/nodes';

const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {}
): SerializedNode => ({
  id,
  kind,
  position: {x: 0, y: 0},
  data: {values},
});
const exec = (id: string, source: string, target: string) => ({
  id,
  source,
  sourceHandle: 'exec',
  target,
  targetHandle: 'exec',
  portType: 'exec' as const,
});

function doc(nodes: SerializedNode[], edges: ReturnType<typeof exec>[]): GraphDocument {
  return {
    version: 2,
    graphs: [{id: 'main', viewport: {x: 0, y: 0, zoom: 1}, nodes, edges}],
    functions: [],
    variables: [{id: 'v1', name: 'count', type: 'integer', value: 7}],
  };
}

const DOC = doc(
  [
    node('start', 'event/on-start'),
    node('a', 'debug/print', {message: 'a'}),
    node('b', 'debug/print', {message: 'b'}),
  ],
  [exec('e1', 'start', 'a'), exec('e2', 'a', 'b')]
);

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) await new Promise(r => setTimeout(r, 2));
  expect(check()).toBe(true);
};

describe('run store', () => {
  it('runs, keeps the outputs and lights the wires', async () => {
    const run = createRunStore();
    await run.getState().run(DOC, {nodes: baseNodes});
    const s = run.getState();
    expect(s.logs.map(l => l.message)).toEqual(['a', 'b']);
    expect(s.running).toBe(false);
    expect(s.error).toBeNull();
    expect([...s.activeEdges].sort()).toEqual(['e1', 'e2']);
  });

  it('pauses on a breakpoint, steps and continues', async () => {
    const run = createRunStore();
    run.getState().toggleBreakpoint({graphId: 'main', nodeId: 'a'});
    const done = run.getState().run(DOC, {nodes: baseNodes});
    await until(() => run.getState().paused !== null);
    expect(run.getState().paused).toMatchObject({nodeId: 'a', reason: 'breakpoint'});
    expect(run.getState().logs).toEqual([]);
    run.getState().resume('step-over');
    await until(() => run.getState().paused?.nodeId === 'b');
    expect(run.getState().logs.map(l => l.message)).toEqual(['a']);
    run.getState().resume();
    await done;
    expect(run.getState().paused).toBeNull();
    expect(run.getState().logs.map(l => l.message)).toEqual(['a', 'b']);
    run.getState().toggleBreakpoint({graphId: 'main', nodeId: 'a'});
    expect(run.getState().breakpoints).toEqual([]);
  });

  it('stops while paused without calling it an error', async () => {
    const run = createRunStore();
    run.getState().toggleBreakpoint({graphId: 'main', nodeId: 'b'});
    const done = run.getState().run(DOC, {nodes: baseNodes});
    await until(() => run.getState().paused !== null);
    run.getState().stop();
    await done;
    expect(run.getState()).toMatchObject({
      running: false,
      paused: null,
      error: null,
      failure: null,
    });
  });

  it('records watches and the failing node', async () => {
    const run = createRunStore();
    const id = run.getState().addWatch({kind: 'variable', variableId: 'v1'});
    expect(run.getState().addWatch({kind: 'variable', variableId: 'v1'})).toBe(id);
    run
      .getState()
      .addWatch({kind: 'pin', graphId: 'main', nodeId: 'check', pin: 'exec'});
    const failing = doc(
      [
        node('start', 'event/on-start'),
        node('check', 'debug/assert', {condition: false, message: 'nope'}),
      ],
      [exec('e1', 'start', 'check')]
    );
    await run.getState().run(failing, {nodes: baseNodes});
    expect(run.getState().failure).toEqual({
      nodeId: 'check',
      graphId: 'main',
      message: expect.stringContaining('nope'),
    });
    expect(run.getState().error).toContain('nope');
    run.getState().removeWatch(id);
    expect(run.getState().watches).toHaveLength(1);
    run.getState().clear();
    expect(run.getState().failure).toBeNull();
  });
});
