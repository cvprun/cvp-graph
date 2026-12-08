import {describe, expect, it} from 'vitest';

import {tokenize} from '@/editor/shell/highlight';

const kinds = (line: string, language: 'js' | 'python') =>
  tokenize(line, language)
    .filter(t => t.text.trim())
    .map(t => `${t.kind}:${t.text.trim()}`);

describe('code highlighting', () => {
  it('colors JavaScript keywords, strings, numbers and comments', () => {
    expect(kinds('const total = 1.5e3; // "not a string"', 'js')).toEqual([
      'keyword:const',
      'plain:total =',
      'number:1.5e3',
      'plain:;',
      'comment:// "not a string"',
    ]);
    expect(kinds("$log(`a ${b}`, 'it\\'s'); /** doc */ x2", 'js')).toEqual([
      'plain:$log(',
      'string:`a ${b}`',
      'plain:,',
      "string:'it\\'s'",
      'plain:);',
      'comment:/** doc */',
      'plain:x2',
    ]);
  });

  it('colors Python, including triple quotes and # comments', () => {
    expect(kinds('async def on_start():  # start', 'python')).toEqual([
      'keyword:async',
      'keyword:def',
      'plain:on_start():',
      'comment:# start',
    ]);
    expect(kinds('    """Doubles it"""', 'python')).toEqual([
      'string:"""Doubles it"""',
    ]);
    expect(kinds('x = None if y is not 0x1F else "#"', 'python')).toEqual([
      'plain:x =',
      'keyword:None',
      'keyword:if',
      'plain:y',
      'keyword:is',
      'keyword:not',
      'number:0x1F',
      'keyword:else',
      'string:"#"',
    ]);
  });

  it('keeps every character', () => {
    const line = 'for (let i = 0; i < n; i++) { s += "\\"" + 1; }';
    expect(
      tokenize(line, 'js')
        .map(t => t.text)
        .join('')
    ).toBe(line);
  });
});
