import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import NodeView from '@/editor/canvas/NodeView';
import {
  drawScene,
  NO_DECOR,
  pickDomNodes,
  type CanvasDecor,
} from '@/editor/canvas/renderer';
import {
  isEditableTarget,
  type CanvasHandle,
  type CanvasInteraction,
  type PointerInfo,
} from '@/editor/canvas/interaction';
import type {Scene, SceneNode} from '@/editor/canvas/scene';
import {
  FALLBACK_THEME,
  readCanvasTheme,
  watchTheme,
  type CanvasTheme,
} from '@/editor/canvas/theme';
import {
  clampZoom,
  fitRect,
  panBy,
  toWorld,
  visibleRect,
  zoomAt,
  type Viewport,
} from '@/editor/canvas/viewport';
import {cn} from '@/ui/cn';

/**
 * 새 캔버스(docs/plans/blueprint-editor.md 의 phase 14). 캔버스 한 장이 바탕 · 격자 · 프레임 · 연결선 · 먼 노드를 그리고,
 * 확대가 크면 화면 안의 노드를 DOM 층에 그린다. 뷰포트는 React 상태가 아니라 ref 에 두고 바뀌면 다음 프레임에 한 번
 * 그린다. 입력: 휠 줌(포인터 기준) · 트랙패드 핀치(Ctrl + 휠) · Space + 끌기 · 가운데 단추 끌기 · Home(전체 보기) ·
 * F(고른 것, 없으면 전체).
 */

export interface GraphCanvasNextProps {
  scene: Scene;
  /** 장면을 고칠 때마다 바뀌는 수(`Scene.version`). 바뀌면 다시 그린다. */
  version?: number;
  interaction?: CanvasInteraction;
  /** DOM 층(세계 좌표) 위에 더 그릴 것(상자 고르기 등). */
  layerOverlay?: ReactNode;
  /** 화면 좌표로 위에 얹을 것(노드 찾기 · 메뉴 등). */
  overlay?: ReactNode;
  handleRef?: Ref<CanvasHandle>;
  /** 처음 뷰포트. 없으면 전체 보기. */
  initialViewport?: Viewport;
  onViewportChange?(viewport: Viewport): void;
  /** F 가 맞출 노드. */
  selection?: readonly string[];
  /** 왼쪽 단추로 빈 곳을 끌어도 화면을 옮긴다(읽기 전용 화면). */
  panOnDrag?: boolean;
  /** 화면의 상태(고름 · 실행 중 · 오류 · 중단점). */
  decor?: CanvasDecor;
  /** 노드의 값(핀 값 · 선택지)을 고친다. 없으면 값 입력이 막힌다. */
  onValueChange?(nodeId: string, key: string, value: unknown): void;
  /** DOM 층의 노드 하나를 그린다. 없으면 `NodeView`. */
  renderNode?(node: SceneNode): ReactNode;
  className?: string;
}

const raf: (cb: () => void) => number =
  typeof requestAnimationFrame === 'function'
    ? cb => requestAnimationFrame(cb)
    : cb => setTimeout(cb, 16) as unknown as number;
const cancelRaf: (id: number) => void =
  typeof cancelAnimationFrame === 'function'
    ? id => cancelAnimationFrame(id)
    : clearTimeout;

