import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

/**
 * 병렬 노드(docs/guides/document-format.md 의 "병렬"). 실행은 엔진이 맡는다(`runtime/interpreter.ts` 의
 * `runTogether`). 가지는 한 스레드에서 함께 돈다: 한 가지가 기다리는(`await`) 동안 다른 가지가 돈다.
 */

const PARALLEL = {category: 'Parallel', color: '#7C3AED'} as const;

const branches = defineNode({
  ...PARALLEL,
  kind: 'parallel/branches',
  label: 'Parallel',
  description:
    '이어진 가지를 함께 실행하고 모두 끝나면 Completed 로 갑니다. 한 가지가 실패하면 나머지를 멈춥니다',
  inputs: {exec: t.exec()},
  outputs: {
    'exec-branch0': t.exec({label: 'Branch 0'}),
    'exec-branch1': t.exec({label: 'Branch 1'}),
    'exec-branch2': t.exec({label: 'Branch 2'}),
    'exec-branch3': t.exec({label: 'Branch 3'}),
    'exec-completed': t.exec(),
  },
  run: () => ({}),
});

const race = defineNode({
  ...PARALLEL,
  kind: 'parallel/race',
  label: 'Race',
  description:
    '이어진 가지를 함께 실행하고 먼저 끝난 가지가 나오면 나머지를 멈추고 Completed 로 갑니다',
  inputs: {exec: t.exec()},
  outputs: {
    'exec-branch0': t.exec({label: 'Branch 0'}),
    'exec-branch1': t.exec({label: 'Branch 1'}),
    'exec-branch2': t.exec({label: 'Branch 2'}),
    'exec-branch3': t.exec({label: 'Branch 3'}),
    winner: t.integer(),
    'exec-completed': t.exec(),
  },
  run: () => ({}),
});

const map = defineNode({
  ...PARALLEL,
  kind: 'parallel/map',
  label: 'Parallel Map',
  description:
    '배열의 요소마다 함수를 부르고 결과를 처음 순서대로 모읍니다. 함수의 첫 입력은 요소, 둘째 입력은 차례입니다',
  inputs: {
    exec: t.exec(),
    array: t.array(),
    concurrency: t.integer({default: 4}),
  },
  outputs: {exec: t.exec(), results: t.array()},
  options: [
    {
      id: 'mode',
      label: 'Mode',
      default: 'concurrent',
      choices: [
        {value: 'concurrent', label: 'Concurrent'},
        {value: 'thread', label: 'Threads'},
      ],
    },
  ],
  run: () => ({}),
});

export const parallelNodes: NodeDef[] = [branches, race, map];
