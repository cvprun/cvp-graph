import type {GraphDocument} from '@/core/document';

/**
 * 노드 형태를 한 번씩 다 쓰는 문서(시험 · Storybook 이 함께 쓴다). 이벤트 · 실행 · 순수 · 간략 · 변수 알약 · 함수 호출 ·
 * 리라우트 · 프레임 · 메모가 있다.
 */
export const FORMS_DOCUMENT: GraphDocument = {
  version: 2,
  graphs: [
    {
      id: 'main',
      viewport: {x: 0, y: 0, zoom: 1},
      nodes: [
        {
          id: 'frame',
          kind: 'util/comment',
          position: {x: -40, y: -70},
          size: {width: 1140, height: 470},
          data: {values: {}, label: 'Frame'},
        },
        {
          id: 'start',
          kind: 'event/on-start',
          position: {x: 0, y: 0},
          data: {values: {}},
        },
        {
          id: 'set',
          kind: 'var/set',
          position: {x: 280, y: 0},
          data: {values: {variableId: 'v-total'}},
        },
        {
          id: 'get',
          kind: 'var/get',
          position: {x: 20, y: 180},
          data: {values: {variableId: 'v-total'}},
        },
        {
          id: 'add',
          kind: 'math/add',
          position: {x: 200, y: 160},
          data: {values: {b: 1}},
        },
        {
          id: 'concat',
          kind: 'string/concat',
          position: {x: 340, y: 240},
          data: {values: {a: 'total = '}},
        },
        {
          id: 'call',
          kind: 'fn/call',
          position: {x: 560, y: 0},
          data: {values: {functionId: 'f-twice'}},
        },
        {
          id: 'reroute',
          kind: 'util/reroute',
          position: {x: 590, y: 260},
          data: {values: {}},
        },
        {
          id: 'print',
          kind: 'debug/print',
          position: {x: 840, y: 0},
          data: {values: {}},
        },
        {id: 'http', kind: 'net/http', position: {x: 840, y: 150}, data: {values: {}}},
        {
          id: 'memo',
          kind: 'util/memo',
          position: {x: 600, y: 160},
          size: {width: 200, height: 80},
          data: {values: {text: 'Memo: adds one to total and prints it.'}},
        },
        {
          id: 'branch',
          kind: 'flow/branch',
          position: {x: 0, y: 300},
          data: {values: {}, skipped: true},
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'start',
          sourceHandle: 'exec',
          target: 'set',
          targetHandle: 'exec',
          portType: 'exec',
        },
        {
          id: 'e2',
          source: 'get',
          sourceHandle: 'value',
          target: 'add',
          targetHandle: 'a',
          portType: 'any',
        },
        {
          id: 'e3',
          source: 'add',
          sourceHandle: 'result',
          target: 'set',
          targetHandle: 'value',
          portType: 'any',
        },
        {
          id: 'e4',
          source: 'set',
          sourceHandle: 'exec',
          target: 'call',
          targetHandle: 'exec',
          portType: 'exec',
        },
        {
          id: 'e5',
          source: 'call',
          sourceHandle: 'exec',
          target: 'print',
          targetHandle: 'exec',
          portType: 'exec',
        },
        {
          id: 'e6',
          source: 'add',
          sourceHandle: 'result',
          target: 'concat',
          targetHandle: 'b',
          portType: 'any',
        },
        {
          id: 'e7',
          source: 'concat',
          sourceHandle: 'result',
          target: 'reroute',
          targetHandle: 'value',
          portType: 'string',
        },
        {
          id: 'e8',
          source: 'reroute',
          sourceHandle: 'value',
          target: 'print',
          targetHandle: 'message',
          portType: 'any',
        },
        {
          id: 'e9',
          source: 'start',
          sourceHandle: 'exec',
          target: 'branch',
          targetHandle: 'exec',
          portType: 'exec',
        },
      ],
    },
    {
      id: 'g-twice',
      viewport: {x: 0, y: 0, zoom: 1},
      nodes: [],
      edges: [],
    },
  ],
  functions: [
    {
      id: 'f-twice',
      name: 'Twice',
      graph: 'g-twice',
      description: '',
      pure: false,
      inputs: [{id: 'n', name: 'n', type: 'float'}],
      outputs: [{id: 'result', name: 'result', type: 'float'}],
      variables: [],
    },
  ],
  variables: [{id: 'v-total', name: 'total', type: 'float', value: 0}],
};
