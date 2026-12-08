import type {GraphPortType} from '@/core/document';
import {FUNCTION_CALL, FUNCTION_ENTRY, FUNCTION_RETURN} from '@/core/functions';
import type {NodeDef} from '@/core/schema';

/**
 * 노드의 그림 형태와 표시. 정의(`NodeDef`)와 종류(`kind`)에서 정한다. 화면만의 것이라 문서에는 들지 않는다.
 */

/**
 * - `event`: 이벤트(머리가 둥근 실행 노드) · `exec`: 실행 노드 · `pure`: 값 노드 · `compact`: 머리 없이 연산 기호만
 *   보이는 값 노드 · `pill`: 변수 읽기 알약 · `call`: 함수 호출 · `reroute` · `frame`(주석 프레임) · `memo`
 */
export type NodeForm =
  | 'event'
  | 'exec'
  | 'pure'
  | 'compact'
  | 'pill'
  | 'call'
  | 'reroute'
  | 'frame'
  | 'memo';

/** 간략 노드의 기호. 입력이 둘 이하인 연산자만 간략하게 그린다. */
export const COMPACT_SYMBOLS: Readonly<Record<string, string>> = {
  'math/add': '+',
  'math/subtract': '−',
  'math/multiply': '×',
  'math/divide': '÷',
  'math/modulo': '%',
  'math/negate': '−x',
  'math/abs': '|x|',
  'math/power': 'xʸ',
  'math/sqrt': '√',
  'logic/and': 'AND',
  'logic/or': 'OR',
  'logic/xor': 'XOR',
  'logic/not': 'NOT',
  'compare/equal': '==',
  'compare/not-equal': '≠',
  'compare/greater': '>',
  'compare/less': '<',
  'compare/gte': '≥',
  'compare/lte': '≤',
};

export function nodeForm(kind: string, def: NodeDef | undefined): NodeForm {
  if (!def) return 'exec';
  if (def.shape === 'comment') return 'frame';
  if (kind === 'util/bookmark') return 'pill';
  if (def.shape === 'memo') return 'memo';
  if (def.shape === 'reroute') return 'reroute';
  if (kind === 'var/get') return 'pill';
  if (kind === FUNCTION_CALL) return 'call';
  if (kind in COMPACT_SYMBOLS) return 'compact';
  if (def.shape === 'event' || def.isEvent || kind === FUNCTION_ENTRY) return 'event';
  if (kind === FUNCTION_RETURN) return 'exec';
  if (def.shape === 'pure' || def.isPure) return 'pure';
  return 'exec';
}

/** 노드에 붙는 표시. 비동기(기다리는 노드) · 화면 전용 · 서버 전용. */
export type NodeBadge = 'async' | 'frontend' | 'backend';

/** 기다림이 있는 기본 노드. 커스텀 노드는 `requires` 에 `fetch` 가 있으면 비동기로 본다. */
const ASYNC_KINDS = new Set([
  'flow/delay',
  'net/http',
  'parallel/map',
  'parallel/branches',
  'parallel/race',
]);

export function nodeBadges(kind: string, def: NodeDef | undefined): NodeBadge[] {
  const badges: NodeBadge[] = [];
  if (ASYNC_KINDS.has(kind) || def?.requires?.includes('fetch')) badges.push('async');
  if (def?.runtime === 'frontend') badges.push('frontend');
  if (def?.runtime === 'backend') badges.push('backend');
  return badges;
}

/** 핀 모양. 색을 가리지 못해도 읽을 수 있게 색과 함께 쓴다(docs/plans/blueprint-editor.md 의 "타입과 핀"). */
export type PinShape = 'pentagon' | 'circle' | 'square' | 'hexagon';

export function pinShape(type: GraphPortType): PinShape {
  if (type === 'exec') return 'pentagon';
  if (type === 'array') return 'square';
  if (type === 'object') return 'hexagon';
  return 'circle';
}

/**
 * 핀 모양의 꼭짓점(가운데 0,0, 반지름 `r`). 원은 빈 배열이다. 오각형은 오른쪽을 가리키는 화살 꼴이다.
 */
export function pinPolygon(shape: PinShape, r: number): [number, number][] {
  if (shape === 'pentagon') {
    return [
      [-r, -r],
      [r * 0.2, -r],
      [r, 0],
      [r * 0.2, r],
      [-r, r],
    ];
  }
  if (shape === 'hexagon') {
    return Array.from({length: 6}, (_, i) => {
      const a = (Math.PI / 3) * i;
      return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
    });
  }
  if (shape === 'square') {
    const s = r * 0.9;
    return [
      [-s, -s],
      [s, -s],
      [s, s],
      [-s, s],
    ];
  }
  return [];
}

/** `#rgb` · `#rrggbb` 를 0~255 의 세 값으로. 못 읽으면 null. */
export function parseHex(color: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const hex = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

/** WCAG 상대 휘도. */
export function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 대비(1~21). 못 읽는 색이면 1. */
export function contrast(a: string, b: string): number {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return 1;
  const la = luminance(ca);
  const lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const HEADER_TEXT_LIGHT = '#FFFFFF';
export const HEADER_TEXT_DARK = '#111111';

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * 머리 띠의 바탕과 글자 색. 흰 글자나 검은 글자가 범주 색 위에서 4.5:1 이면 그 색을 쓰고, 둘 다 모자라면 바탕을 조금씩
 * 어둡게 해서 흰 글자가 4.5:1 이 되게 한다. 못 읽는 색(CSS 변수 등)은 그대로 두고 흰 글자다.
 */
export function headerColors(color: string): {background: string; text: string} {
  const cached = headerCache.get(color);
  if (cached) return cached;
  const result = computeHeader(color);
  headerCache.set(color, result);
  return result;
}

const headerCache = new Map<string, {background: string; text: string}>();

function computeHeader(color: string): {background: string; text: string} {
  const rgb = parseHex(color);
  if (!rgb) return {background: color, text: HEADER_TEXT_LIGHT};
  const light = contrast(color, HEADER_TEXT_LIGHT);
  const dark = contrast(color, HEADER_TEXT_DARK);
  if (light >= 4.5 || dark >= 4.5) {
    return {
      background: color,
      text: light >= dark ? HEADER_TEXT_LIGHT : HEADER_TEXT_DARK,
    };
  }
  for (let k = 0.95; k > 0; k -= 0.05) {
    const background = toHex(rgb.map(v => v * k) as [number, number, number]);
    if (contrast(background, HEADER_TEXT_LIGHT) >= 4.5)
      return {background, text: HEADER_TEXT_LIGHT};
  }
  return {background: '#000000', text: HEADER_TEXT_LIGHT};
}
