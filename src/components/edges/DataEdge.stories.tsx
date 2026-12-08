import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import DataEdge from '@/components/edges/DataEdge';
import type {PortType} from '@/core/schema';

import type {Meta, StoryObj} from '@storybook/react-vite';

const edgeTypes = {data: DataEdge};

interface EdgeWrapperProps {
  portType: PortType;
}

function EdgeWrapper({portType}: EdgeWrapperProps) {
  const nodes = [
    {
      id: 'source',
      position: {x: 60, y: 80},
      data: {label: 'Source'},
      style: {background: '#333', color: '#fff', border: '1px solid #555'},
    },
    {
      id: 'target',
      position: {x: 320, y: 80},
      data: {label: 'Target'},
      style: {background: '#333', color: '#fff', border: '1px solid #555'},
    },
  ];

  const edges = [
    {
      id: 'e1',
      source: 'source',
      target: 'target',
      type: 'data',
      data: {portType},
    },
  ];

  return (
    <ReactFlowProvider>
      <div style={{width: 500, height: 220, background: '#141414'}}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          edgeTypes={edgeTypes}
          fitView
          proOptions={{hideAttribution: true}}
        />
      </div>
    </ReactFlowProvider>
  );
}

const meta = {
  title: 'graph/edges/DataEdge',
  component: EdgeWrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof EdgeWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Float: Story = {
  args: {portType: 'float'},
};

export const Boolean: Story = {
  args: {portType: 'boolean'},
};

export const Integer: Story = {
  args: {portType: 'integer'},
};

export const String: Story = {
  args: {portType: 'string'},
};
