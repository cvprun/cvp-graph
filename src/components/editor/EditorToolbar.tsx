import {useMemo, useState} from 'react';

import {LayoutGrid, Play, Square} from 'lucide-react';
import {useShallow} from 'zustand/react/shallow';

import {GraphReadOnlyContext, useGraphReadOnly} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import {Button} from '@/ui/button';
import {customEventName, findCustomEvents} from '@/runtime/engine';
import {useGraphEditor} from '@/store/graph-editor';

export default function EditorToolbar() {
  const {t} = useGraphI18n();
  const {isExecuting, executeGraph, stopExecution, applyAutoLayout} = useGraphEditor(
    useShallow(s => ({
      isExecuting: s.isExecuting,
      executeGraph: s.executeGraph,
      stopExecution: s.stopExecution,
      applyAutoLayout: s.applyAutoLayout,
    }))
  );

  // 커스텀 이벤트는 On Start 처럼 저절로 실행되지 않으므로 여기서 골라 부른다.
  // 셀렉터가 새 객체 배열을 만들면 useShallow 로도 매 렌더가 다르게 보이므로
  // 안정적인 nodes 참조만 구독하고 목록은 여기서 만든다.
  const nodes = useGraphEditor(s => s.nodes);
  // 읽기 전용이면 자동 정렬(노드 위치를 바꾼다)을 막는다. 실행과 진입점 고르기는 된다.
  const readOnly = useGraphReadOnly();
  const customEvents = useMemo(
    () =>
      findCustomEvents(nodes)
        .filter(node => customEventName(node))
        .map(node => ({id: node.id, name: customEventName(node)})),
    [nodes]
  );
  const [entryId, setEntryId] = useState('');
  const entry = customEvents.some(e => e.id === entryId) ? entryId : '';

  return (
    <div data-testid="editor-toolbar" className="flex items-center gap-1.5">
      <Button
        type="button"
        size="sm"
        aria-label={t('graph.toolbar.runAria')}
        onClick={() => void executeGraph(entry || undefined)}
        disabled={isExecuting}
        className="bg-emerald-600 text-white hover:bg-emerald-500"
      >
        <Play className="h-3.5 w-3.5" />
        {t('graph.toolbar.run')}
      </Button>
      {customEvents.length > 0 && (
        <GraphReadOnlyContext.Provider value={false}>
          <InlineSelectInput
            value={entry}
            onChange={setEntryId}
            options={customEvents.map(event => ({value: event.id, label: event.name}))}
            placeholder={t('graph.toolbar.allOnStart')}
            ariaLabel={t('graph.toolbar.entryPoint')}
            disabled={isExecuting}
            className="h-8"
          />
        </GraphReadOnlyContext.Provider>
      )}
      <Button
        type="button"
        size="sm"
        variant="destructive"
        aria-label={t('graph.toolbar.stopAria')}
        onClick={stopExecution}
        disabled={!isExecuting}
      >
        <Square className="h-3.5 w-3.5" />
        {t('graph.toolbar.stop')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-label={t('graph.toolbar.layoutAria')}
        onClick={() => void applyAutoLayout()}
        disabled={isExecuting || readOnly}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        {t('graph.toolbar.layout')}
      </Button>
    </div>
  );
}
