import {describe, expect, it} from 'vitest';

import {
  resolveCategoryLabel,
  resolveNodeDescription,
  resolveNodeLabel,
  resolvePortLabel,
} from '@/core/i18n';

import type {TFunction} from 'i18next';

/** 사전에 있는 키만 번역하고 나머지는 defaultValue 로 떨어지는 최소 t. */
function makeT(dictionary: Record<string, string>): TFunction {
  const t = (key: string, options?: {defaultValue?: string}) =>
    dictionary[key] ?? options?.defaultValue ?? key;
  return t as unknown as TFunction;
}

describe('graph i18n resolvers', () => {
  it('maps a node kind to its key space', () => {
    const t = makeT({'graph.nodes.math_add.label': '더하기'});
    expect(resolveNodeLabel({kind: 'math/add', label: 'Add'}, t)).toBe('더하기');
  });

  it('falls back to the definition label when untranslated', () => {
    const t = makeT({});
    expect(resolveNodeLabel({kind: 'math/add', label: 'Add'}, t)).toBe('Add');
  });

  it('replaces both slashes and dashes in the node key', () => {
    const t = makeT({'graph.nodes.flow_for_loop.description': '반복'});
    expect(
      resolveNodeDescription({kind: 'flow/for-loop', description: 'Loop'}, t)
    ).toBe('반복');
  });

  it('lowercases and underscores category names', () => {
    const t = makeT({'graph.categories.flow_control': '제어 흐름'});
    expect(resolveCategoryLabel('Flow Control', t)).toBe('제어 흐름');
  });

  it('falls back to the raw category name', () => {
    expect(resolveCategoryLabel('CVP', makeT({}))).toBe('CVP');
  });

  it('underscores dashes in port ids', () => {
    const t = makeT({'graph.ports.exec_true': '참'});
    expect(resolvePortLabel({id: 'exec-true', label: 'True', type: 'exec'}, t)).toBe(
      '참'
    );
  });

  it('returns an empty string for unlabeled ports', () => {
    const t = makeT({'graph.ports.exec': '실행'});
    expect(resolvePortLabel({id: 'exec', label: '', type: 'exec'}, t)).toBe('');
  });
});
