import {describe, expect, it} from 'vitest';

import {getNodeDef} from '@/nodes/registry';
import type {BlueprintEdge, BlueprintNode, GraphVariable} from '@/types/graph';

import {
  deserializeGraph,
  emptyGraphDocument,
  migrateKind,
  normalizeDocument,
  serializeGraph,
} from '@/core/serialization';

describe('serialization', () => {
  it('serializes empty graph', () => {
    const body = serializeGraph({nodes: [], edges: [], variables: []});
    expect(body.version).toBe(1);
    expect(body.nodes).toEqual([]);
    expect(body.edges).toEqual([]);
    expect(body.variables).toEqual([]);
    expect(body.viewport).toEqual({x: 0, y: 0, zoom: 1});
  });

  it('serializes and deserializes nodes with default data', () => {
    const nodes: BlueprintNode[] = [
      {
        id: 'n1',
        type: 'event',
        position: {x: 10, y: 20},
        data: {kind: 'event/on-start', values: {}},
      },
      {
        id: 'n2',
        type: 'blueprint',
        position: {x: 120, y: 220},
        data: {kind: 'debug/print', values: {message: 'hi'}, label: 'Greet'},
      },
    ];
    const body = serializeGraph({nodes, edges: [], variables: []});
    expect(body.nodes).toHaveLength(2);
    expect(body.nodes[1]).toMatchObject({
      id: 'n2',
      kind: 'debug/print',
      position: {x: 120, y: 220},
      data: {values: {message: 'hi'}, label: 'Greet'},
    });

    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.nodes[0].type).toBe('event');
    expect(restored.nodes[0].data.kind).toBe('event/on-start');
    expect(restored.nodes[1].data.label).toBe('Greet');
    expect(restored.nodes[1].data.values).toEqual({message: 'hi'});
  });

  it('preserves exec edges with portType and restores type=exec', () => {
    const edges: BlueprintEdge[] = [
      {
        id: 'e1',
        source: 'n1',
        target: 'n2',
        sourceHandle: 'exec-out',
        targetHandle: 'exec-in',
        type: 'exec',
        data: {portType: 'exec'},
      },
    ];
    const body = serializeGraph({nodes: [], edges, variables: []});
    expect(body.edges[0]).toEqual({
      id: 'e1',
      source: 'n1',
      target: 'n2',
      sourceHandle: 'exec-out',
      targetHandle: 'exec-in',
      portType: 'exec',
    });
    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.edges[0].type).toBe('exec');
    expect(restored.edges[0].data?.portType).toBe('exec');
    expect(restored.edges[0].sourceHandle).toBe('exec-out');
  });

  it('restores data edges with type=data based on portType', () => {
    const edges: BlueprintEdge[] = [
      {
        id: 'e2',
        source: 'n1',
        target: 'n2',
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'data',
        data: {portType: 'float'},
      },
    ];
    const body = serializeGraph({nodes: [], edges, variables: []});
    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.edges[0].type).toBe('data');
    expect(restored.edges[0].data?.portType).toBe('float');
  });

  it('roundtrips variables', () => {
    const variables: GraphVariable[] = [
      {id: 'v1', name: 'count', type: 'integer', value: 10},
      {id: 'v2', name: 'msg', type: 'string', value: 'hello', description: 'greet'},
    ];
    const body = serializeGraph({nodes: [], edges: [], variables});
    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.variables).toEqual(variables);
    expect(restored.variables).not.toBe(variables);
  });

  it('preserves size and parentId (comment nodes)', () => {
    const nodes: BlueprintNode[] = [
      {
        id: 'c1',
        type: 'comment',
        position: {x: 0, y: 0},
        width: 300,
        height: 200,
        data: {kind: 'util/comment', values: {}},
      },
    ];
    const body = serializeGraph({nodes, edges: [], variables: []});
    expect(body.nodes[0].size).toEqual({width: 300, height: 200});
    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.nodes[0].width).toBe(300);
    expect(restored.nodes[0].height).toBe(200);
  });

  it('roundtrips viewport', () => {
    const body = serializeGraph({
      nodes: [],
      edges: [],
      variables: [],
      viewport: {x: 100, y: 50, zoom: 1.5},
    });
    expect(body.viewport).toEqual({x: 100, y: 50, zoom: 1.5});
    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.viewport).toEqual({x: 100, y: 50, zoom: 1.5});
  });

  it('emptyGraphDocument returns a valid empty body', () => {
    const body = emptyGraphDocument();
    expect(body.version).toBe(1);
    expect(body.nodes).toEqual([]);
    expect(body.edges).toEqual([]);
    expect(body.variables).toEqual([]);
    expect(body.viewport).toEqual({x: 0, y: 0, zoom: 1});
  });
});

describe('normalizeDocument', () => {
  it('keeps a version 1 document', () => {
    const doc = normalizeDocument({
      version: 1,
      nodes: [{id: 'n1', kind: 'math/add', position: {x: 1, y: 2}, data: {values: {}}}],
      edges: [],
      variables: [{id: 'v1', name: 'count', type: 'integer', value: 1}],
      viewport: {x: 3, y: 4, zoom: 2},
    });
    expect(doc.nodes).toHaveLength(1);
    expect(doc.variables[0].name).toBe('count');
    expect(doc.viewport).toEqual({x: 3, y: 4, zoom: 2});
  });

  it('fills in the parts a document leaves out', () => {
    const doc = normalizeDocument({version: 1});
    expect(doc).toEqual({
      version: 1,
      nodes: [],
      edges: [],
      variables: [],
      viewport: {x: 0, y: 0, zoom: 1},
    });
  });

  it('falls back to an empty document for an unknown version', () => {
    const doc = normalizeDocument({version: 2, nodes: [{id: 'n1'}]});
    expect(doc).toEqual(emptyGraphDocument());
  });

  it('falls back to an empty document for a non-object', () => {
    expect(normalizeDocument(null)).toEqual(emptyGraphDocument());
    expect(normalizeDocument('{}')).toEqual(emptyGraphDocument());
    expect(normalizeDocument(undefined)).toEqual(emptyGraphDocument());
  });
});

describe('renamed node kinds', () => {
  it('개명 표가 비어 있어 모든 kind 를 그대로 둔다', () => {
    expect(migrateKind('math/add')).toBe('math/add');
    expect(migrateKind('cvp/run-model')).toBe('cvp/run-model');
  });
});

describe('정의 없는 kind', () => {
  it('정의 없는 kind(옮기지 않은 CVP 노드 · 앞으로의 노드)는 blueprint 노드로 그대로 남는다', () => {
    const body = {
      version: 1 as const,
      nodes: [
        {
          id: 'n1',
          kind: 'cvp/load-image',
          position: {x: 10, y: 20},
          data: {values: {itemId: 'x'}, label: '이미지'},
        },
      ],
      edges: [],
      variables: [],
      viewport: {x: 0, y: 0, zoom: 1},
    };
    const {nodes} = deserializeGraph(body, getNodeDef);
    expect(getNodeDef('cvp/load-image')).toBeUndefined();
    expect(nodes[0].type).toBe('blueprint');
    expect(nodes[0].data).toEqual({
      kind: 'cvp/load-image',
      values: {itemId: 'x'},
      label: '이미지',
    });
    // 다시 저장해도 노드를 잃지 않는다.
    expect(serializeGraph({nodes, edges: [], variables: []}).nodes).toEqual(body.nodes);
  });
});
