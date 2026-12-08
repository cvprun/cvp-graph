import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import {Group, Panel, Separator, useDefaultLayout} from 'react-resizable-panels';
import {useStore} from 'zustand';
import {useShallow} from 'zustand/react/shallow';

import NodePalette from '@/editor/shell/NodePalette';
import {GraphReadOnlyContext} from '@/editor/read-only';
import type {GraphDocument, GraphDocumentV1, SerializedEdge} from '@/core/document';
import {MAIN_GRAPH_ID} from '@/core/document';
import {FUNCTION_KINDS, type SignatureChange} from '@/core/functions';
import {resolveHost, type RuntimeHost} from '@/core/host';
import {resolveCategoryLabel, resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import {validateDocument} from '@/core/issues';
import {createNodeRegistry} from '@/core/registry';
import type {NodeDef} from '@/core/schema';
import {normalizeDocument} from '@/core/serialization';
import GraphCanvas from '@/editor/canvas/GraphCanvas';
import type {CanvasHandle, CanvasInteraction} from '@/editor/canvas/interaction';
import type {CanvasDecor} from '@/editor/canvas/renderer';
import {Scene} from '@/editor/canvas/scene';
import {functionOfGraph, graphOf} from '@/editor/document-ops';
import {createRunStore} from '@/editor/run-store';
import {autoLayout} from '@/editor/shell/auto-layout';
import BottomPanel, {type BottomTab, type ShellIssue} from '@/editor/shell/BottomPanel';
import CanvasControls, {BOOKMARK_KIND} from '@/editor/shell/CanvasControls';
import CommandPalette, {type PaletteItem} from '@/editor/shell/CommandPalette';
import ExportDialog from '@/editor/shell/ExportDialog';
import {formatValue} from '@/editor/shell/format-value';
import FunctionPanel from '@/editor/shell/FunctionPanel';
import GraphTabs from '@/editor/shell/GraphTabs';
import InspectorPanel from '@/editor/shell/InspectorPanel';
import Minimap from '@/editor/shell/Minimap';
import OutlinePanel from '@/editor/shell/OutlinePanel';
import StatusBar from '@/editor/shell/StatusBar';
import Toolbar from '@/editor/shell/Toolbar';
import {useGraphName} from '@/editor/shell/useGraphName';
import {createViewStore} from '@/editor/shell/view-store';
import {createEditorStore, type EditorStore} from '@/editor/store';
import {useCanvasEditing} from '@/editor/useCanvasEditing';
import {useQuickEdit, type QuickEdit} from '@/editor/useQuickEdit';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {baseNodes} from '@/nodes';
import type {DebugCommand} from '@/runtime/debug';
import {cn} from '@/ui/cn';

/**
 * 새 편집기(만드는 중, docs/plans/blueprint-editor.md). phase 22 에서 `GraphEditor` 를 이것으로 바꾸고 이 이름은
 * 지운다. 편집기마다 스토어(`createEditorStore`)가 하나 있어 한 페이지에 여럿을 둘 수 있다.
 *
 * 화면: 도구 줄 · 왼쪽(노드 팔레트 · 개요) · 가운데(그래프 탭 · 캔버스 · 아래 패널) · 오른쪽 인스펙터 · 상태 줄.
 */
export interface GraphEditorProps {
  /** 그래프를 가리키는 키. 바뀌면 `initialDocument` 를 다시 읽고 되돌리기 기록을 비운다. */
  graphKey: string;
  initialDocument: GraphDocument | GraphDocumentV1;
  /** 처음 열 그래프. 기본 `main`. */
  graphId?: string;
  /** 보기만 한다: 고르기 · 복사 · 화면 옮기기 · 실행만 된다. */
  readOnly?: boolean;
  /** 문서가 바뀔 때마다(고르기 · 화면 옮기기는 빼고) 부른다. 끌기는 놓을 때 한 번 부른다. */
  onDocumentChange?(document: GraphDocument): void;
  nodes?: readonly NodeDef[];
  /** 실행에 쓸 호스트(docs/guides/custom-nodes.md). 기본은 이 브라우저다. */
  host?: RuntimeHost;
  /** 도구 줄의 오른쪽 끝에 그릴 것(저장 단추 등). */
  toolbarEnd?: ReactNode;
  /** 패널 크기 · 미니맵을 기억할 저장소. 주지 않으면 기억하지 않는다. */
  layoutStorage?: Pick<Storage, 'getItem' | 'setItem'>;
  className?: string;
}

const HORIZONTAL_LAYOUT_ID = 'cvp-graph-shell-h';
const VERTICAL_LAYOUT_ID = 'cvp-graph-shell-v';
const LEFT_LAYOUT_ID = 'cvp-graph-shell-left';
const MINIMAP_KEY = 'cvp-graph-shell-minimap';
const NO_STORAGE: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: () => null,
  setItem: () => undefined,
};
const SEPARATOR_CLASS = 'bg-border transition-colors hover:bg-ring active:bg-ring';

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

