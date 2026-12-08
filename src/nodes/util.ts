import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const comment = defineNode({
  kind: 'util/comment',
  label: 'Comment',
  category: 'Utility',
  color: '#F59E0B',
  description: '시각적 메모 영역 — 실행되지 않습니다',
  shape: 'comment',
  cost: 0,
  run: () => ({}),
});

const reroute = defineNode({
  kind: 'util/reroute',
  label: 'Reroute',
  category: 'Utility',
  color: '#6B7280',
  description: '와이어 경로 정리용 통과 점',
  shape: 'reroute',
  inputs: {value: t.any({label: ''})},
  outputs: {value: t.any({label: ''})},
  cost: 0,
  run: ({inputs}) => ({value: inputs.value}),
});

export const utilNodes: NodeDef[] = [comment, reroute];
