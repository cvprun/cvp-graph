import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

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

export const debugNodes: NodeDef[] = [print];
