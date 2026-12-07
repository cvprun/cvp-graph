import {useGraphReadOnly} from '@/components/read-only';
import {cn} from '@/ui/cn';

export interface InlineSelectOption {
  value: string;
  label: string;
}

interface InlineSelectInputProps {
  value: string | undefined;
  onChange: (next: string) => void;
  options: InlineSelectOption[];
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export default function InlineSelectInput({
  value,
  onChange,
  options,
  disabled: disabledProp = false,
  placeholder,
  ariaLabel,
  className,
}: InlineSelectInputProps) {
  const readOnly = useGraphReadOnly();
  const disabled = disabledProp || readOnly;
  const isKnown = value !== undefined && options.some(o => o.value === value);

  return (
    <select
      value={isKnown ? value : ''}
      onChange={e => onChange(e.target.value)}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        'nodrag nopan',
        'max-w-[120px]',
        'bg-input text-foreground',
        'border border-border',
        'rounded-sm',
        'p-0.5',
        'text-xs',
        'outline-none focus:border-ring',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        className
      )}
    >
      {(placeholder !== undefined || !isKnown) && (
        <option value="">{placeholder ?? ''}</option>
      )}
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
