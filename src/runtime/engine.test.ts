import {describe, expect, it} from 'vitest';

import type {PortType} from '@/core/schema';
import type {GraphEdge, GraphNode} from '@/core/graph';
import type {GraphVariable} from '@/core/document';

import type {EngineHooks} from '@/runtime/engine';
import {createRuntime} from '@/runtime/engine';
import {baseNodes} from '@/nodes';

function node(
  id: string,
  kind: string,
  values: Record<string, unknown> = {}
): GraphNode {
  return {
    id,
    type: 'blueprint',
    position: {x: 0, y: 0},
    data: {kind, values},
  };
}

function edge(
  id: string,
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string,
  portType: PortType = 'exec'
): GraphEdge {
  return {
    id,
    source,
    target,
    sourceHandle,
    targetHandle,
    type: portType === 'exec' ? 'exec' : 'data',
    data: {portType},
  };
}

/** 이벤트 그래프의 노드 · 연결선을 `createRuntime` 으로 돌린다. */
function newEngine() {
  const runtime = createRuntime({nodes: baseNodes});
  return {
    execute: (
      nodes: GraphNode[],
      edges: GraphEdge[],
      variables: GraphVariable[],
      entry: string | string[],
      hooks: EngineHooks = {}
    ) => runtime.run({nodes, edges, variables}, {...hooks, entry}),
  };
}

describe('runtime', () => {
  it('runs OnStart → Print and captures log', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('p', 'debug/print', {message: 'hello'}),
    ];
    const edges = [edge('e1', 's', 'exec', 'p', 'exec')];
    const result = await newEngine().execute(nodes, edges, [], 's');
    expect(result.error).toBeUndefined();
    expect(result.logs.map(l => l.message)).toEqual(['hello']);
  });

  it('Branch follows true path only', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('b', 'flow/branch', {condition: true}),
      node('t', 'debug/print', {message: 'T'}),
      node('f', 'debug/print', {message: 'F'}),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'b', 'exec'),
      edge('e2', 'b', 'exec-true', 't', 'exec'),
      edge('e3', 'b', 'exec-false', 'f', 'exec'),
    ];
    const result = await newEngine().execute(nodes, edges, [], 's');
    expect(result.logs.map(l => l.message)).toEqual(['T']);
  });

  it('ForLoop iterates range then exec-completed', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('loop', 'flow/for-loop', {first: 0, last: 2}),
      node('body', 'debug/print', {message: 'B'}),
      node('done', 'debug/print', {message: 'D'}),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'loop', 'exec'),
      edge('e2', 'loop', 'exec-body', 'body', 'exec'),
      edge('e3', 'loop', 'exec-completed', 'done', 'exec'),
    ];
    const result = await newEngine().execute(nodes, edges, [], 's');
    expect(result.logs.map(l => l.message)).toEqual(['B', 'B', 'B', 'D']);
  });

  it('pure node is lazily evaluated when downstream consumer runs', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('add', 'math/add', {a: 3, b: 4}),
      node('p', 'debug/print'),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'p', 'exec'),
      edge('e2', 'add', 'result', 'p', 'message', 'float'),
    ];
    const result = await newEngine().execute(nodes, edges, [], 's');
    expect(result.logs[0].message).toBe('7');
  });

  it('Set/Get Variable round-trip through execution context', async () => {
    const variables: GraphVariable[] = [
      {id: 'v1', name: 'x', type: 'integer', value: 0},
    ];
    const nodes = [
      node('s', 'event/on-start'),
      node('set', 'var/set', {variableId: 'v1', value: 42}),
      node('get', 'var/get', {variableId: 'v1'}),
      node('p', 'debug/print'),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'set', 'exec'),
      edge('e2', 'set', 'exec', 'p', 'exec'),
      edge('e3', 'get', 'value', 'p', 'message', 'any'),
    ];
    const result = await newEngine().execute(nodes, edges, variables, 's');
    expect(result.variables.get('v1')).toBe(42);
    expect(result.logs[0].message).toBe('42');
  });

  it('Sequence fires outputs in order', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('seq', 'flow/sequence'),
      node('p0', 'debug/print', {message: '0'}),
      node('p1', 'debug/print', {message: '1'}),
      node('p2', 'debug/print', {message: '2'}),
    ];
    const edges = [
      edge('e0', 's', 'exec', 'seq', 'exec'),
      edge('e1', 'seq', 'exec-0', 'p0', 'exec'),
      edge('e2', 'seq', 'exec-1', 'p1', 'exec'),
      edge('e3', 'seq', 'exec-2', 'p2', 'exec'),
    ];
    const result = await newEngine().execute(nodes, edges, [], 's');
    expect(result.logs.map(l => l.message)).toEqual(['0', '1', '2']);
  });

  it('max steps guard throws when exceeded', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('w', 'flow/while', {condition: true}),
      node('b', 'debug/print', {message: 'loop'}),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'w', 'exec'),
      edge('e2', 'w', 'exec-body', 'b', 'exec'),
    ];
    const result = await newEngine().execute(nodes, edges, [], 's', {maxSteps: 20});
    expect(result.error?.message).toMatch(/Max execution steps/);
  });

  it('aborts cleanly via signal', async () => {
    const controller = new AbortController();
    const nodes = [
      node('s', 'event/on-start'),
      node('d', 'flow/delay', {duration: 5}),
      node('p', 'debug/print', {message: 'after'}),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'd', 'exec'),
      edge('e2', 'd', 'exec-completed', 'p', 'exec'),
    ];
    const promise = newEngine().execute(nodes, edges, [], 's', {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 5);
    const result = await promise;
    expect(result.error?.message).toBe('aborted');
    expect(result.logs.find(l => l.message === 'after')).toBeUndefined();
  });

  it('hooks fire node start/end and edge active callbacks', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('p', 'debug/print', {message: 'x'}),
    ];
    const edges = [edge('e1', 's', 'exec', 'p', 'exec')];
    const visited: string[] = [];
    const activeEdges: string[] = [];
    await newEngine().execute(nodes, edges, [], 's', {
      onNodeStart: id => visited.push(`start:${id}`),
      onNodeEnd: id => visited.push(`end:${id}`),
      onEdgeActive: id => activeEdges.push(id),
    });
    expect(visited).toEqual(['start:s', 'start:p', 'end:p', 'end:s']);
    expect(activeEdges).toEqual(['e1']);
  });
});

