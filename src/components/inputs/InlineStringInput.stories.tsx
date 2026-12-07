import {useState} from 'react';

import InlineStringInput from '@/components/inputs/InlineStringInput';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/inputs/InlineStringInput',
  component: InlineStringInput,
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
} satisfies Meta<typeof InlineStringInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function ControlledString({
  initialValue,
  disabled,
  placeholder,
}: {
  initialValue: string | undefined;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <InlineStringInput
      value={value}
      onChange={setValue}
      disabled={disabled}
      placeholder={placeholder}
    />
  );
}

export const Default: Story = {
  args: {value: 'hello', onChange: () => {}},
  render: () => <ControlledString initialValue="hello" />,
};

export const CustomPlaceholder: Story = {
  args: {value: undefined, onChange: () => {}, placeholder: 'enter text...'},
  render: () => (
    <ControlledString initialValue={undefined} placeholder="enter text..." />
  ),
};

export const Disabled: Story = {
  args: {value: 'read only', onChange: () => {}, disabled: true},
  render: () => <ControlledString initialValue="read only" disabled />,
};
