import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import BlueprintNode from '@/components/nodes/BlueprintNode';

import type {Meta, StoryObj} from '@storybook/react-vite';

const nodeTypes = {blueprint: BlueprintNode};

interface GraphWrapperProps {
  kind: string;
  label?: string;
}

function GraphWrapper({kind, label}: GraphWrapperProps) {
  const nodes = [
    {
      id: '1',
      type: 'blueprint',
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
  title: 'graph/nodes/BlueprintNode',
  component: GraphWrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof GraphWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnStart: Story = {
  args: {kind: 'event/on-start'},
};

export const Add: Story = {
  args: {kind: 'math/add'},
};

export const Branch: Story = {
  args: {kind: 'flow/branch'},
};

export const Print: Story = {
  args: {kind: 'debug/print'},
};

export const Unknown: Story = {
  args: {kind: 'unknown/node'},
};