describe('entry points and custom events', () => {
  const execEdge = (id: string, source: string, target: string) =>
    edge(id, source, 'exec', target, 'exec');

  it('runs every entry it is given, in order', async () => {
    const nodes = [
      node('s1', 'event/on-start'),
      node('s2', 'event/on-start'),
      node('p1', 'debug/print', {message: 'first'}),
      node('p2', 'debug/print', {message: 'second'}),
    ];
    const edges = [execEdge('e1', 's1', 'p1'), execEdge('e2', 's2', 'p2')];

    const result = await newEngine().execute(nodes, edges, [], ['s1', 's2']);

    expect(result.logs.map(l => l.message)).toEqual(['first', 'second']);
  });

  it('calls a custom event by name', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('call', 'event/call', {eventName: 'greet'}),
      node('evt', 'event/custom', {eventName: 'greet'}),
      node('p', 'debug/print', {message: 'inside'}),
      node('after', 'debug/print', {message: 'after'}),
    ];
    const edges = [
      execEdge('e1', 's', 'call'),
      execEdge('e2', 'evt', 'p'),
      execEdge('e3', 'call', 'after'),
    ];

    const result = await newEngine().execute(nodes, edges, [], 's');

    // 호출한 이벤트가 먼저 끝나고 나서 호출 노드의 exec 가 이어진다.
    expect(result.logs.map(l => l.message)).toEqual(['inside', 'after']);
  });

  it('hands the payload to the custom event', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('call', 'event/call', {eventName: 'greet', payload: 'hello'}),
      node('evt', 'event/custom', {eventName: 'greet'}),
      node('p', 'debug/print'),
    ];
    const edges = [
      execEdge('e1', 's', 'call'),
      execEdge('e2', 'evt', 'p'),
      edge('e3', 'evt', 'payload', 'p', 'message', 'any'),
    ];

    const result = await newEngine().execute(nodes, edges, [], 's');

    expect(result.logs.map(l => l.message)).toEqual(['hello']);
  });

  it('reports a call that points at nothing', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('call', 'event/call', {eventName: 'missing'}),
    ];
    const result = await newEngine().execute(
      nodes,
      [execEdge('e1', 's', 'call')],
      [],
      's'
    );

    expect(result.logs[0].message).toMatch(/no custom event named "missing"/);
    expect(result.error).toBeUndefined();
  });

  it('reports a call with no event chosen', async () => {
    const nodes = [node('s', 'event/on-start'), node('call', 'event/call')];
    const result = await newEngine().execute(
      nodes,
      [execEdge('e1', 's', 'call')],
      [],
      's'
    );

    expect(result.logs[0].message).toMatch(/no event selected/i);
  });

  it('stops runaway recursion at the step limit', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('call', 'event/call', {eventName: 'loop'}),
      node('evt', 'event/custom', {eventName: 'loop'}),
      node('again', 'event/call', {eventName: 'loop'}),
    ];
    const edges = [execEdge('e1', 's', 'call'), execEdge('e2', 'evt', 'again')];

    const result = await newEngine().execute(nodes, edges, [], 's', {maxSteps: 50});

    expect(result.error?.message).toMatch(/max execution steps/i);
  });
});

describe('정의 없는 kind', () => {
  it('정의 없는 노드에 닿으면 그 실행 흐름이 오류 없이 멈춘다(현행 동작)', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('ghost', 'cvp/load-image'),
      node('p', 'debug/print', {message: 'after'}),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'ghost', 'exec'),
      edge('e2', 'ghost', 'exec', 'p', 'exec'),
    ];

    const result = await newEngine().execute(nodes, edges, [], 's');

    expect(result.error).toBeUndefined();
    expect(result.logs).toEqual([]);
  });

  it('정의 없는 노드가 값을 대야 하면 입력의 칸 값 · 기본값을 쓴다', async () => {
    const nodes = [
      node('s', 'event/on-start'),
      node('ghost', 'cvp/run-agent-model'),
      node('p', 'debug/print', {message: 'fallback'}),
    ];
    const edges = [
      edge('e1', 's', 'exec', 'p', 'exec'),
      edge('e2', 'ghost', 'model', 'p', 'message', 'any'),
    ];

    const result = await newEngine().execute(nodes, edges, [], 's');

    expect(result.logs.map(log => log.message)).toEqual(['fallback']);
  });
});
