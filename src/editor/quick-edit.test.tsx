import {act, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {GraphDocument} from '@/core/document';
import GraphEditorNext from '@/editor/GraphEditorNext';

// 화면 = 세계 + (100, 100).
const DOC: GraphDocument = {
  version: 2,
  graphs: [
    {
      id: 'main',
      viewport: {x: 100, y: 100, zoom: 1},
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
          position: {x: 400, y: 100},
          data: {values: {}},
        },
        {
          id: 'len',
          kind: 'string/length',
          position: {x: 0, y: 400},
          data: {values: {}},
        },
        {
          id: 'memo',
          kind: 'util/memo',
          position: {x: 600, y: 400},
          size: {width: 200, height: 100},
          data: {values: {text: 'hello'}},
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'start',
          sourceHandle: 'exec',
          target: 'print',
          targetHandle: 'exec',
          portType: 'exec',
        },
      ],
    },
  ],
  functions: [],
  variables: [],
};

const at = (x: number, y: number) => ({clientX: x + 100, clientY: y + 100});

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 1000,
    height: 700,
    right: 1000,
    bottom: 700,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function setup(doc: GraphDocument = DOC) {
  const onDocumentChange = vi.fn<(doc: GraphDocument) => void>();
  render(
    <GraphEditorNext
      graphKey="g"
      initialDocument={doc}
      onDocumentChange={onDocumentChange}
    />
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20);
  });
  const canvas = screen.getByTestId('graph-canvas-next');
  const body = () => onDocumentChange.mock.lastCall?.[0].graphs[0];
  const node = (id: string) => body()?.nodes.find(n => n.id === id);
  const down = (p: {clientX: number; clientY: number}, extra = {}) =>
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 1, ...p, ...extra});
  const move = (p: {clientX: number; clientY: number}, extra = {}) =>
    fireEvent.pointerMove(canvas, {pointerId: 1, ...p, ...extra});
  const up = (p: {clientX: number; clientY: number}) =>
    fireEvent.pointerUp(canvas, {pointerId: 1, ...p});
  const click = (p: {clientX: number; clientY: number}, extra = {}) => {
    down(p, extra);
    up(p);
  };
  return {canvas, body, node, down, move, up, click};
}