export default function GraphEditor({
  graphKey,
  initialDocument,
  graphId = MAIN_GRAPH_ID,
  readOnly = false,
  onDocumentChange,
  nodes = baseNodes,
  host,
  toolbarEnd,
  layoutStorage,
  className,
}: GraphEditorProps) {
  const {t} = useGraphI18n();
  // graphKey 가 같으면 처음 문서를 다시 읽지 않는다(GraphEditor 와 같다).
  const [{store, run, view}] = useStoreFor(graphKey, () => ({
    store: createEditorStore({
      document: normalizeDocument(initialDocument),
      nodes,
      graphId,
      readOnly,
    }),
    run: createRunStore(),
    view: createViewStore(),
  }));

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
        // 끌기 중에는 알리지 않고 놓을 때 한 번 알린다.
        if (state.settled !== prev.settled) onChangeRef.current?.(state.settled);
      }),
    [store]
  );

  const storage = layoutStorage ?? NO_STORAGE;
  const horizontalLayout = useDefaultLayout({
    id: HORIZONTAL_LAYOUT_ID,
    panelIds: ['left', 'center', 'inspector'],
    storage,
  });
  const verticalLayout = useDefaultLayout({
    id: VERTICAL_LAYOUT_ID,
    panelIds: ['canvas', 'bottom'],
    storage,
  });
  const leftLayout = useDefaultLayout({
    id: LEFT_LAYOUT_ID,
    panelIds: ['palette', 'outline'],
    storage,
  });
  const [minimap, setMinimap] = useState(() => storage.getItem(MINIMAP_KEY) !== '0');
  const toggleMinimap = (on: boolean) => {
    setMinimap(on);
    storage.setItem(MINIMAP_KEY, on ? '1' : '0');
  };

  const {scene, version} = useScene(store, nodes);
  const canvasRef = useRef<CanvasHandle>(null);
  const openFinderRef = useRef<QuickEdit['openFinder'] | null>(null);
  const [bottomTab, setBottomTab] = useState<BottomTab>('log');
  // 실행을 막는 문제 · 함수로 묶지 못한 까닭 같은 알림.
  const [notice, setNotice] = useState<string | null>(null);
  // 서명을 고쳐 끊긴 연결선(문제 패널에 보인다).
  const [detached, setDetached] = useState<{graphId: string; edge: SerializedEdge}[]>(
    []
  );
  const extract = useCallback(() => {
    const result = store
      .getState()
      .extractSelection(t('graph.shell.function.extractName'));
    setNotice(
      result.ok
        ? null
        : t('graph.shell.function.extractFailed', {
            reason: t(`graph.shell.function.extractReasons.${result.reason}`),
          })
    );
  }, [store, t]);
  const changeSignature = useCallback(
    (functionId: string, change: SignatureChange) => {
      const cut = store.getState().updateSignature(functionId, change);
      if (cut.length === 0) return;
      setDetached(prev => [...prev, ...cut]);
      setBottomTab('problems');
    },
    [store]
  );
  const editing = useCanvasEditing(store, scene, {
    onWireDropEmpty: (pin, side, type, at) =>
      openFinderRef.current?.(at, {pin, side, type}),
    // Alt + 선 클릭: 선의 출발 핀을 조사식에 더한다.
    onEdgeAlt: edgeId => {
      const edge = scene.edges.get(edgeId);
      if (!edge) return;
      run.getState().addWatch({
        kind: 'pin',
        graphId: scene.graphId,
        nodeId: edge.source,
        pin: edge.sourceHandle,
      });
      setBottomTab('watches');
    },
  });
  const quick = useQuickEdit(store, scene, nodes, canvasRef, editing.pointer, extract);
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
  // 끌기 중에도 바뀌는 문서 대신 끝난 문서를 본다(문제 검사 · 진입점 · 함수 패널).
  const document = useStore(store, s => s.settled);
  const openGraphId = useStore(store, s => s.graphId);
  const selectedNodes = useStore(store, s => s.selectedNodes);
  const selectedEdges = useStore(store, s => s.selectedEdges);
  const viewport = useStore(store, s => graphOf(s.document, s.graphId)?.viewport);
  const {activeNodes, activeEdges, outputs, breakpoints, paused, failure, running} =
    useStore(
      run,
      useShallow(s => ({
        activeNodes: s.activeNodes,
        activeEdges: s.activeEdges,
        outputs: s.outputs,
        breakpoints: s.breakpoints,
        paused: s.paused,
        failure: s.failure,
        running: s.running,
      }))
    );
  // 문제 목록은 입력을 막지 않게 늦게 따라간다.
  const registry = useMemo(() => createNodeRegistry(nodes), [nodes]);
  const deferred = useDeferredValue(document);
  const issues = useMemo<ShellIssue[]>(() => {
    const found: ShellIssue[] = validateDocument(deferred, {nodes: registry, host});
    // 끊긴 선: 되돌려 다시 있거나, 끝 노드가 없어졌거나, 같은 입력에 새로 이었으면 뺀다.
    for (const {graphId, edge} of detached) {
      const body = graphOf(deferred, graphId);
      if (!body || body.edges.some(e => e.id === edge.id)) continue;
      const source = body.nodes.find(n => n.id === edge.source);
      const target = body.nodes.find(n => n.id === edge.target);
      if (!source || !target) continue;
      if (
        body.edges.some(
          e => e.target === edge.target && e.targetHandle === edge.targetHandle
        )
      )
        continue;
      const name = (n: typeof source) => n.data.label || n.kind;
      const params = {
        from: `${name(source)}.${edge.sourceHandle}`,
        to: `${name(target)}.${edge.targetHandle}`,
      };
      found.push({
        code: 'edge-detached',
        severity: 'warning',
        graphId,
        nodeId: edge.target,
        edgeId: edge.id,
        message: `Wire ${params.from} -> ${params.to} was removed by a signature change`,
        messageKey: 'graph.shell.function.detached',
        params,
      });
    }
    return found;
  }, [deferred, registry, host, detached]);
  const issueText = useCallback(
    (issue: (typeof issues)[number]) =>
      t(issue.messageKey, {...issue.params, defaultValue: issue.message}),
    [t]
  );

  const decor = useMemo<CanvasDecor>(() => {
    // 노드 위의 값: 멈춰 있으면 지금 프레임의 값, 아니면 마지막 실행의 값. 첫 값 출력 하나만 보인다.
    const pins = paused?.graphId === openGraphId ? paused.pins : null;
    const values = new Map<string, string>();
    const source = pins ? Object.entries(pins) : [...outputs];
    for (const [id, out] of source) {
      const port = scene.nodes
        .get(id)
        ?.outputs.find(p => p.type !== 'exec' && p.id in out);
      if (port) values.set(id, formatValue(out[port.id], 24));
    }
    const errors = new Map<string, string>();
    for (const issue of issues) {
      if (issue.severity === 'error' && issue.graphId === openGraphId && issue.nodeId)
        errors.set(issue.nodeId, issueText(issue));
    }
    if (failure && (failure.graphId ?? openGraphId) === openGraphId)
      errors.set(failure.nodeId, failure.message);
    return {
      selectedNodes,
      selectedEdges,
      runningNodes: activeNodes.size > 0 ? new Set(activeNodes.keys()) : undefined,
      runningEdges: activeEdges.size > 0 ? activeEdges : undefined,
      breakpoints: new Set(
        breakpoints.filter(b => b.graphId === openGraphId).map(b => b.nodeId)
      ),
      pausedNode: paused?.graphId === openGraphId ? paused.nodeId : undefined,
      values: values.size > 0 ? values : undefined,
      errorNodes: errors.size > 0 ? errors : undefined,
      ...editing.decor,
    };
  }, [
    selectedNodes,
    selectedEdges,
    activeNodes,
    activeEdges,
    outputs,
    breakpoints,
    paused,
    failure,
    issues,
    issueText,
    openGraphId,
    scene,
    editing.decor,
  ]);
  const selection = useMemo(() => [...selectedNodes], [selectedNodes]);
  const watching = useStore(run, s => s.watches.length > 0);
  const currentFunction = document.functions.find(f => f.graph === openGraphId);
  const fresh =
    !viewport || (viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1);
  const graphName = useGraphName(store);

  // 진입점: 이벤트 그래프의 이름 있는 커스텀 이벤트.
  const main = graphOf(document, MAIN_GRAPH_ID);
  const entries = useMemo(
    () =>
      (main?.nodes ?? [])
        .filter(n => n.kind === 'event/custom')
        .map(n => ({id: n.id, name: String(n.data.values.eventName ?? '').trim()}))
        .filter(e => e.name),
    [main]
  );
  const [entryChoice, setEntry] = useState('');
  const entry = entries.some(e => e.id === entryChoice) ? entryChoice : '';
  // 실행 전에 막는 문제(서버 연결 없음 · 없는 함수 등)가 있으면 알리고 실행하지 않는다.
  const runGraph = useCallback(() => {
    const doc = store.getState().document;
    const blocking = validateDocument(doc, {nodes: registry, host}).filter(
      i => i.severity === 'error' && i.code !== 'unknown-node'
    );
    if (blocking.length > 0) {
      setNotice(
        t('graph.shell.notice.blocked', {
          count: blocking.length,
          first: issueText(blocking[0]),
        })
      );
      setBottomTab('problems');
      return;
    }
    setNotice(null);
    setBottomTab(tab => (tab === 'problems' ? 'log' : tab));
    void run.getState().run(doc, {nodes, host, entry: entry || undefined});
  }, [run, store, nodes, host, entry, registry, t, issueText]);
  const location = useMemo(
    () => ({
      environment: resolveHost(host).environment,
      backend: Boolean(host?.callBackend),
    }),
    [host]
  );
  const toggleBreakpoints = useCallback(() => {
    const s = store.getState();
    for (const nodeId of s.selectedNodes)
      run.getState().toggleBreakpoint({graphId: s.graphId, nodeId});
  }, [store, run]);

  // 다른 그래프의 노드로 갈 때는 그 그래프의 캔버스가 선 뒤에 옮긴다.
  const pendingRef = useRef<string | null>(null);
  const goTo = useCallback(
    (target: string | undefined, nodeId: string) => {
      const s = store.getState();
      if (target && target !== s.graphId) {
        pendingRef.current = nodeId;
        s.openGraph(target);
      } else canvasRef.current?.centerOn(nodeId);
      store.getState().select([nodeId]);
    },
    [store]
  );
  useEffect(() => {
    const pending = pendingRef.current;
    if (!pending || !scene.nodes.has(pending)) return;
    pendingRef.current = null;
    canvasRef.current?.centerOn(pending);
  }, [scene]);

  /** 화면 가운데의 세계 좌표(노드를 놓을 자리). */
  const viewCenter = useCallback(() => {
    const handle = canvasRef.current;
    const v = handle?.viewport();
    if (!handle || !v) return {x: 0, y: 0};
    const {width, height} = handle.size();
    return {x: (width / 2 - v.x) / v.zoom - 60, y: (height / 2 - v.y) / v.zoom - 20};
  }, []);
  const addAtCenter = useCallback(
    (
      kind: string,
      data: {values: Record<string, unknown>; label?: string} = {values: {}}
    ) => {
      const id = store.getState().addNode({kind, position: viewCenter(), data});
      canvasRef.current?.focus();
      return id;
    },
    [store, viewCenter]
  );
  const pickNode = useCallback((kind: string) => void addAtCenter(kind), [addAtCenter]);
  const addBookmark = useCallback(() => {
    const body = graphOf(store.getState().document, store.getState().graphId);
    const count = (body?.nodes.filter(n => n.kind === BOOKMARK_KIND).length ?? 0) + 1;
    addAtCenter(BOOKMARK_KIND, {
      values: {},
      label: t('graph.shell.controls.bookmarkName', {count}),
    });
  }, [store, addAtCenter, t]);
  const layout = useCallback(async () => {
    const s = store.getState();
    const body = graphOf(s.document, s.graphId);
    if (!body || s.readOnly || body.nodes.length === 0) return;
    const positions = await autoLayout(scene, body);
    store.getState().placeNodes(positions);
    canvasRef.current?.fitTo();
  }, [store, scene]);

  const [paletteItems, setPaletteItems] = useState<PaletteItem[] | null>(null);
  const [exporting, setExporting] = useState(false);
  const paletteDefs = useMemo(
    () => nodes.filter(d => !FUNCTION_KINDS.has(d.kind)),
    [nodes]
  );
  const openPalette = () => {
    const s = store.getState();
    const command = (
      id: string,
      label: string,
      run: () => void,
      hint?: string,
      disabled?: boolean
    ): PaletteItem => ({id, group: 'command', label, run, hint, disabled});
    const items: PaletteItem[] = [
      command('run', t('graph.toolbar.runAria'), runGraph, 'F5', running),
      command(
        'stop',
        t('graph.toolbar.stopAria'),
        () => run.getState().stop(),
        undefined,
        !running
      ),
      command(
        'layout',
        t('graph.toolbar.layoutAria'),
        () => void layout(),
        undefined,
        readOnly
      ),
      command(
        'fit',
        t('graph.shell.controls.fit'),
        () => canvasRef.current?.fitTo(),
        'Home'
      ),
      command(
        'fit-selection',
        t('graph.shell.palette.fitSelection'),
        () => canvasRef.current?.fitTo(selection),
        'F'
      ),
      command(
        'select-all',
        t('graph.shell.palette.selectAll'),
        () => s.selectAll(),
        'Ctrl A'
      ),
      command(
        'undo',
        t('graph.shell.palette.undo'),
        () => s.undo(),
        'Ctrl Z',
        readOnly || s.past.length === 0
      ),
      command(
        'redo',
        t('graph.shell.palette.redo'),
        () => s.redo(),
        'Ctrl Y',
        readOnly || s.future.length === 0
      ),
      command('export', t('graph.shell.export.open'), () => setExporting(true)),
      command(
        'extract-function',
        t('graph.shell.function.extract'),
        extract,
        undefined,
        readOnly || s.selectedNodes.size === 0
      ),
      command(
        'new-function',
        t('graph.shell.function.create'),
        () => s.createFunction(t('graph.shell.function.newName')),
        undefined,
        readOnly
      ),
      command(
        'toggle-breakpoint',
        t('graph.shell.debug.toggleBreakpoint'),
        toggleBreakpoints,
        'F9',
        s.selectedNodes.size === 0
      ),
      command(
        'add-variable',
        t('graph.variables.add'),
        () => s.addVariable(),
        undefined,
        readOnly
      ),
      command(
        'add-bookmark',
        t('graph.shell.controls.addBookmark'),
        addBookmark,
        undefined,
        readOnly
      ),
      command('minimap', t('graph.shell.controls.minimap'), () =>
        toggleMinimap(!minimap)
      ),
      ...paletteDefs.map((def): PaletteItem => ({
        id: def.kind,
        group: 'node',
        label: resolveNodeLabel(def, t),
        hint: resolveCategoryLabel(def.category, t),
        keywords: def.kind,
        color: def.color,
        disabled: readOnly,
        run: () => addAtCenter(def.kind),
      })),
    ];
    setPaletteItems(items);
  };

  // 멈추면 멈춘 노드로 간다.
  useEffect(() => {
    if (paused) goTo(paused.graphId, paused.nodeId);
  }, [paused, goTo]);

  const debug = (command: DebugCommand | 'pause') => {
    if (command === 'pause') run.getState().pause();
    else run.getState().resume(command);
  };
  const onRootKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const key = e.key;
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'k') openPalette();
    else if (key === 'F5' && e.shiftKey) run.getState().stop();
    else if (key === 'F5') {
      if (paused) debug('continue');
      else if (!running) runGraph();
    } else if (key === 'F9') toggleBreakpoints();
    else if (key === 'F10' && paused) debug('step-over');
    else if (key === 'F11' && paused) debug(e.shiftKey ? 'step-out' : 'step-into');
    else return;
    e.preventDefault();
  };

  return (
    <GraphReadOnlyContext.Provider value={readOnly}>
      <div
        data-testid="graph-editor"
        className={cn(
          'relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground',
          className
        )}
        data-graph-key={graphKey}
        data-read-only={readOnly || undefined}
        onKeyDown={onRootKeyDown}
      >
        <Toolbar
          running={running}
          readOnly={readOnly}
          entries={entries}
          entry={entry}
          onEntryChange={setEntry}
          onRun={runGraph}
          onStop={() => run.getState().stop()}
          paused={paused !== null}
          onDebug={debug}
          location={location}
          onLayout={() => void layout()}
          onCommands={openPalette}
          onExport={() => setExporting(true)}
          end={toolbarEnd}
        />
        {notice ? (
          <div
            role="alert"
            className="flex shrink-0 items-center gap-2 border-b border-border bg-(--graph-log-error)/10 px-(--page-gutter-x) py-1.5 text-[13px]"
          >
            <span className="min-w-0 flex-1">{notice}</span>
            <button
              type="button"
              className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setNotice(null)}
            >
              {t('graph.shell.notice.dismiss')}
            </button>
          </div>
        ) : null}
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
          <Panel id="left" defaultSize={17} minSize={10}>
            <Group
              id={LEFT_LAYOUT_ID}
              orientation="vertical"
              defaultLayout={leftLayout.defaultLayout}
              onLayoutChanged={leftLayout.onLayoutChanged}
              className="h-full"
            >
              <Panel id="palette" defaultSize={55} minSize={20}>
                <NodePalette defs={paletteDefs} onPickNode={pickNode} />
              </Panel>
              <Separator className={cn('h-px', SEPARATOR_CLASS)} />
              <Panel id="outline" defaultSize={45} minSize={12} collapsible>
                <OutlinePanel store={store} />
              </Panel>
            </Group>
          </Panel>
          <Separator className={cn('w-px', SEPARATOR_CLASS)} />
          <Panel id="center" defaultSize={63} minSize={30}>
            <Group
              id={VERTICAL_LAYOUT_ID}
              orientation="vertical"
              defaultLayout={verticalLayout.defaultLayout}
              onLayoutChanged={verticalLayout.onLayoutChanged}
              className="h-full"
            >
              <Panel id="canvas" defaultSize={72} minSize={30}>
                <div className="flex h-full flex-col">
                  <GraphTabs store={store} />
                  <div className="relative min-h-0 flex-1">
                    <GraphCanvas
                      key={`${graphKey}:${scene.graphId}`}
                      scene={scene}
                      version={version}
                      initialViewport={fresh ? undefined : viewport}
                      onViewportChange={v =>
                        view.setState({
                          viewport: v,
                          size: canvasRef.current?.size() ?? view.getState().size,
                        })
                      }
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
                          : (nodeId, key, value) =>
                              store.getState().setNodeValue(nodeId, key, value)
                      }
                    />
                    <CanvasControls
                      store={store}
                      minimap={minimap}
                      onMinimap={toggleMinimap}
                      onZoom={factor => canvasRef.current?.zoomBy(factor)}
                      onFit={() => canvasRef.current?.fitTo()}
                      onGoTo={id => goTo(undefined, id)}
                      onAddBookmark={addBookmark}
                    />
                    {minimap && (
                      <Minimap
                        store={store}
                        view={view}
                        scene={scene}
                        canvas={canvasRef}
                      />
                    )}
                  </div>
                </div>
              </Panel>
              <Separator className={cn('h-px', SEPARATOR_CLASS)} />
              <Panel id="bottom" defaultSize={28} minSize={10} collapsible>
                <BottomPanel
                  store={store}
                  tab={bottomTab}
                  onTab={setBottomTab}
                  run={run}
                  issues={issues}
                  onGoTo={goTo}
                  graphName={graphName}
                />
              </Panel>
            </Group>
          </Panel>
          <Separator className={cn('w-px', SEPARATOR_CLASS)} />
          <Panel id="inspector" defaultSize={20} minSize={12}>
            {currentFunction && selectedNodes.size === 0 ? (
              <div className="h-full overflow-y-auto bg-card p-3">
                <FunctionPanel
                  key={currentFunction.id}
                  store={store}
                  fn={currentFunction}
                  nodes={nodes}
                  onSignature={change => changeSignature(currentFunction.id, change)}
                  onGoTo={goTo}
                />
              </div>
            ) : (
              <InspectorPanel
                store={store}
                nodes={nodes}
                host={host}
                debugging={breakpoints.length > 0 || watching}
              />
            )}
          </Panel>
        </Group>
        <StatusBar store={store} view={view} scene={scene} />
        {exporting && (
          <ExportDialog
            document={document}
            nodes={nodes}
            graphId={openGraphId}
            selected={selectedNodes}
            graphName={graphName}
            onGoTo={(target, nodeId) => {
              setExporting(false);
              goTo(target, nodeId);
            }}
            onClose={() => {
              setExporting(false);
              canvasRef.current?.focus();
            }}
          />
        )}
        {paletteItems && (
          <CommandPalette
            items={paletteItems}
            onClose={() => {
              setPaletteItems(null);
              canvasRef.current?.focus();
            }}
          />
        )}
      </div>
    </GraphReadOnlyContext.Provider>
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
