import NodePalette from '@/components/editor/NodePalette';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/editor/NodePalette',
  component: NodePalette,
  decorators: [
    Story => (
      <div
        style={{
          height: 480,
          display: 'flex',
          background: '#0A0A0A',
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NodePalette>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {},
};

export const WithPickHandler: Story = {
  args: {
    onPickNode: kind => {
      alert(`picked ${kind}`);
    },
  },
};
