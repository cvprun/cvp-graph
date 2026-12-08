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

  it('버전이 1 이 아니면 거절한다', () => {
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
    expect(parsed.extra).toEqual({note: '화면이 더한 필드'});
    expect(parsed.nodes[0].ui).toEqual({pinned: true});
    expect(parsed.nodes[0].kind).toBe('future/node');
    expect(parsed.edges[0].portType).toBe('tensor');
  });
});
