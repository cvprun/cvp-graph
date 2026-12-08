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
          id: 'print',
          kind: 'debug/print',
          position: {x: 400, y: 0},
          data: {values: {message: 'hello'}},
        },
        {
          id: 'custom',
          kind: 'event/custom',
          position: {x: 0, y: 300},
          data: {values: {eventName: 'tick'}},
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
    {id: 'fn_body', viewport: {x: 0, y: 0, zoom: 1}, nodes: [], edges: []},
  ],
  functions: [
    {
      id: 'fn_1',
      name: 'double',
      description: '',
      inputs: [],
      outputs: [],
      pure: false,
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

async function setup(doc: GraphDocument = DOC, props: {readOnly?: boolean} = {}) {
  const onDocumentChange = vi.fn<(doc: GraphDocument) => void>();
  const saved = new Map<string, string>();
  const layoutStorage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  };
  render(
    <GraphEditorNext
      graphKey="g"
      initialDocument={doc}
      onDocumentChange={onDocumentChange}
      layoutStorage={layoutStorage}
      toolbarEnd={<span>saved</span>}
      {...props}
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
  return {canvas, last, click, saved};
}

describe('editor shell', () => {
  it('runs the graph from the toolbar and shows the log', async () => {
    await setup();
    expect(screen.getByText('saved')).toBeInTheDocument();
    // 진입점은 이름 있는 커스텀 이벤트다.
    expect(screen.getByRole('combobox', {name: '실행 진입점'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: '그래프 실행'}));
    await waitFor(() =>
      expect(
        within(screen.getByTestId('bottom-panel')).getByText('hello')
      ).toBeInTheDocument()
    );
    expect(screen.getByRole('button', {name: '그래프 실행'})).toBeEnabled();
  });

  it('opens function graphs as tabs from the outline and closes them', async () => {
    await setup();
    fireEvent.click(
      document.querySelector('[data-outline-graph="fn_body"]') as Element
    );
    expect(screen.getByRole('tab', {name: 'double'})).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('노드 0');
    fireEvent.click(screen.getByRole('tab', {name: '이벤트 그래프'}));
    expect(screen.getByTestId('status-bar')).toHaveTextContent('노드 3');
    fireEvent.click(screen.getByRole('button', {name: 'double 닫기'}));
    expect(screen.queryByRole('tab', {name: 'double'})).toBeNull();
  });

  it('adds, edits and removes variables in the outline', async () => {
    const {last} = await setup();
    fireEvent.click(screen.getByRole('button', {name: '변수 추가'}));
    expect(last()?.variables).toMatchObject([{name: 'var1', type: 'float', value: 0}]);
    fireEvent.change(screen.getByRole('textbox', {name: '변수 이름: var1'}), {
      target: {value: 'count'},
    });
    expect(last()?.variables[0].name).toBe('count');
    fireEvent.click(screen.getByRole('button', {name: '변수 삭제: count'}));
    expect(last()?.variables).toEqual([]);
  });

  it('edits the selected node in the inspector', async () => {
    const {click, last} = await setup();
    click(at(450, 10));
    const inspector = screen.getByTestId('node-inspector');
    expect(inspector).toHaveTextContent('debug/print');
    fireEvent.change(within(inspector).getByRole('textbox', {name: '라벨'}), {
      target: {value: 'Say'},
    });
    const print = () => last()?.graphs[0].nodes.find(n => n.id === 'print');
    expect(print()?.data.label).toBe('Say');
    fireEvent.click(within(inspector).getByRole('checkbox', {name: '건너뛰기'}));
    expect(print()?.data.skipped).toBe(true);
    click(at(50, 10), {shiftKey: true});
    expect(inspector).toHaveTextContent('노드 2개를 골랐습니다.');
    expect(screen.getByTestId('status-bar')).toHaveTextContent('고름 2');
  });

  it('lists problems and goes to the node', async () => {
    const doc = structuredClone(DOC);
    doc.graphs[0].nodes.push({
      id: 'ghost',
      kind: 'no/such-node',
      position: {x: 600, y: 300},
      data: {values: {}},
    });
    await setup(doc);
    fireEvent.click(screen.getByRole('tab', {name: /문제/}));
    const problem = document.querySelector(
      '[data-issue="unknown-node"]'
    ) as HTMLElement;
    expect(problem).toHaveTextContent('no/such-node');
    fireEvent.click(problem);
    expect(screen.getByTestId('status-bar')).toHaveTextContent('고름 1');
  });

  it('runs commands and adds nodes from the command palette', async () => {
    const {canvas, last} = await setup();
    fireEvent.keyDown(canvas, {key: 'k', ctrlKey: true});
    const input = screen.getByRole('textbox', {name: '명령이나 노드를 찾습니다'});
    expect(document.querySelector('[data-palette-item="layout"]')).not.toBeNull();
    fireEvent.change(input, {target: {value: '문자열 길이'}});
    fireEvent.keyDown(input, {key: 'Enter'});
    expect(screen.queryByTestId('command-palette')).toBeNull();
    expect(last()?.graphs[0].nodes.at(-1)?.kind).toBe('string/length');

    fireEvent.click(screen.getByRole('button', {name: '명령 팔레트 열기'}));
    fireEvent.click(document.querySelector('[data-palette-item="undo"]') as Element);
    expect(last()?.graphs[0].nodes).toHaveLength(3);
  });

  it('adds bookmarks and jumps to them, and remembers the minimap', async () => {
    const {last, saved} = await setup();
    fireEvent.click(screen.getByRole('button', {name: '책갈피'}));
    expect(screen.getByTestId('bookmarks')).toHaveTextContent(
      '아직 책갈피가 없습니다.'
    );
    fireEvent.click(screen.getByRole('button', {name: '책갈피 더하기'}));
    const mark = last()?.graphs[0].nodes.at(-1);
    expect(mark).toMatchObject({kind: 'util/bookmark', data: {label: '책갈피 1'}});
    fireEvent.click(screen.getByRole('button', {name: '책갈피'}));
    fireEvent.click(document.querySelector(`[data-bookmark="${mark?.id}"]`) as Element);
    expect(screen.getByTestId('status-bar')).toHaveTextContent('고름 1');

    expect(screen.getByTestId('minimap')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: '미니맵'}));
    expect(screen.queryByTestId('minimap')).toBeNull();
    expect(saved.get('cvp-graph-shell-minimap')).toBe('0');
    fireEvent.click(screen.getByRole('button', {name: '확대'}));
    expect(screen.getByTestId('status-bar')).toHaveTextContent('확대 125%');
  });

  it('lays out the graph in one undo step', async () => {
    const {canvas, last} = await setup();
    fireEvent.click(screen.getByRole('button', {name: '자동 정렬'}));
    await waitFor(() => expect(last()).toBeDefined());
    expect(last()?.graphs[0].nodes.map(n => n.position)).not.toEqual(
      DOC.graphs[0].nodes.map(n => n.position)
    );
    fireEvent.keyDown(canvas, {key: 'z', ctrlKey: true});
    expect(last()?.graphs[0].nodes.map(n => n.position)).toEqual(
      DOC.graphs[0].nodes.map(n => n.position)
    );
  });

  it('keeps panels read-only but still runs', async () => {
    await setup(DOC, {readOnly: true});
    expect(screen.getByRole('button', {name: '변수 추가'})).toBeDisabled();
    expect(screen.getByRole('button', {name: '자동 정렬'})).toBeDisabled();
    expect(screen.getByRole('button', {name: '그래프 실행'})).toBeEnabled();
  });
});
