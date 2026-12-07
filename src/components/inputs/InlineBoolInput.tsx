import {useGraphReadOnly} from '@/components/read-only';
import {cn} from '@/ui/cn';

interface InlineBoolInputProps {
  value: boolean | undefined;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

export default function InlineBoolInput({
  value,
  onChange,
  disabled: disabledProp = false,
  ariaLabel,
  className,
}: InlineBoolInputProps) {
  const readOnly = useGraphReadOnly();
  const disabled = disabledProp || readOnly;
  return (
    <input
      type="checkbox"
      checked={value ?? false}
      onChange={e => onChange(e.target.checked)}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        'nodrag nopan',
        'w-3 h-3',
        'cursor-pointer',
        'accent-neutral-100',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        className
      )}
    />
  );
}
