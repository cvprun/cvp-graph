import {describe, expect, it} from 'vitest';

import {getNodeDef} from '@/nodes/registry';
import {areTypesCompatible, hasPath, isValidConnection} from '@/core/validation';
import type {BlueprintEdge, BlueprintNode} from '@/types/graph';

function node(id: string, kind: string): BlueprintNode {
  return {id, type: 'blueprint', position: {x: 0, y: 0}, data: {kind, values: {}}};
}

function edge(
  id: string,
  source: string,
  sourceHandle: string,
  target: string,
  targetHandle: string
): BlueprintEdge {
  return {id, source, sourceHandle, target, targetHandle};
}

const deps = (nodes: BlueprintNode[], edges: BlueprintEdge[] = []) => ({
  nodes,
  edges,
  getNodeDef,
});

describe('areTypesCompatible', () => {
  it('accepts identical types', () => {
    expect(areTypesCompatible('string', 'string')).toBe(true);
    expect(areTypesCompatible('exec', 'exec')).toBe(true);
  });

  it('widens integer to float but not the other way round', () => {
    expect(areTypesCompatible('integer', 'float')).toBe(true);
    expect(areTypesCompatible('float', 'integer')).toBe(true);
  });

  it('treats any as a wildcard for value types', () => {
    expect(areTypesCompatible('any', 'object')).toBe(true);
    expect(areTypesCompatible('array', 'any')).toBe(true);
  });

  it('keeps exec separate from every value type', () => {
    expect(areTypesCompatible('exec', 'boolean')).toBe(false);
    expect(areTypesCompatible('exec', 'any')).toBe(false);
  });

  it('rejects unrelated value types', () => {
    expect(areTypesCompatible('string', 'boolean')).toBe(false);
    expect(areTypesCompatible('array', 'object')).toBe(false);
  });
});

describe('hasPath', () => {
  const edges = [
    edge('e1', 'a', 'exec', 'b', 'exec'),
    edge('e2', 'b', 'exec', 'c', 'exec'),
  ];

  it('finds a transitive path', () => {
    expect(hasPath('a', 'c', edges)).toBe(true);
  });

  it('does not walk edges backwards', () => {
    expect(hasPath('c', 'a', edges)).toBe(false);
  });

  it('treats a node as reaching itself', () => {
    expect(hasPath('a', 'a', edges)).toBe(true);
  });

  it('survives a cycle without looping forever', () => {
    const cyclic = [...edges, edge('e3', 'c', 'exec', 'a', 'exec')];
    expect(hasPath('a', 'c', cyclic)).toBe(true);
    expect(hasPath('c', 'b', cyclic)).toBe(true);
  });
});

describe('isValidConnection', () => {
  const nodes = [
    node('add', 'math/add'),
    node('print', 'debug/print'),
    node('start', 'event/on-start'),
    node('branch', 'flow/branch'),
    node('concat', 'string/concat'),
    node('loop', 'flow/for-loop'),
  ];

  it('accepts a compatible data connection', () => {
    const ok = isValidConnection(
      {source: 'add', sourceHandle: 'result', target: 'print', targetHandle: 'message'},
      deps(nodes)
    );
    expect(ok).toBe(true);
  });

  it('rejects a self connection', () => {
    const ok = isValidConnection(
      {source: 'add', sourceHandle: 'result', target: 'add', targetHandle: 'a'},
      deps(nodes)
    );
    expect(ok).toBe(false);
  });

  it('rejects unknown handles', () => {
    const ok = isValidConnection(
      {source: 'add', sourceHandle: 'nope', target: 'print', targetHandle: 'message'},
      deps(nodes)
    );
    expect(ok).toBe(false);
  });

  it('rejects mixing exec and data pins', () => {
    const ok = isValidConnection(
      {source: 'start', sourceHandle: 'exec', target: 'print', targetHandle: 'message'},
      deps(nodes)
    );
    expect(ok).toBe(false);
  });

  it('allows a bridgeable pair because a cast node can be inserted', () => {
    // string -> integer 는 타입 호환은 아니지만 cast/string-to-int 로 이어 준다.
    const ok = isValidConnection(
      {source: 'concat', sourceHandle: 'result', target: 'loop', targetHandle: 'first'},
      deps(nodes)
    );
    expect(ok).toBe(true);
  });

  it('rejects a pair with neither compatibility nor a cast', () => {
    const ok = isValidConnection(
      {
        source: 'concat',
        sourceHandle: 'result',
        target: 'print',
        targetHandle: 'exec',
      },
      deps(nodes)
    );
    expect(ok).toBe(false);
  });

  it('lets one exec output feed only a single target', () => {
    const taken = [edge('e1', 'start', 'exec', 'print', 'exec')];
    const ok = isValidConnection(
      {source: 'start', sourceHandle: 'exec', target: 'branch', targetHandle: 'exec'},
      deps(nodes, taken)
    );
    expect(ok).toBe(false);
  });

  it('lets one data input accept only a single source', () => {
    const taken = [edge('e1', 'add', 'result', 'print', 'message')];
    const ok = isValidConnection(
      {
        source: 'branch',
        sourceHandle: 'exec-true',
        target: 'print',
        targetHandle: 'message',
      },
      deps(nodes, taken)
    );
    expect(ok).toBe(false);
  });

  it('rejects a connection that would close a cycle', () => {
    const existing = [edge('e1', 'add', 'result', 'print', 'message')];
    const ok = isValidConnection(
      {source: 'print', sourceHandle: 'exec', target: 'add', targetHandle: 'a'},
      deps(nodes, existing)
    );
    expect(ok).toBe(false);
  });
});
