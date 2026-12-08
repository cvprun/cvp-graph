import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';

import {describe, expect, it} from 'vitest';

import {
  deserializeGraph,
  findDefaultEntries,
  getNodeDef,
  GraphEngine,
  graphDocumentSchema,
  normalizeDocument,
} from '@cvprun/graph/engine';

import {DEMO_SAMPLES} from '~/intake/samples';

const SAMPLES_DIR = join(__dirname, '../../public/samples');

/** 견본을 실행했을 때 로그의 마지막 줄. */
const LAST_LOG: Record<string, string> = {
  hello: 'Hello, graph!',
  loopAndVariables: 'sum of even numbers = 6',
  arrays: 'second item x 2 = 40',
  commentsAndLayout: 'called greet 2 times',
};

function read(file: string): unknown {
  return JSON.parse(readFileSync(join(SAMPLES_DIR, file), 'utf8'));
}

describe('demo samples', () => {
  it.each(DEMO_SAMPLES)('$id passes the document schema', sample => {
    expect(graphDocumentSchema.safeParse(read(sample.file)).success).toBe(true);
  });

  it.each(DEMO_SAMPLES)('$id lists its real node count, size and thumbnail', sample => {
    const document = normalizeDocument(read(sample.file));
    expect(document.graphs[0].nodes).toHaveLength(sample.nodes);
    expect(statSync(join(SAMPLES_DIR, sample.file)).size).toBe(sample.bytes);
    expect(statSync(join(SAMPLES_DIR, sample.thumb)).isFile()).toBe(true);
  });

  it.each(DEMO_SAMPLES)('$id runs to the expected last log line', async sample => {
    const {nodes, edges, variables} = deserializeGraph(
      normalizeDocument(read(sample.file)),
      getNodeDef
    );
    // 편집기가 실행 단추로 하는 것과 같다: 시작 이벤트마다 실행한다.
    const entries = findDefaultEntries(nodes).map(n => n.id);
    const result = await new GraphEngine(getNodeDef).execute(
      nodes,
      edges,
      variables,
      entries
    );
    expect(result.error).toBeUndefined();
    expect(result.logs.at(-1)?.message).toBe(LAST_LOG[sample.id]);
  });

  it('keeps every sample small', () => {
    const total = DEMO_SAMPLES.reduce(
      (sum, s) => sum + s.bytes + statSync(join(SAMPLES_DIR, s.thumb)).size,
      0
    );
    expect(total).toBeLessThan(300_000);
  });
});
