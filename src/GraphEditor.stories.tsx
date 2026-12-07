import {useState} from 'react';

import {fn} from 'storybook/test';

import GraphEditor from '@/GraphEditor';
import type {GraphDocumentBody} from '@/types/document';

import type {Meta, StoryObj} from '@storybook/react-vite';

/** 시작 이벤트에서 0 · 1 · 2 를 차례로 더해 출력하는 견본(반복 · 변수 · 산술). */
const SAMPLE: GraphDocumentBody = {
  version: 1,
  nodes: [
    {id: 'start', kind: 'event/on-start', position: {x: 0, y: 40}, data: {values: {}}},
    {
      id: 'loop',
      kind: 'flow/for-loop',
      position: {x: 240, y: 40},
      data: {values: {first: 0, last: 2}},
    },
    {
      id: 'print',
      kind: 'debug/print',
      position: {x: 560, y: 0},
      data: {values: {}},
    },
    {
      id: 'note',
      kind: 'util/comment',
      position: {x: -40, y: -120},
      data: {values: {}, label: '반복 견본: 0 · 1 · 2 를 출력한다'},
      size: {width: 320, height: 90},
    },
  ],
  edges: [
    {
      id: 'e-start-loop',
      source: 'start',
      sourceHandle: 'exec',
      target: 'loop',
      targetHandle: 'exec',
      portType: 'exec',
    },
    {
      id: 'e-loop-print',
      source: 'loop',
      sourceHandle: 'exec-body',
      target: 'print',
      targetHandle: 'exec',
      portType: 'exec',
    },
    {
      id: 'e-index-message',
      source: 'loop',
      sourceHandle: 'index',
      target: 'print',
      targetHandle: 'message',
      portType: 'integer',
    },
  ],
  variables: [{id: 'v1', name: 'count', type: 'integer', value: 0}],
  viewport: {x: 0, y: 0, zoom: 1},
};

const meta = {
  title: 'graph/GraphEditor',
  component: GraphEditor,
  parameters: {layout: 'fullscreen'},
  decorators: [
    Story => (
      <div style={{height: '100vh', display: 'flex', flexDirection: 'column'}}>
        <Story />
      </div>
    ),
  ],
  args: {
    graphKey: 'sample',
    initialDocument: SAMPLE,
    onDocumentChange: fn(),
  },
} satisfies Meta<typeof GraphEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ReadOnly: Story = {
  args: {readOnly: true},
};

/** host 가 바뀜 표시와 저장 단추를 도구 줄 끝에 그린다. */
export const WithToolbarEnd: Story = {
  render: args => {
    const [dirty, setDirty] = useState(false);
    return (
      <GraphEditor
        {...args}
        onDocumentChange={document => {
          setDirty(true);
          args.onDocumentChange?.(document);
        }}
        toolbarEnd={
          <>
            <span className="text-[11px] text-muted-foreground">
              {dirty ? '저장하지 않음' : '저장됨'}
            </span>
            <button
              type="button"
              className="rounded-md border px-2 py-1 text-xs"
              onClick={() => setDirty(false)}
            >
              저장
            </button>
          </>
        }
      />
    );
  },
};
