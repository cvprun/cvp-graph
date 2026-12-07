import {useState} from 'react';

import InlineSelectInput from '@/components/inputs/InlineSelectInput';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/inputs/InlineSelectInput',
  component: InlineSelectInput,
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
} satisfies Meta<typeof InlineSelectInput>;

export default meta;
type Story = StoryObj<typeof meta>;

const OPTIONS = [
  {value: 'count', label: 'count'},
  {value: 'label', label: 'label'},
  {value: 'enabled', label: 'enabled'},
];

function ControlledSelect({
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
    <InlineSelectInput
      value={value}
      onChange={setValue}
      options={OPTIONS}
      disabled={disabled}
      placeholder={placeholder}
      ariaLabel="variable"
    />
  );
}

export const Default: Story = {
  args: {value: 'count', onChange: () => {}, options: OPTIONS},
  render: () => <ControlledSelect initialValue="count" />,
};

export const WithPlaceholder: Story = {
  args: {
    value: undefined,
    onChange: () => {},
    options: OPTIONS,
    placeholder: 'select variable',
  },
  render: () => (
    <ControlledSelect initialValue={undefined} placeholder="select variable" />
  ),
};

export const Disabled: Story = {
  args: {value: 'label', onChange: () => {}, options: OPTIONS, disabled: true},
  render: () => <ControlledSelect initialValue="label" disabled />,
};
