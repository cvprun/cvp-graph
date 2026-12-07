import {useState, type KeyboardEvent} from 'react';

import {useGraphReadOnly} from '@/components/read-only';
import {cn} from '@/ui/cn';

interface InlineStringInputProps {
  value: string | undefined;
  onChange: (next: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export default function InlineStringInput({
  value,
  onChange,
  disabled: disabledProp = false,
  placeholder,
  ariaLabel,
  className,
}: InlineStringInputProps) {
  const readOnly = useGraphReadOnly();
  const disabled = disabledProp || readOnly;
  const [draft, setDraft] = useState<string>(value ?? '');
  const [prevValue, setPrevValue] = useState<string | undefined>(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(value ?? '');
  }

  function commit() {
    onChange(draft);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      commit();
      (e.target as HTMLInputElement).blur();
    }
  }

  return (
    <input
      type="text"
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={cn(
        'nodrag nopan',
        'w-[90px]',
        'bg-input text-foreground',
        'border border-border',
        'rounded-sm',
        'p-0.5',
        'text-xs',
        'outline-none focus:border-ring',
        'placeholder:text-muted-foreground',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        className
      )}
    />
  );
}
