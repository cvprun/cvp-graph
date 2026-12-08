import type {NodeDef} from '@/core/schema';

const comment: NodeDef = {
  kind: 'util/comment',
  label: 'Comment',
  category: 'Utility',
  color: '#F59E0B',
  description: '시각적 메모 영역 — 실행되지 않습니다',
  inputs: [],
  outputs: [],
  isPure: true,
  isEvent: false,
  shape: 'comment',
  compute: () => ({}),
};

const reroute: NodeDef = {
  kind: 'util/reroute',
  label: 'Reroute',
  category: 'Utility',
  color: '#6B7280',
  description: '와이어 경로 정리용 통과 점',
  inputs: [{id: 'value', label: '', type: 'any'}],
  outputs: [{id: 'value', label: '', type: 'any'}],
  isPure: true,
  isEvent: false,
  shape: 'reroute',
  compute: inputs => ({value: inputs.value}),
};

export const utilNodes: NodeDef[] = [comment, reroute];
