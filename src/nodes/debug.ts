import type {NodeDef} from '@/core/schema';

const print: NodeDef = {
  kind: 'debug/print',
  label: 'Print',
  category: 'Debug',
  color: '#2563EB',
  description: '실행 로그에 값을 출력합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'message', label: 'Message', type: 'any', default: ''},
  ],
  outputs: [{id: 'exec', label: '', type: 'exec'}],
  isPure: false,
  isEvent: false,
  compute: (inputs, context) => {
    const message = inputs.message;
    const text = typeof message === 'string' ? message : JSON.stringify(message);
    context.log('', text);
    return {exec: true};
  },
};

export const debugNodes: NodeDef[] = [print];
