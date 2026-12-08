import {type ReactNode, useEffect, useLayoutEffect, useRef} from 'react';

import {Group, Panel, Separator, useDefaultLayout} from 'react-resizable-panels';

import EditorToolbar from '@/components/editor/EditorToolbar';
import ExecutionLog from '@/components/editor/ExecutionLog';
import GraphCanvas, {type GraphColorMode} from '@/components/editor/GraphCanvas';
import NodeInspector from '@/components/editor/NodeInspector';
import NodePalette from '@/components/editor/NodePalette';
import VariablesPanel from '@/components/editor/VariablesPanel';
import {GraphReadOnlyContext} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {hasDocumentChange} from '@/core/document-change';
import {baseNodes} from '@/nodes';
import {getNodeDef, setActiveNodeDefs} from '@/nodes/registry';
import type {RuntimeHost} from '@/core/host';
import type {NodeDef} from '@/core/schema';
import {
  deserializeGraph,
  normalizeDocument,
  serializeGraph,
} from '@/core/serialization';
import {functionModels} from '@/runtime/engine';
import {setEditorFunctions, setEditorHost, useGraphEditor} from '@/store/graph-editor';
import type {GraphDocumentBody, GraphDocumentV1} from '@/core/document';
import {cn} from '@/ui/cn';

// 패널 크기 저장 키는 graph.cvp.run(과 app.cvp.run)과 같다.
const HORIZONTAL_LAYOUT_ID = 'cvp-graph-editor-h';
const VERTICAL_LAYOUT_ID = 'cvp-graph-editor-v';
const LEFT_LAYOUT_ID = 'cvp-graph-editor-left';
const HORIZONTAL_PANEL_IDS = ['palette', 'center', 'inspector'];
const VERTICAL_PANEL_IDS = ['canvas', 'log'];
const LEFT_PANEL_IDS = ['nodes', 'variables'];

/** 패널 크기를 기억하지 않는 저장소. `useDefaultLayout` 은 저장소를 주지 않으면 `localStorage` 를 쓴다. */
const NO_STORAGE: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => null,
  setItem: () => undefined,
};

/** 팔레트에서 두 번 누른 노드를 놓는 자리(graph.cvp.run 과 같다). */
const PICK_POSITION = {x: 320, y: 180};

function addNodeAtCenter(kind: string) {
  useGraphEditor.getState().addNode(kind, PICK_POSITION);
}

const SEPARATOR_CLASS = 'bg-border transition-colors hover:bg-ring active:bg-ring';
/** 검사기 · 변수 패널을 읽기 전용으로 한꺼번에 막는다. `fieldset` 의 기본 테두리 · 여백은 지운다. */
const FIELDSET_CLASS = 'm-0 h-full min-w-0 border-0 p-0';

export interface GraphEditorProps {
  /** 그래프를 가리키는 키. 바뀌면 `initialDocument` 를 다시 읽고 되돌리기 기록을 비운다. */
  graphKey: string;
  /** 처음 문서(버전 1 도 받는다). `graphKey` 가 같으면 다시 읽지 않는다. */
  initialDocument: GraphDocumentBody | GraphDocumentV1;
  /** 읽기 전용. 팔레트 · 검사기의 입력과 캔버스의 편집을 막는다. 실행은 된다. */
  readOnly?: boolean;
  /** 문서가 바뀔 때마다 정규화한 문서로 부른다(뷰포트만 바뀐 것은 부르지 않는다, `hasDocumentChange`). */
  onDocumentChange?(document: GraphDocumentBody): void;
  /** 도구 줄의 오른쪽 끝에 그릴 것(저장 단추 · 저장 상태 등). */
  toolbarEnd?: ReactNode;
  /** xyflow 의 색 모드. 기본 `'system'`. */
  colorMode?: GraphColorMode;
  /** 패널 크기를 기억할 저장소. 주지 않으면 기억하지 않는다. */
  layoutStorage?: Pick<Storage, 'getItem' | 'setItem'>;
  /**
   * 쓸 노드. 기본은 기본 노드(`baseNodes`)다. 커스텀 노드를 더하려면 `[...baseNodes, myNode]` 를 넘긴다. 같은 배열을
   * 넘기는 동안은 다시 만들지 않으므로 렌더마다 새 배열을 만들지 않는다.
   */
  nodes?: readonly NodeDef[];
  /** 실행에 쓸 호스트(docs/guides/custom-nodes.md). 기본은 이 브라우저다. */
  host?: RuntimeHost;
  className?: string;
}

