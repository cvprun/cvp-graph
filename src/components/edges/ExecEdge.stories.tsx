import {useEffect} from 'react';

import {ReactFlow, ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import ExecEdge from '@/components/edges/ExecEdge';
import {useGraphEditor} from '@/store/graph-editor';

import type {Meta, StoryObj} from '@storybook/react-vite';

const edgeTypes = {exec: ExecEdge};
const EDGE_ID = 'exec-1';

interface EdgeWrapperProps {
  active: boolean;
}

function EdgeWrapper({active}: EdgeWrapperProps) {
  useEffect(() => {
    useGraphEditor.setState({activeExecEdgeIds: active ? [EDGE_ID] : []});
    return () => {
      useGraphEditor.setState({activeExecEdgeIds: []});
    };
  }, [active]);

  const nodes = [
    {
      id: 'source',
      position: {x: 60, y: 80},
      data: {label: 'On Start'},
      style: {background: '#1b1b1b', color: '#fff', border: '1px solid #b33030'},
    },
    {
      id: 'target',
      position: {x: 360, y: 80},
      data: {label: 'Next'},
      style: {background: '#1b1b1b', color: '#fff', border: '1px solid #2563eb'},
    },
  ];

  const edges = [
    {
      id: EDGE_ID,
      source: 'source',
      target: 'target',
      type: 'exec',
      data: {portType: 'exec' as const},
    },
  ];

  return (
    <ReactFlowProvider>
      <div style={{width: 540, height: 220, background: '#141414'}}>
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
  title: 'graph/edges/ExecEdge',
  component: EdgeWrapper,
  parameters: {layout: 'centered'},
} satisfies Meta<typeof EdgeWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  args: {active: false},
};

export const Active: Story = {
  args: {active: true},
};
