import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import NodeEventName from '@/components/nodes/NodeEventName';
import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintNode} from '@/types/graph';

function node(id: string, kind: string, values: Record<string, unknown> = {}) {
  return {
    id,
    type: 'blueprint',
    position: {x: 0, y: 0},
    data: {kind, values},
  } as BlueprintNode;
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

describe('NodeEventName in define mode', () => {
  it('names the custom event', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({nodes: [node('n1', 'event/custom')]});
    render(<NodeEventName nodeId="n1" mode="define" eventName={undefined} />);

    await user.type(screen.getByLabelText('Event name'), 'greet');
    await user.tab();

    expect(useGraphEditor.getState().nodes[0].data.values.eventName).toBe('greet');
  });

  it('clears the name when emptied', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      nodes: [node('n1', 'event/custom', {eventName: 'greet'})],
    });
    render(<NodeEventName nodeId="n1" mode="define" eventName="greet" />);

    await user.clear(screen.getByLabelText('Event name'));
    await user.tab();

    expect(useGraphEditor.getState().nodes[0].data.values).not.toHaveProperty(
      'eventName'
    );
  });
});

describe('NodeEventName in call mode', () => {
  it('lists the named custom events in the graph', () => {
    useGraphEditor.setState({
      nodes: [
        node('c1', 'event/custom', {eventName: 'greet'}),
        node('c2', 'event/custom', {eventName: 'finish'}),
        node('c3', 'event/custom'),
        node('n1', 'event/call'),
      ],
    });
    render(<NodeEventName nodeId="n1" mode="call" eventName={undefined} />);

    expect(screen.getByRole('option', {name: 'greet'})).toBeInTheDocument();
    expect(screen.getByRole('option', {name: 'finish'})).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('stores the picked event', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      nodes: [
        node('c1', 'event/custom', {eventName: 'greet'}),
        node('n1', 'event/call'),
      ],
    });
    render(<NodeEventName nodeId="n1" mode="call" eventName={undefined} />);

    await user.selectOptions(screen.getByLabelText('Select event'), 'greet');

    expect(useGraphEditor.getState().nodes[1].data.values.eventName).toBe('greet');
  });

  it('warns when the referenced event is gone', () => {
    useGraphEditor.setState({
      nodes: [node('n1', 'event/call', {eventName: 'greet'})],
    });
    render(<NodeEventName nodeId="n1" mode="call" eventName="greet" />);

    expect(screen.getByTestId('event-missing')).toBeInTheDocument();
  });
});
