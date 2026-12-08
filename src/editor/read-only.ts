import {createContext, useContext} from 'react';

/**
 * 편집기가 읽기 전용인가(`GraphEditor` 의 `readOnly`). 노드 안의 입력 · 접기 단추 · 캔버스 편집 · 팔레트 끌기가
 * 읽는다. 실행은 읽기 전용에서도 된다. 검사기 · 변수 패널은 `GraphEditor` 가 `fieldset` 으로 한꺼번에 막는다.
 */
export const GraphReadOnlyContext = createContext(false);

export function useGraphReadOnly(): boolean {
  return useContext(GraphReadOnlyContext);
}
