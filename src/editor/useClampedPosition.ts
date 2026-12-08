import {useLayoutEffect, useState, type RefObject} from 'react';

/**
 * 떠 있는 창(노드 찾기 · 메뉴)을 캔버스 안에 둔다. 그린 뒤 창과 부모의 크기를 재서 넘치면 왼쪽 · 위로 당긴다.
 */
export function useClampedPosition(
  ref: RefObject<HTMLElement | null>,
  position: {x: number; y: number},
  margin = 8
): {x: number; y: number} {
  const {x, y} = position;
  const [clamped, setClamped] = useState({x, y});
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.offsetParent as HTMLElement | null | undefined;
    if (!el || !parent || parent.clientWidth === 0) {
      setClamped({x, y});
      return;
    }
    const maxX = parent.clientWidth - el.offsetWidth - margin;
    const maxY = parent.clientHeight - el.offsetHeight - margin;
    setClamped({
      x: Math.max(margin, Math.min(x, maxX)),
      y: Math.max(margin, Math.min(y, maxY)),
    });
  }, [ref, x, y, margin]);
  return clamped;
}
