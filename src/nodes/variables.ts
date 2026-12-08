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

/** 변수에 수를 더한다. 변수가 수가 아니면 0 으로 본다. */
function step(name: string, sign: 1 | -1) {
  return ({
    inputs,
    values,
    variables,
    log,
  }: {
    inputs: {by: number};
    values: Record<string, unknown>;
    variables: Map<string, unknown>;
    log: (message: string) => void;
  }) => {
    const variableId = values.variableId as string | undefined;
    if (!variableId) {
      log(`${name}: no variable selected`);
      return {exec: true, value: undefined};
    }
    if (!variables.has(variableId)) {
      log(`${name}: unknown variable (${variableId})`);
      return {exec: true, value: undefined};
    }
    const current = Number(variables.get(variableId));
    const next = (Number.isFinite(current) ? current : 0) + sign * inputs.by;
    variables.set(variableId, next);
    return {exec: true, value: next};
  };
}

const increment = defineNode({
  ...VAR,
  kind: 'var/increment',
  label: 'Increment',
  description: '변수에 by 를 더합니다.',
  inputs: {exec: t.exec(), by: t.float({default: 1})},
  outputs: {exec: t.exec(), value: t.float()},
  run: step('Increment', 1),
});

const decrement = defineNode({
  ...VAR,
  kind: 'var/decrement',
  label: 'Decrement',
  description: '변수에서 by 를 뺍니다.',
  inputs: {exec: t.exec(), by: t.float({default: 1})},
  outputs: {exec: t.exec(), value: t.float()},
  run: step('Decrement', -1),
});

export const variableNodes: NodeDef[] = [
  getVariable,
  setVariable,
  increment,
  decrement,
];
