import {EVENT_PAYLOAD_VARIABLE, type NodeDef} from '@/core/schema';

const onStart: NodeDef = {
  kind: 'event/on-start',
  label: 'On Start',
  category: 'Events',
  color: '#B33030',
  description: '그래프 실행 시 최초 진입점',
  inputs: [],
  outputs: [{id: 'exec', label: '', type: 'exec'}],
  isPure: false,
  isEvent: true,
  shape: 'event',
  compute: () => ({exec: true}),
};

const customEvent: NodeDef = {
  kind: 'event/custom',
  label: 'Custom Event',
  category: 'Events',
  color: '#B33030',
  description: '이름으로 호출 가능한 커스텀 이벤트 진입점',
  inputs: [],
  outputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'payload', label: 'Payload', type: 'any'},
  ],
  isPure: false,
  isEvent: true,
  shape: 'event',
  compute: (_inputs, context) => {
    const payload = context.variables.get(EVENT_PAYLOAD_VARIABLE);
    return {exec: true, payload};
  },
};

/**
 * 같은 그래프의 커스텀 이벤트를 부른다. 실행은 엔진이 가로채 처리하므로
 * (`event/call` 분기) compute 는 자기 exec 출구만 열어 준다.
 */
const callEvent: NodeDef = {
  kind: 'event/call',
  label: 'Call Event',
  category: 'Events',
  color: '#B33030',
  description: '같은 그래프의 커스텀 이벤트를 실행합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'payload', label: 'Payload', type: 'any'},
  ],
  outputs: [{id: 'exec', label: '', type: 'exec'}],
  isPure: false,
  isEvent: false,
  compute: () => ({exec: true}),
};

export const eventNodes: NodeDef[] = [onStart, customEvent, callEvent];
