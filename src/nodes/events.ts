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

/**
 * 간격을 두고 되풀이하는 이벤트. 실행은 엔진이 맡는다(구조 노드): 바로 한 번 돌고, interval 초씩 기다리며 count 번까지
 * 돈다(상한 `TICK_MAX_COUNT`). 멈추면 기다림도 끝난다.
 */
const tick = defineNode({
  kind: 'event/tick',
  label: 'On Tick',
  category: 'Events',
  color: EVENT_COLOR,
  description: '간격을 두고 정해진 횟수만큼 되풀이합니다',
  event: true,
  shape: 'event',
  inputs: {interval: t.float({default: 1}), count: t.integer({default: 10})},
  outputs: {exec: t.exec(), tick: t.integer()},
  run: () => ({exec: true, tick: 0}),
});

export const eventNodes: NodeDef[] = [onStart, customEvent, callEvent, tick];
