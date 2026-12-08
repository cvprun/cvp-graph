import {act, createEvent, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import type {GraphDocument} from '@/core/document';
import GraphEditor from '@/editor/GraphEditor';
import {NODE_DRAG_MIME, VARIABLE_DRAG_MIME} from '@/editor/canvas-dnd';

// 화면 = 세계 + (100, 100). 노드 크기는 정의로 어림한 값이다(jsdom 은 DOM 크기를 재지 못한다).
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
          position: {x: 400, y: 0},
          data: {values: {}},
        },
        {
          id: 'frame',
          kind: 'util/comment',
          position: {x: -50, y: 200},
          size: {width: 400, height: 200},
          data: {values: {}, label: 'Frame'},
        },
        {id: 'add', kind: 'math/add', position: {x: 0, y: 260}, data: {values: {}}},
      ],
      edges: [],
    },
  ],
  functions: [],
  variables: [{id: 'v1', name: 'count', type: 'integer', value: 0}],
};

/** 세계 좌표를 화면(clientX · clientY)으로. */
const at = (x: number, y: number) => ({clientX: x + 100, clientY: y + 100});
// 시작 노드(너비 220)의 실행 출력 핀과 출력 노드의 실행 입력 핀.
const START_EXEC = at(220 - 8, 30 + 12);
const PRINT_EXEC = at(400 + 8, 30 + 12);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 1000,
    height: 600,
    right: 1000,
    bottom: 600,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function setup(props: {readOnly?: boolean} = {}) {
  const onDocumentChange = vi.fn<(doc: GraphDocument) => void>();
  render(
    <GraphEditor
      graphKey="g"
      initialDocument={DOC}
      onDocumentChange={onDocumentChange}
      {...props}
    />
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20);
  });
  const canvas = screen.getByTestId('graph-canvas');
  const last = () => onDocumentChange.mock.lastCall?.[0];
  const node = (id: string) => last()?.graphs[0].nodes.find(n => n.id === id);
  const drag = (
    from: {clientX: number; clientY: number},
    to: typeof from,
    extra = {}
  ) => {
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 1, ...from, ...extra});
    fireEvent.pointerMove(canvas, {
      pointerId: 1,
      clientX: (from.clientX + to.clientX) / 2,
      clientY: (from.clientY + to.clientY) / 2,
    });
    fireEvent.pointerMove(canvas, {pointerId: 1, ...to});
    fireEvent.pointerUp(canvas, {pointerId: 1, ...to});
  };
  const click = (p: {clientX: number; clientY: number}, extra = {}) =>
    drag(p, p, extra);
  const selected = () =>
    [...document.querySelectorAll('[data-selected]')].map(el =>
      el.getAttribute('data-node-id')
    );
  return {canvas, onDocumentChange, last, node, drag, click, selected};
}

