import type {PortType} from '@/core/schema';

/**
 * 타입이 다른 두 핀을 이을 때 사이에 끼울 변환 노드의 kind. 노드 정의는 `@/nodes/cast` 에 있고, 검증이 노드 쪽을
 * 가져오지 않게 표만 여기 둔다.
 */
export function findConversion(from: PortType, to: PortType): string | null {
  if (from === to) return null;
  if (from === 'any' || to === 'any') return null;
  const key = `${from}:${to}`;
  return CONVERSION_MAP.get(key) ?? null;
}

const CONVERSION_MAP = new Map<string, string>([
  ['float:integer', 'cast/float-to-int'],
  ['integer:string', 'cast/to-string'],
  ['float:string', 'cast/to-string'],
  ['boolean:string', 'cast/to-string'],
  ['integer:boolean', 'cast/to-bool'],
  ['float:boolean', 'cast/to-bool'],
  ['string:boolean', 'cast/to-bool'],
  ['string:integer', 'cast/string-to-int'],
  ['string:float', 'cast/string-to-float'],
]);
