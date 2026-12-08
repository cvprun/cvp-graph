import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';

import {useStore} from 'zustand';

import type {GraphDocument, GraphDocumentV1} from '@/core/document';
import {MAIN_GRAPH_ID} from '@/core/document';
import {resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import type {NodeDef} from '@/core/schema';
import {normalizeDocument} from '@/core/serialization';
import GraphCanvasNext from '@/editor/canvas/GraphCanvasNext';
import type {CanvasHandle, CanvasInteraction} from '@/editor/canvas/interaction';
import type {CanvasDecor} from '@/editor/canvas/renderer';
import {Scene} from '@/editor/canvas/scene';
import {functionOfGraph, graphOf} from '@/editor/document-ops';
import {createEditorStore, type EditorStore} from '@/editor/store';
import {useCanvasEditing} from '@/editor/useCanvasEditing';
import {useQuickEdit, type QuickEdit} from '@/editor/useQuickEdit';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {baseNodes} from '@/nodes';
import {cn} from '@/ui/cn';

/**
 * 새 편집기(만드는 중, docs/plans/blueprint-editor.md). phase 22 에서 `GraphEditor` 를 이것으로 바꾸고 이 이름은
 * 지운다. 편집기마다 스토어(`createEditorStore`)가 하나 있어 한 페이지에 여럿을 둘 수 있다.
 */
export interface GraphEditorNextProps {
  /** 그래프를 가리키는 키. 바뀌면 `initialDocument` 를 다시 읽고 되돌리기 기록을 비운다. */
  graphKey: string;
  initialDocument: GraphDocument | GraphDocumentV1;
  /** 처음 열 그래프. 기본 `main`. */
  graphId?: string;
  /** 보기만 한다: 고르기 · 복사 · 화면 옮기기만 된다. */
  readOnly?: boolean;
  /** 문서가 바뀔 때마다(고르기 · 화면 옮기기는 빼고) 부른다. */
  onDocumentChange?(document: GraphDocument): void;
  nodes?: readonly NodeDef[];
  className?: string;
}

/** 열린 그래프의 장면. 그래프 · 번역 · 함수 · 변수가 같으면 장면을 이어 쓰고 바뀐 노드만 고친다. */
function useScene(store: EditorStore, nodes: readonly NodeDef[]) {
  const {t} = useGraphI18n();
  const document = useStore(store, s => s.document);
  const graphId = useStore(store, s => s.graphId);
  const {functions, variables} = document;
  const scene = useMemo(() => {
    return new Scene(graphId, store.getState().resolver(), {
      functionId: functionOfGraph(store.getState().document, graphId),
      variables,
      nodeLabel: def => resolveNodeLabel(def, t),
      portLabel: port => resolvePortLabel(port, t),
    });
    // 함수 목록 · 변수 · 노드 정의가 바뀌면 해석기와 이름이 바뀐다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, graphId, nodes, t, functions, variables]);
  const body = graphOf(document, graphId);
  const version = useMemo(() => {
    if (body) scene.sync(body);
    return scene.version;
  }, [scene, body]);
  return {scene, version};
}

export default function GraphEditorNext({
  graphKey,
  initialDocument,
  graphId = MAIN_GRAPH_ID,
  readOnly = false,
  onDocumentChange,
  nodes = baseNodes,
  className,
}: GraphEditorNextProps) {
  // graphKey 가 같으면 처음 문서를 다시 읽지 않는다(GraphEditor 와 같다).
  const [store] = useStoreFor(graphKey, () =>
    createEditorStore({
      document: normalizeDocument(initialDocument),
      nodes,
      graphId,
      readOnly,
    })
  );

  useEffect(() => {
    store.getState().setReadOnly(readOnly);
  }, [store, readOnly]);

  const onChangeRef = useRef(onDocumentChange);
  useEffect(() => {
    onChangeRef.current = onDocumentChange;
  });
  useEffect(
    () =>
      store.subscribe((state, prev) => {
        if (state.document !== prev.document) onChangeRef.current?.(state.document);
      }),
    [store]
  );

  const {scene, version} = useScene(store, nodes);
  const canvasRef = useRef<CanvasHandle>(null);
  const openFinderRef = useRef<QuickEdit['openFinder'] | null>(null);
  const editing = useCanvasEditing(store, scene, {
    onWireDropEmpty: (pin, side, type, at) =>
      openFinderRef.current?.(at, {pin, side, type}),
  });
  const quick = useQuickEdit(store, scene, nodes, canvasRef, editing.pointer);
  useLayoutEffect(() => {
    openFinderRef.current = quick.openFinder;
  });
  const interaction = useMemo<CanvasInteraction>(
    () => ({
      ...editing.interaction,
      ...quick.interaction,
      keyDown: e =>
        (quick.interaction.keyDown?.(e) ?? false) ||
        (editing.interaction.keyDown?.(e) ?? false),
    }),
    [editing.interaction, quick.interaction]
  );
  const selectedNodes = useStore(store, s => s.selectedNodes);
  const selectedEdges = useStore(store, s => s.selectedEdges);
  const viewport = useStore(store, s => graphOf(s.document, s.graphId)?.viewport);
  const decor = useMemo<CanvasDecor>(
    () => ({selectedNodes, selectedEdges, ...editing.decor}),
    [selectedNodes, selectedEdges, editing.decor]
  );
  const selection = useMemo(() => [...selectedNodes], [selectedNodes]);
  const fresh =
    !viewport || (viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1);

  return (
    <div
      className={cn('h-full w-full bg-background', className)}
      data-graph-key={graphKey}
      data-read-only={readOnly || undefined}
    >
      <GraphCanvasNext
        key={`${graphKey}:${scene.graphId}`}
        scene={scene}
        version={version}
        initialViewport={fresh ? undefined : viewport}
        selection={selection}
        decor={decor}
        handleRef={canvasRef}
        interaction={interaction}
        layerOverlay={
          <>
            {editing.overlay}
            {quick.layerOverlay}
          </>
        }
        overlay={quick.overlay}
        onValueChange={
          readOnly
            ? undefined
            : (nodeId, key, value) => store.getState().setNodeValue(nodeId, key, value)
        }
      />
    </div>
  );
}

/** 키마다 하나 만드는 값. 키가 바뀌면 새로 만든다. */
function useStoreFor<T>(key: string, create: () => T): [T] {
  const [entry, setEntry] = useState(() => ({key, value: create()}));
  if (entry.key !== key) {
    const next = {key, value: create()};
    setEntry(next);
    return [next.value];
  }
  return [entry.value];
}