describe('quick edit', () => {
  it('opens the node finder with Tab and adds the picked node at the pointer', async () => {
    const {canvas, body} = await setup();
    fireEvent.pointerMove(canvas, at(300, 500));
    fireEvent.keyDown(canvas, {key: 'Tab'});
    const finder = screen.getByTestId('node-finder');
    fireEvent.change(screen.getByRole('textbox', {name: '노드 이름으로 찾기'}), {
      target: {value: 'concat'},
    });
    expect(finder.querySelectorAll('[role="option"]')).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole('textbox', {name: '노드 이름으로 찾기'}), {
      key: 'Enter',
    });
    expect(screen.queryByTestId('node-finder')).toBeNull();
    expect(body()?.nodes.at(-1)).toMatchObject({
      kind: 'string/concat',
      position: {x: 300, y: 500},
    });
  });

  it('opens the finder for a wire dropped on empty space, showing only fitting nodes', async () => {
    const {down, move, up, body} = await setup();
    // string/length 의 정수 출력(오른쪽 핀)에서 빈 곳으로 끈다.
    const out = at(168 - 8, 30 + 12 + 400);
    down(out);
    move(at(500, 600));
    up(at(500, 600));
    const options = [
      ...screen.getByTestId('node-finder').querySelectorAll('[role="option"]'),
    ];
    const kinds = options.map(o => o.getAttribute('data-kind'));
    expect(kinds).toContain('math/add');
    expect(kinds).not.toContain('event/on-start');
    // 정수 → 문자열은 변환을 끼운다고 표시한다.
    const concat = options.find(o => o.getAttribute('data-kind') === 'string/concat');
    expect(concat).toHaveTextContent('변환');
    fireEvent.click(concat as Element);
    const created = body()?.nodes.find(n => n.kind === 'string/concat');
    expect(created).toBeDefined();
    expect(body()?.nodes.some(n => n.kind === 'cast/to-string')).toBe(true);
    expect(
      body()?.edges.some(e => e.target === created?.id && e.targetHandle === 'a')
    ).toBe(true);
  });

  it('wraps the selection in a frame with C and names it', async () => {
    const {canvas, click, body} = await setup();
    click(at(50, 10));
    click(at(450, 110), {shiftKey: true});
    fireEvent.keyDown(canvas, {key: 'c'});
    const frame = body()?.nodes.at(-1);
    expect(frame).toMatchObject({
      kind: 'util/comment',
      position: {x: -24, y: -40},
      data: {label: '새 프레임'},
    });
    expect(frame?.size?.width).toBe(220 + 400 + 48);
    const editor = screen.getByTestId('inline-text-editor');
    fireEvent.change(editor, {target: {value: 'Main flow'}});
    fireEvent.keyDown(editor, {key: 'Enter'});
    expect(body()?.nodes.at(-1)?.data.label).toBe('Main flow');
  });

  it('collapses with H, skips with M and straightens with Q', async () => {
    const {canvas, click, node} = await setup();
    click(at(450, 110));
    fireEvent.keyDown(canvas, {key: 'h'});
    expect(node('print')?.data.collapsed).toBe(true);
    fireEvent.keyDown(canvas, {key: 'h'});
    expect(node('print')?.data.collapsed).toBeUndefined();
    fireEvent.keyDown(canvas, {key: 'm'});
    expect(node('print')?.data.skipped).toBe(true);
    fireEvent.keyDown(canvas, {key: 'q'});
    // 실행 입력 핀(42)을 시작 노드의 실행 출력(42) 높이에 맞춘다.
    expect(node('print')?.position).toEqual({x: 400, y: 0});
  });

  it('adds a reroute on a double-clicked data wire and cuts wires with Alt + drag', async () => {
    const doc: GraphDocument = structuredClone(DOC);
    doc.graphs[0].edges.push({
      id: 'e2',
      source: 'len',
      sourceHandle: 'result',
      target: 'print',
      targetHandle: 'message',
      portType: 'integer',
    });
    const {canvas, down, move, up, body} = await setup(doc);
    const curve = {x: (168 + 400) / 2, y: (442 + 166) / 2};
    fireEvent.doubleClick(canvas, at(curve.x, curve.y));
    expect(body()?.nodes.at(-1)?.kind).toBe('util/reroute');
    expect(body()?.edges.map(e => e.id)).not.toContain('e2');
    expect(body()?.edges).toHaveLength(3);
    // 실행선(시작 → 출력)을 가로질러 자른다.
    down(at(300, -100), {altKey: true});
    move(at(300, 200));
    expect(screen.getByTestId('cut-line')).toBeInTheDocument();
    up(at(300, 200));
    expect(body()?.edges.map(e => e.id)).not.toContain('e1');
  });

  it('drops a loose node on a wire to insert it and shakes it loose again', async () => {
    const doc: GraphDocument = structuredClone(DOC);
    doc.graphs[0].nodes.push({
      id: 'log',
      kind: 'debug/log',
      position: {x: 100, y: 600},
      data: {values: {}},
    });
    const {down, move, up, body} = await setup(doc);
    down(at(150, 610));
    // 실행선 위(시작의 출력 212,42 → 출력 노드 400,142 의 가운데쯤)로 옮긴다.
    move(at(200, 400), {altKey: true});
    move(at(306, 92), {altKey: true});
    up(at(306, 92));
    const edges = body()?.edges.map(e => `${e.source}>${e.target}`);
    expect(edges).toEqual(['start>log', 'log>print']);

    // 이제 흔들어 뺀다.
    const p = body()?.nodes.find(n => n.id === 'log')?.position ?? {x: 0, y: 0};
    down(at(p.x + 50, p.y + 10));
    for (let i = 0; i < 6; i++) {
      move(at(p.x + 50 + (i % 2 ? -40 : 40), p.y + 10), {altKey: true});
    }
    up(at(p.x + 50, p.y + 10));
    expect(body()?.edges).toEqual([]);
  });

  it('opens a menu on a node and colors a frame from it', async () => {
    const doc: GraphDocument = structuredClone(DOC);
    doc.graphs[0].nodes.push({
      id: 'frame',
      kind: 'util/comment',
      position: {x: -50, y: 300},
      size: {width: 300, height: 200},
      data: {values: {}, label: 'F'},
    });
    const {canvas, node} = await setup(doc);
    fireEvent.contextMenu(canvas, at(0, 310));
    const menu = screen.getByTestId('canvas-menu');
    expect(menu.querySelector('[data-menu-item="rename"]')).not.toBeNull();
    fireEvent.click(menu.querySelector('[data-color="#22C55E"]') as Element);
    expect(node('frame')?.data.values.color).toBe('#22C55E');
    expect(screen.queryByTestId('canvas-menu')).toBeNull();

    fireEvent.contextMenu(canvas, at(450, 110));
    fireEvent.click(
      screen
        .getByTestId('canvas-menu')
        .querySelector('[data-menu-item="delete"]') as Element
    );
    expect(node('print')).toBeUndefined();
  });

  it('edits a memo with a double click', async () => {
    const {canvas, node} = await setup();
    fireEvent.doubleClick(canvas, at(650, 450));
    const editor = screen.getByTestId('inline-text-editor');
    expect(editor).toHaveValue('hello');
    fireEvent.change(editor, {target: {value: 'hello\nworld'}});
    fireEvent.keyDown(editor, {key: 'Enter', ctrlKey: true});
    expect(node('memo')?.data.values.text).toBe('hello\nworld');
  });

  it('finds nodes in the graph with Ctrl F', async () => {
    const {canvas} = await setup();
    fireEvent.keyDown(canvas, {key: 'f', ctrlKey: true});
    const input = screen.getByRole('textbox', {name: '그래프에서 찾기'});
    fireEvent.change(input, {target: {value: 'print'}});
    fireEvent.keyDown(input, {key: 'Enter'});
    expect(document.querySelector('[data-node-id="print"]')).toHaveAttribute(
      'data-selected'
    );
    fireEvent.keyDown(input, {key: 'Escape'});
    expect(screen.queryByTestId('graph-search')).toBeNull();
  });
});
