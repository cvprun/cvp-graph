import {memo, useCallback} from 'react';

import {useShallow} from 'zustand/react/shallow';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import {PORT_COLORS} from '@/core/schema';
import {useGraphEditor} from '@/store/graph-editor';

interface NodeVariableSelectProps {
  nodeId: string;
  variableId: string | undefined;
}

/**
 * `var/get`·`var/set` 노드가 어떤 변수를 가리키는지 고르는 셀렉터.
 * 선택값은 포트가 아니라 `data.values.variableId` 에 저장되고, 엔진의
 * `resolveInputs` 가 `values` 를 그대로 compute 입력에 얹어 준다.
 */
function NodeVariableSelect({nodeId, variableId}: NodeVariableSelectProps) {
  const {t} = useGraphI18n();
  const variables = useGraphEditor(useShallow(s => s.variables));
  const updateNodeData = useGraphEditor(s => s.updateNodeData);

  const handleChange = useCallback(
    (next: string) => {
      const node = useGraphEditor.getState().nodes.find(n => n.id === nodeId);
      if (!node) return;
      const values = {...node.data.values};
      if (next) {
        values.variableId = next;
      } else {
        delete values.variableId;
      }
      updateNodeData(nodeId, {values});
    },
    [nodeId, updateNodeData]
  );

  const selected = variables.find(v => v.id === variableId);
  const isMissing = Boolean(variableId) && !selected;

  return (
    <div
      data-testid="node-variable-select"
      className="flex items-center gap-1.5 px-2 pt-2"
    >
      <InlineSelectInput
        value={variableId}
        onChange={handleChange}
        options={variables.map(v => ({value: v.id, label: v.name}))}
        placeholder={
          variables.length === 0
            ? t('graph.variables.none')
            : t('graph.variables.select')
        }
        ariaLabel={t('graph.variables.select')}
        className="flex-1 max-w-none"
      />
      {selected && (
        <span
          className="text-[10px] font-mono shrink-0"
          style={{color: PORT_COLORS[selected.type]}}
        >
          {selected.type}
        </span>
      )}
      {isMissing && (
        <span
          data-testid="variable-missing"
          className="text-[10px] text-destructive shrink-0"
        >
          {t('graph.variables.missing')}
        </span>
      )}
    </div>
  );
}

export default memo(NodeVariableSelect);
