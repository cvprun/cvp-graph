import {useState, type ComponentProps} from 'react';

import NumberInput from '@/ui/NumberInput';

import type {Meta, StoryObj} from '@storybook/react-vite';

type StoryArgs = Omit<ComponentProps<typeof NumberInput>, 'value' | 'onChange'> & {
  initialValue?: string;
};

function StatefulNumberInput({initialValue = '10', ...args}: StoryArgs) {
  const [value, setValue] = useState(initialValue);
  return (
    <NumberInput {...args} value={value} onChange={e => setValue(e.target.value)} />
  );
}

const meta = {
  title: 'inputs/NumberInput',
  component: StatefulNumberInput,
  tags: ['autodocs'],
  decorators: [
    Story => (
      <div className="w-56">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StatefulNumberInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {initialValue: '10'},
};

/** min/max에 닿으면 해당 방향 버튼이 잠긴다. */
export const Bounded: Story = {
  args: {initialValue: '5', min: 0, max: 5},
};

export const FractionalStep: Story = {
  args: {initialValue: '0.5', step: 0.25},
};

/** 조밀한 패널용 — 버튼과 아이콘이 함께 작아진다. */
export const Small: Story = {
  args: {initialValue: '24', spinnerSize: 'sm', className: 'h-7 text-xs'},
};

export const ExtraSmall: Story = {
  args: {initialValue: '3', spinnerSize: 'xs', className: 'h-5 text-[10px]'},
};

export const Disabled: Story = {
  args: {initialValue: '10', disabled: true},
};
