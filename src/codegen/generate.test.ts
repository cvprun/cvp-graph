import {describe, expect, it} from 'vitest';

import {generateCode, identifier, isAtomic, jsLiteral} from '@/codegen';
import type {GraphDocument, SerializedEdge, SerializedNode} from '@/core/document';
import {defineNode, t} from '@/core/define-node';
import {baseNodes} from '@/nodes';

let edgeCount = 0;
const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {}
): SerializedNode => ({
  id,
  kind,
  position: {x: 0, y: 0},
  data: {values},
});
function wire(spec: string, portType = 'exec'): SerializedEdge {
  const [from, to] = spec.split('>');
  const [source, sourceHandle = 'exec'] = from.split('.');
  const [target, targetHandle = 'exec'] = to.split('.');
  return {
    id: `g${++edgeCount}`,
    source,
    sourceHandle,
    target,
    targetHandle,
    portType: portType as SerializedEdge['portType'],
  };
}
const doc = (
  nodes: SerializedNode[],
  edges: SerializedEdge[],
  extra: Partial<GraphDocument> = {}
): GraphDocument => ({
  version: 2,
  graphs: [{id: 'main', nodes, edges, viewport: {x: 0, y: 0, zoom: 1}}],
  functions: [],
  variables: [],
  ...extra,
});

