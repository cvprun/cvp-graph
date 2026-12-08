import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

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

export const flowControlNodes: NodeDef[] = [
  branch,
  forLoop,
  forEach,
  whileLoop,
  sequence,
  delay,
];
