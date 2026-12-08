import {useCallback} from 'react';

import {useStore} from 'zustand';

import {MAIN_GRAPH_ID} from '@/core/document';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';

/** 그래프 id 의 보이는 이름: 이벤트 그래프 · 함수 이름. */
export function useGraphName(store: EditorStore): (graphId: string) => string {
  const {t} = useGraphI18n();
  const functions = useStore(store, s => s.document.functions);
  return useCallback(
    (graphId: string) => {
      if (graphId === MAIN_GRAPH_ID) return t('graph.shell.mainGraph');
      return functions.find(f => f.graph === graphId)?.name ?? graphId;
    },
    [functions, t]
  );
}
