import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import VariablesPanel from '@/components/editor/VariablesPanel';
import {VARIABLE_DRAG_MIME} from '@/lib/canvas-dnd';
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

describe('VariablesPanel', () => {
  it('shows an empty state when there are no variables', () => {
    render(<VariablesPanel />);
    expect(screen.getByText(/no variables yet/i)).toBeInTheDocument();
  });

  it('adds a variable', async () => {
    const user = userEvent.setup();
    render(<VariablesPanel />);
    await user.click(screen.getByRole('button', {name: /add variable/i}));
    const variables = useGraphEditor.getState().variables;
    expect(variables).toHaveLength(1);
    expect(variables[0].type).toBe('float');
    expect(screen.getByDisplayValue(variables[0].name)).toBeInTheDocument();
  });

  it('renames a variable', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      variables: [{id: 'v1', name: 'count', type: 'integer', value: 1}],
    });
    render(<VariablesPanel />);
    const input = screen.getByDisplayValue('count');
    await user.clear(input);
    await user.type(input, 'total');
    expect(useGraphEditor.getState().variables[0].name).toBe('total');
  });

  it('resets the value to the default when the type changes', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      variables: [{id: 'v1', name: 'count', type: 'integer', value: 7}],
    });
    render(<VariablesPanel />);
    await user.selectOptions(screen.getByLabelText(/variable type: count/i), 'string');
    const variable = useGraphEditor.getState().variables[0];
    expect(variable.type).toBe('string');
    expect(variable.value).toBe('');
  });

  it('edits a string value', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      variables: [{id: 'v1', name: 'title', type: 'string', value: ''}],
    });
    render(<VariablesPanel />);
    await user.type(screen.getByLabelText(/variable default value: title/i), 'hi');
    expect(useGraphEditor.getState().variables[0].value).toBe('hi');
  });

  it('deletes a variable', async () => {
    const user = userEvent.setup();
    useGraphEditor.setState({
      variables: [{id: 'v1', name: 'count', type: 'integer', value: 1}],
    });
    render(<VariablesPanel />);
    await user.click(screen.getByRole('button', {name: /delete variable: count/i}));
    expect(useGraphEditor.getState().variables).toHaveLength(0);
  });

  it('puts the variable id on the drag payload', () => {
    useGraphEditor.setState({
      variables: [{id: 'v1', name: 'count', type: 'integer', value: 1}],
    });
    render(<VariablesPanel />);
    const setData = vi.fn();
    fireEvent.dragStart(screen.getByTestId('variable-grip-v1'), {
      dataTransfer: {setData, effectAllowed: 'none'},
    });
    expect(setData).toHaveBeenCalledWith(VARIABLE_DRAG_MIME, 'v1');
  });

  it('renders an editor only for supported value types', () => {
    useGraphEditor.setState({
      variables: [{id: 'v1', name: 'payload', type: 'object', value: {}}],
    });
    render(<VariablesPanel />);
    expect(screen.getByText(/not editable here/i)).toBeInTheDocument();
  });
});
