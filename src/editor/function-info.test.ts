import {describe, expect, it} from 'vitest';

import type {GraphDocument, SerializedNode} from '@/core/document';
import type {NodeDef} from '@/core/schema';
import {
  duplicateFunction,
  removeFunction,
  setFunctionVariables,
} from '@/editor/document-ops';
import {analyzeFunction} from '@/editor/function-info';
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

const fn = (id: string, graph: string) => ({
  id,
  name: id,
  description: '',
  inputs: [],
  outputs: [],
  pure: false,
  graph,
  variables: [],
});

// fn_a 는 fn_b 를 부르고, fn_b 는 기다린다. 이벤트 그래프가 fn_a 를 두 번 부른다.
const DOC: GraphDocument = {
  version: 2,
  graphs: [
    {
      id: 'main',
      viewport: {x: 0, y: 0, zoom: 1},
      nodes: [
        node('c1', 'fn/call', {functionId: 'fn_a'}),
        node('c2', 'fn/call', {functionId: 'fn_a'}),
      ],
      edges: [],
    },
    {
      id: 'body_a',
      viewport: {x: 0, y: 0, zoom: 1},
      nodes: [
        node('a_in', 'fn/entry'),
        node('a_call', 'fn/call', {functionId: 'fn_b'}),
      ],
      edges: [
        {
          id: 'ae',
          source: 'a_in',
          sourceHandle: 'exec',
          target: 'a_call',
          targetHandle: 'exec',
          portType: 'exec',
        },
      ],
    },
    {
      id: 'body_b',
      viewport: {x: 0, y: 0, zoom: 1},
      nodes: [node('b_in', 'fn/entry'), node('b_wait', 'flow/delay')],
      edges: [],
    },
  ],
  functions: [fn('fn_a', 'body_a'), fn('fn_b', 'body_b')],
  variables: [],
};

describe('function info', () => {
  it('follows calls to find waits and lists the callers', () => {
    const info = analyzeFunction(DOC, 'fn_a', baseNodes);
    expect(info.async).toBe(true);
    expect(info.isolation.ok).toBe(true);
    expect(info.runtime).toBe('any');
    expect(info.usages).toEqual([
      {graphId: 'main', nodeId: 'c1'},
      {graphId: 'main', nodeId: 'c2'},
    ]);
    expect(analyzeFunction(DOC, 'fn_b', baseNodes).usages).toEqual([
      {graphId: 'body_a', nodeId: 'a_call'},
    ]);
  });

  it('reports where it runs and why it cannot go to a worker', () => {
    const server: NodeDef = {
      ...(baseNodes.find(d => d.kind === 'debug/print') as NodeDef),
      kind: 'test/server',
      runtime: 'backend',
    };
    const doc = structuredClone(DOC);
    doc.graphs[2].nodes.push(node('srv', 'test/server'));
    const info = analyzeFunction(doc, 'fn_a', [...baseNodes, server]);
    expect(info.runtime).toBe('backend');
    expect(info.isolation).toMatchObject({
      ok: false,
      reason: 'runtime',
      functionId: 'fn_b',
    });
  });
});

describe('function document ops', () => {
  it('removes a function and its body but keeps callers', () => {
    const doc = removeFunction(DOC, 'fn_b');
    expect(doc.functions.map(f => f.id)).toEqual(['fn_a']);
    expect(doc.graphs.map(g => g.id)).toEqual(['main', 'body_a']);
    expect(doc.graphs[1].nodes.map(n => n.id)).toContain('a_call');
    expect(removeFunction(DOC, 'nope')).toBe(DOC);
  });

  it('duplicates a function with new ids', () => {
    let n = 0;
    const copied = duplicateFunction(DOC, 'fn_a', prefix => `${prefix}x${++n}`);
    expect(copied).not.toBeNull();
    const {doc, functionId} = copied!;
    const fnCopy = doc.functions.find(f => f.id === functionId);
    expect(fnCopy).toMatchObject({name: 'fn_a_copy', graph: functionId});
    const body = doc.graphs.find(g => g.id === functionId)!;
    expect(body.nodes.map(n => n.id)).toEqual(['nx1', 'nx2']);
    expect(body.edges[0]).toMatchObject({source: 'nx1', target: 'nx2'});
    expect(body.edges[0].id).not.toBe('ae');
    expect(
      duplicateFunction(doc, 'fn_a', p => `${p}y`)?.doc.functions.at(-1)?.name
    ).toBe('fn_a_copy2');
  });

  it('sets local variables', () => {
    const doc = setFunctionVariables(DOC, 'fn_a', [
      {id: 'l1', name: 'tmp', type: 'integer', value: 0},
    ]);
    expect(doc.functions[0].variables).toHaveLength(1);
    expect(setFunctionVariables(DOC, 'nope', [])).toBe(DOC);
  });
});
