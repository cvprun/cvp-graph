import {describe, expect, it} from 'vitest';

import {GRAPH_DOCUMENT_MAX_BYTES} from '@/core/document';
import {graphDocumentSchema} from '@/core/document-schema';
import {validateDocument} from '@/core/issues';
import {generateLargeDocument} from '@/editor/large-sample';
import {baseNodes} from '@/nodes';

const bytes = (value: unknown, space?: number) =>
  new TextEncoder().encode(JSON.stringify(value, null, space)).length;

describe('generateLargeDocument', () => {
  const doc = generateLargeDocument();
  const graph = doc.graphs[0];

  it('makes 5,000 nodes, 6,000 wires and 30 frames by default', () => {
    expect(graph.nodes).toHaveLength(5000);
    expect(graph.edges).toHaveLength(6000);
    expect(graph.nodes.filter(n => n.kind === 'util/comment')).toHaveLength(30);
    expect(new Set(graph.nodes.map(n => n.id)).size).toBe(5000);
  });

  it('wires only pins that exist, each input once', () => {
    expect(
      validateDocument(doc, {nodes: baseNodes, host: {environment: 'server'}})
    ).toEqual([]);
    const inputs = graph.edges.map(e => `${e.target}:${e.targetHandle}`);
    expect(new Set(inputs).size).toBe(inputs.length);
  });

  it('passes the document schema and fits the byte limit even pretty-printed', () => {
    expect(graphDocumentSchema.safeParse(doc).success).toBe(true);
    expect(bytes(doc)).toBeLessThan(GRAPH_DOCUMENT_MAX_BYTES);
    expect(bytes(doc, 2)).toBeLessThan(GRAPH_DOCUMENT_MAX_BYTES);
  });

  it('gives the same document for the same seed and another for another seed', () => {
    expect(generateLargeDocument({nodes: 300, edges: 360, seed: 9})).toEqual(
      generateLargeDocument({nodes: 300, edges: 360, seed: 9})
    );
    expect(generateLargeDocument({nodes: 300, edges: 360, seed: 9})).not.toEqual(
      generateLargeDocument({nodes: 300, edges: 360, seed: 10})
    );
  });
});
