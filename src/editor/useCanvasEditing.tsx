import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {useStore} from 'zustand';

import type {GraphPortType} from '@/core/document';
import type {CanvasInteraction, PointerInfo} from '@/editor/canvas/interaction';
import {
  distanceToCurve,
  edgeCurve,
  type Point,
  type Rect,
} from '@/editor/canvas/geometry';
import {hitTest, nodesInFrame, nodesInRect, pinCenter} from '@/editor/canvas/hit-test';
import type {CanvasDecor, PinState} from '@/editor/canvas/renderer';
import type {Scene} from '@/editor/canvas/scene';
import {
  disconnectNode,
  edgesAt,
  graphOf,
  insertOnEdge,
  typeMatch,
  type Pin,
} from '@/editor/document-ops';
import {curveCrosses, snapRect, type Guide} from '@/editor/snap';
import type {EditorStore} from '@/editor/store';
import {NODE_DRAG_MIME, VARIABLE_DRAG_MIME} from '@/editor/canvas-dnd';

/**
 * 새 캔버스의 기본 편집: 고르기(누르기 · Shift · 상자 · Ctrl A) · 끌어 옮기기(프레임은 안의 노드와 함께) · 잇기 ·
 * 연결 옮기기(Ctrl + 핀 끌기) · 끊기(Alt + 핀 클릭) · 지우기 · 복사 · 붙여넣기 · 복제 · 되돌리기 · 끌어 놓기. 빠른
 * 편집 중 끌기에 붙은 것(맞춤 안내선 · 선 위에 놓아 끼우기 · 흔들어 빼기 · Alt + 끌어 선 자르기)도 여기 있다.
 */

/** 달라붙는 거리(화면 화소). Alt 를 누르고 끌면 달라붙지 않는다. */
const SNAP_PX = 6;
/** 흔들어 빼기: 이만큼(화면 화소) 이상 움직인 방향 바꿈이 이 시간 안에 이 수만큼이면 선을 뺀다. */
const SHAKE_PX = 14;
const SHAKE_MS = 700;
const SHAKE_TURNS = 4;

/** 끌기로 보는 최소 거리(화면 화소). */
const DRAG_THRESHOLD = 3;

type Gesture =
  | {
      kind: 'nodes';
      start: PointerInfo;
      origins: Map<string, Point>;
      moved: boolean;
      /** 잡은 노드(달라붙기의 기준). */
      lead: string;
      /** 연결선이 하나도 없는 노드 하나를 끌 때: 그 노드. 선 위에 놓으면 끼운다. */
      loose: string | null;
      /** 지금 놓으면 끼울 연결선. */
      onEdge: string | null;
      guides: Guide[];
      /** 흔들기: 마지막 방향 · 그 방향으로 간 거리 · 방향을 바꾼 때들. */
      shake: {sign: number; run: number; last: number; turns: number[]; done: boolean};
    }
  | {
      kind: 'wire';
      /** 잡은 핀(새로 잇기) 또는 옮기는 선들의 고정된 끝. */
      anchors: {pin: Pin; side: 'in' | 'out'; type: GraphPortType}[];
      /** 끌고 가는 끝의 쪽: 출력에서 끌면 `in` 을 찾는다. */
      seek: 'in' | 'out';
      /** 연결 옮기기면 옮기는 연결선. */
      edges: string[];
      at: Point;
    }
  | {kind: 'marquee'; start: Point; at: Point; add: boolean}
  | {kind: 'cut'; start: Point; at: Point};

export interface CanvasEditing {
  interaction: CanvasInteraction;
  decor: Partial<CanvasDecor>;
  overlay: ReactNode;
  /** 마지막 포인터 자리(세계 좌표). */
  pointer(): Point | null;
}

