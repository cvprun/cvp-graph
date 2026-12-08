import {applyEdgeChanges, applyNodeChanges} from '@xyflow/react';
import {describe, expect, it} from 'vitest';

import type {BlueprintEdge, BlueprintNode} from '@/types/graph';

import {hasDocumentChange, type EditorDocument} from '@/core/document-change';

const nodes: BlueprintNode[] = [
  {
    id: 'a',
    type: 'event',
    position: {x: 0, y: 0},
    data: {kind: 'event/on-start', values: {}},
  },
  {
    id: 'b',
    type: 'blueprint',
    position: {x: 200, y: 0},
    data: {kind: 'debug/print', values: {}},
  },
];
const edges: BlueprintEdge[] = [
  {
    id: 'e',
    source: 'a',
    target: 'b',
    sourceHandle: 'exec',
    targetHandle: 'exec',
    type: 'exec',
    data: {portType: 'exec'},
  },
];
const base: EditorDocument = {nodes, edges, variables: []};

describe('hasDocumentChange', () => {
  it('크기 측정 · 선택은 문서를 바꾸지 않는다', () => {
    const measured = applyNodeChanges(
      [
        {id: 'a', type: 'dimensions', dimensions: {width: 120, height: 40}},
        {id: 'b', type: 'select', selected: true},
      ],
      nodes
    );
    const selectedEdges = applyEdgeChanges(
      [{id: 'e', type: 'select', selected: true}],
      edges
    );
    expect(measured).not.toBe(nodes);
    expect(
      hasDocumentChange(base, {...base, nodes: measured, edges: selectedEdges})
    ).toBe(false);
  });

  it('위치 · 값 · 노드 수 · 연결 · 변수가 바뀌면 문서가 바뀐다', () => {
    const moved = applyNodeChanges(
      [{id: 'a', type: 'position', position: {x: 10, y: 0}}],
      nodes
    );
    expect(hasDocumentChange(base, {...base, nodes: moved})).toBe(true);
    const valued = nodes.map(node =>
      node.id === 'b' ? {...node, data: {...node.data, values: {message: 'x'}}} : node
    );
    expect(hasDocumentChange(base, {...base, nodes: valued})).toBe(true);
    expect(hasDocumentChange(base, {...base, nodes: nodes.slice(0, 1)})).toBe(true);
    expect(hasDocumentChange(base, {...base, edges: []})).toBe(true);
    expect(
      hasDocumentChange(base, {
        ...base,
        variables: [{id: 'v', name: 'v', type: 'integer', value: 1}],
      })
    ).toBe(true);
  });
});