describe('generateCode', () => {
  it('reports a custom node that cannot be exported and writes no code', () => {
    const custom = defineNode({
      kind: 'my/thing',
      label: 'Thing',
      category: 'Utility',
      inputs: {exec: t.exec()},
      outputs: {exec: t.exec()},
      run: () => ({exec: true}),
    });
    const result = generateCode(
      doc([node('s', 'event/on-start'), node('x', 'my/thing')], [wire('s>x')]),
      {language: 'js', nodes: [...baseNodes, custom]}
    );
    expect(result.code).toBe('');
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: 'no-emit',
        severity: 'error',
        nodeId: 'x',
        kind: 'my/thing',
      }),
    ]);
  });

  it('uses a custom node that brings its own emit', () => {
    const twice = defineNode({
      kind: 'my/twice',
      label: 'Twice',
      category: 'Math',
      pure: true,
      inputs: {value: t.float()},
      outputs: {result: t.float()},
      run: ({inputs}) => ({result: inputs.value * 2}),
      emit: {js: i => `${i.value} * 2`},
    });
    const result = generateCode(
      doc(
        [
          node('s', 'event/on-start'),
          node('x', 'my/twice', {value: 21}),
          node('p', 'debug/print'),
        ],
        [wire('s>p'), wire('x.result>p.message', 'any')]
      ),
      {language: 'js', nodes: [...baseNodes, twice]}
    );
    expect(result.issues).toEqual([]);
    expect(result.code).toContain('21 * 2');
  });

  it('turns names into identifiers and numbers the ones that collide', () => {
    const result = generateCode(
      doc(
        [
          node('s', 'event/on-start'),
          node('a', 'var/set', {variableId: 'v1', value: 1}),
        ],
        [wire('s>a')],
        {
          variables: [
            {id: 'v1', name: 'my value', type: 'integer', value: 0},
            {id: 'v2', name: 'my-value', type: 'integer', value: 0},
            {id: 'v3', name: 'class', type: 'integer', value: 0},
            {id: 'v4', name: '한글', type: 'integer', value: 0},
          ],
        }
      ),
      {language: 'js'}
    );
    expect(result.code).toContain('let myValue = 0;');
    expect(result.code).toContain('let myValue2 = 0;');
    expect(result.code).toContain('let class_ = 0;');
    expect(result.code).toContain('let variable = 0; // 한글');
  });

  it('writes Python names in snake_case and avoids keywords and built-ins', () => {
    const result = generateCode(
      doc(
        [
          node('s', 'event/on-start'),
          node('a', 'var/set', {variableId: 'v1', value: 1}),
        ],
        [wire('s>a')],
        {
          variables: [
            {id: 'v1', name: 'my value', type: 'integer', value: 0},
            {id: 'v2', name: 'lambda', type: 'integer', value: 0},
            {id: 'v3', name: 'print', type: 'integer', value: 0},
          ],
        }
      ),
      {language: 'python'}
    );
    expect(result.code).toContain('my_value = 0  # my value');
    expect(result.code).toContain('lambda_ = 0  # lambda');
    expect(result.code).toContain('print_ = 0  # print');
    expect(result.code).toContain('async def on_start():\n    global my_value');
  });

  it('includes only the helpers it uses and imports nothing', () => {
    const {code} = generateCode(
      doc(
        [node('s', 'event/on-start'), node('p', 'debug/print', {message: 'hi'})],
        [wire('s>p')]
      ),
      {language: 'js'}
    );
    expect(code).not.toMatch(/^import /m);
    expect(code).toContain('function $log(');
    expect(code).not.toContain('$http');
    expect(code).not.toContain('$parallelMap');
  });

  it('maps every node to the lines it wrote', () => {
    const {code, map} = generateCode(
      doc(
        [
          node('s', 'event/on-start'),
          node('b', 'flow/branch', {condition: true}),
          node('p', 'debug/print', {message: 'yes'}),
        ],
        [wire('s>b'), wire('b.exec-true>p')]
      ),
      {language: 'js'}
    );
    const lines = code.split('\n');
    const print = map.find(m => m.nodeId === 'p');
    expect(print).toBeDefined();
    expect(lines[(print?.from ?? 0) - 1]).toContain('"yes"');
    const branch = map.find(m => m.nodeId === 'b');
    expect(branch?.from).toBeLessThan(print?.from ?? 0);
    expect(branch?.to).toBeGreaterThanOrEqual(print?.to ?? 0);
  });

  it('leaves out comments and breakpoints and keeps skipped nodes out', () => {
    const {code} = generateCode(
      doc(
        [
          node('s', 'event/on-start'),
          node('c', 'util/comment', {text: 'note'}),
          node('bp', 'debug/breakpoint'),
          {
            ...node('p', 'debug/print', {message: 'never'}),
            data: {values: {message: 'never'}, skipped: true},
          },
        ],
        [wire('s>bp'), wire('bp>p')]
      ),
      {language: 'js'}
    );
    expect(code).not.toContain('never');
    expect(code).not.toContain('note');
  });

  it('rejects an unknown language', () => {
    expect(() => generateCode(doc([], []), {language: 'cobol' as 'js'})).toThrow(
      'Unsupported language'
    );
  });
});

describe('helpers of the JavaScript backend', () => {
  it('writes literals', () => {
    expect(jsLiteral(undefined)).toBe('undefined');
    expect(jsLiteral(-0)).toBe('-0');
    expect(jsLiteral(NaN)).toBe('NaN');
    expect(jsLiteral({a: 1, 'b-c': [true, null], __proto__x: 's'})).toBe(
      '{a: 1, "b-c": [true, null], __proto__x: "s"}'
    );
    expect(jsLiteral(JSON.parse('{"__proto__": 1}'))).toBe('{["__proto__"]: 1}');
  });

  it('knows atomic expressions', () => {
    expect(isAtomic('a.b')).toBe(true);
    expect(isAtomic('f(x)(y)')).toBe(true);
    expect(isAtomic('"a" + "b"')).toBe(false);
    expect(isAtomic('(a) + (b)')).toBe(false);
    expect(isAtomic('[1, 2]')).toBe(true);
    expect(isAtomic('-1')).toBe(false);
  });

  it('makes identifiers', () => {
    expect(identifier('hello world', 'camel')).toBe('helloWorld');
    expect(identifier('hello world', 'snake')).toBe('hello_world');
    expect(identifier('2nd', 'camel')).toMatch(/^[A-Za-z_]/);
  });
});
