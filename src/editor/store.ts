import {createStore, type StoreApi} from 'zustand/vanilla';

import {
  MAIN_GRAPH_ID,
  type GraphDocument,
  type GraphVariable,
  type SerializedEdge,
  type SerializedNode,
} from '@/core/document';
import {
  createDefResolver,
  createFunction,
  extractFunction,
  updateFunctionSignature,
  type DefResolver,
  type ExtractResult,
  type SignatureChange,
} from '@/core/functions';
import type {NodeDef} from '@/core/schema';
import {defaultValueForType, nextVariableName} from '@/core/variables';
import * as ops from '@/editor/document-ops';

/**
 * 새 편집기의 상태. 편집기 하나에 스토어 하나다(`createEditorStore`). 문서 v2 전체를 쥐고 열린 그래프 하나를 고친다.
 * 문서는 바꾸지 않는 값이라 되돌리기는 전의 문서를 쌓는다. 끌기처럼 이어지는 동작은 `beginGesture` · `endGesture`
 * 사이를 한 번의 되돌리기로 묶는다.
 */

export const HISTORY_LIMIT = 100;

export interface EditorState {
  document: GraphDocument;
  /**
   * 이어지는 동작(끌기)이 끝난 문서. 끌기 중에는 시작 전 문서에 머물고 끝나면 `document` 를 따라잡는다. 문제 검사 ·
   * 바깥 알림(`onDocumentChange`) · 미니맵처럼 매 움직임을 따라갈 필요가 없는 것이 이것을 본다.
   */
  settled: GraphDocument;
  /** 열린 그래프. */
  graphId: string;
  /** 탭으로 연 그래프들(처음은 `main`). */
  tabs: readonly string[];
  selectedNodes: ReadonlySet<string>;
  selectedEdges: ReadonlySet<string>;
  past: readonly GraphDocument[];
  future: readonly GraphDocument[];
  readOnly: boolean;
}

export type SelectMode = 'replace' | 'add' | 'toggle';

export interface EditorActions {
  resolver(): DefResolver;
  setReadOnly(readOnly: boolean): void;
  /** 그래프를 열고 탭에 없으면 더한다. */
  openGraph(graphId: string): void;
  /** 탭을 닫는다. `main` 은 닫지 않는다. 열린 탭을 닫으면 앞 탭을 연다. */
  closeTab(graphId: string): void;

  select(nodes: Iterable<string>, edges?: Iterable<string>, mode?: SelectMode): void;
  selectAll(): void;
  clearSelection(): void;

  /** 이어지는 동작(끌기)의 시작. 끝날 때까지의 바뀜이 되돌리기 한 번이다. */
  beginGesture(): void;
  endGesture(): void;

  moveNodes(ids: Iterable<string>, dx: number, dy: number): void;
  placeNodes(positions: ReadonlyMap<string, {x: number; y: number}>): void;
  connect(from: ops.Pin, to: ops.Pin): boolean;
  /** 핀에 이은 연결선을 다 끊는다. */
  disconnectPin(pin: ops.Pin, side: 'in' | 'out'): void;
  /** 연결선의 한쪽 끝을 다른 핀으로 옮긴다(`side` 는 옮기는 끝). */
  rewire(edgeIds: readonly string[], side: 'in' | 'out', pin: ops.Pin): void;
  removeEdges(ids: Iterable<string>): void;
  setNodeValue(nodeId: string, key: string, value: unknown): void;
  addNode(node: Omit<SerializedNode, 'id'>): string | null;
  deleteSelection(): void;
  copySelection(): void;
  /** 클립보드를 `at`(세계 좌표, 맨 왼쪽 위)에 붙인다. */
  paste(at: {x: number; y: number}): void;
  duplicateSelection(): void;
  undo(): void;
  redo(): void;
  /** 새 전역 변수(이름은 `varN`, 타입 float). 만든 id. */
  addVariable(variable?: Partial<Omit<GraphVariable, 'id'>>): string | null;
  updateVariable(id: string, patch: Partial<Omit<GraphVariable, 'id'>>): void;
  removeVariable(id: string): void;
  /** 새 함수를 만들고 연다. 만든 함수 id. */
  createFunction(name: string): string | null;
  removeFunction(functionId: string): void;
  /** 함수를 복제하고 연다. */
  duplicateFunction(functionId: string): string | null;
  /** 서명을 고친다(호출 노드 · 본문의 입력 · 반환을 함께). 끊긴 연결선을 돌려준다. */
  updateSignature(
    functionId: string,
    change: SignatureChange
  ): {graphId: string; edge: SerializedEdge}[];
  setFunctionVariables(functionId: string, variables: GraphVariable[]): void;
  /** 고른 노드를 함수로 묶는다. */
  extractSelection(name: string): ExtractResult;
  /**
   * 문서를 고치는 함수로 한 번에 고친다(되돌리기 한 번). `select` 를 주면 그것을 고른다. 고쳤으면 true.
   */
  edit(
    update: EditUpdate,
    select?: {nodes?: Iterable<string>; edges?: Iterable<string>}
  ): boolean;
}

