import type {GraphPortType} from '@/core/document';

/**
 * 캔버스의 색. CSS 변수(`src/styles/theme.css` 의 `--graph-*`)에서 읽는다. 테마가 바뀌면(`<html>` 의 클래스 · OS 설정)
 * 다시 읽고 다시 그린다(`watchTheme`).
 */
export interface CanvasTheme {
  background: string;
  gridMinor: string;
  gridMajor: string;
  nodeSurface: string;
  nodeBorder: string;
  nodeSelected: string;
  nodeText: string;
  nodeMuted: string;
  frameSurface: string;
  frameBorder: string;
  frameText: string;
  memoSurface: string;
  memoBorder: string;
  memoText: string;
  error: string;
  /** 실행 중 표시의 색. */
  running: string;
  pins: Record<GraphPortType, string>;
}

const PORT_TYPES: GraphPortType[] = [
  'exec',
  'boolean',
  'integer',
  'float',
  'string',
  'array',
  'object',
  'any',
];

/** CSS 변수가 없을 때(시험 · 스타일을 읽지 않은 곳) 쓰는 어두운 테마의 값. */
export const FALLBACK_THEME: CanvasTheme = {
  background: '#141414',
  gridMinor: '#1f1f1f',
  gridMajor: '#2a2a2a',
  nodeSurface: '#242424',
  nodeBorder: '#3d3d3d',
  nodeSelected: '#52a8ff',
  nodeText: '#ededed',
  nodeMuted: '#a1a1a1',
  frameSurface: 'rgba(120, 100, 40, 0.18)',
  frameBorder: 'rgba(200, 170, 80, 0.5)',
  frameText: '#f0dba0',
  memoSurface: '#3a3117',
  memoBorder: '#6e5b22',
  memoText: '#f6e9bd',
  error: '#ff6369',
  running: 'rgb(250, 204, 21)',
  pins: {
    exec: '#F2F2F2',
    boolean: '#E5484D',
    integer: '#68A3E0',
    float: '#A3D977',
    string: '#F0B53D',
    array: '#A78BFA',
    object: '#22C3DD',
    any: '#9CA3AF',
  },
};

export function readCanvasTheme(element: Element): CanvasTheme {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;
  const f = FALLBACK_THEME;
  const glow = style.getPropertyValue('--graph-exec-glow').trim();
  return {
    background: read('--graph-canvas-background', f.background),
    gridMinor: read('--graph-grid-minor', f.gridMinor),
    gridMajor: read('--graph-grid-major', f.gridMajor),
    nodeSurface: read('--graph-node-surface', f.nodeSurface),
    nodeBorder: read('--graph-node-border', f.nodeBorder),
    nodeSelected: read('--graph-node-border-selected', f.nodeSelected),
    nodeText: read('--graph-node-foreground', f.nodeText),
    nodeMuted: read('--graph-node-muted', f.nodeMuted),
    frameSurface: read('--graph-comment-surface', f.frameSurface),
    frameBorder: read('--graph-comment-border', f.frameBorder),
    frameText: read('--graph-comment-foreground', f.frameText),
    memoSurface: read('--graph-memo-surface', f.memoSurface),
    memoBorder: read('--graph-memo-border', f.memoBorder),
    memoText: read('--graph-memo-foreground', f.memoText),
    error: read('--graph-log-error', f.error),
    running: glow ? `rgb(${glow})` : f.running,
    pins: Object.fromEntries(
      PORT_TYPES.map(type => [type, read(`--graph-pin-${type}`, f.pins[type])])
    ) as Record<GraphPortType, string>,
  };
}

/** 테마가 바뀔 수 있는 때(`<html>` 의 class · style, OS 의 밝기 설정)에 `onChange` 를 부른다. 끊는 함수를 돌려준다. */
export function watchTheme(onChange: () => void): () => void {
  const root = document.documentElement;
  const observer = new MutationObserver(onChange);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-theme'],
  });
  const media =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  media?.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    media?.removeEventListener('change', onChange);
  };
}
