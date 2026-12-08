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
        {
          id: 'len',
          kind: 'string/length',
          position: {x: 0, y: 300},
          data: {values: {value: 'abcd'}},
        },
        {
          id: 'print',
          kind: 'debug/print',
          position: {x: 400, y: 0},
          data: {values: {}},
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
        {
          id: 'e2',
          source: 'len',
          sourceHandle: 'result',
          target: 'print',
          targetHandle: 'message',
          portType: 'integer',
        },
      ],
    },
  ],
  functions: [],
  variables: [{id: 'v1', name: 'count', type: 'integer', value: 7}],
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

async function setup(
  doc: GraphDocument = DOC,
  host?: Parameters<typeof GraphEditorNext>[0]['host']
) {
  render(<GraphEditorNext graphKey="g" initialDocument={doc} host={host} />);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  const canvas = screen.getByTestId('graph-canvas-next');
  const click = (p: {clientX: number; clientY: number}, extra = {}) => {
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 1, ...p, ...extra});
    fireEvent.pointerUp(canvas, {pointerId: 1, ...p});
  };
  const node = (id: string) =>
    document.querySelector(`[data-node-id="${id}"]`) as HTMLElement;
  return {canvas, click, node};
}

describe('run and debug screen', () => {
  it('pauses at a breakpoint set with F9, shows the call stack and continues', async () => {
    const {canvas, click, node} = await setup();
    click(at(450, 10));
    fireEvent.keyDown(canvas, {key: 'F9'});
    expect(node('print').querySelector('[data-breakpoint]')).not.toBeNull();
    fireEvent.click(screen.getByRole('tab', {name: /중단점/}));
    expect(screen.getByTestId('breakpoint-list')).toHaveTextContent('debug/print');

    fireEvent.keyDown(canvas, {key: 'F5'});
    await waitFor(() => expect(node('print')).toHaveAttribute('data-paused'));
    expect(screen.getByRole('button', {name: '계속'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', {name: /호출 스택/}));
    expect(screen.getByTestId('call-stack')).toHaveTextContent('이벤트 그래프');

    fireEvent.click(screen.getByRole('button', {name: '계속'}));
    await waitFor(() =>
      expect(screen.getByRole('button', {name: '그래프 실행'})).toBeEnabled()
    );
    expect(node('print')).not.toHaveAttribute('data-paused');
    // 끝난 뒤 노드 위에 마지막 값이 붙는다.
    expect(node('len').querySelector('[data-value-badge]')).toHaveTextContent('4');
  });

  it('adds a watch with Alt + wire click and a variable watch', async () => {
    const {click} = await setup();
    // 값 선(len.result → print.message)의 가운데쯤.
    click(at(284, 204), {altKey: true});
    const list = screen.getByTestId('watch-list');
    expect(list).toHaveTextContent('string/length.result');
    expect(list).toHaveTextContent('아직 값이 없음');
    fireEvent.change(screen.getByRole('combobox', {name: '변수 조사식 더하기'}), {
      target: {value: 'v1'},
    });
    expect(list).toHaveTextContent('count');
    fireEvent.click(screen.getByRole('button', {name: '그래프 실행'}));
    await waitFor(() => expect(list).toHaveTextContent('4'));
    fireEvent.click(screen.getByRole('button', {name: 'count 조사식 지우기'}));
    expect(list).not.toHaveTextContent('count');
  });

  it('marks the failing node with the reason', async () => {
    const doc = structuredClone(DOC);
    doc.graphs[0].nodes.push({
      id: 'check',
      kind: 'debug/assert',
      position: {x: 400, y: 300},
      data: {values: {condition: false, message: 'bad value'}},
    });
    doc.graphs[0].edges.push({
      id: 'e3',
      source: 'print',
      sourceHandle: 'exec',
      target: 'check',
      targetHandle: 'exec',
      portType: 'exec',
    });
    const {node} = await setup(doc);
    fireEvent.click(screen.getByRole('button', {name: '그래프 실행'}));
    await waitFor(() => expect(node('check')).toHaveAttribute('data-error'));
    expect(within(node('check')).getByRole('alert')).toHaveTextContent('bad value');
  });

  it('warns before running when a server-only node has no server', async () => {
    const doc = structuredClone(DOC);
    doc.graphs[0].nodes.push({
      id: 'fetch',
      kind: 'net/http',
      position: {x: 700, y: 300},
      data: {values: {}},
    });
    await setup(doc);
    expect(screen.getByTestId('run-location')).toHaveTextContent('이 브라우저');
    fireEvent.click(screen.getByRole('button', {name: '그래프 실행'}));
    expect(
      screen.getByText(/실행할 수 없습니다/).closest('[role="alert"]')
    ).not.toBeNull();
    expect(screen.getByRole('tab', {name: /문제/})).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(document.querySelector('[data-issue="host-missing"]')).not.toBeNull();
  });
});
