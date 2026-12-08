import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

import {describe, expect, it} from 'vitest';

import {CATEGORY_COLORS, type NodeDef} from '@/core/schema';
import {
  contrast,
  headerColors,
  nodeBadges,
  nodeForm,
  pinPolygon,
  pinShape,
} from '@/editor/canvas/node-style';
import {baseNodes} from '@/nodes';

const byKind = new Map(baseNodes.map(d => [d.kind, d]));
const form = (kind: string) => nodeForm(kind, byKind.get(kind));

describe('node forms', () => {
  it('picks a form for each kind of node', () => {
    expect(form('event/on-start')).toBe('event');
    expect(form('debug/print')).toBe('exec');
    expect(form('string/concat')).toBe('pure');
    expect(form('math/add')).toBe('compact');
    expect(form('compare/less')).toBe('compact');
    expect(form('var/get')).toBe('pill');
    expect(form('util/bookmark')).toBe('pill');
    expect(form('var/set')).toBe('exec');
    expect(form('fn/call')).toBe('call');
    expect(form('util/reroute')).toBe('reroute');
    expect(form('util/comment')).toBe('frame');
    expect(form('util/memo')).toBe('memo');
    expect(nodeForm('unknown/kind', undefined)).toBe('exec');
  });

  it('marks waiting nodes and where a node runs', () => {
    expect(nodeBadges('net/http', byKind.get('net/http'))).toEqual(['async']);
    expect(nodeBadges('flow/delay', byKind.get('flow/delay'))).toEqual(['async']);
    expect(nodeBadges('math/add', byKind.get('math/add'))).toEqual([]);
    const server = {...byKind.get('math/add'), runtime: 'backend'} as NodeDef;
    expect(nodeBadges('my/server', server)).toEqual(['backend']);
  });

  it('gives each type its pin shape', () => {
    expect(pinShape('exec')).toBe('pentagon');
    expect(pinShape('array')).toBe('square');
    expect(pinShape('object')).toBe('hexagon');
    expect(pinShape('float')).toBe('circle');
    expect(pinPolygon('pentagon', 5)).toHaveLength(5);
    expect(pinPolygon('hexagon', 5)).toHaveLength(6);
    expect(pinPolygon('circle', 5)).toEqual([]);
  });
});

describe('contrast', () => {
  it('follows WCAG', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
    expect(contrast('not a color', '#FFFFFF')).toBe(1);
  });

  it('keeps header text at 4.5:1 on every node color', () => {
    const colors = new Set([
      ...Object.values(CATEGORY_COLORS),
      ...baseNodes.map(d => d.color),
    ]);
    for (const color of colors) {
      const header = headerColors(color);
      expect(contrast(header.background, header.text), color).toBeGreaterThanOrEqual(
        4.5
      );
    }
    // 글자로 읽히는 색은 그대로 둔다.
    expect(headerColors('#B33030')).toEqual({background: '#B33030', text: '#FFFFFF'});
    expect(headerColors('#8B5CF6').background).not.toBe('#8B5CF6');
  });

  /** theme.css 의 한 블록에서 `--name: #hex` 를 읽는다. */
  function themeColors(block: 'light' | 'dark'): Map<string, string> {
    const css = readFileSync(resolve(__dirname, '../../styles/theme.css'), 'utf8');
    const start = css.indexOf(
      block === 'light' ? '--graph-canvas-background' : '@variant dark'
    );
    const section =
      block === 'light'
        ? css.slice(start, css.indexOf('@variant dark'))
        : css.slice(start);
    const out = new Map<string, string>();
    for (const m of section.matchAll(/--(graph-[a-z-]+):\s*(#[0-9a-f]{3,6});/gi)) {
      if (!out.has(m[1])) out.set(m[1], m[2]);
    }
    return out;
  }

  it.each(['light', 'dark'] as const)(
    'keeps %s pins at 3:1 and memo text at 4.5:1',
    theme => {
      const colors = themeColors(theme);
      const background = colors.get('graph-canvas-background') ?? '';
      const surface =
        theme === 'light' ? '#f7f8fa' : (colors.get('graph-node-surface') ?? '');
      for (const type of [
        'exec',
        'boolean',
        'integer',
        'float',
        'string',
        'array',
        'object',
        'any',
      ]) {
        const pin = colors.get(`graph-pin-${type}`) ?? '';
        expect(
          contrast(pin, background),
          `${theme} ${type} on canvas`
        ).toBeGreaterThanOrEqual(3);
        expect(
          contrast(pin, surface),
          `${theme} ${type} on node`
        ).toBeGreaterThanOrEqual(3);
      }
      expect(
        contrast(
          colors.get('graph-memo-foreground') ?? '',
          colors.get('graph-memo-surface') ?? ''
        )
      ).toBeGreaterThanOrEqual(4.5);
    }
  );
});
