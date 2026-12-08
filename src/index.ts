/** 그래프 편집기의 공개 진입점(`@cvprun/graph`, docs/guides/api.md). 엔진 · 문서 형식도 다시 내보낸다. */
export {default as GraphEditor, type GraphEditorProps} from '@/GraphEditor';
/** 만드는 중인 새 편집기. 임시 이름이다: phase 22 에서 `GraphEditor` 가 이것으로 바뀌고 이 이름은 없어진다. */
export {
  default as GraphEditorNext,
  type GraphEditorNextProps,
} from '@/editor/GraphEditorNext';

// 편집기를 직접 조립할 때 쓰는 부품. 모두 같은 스토어(`useGraphEditor`)를 읽는다.
export {default as EditorToolbar} from '@/components/editor/EditorToolbar';
export {default as ExecutionLog} from '@/components/editor/ExecutionLog';
export {
  default as GraphCanvas,
  type GraphCanvasProps,
  type GraphColorMode,
} from '@/components/editor/GraphCanvas';
export {default as NodeInspector} from '@/components/editor/NodeInspector';
export {default as NodePalette} from '@/components/editor/NodePalette';
export {default as VariablesPanel} from '@/components/editor/VariablesPanel';
export {GraphReadOnlyContext} from '@/components/read-only';

export {useGraphEditor} from '@/store/graph-editor';
export {useGraphHotkeys, type GraphHotkeysOptions} from '@/hooks/useGraphHotkeys';
export {graphI18n} from '@/i18n/resources';
export {
  layoutGraph,
  layoutGraphSync,
  type LaidOutPosition,
  type LayoutInputEdge,
  type LayoutInputNode,
  type LayoutOptions,
} from '@/editor/layout';

export * from '@/engine';