describe('GraphEditor editing', () => {
  it('selects with a click, adds with Shift and clears on empty space', async () => {
    const {click, selected} = await setup();
    click(at(50, 10));
    expect(selected()).toEqual(['start']);
    click(at(450, 10), {shiftKey: true});
    expect(selected().sort()).toEqual(['print', 'start']);
    click(at(700, 500));
    expect(selected()).toEqual([]);
  });

  it('drags nodes, moving a frame with the nodes inside it, and undoes the drag at once', async () => {
    const {canvas, drag, node, last} = await setup();
    drag(at(50, 10), at(80, 50));
    // 위쪽 선(40)이 출력 노드의 가운데(42)에 2 만큼 가까워 달라붙는다.
    expect(node('start')?.position).toEqual({x: 30, y: 42});
    // 프레임의 머리를 잡고 옮기면 안의 노드도 옮긴다.
    drag(at(0, 210), at(0, 310));
    expect(node('frame')?.position).toEqual({x: -50, y: 300});
    expect(node('add')?.position).toEqual({x: 0, y: 360});
    fireEvent.keyDown(canvas, {key: 'z', ctrlKey: true});
    expect(node('add')?.position).toEqual({x: 0, y: 260});
    fireEvent.keyDown(canvas, {key: 'z', ctrlKey: true});
    expect(node('start')?.position).toEqual({x: 0, y: 0});
    expect(last()?.graphs[0].nodes).toEqual(DOC.graphs[0].nodes);
  });

  it('tells the host about a drag once, when it ends', async () => {
    const {canvas, onDocumentChange, node} = await setup();
    onDocumentChange.mockClear();
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 1, ...at(50, 10)});
    fireEvent.pointerMove(canvas, {pointerId: 1, ...at(60, 30)});
    fireEvent.pointerMove(canvas, {pointerId: 1, ...at(70, 80)});
    expect(onDocumentChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(canvas, {pointerId: 1, ...at(70, 80)});
    expect(onDocumentChange).toHaveBeenCalledTimes(1);
    expect(node('start')?.position).not.toEqual({x: 0, y: 0});
  });

  it('connects pins by dragging, lighting pins that fit while dragging', async () => {
    const {canvas, last} = await setup();
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 1, ...START_EXEC});
    fireEvent.pointerMove(canvas, {pointerId: 1, clientX: 400, clientY: 150});
    expect(screen.getByTestId('pending-wire')).toBeInTheDocument();
    expect(
      document.querySelector('[data-pin="exec:in"][data-pin-state="ok"]')
    ).not.toBeNull();
    expect(document.querySelector('[data-pin="message:in"]')).toHaveAttribute(
      'data-pin-state',
      'no'
    );
    fireEvent.pointerUp(canvas, {pointerId: 1, ...PRINT_EXEC});
    expect(screen.queryByTestId('pending-wire')).toBeNull();
    expect(last()?.graphs[0].edges).toMatchObject([
      {
        source: 'start',
        sourceHandle: 'exec',
        target: 'print',
        targetHandle: 'exec',
        portType: 'exec',
      },
    ]);
  });

  it('cuts wires with Alt + click on a pin', async () => {
    const {drag, click, last} = await setup();
    drag(START_EXEC, PRINT_EXEC);
    expect(last()?.graphs[0].edges).toHaveLength(1);
    click(PRINT_EXEC, {altKey: true});
    expect(last()?.graphs[0].edges).toHaveLength(0);
  });

  it('moves a wire with Ctrl + drag', async () => {
    const {drag, last} = await setup();
    drag(START_EXEC, PRINT_EXEC);
    // add 의 b 입력으로는 실행선을 옮길 수 없다: 그대로 남는다.
    drag(PRINT_EXEC, at(0 + 8, 260 + 6 + 36), {ctrlKey: true});
    expect(last()?.graphs[0].edges.map(e => e.target)).toEqual(['print']);
  });

  it('selects with a box, deletes, copies and pastes', async () => {
    const {canvas, drag, selected, last} = await setup();
    drag(at(-80, -40), at(700, 120));
    expect(selected().sort()).toEqual(['print', 'start']);
    fireEvent.keyDown(canvas, {key: 'c', ctrlKey: true});
    fireEvent.pointerMove(canvas, at(600, 500));
    fireEvent.keyDown(canvas, {key: 'v', ctrlKey: true});
    expect(last()?.graphs[0].nodes).toHaveLength(6);
    fireEvent.keyDown(canvas, {key: 'Delete'});
    expect(last()?.graphs[0].nodes.map(n => n.id)).toEqual([
      'start',
      'print',
      'frame',
      'add',
    ]);
    fireEvent.keyDown(canvas, {key: 'a', ctrlKey: true});
    expect(selected()).toHaveLength(3);
  });

  it('drops palette nodes and variables on the canvas', async () => {
    const {canvas, last} = await setup();
    const dataTransfer = (data: Record<string, string>) => ({
      types: Object.keys(data),
      getData: (type: string) => data[type] ?? '',
      dropEffect: 'none',
    });
    const over = fireEvent.dragOver(canvas, {
      dataTransfer: dataTransfer({[NODE_DRAG_MIME]: 'math/add'}),
    });
    expect(over).toBe(false); // preventDefault: 놓을 수 있다
    // jsdom 의 DragEvent 에는 좌표 · 수정 키가 없어 붙여 준다.
    const drop = (
      p: {clientX: number; clientY: number},
      data: Record<string, string>,
      altKey = false
    ) => {
      const event = createEvent.drop(canvas, {dataTransfer: dataTransfer(data)});
      Object.defineProperties(event, {
        clientX: {value: p.clientX},
        clientY: {value: p.clientY},
        altKey: {value: altKey},
      });
      fireEvent(canvas, event);
    };
    drop(at(600, 300), {[NODE_DRAG_MIME]: 'math/add'});
    drop(at(600, 400), {[VARIABLE_DRAG_MIME]: 'v1'});
    drop(at(600, 500), {[VARIABLE_DRAG_MIME]: 'v1'}, true);
    drop(at(600, 600), {[NODE_DRAG_MIME]: 'no/such-node'});
    expect(
      last()
        ?.graphs[0].nodes.slice(4)
        .map(n => [n.kind, n.position, n.data.values])
    ).toEqual([
      ['math/add', {x: 600, y: 300}, {}],
      ['var/get', {x: 600, y: 400}, {variableId: 'v1'}],
      ['var/set', {x: 600, y: 500}, {variableId: 'v1'}],
    ]);
  });

  it('only selects and copies when read-only', async () => {
    const {canvas, drag, click, selected, onDocumentChange} = await setup({
      readOnly: true,
    });
    click(at(50, 10));
    expect(selected()).toEqual(['start']);
    drag(at(50, 10), at(200, 200));
    drag(START_EXEC, PRINT_EXEC);
    fireEvent.keyDown(canvas, {key: 'Delete'});
    expect(onDocumentChange).not.toHaveBeenCalled();
    expect(
      screen.getByTestId('graph-canvas').closest('[data-read-only]')
    ).not.toBeNull();
  });
});
