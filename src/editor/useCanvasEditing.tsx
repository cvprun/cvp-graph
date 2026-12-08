import {useMemo, useRef, useState, type ReactNode} from 'react';

import {useStore} from 'zustand';

import type {GraphPortType} from '@/core/document';
import type {CanvasInteraction, PointerInfo} from '@/editor/canvas/interaction';
import {edgeCurve, type Point, type Rect} from '@/editor/canvas/geometry';
import {hitTest, nodesInFrame, nodesInRect, pinCenter} from '@/editor/canvas/hit-test';
import type {CanvasDecor, PinState} from '@/editor/canvas/renderer';
import type {Scene} from '@/editor/canvas/scene';
import {edgesAt, graphOf, typeMatch, type Pin} from '@/editor/document-ops';
import type {EditorStore} from '@/editor/store';
import {NODE_DRAG_MIME, VARIABLE_DRAG_MIME} from '@/lib/canvas-dnd';

/**
 * 새 캔버스의 기본 편집: 고르기(누르기 · Shift · 상자 · Ctrl A) · 끌어 옮기기(프레임은 안의 노드와 함께) · 잇기 ·
 * 연결 옮기기(Ctrl + 핀 끌기) · 끊기(Alt + 핀 클릭) · 지우기 · 복사 · 붙여넣기 · 복제 · 되돌리기 · 끌어 놓기.
 */

/** 끌기로 보는 최소 거리(화면 화소). */
const DRAG_THRESHOLD = 3;

type Gesture =
  | {kind: 'nodes'; start: PointerInfo; origins: Map<string, Point>; moved: boolean}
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
  | {kind: 'marquee'; start: Point; at: Point; add: boolean};

export interface CanvasEditing {
  interaction: CanvasInteraction;
  decor: Partial<CanvasDecor>;
  overlay: ReactNode;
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

export function useCanvasEditing(store: EditorStore, scene: Scene): CanvasEditing {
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
        gestureRef.current = {kind: 'nodes', start: at, origins, moved: false};
        return true;
      }
      if (hit.kind === 'edge') {
        s.select([], [hit.edge], e.shiftKey ? 'toggle' : 'replace');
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

    const pointerMove: CanvasInteraction['pointerMove'] = (_e, at) => {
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
        const positions = new Map<string, Point>();
        for (const [id, origin] of g.origins)
          positions.set(id, {x: origin.x + dx, y: origin.y + dy});
        api().placeNodes(positions);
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
        if (g.moved) s.endGesture();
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
  if (shown?.kind === 'marquee') {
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

  return {interaction, decor: readOnly ? {} : {pinState}, overlay};
}
