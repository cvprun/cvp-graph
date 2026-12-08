import {useEffect, useState} from 'react';

import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import type {GraphVariable} from '@/core/document';
import {nextVariableName} from '@/core/variables';
import {VARIABLE_DRAG_MIME} from '@/editor/canvas-dnd';
import {VariablesList} from '@/editor/shell/VariablesList';

/** 변수 목록을 상태와 함께 그린다. 바뀐 목록은 `onChange` 로 알린다. */
function VariablesPanel({
  initial = [],
  onChange,
}: {
  initial?: GraphVariable[];
  onChange?(variables: GraphVariable[]): void;
}) {
  const [variables, setVariables] = useState(initial);
  useEffect(() => onChange?.(variables), [variables, onChange]);
  return (
    <VariablesList
      variables={variables}
      onAdd={() =>
        setVariables(v => [
          ...v,
          {id: `v${v.length + 1}`, name: nextVariableName(v), type: 'float', value: 0},
        ])
      }
      onUpdate={(id, patch) =>
        setVariables(v => v.map(x => (x.id === id ? {...x, ...patch} : x)))
      }
      onRemove={id => setVariables(v => v.filter(x => x.id !== id))}
    />
  );
}

const onChange = vi.fn<(variables: GraphVariable[]) => void>();
const latest = () => onChange.mock.lastCall?.[0] ?? [];
beforeEach(() => onChange.mockReset());

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('VariablesList', () => {
  it('shows an empty state when there are no variables', () => {
    render(<VariablesPanel onChange={onChange} />);
    expect(screen.getByText(/no variables yet/i)).toBeInTheDocument();
  });

  it('adds a variable', async () => {
    const user = userEvent.setup();
    render(<VariablesPanel onChange={onChange} />);
    await user.click(screen.getByRole('button', {name: /add variable/i}));
    const variables = latest();
    expect(variables).toHaveLength(1);
    expect(variables[0].type).toBe('float');
    expect(screen.getByDisplayValue(variables[0].name)).toBeInTheDocument();
  });

  it('renames a variable', async () => {
    const user = userEvent.setup();
    render(
      <VariablesPanel
        initial={[{id: 'v1', name: 'count', type: 'integer', value: 1}]}
        onChange={onChange}
      />
    );
    const input = screen.getByDisplayValue('count');
    await user.clear(input);
    await user.type(input, 'total');
    expect(latest()[0].name).toBe('total');
  });

  it('resets the value to the default when the type changes', async () => {
    const user = userEvent.setup();
    render(
      <VariablesPanel
        initial={[{id: 'v1', name: 'count', type: 'integer', value: 7}]}
        onChange={onChange}
      />
    );
    await user.selectOptions(screen.getByLabelText(/variable type: count/i), 'string');
    const variable = latest()[0];
    expect(variable.type).toBe('string');
    expect(variable.value).toBe('');
  });

  it('edits a string value', async () => {
    const user = userEvent.setup();
    render(
      <VariablesPanel
        initial={[{id: 'v1', name: 'title', type: 'string', value: ''}]}
        onChange={onChange}
      />
    );
    await user.type(screen.getByLabelText(/variable default value: title/i), 'hi');
    expect(latest()[0].value).toBe('hi');
  });

  it('deletes a variable', async () => {
    const user = userEvent.setup();
    render(
      <VariablesPanel
        initial={[{id: 'v1', name: 'count', type: 'integer', value: 1}]}
        onChange={onChange}
      />
    );
    await user.click(screen.getByRole('button', {name: /delete variable: count/i}));
    expect(latest()).toHaveLength(0);
  });

  it('puts the variable id on the drag payload', () => {
    render(
      <VariablesPanel
        initial={[{id: 'v1', name: 'count', type: 'integer', value: 1}]}
        onChange={onChange}
      />
    );
    const setData = vi.fn();
    fireEvent.dragStart(screen.getByTestId('variable-grip-v1'), {
      dataTransfer: {setData, effectAllowed: 'none'},
    });
    expect(setData).toHaveBeenCalledWith(VARIABLE_DRAG_MIME, 'v1');
  });

  it('renders an editor only for supported value types', () => {
    render(
      <VariablesPanel
        initial={[{id: 'v1', name: 'payload', type: 'object', value: {}}]}
        onChange={onChange}
      />
    );
    expect(screen.getByText(/not editable here/i)).toBeInTheDocument();
  });
});
