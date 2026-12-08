import {memo} from 'react';
import {AlertTriangle, CircleX} from 'lucide-react';
import {useStore} from 'zustand';

import {ExecutionLogView} from '@/editor/shell/ExecutionLog';
import type {GraphIssue} from '@/core/issues';
import type {RunStore} from '@/editor/run-store';
import {
  BreakpointList,
  CallStack,
  ThreadPanel,
  WatchList,
} from '@/editor/shell/DebugPanels';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/** 아래 패널: 실행 로그 · 문제 · 중단점 · 조사식 · 호출 스택 탭. 기록 · 문제를 누르면 그 노드로 간다. */
export type BottomTab =
  'log' | 'problems' | 'breakpoints' | 'watches' | 'stack' | 'threads';

/** 문제 패널의 항목: 검증 결과와 편집기가 더한 것(서명을 고쳐 끊긴 선). */
export type ShellIssue = Omit<GraphIssue, 'code'> & {
  code: GraphIssue['code'] | 'edge-detached';
};

export interface BottomPanelProps {
  run: RunStore;
  store: EditorStore;
  tab: BottomTab;
  onTab(tab: BottomTab): void;
  issues: readonly ShellIssue[];
  /** 노드로 간다(그래프를 열고 고르고 가운데로). */
  onGoTo(graphId: string | undefined, nodeId: string): void;
  graphName(graphId: string): string;
}

function BottomPanel({
  run,
  store,
  tab,
  onTab: setTab,
  issues,
  onGoTo,
  graphName,
}: BottomPanelProps) {
  const {t} = useGraphI18n();
  const breakpoints = useStore(run, s => s.breakpoints.length);
  const watches = useStore(run, s => s.watches.length);
  const paused = useStore(run, s => s.paused !== null);
  const threads = useStore(run, s => s.parallel.size);
  const logs = useStore(run, s => s.logs);
  const error = useStore(run, s => s.error);
  const running = useStore(run, s => s.running);
  const errors = issues.filter(i => i.severity === 'error').length;
  const tabButton = (id: BottomTab, label: string, count?: number, alert = false) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      data-bottom-tab={id}
      className={cn(
        'flex h-full items-center gap-1.5 border-b-2 px-3 text-xs',
        tab === id
          ? 'border-(--graph-node-border-selected) text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      )}
      onClick={() => setTab(id)}
    >
      {label}
      {count !== undefined && count > 0 && (
        <span
          className={cn(
            'rounded-full px-1.5 text-[10px]',
            alert ? 'bg-destructive text-white' : 'bg-muted text-foreground'
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
  return (
    <div
      data-testid="bottom-panel"
      className="flex h-full w-full flex-col bg-background"
    >
      <div
        role="tablist"
        className="flex h-8 shrink-0 items-stretch border-b border-border"
      >
        {tabButton('log', t('graph.log.title'))}
        {tabButton(
          'problems',
          t('graph.shell.problems.title'),
          issues.length,
          errors > 0
        )}
        {tabButton('breakpoints', t('graph.shell.debug.breakpoints'), breakpoints)}
        {tabButton('watches', t('graph.shell.debug.watches'), watches)}
        {tabButton('stack', t('graph.shell.debug.callStack'), paused ? 1 : undefined)}
        {tabButton('threads', t('graph.shell.threads.title'), threads)}
      </div>
      <div role="tabpanel" className="relative min-h-0 flex-1">
        {tab === 'log' ? (
          <ExecutionLogView
            bare
            log={logs}
            error={error}
            running={running}
            onClear={() => run.getState().clear()}
            onPick={entry => onGoTo(entry.graphId, entry.nodeId)}
          />
        ) : tab === 'breakpoints' ? (
          <BreakpointList
            run={run}
            store={store}
            graphName={graphName}
            onGoTo={onGoTo}
          />
        ) : tab === 'watches' ? (
          <WatchList run={run} store={store} graphName={graphName} onGoTo={onGoTo} />
        ) : tab === 'threads' ? (
          <ThreadPanel run={run} store={store} graphName={graphName} onGoTo={onGoTo} />
        ) : tab === 'stack' ? (
          <CallStack run={run} store={store} graphName={graphName} onGoTo={onGoTo} />
        ) : (
          <ul data-testid="problems" className="h-full overflow-y-auto py-1 text-xs">
            {issues.length === 0 && (
              <li className="px-3 py-2 text-muted-foreground">
                {t('graph.shell.problems.empty')}
              </li>
            )}
            {issues.map((issue, index) => {
              const nodeId = issue.nodeId;
              const where = issue.graphId ? graphName(issue.graphId) : '';
              return (
                <li
                  key={`${issue.code}:${issue.graphId}:${nodeId ?? issue.edgeId ?? index}`}
                >
                  <button
                    type="button"
                    disabled={!nodeId}
                    data-issue={issue.code}
                    className="flex w-full items-start gap-2 px-3 py-1 text-left enabled:hover:bg-accent"
                    onClick={() => nodeId && onGoTo(issue.graphId, nodeId)}
                  >
                    {issue.severity === 'error' ? (
                      <CircleX className="mt-0.5 size-3.5 shrink-0 text-(--graph-log-error)" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-(--graph-log-warn)" />
                    )}
                    <span className="min-w-0 flex-1 break-words">
                      {t(issue.messageKey, {
                        ...issue.params,
                        defaultValue: issue.message,
                      })}
                    </span>
                    {where && (
                      <span className="shrink-0 text-muted-foreground">{where}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// 편집기가 다시 그려져도(끌기 중 매 움직임) 받은 값이 같으면 다시 그리지 않는다.
export default memo(BottomPanel);
