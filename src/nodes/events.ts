import {defineNode, t} from '@/core/define-node';
import {EVENT_PAYLOAD_VARIABLE, type NodeDef} from '@/core/schema';

const EVENT_COLOR = '#B33030';

const onStart = defineNode({
  kind: 'event/on-start',
  label: 'On Start',
  category: 'Events',
  color: EVENT_COLOR,
  description: '그래프 실행 시 최초 진입점',
  event: true,
  shape: 'event',
  outputs: {exec: t.exec()},
  run: () => ({exec: true}),
});

const customEvent = defineNode({
  kind: 'event/custom',
  label: 'Custom Event',
  category: 'Events',
  color: EVENT_COLOR,
  description: '이름으로 호출 가능한 커스텀 이벤트 진입점',
  event: true,
  shape: 'event',
  outputs: {exec: t.exec(), payload: t.any()},
  run: ({variables}) => ({exec: true, payload: variables.get(EVENT_PAYLOAD_VARIABLE)}),
});

/**
 * 같은 그래프의 커스텀 이벤트를 부른다. 실행은 엔진이 가로채 처리하므로(구조 노드) run 은 자기 exec 출구만 열어
 * 준다.
 */
const callEvent = defineNode({
  kind: 'event/call',
  label: 'Call Event',
  category: 'Events',
  color: EVENT_COLOR,
  description: '같은 그래프의 커스텀 이벤트를 실행합니다',
  inputs: {exec: t.exec(), payload: t.any()},
  outputs: {exec: t.exec()},
  run: () => ({exec: true}),
});

export const eventNodes: NodeDef[] = [onStart, customEvent, callEvent];
