import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';
import {asString} from '@/nodes/string';

const FLOW = {category: 'Flow Control', color: '#6B7280'} as const;

const branch = defineNode({
  ...FLOW,
  kind: 'flow/branch',
  label: 'Branch',
  description: '조건에 따라 실행 흐름을 분기합니다 (if/else)',
  inputs: {exec: t.exec(), condition: t.boolean({default: false})},
  outputs: {'exec-true': t.exec(), 'exec-false': t.exec()},
  run: ({inputs}) => ({'exec-true': inputs.condition, 'exec-false': !inputs.condition}),
});

/** 반복 노드의 실행은 엔진이 맡는다(구조 노드). run 은 입력을 정리해 돌려줄 뿐이다. */
const forLoop = defineNode({
  ...FLOW,
  kind: 'flow/for-loop',
  label: 'For Loop',
  description: '정수 범위를 반복합니다 (first..last)',
  inputs: {
    exec: t.exec(),
    first: t.integer({default: 0}),
    last: t.integer({default: 0}),
  },
  outputs: {'exec-body': t.exec(), index: t.integer(), 'exec-completed': t.exec()},
  run: ({inputs}) => ({first: inputs.first, last: inputs.last}),
});

const forEach = defineNode({
  ...FLOW,
  kind: 'flow/for-each',
  label: 'For Each',
  description: '배열의 각 요소를 순회합니다',
  inputs: {exec: t.exec(), array: t.array({default: []})},
  outputs: {
    'exec-body': t.exec(),
    element: t.any(),
    index: t.integer(),
    'exec-completed': t.exec(),
  },
  run: ({inputs}) => ({array: inputs.array}),
});

const whileLoop = defineNode({
  ...FLOW,
  kind: 'flow/while',
  label: 'While Loop',
  description: '조건이 참인 동안 반복합니다',
  inputs: {exec: t.exec(), condition: t.boolean({default: false})},
  outputs: {'exec-body': t.exec(), 'exec-completed': t.exec()},
  run: ({inputs}) => ({condition: inputs.condition}),
});

const sequence = defineNode({
  ...FLOW,
  kind: 'flow/sequence',
  label: 'Sequence',
  description: '여러 실행 경로를 순차적으로 실행합니다',
  inputs: {exec: t.exec()},
  outputs: {
    'exec-0': t.exec({label: 'Then 0'}),
    'exec-1': t.exec({label: 'Then 1'}),
    'exec-2': t.exec({label: 'Then 2'}),
  },
  run: () => ({'exec-0': true, 'exec-1': true, 'exec-2': true}),
});

const delay = defineNode({
  ...FLOW,
  kind: 'flow/delay',
  label: 'Delay',
  description: 'N초 대기 후 실행을 계속합니다',
  inputs: {exec: t.exec(), duration: t.float({default: 1})},
  outputs: {'exec-completed': t.exec()},
  run: async ({inputs, host, signal}) => {
    await host.sleep(Math.max(0, inputs.duration) * 1000, signal);
    return {'exec-completed': true};
  },
});

const ifElse = defineNode({
  ...FLOW,
  kind: 'flow/if-else',
  label: 'If-Else Chain',
  description:
    '조건을 차례로 보고 처음 참인 것의 출력으로 갑니다. 모두 거짓이면 Else 로 갑니다.',
  inputs: {
    exec: t.exec(),
    cond0: t.boolean({default: false, label: 'If 0'}),
    cond1: t.boolean({default: false, label: 'If 1'}),
    cond2: t.boolean({default: false, label: 'If 2'}),
  },
  outputs: {
    'exec-then0': t.exec({label: 'Then 0'}),
    'exec-then1': t.exec({label: 'Then 1'}),
    'exec-then2': t.exec({label: 'Then 2'}),
    'exec-else': t.exec(),
  },
  run: ({inputs}) => {
    const conditions = [inputs.cond0, inputs.cond1, inputs.cond2];
    const at = conditions.findIndex(Boolean);
    return {[at < 0 ? 'exec-else' : `exec-then${at}`]: true};
  },
});

