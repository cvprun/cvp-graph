import {memo} from 'react';
import {X} from 'lucide-react';
import {useStore} from 'zustand';

import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';
import {useGraphName} from '@/editor/shell/useGraphName';

/** 열린 그래프의 탭. 이벤트 그래프(`main`)는 닫지 않는다. */
function GraphTabs({store}: {store: EditorStore}) {
  const {t} = useGraphI18n();
  const tabs = useStore(store, s => s.tabs);
  const open = useStore(store, s => s.graphId);
  const name = useGraphName(store);
  return (
    <div
      role="tablist"
      aria-label={t('graph.shell.tabs')}
      className="flex h-8 shrink-0 items-end gap-px overflow-x-auto border-b border-border bg-muted/40 px-1"
    >
      {tabs.map(id => {
        const active = id === open;
        const label = name(id);
        return (
          <div
            key={id}
            className={cn(
              'flex h-7 items-center rounded-t-md border border-b-0 border-transparent text-xs',
              active
                ? 'border-border bg-background text-foreground'
                : 'text-muted-foreground hover:bg-accent'
            )}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              data-graph-tab={id}
              className="h-full max-w-48 truncate px-3"
              onClick={() => store.getState().openGraph(id)}
            >
              {label}
            </button>
            {id !== 'main' && (
              <button
                type="button"
                aria-label={t('graph.shell.closeTab', {name: label})}
                className="mr-1 rounded p-0.5 hover:bg-muted"
                onClick={() => store.getState().closeTab(id)}
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// 편집기가 다시 그려져도(끌기 중 매 움직임) 받은 값이 같으면 다시 그리지 않는다.
export default memo(GraphTabs);
