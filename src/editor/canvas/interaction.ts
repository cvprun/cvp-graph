import type {DragEvent, KeyboardEvent, MouseEvent, PointerEvent} from 'react';

import type {Point} from '@/editor/canvas/geometry';

/** 포인터의 자리. */
export interface PointerInfo {
  /** 캔버스 안의 화면 좌표. */
  screen: Point;
  world: Point;
  zoom: number;
}

/**
 * 편집 입력. 캔버스는 화면 옮기기(Space + 끌기 · 가운데 단추)와 확대만 스스로 하고 나머지는 여기에 넘긴다. 값 입력
 * (input · select 등) 위의 포인터와 키는 넘기지 않는다.
 */
export interface CanvasInteraction {
  /** true 를 돌려주면 그 포인터를 붙잡고 다음 move · up 을 넘긴다. */
  pointerDown?(e: PointerEvent, at: PointerInfo): boolean;
  pointerMove?(e: PointerEvent, at: PointerInfo): void;
  pointerUp?(e: PointerEvent, at: PointerInfo): void;
  /** true 를 돌려주면 처리한 것이다. */
  keyDown?(e: KeyboardEvent): boolean;
  dragOver?(e: DragEvent): boolean;
  doubleClick?(e: MouseEvent, at: PointerInfo): void;
  /** 우클릭. true 를 돌려주면 브라우저 메뉴를 막는다. */
  contextMenu?(e: MouseEvent, at: PointerInfo): boolean;
  drop?(e: DragEvent, at: PointerInfo): void;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, select, textarea, button, [contenteditable="true"]') !== null
  );
}

/** 캔버스를 밖에서 움직이는 손잡이(`GraphCanvasNext` 의 `handleRef`). */
export interface CanvasHandle {
  /** 노드들(비우면 전체)이 화면에 다 보이게 한다. */
  fitTo(ids?: readonly string[]): void;
  /** 노드 하나를 화면 가운데로(확대는 그대로). */
  centerOn(id: string): void;
  viewport(): {x: number; y: number; zoom: number} | null;
  setViewport(viewport: {x: number; y: number; zoom: number}): void;
  /** 화면 가운데를 기준으로 확대한다. */
  zoomBy(factor: number): void;
  /** 캔버스의 화면 크기(CSS 화소). */
  size(): {width: number; height: number};
  focus(): void;
}
