import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import EditorToolbar from '@/components/editor/EditorToolbar';
import {useGraphEditor} from '@/store/graph-editor';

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

describe('EditorToolbar', () => {
  it('run button invokes executeGraph', async () => {
    const user = userEvent.setup();
    const spy = vi.fn(async () => {});
    useGraphEditor.setState({executeGraph: spy});
    render(<EditorToolbar />);
    await user.click(screen.getByRole('button', {name: /run graph/i}));
    expect(spy).toHaveBeenCalled();
  });

  it('disables run while executing and enables stop', () => {
    useGraphEditor.setState({isExecuting: true});
    render(<EditorToolbar />);
    expect(screen.getByRole('button', {name: /run graph/i})).toBeDisabled();
    expect(screen.getByRole('button', {name: /stop execution/i})).not.toBeDisabled();
  });

  it('stop button invokes stopExecution', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    useGraphEditor.setState({isExecuting: true, stopExecution: spy});
    render(<EditorToolbar />);
    await user.click(screen.getByRole('button', {name: /stop execution/i}));
    expect(spy).toHaveBeenCalled();
  });

  it('layout button invokes applyAutoLayout', async () => {
    const user = userEvent.setup();
    const spy = vi.fn(async () => {});
    useGraphEditor.setState({applyAutoLayout: spy});
    render(<EditorToolbar />);
    await user.click(screen.getByRole('button', {name: /auto layout/i}));
    expect(spy).toHaveBeenCalled();
  });
});

describe('EditorToolbar entry point', () => {
  function customEvent(id: string, eventName?: string) {
    return {
      id,
      type: 'event',
      position: {x: 0, y: 0},
      data: {kind: 'event/custom', values: eventName ? {eventName} : {}},
    } as never;
  }

  it('hides the picker when the graph has no custom events', () => {
    render(<EditorToolbar />);
    expect(screen.queryByLabelText('Entry point')).not.toBeInTheDocument();
  });

  it('lists only named custom events', () => {
    useGraphEditor.setState({
      nodes: [customEvent('c1', 'greet'), customEvent('c2')],
    });
    render(<EditorToolbar />);
    expect(screen.getByRole('option', {name: 'greet'})).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('runs every On Start by default', async () => {
    const user = userEvent.setup();
    const executeGraph = vi.fn().mockResolvedValue(undefined);
    useGraphEditor.setState({nodes: [customEvent('c1', 'greet')], executeGraph});

    render(<EditorToolbar />);
    await user.click(screen.getByRole('button', {name: 'Run graph'}));

    expect(executeGraph).toHaveBeenCalledWith(undefined);
  });

  it('runs the chosen custom event alone', async () => {
    const user = userEvent.setup();
    const executeGraph = vi.fn().mockResolvedValue(undefined);
    useGraphEditor.setState({nodes: [customEvent('c1', 'greet')], executeGraph});

    render(<EditorToolbar />);
    await user.selectOptions(screen.getByLabelText('Entry point'), 'c1');
    await user.click(screen.getByRole('button', {name: 'Run graph'}));

    expect(executeGraph).toHaveBeenCalledWith('c1');
  });
});
