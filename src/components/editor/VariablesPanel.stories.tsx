import {useEffect} from 'react';

import VariablesPanel from '@/components/editor/VariablesPanel';
import {useGraphEditor} from '@/store/graph-editor';
import type {GraphVariable} from '@/types/graph';

import type {Meta, StoryObj} from '@storybook/react-vite';

const meta = {
  title: 'graph/editor/VariablesPanel',
  component: VariablesPanel,
  decorators: [
    Story => (
      <div
        style={{
          height: 420,
          width: 280,
          display: 'flex',
          background: '#0A0A0A',
        }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VariablesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

function WithVariables({variables}: {variables: GraphVariable[]}) {
  useEffect(() => {
    useGraphEditor.setState({variables});
    return () => useGraphEditor.setState({variables: []});
  }, [variables]);
  return <VariablesPanel />;
}

export const Empty: Story = {
  args: {},
  render: () => <WithVariables variables={[]} />,
};

export const WithEntries: Story = {
  args: {},
  render: () => (
    <WithVariables
      variables={[
        {id: 'v1', name: 'counter', type: 'integer', value: 3},
        {id: 'v2', name: 'title', type: 'string', value: 'hello'},
        {id: 'v3', name: 'enabled', type: 'boolean', value: true},
        {id: 'v4', name: 'payload', type: 'object', value: {}},
      ]}
    />
  ),
};
