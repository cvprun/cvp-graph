import {defineNode, t} from '@/core/define-node';
import {
  FUNCTION_CALL,
  FUNCTION_CATEGORY,
  FUNCTION_COLOR,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
} from '@/core/functions';
import type {NodeDef} from '@/core/schema';

/**
 * 함수 노드의 자리표시 정의. 핀은 문서의 함수 서명에서 나온다(`createDefResolver`). 실행은 엔진이 맡는다.
 */
const FN = {category: FUNCTION_CATEGORY, color: FUNCTION_COLOR, cost: 1} as const;

const call = defineNode({
  ...FN,
  kind: FUNCTION_CALL,
  label: 'Call Function',
  description: '함수를 부릅니다. 핀은 함수의 서명에서 나옵니다',
  inputs: {exec: t.exec()},
  outputs: {exec: t.exec()},
  run: () => ({}),
});

const entry = defineNode({
  ...FN,
  kind: FUNCTION_ENTRY,
  label: 'Function Entry',
  description: '함수가 시작하는 곳입니다. 출력은 함수의 입력입니다',
  shape: 'event',
  outputs: {exec: t.exec()},
  run: () => ({}),
});

const ret = defineNode({
  ...FN,
  kind: FUNCTION_RETURN,
  label: 'Return',
  description: '함수를 끝내고 입력을 함수의 출력으로 돌려줍니다',
  inputs: {exec: t.exec()},
  run: () => ({}),
});

export const functionNodes: NodeDef[] = [call, entry, ret];
