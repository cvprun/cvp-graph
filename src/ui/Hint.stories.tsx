import {Trash2} from 'lucide-react';

import Hint from '@/ui/Hint';
import {Button} from '@/ui/button';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'feedback/Hint',
  component: Hint,
  tags: ['autodocs'],
} satisfies Meta<typeof Hint>;

export default meta;
type Story = StoryObj<typeof meta>;

export const IconButton: Story = {
  args: {
    label: '삭제',
    children: (
      <Button variant="ghost" size="icon" aria-label="삭제">
        <Trash2 className="h-4 w-4" />
      </Button>
    ),
  },
};

export const Below: Story = {
  args: {
    label: '위쪽 도구 막대는 아래로 연다',
    side: 'bottom',
    children: <Button variant="outline">도구</Button>,
  },
};

export const TruncatedText: Story = {
  args: {
    label: '/very/long/path/that/does/not/fit/in/the/column.tar.gz',
    children: (
      <span className="block w-40 truncate text-sm">
        /very/long/path/that/does/not/fit/in/the/column.tar.gz
      </span>
    ),
  },
};

export const NoLabel: Story = {
  args: {
    label: undefined,
    children: <Button variant="outline">툴팁 없이 그대로</Button>,
  },
};
