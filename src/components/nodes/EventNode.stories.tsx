import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import EventNode from '@/components/nodes/EventNode';

import type {Meta, StoryObj} from '@storybook/react-vite';

const nodeTypes = {event: EventNode};

interface WrapperProps {
  kind: string;
  label?: string;
}

function Wrapper({kind, label}: WrapperProps) {
  const nodes = [
    {
      id: '1',
      type: 'event',
      position: {x: 80, y: 60},
      data: {kind, values: {}, label},
    },
  ];
  return (
    <ReactFlowProvider>
      <div style={{width: 500, height: 220, background: '#141414'}}>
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
  title: 'graph/nodes/EventNode',
  component: Wrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof Wrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnStart: Story = {args: {kind: 'event/on-start'}};
export const CustomEvent: Story = {args: {kind: 'event/custom'}};
