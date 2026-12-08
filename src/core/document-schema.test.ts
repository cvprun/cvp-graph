import {describe, expect, it} from 'vitest';

import {emptyGraphDocument, graphDocumentSchema} from '@/core/document-schema';

function sampleDocument() {
  return {
    version: 1,
    nodes: [
      {
        id: 'n1',
        kind: 'event/on-start',
        position: {x: 0, y: 0},
        data: {values: {}},
      },
      {
        id: 'n2',
        kind: 'debug/print',
        position: {x: 240, y: 0},
        data: {values: {message: '안녕'}, label: '출력', collapsed: false},
        size: {width: 200, height: 80},
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'n1',
        sourceHandle: 'exec-out',
        target: 'n2',
        targetHandle: 'exec-in',
        portType: 'exec',
      },
    ],
    variables: [{id: 'v1', name: 'count', type: 'integer', value: 3}],
    viewport: {x: 10, y: -20, zoom: 1.5},
  };
}

describe('graphDocumentSchema', () => {
  it('정상 문서와 빈 문서를 받는다', () => {
    expect(graphDocumentSchema.safeParse(sampleDocument()).success).toBe(true);
    expect(graphDocumentSchema.safeParse(emptyGraphDocument()).success).toBe(true);
  });

  it('버전이 1 · 2 가 아니거나 버전과 모양이 맞지 않으면 거절한다', () => {
    expect(
      graphDocumentSchema.safeParse({...sampleDocument(), version: 3}).success
    ).toBe(false);
    expect(
      graphDocumentSchema.safeParse({...sampleDocument(), version: 2}).success
    ).toBe(false);
  });

  it('nodes · edges · variables 가 배열이 아니면 거절한다', () => {
    for (const key of ['nodes', 'edges', 'variables'] as const) {
      expect(
        graphDocumentSchema.safeParse({...sampleDocument(), [key]: {}}).success
      ).toBe(false);
    }
  });

  it('좌표가 수가 아니면 거절한다', () => {
    const doc = sampleDocument();
    doc.nodes[0].position = {x: 'left', y: 0} as unknown as {x: number; y: number};
    expect(graphDocumentSchema.safeParse(doc).success).toBe(false);
  });

  it('모르는 kind · portType 을 받고 모르는 키를 버리지 않는다', () => {
    const doc = {
      ...sampleDocument(),
      extra: {note: '화면이 더한 필드'},
      nodes: [{...sampleDocument().nodes[0], kind: 'future/node', ui: {pinned: true}}],
      edges: [{...sampleDocument().edges[0], portType: 'tensor'}],
    };
    const parsed = graphDocumentSchema.parse(doc);
    if (parsed.version !== 1) throw new Error('expected version 1');
    expect(parsed.extra).toEqual({note: '화면이 더한 필드'});
    expect(parsed.nodes[0].ui).toEqual({pinned: true});
    expect(parsed.nodes[0].kind).toBe('future/node');
    expect(parsed.edges[0].portType).toBe('tensor');
  });
});

function v2Document() {
  const v1 = sampleDocument();
  return {
    version: 2,
    graphs: [
      {id: 'main', nodes: v1.nodes, edges: v1.edges, viewport: v1.viewport},
      {id: 'fn_1', nodes: [], edges: [], viewport: {x: 0, y: 0, zoom: 1}},
    ],
    functions: [
      {
        id: 'fn_1',
        name: 'fetchUser',
        description: '',
        inputs: [{id: 'id', name: 'id', type: 'integer', default: 1}],
        outputs: [{id: 'ok', name: 'ok', type: 'boolean'}],
        pure: false,
        graph: 'fn_1',
        variables: [],
      },
    ],
    variables: v1.variables,
  };
}

describe('graphDocumentSchema (version 2)', () => {
  it('그래프 · 함수 · 건너뜀을 받는다', () => {
    const doc = v2Document();
    (doc.graphs[0].nodes[1].data as Record<string, unknown>).skipped = true;
    const parsed = graphDocumentSchema.parse(doc);
    expect(parsed.version).toBe(2);
  });

  it('그래프가 없거나 상한을 넘으면 거절한다', () => {
    expect(graphDocumentSchema.safeParse({...v2Document(), graphs: []}).success).toBe(
      false
    );
    const many = Array.from({length: 257}, (_, i) => ({
      id: `g${i}`,
      nodes: [],
      edges: [],
      viewport: {x: 0, y: 0, zoom: 1},
    }));
    expect(graphDocumentSchema.safeParse({...v2Document(), graphs: many}).success).toBe(
      false
    );
  });

  it('함수 이름이 비거나 너무 길거나 핀이 너무 많으면 거절한다', () => {
    const withFunction = (patch: Record<string, unknown>) => {
      const doc = v2Document();
      doc.functions = [{...doc.functions[0], ...patch}];
      return graphDocumentSchema.safeParse(doc).success;
    };
    expect(withFunction({})).toBe(true);
    expect(withFunction({name: ''})).toBe(false);
    expect(withFunction({name: 'x'.repeat(129)})).toBe(false);
    const pins = Array.from({length: 33}, (_, i) => ({
      id: `p${i}`,
      name: `p${i}`,
      type: 'any',
    }));
    expect(withFunction({inputs: pins})).toBe(false);
  });
});
