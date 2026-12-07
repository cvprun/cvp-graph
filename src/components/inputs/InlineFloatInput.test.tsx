import {useState} from 'react';

import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import InlineFloatInput from '@/components/inputs/InlineFloatInput';

function Wrapper({
  initial,
  onChange,
  disabled,
}: {
  initial: number | undefined;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <InlineFloatInput
      value={value}
      onChange={next => {
        setValue(next);
        onChange(next);
      }}
      disabled={disabled}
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

describe('InlineFloatInput', () => {
  it('renders the current value', () => {
    render(<Wrapper initial={3.14} onChange={() => {}} />);
    expect(screen.getByRole('spinbutton')).toHaveValue(3.14);
  });

  it('does not commit on every keystroke', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial={0} onChange={onChange} />);
    const input = screen.getByRole('spinbutton');
    await user.clear(input);
    await user.type(input, '12');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('commits the parsed value on blur', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial={0} onChange={onChange} />);
    const input = screen.getByRole('spinbutton');
    await user.clear(input);
    await user.type(input, '42.5');
    await user.tab();
    expect(onChange).toHaveBeenCalledWith(42.5);
  });

  it('commits on Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial={0} onChange={onChange} />);
    const input = screen.getByRole('spinbutton');
    await user.clear(input);
    await user.type(input, '7{Enter}');
    expect(onChange).toHaveBeenCalledWith(7);
  });

  it('reverts to last value on invalid input + blur', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial={5} onChange={onChange} />);
    const input = screen.getByRole('spinbutton') as HTMLInputElement;
    await user.clear(input);
    await user.tab();
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('5');
  });

  it('is disabled when disabled prop is true', () => {
    render(<Wrapper initial={1} onChange={() => {}} disabled />);
    expect(screen.getByRole('spinbutton')).toBeDisabled();
  });
});
