/**
 * 데모 앱의 지금 그래프(메모리에만 있다). 그래프는 한 번에 하나다. `useSyncExternalStore` 로 읽는다.
 * 저장은 내보내기(`.graph.json` 내려받기)뿐이다. 내보낸 뒤 바뀌었으면 `dirty` 다.
 */
import {useSyncExternalStore} from 'react';

import {GRAPH_DOCUMENT_VERSION, type GraphDocumentBody} from '@cvprun/graph/engine';

export interface OpenGraph {
  /** 편집기의 `graphKey`. 그래프를 열 때마다 새로 받는다(같은 파일을 다시 열어도 새로 읽는다). */
  key: string;
  /** 내보낼 파일 이름의 바탕. 문서에는 들지 않는다. */
  name: string;
  document: GraphDocumentBody;
}

export interface GraphState {
  graph: OpenGraph | null;
  /** 마지막으로 열거나 내보낸 뒤 문서가 바뀌었는가. */
  dirty: boolean;
}

export interface GraphStore {
  getState(): GraphState;
  subscribe(listener: () => void): () => void;
  /** 그래프를 연다(지금 그래프를 바꾼다). */
  open(name: string, document: GraphDocumentBody): void;
  /** 편집기가 알린 문서를 둔다. */
  update(document: GraphDocumentBody): void;
  rename(name: string): void;
  markExported(): void;
  close(): void;
}

const INITIAL: GraphState = {graph: null, dirty: false};

export function createGraphStore(): GraphStore {
  let state = INITIAL;
  let opened = 0;
  const listeners = new Set<() => void>();
  const set = (next: GraphState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open(name, document) {
      opened++;
      set({graph: {key: `graph-${opened}`, name, document}, dirty: false});
    },
    update(document) {
      if (!state.graph) return;
      set({graph: {...state.graph, document}, dirty: true});
    },
    rename(name) {
      if (!state.graph || state.graph.name === name) return;
      set({...state, graph: {...state.graph, name}});
    },
    markExported() {
      if (state.dirty) set({...state, dirty: false});
    },
    close() {
      set(INITIAL);
    },
  };
}

/** 앱의 스토어. 시험은 `close()` 로 비운다. */
export const graphStore = createGraphStore();

export function useGraphState(store: GraphStore = graphStore): GraphState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** 내보낼 파일 이름. 파일 이름에 못 쓰는 글자는 `-` 로 바꾸고, 비면 `graph` 다. */
export function exportFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- 제어 문자도 파일 이름에 못 쓴다.
  const safe = name.replace(/[\u0000-\u001f\\/:*?"<>|]/g, '-').trim();
  return `${safe || 'graph'}.graph.json`;
}

/**
 * 새 그래프의 빈 문서. 라이브러리의 `emptyGraphDocument` 와 같다. 그것은 문서 스키마(zod)와 한 모듈에 있어, 쓰면
 * 첫 화면 조각에 zod 가 든다(파일 읽기는 처음 쓸 때 읽는다).
 */
export function newGraphDocument(): GraphDocumentBody {
  return {
    version: GRAPH_DOCUMENT_VERSION,
    graphs: [{id: 'main', nodes: [], edges: [], viewport: {x: 0, y: 0, zoom: 1}}],
    functions: [],
    variables: [],
  };
}
