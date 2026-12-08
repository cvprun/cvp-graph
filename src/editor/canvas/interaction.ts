import type {DragEvent, KeyboardEvent, PointerEvent} from 'react';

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
  drop?(e: DragEvent, at: PointerInfo): void;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('input, select, textarea, button, [contenteditable="true"]') !== null
  );
}
