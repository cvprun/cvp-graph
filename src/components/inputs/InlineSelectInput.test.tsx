import {useState} from 'react';

import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';

const OPTIONS = [
  {value: 'a', label: 'Alpha'},
  {value: 'b', label: 'Beta'},
];

function Wrapper({
  initial,
  onChange,
  disabled,
  placeholder,
}: {
  initial: string | undefined;
  onChange?: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <InlineSelectInput
      value={value}
      onChange={next => {
        setValue(next);
        onChange?.(next);
      }}
      options={OPTIONS}
      disabled={disabled}
      placeholder={placeholder}
      ariaLabel="pick one"
    />
  );
}

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('InlineSelectInput', () => {
  it('renders every option', () => {
    render(<Wrapper initial="a" />);
    expect(screen.getByRole('option', {name: 'Alpha'})).toBeInTheDocument();
    expect(screen.getByRole('option', {name: 'Beta'})).toBeInTheDocument();
  });

  it('selects the current value', () => {
    render(<Wrapper initial="b" />);
    expect(screen.getByRole('combobox')).toHaveValue('b');
  });

  it('commits the picked option', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial="a" onChange={onChange} />);
    await user.selectOptions(screen.getByRole('combobox'), 'b');
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('falls back to a blank option when the value is unknown', () => {
    render(<Wrapper initial="missing" />);
    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('renders the placeholder option', () => {
    render(<Wrapper initial={undefined} placeholder="choose..." />);
    expect(screen.getByRole('option', {name: 'choose...'})).toBeInTheDocument();
  });

  it('is disabled when disabled prop is true', () => {
    render(<Wrapper initial="a" disabled />);
    expect(screen.getByRole('combobox')).toBeDisabled();
  });

  it('exposes the aria label', () => {
    render(<Wrapper initial="a" />);
    expect(screen.getByLabelText('pick one')).toBeInTheDocument();
  });
});
