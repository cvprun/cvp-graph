import {defineNode, t} from '@/core/define-node';
import type {NodeDef} from '@/core/schema';

const VAR = {category: 'Variables', color: '#7C3AED'} as const;

const getVariable = defineNode({
  ...VAR,
  kind: 'var/get',
  label: 'Get Variable',
  description: '변수의 현재 값을 읽습니다 (Pure)',
  shape: 'pure',
  outputs: {value: t.any()},
  run: ({values, variables, log}) => {
    const variableId = values.variableId as string | undefined;
    if (!variableId) {
      log('Get Variable: no variable selected');
      return {value: undefined};
    }
    if (!variables.has(variableId)) {
      log(`Get Variable: unknown variable (${variableId})`);
      return {value: undefined};
    }
    return {value: variables.get(variableId)};
  },
});

const setVariable = defineNode({
  ...VAR,
  kind: 'var/set',
  label: 'Set Variable',
  description: '변수 값을 설정합니다',
  inputs: {exec: t.exec(), value: t.any()},
  outputs: {exec: t.exec(), value: t.any()},
  run: ({inputs, values, variables, log}) => {
    const variableId = values.variableId as string | undefined;
    if (!variableId) {
      log('Set Variable: no variable selected');
    } else if (!variables.has(variableId)) {
      log(`Set Variable: unknown variable (${variableId})`);
    } else {
      variables.set(variableId, inputs.value);
    }
    return {exec: true, value: inputs.value};
  },
});

export const variableNodes: NodeDef[] = [getVariable, setVariable];
