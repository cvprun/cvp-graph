import {resolveHost} from '@/core/host';
import {describe, expect, it} from 'vitest';

import {castNodes, findConversion} from '@/nodes/cast';

function run(kind: string, value: unknown): unknown {
  const def = castNodes.find(d => d.kind === kind);
  if (!def) throw new Error(`cast node ${kind} not found`);
  const output = def.compute(
    {value},
    {
      variables: new Map(),
      log: () => {},
      setExecutingNode: () => {},
      host: resolveHost(),
    }
  );
  return (output as Record<string, unknown>).result;
}

describe('cast nodes', () => {
  it('truncates float → integer', () => {
    expect(run('cast/float-to-int', 3.7)).toBe(3);
    expect(run('cast/float-to-int', -1.9)).toBe(-1);
  });

  it('stringifies any → string (including null/undefined)', () => {
    expect(run('cast/to-string', 42)).toBe('42');
    expect(run('cast/to-string', true)).toBe('true');
    expect(run('cast/to-string', null)).toBe('');
    expect(run('cast/to-string', undefined)).toBe('');
  });

  it('converts any → boolean via truthiness', () => {
    expect(run('cast/to-bool', 1)).toBe(true);
    expect(run('cast/to-bool', 0)).toBe(false);
    expect(run('cast/to-bool', '')).toBe(false);
    expect(run('cast/to-bool', 'x')).toBe(true);
  });

  it('parses string → integer with NaN fallback', () => {
    expect(run('cast/string-to-int', '12')).toBe(12);
    expect(run('cast/string-to-int', '12.9')).toBe(12);
    expect(run('cast/string-to-int', 'abc')).toBe(0);
  });

  it('parses string → float with NaN fallback', () => {
    expect(run('cast/string-to-float', '1.5')).toBe(1.5);
    expect(run('cast/string-to-float', 'abc')).toBe(0);
  });
});

describe('findConversion', () => {
  it('returns null for identical types', () => {
    expect(findConversion('integer', 'integer')).toBeNull();
  });

  it('returns null when either side is any', () => {
    expect(findConversion('any', 'integer')).toBeNull();
    expect(findConversion('integer', 'any')).toBeNull();
  });

  it('returns a cast kind for defined conversions', () => {
    expect(findConversion('float', 'integer')).toBe('cast/float-to-int');
    expect(findConversion('integer', 'string')).toBe('cast/to-string');
    expect(findConversion('string', 'float')).toBe('cast/string-to-float');
  });

  it('returns null for undefined pairs', () => {
    expect(findConversion('array', 'integer')).toBeNull();
    expect(findConversion('integer', 'float')).toBeNull();
  });
});
