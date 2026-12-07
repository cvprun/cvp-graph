import {useState} from 'react';

import InlineBoolInput from '@/components/inputs/InlineBoolInput';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/inputs/InlineBoolInput',
  component: InlineBoolInput,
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
} satisfies Meta<typeof InlineBoolInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function ControlledBool({
  initialValue,
  disabled,
}: {
  initialValue: boolean | undefined;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initialValue);
  return <InlineBoolInput value={value} onChange={setValue} disabled={disabled} />;
}

export const CheckedTrue: Story = {
  args: {value: true, onChange: () => {}},
  render: () => <ControlledBool initialValue={true} />,
};

export const CheckedFalse: Story = {
  args: {value: false, onChange: () => {}},
  render: () => <ControlledBool initialValue={false} />,
};

export const Disabled: Story = {
  args: {value: true, onChange: () => {}, disabled: true},
  render: () => <ControlledBool initialValue={true} disabled />,
};
