import {describe, expect, it} from 'vitest';

import type {GraphDocument} from '@/core/document';
import {graphOf} from '@/editor/document-ops';
import {createEditorStore, editorClipboard} from '@/editor/store';
import {baseNodes} from '@/nodes';

function doc(): GraphDocument {
  return {
    version: 2,
    graphs: [
      {
        id: 'main',
        viewport: {x: 0, y: 0, zoom: 1},
        nodes: [
          {
            id: 'start',
            kind: 'event/on-start',
            position: {x: 0, y: 0},
            data: {values: {}},
          },
          {
            id: 'print',
            kind: 'debug/print',
            position: {x: 300, y: 0},
            data: {values: {}},
          },
          {
            id: 'log',
            kind: 'debug/log',
            position: {x: 300, y: 200},
            data: {values: {}},
          },
          {id: 'add', kind: 'math/add', position: {x: 0, y: 200}, data: {values: {}}},
          {
            id: 'len',
            kind: 'string/length',
            position: {x: 0, y: 300},
            data: {values: {}},
          },
          {
            id: 'concat',
            kind: 'string/concat',
            position: {x: 200, y: 300},
            data: {values: {}},
          },
        ],
        edges: [],
      },
    ],
    functions: [],
    variables: [{id: 'v1', name: 'count', type: 'integer', value: 0}],
  };
}

function setup(readOnly = false) {
  let n = 0;
  const store = createEditorStore({
    document: doc(),
    nodes: baseNodes,
    readOnly,
    makeId: prefix => `${prefix}${++n}`,
  });
  const body = () => graphOf(store.getState().document, 'main');
  return {store, s: () => store.getState(), body};
}

