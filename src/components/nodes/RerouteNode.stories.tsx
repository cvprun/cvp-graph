import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import RerouteNode from '@/components/nodes/RerouteNode';

import type {Meta, StoryObj} from '@storybook/react-vite';

const nodeTypes = {reroute: RerouteNode};

function Wrapper() {
  const nodes = [
    {
      id: '1',
      type: 'reroute',
      position: {x: 200, y: 100},
      data: {kind: 'util/reroute', values: {}},
    },
  ];
  return (
    <ReactFlowProvider>
      <div style={{width: 420, height: 220, background: '#141414'}}>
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
  title: 'graph/nodes/RerouteNode',
  component: Wrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof Wrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {args: {}};
