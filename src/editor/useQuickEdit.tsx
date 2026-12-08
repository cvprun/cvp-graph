import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import {useStore} from 'zustand';

import type {GraphPortType} from '@/core/document';
import {calledFunctionId, FUNCTION_CALL} from '@/core/functions';
import {resolveCategoryLabel, resolveNodeLabel} from '@/core/i18n';
import type {NodeDef} from '@/core/schema';
import CanvasMenu, {type MenuItem} from '@/editor/CanvasMenu';
import {unionRects, type Point, type Rect} from '@/editor/canvas/geometry';
import {hitTest} from '@/editor/canvas/hit-test';
import type {
  CanvasHandle,
  CanvasInteraction,
  PointerInfo,
} from '@/editor/canvas/interaction';
import type {Scene} from '@/editor/canvas/scene';
import {
  addNode,
  connect,
  firstPin,
  insertReroute,
  patchNodeData,
  type Pin,
} from '@/editor/document-ops';
import GraphSearch from '@/editor/GraphSearch';
import InlineTextEditor from '@/editor/InlineTextEditor';
import {buildCatalog, type CatalogEntry} from '@/editor/node-catalog';
import NodeFinder from '@/editor/NodeFinder';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';

/**
 * 빠른 편집: 노드 찾기(Tab · 우클릭 · 핀을 빈 곳에 놓기) · 우클릭 메뉴 · 그래프에서 찾기(Ctrl F) · 프레임으로 묶기(C) ·
 * 접기(H) · 건너뛰기(M) · 선 곧게 펴기(Q) · 맞춤 · 리라우트(선 두 번 누르기) · 프레임 이름 · 색 · 메모 고치기.
 */

export const FRAME_COLORS = [
  '#3B82F6',
  '#22C55E',
  '#EAB308',
  '#EF4444',
  '#A855F7',
  '#64748B',
];
const FRAME_PADDING = 24;
const FRAME_TITLE = 40;

export type AlignMode =
  'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-x' | 'spread-y';

/** 고른 노드를 맞춘다. 새 자리를 돌려준다. */
export function alignRects(
  rects: ReadonlyMap<string, Rect>,
  mode: AlignMode
): Map<string, Point> {
  const list = [...rects];
  const out = new Map<string, Point>();
  if (list.length < 2) return out;
  const all = unionRects(list.map(([, r]) => r));
  if (!all) return out;
  if (mode === 'spread-x' || mode === 'spread-y') {
    const axis = mode === 'spread-x' ? 'x' : 'y';
    const size = axis === 'x' ? 'width' : 'height';
    const sorted = list.sort(([, a], [, b]) => a[axis] - b[axis]);
    const used = sorted.reduce((sum, [, r]) => sum + r[size], 0);
    const gap = (all[size] - used) / (sorted.length - 1);
    let cursor = all[axis];
    for (const [id, r] of sorted) {
      out.set(id, axis === 'x' ? {x: cursor, y: r.y} : {x: r.x, y: cursor});
      cursor += r[size] + gap;
    }
    return out;
  }
  for (const [id, r] of list) {
    const x =
      mode === 'left'
        ? all.x
        : mode === 'right'
          ? all.x + all.width - r.width
          : mode === 'center'
            ? all.x + all.width / 2 - r.width / 2
            : r.x;
    const y =
      mode === 'top'
        ? all.y
        : mode === 'bottom'
          ? all.y + all.height - r.height
          : mode === 'middle'
            ? all.y + all.height / 2 - r.height / 2
            : r.y;
    out.set(id, {x, y});
  }
  return out;
}

type FinderState = {
  screen: Point;
  world: Point;
  pin?: {pin: Pin; side: 'in' | 'out'; type: GraphPortType};
};
type TextEdit = {node: string; field: 'label' | 'text'};

export interface QuickEdit {
  interaction: Pick<CanvasInteraction, 'keyDown' | 'doubleClick' | 'contextMenu'>;
  overlay: ReactNode;
  layerOverlay: ReactNode;
  openFinder(at: PointerInfo, pin?: FinderState['pin']): void;
}

