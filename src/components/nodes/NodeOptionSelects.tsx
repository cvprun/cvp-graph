import {memo, useCallback} from 'react';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import {resolveChoiceLabel, resolveOptionLabel} from '@/core/i18n';
import type {NodeOptionDef} from '@/core/schema';
import {useGraphEditor} from '@/store/graph-editor';

interface NodeOptionSelectsProps {
  nodeId: string;
  options: NodeOptionDef[];
  values: Record<string, unknown>;
}

/**
 * 노드에 붙는 고정 선택지(`NodeDef.options`)를 그린다.
 * 값이 없으면 정의된 기본값을 보여 주므로, 옵션이 생기기 전에 저장된
 * 문서도 예전과 같은 동작으로 읽힌다.
 */
function NodeOptionSelects({nodeId, options, values}: NodeOptionSelectsProps) {
  const {t} = useGraphI18n();
  const updateNodeData = useGraphEditor(s => s.updateNodeData);

  const commit = useCallback(
    (optionId: string, next: string) => {
      const node = useGraphEditor.getState().nodes.find(n => n.id === nodeId);
      if (!node) return;
      updateNodeData(nodeId, {values: {...node.data.values, [optionId]: next}});
    },
    [nodeId, updateNodeData]
  );

  return (
    <div data-testid="node-option-selects" className="flex flex-col gap-1 px-2 pt-2">
      {options.map(option => {
        const label = resolveOptionLabel(option, t);
        const current = values[option.id];
        return (
          <div key={option.id} className="flex items-center gap-1.5">
            <span
              className="text-[10px] shrink-0"
              style={{color: 'var(--graph-node-muted)'}}
            >
              {label}
            </span>
            <InlineSelectInput
              value={typeof current === 'string' ? current : option.default}
              onChange={next => commit(option.id, next)}
              options={option.choices.map(choice => ({
                value: choice.value,
                label: resolveChoiceLabel(choice, t),
              }))}
              ariaLabel={label}
              className="flex-1 max-w-none"
            />
          </div>
        );
      })}
    </div>
  );
}

export default memo(NodeOptionSelects);
