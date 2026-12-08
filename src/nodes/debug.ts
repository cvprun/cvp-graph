import {defineNode, t} from '@/core/define-node';
import {NodeFailure} from '@/core/errors';
import type {NodeDef} from '@/core/schema';
import {asString} from '@/nodes/string';

const DEBUG = {category: 'Debug', color: '#2563EB'} as const;

const print = defineNode({
  kind: 'debug/print',
  label: 'Print',
  category: 'Debug',
  color: '#2563EB',
  description: '실행 로그에 값을 출력합니다',
  inputs: {exec: t.exec(), message: t.any({default: ''})},
  outputs: {exec: t.exec()},
  run: ({inputs, log}) => {
    const message = inputs.message;
    log(typeof message === 'string' ? message : JSON.stringify(message));
    return {exec: true};
  },
});

/** 디버그 세션이 값이 바뀔 때마다 기록한다. 디버그를 켜지 않으면 그냥 지나간다. */
const watch = defineNode({
  ...DEBUG,
  kind: 'debug/watch',
  label: 'Watch',
  description: '디버그할 때 지나가는 값을 조사식 목록에 기록합니다',
  inputs: {exec: t.exec(), value: t.any(), label: t.string({default: ''})},
  outputs: {exec: t.exec(), value: t.any()},
  run: ({inputs}) => ({exec: true, value: inputs.value}),
});

/** 디버그 세션이 여기서 멈춘다. 디버그를 켜지 않으면 그냥 지나간다. */
const breakpoint = defineNode({
  ...DEBUG,
  kind: 'debug/breakpoint',
  label: 'Breakpoint',
  description: '디버그할 때 여기서 멈춥니다',
  inputs: {exec: t.exec()},
  outputs: {exec: t.exec()},
  cost: 0,
  run: () => ({exec: true}),
});

const assertNode = defineNode({
  ...DEBUG,
  kind: 'debug/assert',
  label: 'Assert',
  description: '조건이 거짓이면 실행을 오류로 멈춥니다',
  inputs: {
    exec: t.exec(),
    condition: t.boolean({default: true}),
    message: t.string({default: 'Assertion failed'}),
  },
  outputs: {exec: t.exec()},
  run: ({inputs}) => {
    if (!inputs.condition) {
      throw new NodeFailure(inputs.message || 'Assertion failed', 'assert-failed');
    }
    return {exec: true};
  },
});

/** 본문이 걸린 시간을 잰다. 실행은 엔진이 맡는다(구조 노드). */
const timer = defineNode({
  ...DEBUG,
  kind: 'debug/timer',
  label: 'Measure Time',
  description: '본문을 실행하는 데 걸린 시간(ms)을 기록합니다',
  inputs: {exec: t.exec(), label: t.string({default: 'Timer'})},
  outputs: {
    'exec-body': t.exec(),
    ms: t.float({label: 'ms'}),
    'exec-completed': t.exec(),
  },
  run: () => ({}),
});

/** 값을 그대로 넘긴다. 편집기는 마지막 값을 노드에 보인다. */
const preview = defineNode({
  ...DEBUG,
  kind: 'debug/preview',
  label: 'Preview',
  description: '지나가는 값을 노드에 보입니다',
  shape: 'pure',
  inputs: {value: t.any()},
  outputs: {value: t.any()},
  cost: 0,
  run: ({inputs}) => ({value: inputs.value}),
});

const logNode = defineNode({
  ...DEBUG,
  kind: 'debug/log',
  label: 'Log',
  description: '실행 기록에 정보 · 경고 · 오류 수준으로 한 줄을 남깁니다',
  inputs: {exec: t.exec(), message: t.any({default: ''})},
  outputs: {exec: t.exec()},
  options: [
    {
      id: 'level',
      label: 'Level',
      default: 'warn',
      choices: [
        {value: 'info', label: 'info'},
        {value: 'warn', label: 'warning'},
        {value: 'error', label: 'error'},
      ],
    },
  ],
  run: ({inputs, values, log}) => {
    const level =
      values.level === 'info' || values.level === 'error' ? values.level : 'warn';
    log(asString(inputs.message), level);
    return {exec: true};
  },
});

export const debugNodes: NodeDef[] = [
  print,
  watch,
  breakpoint,
  assertNode,
  timer,
  preview,
  logNode,
];
