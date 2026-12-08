import {describe, expect, it} from 'vitest';

import en from '@/i18n/locales/en.json';
import ko from '@/i18n/locales/ko.json';

import {getAllNodeDefs, getNodeDef, getNodeDefsByCategory} from '@/nodes/registry';

/** app.cvp.run 의 56종에서 CVP 6종을 뺀 수. 노드를 더하거나 빼면 이 값과 i18n `graph.nodes` 를 함께 고친다. */
const NODE_COUNT = 100;

describe('node registry', () => {
  it('registers the full prototype node set', () => {
    const all = getAllNodeDefs();
    expect(all.length).toBeGreaterThanOrEqual(40);
  });

  it('CVP 노드 없이 일반 노드 100종만 등록하고 모두 한국어 · 영어 문구가 있다', () => {
    const all = getAllNodeDefs();
    expect(all.filter(def => def.kind.startsWith('cvp/'))).toEqual([]);
    expect(all.filter(def => def.category === 'CVP')).toEqual([]);
    expect(all).toHaveLength(NODE_COUNT);
    const kindKeys = all.map(def => def.kind.replace(/[/-]/g, '_')).sort();
    expect(Object.keys(ko.graph.nodes).sort()).toEqual(kindKeys);
    expect(Object.keys(en.graph.nodes).sort()).toEqual(kindKeys);
  });

  it('exposes core kinds from each category', () => {
    const kinds = [
      'event/on-start',
      'event/custom',
      'flow/branch',
      'flow/for-loop',
      'flow/for-each',
      'flow/while',
      'flow/sequence',
      'flow/delay',
      'var/get',
      'var/set',
      'math/add',
      'math/subtract',
      'math/multiply',
      'math/divide',
      'math/modulo',
      'math/negate',
      'math/abs',
      'math/min',
      'math/max',
      'math/clamp',
      'math/random',
      'compare/equal',
      'compare/not-equal',
      'compare/greater',
      'compare/less',
      'compare/gte',
      'compare/lte',
      'logic/and',
      'logic/or',
      'logic/not',
      'string/concat',
      'string/length',
      'string/contains',
      'string/format',
      'string/to-string',
      'array/create',
      'array/get',
      'array/length',
      'array/push',
      'array/filter',
      'array/map',
      'debug/print',
    ];
    for (const kind of kinds) {
      expect(getNodeDef(kind), `missing node def: ${kind}`).toBeDefined();
    }
  });

  it('groups nodes by category', () => {
    const byCat = getNodeDefsByCategory();
    expect(Object.keys(byCat).sort()).toEqual(
      [
        'Array',
        'Comparison',
        'Debug',
        'Events',
        'Flow Control',
        'Functions',
        'Logic',
        'Math',
        'Network',
        'Parallel',
        'Object',
        'String',
        'Utility',
        'Variables',
      ].sort()
    );
  });

  it('every def has unique port ids', () => {
    for (const def of getAllNodeDefs()) {
      const inIds = def.inputs.map(p => p.id);
      const outIds = def.outputs.map(p => p.id);
      expect(new Set(inIds).size, `dup input port in ${def.kind}`).toBe(inIds.length);
      expect(new Set(outIds).size, `dup output port in ${def.kind}`).toBe(
        outIds.length
      );
    }
  });

  it('Pure nodes have no exec ports', () => {
    for (const def of getAllNodeDefs()) {
      if (!def.isPure) continue;
      expect(
        def.inputs.some(p => p.type === 'exec'),
        `pure node ${def.kind} has exec input`
      ).toBe(false);
      expect(
        def.outputs.some(p => p.type === 'exec'),
        `pure node ${def.kind} has exec output`
      ).toBe(false);
    }
  });
});