export function useQuickEdit(
  store: EditorStore,
  scene: Scene,
  nodes: readonly NodeDef[],
  canvas: RefObject<CanvasHandle | null>,
  pointer: () => Point | null,
  /** 고른 노드를 함수로 묶는다(메뉴). 없으면 메뉴에 넣지 않는다. */
  onExtract?: () => void
): QuickEdit {
  const {t} = useGraphI18n();
  const extractRef = useRef(onExtract);
  useLayoutEffect(() => {
    extractRef.current = onExtract;
  });
  const readOnly = useStore(store, s => s.readOnly);
  const document = useStore(store, s => s.document);
  const [finder, setFinder] = useState<FinderState | null>(null);
  const [menu, setMenu] = useState<{screen: Point; items: MenuItem[]} | null>(null);
  const [searching, setSearching] = useState(false);
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null);

  const catalog = useMemo(
    () =>
      buildCatalog(document, nodes, store.getState().resolver(), {
        nodeLabel: def => resolveNodeLabel(def, t),
        categoryLabel: category => resolveCategoryLabel(category, t),
        variableGet: name => t('graph.canvas.finder.variableGet', {name}),
        variableSet: name => t('graph.canvas.finder.variableSet', {name}),
      }),
    // 함수 · 변수 목록이 바뀔 때만 다시 만든다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [document.functions, document.variables, nodes, t, store]
  );

  const quick = useMemo(() => {
    const api = () => store.getState();
    const toScreen = (p: Point): Point => {
      const v = canvas.current?.viewport();
      return v ? {x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y} : p;
    };
    const selectedRects = () => {
      const out = new Map<string, Rect>();
      for (const id of api().selectedNodes) {
        const r = scene.nodes.get(id)?.rect;
        if (r) out.set(id, r);
      }
      return out;
    };
    const patch = (ids: Iterable<string>, fn: Parameters<typeof patchNodeData>[3]) =>
      api().edit((doc, graphId) => patchNodeData(doc, graphId, ids, fn), {
        nodes: api().selectedNodes,
        edges: api().selectedEdges,
      });

    const wrapInFrame = () => {
      const rects = selectedRects();
      const bounds = unionRects(rects.values());
      if (!bounds) return;
      let created = '';
      api().edit(
        (doc, graphId, {makeId}) => {
          const added = addNode(
            doc,
            graphId,
            {
              kind: 'util/comment',
              position: {x: bounds.x - FRAME_PADDING, y: bounds.y - FRAME_TITLE},
              size: {
                width: bounds.width + FRAME_PADDING * 2,
                height: bounds.height + FRAME_TITLE + FRAME_PADDING,
              },
              data: {values: {}, label: t('graph.canvas.frame.defaultLabel')},
            },
            makeId
          );
          created = added.id;
          return added.doc;
        },
        {nodes: []}
      );
      if (created) {
        api().select([created]);
        setTextEdit({node: created, field: 'label'});
      }
    };

    /** 고른 것 모두에 켜고, 모두 켜져 있으면 끈다. */
    const toggle = (flag: 'collapsed' | 'skipped') => {
      const ids = [...api().selectedNodes].filter(id => {
        const node = scene.nodes.get(id);
        if (
          !node ||
          node.form === 'frame' ||
          node.form === 'memo' ||
          node.form === 'reroute'
        )
          return false;
        return flag === 'collapsed' || node.inputs.some(p => p.type === 'exec');
      });
      if (ids.length === 0) return;
      const on = ids.some(id => !scene.nodes.get(id)?.[flag]);
      patch(ids, () => ({[flag]: on}));
    };

    /** 고른 노드마다 들어오는 첫 선(실행선 먼저)의 출발 핀 높이에 맞춘다. */
    const straighten = () => {
      const s = api();
      const positions = new Map<string, Point>();
      const targets = new Set(s.selectedNodes);
      for (const edgeId of s.selectedEdges) {
        const edge = scene.edges.get(edgeId);
        if (edge) targets.add(edge.target);
      }
      for (const id of targets) {
        const node = scene.nodes.get(id);
        if (!node) continue;
        const incoming = [...scene.edges.values()]
          .filter(e => e.target === id && !targets.has(e.source))
          .sort((a, b) => Number(b.type === 'exec') - Number(a.type === 'exec'));
        const edge = incoming[0];
        if (!edge) continue;
        const from = scene.portPoint(edge.source, edge.sourceHandle, 'out');
        const to = scene.portPoint(edge.target, edge.targetHandle, 'in');
        if (!from || !to) continue;
        positions.set(id, {x: node.rect.x, y: node.rect.y + (from.y - to.y)});
      }
      s.placeNodes(positions);
    };

    const align = (mode: AlignMode) =>
      api().placeNodes(alignRects(selectedRects(), mode));

    const openFinder = (at: PointerInfo, pin?: FinderState['pin']) => {
      if (api().readOnly) return;
      setMenu(null);
      setFinder({screen: at.screen, world: at.world, pin});
    };

    const pick = (entry: CatalogEntry, state: FinderState) => {
      let created = '';
      api().edit(
        (doc, graphId, {resolver, makeId}) => {
          const added = addNode(
            doc,
            graphId,
            {
              kind: entry.kind,
              position: state.world,
              data: {values: {...entry.values}},
            },
            makeId
          );
          created = added.id;
          const pin = state.pin;
          if (!pin) return added.doc;
          const side = pin.side === 'out' ? 'in' : 'out';
          const handle = firstPin(
            added.doc,
            graphId,
            resolver,
            added.id,
            side,
            pin.type
          );
          if (!handle) return added.doc;
          const mine = {node: added.id, handle};
          return pin.side === 'out'
            ? connect(added.doc, graphId, resolver, pin.pin, mine, makeId)
            : connect(added.doc, graphId, resolver, mine, pin.pin, makeId);
        },
        {nodes: []}
      );
      if (created) api().select([created]);
      setFinder(null);
      canvas.current?.focus();
    };

    const commonItems = (): MenuItem[] => {
      const s = api();
      const none = s.selectedNodes.size === 0;
      const few = s.selectedNodes.size < 2;
      return [
        {
          kind: 'action',
          id: 'copy',
          label: t('graph.canvas.menu.copy'),
          shortcut: 'Ctrl C',
          disabled: none,
          run: () => s.copySelection(),
        },
        {
          kind: 'action',
          id: 'duplicate',
          label: t('graph.canvas.menu.duplicate'),
          shortcut: 'Ctrl D',
          disabled: none || s.readOnly,
          run: () => s.duplicateSelection(),
        },
        {
          kind: 'action',
          id: 'delete',
          label: t('graph.canvas.menu.delete'),
          shortcut: 'Delete',
          disabled: s.readOnly,
          run: () => s.deleteSelection(),
        },
        {kind: 'separator'},
        {
          kind: 'action',
          id: 'frame',
          label: t('graph.canvas.menu.frame'),
          shortcut: 'C',
          disabled: none || s.readOnly,
          run: wrapInFrame,
        },
        ...(extractRef.current
          ? [
              {
                kind: 'action' as const,
                id: 'extract-function',
                label: t('graph.shell.function.extract'),
                disabled: none || s.readOnly,
                run: () => extractRef.current?.(),
              },
            ]
          : []),
        {
          kind: 'action',
          id: 'collapse',
          label: t('graph.canvas.menu.collapse'),
          shortcut: 'H',
          disabled: none || s.readOnly,
          run: () => toggle('collapsed'),
        },
        {
          kind: 'action',
          id: 'skip',
          label: t('graph.canvas.menu.skip'),
          shortcut: 'M',
          disabled: none || s.readOnly,
          run: () => toggle('skipped'),
        },
        {
          kind: 'action',
          id: 'straighten',
          label: t('graph.canvas.menu.straighten'),
          shortcut: 'Q',
          disabled: s.readOnly,
          run: straighten,
        },
        {kind: 'separator'},
        ...(
          [
            'left',
            'center',
            'right',
            'top',
            'middle',
            'bottom',
            'spread-x',
            'spread-y',
          ] as const
        ).map((mode): MenuItem => ({
          kind: 'action',
          id: `align-${mode}`,
          label: t(`graph.canvas.menu.align.${mode}`),
          disabled:
            few ||
            s.readOnly ||
            (mode.startsWith('spread') && s.selectedNodes.size < 3),
          run: () => align(mode),
        })),
      ];
    };

    const keyDown: QuickEdit['interaction']['keyDown'] = e => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'f') {
        setSearching(true);
        return true;
      }
      if (mod || e.altKey) return false;
      const s = api();
      // Shift + Tab 은 캔버스 밖으로 초점을 옮긴다(Tab 만 노드 찾기다).
      if (e.key === 'Tab' && !e.shiftKey) {
        const world = pointer();
        const size = canvas.current?.size() ?? {width: 0, height: 0};
        const screen = world
          ? toScreen(world)
          : {x: size.width / 2, y: size.height / 2};
        const v = canvas.current?.viewport();
        const zoom = v?.zoom ?? 1;
        openFinder({
          screen,
          world:
            world ??
            (v ? {x: (screen.x - v.x) / zoom, y: (screen.y - v.y) / zoom} : screen),
          zoom,
        });
        return true;
      }
      if (s.readOnly) return false;
      const key = e.key.toLowerCase();
      if (key === 'c') wrapInFrame();
      else if (key === 'h') toggle('collapsed');
      else if (key === 'm') toggle('skipped');
      else if (key === 'q') straighten();
      else return false;
      return true;
    };

    const doubleClick: QuickEdit['interaction']['doubleClick'] = (_e, at) => {
      const s = api();
      const hit = hitTest(scene, at.world, at.zoom);
      // 함수 호출 · 병렬 맵 노드는 부르는 함수의 본문으로 들어간다(읽기 전용에서도).
      if (hit.kind === 'node') {
        const kind = scene.nodes.get(hit.node)?.kind;
        if (kind === FUNCTION_CALL || kind === 'parallel/map') {
          const node = s.document.graphs
            .find(g => g.id === s.graphId)
            ?.nodes.find(n => n.id === hit.node);
          const fn = node
            ? s.document.functions.find(f => f.id === calledFunctionId(node))
            : undefined;
          if (fn) {
            s.openGraph(fn.graph);
            return;
          }
        }
      }
      if (s.readOnly) return;
      if (hit.kind === 'edge') {
        let created: string | null = null;
        s.edit((doc, graphId, {resolver, makeId}) => {
          const result = insertReroute(
            doc,
            graphId,
            resolver,
            hit.edge,
            at.world,
            makeId
          );
          created = result.id;
          return result.doc;
        });
        if (created) s.select([created]);
        return;
      }
      if (hit.kind !== 'node') return;
      const target = scene.nodes.get(hit.node);
      const form = target?.form;
      if (form === 'frame' || target?.kind === 'util/bookmark')
        setTextEdit({node: hit.node, field: 'label'});
      else if (form === 'memo') setTextEdit({node: hit.node, field: 'text'});
    };

    const contextMenu: QuickEdit['interaction']['contextMenu'] = (_e, at) => {
      const s = api();
      const hit = hitTest(scene, at.world, at.zoom);
      if (hit.kind === 'empty' || hit.kind === 'pin') {
        if (hit.kind === 'pin') {
          openFinder(at, {
            pin: {node: hit.node, handle: hit.handle},
            side: hit.side,
            type: hit.type,
          });
        } else openFinder(at);
        return true;
      }
      setFinder(null);
      if (hit.kind === 'edge') {
        s.select([], [hit.edge]);
        setMenu({
          screen: at.screen,
          items: [
            {
              kind: 'action',
              id: 'delete-edge',
              label: t('graph.canvas.menu.deleteEdge'),
              disabled: s.readOnly,
              run: () => s.removeEdges([hit.edge]),
            },
            {
              kind: 'action',
              id: 'reroute',
              label: t('graph.canvas.menu.reroute'),
              disabled: s.readOnly || scene.edges.get(hit.edge)?.type === 'exec',
              run: () =>
                s.edit(
                  (doc, graphId, {resolver, makeId}) =>
                    insertReroute(doc, graphId, resolver, hit.edge, at.world, makeId)
                      .doc
                ),
            },
            {
              kind: 'action',
              id: 'straighten',
              label: t('graph.canvas.menu.straighten'),
              shortcut: 'Q',
              disabled: s.readOnly,
              run: straighten,
            },
          ],
        });
        return true;
      }
      if (!s.selectedNodes.has(hit.node)) s.select([hit.node]);
      const node = scene.nodes.get(hit.node);
      const extra: MenuItem[] = [];
      if (node?.form === 'frame') {
        extra.push(
          {
            kind: 'action',
            id: 'rename',
            label: t('graph.canvas.menu.rename'),
            disabled: s.readOnly,
            run: () => setTextEdit({node: hit.node, field: 'label'}),
          },
          {
            kind: 'colors',
            id: 'color',
            label: t('graph.canvas.menu.color'),
            colors: FRAME_COLORS,
            pick: color => {
              if (!s.readOnly)
                patch([hit.node], () => ({values: {color: color ?? undefined}}));
            },
          },
          {kind: 'separator'}
        );
      } else if (node?.form === 'memo') {
        extra.push(
          {
            kind: 'action',
            id: 'edit-memo',
            label: t('graph.canvas.menu.editMemo'),
            disabled: s.readOnly,
            run: () => setTextEdit({node: hit.node, field: 'text'}),
          },
          {kind: 'separator'}
        );
      }
      setMenu({screen: at.screen, items: [...extra, ...commonItems()]});
      return true;
    };

    return {keyDown, doubleClick, contextMenu, openFinder, pick, patch};
  }, [store, scene, canvas, pointer, t]);

  const overlay = (
    <>
      {finder && (
        <NodeFinder
          entries={catalog}
          position={finder.screen}
          pin={
            finder.pin
              ? {side: finder.pin.side === 'out' ? 'in' : 'out', type: finder.pin.type}
              : undefined
          }
          onPick={entry => quick.pick(entry, finder)}
          onClose={() => {
            setFinder(null);
            canvas.current?.focus();
          }}
        />
      )}
      {menu && (
        <CanvasMenu
          position={menu.screen}
          items={menu.items}
          onClose={() => {
            setMenu(null);
            canvas.current?.focus();
          }}
        />
      )}
      {searching && (
        <GraphSearch
          scene={scene}
          onPick={id => {
            store.getState().select([id]);
            canvas.current?.centerOn(id);
          }}
          onClose={() => {
            setSearching(false);
            canvas.current?.focus();
          }}
        />
      )}
    </>
  );

  let layerOverlay: ReactNode = null;
  const editing = textEdit ? scene.nodes.get(textEdit.node) : undefined;
  if (textEdit && editing && !readOnly) {
    const value =
      textEdit.field === 'label'
        ? editing.label
        : typeof editing.values.text === 'string'
          ? editing.values.text
          : '';
    const done = () => {
      setTextEdit(null);
      canvas.current?.focus();
    };
    layerOverlay = (
      <InlineTextEditor
        key={`${textEdit.node}:${textEdit.field}`}
        rect={textEdit.field === 'label' ? {...editing.rect, height: 32} : editing.rect}
        value={value}
        multiline={textEdit.field === 'text'}
        label={t(
          textEdit.field === 'label'
            ? 'graph.canvas.menu.rename'
            : 'graph.canvas.menu.editMemo'
        )}
        onCommit={next => {
          if (next !== value) {
            quick.patch([textEdit.node], () =>
              textEdit.field === 'label' ? {label: next} : {values: {text: next}}
            );
          }
          done();
        }}
        onCancel={done}
      />
    );
  }

  return {
    interaction: {
      keyDown: quick.keyDown,
      doubleClick: quick.doubleClick,
      contextMenu: quick.contextMenu,
    },
    overlay,
    layerOverlay,
    openFinder: quick.openFinder,
  };
}