const switchNode = defineNode({
  ...FLOW,
  kind: 'flow/switch',
  label: 'Switch',
  description:
    '값을 문자열로 바꿔 경우들과 견주고 처음 같은 것의 출력으로 갑니다. 없으면 Default 로 갑니다.',
  inputs: {
    exec: t.exec(),
    value: t.any(),
    case0: t.string({default: '0', label: 'Case 0'}),
    case1: t.string({default: '1', label: 'Case 1'}),
    case2: t.string({default: '2', label: 'Case 2'}),
  },
  outputs: {
    'exec-case0': t.exec({label: 'Case 0'}),
    'exec-case1': t.exec({label: 'Case 1'}),
    'exec-case2': t.exec({label: 'Case 2'}),
    'exec-default': t.exec(),
  },
  run: ({inputs}) => {
    const value = asString(inputs.value);
    const at = [inputs.case0, inputs.case1, inputs.case2].indexOf(value);
    return {[at < 0 ? 'exec-default' : `exec-case${at}`]: true};
  },
});

const doWhile = defineNode({
  ...FLOW,
  kind: 'flow/do-while',
  label: 'Do-While Loop',
  description: '본문을 한 번 돈 뒤 조건이 참인 동안 되풀이합니다',
  inputs: {exec: t.exec(), condition: t.boolean({default: false})},
  outputs: {'exec-body': t.exec(), 'exec-completed': t.exec()},
  run: ({inputs}) => ({condition: inputs.condition}),
});

const breakNode = defineNode({
  ...FLOW,
  kind: 'flow/break',
  label: 'Break',
  description: '가장 가까운 루프를 빠져나가 그 루프의 Completed 로 갑니다',
  inputs: {exec: t.exec()},
  run: () => ({}),
});

const continueNode = defineNode({
  ...FLOW,
  kind: 'flow/continue',
  label: 'Continue',
  description: '가장 가까운 루프의 이번 차례를 끝내고 다음 차례로 갑니다',
  inputs: {exec: t.exec()},
  run: () => ({}),
});

const doOnce = defineNode({
  ...FLOW,
  kind: 'flow/do-once',
  label: 'Do Once',
  description: '처음 한 번만 지나갑니다. Reset 으로 다시 열립니다',
  inputs: {
    exec: t.exec(),
    'exec-reset': t.exec(),
    startClosed: t.boolean({default: false}),
  },
  outputs: {exec: t.exec({label: 'Completed'})},
  run: () => ({}),
});

const gate = defineNode({
  ...FLOW,
  kind: 'flow/gate',
  label: 'Gate',
  description:
    '열려 있을 때만 Enter 를 Exit 로 지나보냅니다. Open · Close · Toggle 로 엽니다',
  inputs: {
    exec: t.exec({label: 'Enter'}),
    'exec-open': t.exec(),
    'exec-close': t.exec(),
    'exec-toggle': t.exec(),
    startClosed: t.boolean({default: false}),
  },
  outputs: {exec: t.exec({label: 'Exit'})},
  run: () => ({}),
});

const flipFlop = defineNode({
  ...FLOW,
  kind: 'flow/flip-flop',
  label: 'Flip Flop',
  description: '들어올 때마다 A 와 B 를 번갈아 갑니다',
  inputs: {exec: t.exec()},
  outputs: {'exec-a': t.exec(), 'exec-b': t.exec(), isA: t.boolean({label: 'Is A'})},
  run: () => ({}),
});

const tryCatch = defineNode({
  ...FLOW,
  kind: 'flow/try-catch',
  label: 'Try-Catch',
  description: 'Try 에서 난 오류를 잡아 Catch 로 갑니다. 그 뒤 Completed 로 갑니다',
  inputs: {exec: t.exec()},
  outputs: {
    'exec-try': t.exec(),
    'exec-catch': t.exec(),
    error: t.string(),
    'exec-completed': t.exec(),
  },
  run: () => ({}),
});

export const flowControlNodes: NodeDef[] = [
  branch,
  forLoop,
  forEach,
  whileLoop,
  sequence,
  delay,
  ifElse,
  switchNode,
  doWhile,
  breakNode,
  continueNode,
  doOnce,
  gate,
  flipFlop,
  tryCatch,
];
