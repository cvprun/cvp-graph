import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import NodeVariableSelect from '@/components/nodes/NodeVariableSelect';
import {useGraphEditor} from '@/store/graph-editor';

function seed(variableId?: string) {
  useGraphEditor.setState({
    nodes: [
      {
        id: 'n1',
        type: 'pure',
        position: {x: 0, y: 0},
        data: {
          kind: 'var/get',
          values: variableId ? {variableId} : {},
        },
      },
    ],
    variables: [
      {id: 'v1', name: 'count', type: 'integer', value: 1},
      {id: 'v2', name: 'title', type: 'string', value: 'hello'},
    ],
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

describe('NodeVariableSelect', () => {
  it('lists every variable', () => {
    seed();
    render(<NodeVariableSelect nodeId="n1" variableId={undefined} />);
    expect(screen.getByRole('option', {name: 'count'})).toBeInTheDocument();
    expect(screen.getByRole('option', {name: 'title'})).toBeInTheDocument();
  });

  it('stores the picked variable on the node', async () => {
    const user = userEvent.setup();
    seed();
    render(<NodeVariableSelect nodeId="n1" variableId={undefined} />);
    await user.selectOptions(screen.getByRole('combobox'), 'v2');
    expect(useGraphEditor.getState().nodes[0].data.values.variableId).toBe('v2');
  });

  it('clears the selection when the placeholder is picked', async () => {
    const user = userEvent.setup();
    seed('v1');
    render(<NodeVariableSelect nodeId="n1" variableId="v1" />);
    await user.selectOptions(screen.getByRole('combobox'), '');
    expect(useGraphEditor.getState().nodes[0].data.values).not.toHaveProperty(
      'variableId'
    );
  });

  it('shows the variable type next to the selector', () => {
    seed('v1');
    render(<NodeVariableSelect nodeId="n1" variableId="v1" />);
    expect(screen.getByText('integer')).toBeInTheDocument();
  });

  it('warns when the referenced variable was deleted', () => {
    seed('gone');
    render(<NodeVariableSelect nodeId="n1" variableId="gone" />);
    expect(screen.getByTestId('variable-missing')).toBeInTheDocument();
  });
});
