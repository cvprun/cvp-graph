import {describe, expect, it} from 'vitest';

import {createDefResolver} from '@/core/functions';
import {generateLargeDocument} from '@/editor/large-sample';
import {FORMS_DOCUMENT} from '@/editor/canvas/forms.testing';
import {
  buildScene,
  HEADER_HEIGHT,
  PILL_HEIGHT,
  ROW_HEIGHT,
} from '@/editor/canvas/scene';
import {drawScene, pickDomNodes, DOM_NODE_LIMIT} from '@/editor/canvas/renderer';
import {FALLBACK_THEME} from '@/editor/canvas/theme';
import {visibleRect} from '@/editor/canvas/viewport';
import {baseNodes} from '@/nodes';

const byKind = new Map(baseNodes.map(d => [d.kind, d]));
const resolver = createDefResolver(kind => byKind.get(kind));

const node = (id: string, kind: string, x: number, y: number, extra = {}) => ({
  id,
  kind,
  position: {x, y},
  data: {values: {}},
  ...extra,
});

describe('scene forms', () => {
  const forms = buildScene(
    FORMS_DOCUMENT.graphs[0],
    createDefResolver(kind => byKind.get(kind), FORMS_DOCUMENT.functions),
    {variables: FORMS_DOCUMENT.variables, nodeLabel: def => `[${def.label}]`}
  );

  it('names variable nodes and translates labels', () => {
    expect(forms.nodes.get('get')?.label).toBe('total');
    expect(forms.nodes.get('set')?.label).toBe('[Set Variable] total');
    expect(forms.nodes.get('call')?.label).toBe('Twice');
  });

  it('puts single pins of pills and compact nodes in the middle', () => {
    const get = forms.nodes.get('get');
    expect(forms.portPoint('get', 'value', 'out')?.y).toBe(
      (get?.rect.y ?? 0) + PILL_HEIGHT / 2
    );
    const add = forms.nodes.get('add');
    expect(add?.rect.height).toBe(2 * ROW_HEIGHT + 12);
    expect(forms.portPoint('add', 'result', 'out')?.y).toBe(
      (add?.rect.y ?? 0) + (add?.rect.height ?? 0) / 2
    );
    expect(forms.portPoint('add', 'b', 'in')?.y).toBe(
      (add?.rect.y ?? 0) + 6 + ROW_HEIGHT * 1.5
    );
  });

  it('draws any edges in the type they carry and marks skipped ends', () => {
    expect(forms.edges.get('e2')?.drawType).toBe('float');
    expect(forms.edges.get('e3')?.drawType).toBe('float');
    expect(forms.edges.get('e8')?.drawType).toBe('any');
    expect(forms.edges.get('e9')?.skipped).toBe(true);
    expect(forms.isLinked('add', 'a', 'in')).toBe(true);
    expect(forms.isLinked('add', 'b', 'in')).toBe(false);
  });
});

