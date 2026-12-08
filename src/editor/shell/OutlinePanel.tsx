import {memo} from 'react';
import {FunctionSquare, Plus, Workflow} from 'lucide-react';
import {useStore} from 'zustand';

import {VariablesList} from '@/editor/shell/VariablesList';
import {MAIN_GRAPH_ID} from '@/core/document';
import type {EditorStore} from '@/editor/store';
import {useGraphName} from '@/editor/shell/useGraphName';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/** 개요: 그래프(이벤트 그래프 · 함수 본문)와 전역 변수. 그래프를 누르면 탭으로 연다. */
function OutlinePanel({store}: {store: EditorStore}) {
  const {t} = useGraphI18n();
  const functions = useStore(store, s => s.document.functions);
  const variables = useStore(store, s => s.document.variables);
  const open = useStore(store, s => s.graphId);
  const readOnly = useStore(store, s => s.readOnly);
  const name = useGraphName(store);
  const item = (graphId: string, icon: React.ReactNode, hint?: string) => (
    <li key={graphId}>
      <button
        type="button"
        data-outline-graph={graphId}
        aria-current={graphId === open || undefined}
        className={cn(
          'flex w-full items-center gap-2 px-3 py-1 text-left text-xs hover:bg-accent',
          graphId === open && 'bg-accent text-accent-foreground'
        )}
        onClick={() => store.getState().openGraph(graphId)}
      >
        {icon}
        <span className="truncate">{name(graphId)}</span>
        {hint && <span className="ml-auto shrink-0 text-muted-foreground">{hint}</span>}
      </button>
    </li>
  );
  return (
    <div data-testid="outline-panel" className="flex h-full w-full flex-col bg-card">
      <section aria-label={t('graph.shell.outline.graphs')} className="shrink-0 py-1">
        <h3 className="px-2 py-1 text-[11px] tracking-wide text-muted-foreground uppercase">
          {t('graph.shell.outline.graphs')}
        </h3>
        <ul>{item(MAIN_GRAPH_ID, <Workflow className="size-3.5 shrink-0" />)}</ul>
        <div className="flex items-center justify-between px-2 pt-2 pb-1">
          <h3 className="text-[11px] tracking-wide text-muted-foreground uppercase">
            {t('graph.shell.outline.functions')}
          </h3>
          <button
            type="button"
            disabled={readOnly}
            aria-label={t('graph.shell.function.create')}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
            onClick={() =>
              store.getState().createFunction(t('graph.shell.function.newName'))
            }
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        {functions.length === 0 ? (
          <p className="px-3 text-xs text-muted-foreground">
            {t('graph.shell.outline.noFunctions')}
          </p>
        ) : (
          <ul>
            {functions.map(fn =>
              item(
                fn.graph,
                <FunctionSquare
                  className="size-3.5 shrink-0"
                  style={{color: fn.color}}
                />,
                fn.pure ? t('graph.shell.outline.pure') : undefined
              )
            )}
          </ul>
        )}
      </section>
      <fieldset
        disabled={readOnly}
        className="m-0 min-h-0 min-w-0 flex-1 border-0 border-t border-border p-0"
      >
        <VariablesList
          variables={variables}
          onAdd={() => store.getState().addVariable()}
          onUpdate={(id, patch) => store.getState().updateVariable(id, patch)}
          onRemove={id => store.getState().removeVariable(id)}
        />
      </fieldset>
    </div>
  );
}

// 편집기가 다시 그려져도(끌기 중 매 움직임) 받은 값이 같으면 다시 그리지 않는다.
export default memo(OutlinePanel);
