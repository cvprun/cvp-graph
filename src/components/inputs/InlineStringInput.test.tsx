import {useState} from 'react';

import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import InlineStringInput from '@/components/inputs/InlineStringInput';

function Wrapper({
  initial,
  onChange,
  disabled,
  placeholder,
}: {
  initial: string | undefined;
  onChange: (v: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <InlineStringInput
      value={value}
      onChange={next => {
        setValue(next);
        onChange(next);
      }}
      disabled={disabled}
      placeholder={placeholder}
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

describe('InlineStringInput', () => {
  it('renders the current value', () => {
    render(<Wrapper initial="hello" onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toHaveValue('hello');
  });

  it('does not commit on every keystroke', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial="" onChange={onChange} />);
    const input = screen.getByRole('textbox');
    await user.type(input, 'abc');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('commits on blur', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial="" onChange={onChange} />);
    const input = screen.getByRole('textbox');
    await user.type(input, 'typed');
    await user.tab();
    expect(onChange).toHaveBeenCalledWith('typed');
  });

  it('commits on Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial="" onChange={onChange} />);
    const input = screen.getByRole('textbox');
    await user.type(input, 'press{Enter}');
    expect(onChange).toHaveBeenCalledWith('press');
  });

  it('renders the placeholder when empty', () => {
    render(<Wrapper initial={undefined} placeholder="type here" onChange={() => {}} />);
    expect(screen.getByPlaceholderText('type here')).toBeInTheDocument();
  });

  it('is disabled when disabled prop is true', () => {
    render(<Wrapper initial="x" onChange={() => {}} disabled />);
    expect(screen.getByRole('textbox')).toBeDisabled();
  });
});
