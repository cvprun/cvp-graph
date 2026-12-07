/** 그래프 편집기의 공개 진입점(docs/guides/api.md). 엔진 · 문서 형식도 다시 내보낸다. */
export * from '@/engine';
export {
  layoutGraph,
  type LaidOutPosition,
  type LayoutInputEdge,
  type LayoutInputNode,
} from '@/lib/layout-lazy';