describe('editor store', () => {
  it('connects pins, sending an exec output to one place only', () => {
    const {s, body} = setup();
    expect(
      s().connect({node: 'start', handle: 'exec'}, {node: 'print', handle: 'exec'})
    ).toBe(true);
    expect(
      s().connect({node: 'start', handle: 'exec'}, {node: 'log', handle: 'exec'})
    ).toBe(true);
    expect(body()?.edges.map(e => `${e.source}>${e.target}`)).toEqual(['start>log']);
  });

  it('takes one wire per data input and refuses wrong types and value loops', () => {
    const {s, body} = setup();
    s().connect({node: 'add', handle: 'result'}, {node: 'print', handle: 'message'});
    s().connect({node: 'len', handle: 'result'}, {node: 'print', handle: 'message'});
    expect(body()?.edges.map(e => e.source)).toEqual(['len']);
    expect(
      s().connect({node: 'start', handle: 'exec'}, {node: 'add', handle: 'a'})
    ).toBe(false);
    s().connect({node: 'add', handle: 'result'}, {node: 'concat', handle: 'a'});
    // concat → add 는 add → concat 와 함께 값의 순환이다(문자열 → 정수 변환으로 이을 수 있어도).
    expect(
      s().connect({node: 'concat', handle: 'result'}, {node: 'add', handle: 'a'})
    ).toBe(false);
  });

  it('puts a conversion node between pins of different types', () => {
    const {s, body} = setup();
    s().connect({node: 'add', handle: 'result'}, {node: 'concat', handle: 'b'});
    const cast = body()?.nodes.find(n => n.kind === 'cast/to-string');
    expect(cast).toBeDefined();
    expect(
      body()?.edges.map(
        e => `${e.source}.${e.sourceHandle}>${e.target}.${e.targetHandle}`
      )
    ).toEqual([`add.result>${cast?.id}.value`, `${cast?.id}.result>concat.b`]);
  });

  it('moves and cuts wires at a pin', () => {
    const {s, body} = setup();
    s().connect({node: 'start', handle: 'exec'}, {node: 'print', handle: 'exec'});
    const id = body()?.edges[0].id ?? '';
    s().rewire([id], 'in', {node: 'log', handle: 'exec'});
    expect(body()?.edges.map(e => e.target)).toEqual(['log']);
    // 맞지 않는 핀으로는 옮기지 않는다.
    const moved = body()?.edges[0].id ?? '';
    s().rewire([moved], 'in', {node: 'add', handle: 'a'});
    expect(body()?.edges.map(e => e.target)).toEqual(['log']);
    s().disconnectPin({node: 'log', handle: 'exec'}, 'in');
    expect(body()?.edges).toEqual([]);
  });

  it('selects, deletes, undoes and redoes', () => {
    const {s, body} = setup();
    s().connect({node: 'start', handle: 'exec'}, {node: 'print', handle: 'exec'});
    s().select(['print']);
    s().select(['log'], [], 'add');
    expect([...s().selectedNodes]).toEqual(['print', 'log']);
    s().select(['print'], [], 'toggle');
    expect([...s().selectedNodes]).toEqual(['log']);
    s().selectAll();
    expect(s().selectedNodes.size).toBe(6);
    s().select(['print']);
    s().deleteSelection();
    expect(body()?.nodes.map(n => n.id)).not.toContain('print');
    expect(body()?.edges).toEqual([]);
    s().undo();
    expect(body()?.nodes.map(n => n.id)).toContain('print');
    expect(body()?.edges).toHaveLength(1);
    s().undo();
    expect(body()?.edges).toHaveLength(0);
    s().redo();
    s().redo();
    expect(body()?.nodes.map(n => n.id)).not.toContain('print');
    expect(s().future).toHaveLength(0);
  });

  it('makes one undo step of a whole drag', () => {
    const {s, body} = setup();
    s().beginGesture();
    s().placeNodes(new Map([['print', {x: 310, y: 5}]]));
    s().placeNodes(new Map([['print', {x: 320.4, y: 10.6}]]));
    s().endGesture();
    expect(body()?.nodes.find(n => n.id === 'print')?.position).toEqual({
      x: 320,
      y: 11,
    });
    expect(s().past).toHaveLength(1);
    s().undo();
    expect(body()?.nodes.find(n => n.id === 'print')?.position).toEqual({x: 300, y: 0});
  });

  it('keeps the settled document until a drag ends', () => {
    const {s} = setup();
    const before = s().document;
    expect(s().settled).toBe(before);
    s().beginGesture();
    s().placeNodes(new Map([['print', {x: 310, y: 5}]]));
    expect(s().document).not.toBe(before);
    expect(s().settled).toBe(before);
    s().endGesture();
    expect(s().settled).toBe(s().document);
    // 끌기가 아닌 바뀜은 바로 따라간다.
    s().placeNodes(new Map([['print', {x: 0, y: 0}]]));
    expect(s().settled).toBe(s().document);
    s().undo();
    expect(s().settled).toBe(s().document);
  });

  it('copies, pastes and duplicates with new ids and inner wires only', () => {
    const {s, body} = setup();
    s().connect({node: 'start', handle: 'exec'}, {node: 'print', handle: 'exec'});
    s().connect({node: 'print', handle: 'exec'}, {node: 'log', handle: 'exec'});
    s().select(['print', 'log']);
    s().copySelection();
    expect(editorClipboard()?.nodes.map(n => n.position)).toEqual([
      {x: 0, y: 0},
      {x: 0, y: 200},
    ]);
    s().paste({x: 1000, y: 1000});
    const pasted = [...s().selectedNodes];
    expect(pasted).toHaveLength(2);
    expect(
      body()
        ?.nodes.filter(n => pasted.includes(n.id))
        .map(n => n.position)
    ).toEqual([
      {x: 1000, y: 1000},
      {x: 1000, y: 1200},
    ]);
    expect(body()?.edges.filter(e => pasted.includes(e.source))).toHaveLength(1);
    s().duplicateSelection();
    expect(body()?.nodes).toHaveLength(10);
  });

  it('edits values and adds nodes, but not when read-only', () => {
    const {s, body} = setup();
    s().setNodeValue('add', 'b', 5);
    expect(body()?.nodes.find(n => n.id === 'add')?.data.values).toEqual({b: 5});
    const id = s().addNode({
      kind: 'var/get',
      position: {x: 1.4, y: 2.6},
      data: {values: {variableId: 'v1'}},
    });
    expect(body()?.nodes.find(n => n.id === id)?.position).toEqual({x: 1, y: 3});
    expect([...s().selectedNodes]).toEqual([id]);

    const locked = setup(true);
    locked.s().setNodeValue('add', 'b', 5);
    locked.s().select(['add']);
    locked.s().deleteSelection();
    expect(
      locked.s().addNode({kind: 'math/add', position: {x: 0, y: 0}, data: {values: {}}})
    ).toBeNull();
    expect(locked.store.getState().document).toEqual(doc());
    // 고르기는 된다.
    expect([...locked.s().selectedNodes]).toEqual(['add']);
  });
});
