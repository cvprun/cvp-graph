import type {GraphVariable} from '@/core/document';

import type {PortType} from '@/core/schema';

/** `exec` 은 값이 아니라 실행 흐름이므로 변수 타입에서 제외한다. */
export const VARIABLE_TYPES: PortType[] = [
  'boolean',
  'integer',
  'float',
  'string',
  'array',
  'object',
  'any',
];

export function defaultValueForType(type: PortType): unknown {
  switch (type) {
    case 'boolean':
      return false;
    case 'integer':
    case 'float':
      return 0;
    case 'string':
      return '';
    case 'array':
      return [];
    case 'object':
      return {};
    default:
      return undefined;
  }
}

export function nextVariableName(existing: GraphVariable[]): string {
  const names = new Set(existing.map(v => v.name));
  let index = existing.length + 1;
  while (names.has(`var${index}`)) {
    index++;
  }
  return `var${index}`;
}
