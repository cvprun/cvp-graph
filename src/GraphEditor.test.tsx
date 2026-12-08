import {act, render, screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import GraphEditor from '@/GraphEditor';
import {useGraphEditor} from '@/store/graph-editor';
import {defineNode, t} from '@/core/define-node';
import {baseNodes} from '@/nodes';
import {getNodeDef} from '@/nodes/registry';
import type {GraphDocumentBody, GraphDocumentV1} from '@/core/document';

/** 시작 이벤트 → 출력. */
function helloDocument(message = '안녕'): GraphDocumentV1 {
  return {
    version: 1,
    nodes: [
      {id: 'start', kind: 'event/on-start', position: {x: 0, y: 0}, data: {values: {}}},
      {
        id: 'print',
        kind: 'debug/print',
        position: {x: 280, y: 0},
        data: {values: {message}},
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
    variables: [{id: 'v1', name: 'count', type: 'integer', value: 3}],
    viewport: {x: 0, y: 0, zoom: 1},
  };
}

function nodeIds() {
  return useGraphEditor.getState().nodes.map(n => n.id);
}

beforeEach(() => {
  useGraphEditor.getState().reset();
});

const shout = defineNode({
  kind: 'acme/shout',
  label: 'Shout Loud',
  category: 'String',
  inputs: {text: t.string()},
  outputs: {result: t.string()},
  run: ({inputs}) => ({result: inputs.text.toUpperCase()}),
});
const CUSTOM_NODES = [...baseNodes, shout];

describe('GraphEditor', () => {
  it('shows custom nodes from the nodes prop and runs with the host', async () => {
    const meter = vi.fn();
    const host = {meter};
    const {rerender} = render(
      <GraphEditor
        graphKey="a"
        initialDocument={helloDocument()}
        nodes={CUSTOM_NODES}
        host={host}
      />
    );
    expect(screen.getByText('Shout Loud')).toBeInTheDocument();
    expect(getNodeDef('acme/shout')).toBe(shout);
    await act(() => useGraphEditor.getState().executeGraph());
    expect(meter).toHaveBeenCalledWith('debug/print', 1);

    rerender(<GraphEditor graphKey="a" initialDocument={helloDocument()} />);
    expect(getNodeDef('acme/shout')).toBeUndefined();
  });

  it('fills the editor with the initial document', () => {
    render(<GraphEditor graphKey="a" initialDocument={helloDocument()} />);
    expect(nodeIds()).toEqual(['start', 'print']);
    expect(useGraphEditor.getState().edges.map(e => e.id)).toEqual(['e1']);
    expect(useGraphEditor.getState().variables.map(v => v.name)).toEqual(['count']);
    expect(screen.getByTestId('editor-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('variables-panel')).toBeInTheDocument();
  });

  it('reads the document again and clears the undo history when graphKey changes', () => {
    const {rerender} = render(
      <GraphEditor graphKey="a" initialDocument={helloDocument()} />
    );
    act(() => useGraphEditor.getState().addNode('math/add', {x: 0, y: 200}));
    expect(useGraphEditor.temporal.getState().pastStates.length).toBeGreaterThan(0);

    // 같은 키의 새 문서로는 다시 채우지 않는다.
    rerender(<GraphEditor graphKey="a" initialDocument={helloDocument('바뀜')} />);
    expect(nodeIds()).toHaveLength(3);

    const next: GraphDocumentV1 = {
      ...helloDocument(),
      nodes: [helloDocument().nodes[0]],
    };
    next.edges = [];
    rerender(<GraphEditor graphKey="b" initialDocument={next} />);
    expect(nodeIds()).toEqual(['start']);
    expect(useGraphEditor.temporal.getState().pastStates).toEqual([]);
  });

  it('calls onDocumentChange with the normalized document after an edit', () => {
    const onDocumentChange = vi.fn();
    render(
      <GraphEditor
        graphKey="a"
        initialDocument={helloDocument()}
        onDocumentChange={onDocumentChange}
      />
    );
    expect(onDocumentChange).not.toHaveBeenCalled();

    act(() => useGraphEditor.getState().addNode('math/add', {x: 0, y: 200}));

    expect(onDocumentChange).toHaveBeenCalledTimes(1);
    const document = onDocumentChange.mock.calls[0][0] as GraphDocumentBody;
    // 버전 1 로 받은 문서도 버전 2 로 내보낸다.
    expect(document.version).toBe(2);
    expect(document.graphs.map(g => g.id)).toEqual(['main']);
    expect(document.graphs[0].nodes.map(n => n.kind)).toEqual([
      'event/on-start',
      'debug/print',
      'math/add',
    ]);
    expect(document.graphs[0].edges).toHaveLength(1);
    expect(document.variables).toHaveLength(1);
  });

  it('does not call onDocumentChange for selection and measuring', () => {
    const onDocumentChange = vi.fn();
    render(
      <GraphEditor
        graphKey="a"
        initialDocument={helloDocument()}
        onDocumentChange={onDocumentChange}
      />
    );
    act(() => {
      const {onNodesChange} = useGraphEditor.getState();
      onNodesChange([{type: 'select', id: 'print', selected: true}]);
      onNodesChange([
        {type: 'dimensions', id: 'print', dimensions: {width: 200, height: 80}},
      ]);
      useGraphEditor.getState().deselectAll();
    });
    expect(onDocumentChange).not.toHaveBeenCalled();
  });

  it('disables editing but not running when readOnly', () => {
    render(<GraphEditor graphKey="a" initialDocument={helloDocument()} readOnly />);
    expect(screen.getByRole('status')).toHaveTextContent('보기 전용입니다');
    expect(screen.getByRole('button', {name: '변수 추가'})).toBeDisabled();
    expect(screen.getByRole('button', {name: '자동 정렬'})).toBeDisabled();
    expect(screen.getByRole('textbox', {name: '변수 이름: count'})).toBeDisabled();
    expect(screen.getByRole('button', {name: '그래프 실행'})).toBeEnabled();
  });

  it('keeps editing enabled by default', () => {
    render(<GraphEditor graphKey="a" initialDocument={helloDocument()} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: '변수 추가'})).toBeEnabled();
    expect(screen.getByRole('button', {name: '자동 정렬'})).toBeEnabled();
  });

  it('draws toolbarEnd at the end of the toolbar', () => {
    render(
      <GraphEditor
        graphKey="a"
        initialDocument={helloDocument()}
        toolbarEnd={<button type="button">저장</button>}
      />
    );
    expect(screen.getByRole('button', {name: '저장'})).toBeInTheDocument();
  });
});