/**
 * 그래프 편집기(docs/guides/api.md). 도구 줄 · 노드 팔레트와 변수 · 캔버스와 실행 기록 · 검사기를 크기를 바꿀 수
 * 있는 패널로 놓는다. graph.cvp.run 의 편집기 페이지에서 서버 호출 · 자동 저장 · 저장 충돌 · 떠나기 확인을 뺀
 * 것이다. 문서는 `graphKey` 마다 한 번 편집기에 채우고, 바뀌면 `onDocumentChange` 로 알린다. 저장은 host 가 한다.
 *
 * 편집 상태는 모듈 수준의 스토어(`useGraphEditor`) 하나에 있다. 한 페이지에 편집기 하나만 그린다.
 */
export default function GraphEditor({
  graphKey,
  initialDocument,
  readOnly = false,
  onDocumentChange,
  toolbarEnd,
  colorMode = 'system',
  layoutStorage,
  nodes = baseNodes,
  host,
  className,
}: GraphEditorProps) {
  const {t} = useGraphI18n();
  // 모듈 수준의 등록부를 그리기 전에 바꾼다. 팔레트 · 캔버스가 렌더 중에 읽는다. 같은 배열이면 아무것도 하지 않는다.
  setActiveNodeDefs(nodes);
  useEffect(() => {
    setEditorHost(host);
  }, [host]);
  /** 편집기를 채운 그래프 키. 같은 키의 새 `initialDocument` 로 다시 채우지 않는다. */
  const hydratedKeyRef = useRef<string | null>(null);
  /** 편집기를 코드가 채우는 동안 그 변경을 사용자의 편집으로 세지 않는다. */
  const suppressRef = useRef(false);
  /** 읽은 문서. 이 편집기는 이벤트 그래프만 고치고 나머지(함수 · 다른 그래프)는 여기서 지켜 그대로 내보낸다. */
  const documentRef = useRef<GraphDocumentBody | null>(null);
  // 구독은 그래프마다 한 번 건다. 콜백 · 문서는 마지막 렌더의 것을 ref 로 읽는다.
  const onDocumentChangeRef = useRef(onDocumentChange);
  const initialDocumentRef = useRef(initialDocument);
  useLayoutEffect(() => {
    onDocumentChangeRef.current = onDocumentChange;
    initialDocumentRef.current = initialDocument;
  });

  const storage = layoutStorage ?? NO_STORAGE;
  const horizontalLayout = useDefaultLayout({
    id: HORIZONTAL_LAYOUT_ID,
    panelIds: HORIZONTAL_PANEL_IDS,
    storage,
  });
  const verticalLayout = useDefaultLayout({
    id: VERTICAL_LAYOUT_ID,
    panelIds: VERTICAL_PANEL_IDS,
    storage,
  });
  const leftLayout = useDefaultLayout({
    id: LEFT_LAYOUT_ID,
    panelIds: LEFT_PANEL_IDS,
    storage,
  });

  // 그리기 전에 채운다. 캔버스가 앞 그래프 · 기본 노드를 한 번 그렸다가 바꾸지 않게 한다.
  useLayoutEffect(() => {
    if (hydratedKeyRef.current === graphKey) {
      return;
    }
    const body = normalizeDocument(initialDocumentRef.current);
    documentRef.current = body;
    const {nodes, edges, variables} = deserializeGraph(body, getNodeDef);
    setEditorFunctions(functionModels(body, getNodeDef));
    suppressRef.current = true;
    try {
      // 실행 기록 · 되돌리기 기록도 비운다.
      useGraphEditor.getState().hydrate({nodes, edges, variables});
    } finally {
      suppressRef.current = false;
    }
    hydratedKeyRef.current = graphKey;
  }, [graphKey]);

  useEffect(() => {
    return useGraphEditor.subscribe((state, prev) => {
      if (suppressRef.current || hydratedKeyRef.current !== graphKey) {
        return;
      }
      // 크기 측정 · 선택 같은 화면 상태 변화는 편집이 아니다.
      if (!hasDocumentChange(prev, state)) {
        return;
      }
      const {nodes, edges, variables} = state;
      const next = serializeGraph(
        {nodes, edges, variables},
        documentRef.current ?? undefined
      );
      documentRef.current = next;
      onDocumentChangeRef.current?.(next);
    });
  }, [graphKey]);

  return (
    <GraphReadOnlyContext.Provider value={readOnly}>
      <div
        data-testid="graph-editor"
        className={cn(
          'flex min-h-0 w-full flex-1 flex-col overflow-hidden border-t border-border bg-background text-foreground',
          className
        )}
      >
        <div className="flex h-11 shrink-0 items-center gap-3 border-b border-border px-(--page-gutter-x)">
          <EditorToolbar />
          {toolbarEnd ? (
            <div className="ml-auto flex items-center gap-2">{toolbarEnd}</div>
          ) : null}
        </div>
        {readOnly ? (
          <p
            role="status"
            className="shrink-0 border-b border-border bg-muted/40 px-(--page-gutter-x) py-1.5 text-[13px] text-muted-foreground"
          >
            {t('graphs.readOnly')}
          </p>
        ) : null}

        <Group
          id={HORIZONTAL_LAYOUT_ID}
          orientation="horizontal"
          defaultLayout={horizontalLayout.defaultLayout}
          onLayoutChanged={horizontalLayout.onLayoutChanged}
          className="min-h-0 flex-1"
        >
          <Panel id="palette" defaultSize={16} minSize={10}>
            <Group
              id={LEFT_LAYOUT_ID}
              orientation="vertical"
              defaultLayout={leftLayout.defaultLayout}
              onLayoutChanged={leftLayout.onLayoutChanged}
              className="h-full"
            >
              <Panel id="nodes" defaultSize={65} minSize={20}>
                <NodePalette onPickNode={addNodeAtCenter} />
              </Panel>
              <Separator className={cn('h-px', SEPARATOR_CLASS)} />
              <Panel id="variables" defaultSize={35} minSize={12} collapsible>
                <fieldset disabled={readOnly} className={FIELDSET_CLASS}>
                  <VariablesPanel />
                </fieldset>
              </Panel>
            </Group>
          </Panel>
          <Separator className={cn('w-px', SEPARATOR_CLASS)} />
          <Panel id="center" defaultSize={64} minSize={30}>
            <Group
              id={VERTICAL_LAYOUT_ID}
              orientation="vertical"
              defaultLayout={verticalLayout.defaultLayout}
              onLayoutChanged={verticalLayout.onLayoutChanged}
              className="h-full"
            >
              <Panel id="canvas" defaultSize={70} minSize={30}>
                {/* 그래프가 바뀌면 캔버스를 새로 만든다. 새 그래프에 맞춰 화면을 다시 맞춘다(`fitView`). */}
                <GraphCanvas key={graphKey} colorMode={colorMode} />
              </Panel>
              <Separator className={cn('h-px', SEPARATOR_CLASS)} />
              <Panel id="log" defaultSize={30} minSize={10} collapsible>
                <ExecutionLog />
              </Panel>
            </Group>
          </Panel>
          <Separator className={cn('w-px', SEPARATOR_CLASS)} />
          <Panel id="inspector" defaultSize={20} minSize={12}>
            <fieldset disabled={readOnly} className={FIELDSET_CLASS}>
              <NodeInspector />
            </fieldset>
          </Panel>
        </Group>
      </div>
    </GraphReadOnlyContext.Provider>
  );
}
