import {ReactFlowProvider} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import PortHandle from '@/components/nodes/PortHandle';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/nodes/PortHandle',
  component: PortHandle,
  decorators: [
    Story => (
      <ReactFlowProvider>
        <div
          style={{
            position: 'relative',
            width: 80,
            height: 40,
            background: '#1E1E1E',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Story />
        </div>
      </ReactFlowProvider>
    ),
  ],
} satisfies Meta<typeof PortHandle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ExecIn: Story = {
  args: {
    port: {id: 'exec', label: '', type: 'exec'},
    isInput: true,
  },
};

export const ExecOut: Story = {
  args: {
    port: {id: 'exec', label: '', type: 'exec'},
    isInput: false,
  },
};

export const FloatIn: Story = {
  args: {
    port: {id: 'a', label: 'A', type: 'float'},
    isInput: true,
  },
};

export const BooleanOut: Story = {
  args: {
    port: {id: 'result', label: 'Result', type: 'boolean'},
    isInput: false,
  },
};

export const StringIn: Story = {
  args: {
    port: {id: 'message', label: 'Message', type: 'string'},
    isInput: true,
  },
};
