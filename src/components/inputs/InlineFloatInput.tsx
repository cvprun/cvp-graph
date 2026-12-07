import {useState, type KeyboardEvent} from 'react';

import {useGraphReadOnly} from '@/components/read-only';
import NumberInput from '@/ui/NumberInput';
import {cn} from '@/ui/cn';

interface InlineFloatInputProps {
  value: number | undefined;
  onChange: (next: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  wrapperClassName?: string;
}

function toDraft(v: number | undefined): string {
  return v !== undefined ? String(v) : '';
}

export default function InlineFloatInput({
  value,
  onChange,
  disabled: disabledProp = false,
  ariaLabel,
  className,
  wrapperClassName,
}: InlineFloatInputProps) {
  const readOnly = useGraphReadOnly();
  const disabled = disabledProp || readOnly;
  const [draft, setDraft] = useState<string>(toDraft(value));
  const [prevValue, setPrevValue] = useState<number | undefined>(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(toDraft(value));
  }

  function commit() {
    const parsed = parseFloat(draft);
    if (!isNaN(parsed)) {
      onChange(parsed);
    } else {
      setDraft(value !== undefined ? String(value) : '');
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      commit();
      (e.target as HTMLInputElement).blur();
    }
  }

  return (
    // 스피너 버튼도 노드 드래그를 삼켜야 해서 nodrag 는 래퍼에도 둔다.
    <NumberInput
      spinnerSize="xs"
      step="any"
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      aria-label={ariaLabel}
      wrapperClassName={cn('nodrag nopan w-[60px]', wrapperClassName)}
      className={cn(
        'nodrag nopan',
        'h-6',
        'bg-input text-foreground',
        'border border-border',
        'rounded-sm',
        'py-0.5 pl-1',
        'text-right text-xs',
        'focus-visible:ring-1 focus-visible:ring-offset-0',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
    />
  );
}
