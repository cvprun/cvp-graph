import type {NodeDef} from '@/core/schema';

const VAR_COLOR = '#7C3AED';

const getVariable: NodeDef = {
  kind: 'var/get',
  label: 'Get Variable',
  category: 'Variables',
  color: VAR_COLOR,
  description: '변수의 현재 값을 읽습니다 (Pure)',
  inputs: [],
  outputs: [{id: 'value', label: 'Value', type: 'any'}],
  isPure: true,
  isEvent: false,
  shape: 'pure',
  compute: (inputs, context) => {
    const variableId = inputs.variableId as string | undefined;
    if (!variableId) {
      context.log('', 'Get Variable: no variable selected');
      return {value: undefined};
    }
    if (!context.variables.has(variableId)) {
      context.log('', `Get Variable: unknown variable (${variableId})`);
      return {value: undefined};
    }
    return {value: context.variables.get(variableId)};
  },
};

const setVariable: NodeDef = {
  kind: 'var/set',
  label: 'Set Variable',
  category: 'Variables',
  color: VAR_COLOR,
  description: '변수 값을 설정합니다',
  inputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'value', label: 'Value', type: 'any'},
  ],
  outputs: [
    {id: 'exec', label: '', type: 'exec'},
    {id: 'value', label: 'Value', type: 'any'},
  ],
  isPure: false,
  isEvent: false,
  compute: (inputs, context) => {
    const variableId = inputs.variableId as string | undefined;
    if (!variableId) {
      context.log('', 'Set Variable: no variable selected');
      return {exec: true, value: inputs.value};
    }
    if (!context.variables.has(variableId)) {
      context.log('', `Set Variable: unknown variable (${variableId})`);
      return {exec: true, value: inputs.value};
    }
    context.variables.set(variableId, inputs.value);
    return {exec: true, value: inputs.value};
  },
};

export const variableNodes: NodeDef[] = [getVariable, setVariable];
