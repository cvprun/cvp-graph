function formatValue(value: unknown): string {
  if (value === undefined) return '';
  if (value === null) return 'null';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }
  if (typeof value === 'string')
    return `"${value.length > 16 ? value.slice(0, 16) + '…' : value}"`;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return `[${value.length}]`;
  try {
    const text = JSON.stringify(value);
    return text.length > 24 ? text.slice(0, 24) + '…' : text;
  } catch {
    return String(value);
  }
}

export default function PortValueBadge({value}: {value: unknown}) {
  if (value === undefined) return null;
  const text = formatValue(value);
  if (!text) return null;
  return (
    <span
      data-testid="port-value-badge"
      title={typeof value === 'string' ? value : undefined}
      style={{
        fontFamily: 'monospace',
        fontSize: 10,
        color: 'var(--graph-badge-foreground)',
        background: 'var(--graph-badge-background)',
        border: '1px solid var(--graph-badge-border)',
        borderRadius: 4,
        padding: '0 4px',
        marginLeft: 6,
        maxWidth: 120,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );
}