export interface CanvasEditingOptions {
  /** 핀에서 끈 선을 빈 곳에 놓았다(노드 찾기를 연다). */
  onWireDropEmpty?(
    pin: Pin,
    side: 'in' | 'out',
    type: GraphPortType,
    at: PointerInfo
  ): void;
  /** Alt + 연결선 클릭(조사식 더하기). */
  onEdgeAlt?(edgeId: string): void;
}

function rectOf(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
}

export function useCanvasEditing(
  store: EditorStore,
  scene: Scene,
  options: CanvasEditingOptions = {}
): CanvasEditing {
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });
  const readOnly = useStore(store, s => s.readOnly);
  const gestureRef = useRef<Gesture | null>(null);
  /** 그림이 바뀌어야 하는 동작(잇기 · 상자)만 상태로 둔다. */
  const [shown, setShown] = useState<Gesture | null>(null);
  const pointerRef = useRef<Point | null>(null);

  const interaction = useMemo<CanvasInteraction>(() => {
    const api = () => store.getState();

    const pointerDown: CanvasInteraction['pointerDown'] = (e, at) => {
      if (e.button !== 0) return false;
      const hit = hitTest(scene, at.world, at.zoom);
      const s = api();
      if (hit.kind === 'pin') {
        const pin = {node: hit.node, handle: hit.handle};
        if (s.readOnly) return false;
        if (e.altKey) {
          s.disconnectPin(pin, hit.side);
          return false;
        }
        const body = graphOf(s.document, s.graphId);
        const attached = body ? edgesAt(body, pin, hit.side) : [];
        if ((e.ctrlKey || e.metaKey) && attached.length > 0) {
          // 연결 옮기기: 이 핀에 이은 선의 반대쪽 끝을 붙잡고 이쪽 끝을 끌고 간다.
          const anchors = attached.map(edge =>
            hit.side === 'in'
              ? {
                  pin: {node: edge.source, handle: edge.sourceHandle},
                  side: 'out' as const,
                  type: hit.type,
                }
              : {
                  pin: {node: edge.target, handle: edge.targetHandle},
                  side: 'in' as const,
                  type: hit.type,
                }
          );
          gestureRef.current = {
            kind: 'wire',
            anchors,
            seek: hit.side,
            edges: attached.map(edge => edge.id),
            at: at.world,
          };
        } else {
          gestureRef.current = {
            kind: 'wire',
            anchors: [{pin, side: hit.side, type: hit.type}],
            seek: hit.side === 'out' ? 'in' : 'out',
            edges: [],
            at: at.world,
          };
        }
        setShown(gestureRef.current);
        return true;
      }
      if (hit.kind === 'node') {
        const selected = s.selectedNodes.has(hit.node);
        if (e.shiftKey) s.select([hit.node], [], 'toggle');
        else if (!selected) s.select([hit.node]);
        if (s.readOnly) return true;
        const picked = api().selectedNodes;
        if (!picked.has(hit.node)) return true;
        // 프레임을 옮기면 안에 다 든 노드도 함께 옮긴다.
        const moving = new Set(picked);
        for (const id of picked)
          for (const inner of nodesInFrame(scene, id)) moving.add(inner);
        const origins = new Map<string, Point>();
        for (const id of moving) {
          const node = scene.nodes.get(id);
          if (node) origins.set(id, {x: node.rect.x, y: node.rect.y});
        }
        const body = graphOf(s.document, s.graphId);
        const loose =
          moving.size === 1 &&
          !body?.edges.some(
            edge => edge.source === hit.node || edge.target === hit.node
          )
            ? hit.node
            : null;
        gestureRef.current = {
          kind: 'nodes',
          start: at,
          origins,
          moved: false,
          lead: hit.node,
          loose,
          onEdge: null,
          guides: [],
          shake: {sign: 0, run: 0, last: at.screen.x, turns: [], done: false},
        };
        return true;
      }
      if (hit.kind === 'edge') {
        const onEdgeAlt = optionsRef.current.onEdgeAlt;
        if (e.altKey && onEdgeAlt) {
          onEdgeAlt(hit.edge);
          return false;
        }
        s.select([], [hit.edge], e.shiftKey ? 'toggle' : 'replace');
        return true;
      }
      if (e.altKey && !s.readOnly) {
        gestureRef.current = {kind: 'cut', start: at.world, at: at.world};
        setShown(gestureRef.current);
        return true;
      }
      gestureRef.current = {
        kind: 'marquee',
        start: at.world,
        at: at.world,
        add: e.shiftKey,
      };
      setShown(gestureRef.current);
      return true;
    };

    /** 끄는 노드 하나 아래의 연결선(포인터 기준). */
    const edgeUnder = (p: Point, zoom: number, nodeId: string): string | null => {
      let best: string | null = null;
      let bestDistance = Math.max(4, 10 / zoom);
      for (const id of scene.edgeIndex.queryPoint(p)) {
        const edge = scene.edges.get(id);
        if (!edge || edge.source === nodeId || edge.target === nodeId) continue;
        const d = distanceToCurve(edge.curve, p);
        if (d <= bestDistance) {
          bestDistance = d;
          best = id;
        }
      }
      return best;
    };

    /** 흔들기를 센다. 흔들었으면 true(한 번만). */
    const shaken = (g: Extract<Gesture, {kind: 'nodes'}>, x: number): boolean => {
      const sh = g.shake;
      if (sh.done) return false;
      const step = x - sh.last;
      sh.last = x;
      if (step === 0) return false;
      const sign = Math.sign(step);
      if (sign === sh.sign) {
        sh.run += Math.abs(step);
        return false;
      }
      const now = performance.now();
      if (sh.run >= SHAKE_PX)
        sh.turns = [...sh.turns.filter(t => now - t < SHAKE_MS), now];
      sh.sign = sign;
      sh.run = Math.abs(step);
      if (sh.turns.length < SHAKE_TURNS) return false;
      sh.done = true;
      return true;
    };

    const pointerMove: CanvasInteraction['pointerMove'] = (e, at) => {
      pointerRef.current = at.world;
      const g = gestureRef.current;
      if (!g) return;
      if (g.kind === 'nodes') {
        const dx = at.world.x - g.start.world.x;
        const dy = at.world.y - g.start.world.y;
        if (!g.moved) {
          const far = Math.hypot(
            at.screen.x - g.start.screen.x,
            at.screen.y - g.start.screen.y
          );
          if (far < DRAG_THRESHOLD) return;
          g.moved = true;
          api().beginGesture();
        }
        // 잡은 노드를 다른 노드의 선에 맞춘다.
        let snapX = 0;
        let snapY = 0;
        g.guides = [];
        const lead = scene.nodes.get(g.lead);
        const leadOrigin = g.origins.get(g.lead);
        if (lead && leadOrigin && !e.altKey) {
          const moved = {...lead.rect, x: leadOrigin.x + dx, y: leadOrigin.y + dy};
          const around = {
            x: moved.x - 800,
            y: moved.y - 800,
            width: moved.width + 1600,
            height: moved.height + 1600,
          };
          const others = scene.nodeIndex
            .query(around)
            .filter(id => !g.origins.has(id) && scene.nodes.get(id)?.form !== 'frame')
            .map(id => scene.nodes.get(id)?.rect)
            .filter(r => r !== undefined);
          const snap = snapRect(moved, others, SNAP_PX / at.zoom);
          snapX = snap.dx;
          snapY = snap.dy;
          g.guides = snap.guides;
        }
        const positions = new Map<string, Point>();
        for (const [id, origin] of g.origins)
          positions.set(id, {x: origin.x + dx + snapX, y: origin.y + dy + snapY});
        api().placeNodes(positions);
        if (g.origins.size === 1 && shaken(g, at.screen.x)) {
          api().edit((doc, graphId) => disconnectNode(doc, graphId, g.lead));
          g.loose = g.lead;
        }
        g.onEdge = g.loose ? edgeUnder(at.world, at.zoom, g.loose) : null;
        setShown({...g});
        return;
      }
      gestureRef.current = {...g, at: at.world};
      setShown(gestureRef.current);
    };

    const pointerUp: CanvasInteraction['pointerUp'] = (_e, at) => {
      const g = gestureRef.current;
      gestureRef.current = null;
      setShown(null);
      if (!g) return;
      const s = api();
      if (g.kind === 'nodes') {
        if (g.moved && g.loose && g.onEdge) {
          const edgeId = g.onEdge;
          const nodeId = g.loose;
          s.edit((doc, graphId, {resolver, makeId}) =>
            insertOnEdge(doc, graphId, resolver, nodeId, edgeId, makeId)
          );
        }
        if (g.moved) s.endGesture();
        return;
      }
      if (g.kind === 'cut') {
        const box = rectOf(g.start, at.world);
        const cut = scene.edgeIndex.query(box).filter(id => {
          const edge = scene.edges.get(id);
          return edge !== undefined && curveCrosses(edge.curve, g.start, at.world);
        });
        if (cut.length > 0) s.removeEdges(cut);
        return;
      }
      if (g.kind === 'marquee') {
        const area = rectOf(g.start, at.world);
        const tiny =
          area.width * at.zoom < DRAG_THRESHOLD &&
          area.height * at.zoom < DRAG_THRESHOLD;
        if (tiny) {
          if (!g.add) s.clearSelection();
          return;
        }
        s.select(nodesInRect(scene, area), [], g.add ? 'add' : 'replace');
        return;
      }
      const hit = hitTest(scene, at.world, at.zoom);
      if (hit.kind === 'empty' && g.edges.length === 0) {
        const anchor = g.anchors[0];
        optionsRef.current.onWireDropEmpty?.(anchor.pin, anchor.side, anchor.type, at);
        return;
      }
      if (hit.kind !== 'pin' || hit.side !== g.seek) return;
      const target = {node: hit.node, handle: hit.handle};
      if (g.edges.length > 0) {
        s.rewire(g.edges, g.seek, target);
        return;
      }
      const anchor = g.anchors[0];
      if (anchor.side === 'out') s.connect(anchor.pin, target);
      else s.connect(target, anchor.pin);
    };

    const keyDown: CanvasInteraction['keyDown'] = e => {
      const s = api();
      const mod = isMac() ? e.metaKey : e.ctrlKey;
      const key = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (gestureRef.current) {
          gestureRef.current = null;
          setShown(null);
        } else s.clearSelection();
        return true;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        s.deleteSelection();
        return true;
      }
      if (!mod) return false;
      if (key === 'a') s.selectAll();
      else if (key === 'c') s.copySelection();
      else if (key === 'v') {
        const at = pointerRef.current ?? {x: 0, y: 0};
        s.paste(at);
      } else if (key === 'd') s.duplicateSelection();
      else if (key === 'z' && !e.shiftKey) s.undo();
      else if (key === 'y' || (key === 'z' && e.shiftKey)) s.redo();
      else return false;
      return true;
    };

    const dragOver: CanvasInteraction['dragOver'] = e => {
      const types = [...e.dataTransfer.types];
      if (api().readOnly) return false;
      if (!types.includes(NODE_DRAG_MIME) && !types.includes(VARIABLE_DRAG_MIME))
        return false;
      e.dataTransfer.dropEffect = 'copy';
      return true;
    };

    const drop: CanvasInteraction['drop'] = (e, at) => {
      const s = api();
      const variableId = e.dataTransfer.getData(VARIABLE_DRAG_MIME);
      if (variableId) {
        // 변수는 읽기 노드로 놓고, Alt 를 누르고 놓으면 쓰기 노드다.
        s.addNode({
          kind: e.altKey ? 'var/set' : 'var/get',
          position: at.world,
          data: {values: {variableId}},
        });
        return;
      }
      const kind = e.dataTransfer.getData(NODE_DRAG_MIME);
      if (!kind || !s.resolver().def({kind})) return;
      s.addNode({kind, position: at.world, data: {values: {}}});
    };

    return {pointerDown, pointerMove, pointerUp, keyDown, dragOver, drop};
  }, [store, scene]);

  // 잇는 중에는 받을 수 있는 핀을 밝히고 나머지를 흐린다.
  const wire = shown?.kind === 'wire' ? shown : null;
  const pinState = useMemo(() => {
    if (!wire) return undefined;
    const anchor = wire.anchors[0];
    return (
      node: string,
      _handle: string,
      side: 'in' | 'out',
      type: GraphPortType
    ): PinState => {
      if (side !== wire.seek) return 'no';
      if (wire.anchors.some(a => a.pin.node === node)) return 'no';
      const match =
        side === 'in' ? typeMatch(anchor.type, type) : typeMatch(type, anchor.type);
      return match === 'direct' ? 'ok' : match === 'convert' ? 'convert' : 'no';
    };
  }, [wire]);

  let overlay: ReactNode = null;
  if (shown?.kind === 'nodes') {
    overlay = (
      <svg
        data-testid="snap-guides"
        className="absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
        aria-hidden
      >
        {shown.guides.map(g => (
          <line
            key={`${g.axis}${g.at}`}
            data-guide={g.axis}
            x1={g.axis === 'x' ? g.at : g.from}
            x2={g.axis === 'x' ? g.at : g.to}
            y1={g.axis === 'x' ? g.from : g.at}
            y2={g.axis === 'x' ? g.to : g.at}
            stroke="var(--graph-node-border-selected)"
            strokeWidth={1}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    );
  } else if (shown?.kind === 'cut') {
    overlay = (
      <svg
        data-testid="cut-line"
        className="absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
        aria-hidden
      >
        <line
          x1={shown.start.x}
          y1={shown.start.y}
          x2={shown.at.x}
          y2={shown.at.y}
          stroke="var(--graph-log-error)"
          strokeWidth={2}
          strokeDasharray="5 4"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  } else if (shown?.kind === 'marquee') {
    const r = rectOf(shown.start, shown.at);
    overlay = (
      <div
        data-testid="marquee"
        className="absolute border border-(--graph-node-border-selected) bg-(--graph-node-border-selected)/10"
        style={{left: r.x, top: r.y, width: r.width, height: r.height}}
      />
    );
  } else if (wire) {
    overlay = (
      <svg
        data-testid="pending-wire"
        className="absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
        aria-hidden
      >
        {wire.anchors.map(anchor => {
          const start = pinCenter(
            scene,
            anchor.pin.node,
            anchor.pin.handle,
            anchor.side
          );
          if (!start) return null;
          const c =
            anchor.side === 'out'
              ? edgeCurve(start, wire.at)
              : edgeCurve(wire.at, start);
          return (
            <path
              key={`${anchor.pin.node}:${anchor.pin.handle}`}
              d={`M${c.from.x},${c.from.y} C${c.c1.x},${c.c1.y} ${c.c2.x},${c.c2.y} ${c.to.x},${c.to.y}`}
              fill="none"
              stroke={`var(--graph-pin-${anchor.type})`}
              strokeWidth={2.5}
              strokeDasharray="6 4"
            />
          );
        })}
      </svg>
    );
  }

  const onEdge = shown?.kind === 'nodes' ? shown.onEdge : null;
  const decor = useMemo<Partial<CanvasDecor>>(
    () =>
      readOnly
        ? {}
        : {pinState, highlightEdges: onEdge ? new Set([onEdge]) : undefined},
    [readOnly, pinState, onEdge]
  );
  const pointer = useCallback(() => pointerRef.current, []);
  return {interaction, decor, overlay, pointer};
}
