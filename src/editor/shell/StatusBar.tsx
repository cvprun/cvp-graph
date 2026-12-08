import {memo} from 'react';
import {useStore} from 'zustand';

import type {Scene} from '@/editor/canvas/scene';
import {visibleRect} from '@/editor/canvas/viewport';
import type {EditorStore} from '@/editor/store';
import type {ViewStore} from '@/editor/shell/view-store';
import {useGraphI18n} from '@/i18n/useGraphI18n';

/** 상태 줄: 노드 · 연결 · 고른 것 · 화면 안의 노드 · 확대. */
function StatusBar({
  store,
  view,
  scene,
}: {
  store: EditorStore;
  view: ViewStore;
  scene: Scene;
}) {
  const {t} = useGraphI18n();
  const selected = useStore(store, s => s.selectedNodes.size + s.selectedEdges.size);
  // 장면은 문서가 바뀌면 고쳐진다. 문서를 구독해 수를 다시 읽는다.
  useStore(store, s => s.document);
  const viewport = useStore(view, s => s.viewport);
  const size = useStore(view, s => s.size);
  const visible =
    viewport && size.width > 0
      ? scene.nodeIndex.query(visibleRect(viewport, size.width, size.height)).length
      : 0;
  const item = (key: string, text: string) => (
    <span data-status={key} className="tabular-nums">
      {text}
    </span>
  );
  return (
    <div
      role="status"
      data-testid="status-bar"
      aria-label={t('graph.shell.status.label')}
      className="flex h-6 shrink-0 items-center gap-4 border-t border-border bg-muted/40 px-3 text-[11px] text-muted-foreground"
    >
      {item('nodes', t('graph.shell.status.nodes', {count: scene.nodes.size}))}
      {item('edges', t('graph.shell.status.edges', {count: scene.edges.size}))}
      {item('selected', t('graph.shell.status.selected', {count: selected}))}
      {item('visible', t('graph.shell.status.visible', {count: visible}))}
      <span className="ml-auto" />
      {item(
        'zoom',
        t('graph.shell.status.zoom', {percent: Math.round((viewport?.zoom ?? 1) * 100)})
      )}
    </div>
  );
}

// 편집기가 다시 그려져도(끌기 중 매 움직임) 받은 값이 같으면 다시 그리지 않는다.
export default memo(StatusBar);
