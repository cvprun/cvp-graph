/**
 * 내보낸 코드의 색칠(의존성 없이). 줄 하나를 낱말로 나눈다: 예약어 · 글자열 · 수 · 주석 · 나머지. 만든 코드는
 * 여러 줄에 걸친 글자열 · 주석을 쓰지 않으므로 줄마다 따로 본다.
 */
export type TokenKind = 'keyword' | 'string' | 'number' | 'comment' | 'plain';

export interface Token {
  kind: TokenKind;
  text: string;
}

export type HighlightLanguage = 'js' | 'python';

const KEYWORDS: Record<HighlightLanguage, ReadonlySet<string>> = {
  js: new Set(
    'async await break case catch class const continue default do else export extends false finally for function if import in instanceof let new null of return switch this throw true try typeof undefined var void while'.split(
      ' '
    )
  ),
  python: new Set(
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(
      ' '
    )
  ),
};

const NUMBER = /^(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/;
const WORD = /^[A-Za-z_$][\w$]*/;

/** 따옴표 `quote` 로 열린 글자열이 끝나는 자리(닫는 따옴표 다음). 닫히지 않으면 줄 끝. */
function stringEnd(line: string, start: number, quote: string): number {
  for (let i = start + quote.length; i < line.length; i++) {
    if (line[i] === '\\') {
      i++;
      continue;
    }
    if (line.startsWith(quote, i)) return i + quote.length;
  }
  return line.length;
}

export function tokenize(line: string, language: HighlightLanguage): Token[] {
  const tokens: Token[] = [];
  const push = (kind: TokenKind, text: string) => {
    const last = tokens.at(-1);
    if (last && last.kind === kind) last.text += text;
    else tokens.push({kind, text});
  };
  const keywords = KEYWORDS[language];
  let i = 0;
  while (i < line.length) {
    const rest = line.slice(i);
    const ch = line[i];
    // 주석
    if (language === 'js' ? rest.startsWith('//') : ch === '#') {
      push('comment', rest);
      break;
    }
    if (language === 'js' && rest.startsWith('/*')) {
      const close = line.indexOf('*/', i + 2);
      const end = close < 0 ? line.length : close + 2;
      push('comment', line.slice(i, end));
      i = end;
      continue;
    }
    // 글자열
    const triple =
      language === 'python' && (rest.startsWith('"""') || rest.startsWith("'''"));
    if (triple || ch === '"' || ch === "'" || (language === 'js' && ch === '`')) {
      const quote = triple ? rest.slice(0, 3) : ch;
      const end = stringEnd(line, i, quote);
      push('string', line.slice(i, end));
      i = end;
      continue;
    }
    // 수(낱말 안의 숫자는 빼고)
    const number = NUMBER.exec(rest);
    if (number && !/[\w$]/.test(line[i - 1] ?? '')) {
      push('number', number[0]);
      i += number[0].length;
      continue;
    }
    const word = WORD.exec(rest);
    if (word) {
      push(keywords.has(word[0]) ? 'keyword' : 'plain', word[0]);
      i += word[0].length;
      continue;
    }
    push('plain', ch);
    i++;
  }
  return tokens;
}
