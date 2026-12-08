import {describe, expect, it, vi} from 'vitest';

import {emptyGraphDocument, type GraphDocumentBody} from '@cvprun/graph/engine';

import {createGraphStore, exportFileName, newGraphDocument} from '~/store/graph';

function withNode(): GraphDocumentBody {
  const doc = emptyGraphDocument();
  doc.graphs[0].nodes = [
    {id: 'n1', kind: 'event/on-start', position: {x: 0, y: 0}, data: {values: {}}},
  ];
  return doc;
}

describe('graph store', () => {
  it('starts empty', () => {
    const store = createGraphStore();
    expect(store.getState()).toEqual({graph: null, dirty: false});
  });

  it('opens a graph with a new key every time', () => {
    const store = createGraphStore();
    store.open('a', emptyGraphDocument());
    const first = store.getState().graph!.key;
    store.open('a', emptyGraphDocument());
    expect(store.getState().graph!.key).not.toBe(first);
    expect(store.getState().graph!.name).toBe('a');
    expect(store.getState().dirty).toBe(false);
  });

  it('marks the graph dirty on update and clears it on export', () => {
    const store = createGraphStore();
    store.open('a', emptyGraphDocument());
    const key = store.getState().graph!.key;
    store.update(withNode());
    expect(store.getState().dirty).toBe(true);
    expect(store.getState().graph!.document.graphs[0].nodes).toHaveLength(1);
    // 문서가 바뀌어도 편집기를 다시 채우지 않는다.
    expect(store.getState().graph!.key).toBe(key);
    store.markExported();
    expect(store.getState().dirty).toBe(false);
  });

  it('opening another graph clears the dirty flag', () => {
    const store = createGraphStore();
    store.open('a', emptyGraphDocument());
    store.update(withNode());
    store.open('b', emptyGraphDocument());
    expect(store.getState().dirty).toBe(false);
    expect(store.getState().graph!.document.graphs[0].nodes).toEqual([]);
  });

  it('renames without marking the graph dirty', () => {
    const store = createGraphStore();
    store.open('a', emptyGraphDocument());
    store.rename('b');
    expect(store.getState().graph!.name).toBe('b');
    expect(store.getState().dirty).toBe(false);
  });

  it('ignores updates when no graph is open', () => {
    const store = createGraphStore();
    store.update(withNode());
    store.rename('b');
    expect(store.getState()).toEqual({graph: null, dirty: false});
  });

  it('notifies subscribers until they unsubscribe', () => {
    const store = createGraphStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.open('a', emptyGraphDocument());
    unsubscribe();
    store.close();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState().graph).toBeNull();
  });
});

describe('exportFileName', () => {
  it('adds the .graph.json extension', () => {
    expect(exportFileName('반복 견본')).toBe('반복 견본.graph.json');
  });

  it('replaces characters that file names cannot hold', () => {
    expect(exportFileName('a/b:c*?')).toBe('a-b-c--.graph.json');
  });

  it('falls back to graph when the name is blank', () => {
    expect(exportFileName('   ')).toBe('graph.graph.json');
  });
});

describe('newGraphDocument', () => {
  it('equals the library empty document', () => {
    expect(newGraphDocument()).toEqual(emptyGraphDocument());
  });
});
