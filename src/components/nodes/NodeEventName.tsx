import {memo, useCallback} from 'react';

import {useShallow} from 'zustand/react/shallow';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import InlineStringInput from '@/components/inputs/InlineStringInput';
import {customEventName, findCustomEvents} from '@/runtime/engine';
import {useGraphEditor} from '@/store/graph-editor';

interface NodeEventNameProps {
  nodeId: string;
  /** `define` 은 커스텀 이벤트가 스스로 이름을 짓고, `call` 은 그 이름을 고른다. */
  mode: 'define' | 'call';
  eventName: string | undefined;
}

function NodeEventName({nodeId, mode, eventName}: NodeEventNameProps) {
  const {t} = useGraphI18n();
  const names = useGraphEditor(
    useShallow(s =>
      mode === 'call'
        ? [...new Set(findCustomEvents(s.nodes).map(customEventName).filter(Boolean))]
        : []
    )
  );
  const updateNodeData = useGraphEditor(s => s.updateNodeData);

  const commit = useCallback(
    (next: string) => {
      const node = useGraphEditor.getState().nodes.find(n => n.id === nodeId);
      if (!node) return;
      const values = {...node.data.values};
      if (next) {
        values.eventName = next;
      } else {
        delete values.eventName;
      }
      updateNodeData(nodeId, {values});
    },
    [nodeId, updateNodeData]
  );

  return (
    <div data-testid="node-event-name" className="flex items-center gap-1.5 px-2 pt-2">
      {mode === 'define' ? (
        <InlineStringInput
          value={eventName}
          onChange={commit}
          placeholder={t('graph.events.namePlaceholder')}
          ariaLabel={t('graph.events.name')}
          className="flex-1 w-auto"
        />
      ) : (
        <>
          <InlineSelectInput
            value={eventName}
            onChange={commit}
            options={names.map(name => ({value: name, label: name}))}
            placeholder={
              names.length === 0
                ? t('graph.events.noEvents')
                : t('graph.events.selectEvent')
            }
            ariaLabel={t('graph.events.selectEvent')}
            className="flex-1 max-w-none"
          />
          {Boolean(eventName) && !names.includes(eventName ?? '') && (
            <span
              data-testid="event-missing"
              className="text-[10px] text-destructive shrink-0"
            >
              {t('graph.events.missing')}
            </span>
          )}
        </>
      )}
    </div>
  );
}

export default memo(NodeEventName);