describe('scene', () => {
  const scene = buildScene(
    {
      id: 'main',
      nodes: [
        node('s', 'event/on-start', 0, 0),
        node('p', 'debug/print', 400, 40),
        node('frame', 'util/comment', -40, -60, {size: {width: 800, height: 300}}),
        node('add', 'math/add', 200, 200),
      ],
      edges: [
        {
          id: 'e1',
          source: 's',
          sourceHandle: 'exec',
          target: 'p',
          targetHandle: 'exec',
          portType: 'exec',
        },
        {
          id: 'e2',
          source: 'add',
          sourceHandle: 'result',
          target: 'p',
          targetHandle: 'message',
          portType: 'any',
        },
        {
          id: 'bad',
          source: 's',
          sourceHandle: 'exec',
          target: 'missing',
          targetHandle: 'exec',
          portType: 'exec',
        },
      ],
    },
    resolver
  );

  it('puts pins on the node sides, one row each', () => {
    const p = scene.nodes.get('p');
    expect(p?.rect.x).toBe(400);
    expect(scene.portPoint('p', 'exec', 'in')).toEqual({
      x: 400,
      y: 40 + HEADER_HEIGHT + ROW_HEIGHT / 2,
    });
    expect(scene.portPoint('p', 'message', 'in')).toEqual({
      x: 400,
      y: 40 + HEADER_HEIGHT + ROW_HEIGHT * 1.5,
    });
    const s = scene.nodes.get('s');
    expect(scene.portPoint('s', 'exec', 'out')?.x).toBe(
      (s?.rect.x ?? 0) + (s?.rect.width ?? 0)
    );
  });

  it('draws frames first and drops edges to missing nodes', () => {
    expect(scene.order[0]).toBe('frame');
    expect(scene.nodes.get('frame')?.rect).toEqual({
      x: -40,
      y: -60,
      width: 800,
      height: 300,
    });
    expect([...scene.edges.keys()]).toEqual(['e1', 'e2']);
    expect(scene.edges.get('e1')?.curve.from).toEqual(
      scene.portPoint('s', 'exec', 'out')
    );
  });

  it('moves edges when a node is measured', () => {
    expect(scene.resizeNode('s', 300, 80)).toBe(true);
    expect(scene.edges.get('e1')?.curve.from.x).toBe(300);
    expect(scene.resizeNode('s', 300, 80)).toBe(false);
  });

  it('indexes the large sample and draws only what is on screen', () => {
    const doc = generateLargeDocument();
    const big = buildScene(doc.graphs[0], resolver);
    expect(big.nodes.size).toBe(5000);
    expect(big.edges.size).toBeGreaterThan(5500);
    const viewport = {x: 0, y: 0, zoom: 1};
    const area = visibleRect(viewport, 1280, 800);
    const calls = {bezier: 0, fillText: 0};
    const ctx = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === 'bezierCurveTo') return () => calls.bezier++;
          if (prop === 'fillText') return () => calls.fillText++;
          return () => undefined;
        },
        set: () => true,
      }
    ) as unknown as CanvasRenderingContext2D;
    const stats = drawScene(ctx, {
      scene: big,
      viewport,
      width: 1280,
      height: 800,
      dpr: 2,
      theme: FALLBACK_THEME,
      domNodes: new Set(),
    });
    expect(stats.visibleNodes).toBe(big.nodeIndex.query(area).length);
    expect(stats.visibleNodes).toBeLessThan(500);
    expect(calls.bezier).toBe(stats.edges);
    expect(pickDomNodes(big, area, 1).length).toBeLessThanOrEqual(DOM_NODE_LIMIT);
    expect(pickDomNodes(big, area, 0.3)).toEqual([]);
  });
});

describe('scene sync', () => {
  const start = node('s', 'event/on-start', 0, 0);
  const print = node('p', 'debug/print', 400, 0);
  const edge = {
    id: 'e',
    source: 's',
    sourceHandle: 'exec',
    target: 'p',
    targetHandle: 'exec',
    portType: 'exec' as const,
  };

  it('follows moved, changed, added and removed nodes and edges', () => {
    const scene = buildScene(
      {id: 'main', nodes: [start, print], edges: [edge]},
      resolver
    );
    const v0 = scene.version;
    expect(scene.sync({nodes: [start, print], edges: [edge]})).toBe(false);
    expect(scene.version).toBe(v0);

    const moved = {...print, position: {x: 500, y: 100}};
    expect(scene.sync({nodes: [start, moved], edges: [edge]})).toBe(true);
    expect(scene.nodes.get('p')?.rect.x).toBe(500);
    expect(scene.edges.get('e')?.curve.to.x).toBe(500);
    expect(scene.nodeIndex.queryPoint({x: 510, y: 110})).toEqual(['p']);
    expect(scene.nodeIndex.queryPoint({x: 410, y: 10})).toEqual([]);

    const skipped = {...moved, data: {values: {}, skipped: true}};
    scene.sync({nodes: [start, skipped], edges: [edge]});
    expect(scene.nodes.get('p')?.skipped).toBe(true);
    expect(scene.edges.get('e')?.skipped).toBe(true);

    scene.sync({nodes: [start], edges: [edge]});
    expect(scene.nodes.has('p')).toBe(false);
    expect(scene.edges.size).toBe(0);
    expect(scene.isLinked('s', 'exec', 'out')).toBe(false);
    expect(scene.version).toBeGreaterThan(v0);
  });
});
