import {describe, expect, it} from 'vitest';

import {
  GRAPH_DOCUMENT_MAX_BYTES,
  emptyGraphDocument,
  normalizeDocument,
} from '@cvprun/graph/engine';

import {graphNameFromFile, readGraphFile} from '~/intake/ingest';

function jsonFile(name: string, body: unknown): File {
  return new File([JSON.stringify(body)], name, {type: 'application/json'});
}

const HELLO = {
  version: 1,
  nodes: [
    {id: 'start', kind: 'event/on-start', position: {x: 0, y: 0}, data: {values: {}}},
  ],
  edges: [],
  variables: [],
  viewport: {x: 0, y: 0, zoom: 1},
};

describe('readGraphFile', () => {
  it('reads a valid document and names it after the file', async () => {
    const result = await readGraphFile(jsonFile('hello.graph.json', HELLO));
    // 버전 1 파일은 버전 2 로 올려 읽는다.
    expect(result).toEqual({
      ok: true,
      name: 'hello',
      document: normalizeDocument(HELLO),
    });
  });

  it('accepts an empty document with a plain .json name', async () => {
    const result = await readGraphFile(
      jsonFile('빈 그래프.JSON', emptyGraphDocument())
    );
    expect(result).toMatchObject({ok: true, name: '빈 그래프'});
  });

  it('rejects broken JSON', async () => {
    const file = new File(['{"version": 1,'], 'broken.json');
    expect(await readGraphFile(file)).toEqual({
      ok: false,
      file: 'broken.json',
      reason: 'notJson',
    });
  });

  it('rejects JSON that is not a graph document', async () => {
    for (const body of [
      {...HELLO, version: 3},
      {...HELLO, version: 2},
      {...HELLO, nodes: 'x'},
      [1, 2],
    ]) {
      expect(await readGraphFile(jsonFile('other.json', body))).toMatchObject({
        ok: false,
        reason: 'notGraph',
      });
    }
  });

  it('rejects files over the size limit without reading them', async () => {
    const file = new File([new Uint8Array(GRAPH_DOCUMENT_MAX_BYTES + 1)], 'big.json');
    expect(await readGraphFile(file)).toMatchObject({ok: false, reason: 'tooLarge'});
  });

  it('rejects files that are not JSON', async () => {
    const file = new File(['x'], 'image.png', {type: 'image/png'});
    expect(await readGraphFile(file)).toEqual({
      ok: false,
      file: 'image.png',
      reason: 'unsupported',
    });
  });
});

describe('graphNameFromFile', () => {
  it('drops .graph.json and .json', () => {
    expect(graphNameFromFile('a.graph.json')).toBe('a');
    expect(graphNameFromFile('a.json')).toBe('a');
    expect(graphNameFromFile('a.b.json')).toBe('a.b');
  });

  it('keeps the file name when nothing is left', () => {
    expect(graphNameFromFile('.json')).toBe('.json');
  });
});
