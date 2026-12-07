import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import PureNode from '@/components/nodes/PureNode';

import type {Meta, StoryObj} from '@storybook/react-vite';

const nodeTypes = {pure: PureNode};

interface WrapperProps {
  kind: string;
  label?: string;
}

function Wrapper({kind, label}: WrapperProps) {
  const nodes = [
    {
      id: '1',
      type: 'pure',
      position: {x: 80, y: 60},
      data: {kind, values: {}, label},
    },
  ];
  return (
    <ReactFlowProvider>
      <div style={{width: 500, height: 260, background: '#141414'}}>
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
  title: 'graph/nodes/PureNode',
  component: Wrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof Wrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Add: Story = {args: {kind: 'math/add'}};
export const Clamp: Story = {args: {kind: 'math/clamp'}};
export const Equal: Story = {args: {kind: 'compare/equal'}};
export const Not: Story = {args: {kind: 'logic/not'}};
