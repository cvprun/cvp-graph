import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import NodeOptionSelects from '@/components/nodes/NodeOptionSelects';
import type {NodeOptionDef} from '@/core/schema';
import {useGraphEditor} from '@/store/graph-editor';

const OPTIONS: NodeOptionDef[] = [
  {
    id: 'op',
    label: 'Operation',
    default: 'truthy',
    choices: [
      {value: 'truthy', label: 'is truthy'},
      {value: 'greater', label: '>'},
    ],
  },
];

function seedNode(values: Record<string, unknown> = {}) {
  useGraphEditor.setState({
    nodes: [
      {
        id: 'n1',
        type: 'pure',
        position: {x: 0, y: 0},
        data: {kind: 'array/filter', values},
      },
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

describe('NodeOptionSelects', () => {
  it('shows the definition default when nothing is stored', () => {
    seedNode();
    render(<NodeOptionSelects nodeId="n1" options={OPTIONS} values={{}} />);
    expect(screen.getByLabelText('Operation')).toHaveValue('truthy');
  });

  it('shows the stored value', () => {
    seedNode({op: 'greater'});
    render(
      <NodeOptionSelects nodeId="n1" options={OPTIONS} values={{op: 'greater'}} />
    );
    expect(screen.getByLabelText('Operation')).toHaveValue('greater');
  });

  it('writes the picked choice onto the node', async () => {
    const user = userEvent.setup();
    seedNode();
    render(<NodeOptionSelects nodeId="n1" options={OPTIONS} values={{}} />);

    await user.selectOptions(screen.getByLabelText('Operation'), 'greater');

    expect(useGraphEditor.getState().nodes[0].data.values.op).toBe('greater');
  });

  it('keeps the other values on the node', async () => {
    const user = userEvent.setup();
    seedNode({array: [1, 2]});
    render(
      <NodeOptionSelects nodeId="n1" options={OPTIONS} values={{array: [1, 2]}} />
    );

    await user.selectOptions(screen.getByLabelText('Operation'), 'greater');

    expect(useGraphEditor.getState().nodes[0].data.values.array).toEqual([1, 2]);
  });
});
