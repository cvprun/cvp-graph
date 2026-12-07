import {useState} from 'react';

import InlineFloatInput from '@/components/inputs/InlineFloatInput';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/inputs/InlineFloatInput',
  component: InlineFloatInput,
  decorators: [
    Story => (
      <div
        style={{
          background: '#1E1E1E',
          padding: 20,
          display: 'inline-block',
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof InlineFloatInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function ControlledFloat({
  initialValue,
  disabled,
}: {
  initialValue: number | undefined;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initialValue);
  return <InlineFloatInput value={value} onChange={setValue} disabled={disabled} />;
}

export const Default: Story = {
  args: {value: 3.14, onChange: () => {}},
  render: () => <ControlledFloat initialValue={3.14} />,
};

export const EmptyValue: Story = {
  args: {value: undefined, onChange: () => {}},
  render: () => <ControlledFloat initialValue={undefined} />,
};

export const Disabled: Story = {
  args: {value: 1.5, onChange: () => {}, disabled: true},
  render: () => <ControlledFloat initialValue={1.5} disabled />,
};
