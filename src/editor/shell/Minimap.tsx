import {useEffect, useRef, memo} from 'react';

import {useStore} from 'zustand';

import {unionRects, type Rect} from '@/editor/canvas/geometry';
import type {CanvasHandle} from '@/editor/canvas/interaction';
import type {Scene} from '@/editor/canvas/scene';
import {visibleRect} from '@/editor/canvas/viewport';
import type {EditorStore} from '@/editor/store';
import type {ViewStore} from '@/editor/shell/view-store';
import {useGraphI18n} from '@/i18n/useGraphI18n';

/**
 * 미니맵: 노드 전부(범주 색 상자)와 지금 화면(테두리)을 작게 그린다. 누르거나 끌면 그 자리를 화면 가운데로 옮긴다.
 */
export const MINIMAP_WIDTH = 200;
export const MINIMAP_HEIGHT = 130;
const PAD = 8;

interface Mapping {
  scale: number;
  ox: number;
  oy: number;
}

function mapping(bounds: Rect): Mapping {
  const scale = Math.min(
    (MINIMAP_WIDTH - PAD * 2) / Math.max(1, bounds.width),
    (MINIMAP_HEIGHT - PAD * 2) / Math.max(1, bounds.height)
  );
  return {
    scale,
    ox: PAD + (MINIMAP_WIDTH - PAD * 2 - bounds.width * scale) / 2 - bounds.x * scale,
    oy: PAD + (MINIMAP_HEIGHT - PAD * 2 - bounds.height * scale) / 2 - bounds.y * scale,
  };
}

function Minimap({
  store,
  view,
  scene,
  canvas,
}: {
  store: EditorStore;
  view: ViewStore;
  scene: Scene;
  canvas: React.RefObject<CanvasHandle | null>;
}) {
  const {t} = useGraphI18n();
  const ref = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<Mapping | null>(null);
  const document = useStore(store, s => s.settled);
  const viewport = useStore(view, s => s.viewport);
  const size = useStore(view, s => s.size);

  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = MINIMAP_WIDTH * dpr;
    el.height = MINIMAP_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);
    const view =
      viewport && size.width > 0
        ? visibleRect(viewport, size.width, size.height)
        : null;
    const rects = [...scene.nodes.values()].map(n => n.rect);
    const bounds = unionRects(view ? [...rects, view] : rects);
    if (!bounds) {
      mapRef.current = null;
      return;
    }
    const m = mapping(bounds);
    mapRef.current = m;
    for (const node of scene.nodes.values()) {
      const r = node.rect;
      ctx.globalAlpha = node.form === 'frame' ? 0.2 : 0.85;
      ctx.fillStyle = node.color;
      ctx.fillRect(
        m.ox + r.x * m.scale,
        m.oy + r.y * m.scale,
        Math.max(1.5, r.width * m.scale),
        Math.max(1.5, r.height * m.scale)
      );
    }
    ctx.globalAlpha = 1;
    if (view) {
      ctx.strokeStyle = getComputedStyle(el).color || '#888';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        m.ox + view.x * m.scale,
        m.oy + view.y * m.scale,
        view.width * m.scale,
        view.height * m.scale
      );
    }
  }, [scene, document, viewport, size]);

  const moveTo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const m = mapRef.current;
    const handle = canvas.current;
    const v = handle?.viewport();
    if (!m || !handle || !v) return;
    const box = e.currentTarget.getBoundingClientRect();
    const world = {
      x: (e.clientX - box.left - m.ox) / m.scale,
      y: (e.clientY - box.top - m.oy) / m.scale,
    };
    const {width, height} = handle.size();
    handle.setViewport({
      zoom: v.zoom,
      x: width / 2 - world.x * v.zoom,
      y: height / 2 - world.y * v.zoom,
    });
  };

  return (
    <canvas
      ref={ref}
      data-testid="minimap"
      role="img"
      aria-label={t('graph.shell.controls.minimap')}
      width={MINIMAP_WIDTH}
      height={MINIMAP_HEIGHT}
      className="absolute right-3 bottom-3 z-10 cursor-pointer rounded-md border border-border bg-card/90 text-foreground/70 shadow"
      style={{width: MINIMAP_WIDTH, height: MINIMAP_HEIGHT}}
      onPointerDown={e => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        moveTo(e);
      }}
      onPointerMove={e => {
        if (e.buttons & 1) moveTo(e);
      }}
    />
  );
}

// 편집기가 다시 그려져도(끌기 중 매 움직임) 받은 값이 같으면 다시 그리지 않는다.
export default memo(Minimap);
