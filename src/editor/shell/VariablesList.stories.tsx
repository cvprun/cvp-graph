import {useState} from 'react';

import type {GraphVariable} from '@/core/document';
import {nextVariableName} from '@/core/variables';
import {VariablesList} from '@/editor/shell/VariablesList';

import type {Meta, StoryObj} from '@storybook/react-vite';

/** 변수 목록을 상태와 함께 그린다. */
function VariablesPanel({initial}: {initial: GraphVariable[]}) {
  const [variables, setVariables] = useState(initial);
  return (
    <VariablesList
      variables={variables}
      onAdd={() =>
        setVariables(v => [
          ...v,
          {id: `v${v.length + 1}`, name: nextVariableName(v), type: 'float', value: 0},
        ])
      }
      onUpdate={(id, patch) =>
        setVariables(v => v.map(x => (x.id === id ? {...x, ...patch} : x)))
      }
      onRemove={id => setVariables(v => v.filter(x => x.id !== id))}
    />
  );
}

const meta = {
  title: 'Editor/VariablesList',
  component: VariablesPanel,
  decorators: [
    Story => (
      <div style={{height: 420, width: 280, display: 'flex'}}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VariablesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {args: {initial: []}};

export const WithEntries: Story = {
  args: {
    initial: [
      {id: 'v1', name: 'counter', type: 'integer', value: 3},
      {id: 'v2', name: 'title', type: 'string', value: 'hello'},
      {id: 'v3', name: 'enabled', type: 'boolean', value: true},
      {id: 'v4', name: 'payload', type: 'object', value: {}},
    ],
  },
};
