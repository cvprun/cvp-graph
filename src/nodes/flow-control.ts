import type {NodeDef} from '@/core/schema';

const FLOW_COLOR = '#6B7280';

const branch: NodeDef = {
  kind: 'flow/branch',
  label: 'Branch',
  category: 'Flow Control',
  color: FLOW_COLOR,
  description: '조건에 따라 실행 흐름을 분기합니다 (if/else)',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'condition', label: 'Condition', type: 'boolean', default: false},
  ],
  outputs: [
    {id: 'exec-true', label: 'True', type: 'exec'},
    {id: 'exec-false', label: 'False', type: 'exec'},
  ],
  isPure: false,
  isEvent: false,
  compute: inputs => {
    const cond = Boolean(inputs.condition);
    return {'exec-true': cond, 'exec-false': !cond};
  },
};

const forLoop: NodeDef = {
  kind: 'flow/for-loop',
  label: 'For Loop',
  category: 'Flow Control',
  color: FLOW_COLOR,
  description: '정수 범위를 반복합니다 (first..last)',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'first', label: 'First', type: 'integer', default: 0},
    {id: 'last', label: 'Last', type: 'integer', default: 0},
  ],
  outputs: [
    {id: 'exec-body', label: 'Body', type: 'exec'},
    {id: 'index', label: 'Index', type: 'integer'},
    {id: 'exec-completed', label: 'Completed', type: 'exec'},
  ],
  isPure: false,
  isEvent: false,
  compute: inputs => ({
    first: Math.trunc(Number(inputs.first ?? 0)),
    last: Math.trunc(Number(inputs.last ?? 0)),
  }),
};

const forEach: NodeDef = {
  kind: 'flow/for-each',
  label: 'For Each',
  category: 'Flow Control',
  color: FLOW_COLOR,
  description: '배열의 각 요소를 순회합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'array', label: 'Array', type: 'array', default: []},
  ],
  outputs: [
    {id: 'exec-body', label: 'Body', type: 'exec'},
    {id: 'element', label: 'Element', type: 'any'},
    {id: 'index', label: 'Index', type: 'integer'},
    {id: 'exec-completed', label: 'Completed', type: 'exec'},
  ],
  isPure: false,
  isEvent: false,
  compute: inputs => ({
    array: Array.isArray(inputs.array) ? inputs.array : [],
  }),
};

const whileLoop: NodeDef = {
  kind: 'flow/while',
  label: 'While Loop',
  category: 'Flow Control',
  color: FLOW_COLOR,
  description: '조건이 참인 동안 반복합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'condition', label: 'Condition', type: 'boolean', default: false},
  ],
  outputs: [
    {id: 'exec-body', label: 'Body', type: 'exec'},
    {id: 'exec-completed', label: 'Completed', type: 'exec'},
  ],
  isPure: false,
  isEvent: false,
  compute: inputs => ({condition: Boolean(inputs.condition)}),
};

const sequence: NodeDef = {
  kind: 'flow/sequence',
  label: 'Sequence',
  category: 'Flow Control',
  color: FLOW_COLOR,
  description: '여러 실행 경로를 순차적으로 실행합니다',
  inputs: [{id: 'exec', label: '', type: 'exec'}],
  outputs: [
    {id: 'exec-0', label: 'Then 0', type: 'exec'},
    {id: 'exec-1', label: 'Then 1', type: 'exec'},
    {id: 'exec-2', label: 'Then 2', type: 'exec'},
  ],
  isPure: false,
  isEvent: false,
  compute: () => ({'exec-0': true, 'exec-1': true, 'exec-2': true}),
};

const delay: NodeDef = {
  kind: 'flow/delay',
  label: 'Delay',
  category: 'Flow Control',
  color: FLOW_COLOR,
  description: 'N초 대기 후 실행을 계속합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'duration', label: 'Duration', type: 'float', default: 1},
  ],
  outputs: [{id: 'exec-completed', label: 'Completed', type: 'exec'}],
  isPure: false,
  isEvent: false,
  compute: async (inputs, context) => {
    const duration = Math.max(0, Number(inputs.duration ?? 0)) * 1000;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, duration);
      context.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      });
    });
    return {'exec-completed': true};
  },
};

export const flowControlNodes: NodeDef[] = [
  branch,
  forLoop,
  forEach,
  whileLoop,
  sequence,
  delay,
];
