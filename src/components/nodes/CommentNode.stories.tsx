import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import CommentNode from '@/components/nodes/CommentNode';

import type {Meta, StoryObj} from '@storybook/react-vite';

const nodeTypes = {comment: CommentNode};

interface WrapperProps {
  label?: string;
}

function Wrapper({label}: WrapperProps) {
  const nodes = [
    {
      id: '1',
      type: 'comment',
      position: {x: 40, y: 40},
      width: 260,
      height: 160,
      style: {width: 260, height: 160},
      data: {kind: 'util/comment', values: {}, label},
    },
  ];
  return (
    <ReactFlowProvider>
      <div style={{width: 520, height: 280, background: '#141414'}}>
        <ReactFlow
          nodes={nodes}
          edges={[]}
          nodeTypes={nodeTypes}
          fitView
          proOptions={{hideAttribution: true}}
        />
      </div>
    </ReactFlowProvider>
  );
}

const meta = {
  title: 'graph/nodes/CommentNode',
  component: Wrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof Wrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {args: {label: 'Section A'}};
export const Empty: Story = {args: {}};
