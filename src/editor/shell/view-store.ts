import {createStore, type StoreApi} from 'zustand/vanilla';

import type {Viewport} from '@/editor/canvas/viewport';

/** 캔버스의 화면(뷰포트 · 크기). 상태 줄 · 미니맵이 읽는다. 문서에는 넣지 않는다. */
export interface ViewState {
  viewport: Viewport | null;
  size: {width: number; height: number};
}

export type ViewStore = StoreApi<ViewState>;

export function createViewStore(): ViewStore {
  return createStore<ViewState>()(() => ({
    viewport: null,
    size: {width: 0, height: 0},
  }));
}
