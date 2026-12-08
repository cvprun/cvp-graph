import GraphEditorNext from '@/editor/GraphEditorNext';
import {generateLargeDocument} from '@/editor/large-sample';
import type {GraphDocument} from '@/core/document';

import type {Meta, StoryObj} from '@storybook/react-vite';

/** 시작 → 반복 → 출력, 그리고 그것을 감싼 프레임. */
const SAMPLE: GraphDocument = {
  version: 2,
  graphs: [
    {
      id: 'main',
      viewport: {x: 0, y: 0, zoom: 1},
      nodes: [
        {
          id: 'frame',
          kind: 'util/comment',
          position: {x: -40, y: -80},
          size: {width: 900, height: 340},
          data: {values: {}, label: '반복 견본'},
        },
        {
          id: 'start',
          kind: 'event/on-start',
          position: {x: 0, y: 0},
          data: {values: {}},
        },
        {
          id: 'loop',
          kind: 'flow/for-loop',
          position: {x: 280, y: 0},
          data: {values: {first: 0, last: 2}},
        },
        {
          id: 'print',
          kind: 'debug/print',
          position: {x: 600, y: 20},
          data: {values: {}},
        },
        {
          id: 'add',
          kind: 'math/add',
          position: {x: 320, y: 180},
          data: {values: {b: 10}},
        },
      ],
      edges: [
        {
          id: 'e1',
          source: 'start',
          sourceHandle: 'exec',
          target: 'loop',
          targetHandle: 'exec',
          portType: 'exec',
        },
        {
          id: 'e2',
          source: 'loop',
          sourceHandle: 'exec-body',
          target: 'print',
          targetHandle: 'exec',
          portType: 'exec',
        },
        {
          id: 'e3',
          source: 'loop',
          sourceHandle: 'index',
          target: 'add',
          targetHandle: 'a',
          portType: 'integer',
        },
        {
          id: 'e4',
          source: 'add',
          sourceHandle: 'result',
          target: 'print',
          targetHandle: 'message',
          portType: 'any',
        },
      ],
    },
  ],
  functions: [],
  variables: [{id: 'v1', name: 'count', type: 'integer', value: 3}],
};

const meta = {
  title: 'Editor/GraphEditorNext',
  component: GraphEditorNext,
  parameters: {layout: 'fullscreen'},
  decorators: [
    Story => (
      <div style={{height: '100vh'}}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GraphEditorNext>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 작은 문서. 확대 60% 이상에서는 노드를 DOM 으로 그린다. */
export const Small: Story = {args: {graphKey: 'small', initialDocument: SAMPLE}};

/** 노드 5,000 · 연결 6,000 · 프레임 30 의 큰 견본. */
export const Large: Story = {
  args: {graphKey: 'large', initialDocument: generateLargeDocument()},
};

/** 어두운 테마. */
export const Dark: Story = {
  args: {graphKey: 'dark', initialDocument: SAMPLE},
  globals: {theme: 'dark'},
};

/** 보기 전용: 고르기 · 복사 · 실행만 된다. */
export const ReadOnly: Story = {
  args: {graphKey: 'read-only', initialDocument: SAMPLE, readOnly: true},
};
