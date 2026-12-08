import {describe, expect, it, vi} from 'vitest';

import type {GraphDocumentBody} from '@/core/document';
import {defineNode, t} from '@/core/define-node';
import {validateDocument} from '@/core/issues';
import {baseNodes} from '@/nodes';
import {createRuntime, GraphRuntimeError} from '@/runtime/engine';

const kvGet = defineNode({
  kind: 'acme/kv-get',
  label: 'KV Get',
  category: 'Storage',
  runtime: 'backend',
  cost: 5,
  inputs: {exec: t.exec(), key: t.string()},
  outputs: {exec: t.exec(), value: t.any()},
  run: ({inputs, host}) => ({
    value: (host.env.KV as Record<string, unknown>)[inputs.key],
  }),
});

const shout = defineNode({
  kind: 'acme/shout',
  label: 'Shout',
  category: 'String',
  inputs: {text: t.string()},
  outputs: {result: t.string()},
  run: ({inputs}) => ({result: inputs.text.toUpperCase()}),
});

const screenOnly = defineNode({
  kind: 'acme/toast',
  label: 'Toast',
  category: 'Debug',
  runtime: 'frontend',
  inputs: {exec: t.exec()},
  outputs: {exec: t.exec()},
  run: () => ({}),
});

function doc(
  nodes: GraphDocumentBody['graphs'][number]['nodes'],
  edges: GraphDocumentBody['graphs'][number]['edges']
) {
  return {
    version: 2,
    graphs: [{id: 'main', nodes, edges, viewport: {x: 0, y: 0, zoom: 1}}],
    functions: [],
    variables: [],
  } satisfies GraphDocumentBody;
}

const node = (id: string, kind: string, values: Record<string, unknown> = {}) => ({
  id,
  kind,
  position: {x: 0, y: 0},
  data: {values},
});
const wire = (
  id: string,
  source: string,
  sh: string,
  target: string,
  th: string,
  portType: 'exec' | 'string' | 'any' = 'exec'
) => ({
  id,
  source,
  sourceHandle: sh,
  target,
  targetHandle: th,
  portType,
});

/** 시작 → KV Get(key) → 출력(값을 대문자로). */
const kvDocument = doc(
  [
    node('start', 'event/on-start'),
    node('get', 'acme/kv-get', {key: 'greeting'}),
    node('shout', 'acme/shout'),
    node('print', 'debug/print'),
  ],
  [
    wire('e1', 'start', 'exec', 'get', 'exec'),
    wire('e2', 'get', 'exec', 'print', 'exec'),
    wire('e3', 'get', 'value', 'shout', 'text', 'any'),
    wire('e4', 'shout', 'result', 'print', 'message', 'string'),
  ]
);

describe('createRuntime', () => {
  it('runs custom nodes next to the base nodes on a server', async () => {
    const meter = vi.fn();
    const runtime = createRuntime({
      nodes: [...baseNodes, kvGet, shout],
      host: {
        environment: 'server',
        env: {KV: {greeting: 'hello'}},
        meter,
        now: () => 7,
      },
    });
    const result = await runtime.run(kvDocument);
    expect(result.error).toBeUndefined();
    expect(result.issues).toEqual([]);
    expect(result.logs).toEqual([
      {nodeId: 'print', message: 'HELLO', level: 'info', timestamp: 7, graphId: 'main'},
    ]);
    // 시작 1 · KV 5 · 대문자 1 · 출력 1
    expect(meter.mock.calls).toEqual([
      ['event/on-start', 1],
      ['acme/kv-get', 5],
      ['acme/shout', 1],
      ['debug/print', 1],
    ]);
  });

  it('hands backend nodes to the server from a browser', async () => {
    const callBackend = vi.fn(async () => ({exec: true, value: 'from server'}));
    const runtime = createRuntime({
      nodes: [...baseNodes, kvGet, shout],
      host: {environment: 'browser', callBackend},
    });
    const result = await runtime.run(kvDocument);
    expect(result.error).toBeUndefined();
    expect(callBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'acme/kv-get',
        nodeId: 'get',
        inputs: expect.objectContaining({key: 'greeting'}),
      })
    );
    expect(result.logs.map(l => l.message)).toEqual(['FROM SERVER']);
  });

  it('refuses to run a backend node without a server and says why before running', async () => {
    const runtime = createRuntime({
      nodes: [...baseNodes, kvGet, shout],
      host: {environment: 'browser'},
    });
    const issues = runtime.validate(kvDocument);
    expect(issues).toEqual([
      expect.objectContaining({
        code: 'backend-unavailable',
        nodeId: 'get',
        severity: 'error',
      }),
    ]);
    const result = await runtime.run(kvDocument);
    expect(result.stepCount).toBe(0);
    expect(result.error?.message).toMatch(/only on a server/);
  });

  it('reports frontend-only nodes outside a browser', () => {
    const issues = validateDocument(
      doc(
        [node('start', 'event/on-start'), node('toast', 'acme/toast')],
        [wire('e', 'start', 'exec', 'toast', 'exec')]
      ),
      {nodes: [...baseNodes, screenOnly], host: {environment: 'worker'}}
    );
    expect(issues.map(i => [i.code, i.nodeId])).toEqual([['frontend-only', 'toast']]);
    expect(issues[0].messageKey).toBe('graph.issues.frontend-only');
  });

  it('reports unknown nodes and pins as issues', () => {
    const issues = validateDocument(
      doc(
        [
          node('a', 'event/on-start'),
          node('b', 'nope/missing'),
          node('c', 'debug/print'),
        ],
        [wire('e1', 'a', 'exec', 'c', 'nope'), wire('e2', 'a', 'exec', 'gone', 'exec')]
      ),
      {nodes: baseNodes}
    );
    expect(issues.map(i => i.code)).toEqual([
      'unknown-node',
      'unknown-port',
      'missing-node',
    ]);
  });

  it('tags errors thrown by a node with its id', async () => {
    const boom = defineNode({
      kind: 'acme/boom',
      label: 'Boom',
      category: 'Debug',
      inputs: {exec: t.exec()},
      outputs: {exec: t.exec()},
      run: () => {
        throw new Error('kaboom');
      },
    });
    const runtime = createRuntime({
      nodes: [...baseNodes, boom],
      host: {environment: 'server'},
    });
    const result = await runtime.run(
      doc(
        [node('start', 'event/on-start'), node('b', 'acme/boom')],
        [wire('e', 'start', 'exec', 'b', 'exec')]
      )
    );
    expect(result.error).toBeInstanceOf(GraphRuntimeError);
    expect((result.error as GraphRuntimeError).nodeId).toBe('b');
    expect(result.logs.at(-1)).toMatchObject({
      nodeId: 'b',
      level: 'error',
      message: 'kaboom',
    });
  });

  it('takes random numbers and waiting from the host', async () => {
    const sleep = vi.fn(async () => {});
    const runtime = createRuntime({
      nodes: baseNodes,
      host: {environment: 'server', random: () => 0.5, sleep},
    });
    const result = await runtime.run(
      doc(
        [
          node('start', 'event/on-start'),
          node('wait', 'flow/delay', {duration: 2}),
          node('rand', 'math/random', {min: 10, max: 20}),
          node('print', 'debug/print'),
        ],
        [
          wire('e1', 'start', 'exec', 'wait', 'exec'),
          wire('e2', 'wait', 'exec-completed', 'print', 'exec'),
          wire('e3', 'rand', 'result', 'print', 'message', 'any'),
        ]
      )
    );
    expect(sleep).toHaveBeenCalledWith(2000, undefined);
    expect(result.logs.map(l => l.message)).toEqual(['15']);
  });
});