export type EditUpdate = (
  doc: GraphDocument,
  graphId: string,
  context: {resolver: DefResolver; makeId: ops.IdMaker}
) => GraphDocument;

export type EditorStore = StoreApi<EditorState & EditorActions>;

/** 편집기 사이에 함께 쓰는 클립보드(다른 그래프 · 편집기로 붙일 수 있다). */
let clipboard: ops.GraphClipboard | null = null;

export function editorClipboard(): ops.GraphClipboard | null {
  return clipboard;
}

export interface EditorStoreOptions {
  document: GraphDocument;
  nodes: readonly NodeDef[];
  graphId?: string;
  readOnly?: boolean;
  /** 시험에서 id 를 정한다. */
  makeId?: ops.IdMaker;
}

export function createEditorStore(options: EditorStoreOptions): EditorStore {
  const byKind = new Map(options.nodes.map(def => [def.kind, def]));
  const makeId = options.makeId ?? ops.makeId;
  let resolverCache: {
    functions: GraphDocument['functions'];
    resolver: DefResolver;
  } | null = null;
  let gestureBase: GraphDocument | null = null;

  return createStore<EditorState & EditorActions>()((set, get) => {
    /** 문서에 없는 그래프의 탭을 닫고, 열린 그래프가 없어졌으면 이벤트 그래프를 연다. */
    const openable = (doc: GraphDocument): Partial<EditorState> => {
      const {graphId, tabs} = get();
      const exists = (id: string) => ops.graphOf(doc, id) !== undefined;
      const kept = tabs.filter(exists);
      if (exists(graphId) && kept.length === tabs.length) return {};
      return exists(graphId)
        ? {tabs: kept}
        : {
            tabs: kept,
            graphId: MAIN_GRAPH_ID,
            selectedNodes: new Set(),
            selectedEdges: new Set(),
          };
    };
    /** 문서를 바꾸고 되돌리기에 쌓는다. 읽기 전용이거나 바뀌지 않았으면 아무것도 안 한다. */
    const commit = (next: GraphDocument, extra: Partial<EditorState> = {}) => {
      const state = get();
      if (state.readOnly || next === state.document) return false;
      if (gestureBase) {
        set({document: next, ...extra, ...openable(next)});
        return true;
      }
      set({
        document: next,
        settled: next,
        past: [...state.past, state.document].slice(-HISTORY_LIMIT),
        future: [],
        ...extra,
        ...openable(next),
      });
      return true;
    };
    /** 문서에 없는 것을 고름에서 뺀다. */
    const prune = (doc: GraphDocument, graphId: string) => {
      const body = ops.graphOf(doc, graphId);
      const nodes = new Set(body?.nodes.map(n => n.id));
      const edges = new Set(body?.edges.map(e => e.id));
      const {selectedNodes, selectedEdges} = get();
      return {
        selectedNodes: new Set([...selectedNodes].filter(id => nodes.has(id))),
        selectedEdges: new Set([...selectedEdges].filter(id => edges.has(id))),
      };
    };

    return {
      document: options.document,
      settled: options.document,
      graphId: options.graphId ?? MAIN_GRAPH_ID,
      tabs: [...new Set([MAIN_GRAPH_ID, options.graphId ?? MAIN_GRAPH_ID])],
      selectedNodes: new Set(),
      selectedEdges: new Set(),
      past: [],
      future: [],
      readOnly: options.readOnly ?? false,

      resolver() {
        const {functions} = get().document;
        if (resolverCache?.functions !== functions) {
          resolverCache = {
            functions,
            resolver: createDefResolver(k => byKind.get(k), functions),
          };
        }
        return resolverCache.resolver;
      },
      setReadOnly(readOnly) {
        set({readOnly});
      },
      openGraph(graphId) {
        if (!ops.graphOf(get().document, graphId)) return;
        const {tabs} = get();
        if (graphId === get().graphId && tabs.includes(graphId)) return;
        set({
          graphId,
          tabs: tabs.includes(graphId) ? tabs : [...tabs, graphId],
          selectedNodes: new Set(),
          selectedEdges: new Set(),
        });
      },
      closeTab(graphId) {
        const {tabs, graphId: open} = get();
        const at = tabs.indexOf(graphId);
        if (graphId === MAIN_GRAPH_ID || at < 0) return;
        const next = tabs.filter(id => id !== graphId);
        if (open !== graphId) {
          set({tabs: next});
          return;
        }
        set({
          tabs: next,
          graphId: next[Math.max(0, at - 1)] ?? MAIN_GRAPH_ID,
          selectedNodes: new Set(),
          selectedEdges: new Set(),
        });
      },

      select(nodes, edges = [], mode = 'replace') {
        const state = get();
        const pickNodes = new Set(nodes);
        const pickEdges = new Set(edges);
        if (mode === 'replace') {
          set({selectedNodes: pickNodes, selectedEdges: pickEdges});
          return;
        }
        const merge = (current: ReadonlySet<string>, pick: Set<string>) => {
          const out = new Set(current);
          for (const id of pick) {
            if (mode === 'toggle' && out.has(id)) out.delete(id);
            else out.add(id);
          }
          return out;
        };
        set({
          selectedNodes: merge(state.selectedNodes, pickNodes),
          selectedEdges: merge(state.selectedEdges, pickEdges),
        });
      },
      selectAll() {
        const body = ops.graphOf(get().document, get().graphId);
        set({
          selectedNodes: new Set(body?.nodes.map(n => n.id)),
          selectedEdges: new Set(),
        });
      },
      clearSelection() {
        set({selectedNodes: new Set(), selectedEdges: new Set()});
      },

      beginGesture() {
        gestureBase ??= get().document;
      },
      endGesture() {
        const base = gestureBase;
        gestureBase = null;
        const {document, past} = get();
        if (!base || base === document) return;
        set({
          settled: document,
          past: [...past, base].slice(-HISTORY_LIMIT),
          future: [],
        });
      },

      moveNodes(ids, dx, dy) {
        const {document, graphId} = get();
        commit(ops.moveNodes(document, graphId, ids, dx, dy));
      },
      placeNodes(positions) {
        const {document, graphId} = get();
        commit(ops.placeNodes(document, graphId, positions));
      },
      connect(from, to) {
        const {document, graphId} = get();
        return commit(
          ops.connect(document, graphId, get().resolver(), from, to, makeId)
        );
      },
      disconnectPin(pin, side) {
        const {document, graphId} = get();
        const body = ops.graphOf(document, graphId);
        if (!body) return;
        const ids = ops.edgesAt(body, pin, side).map(e => e.id);
        commit(ops.removeEdges(document, graphId, ids), prune(document, graphId));
      },
      rewire(edgeIds, side, pin) {
        const {document, graphId} = get();
        const body = ops.graphOf(document, graphId);
        if (!body) return;
        const moving = body.edges.filter(e => edgeIds.includes(e.id));
        let next = ops.removeEdges(document, graphId, edgeIds);
        let moved = 0;
        for (const e of moving) {
          const from = side === 'out' ? pin : {node: e.source, handle: e.sourceHandle};
          const to = side === 'in' ? pin : {node: e.target, handle: e.targetHandle};
          const before = next;
          next = ops.connect(next, graphId, get().resolver(), from, to, makeId);
          if (next !== before) moved++;
        }
        // 하나도 잇지 못하면 그대로 둔다.
        if (moved === 0) return;
        commit(next, prune(next, graphId));
      },
      removeEdges(ids) {
        const {document, graphId} = get();
        const next = ops.removeEdges(document, graphId, ids);
        commit(next, prune(next, graphId));
      },
      setNodeValue(nodeId, key, value) {
        const {document, graphId} = get();
        commit(ops.setNodeValue(document, graphId, nodeId, key, value));
      },
      addNode(node) {
        const {document, graphId} = get();
        if (get().readOnly) return null;
        const result = ops.addNode(document, graphId, node, makeId);
        commit(result.doc, {
          selectedNodes: new Set([result.id]),
          selectedEdges: new Set(),
        });
        return result.id;
      },
      deleteSelection() {
        const {document, graphId, selectedNodes, selectedEdges} = get();
        const next = ops.removeNodes(
          ops.removeEdges(document, graphId, selectedEdges),
          graphId,
          selectedNodes
        );
        commit(next, {selectedNodes: new Set(), selectedEdges: new Set()});
      },
      copySelection() {
        const {document, graphId, selectedNodes} = get();
        const copied = ops.copyNodes(document, graphId, selectedNodes);
        if (copied) clipboard = copied;
      },
      paste(at) {
        const {document, graphId} = get();
        if (!clipboard || get().readOnly) return;
        const result = ops.pasteNodes(document, graphId, clipboard, at, makeId);
        commit(result.doc, {
          selectedNodes: new Set(result.ids),
          selectedEdges: new Set(),
        });
      },
      duplicateSelection() {
        const {document, graphId, selectedNodes} = get();
        const copied = ops.copyNodes(document, graphId, selectedNodes);
        const body = ops.graphOf(document, graphId);
        if (!copied || !body) return;
        const picked = body.nodes.filter(n => selectedNodes.has(n.id));
        const at = {
          x: Math.min(...picked.map(n => n.position.x)) + 32,
          y: Math.min(...picked.map(n => n.position.y)) + 32,
        };
        const result = ops.pasteNodes(document, graphId, copied, at, makeId);
        commit(result.doc, {
          selectedNodes: new Set(result.ids),
          selectedEdges: new Set(),
        });
      },
      edit(update, select) {
        const {document, graphId} = get();
        const next = update(document, graphId, {resolver: get().resolver(), makeId});
        if (next === document) return false;
        const picked = select
          ? {
              selectedNodes: new Set(select.nodes ?? []),
              selectedEdges: new Set(select.edges ?? []),
            }
          : prune(next, graphId);
        return commit(next, picked);
      },
      addVariable(variable = {}) {
        const {document, readOnly} = get();
        if (readOnly) return null;
        const type = variable.type ?? 'float';
        const id = makeId('v');
        commit(
          ops.addVariable(document, {
            id,
            name: variable.name ?? nextVariableName(document.variables),
            type,
            value: variable.value ?? defaultValueForType(type),
            ...(variable.description ? {description: variable.description} : {}),
          })
        );
        return id;
      },
      createFunction(name) {
        if (get().readOnly) return null;
        let created;
        try {
          created = createFunction(get().document, {name});
        } catch {
          return null;
        }
        commit(created.doc);
        get().openGraph(created.functionId);
        return created.functionId;
      },
      removeFunction(functionId) {
        commit(ops.removeFunction(get().document, functionId));
      },
      duplicateFunction(functionId) {
        if (get().readOnly) return null;
        const copied = ops.duplicateFunction(get().document, functionId, makeId);
        if (!copied) return null;
        commit(copied.doc);
        const fn = copied.doc.functions.find(f => f.id === copied.functionId);
        if (fn) get().openGraph(fn.graph);
        return copied.functionId;
      },
      updateSignature(functionId, change) {
        const before = get().document;
        let next: GraphDocument;
        try {
          next = updateFunctionSignature(before, functionId, change, kind =>
            byKind.get(kind)
          );
        } catch {
          return [];
        }
        if (!commit(next)) return [];
        const kept = new Set(next.graphs.flatMap(g => g.edges.map(e => e.id)));
        return before.graphs.flatMap(g =>
          g.edges.filter(e => !kept.has(e.id)).map(edge => ({graphId: g.id, edge}))
        );
      },
      setFunctionVariables(functionId, variables) {
        commit(ops.setFunctionVariables(get().document, functionId, variables));
      },
      extractSelection(name) {
        const {document, graphId, selectedNodes, readOnly} = get();
        if (readOnly) return {ok: false, reason: 'empty'};
        const result = extractFunction(document, graphId, [...selectedNodes], {
          name,
          lookup: kind => byKind.get(kind),
        });
        if (result.ok)
          commit(result.doc, {
            selectedNodes: new Set([result.callNodeId]),
            selectedEdges: new Set(),
          });
        return result;
      },
      updateVariable(id, patch) {
        commit(ops.updateVariable(get().document, id, patch));
      },
      removeVariable(id) {
        commit(ops.removeVariable(get().document, id));
      },
      undo() {
        const {past, future, document, graphId, readOnly} = get();
        if (readOnly || past.length === 0) return;
        const prev = past[past.length - 1];
        set({
          document: prev,
          settled: prev,
          past: past.slice(0, -1),
          future: [document, ...future].slice(0, HISTORY_LIMIT),
          ...prune(prev, graphId),
          ...openable(prev),
        });
      },
      redo() {
        const {past, future, document, graphId, readOnly} = get();
        if (readOnly || future.length === 0) return;
        const next = future[0];
        set({
          document: next,
          settled: next,
          past: [...past, document].slice(-HISTORY_LIMIT),
          future: future.slice(1),
          ...prune(next, graphId),
          ...openable(next),
        });
      },
    };
  });
}
