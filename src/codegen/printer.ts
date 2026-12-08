import type {CodeMapEntry} from '@/codegen/types';

/** 언어마다 같은 글자 다루기: 줄 · 들여쓰기 · 노드와 줄의 대응 · 괄호. JavaScript 와 Python 의 식 꼴이 이 정도로는 같다. */

/** 줄을 모으고 노드가 만든 줄의 범위를 기록한다. */
export class Printer {
  readonly lines: string[] = [];
  readonly map: CodeMapEntry[] = [];
  private depth = 0;
  private readonly unit: string;

  /** `unit`: 한 단계 들여쓰기. */
  constructor(unit = '  ') {
    this.unit = unit;
  }

  line(text = ''): void {
    if (text === '') {
      this.lines.push('');
      return;
    }
    for (const part of text.split('\n'))
      this.lines.push(`${this.unit.repeat(this.depth)}${part}`);
  }

  indent(fn: () => void): void {
    this.depth++;
    fn();
    this.depth--;
  }

  /** `node` 가 만든 줄을 기록한다. */
  mark(graphId: string, node: string | undefined, fn: () => void): void {
    const from = this.lines.length + 1;
    fn();
    if (node) this.map.push({graphId, nodeId: node, from, to: this.lines.length});
  }
}

/** 바깥 괄호 한 겹이 식 전체를 싸면 벗긴다. */
export function unwrap(expr: string): string {
  const text = expr.trim();
  if (!text.startsWith('(') || !text.endsWith(')')) return expr;
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      depth--;
      if (depth === 0) return i === text.length - 1 ? text.slice(1, -1) : expr;
    }
  }
  return expr;
}

/** 다른 식 안에 넣을 때 괄호가 필요하면 싼다. */
export function wrap(expr: string): string {
  return isAtomic(expr) ? expr : `(${expr})`;
}

/** 이름 · 수 · 글자 · 부르기 · 괄호처럼 한 덩어리인 식인가. */
export function isAtomic(expr: string): boolean {
  const text = expr.trim();
  if (/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(text)) return true;
  if (/^\d+(\.\d+)?(e[+-]?\d+)?$/.test(text)) return true;
  // 앞의 이름(없어도 된다) 뒤 괄호 · 대괄호가 끝까지 하나로 닫히는가.
  const head = /^[A-Za-z_$][\w$.]*/.exec(text)?.[0] ?? '';
  const rest = text.slice(head.length);
  if (rest === '' || (!'([{"\''.includes(rest[0]) && rest[0] !== '`')) return false;
  return closesAtEnd(rest);
}

function closesAtEnd(text: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) {
        quote = null;
        if (depth === 0 && i !== text.length - 1) return false;
      }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      depth--;
      if (depth === 0) {
        // 닫힌 뒤 이어지는 부르기 · 속성은 한 덩어리다.
        const tail = text.slice(i + 1);
        if (tail === '') return true;
        if (/^(\.[A-Za-z_$][\w$]*)/.test(tail) || '(['.includes(tail[0])) {
          const m = /^(\.[A-Za-z_$][\w$]*)*/.exec(tail)?.[0] ?? '';
          return tail.length === m.length || closesAtEnd(tail.slice(m.length));
        }
        return false;
      }
    }
  }
  return (
    depth === 0 &&
    quote === null &&
    text.length > 0 &&
    (text[0] === '"' || text[0] === "'")
  );
}
