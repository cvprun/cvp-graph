import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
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
        {id: 'add', kind: 'math/add', position: {x: 0, y: 300}, data: {values: {}}},
        {
          id: 'call',
          kind: 'fn/call',
          position: {x: 400, y: 300},
          data: {values: {functionId: 'fn_1'}},
        },
      ],
      edges: [
        {
          id: 'e2',
          source: 'add',
          sourceHandle: 'result',
          target: 'call',
          targetHandle: 'in0',
          portType: 'float',
        },
      ],
    },
    {
      id: 'fn_body',
      viewport: {x: 100, y: 100, zoom: 1},
      nodes: [
        {id: 'entry', kind: 'fn/entry', position: {x: 0, y: 0}, data: {values: {}}},
        {id: 'ret', kind: 'fn/return', position: {x: 400, y: 0}, data: {values: {}}},
      ],
      edges: [
        {
          id: 'b1',
          source: 'entry',
          sourceHandle: 'in0',
          target: 'ret',
          targetHandle: 'out0',
          portType: 'float',
        },
      ],
    },
  ],
  functions: [
    {
      id: 'fn_1',
      name: 'double',
      description: '',
      inputs: [{id: 'in0', name: 'x', type: 'float', default: 0}],
      outputs: [{id: 'out0', name: 'y', type: 'float'}],
      pure: true,
      graph: 'fn_body',
      variables: [],
    },
  ],
  variables: [],
};

const at = (x: number, y: number) => ({clientX: x + 100, clientY: y + 100});

beforeEach(() => {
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
afterEach(() => vi.restoreAllMocks());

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
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  const canvas = screen.getByTestId('graph-canvas-next');
  const last = () => onDocumentChange.mock.lastCall?.[0];
  const click = (p: {clientX: number; clientY: number}, extra = {}) => {
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 1, ...p, ...extra});
    fireEvent.pointerUp(canvas, {pointerId: 1, ...p});
  };
  const openFunction = () =>
    fireEvent.click(
      document.querySelector('[data-outline-graph="fn_body"]') as Element
    );
  return {canvas, last, click, openFunction};
}

describe('function screen', () => {
  it('creates a function from the outline and opens it', async () => {
    const {last} = await setup();
    fireEvent.click(screen.getByRole('button', {name: '새 함수'}));
    const created = last()?.functions.at(-1);
    expect(created).toMatchObject({name: '새함수', pure: false});
    expect(screen.getByRole('tab', {name: '새함수'})).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByTestId('function-panel')).toHaveTextContent('새함수');
  });

  it('edits the signature and reports wires the change removed', async () => {
    const {last, openFunction} = await setup();
    openFunction();
    const panel = screen.getByTestId('function-panel');
    fireEvent.change(within(panel).getByRole('textbox', {name: '이름'}), {
      target: {value: 'twice'},
    });
    expect(last()?.functions[0].name).toBe('twice');
    fireEvent.click(within(panel).getByRole('button', {name: '출력 더하기'}));
    expect(last()?.functions[0].outputs.map(p => p.id)).toEqual(['out0', 'out1']);
    fireEvent.click(within(panel).getByRole('button', {name: 'out2 아래로'}));
    fireEvent.click(within(panel).getByRole('button', {name: 'y 아래로'}));
    expect(last()?.functions[0].outputs.map(p => p.id)).toEqual(['out1', 'out0']);

    // 입력 x 를 지우면 바깥의 add → call.x 선이 끊긴다.
    fireEvent.click(within(panel).getByRole('button', {name: 'x 지우기'}));
    expect(last()?.graphs[0].edges).toEqual([]);
    expect(screen.getByRole('tab', {name: /문제/})).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await waitFor(() =>
      expect(document.querySelector('[data-issue="edge-detached"]')).toHaveTextContent(
        'math/add.result → fn/call.in0'
      )
    );
    // 그래프를 바꾸면 캔버스를 새로 그린다.
    fireEvent.keyDown(screen.getByTestId('graph-canvas-next'), {
      key: 'z',
      ctrlKey: true,
    });
    expect(last()?.graphs[0].edges).toHaveLength(1);
    await waitFor(() =>
      expect(document.querySelector('[data-issue="edge-detached"]')).toBeNull()
    );
  });

  it('shows what the editor found and where the function is used', async () => {
    await setup();
    fireEvent.click(
      document.querySelector('[data-outline-graph="fn_body"]') as Element
    );
    const info = screen.getByTestId('function-info');
    expect(within(info).getByText('아니오')).toHaveAttribute('data-info', 'async');
    expect(info.querySelector('[data-info="thread"]')).toHaveTextContent(
      '보낼 수 있음'
    );
    expect(info.querySelector('[data-info="runtime"]')).toHaveTextContent('어디서나');
    const usages = screen.getByTestId('function-usages');
    fireEvent.click(within(usages).getByRole('button', {name: '이벤트 그래프 · call'}));
    expect(screen.getByRole('tab', {name: '이벤트 그래프'})).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('고름 1');
  });

  it('adds local variables, duplicates and deletes the function', async () => {
    const {last, openFunction} = await setup();
    openFunction();
    const panel = screen.getByTestId('function-panel');
    fireEvent.click(within(panel).getByRole('button', {name: '변수 추가'}));
    expect(last()?.functions[0].variables).toMatchObject([
      {name: 'var1', type: 'float'},
    ]);
    fireEvent.click(within(panel).getByRole('button', {name: '함수 복제'}));
    expect(last()?.functions.map(f => f.name)).toEqual(['double', 'double_copy']);
    expect(screen.getByRole('tab', {name: 'double_copy'})).toHaveAttribute(
      'aria-selected',
      'true'
    );
    fireEvent.click(
      within(screen.getByTestId('function-panel')).getByRole('button', {
        name: '함수 지우기',
      })
    );
    expect(last()?.functions.map(f => f.name)).toEqual(['double']);
    expect(screen.queryByRole('tab', {name: 'double_copy'})).toBeNull();
    expect(screen.getByRole('tab', {name: '이벤트 그래프'})).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('enters a function by double-clicking its call node', async () => {
    const {canvas} = await setup();
    fireEvent.doubleClick(canvas, at(450, 310));
    expect(screen.getByRole('tab', {name: 'double'})).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('collapses the selection into a function, undoes it, and explains failures', async () => {
    const {canvas, last, click} = await setup();
    click(at(50, 310));
    fireEvent.keyDown(canvas, {key: 'k', ctrlKey: true});
    fireEvent.click(
      document.querySelector('[data-palette-item="extract-function"]') as Element
    );
    const doc = last();
    expect(doc?.functions.map(f => f.name)).toEqual(['double', '묶은함수']);
    const main = doc?.graphs[0];
    expect(main?.nodes.some(n => n.id === 'add')).toBe(false);
    expect(main?.nodes.filter(n => n.kind === 'fn/call')).toHaveLength(2);
    fireEvent.keyDown(canvas, {key: 'z', ctrlKey: true});
    expect(last()?.functions).toHaveLength(1);

    click(at(50, 10));
    fireEvent.contextMenu(canvas, at(50, 10));
    fireEvent.click(screen.getByRole('menuitem', {name: /함수로 묶기/}));
    expect(
      screen.getByText(/이벤트 노드는 함수에 넣을 수 없습니다/)
    ).toBeInTheDocument();
    expect(last()?.functions).toHaveLength(1);
  });
});
