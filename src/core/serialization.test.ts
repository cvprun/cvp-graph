import {describe, expect, it} from 'vitest';

import {getNodeDef} from '@/nodes/registry';
import type {GraphEdge, GraphNode} from '@/core/graph';
import type {GraphVariable} from '@/core/document';

import {
  deserializeGraph,
  emptyGraphDocument,
  migrateKind,
  normalizeDocument,
  serializeGraph,
} from '@/core/serialization';
import type {GraphBody, GraphDocument} from '@/core/document';

function main(doc: GraphDocument): GraphBody {
  return doc.graphs[0];
}

describe('serialization', () => {
  it('serializes empty graph', () => {
    const body = serializeGraph({nodes: [], edges: [], variables: []});
    expect(body.version).toBe(2);
    expect(main(body).nodes).toEqual([]);
    expect(main(body).edges).toEqual([]);
    expect(body.variables).toEqual([]);
    expect(main(body).viewport).toEqual({x: 0, y: 0, zoom: 1});
  });

  it('serializes and deserializes nodes with default data', () => {
    const nodes: GraphNode[] = [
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
    expect(main(body).nodes).toHaveLength(2);
    expect(main(body).nodes[1]).toMatchObject({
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
    const edges: GraphEdge[] = [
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
    expect(main(body).edges[0]).toEqual({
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
    const edges: GraphEdge[] = [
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
    const nodes: GraphNode[] = [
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
    expect(main(body).nodes[0].size).toEqual({width: 300, height: 200});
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
    expect(main(body).viewport).toEqual({x: 100, y: 50, zoom: 1.5});
    const restored = deserializeGraph(body, getNodeDef);
    expect(restored.viewport).toEqual({x: 100, y: 50, zoom: 1.5});
  });

  it('emptyGraphDocument returns a valid empty body', () => {
    const body = emptyGraphDocument();
    expect(body.version).toBe(2);
    expect(main(body).nodes).toEqual([]);
    expect(main(body).edges).toEqual([]);
    expect(body.variables).toEqual([]);
    expect(main(body).viewport).toEqual({x: 0, y: 0, zoom: 1});
  });
});

describe('normalizeDocument', () => {
  it('upgrades a version 1 document to version 2', () => {
    const doc = normalizeDocument({
      version: 1,
      nodes: [{id: 'n1', kind: 'math/add', position: {x: 1, y: 2}, data: {values: {}}}],
      edges: [],
      variables: [{id: 'v1', name: 'count', type: 'integer', value: 1}],
      viewport: {x: 3, y: 4, zoom: 2},
    });
    expect(doc.version).toBe(2);
    expect(doc.graphs).toHaveLength(1);
    expect(main(doc).id).toBe('main');
    expect(main(doc).nodes).toHaveLength(1);
    expect(main(doc).viewport).toEqual({x: 3, y: 4, zoom: 2});
    expect(doc.variables[0].name).toBe('count');
    expect(doc.functions).toEqual([]);
  });

  it('fills in the parts a document leaves out', () => {
    expect(normalizeDocument({version: 1})).toEqual(emptyGraphDocument());
    expect(normalizeDocument({version: 2})).toEqual(emptyGraphDocument());
  });

  it('keeps every graph and function and puts the event graph first', () => {
    const fn = {
      id: 'fn_1',
      name: 'f',
      description: '',
      inputs: [],
      outputs: [],
      pure: false,
      graph: 'fn_1',
      variables: [],
    };
    const doc = normalizeDocument({
      version: 2,
      graphs: [
        {id: 'fn_1', nodes: [], edges: [], viewport: {x: 0, y: 0, zoom: 1}},
        {id: 'main', nodes: [], edges: [], viewport: {x: 1, y: 1, zoom: 1}},
      ],
      functions: [fn],
      variables: [],
    });
    expect(doc.graphs.map(g => g.id)).toEqual(['main', 'fn_1']);
    expect(doc.functions).toEqual([fn]);
  });

  it('adds an empty event graph when there is none', () => {
    const doc = normalizeDocument({
      version: 2,
      graphs: [{id: 'fn_1', nodes: [], edges: [], viewport: {x: 0, y: 0, zoom: 1}}],
      functions: [],
      variables: [],
    });
    expect(doc.graphs.map(g => g.id)).toEqual(['main', 'fn_1']);
  });

  it('falls back to an empty document for an unknown version', () => {
    const doc = normalizeDocument({version: 3, nodes: [{id: 'n1'}]});
    expect(doc).toEqual(emptyGraphDocument());
  });

  it('falls back to an empty document for a non-object', () => {
    expect(normalizeDocument(null)).toEqual(emptyGraphDocument());
    expect(normalizeDocument('{}')).toEqual(emptyGraphDocument());
    expect(normalizeDocument(undefined)).toEqual(emptyGraphDocument());
  });
});

describe('serializeGraph with a base document', () => {
  it('replaces only the event graph and keeps the rest', () => {
    const base = normalizeDocument({
      version: 2,
      graphs: [
        {id: 'main', nodes: [], edges: [], viewport: {x: 5, y: 6, zoom: 1}},
        {
          id: 'fn_1',
          nodes: [
            {id: 'x', kind: 'math/add', position: {x: 0, y: 0}, data: {values: {}}},
          ],
          edges: [],
          viewport: {x: 0, y: 0, zoom: 1},
        },
      ],
      functions: [
        {
          id: 'fn_1',
          name: 'f',
          description: '',
          inputs: [],
          outputs: [],
          pure: true,
          graph: 'fn_1',
          variables: [],
        },
      ],
      variables: [],
    });
    const nodes: GraphNode[] = [
      {
        id: 'n1',
        type: 'event',
        position: {x: 0, y: 0},
        data: {kind: 'event/on-start', values: {}},
      },
    ];
    const next = serializeGraph({nodes, edges: [], variables: []}, base);
    expect(next.graphs.map(g => g.id)).toEqual(['main', 'fn_1']);
    expect(main(next).nodes.map(n => n.id)).toEqual(['n1']);
    // 편집기가 뷰포트를 넘기지 않으면 앞의 것을 지킨다.
    expect(main(next).viewport).toEqual({x: 5, y: 6, zoom: 1});
    expect(next.graphs[1]).toBe(base.graphs[1]);
    expect(next.functions).toBe(base.functions);
  });

  it('writes and reads skipped nodes', () => {
    const nodes: GraphNode[] = [
      {
        id: 'n1',
        type: 'blueprint',
        position: {x: 0, y: 0},
        data: {kind: 'debug/print', values: {}, skipped: true},
      },
    ];
    const doc = serializeGraph({nodes, edges: [], variables: []});
    expect(main(doc).nodes[0].data.skipped).toBe(true);
    expect(deserializeGraph(doc, getNodeDef).nodes[0].data.skipped).toBe(true);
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
    expect(main(serializeGraph({nodes, edges: [], variables: []})).nodes).toEqual(
      body.nodes
    );
  });
});