/** 휠 한 칸의 확대 배율. 줄 단위 휠은 화소로 바꾼다. */
function wheelFactor(e: WheelEvent): number {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  const delta = e.deltaY * unit;
  return Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export default function GraphCanvasNext({
  scene,
  version = 0,
  interaction,
  layerOverlay,
  overlay,
  handleRef,
  initialViewport,
  onViewportChange,
  selection,
  panOnDrag = false,
  decor = NO_DECOR,
  onValueChange,
  renderNode,
  className,
}: GraphCanvasNextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<Viewport | null>(initialViewport ?? null);
  const sizeRef = useRef({width: 0, height: 0, dpr: 1});
  const themeRef = useRef<CanvasTheme>(FALLBACK_THEME);
  const frameRef = useRef(0);
  const domRef = useRef<{ids: string[]; set: ReadonlySet<string>}>({
    ids: [],
    set: new Set(),
  });
  const [domIds, setDomIds] = useState<string[]>([]);
  const onViewportChangeRef = useRef(onViewportChange);
  const selectionRef = useRef(selection);
  const decorRef = useRef(decor);
  useLayoutEffect(() => {
    onViewportChangeRef.current = onViewportChange;
    selectionRef.current = selection;
    decorRef.current = decor;
  });

  const draw = useCallback(() => {
    frameRef.current = 0;
    const container = containerRef.current;
    const v = viewportRef.current;
    const {width, height, dpr} = sizeRef.current;
    if (!container || !v || width === 0 || height === 0) return;
    const ids = pickDomNodes(scene, visibleRect(v, width, height), v.zoom);
    if (!sameList(ids, domRef.current.ids)) {
      domRef.current = {ids, set: new Set(ids)};
      setDomIds(ids);
    }
    if (layerRef.current) {
      layerRef.current.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
    }
    container.dataset.zoom = v.zoom.toFixed(3);
    container.dataset.domNodes = String(ids.length);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const stats = drawScene(ctx, {
      scene,
      viewport: v,
      width,
      height,
      dpr,
      theme: themeRef.current,
      domNodes: domRef.current.set,
      decor: decorRef.current,
      time: performance.now(),
    });
    container.dataset.visibleNodes = String(stats.visibleNodes);
    container.dataset.level = stats.level;
  }, [scene]);

  const invalidate = useCallback(() => {
    if (!frameRef.current) frameRef.current = raf(draw);
  }, [draw]);

  /** 처음 맞춤이 저절로 된 것이면 참. 사용자가 화면을 움직이기 전에는 크기가 바뀌면 다시 맞춘다. */
  const autoFitRef = useRef(false);
  const setViewport = useCallback(
    (next: Viewport, auto = false) => {
      autoFitRef.current = auto;
      viewportRef.current = next;
      invalidate();
      onViewportChangeRef.current?.(next);
    },
    [invalidate]
  );

  const fit = useCallback(
    (ids?: readonly string[], auto = false) => {
      const {width, height} = sizeRef.current;
      if (width === 0 || height === 0) return;
      const rects = (ids && ids.length > 0 ? ids : [...scene.nodes.keys()])
        .map(id => scene.nodes.get(id)?.rect)
        .filter(r => r !== undefined);
      const bounds =
        rects.length > 0
          ? rects.reduce((a, r) => {
              const x = Math.min(a.x, r.x);
              const y = Math.min(a.y, r.y);
              return {
                x,
                y,
                width: Math.max(a.x + a.width, r.x + r.width) - x,
                height: Math.max(a.y + a.height, r.y + r.height) - y,
              };
            })
          : {x: 0, y: 0, width: width, height: height};
      setViewport(fitRect(bounds, width, height), auto);
    },
    [scene, setViewport]
  );

  useImperativeHandle(
    handleRef,
    () => ({
      fitTo: ids => fit(ids),
      centerOn: id => {
        const v = viewportRef.current;
        const r = scene.nodes.get(id)?.rect;
        const {width, height} = sizeRef.current;
        if (!v || !r) return;
        setViewport({
          zoom: v.zoom,
          x: width / 2 - (r.x + r.width / 2) * v.zoom,
          y: height / 2 - (r.y + r.height / 2) * v.zoom,
        });
      },
      viewport: () => viewportRef.current,
      setViewport: next => setViewport({...next, zoom: clampZoom(next.zoom)}),
      zoomBy: factor => {
        const v = viewportRef.current;
        const {width, height} = sizeRef.current;
        if (v) setViewport(zoomAt(v, {x: width / 2, y: height / 2}, factor));
      },
      size: () => ({width: sizeRef.current.width, height: sizeRef.current.height}),
      focus: () => containerRef.current?.focus({preventScroll: true}),
    }),
    [fit, scene, setViewport]
  );

  // 크기 · 화소 비율.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    let media: MediaQueryList | null = null;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      sizeRef.current = {width: rect.width, height: rect.height, dpr};
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      if ((!viewportRef.current || autoFitRef.current) && rect.width > 0)
        fit(undefined, true);
      else if (viewportRef.current) onViewportChangeRef.current?.(viewportRef.current);
      invalidate();
    };
    const watchDpr = () => {
      media?.removeEventListener('change', onDpr);
      media =
        typeof window.matchMedia === 'function'
          ? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
          : null;
      media?.addEventListener('change', onDpr);
    };
    function onDpr() {
      measure();
      watchDpr();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    measure();
    watchDpr();
    return () => {
      observer.disconnect();
      media?.removeEventListener('change', onDpr);
    };
  }, [fit, invalidate]);

  // 테마.
  useEffect(() => {
    const read = () => {
      if (containerRef.current)
        themeRef.current = readCanvasTheme(containerRef.current);
      invalidate();
    };
    read();
    return watchTheme(read);
  }, [invalidate]);

  // 장면 · 상태가 바뀌면 다시 그린다. 실행 중인 연결선은 흐름이 움직이므로 계속 그린다.
  useEffect(() => {
    invalidate();
    if (!decor.runningEdges?.size) return;
    let id = 0;
    const tick = () => {
      invalidate();
      id = raf(tick);
    };
    id = raf(tick);
    return () => cancelRaf(id);
  }, [decor, version, invalidate]);
  useEffect(() => {
    invalidate();
    return () => {
      if (frameRef.current) cancelRaf(frameRef.current);
      frameRef.current = 0;
    };
  }, [invalidate]);

  // 휠은 화면이 밀리지 않게 passive 가 아닌 듣개로 받는다.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewportRef.current;
      if (!v) return;
      e.preventDefault();
      const box = container.getBoundingClientRect();
      setViewport(
        zoomAt(v, {x: e.clientX - box.left, y: e.clientY - box.top}, wheelFactor(e))
      );
    };
    container.addEventListener('wheel', onWheel, {passive: false});
    return () => container.removeEventListener('wheel', onWheel);
  }, [setViewport]);

  // DOM 노드의 크기를 재서 장면(색인 · 연결선)을 고친다.
  const measure = useCallback(
    (elements: Iterable<Element>) => {
      let changed = false;
      for (const el of elements) {
        if (!(el instanceof HTMLElement)) continue;
        const id = el.dataset.nodeId;
        if (!id || el.offsetWidth === 0) continue;
        changed = scene.resizeNode(id, el.offsetWidth, el.offsetHeight) || changed;
      }
      if (changed) invalidate();
    },
    [scene, invalidate]
  );
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(entries => measure(entries.map(e => e.target)));
    resizeObserverRef.current = observer;
    return () => observer.disconnect();
  }, [measure]);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const observer = resizeObserverRef.current;
    if (!layer) return;
    const nodes = layer.querySelectorAll('[data-node-id]');
    measure(nodes);
    for (const el of nodes) observer?.observe(el);
  }, [domIds, measure]);

  const spaceRef = useRef(false);
  const panRef = useRef<{pointerId: number; x: number; y: number} | null>(null);
  const [cursor, setCursor] = useState<'default' | 'grab' | 'grabbing'>('default');

  /** 편집 입력이 붙잡은 포인터. */
  const capturedRef = useRef<number | null>(null);
  const pointerInfo = (e: {clientX: number; clientY: number}): PointerInfo | null => {
    const v = viewportRef.current;
    const container = containerRef.current;
    if (!v || !container) return null;
    const box = container.getBoundingClientRect();
    const screen = {x: e.clientX - box.left, y: e.clientY - box.top};
    return {screen, world: toWorld(v, screen), zoom: v.zoom};
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isEditableTarget(e.target)) return;
    const startPan =
      e.button === 1 || (e.button === 0 && (spaceRef.current || panOnDrag));
    containerRef.current?.focus({preventScroll: true});
    if (!startPan) {
      const at = pointerInfo(e);
      if (at && interaction?.pointerDown?.(e, at)) {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        capturedRef.current = e.pointerId;
      }
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    panRef.current = {pointerId: e.pointerId, x: e.clientX, y: e.clientY};
    setCursor('grabbing');
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const v = viewportRef.current;
    if (!pan || pan.pointerId !== e.pointerId || !v) {
      const at = pointerInfo(e);
      if (at) interaction?.pointerMove?.(e, at);
      return;
    }
    setViewport(panBy(v, e.clientX - pan.x, e.clientY - pan.y));
    panRef.current = {...pan, x: e.clientX, y: e.clientY};
  };
  const endPan = (e: React.PointerEvent<HTMLDivElement>) => {
    if (capturedRef.current === e.pointerId) {
      capturedRef.current = null;
      const at = pointerInfo(e);
      if (at) interaction?.pointerUp?.(e, at);
      return;
    }
    if (panRef.current?.pointerId !== e.pointerId) return;
    panRef.current = null;
    setCursor(spaceRef.current ? 'grab' : 'default');
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isEditableTarget(e.target)) return;
    if (interaction?.keyDown?.(e)) {
      e.preventDefault();
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        if (!panRef.current) setCursor('grab');
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Home') {
      e.preventDefault();
      fit();
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      fit(selectionRef.current);
    }
  };
  const onKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== ' ') return;
    spaceRef.current = false;
    if (!panRef.current) setCursor('default');
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="application"
      aria-roledescription="graph canvas"
      data-testid="graph-canvas-next"
      className={cn(
        'relative h-full w-full overflow-hidden outline-none select-none',
        className
      )}
      style={{cursor, touchAction: 'none'}}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onDoubleClick={e => {
        if (isEditableTarget(e.target)) return;
        const at = pointerInfo(e);
        if (at) interaction?.doubleClick?.(e, at);
      }}
      onContextMenu={e => {
        if (isEditableTarget(e.target)) return;
        const at = pointerInfo(e);
        if (at && interaction?.contextMenu?.(e, at)) e.preventDefault();
      }}
      onDragOver={e => {
        if (interaction?.dragOver?.(e)) e.preventDefault();
      }}
      onDrop={e => {
        const at = pointerInfo(e);
        if (!at || !interaction?.drop) return;
        e.preventDefault();
        interaction.drop(e, at);
      }}
      onBlur={() => {
        spaceRef.current = false;
        if (!panRef.current) setCursor('default');
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0" aria-hidden />
      <div
        ref={layerRef}
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        data-testid="graph-dom-layer"
      >
        {domIds.map(id => {
          const node = scene.nodes.get(id);
          if (!node) return null;
          if (renderNode) return <div key={id}>{renderNode(node)}</div>;
          return (
            <NodeView
              key={id}
              node={node}
              scene={scene}
              onValueChange={onValueChange}
              state={{
                selected: decor.selectedNodes?.has(id),
                running: decor.runningNodes?.has(id),
                error: decor.errorNodes?.get(id),
                breakpoint: decor.breakpoints?.has(id),
                paused: decor.pausedNode === id,
                value: decor.values?.get(id),
              }}
              pinState={decor.pinState}
            />
          );
        })}
        {layerOverlay}
      </div>
      {overlay}
    </div>
  );
}
