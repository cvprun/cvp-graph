import {useState} from 'react';

import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import InlineBoolInput from '@/components/inputs/InlineBoolInput';

function Wrapper({
  initial,
  onChange,
  disabled,
}: {
  initial: boolean | undefined;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <InlineBoolInput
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

describe('InlineBoolInput', () => {
  it('reflects the current checked state', () => {
    render(<Wrapper initial={true} onChange={() => {}} />);
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('treats undefined as unchecked', () => {
    render(<Wrapper initial={undefined} onChange={() => {}} />);
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('calls onChange immediately when toggled', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Wrapper initial={false} onChange={onChange} />);
    await user.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('is disabled when disabled prop is true', () => {
    render(<Wrapper initial={false} onChange={() => {}} disabled />);
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });
});
