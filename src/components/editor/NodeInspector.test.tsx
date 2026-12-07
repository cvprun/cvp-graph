import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import NodeInspector from '@/components/editor/NodeInspector';
import {useGraphEditor} from '@/store/graph-editor';

function selectAddNode(values: Record<string, unknown> = {a: 2, b: 3}) {
  useGraphEditor.setState({
    nodes: [
      {
        id: 'n1',
        type: 'blueprint',
        position: {x: 0, y: 0},
        selected: true,
        data: {kind: 'math/add', values, label: 'My Add'},
      },
    ],
    edges: [],
  });
}

beforeEach(() => {
  useGraphEditor.getState().reset();
});

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('NodeInspector', () => {
  it('shows an empty state when nothing is selected', () => {
    render(<NodeInspector />);
    expect(screen.getByText(/select a node/i)).toBeInTheDocument();
  });

  it('renders selected node details', () => {
    selectAddNode();
    render(<NodeInspector />);
    expect(screen.getByText('math/add')).toBeInTheDocument();
    expect(screen.getByText('Math')).toBeInTheDocument();
    expect(screen.getByDisplayValue('My Add')).toBeInTheDocument();
  });

  it('edits a numeric input value', async () => {
    const user = userEvent.setup();
    selectAddNode();
    render(<NodeInspector />);
    const input = screen.getByLabelText('A');
    await user.clear(input);
    await user.type(input, '10');
    await user.tab();
    expect(useGraphEditor.getState().nodes[0].data.values.a).toBe(10);
  });

  it('keeps the other input values untouched', async () => {
    const user = userEvent.setup();
    selectAddNode();
    render(<NodeInspector />);
    const input = screen.getByLabelText('A');
    await user.clear(input);
    await user.type(input, '10');
    await user.tab();
    expect(useGraphEditor.getState().nodes[0].data.values.b).toBe(3);
  });

  it('truncates the value for an integer port', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      nodes: [
        {
          id: 'n1',
          type: 'blueprint',
          position: {x: 0, y: 0},
          selected: true,
          data: {kind: 'flow/for-loop', values: {first: 0, last: 3}},
        },
      ],
      edges: [],
    });
    render(<NodeInspector />);
    const input = screen.getByLabelText('Last');
    await user.clear(input);
    await user.type(input, '7.9');
    await user.tab();
    expect(useGraphEditor.getState().nodes[0].data.values.last).toBe(7);
  });

  it('edits a string input value', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      nodes: [
        {
          id: 'n1',
          type: 'pure',
          position: {x: 0, y: 0},
          selected: true,
          data: {kind: 'string/concat', values: {a: '', b: ''}},
        },
      ],
      edges: [],
    });
    render(<NodeInspector />);
    await user.type(screen.getByLabelText('A'), 'hello');
    await user.tab();
    expect(useGraphEditor.getState().nodes[0].data.values.a).toBe('hello');
  });

  it('shows a connected input as read-only', () => {
    selectAddNode();
    useGraphEditor.setState({
      edges: [
        {
          id: 'e1',
          source: 'other',
          sourceHandle: 'result',
          target: 'n1',
          targetHandle: 'a',
        },
      ],
    });
    render(<NodeInspector />);
    expect(screen.getByText(/connected/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('A')).not.toBeInTheDocument();
    expect(screen.getByLabelText('B')).toBeInTheDocument();
  });

  it('does not offer an editor for exec pins', () => {
    useGraphEditor.setState({
      nodes: [
        {
          id: 'n1',
          type: 'blueprint',
          position: {x: 0, y: 0},
          selected: true,
          data: {kind: 'flow/branch', values: {}},
        },
      ],
      edges: [],
    });
    render(<NodeInspector />);
    // 라벨 필드 하나만 텍스트 입력이고, exec 핀은 행 자체가 없다.
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByLabelText('Condition')).toHaveAttribute('type', 'checkbox');
  });

  it('shows an unsupported port type as a read-only value', () => {
    useGraphEditor.setState({
      nodes: [
        {
          id: 'n1',
          type: 'blueprint',
          position: {x: 0, y: 0},
          selected: true,
          data: {kind: 'debug/print', values: {message: 'hi'}},
        },
      ],
      edges: [],
    });
    render(<NodeInspector />);
    expect(screen.getByText('hi')).toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  });
});
