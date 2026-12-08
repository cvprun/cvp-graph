import NodePalette from '@/editor/shell/NodePalette';
import {baseNodes} from '@/nodes';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'Editor/NodePalette',
  component: NodePalette,
  decorators: [
    Story => (
      <div style={{height: 480, display: 'flex'}}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NodePalette>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {args: {defs: baseNodes}};
