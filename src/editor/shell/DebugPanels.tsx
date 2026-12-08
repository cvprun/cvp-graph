import {useState} from 'react';

import {CircleDot, Trash2, X} from 'lucide-react';
import {useStore} from 'zustand';

import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import {GraphReadOnlyContext} from '@/components/read-only';
import type {RunStore} from '@/editor/run-store';
import {formatValue} from '@/editor/shell/format-value';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/** 아래 패널의 디버그 탭: 중단점 목록 · 조사식 · 호출 스택. */

interface Common {
  run: RunStore;
  store: EditorStore;
  graphName(graphId: string): string;
  onGoTo(graphId: string | undefined, nodeId: string): void;
}

const ROW = 'flex w-full items-center gap-2 px-3 py-1 text-left text-xs';
const ICON_BUTTON =
  'rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground';

/** 노드의 보이는 이름(이름표 · 종류). */
function useNodeName(store: EditorStore) {
  const document = useStore(store, s => s.document);
  return (graphId: string, nodeId: string) => {
    const node = document.graphs
      .find(g => g.id === graphId)
      ?.nodes.find(n => n.id === nodeId);
    return node ? node.data.label || node.kind : nodeId;
  };
}

export function BreakpointList({run, store, graphName, onGoTo}: Common) {
  const {t} = useGraphI18n();
  const breakpoints = useStore(run, s => s.breakpoints);
  const nodeName = useNodeName(store);
  if (breakpoints.length === 0)
    return (
      <p className="px-3 py-2 text-xs text-muted-foreground">
        {t('graph.shell.debug.noBreakpoints')}
      </p>
    );
  return (
    <div className="h-full overflow-y-auto py-1">
      <ul data-testid="breakpoint-list">
        {breakpoints.map(ref => (
          <li
            key={`${ref.graphId}:${ref.nodeId}`}
            className="flex items-center pr-2 hover:bg-accent"
          >
            <button
              type="button"
              className={ROW}
              onClick={() => onGoTo(ref.graphId, ref.nodeId)}
            >
              <CircleDot className="size-3.5 shrink-0 text-(--graph-log-error)" />
              <span className="truncate">{nodeName(ref.graphId, ref.nodeId)}</span>
              <span className="ml-auto shrink-0 text-muted-foreground">
                {graphName(ref.graphId)}
              </span>
            </button>
            <button
              type="button"
              className={ICON_BUTTON}
              aria-label={t('graph.shell.debug.removeBreakpoint', {
                name: nodeName(ref.graphId, ref.nodeId),
              })}
              onClick={() => run.getState().removeBreakpoint(ref)}
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mx-3 mt-1 text-[11px] text-muted-foreground hover:text-foreground"
        onClick={() => run.getState().clearBreakpoints()}
      >
        {t('graph.shell.debug.clearBreakpoints')}
      </button>
    </div>
  );
}

export function WatchList({run, store, graphName, onGoTo}: Common) {
  const {t} = useGraphI18n();
  const watches = useStore(run, s => s.watches);
  const values = useStore(run, s => s.watchValues);
  const paused = useStore(run, s => s.paused);
  const variables = useStore(store, s => s.document.variables);
  const nodeName = useNodeName(store);
  const [pick, setPick] = useState('');
  return (
    <div className="flex h-full flex-col">
      <ul data-testid="watch-list" className="min-h-0 flex-1 overflow-y-auto py-1">
        {watches.length === 0 && (
          <li className="px-3 py-1 text-xs text-muted-foreground">
            {t('graph.shell.debug.noWatches')}
          </li>
        )}
        {watches.map(watch => {
          const entry = values.get(watch.id);
          // 멈춰 있으면 지금 자리의 값을 먼저 본다.
          let value = entry?.value;
          let known = entry !== undefined;
          if (
            paused &&
            watch.kind === 'variable' &&
            watch.variableId in paused.variables
          ) {
            value = paused.variables[watch.variableId];
            known = true;
          } else if (
            paused &&
            watch.kind === 'pin' &&
            paused.graphId === watch.graphId &&
            paused.pins[watch.nodeId] &&
            watch.pin in paused.pins[watch.nodeId]
          ) {
            value = paused.pins[watch.nodeId][watch.pin];
            known = true;
          }
          const name =
            watch.kind === 'variable'
              ? (variables.find(v => v.id === watch.variableId)?.name ??
                watch.variableId)
              : `${nodeName(watch.graphId, watch.nodeId)}.${watch.pin}`;
          return (
            <li
              key={watch.id}
              data-watch={watch.id}
              className="flex items-center pr-2 hover:bg-accent"
            >
              <button
                type="button"
                className={ROW}
                disabled={watch.kind !== 'pin'}
                onClick={() =>
                  watch.kind === 'pin' && onGoTo(watch.graphId, watch.nodeId)
                }
              >
                <span className="truncate">{name}</span>
                {watch.kind === 'pin' && (
                  <span className="shrink-0 text-muted-foreground">
                    {graphName(watch.graphId)}
                  </span>
                )}
                <span
                  className={cn(
                    'ml-auto shrink-0 font-mono',
                    !known && 'text-muted-foreground'
                  )}
                >
                  {known ? formatValue(value, 48) : t('graph.shell.debug.notYet')}
                </span>
              </button>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={t('graph.shell.debug.removeWatch', {name})}
                onClick={() => run.getState().removeWatch(watch.id)}
              >
                <Trash2 className="size-3" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-1 text-[11px] text-muted-foreground">
        <span className="truncate">{t('graph.shell.debug.watchHint')}</span>
        {variables.length > 0 && (
          <GraphReadOnlyContext.Provider value={false}>
            <InlineSelectInput
              value={pick}
              onChange={id => {
                setPick('');
                if (id) run.getState().addWatch({kind: 'variable', variableId: id});
              }}
              options={variables.map(v => ({value: v.id, label: v.name}))}
              placeholder={t('graph.shell.debug.watchVariable')}
              ariaLabel={t('graph.shell.debug.watchVariable')}
              className="ml-auto h-6"
            />
          </GraphReadOnlyContext.Provider>
        )}
      </div>
    </div>
  );
}

export function CallStack({run, store, graphName, onGoTo}: Common) {
  const {t} = useGraphI18n();
  const paused = useStore(run, s => s.paused);
  const nodeName = useNodeName(store);
  if (!paused)
    return (
      <p className="px-3 py-2 text-xs text-muted-foreground">
        {t('graph.shell.debug.notPaused')}
      </p>
    );
  // 맨 앞 칸은 멈춘 노드, 나머지는 그 칸을 부른 호출 노드(바깥 프레임)로 간다.
  const rows = paused.callStack.map((frame, index) => {
    const at = index === 0 ? paused.nodeId : paused.callStack[index - 1].callSite;
    return {frame, at};
  });
  return (
    <ol data-testid="call-stack" className="h-full overflow-y-auto py-1">
      {rows.map(({frame, at}, index) => (
        <li key={`${frame.graphId}:${frame.depth}`}>
          <button
            type="button"
            className={cn(ROW, 'hover:bg-accent', index === 0 && 'font-semibold')}
            disabled={!at}
            onClick={() => at && onGoTo(frame.graphId, at)}
          >
            <span className="w-4 shrink-0 text-right text-muted-foreground">
              {frame.depth}
            </span>
            <span className="truncate">{graphName(frame.graphId)}</span>
            {at && (
              <span className="ml-auto shrink-0 text-muted-foreground">
                {nodeName(frame.graphId, at)}
              </span>
            )}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** 스레드 패널: 병렬 맵마다 전체 진행과 줄(작업자)마다 맡은 요소 · 끝낸 수. */
export function ThreadPanel({run, store, graphName, onGoTo}: Common) {
  const {t} = useGraphI18n();
  const parallel = useStore(run, s => s.parallel);
  const nodeName = useNodeName(store);
  if (parallel.size === 0)
    return (
      <p className="px-3 py-2 text-xs text-muted-foreground">
        {t('graph.shell.threads.empty')}
      </p>
    );
  return (
    <div
      data-testid="thread-panel"
      className="h-full space-y-3 overflow-y-auto px-3 py-2"
    >
      {[...parallel.values()].map(map => {
        const percent =
          map.total === 0 ? 100 : Math.round((map.done / map.total) * 100);
        return (
          <section key={`${map.graphId}:${map.nodeId}`} data-parallel={map.nodeId}>
            <button
              type="button"
              className="flex w-full items-center gap-2 text-left text-xs hover:underline"
              onClick={() => onGoTo(map.graphId, map.nodeId)}
            >
              <span className="font-semibold">{nodeName(map.graphId, map.nodeId)}</span>
              <span className="text-muted-foreground">{graphName(map.graphId)}</span>
              <span className="rounded bg-muted px-1.5 text-[10px]">
                {t(`graph.shell.threads.mode.${map.mode}`)}
              </span>
              <span className="ml-auto font-mono" data-progress>
                {t('graph.shell.threads.progress', {done: map.done, total: map.total})}
              </span>
            </button>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label={nodeName(map.graphId, map.nodeId)}
              className="mt-1 h-1.5 overflow-hidden rounded bg-muted"
            >
              <div
                className={cn(
                  'h-full transition-[width]',
                  map.failed ? 'bg-destructive' : 'bg-(--graph-node-border-selected)'
                )}
                style={{width: `${percent}%`}}
              />
            </div>
            <ul className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-1">
              {map.lanes.map((item, lane) => (
                <li
                  key={lane}
                  data-lane={lane}
                  className={cn(
                    'flex items-center gap-1.5 rounded border border-border px-2 py-0.5 text-[11px]',
                    item !== null && 'border-(--graph-node-border-selected)'
                  )}
                >
                  <span className="font-medium">
                    {t(
                      map.mode === 'thread'
                        ? 'graph.shell.threads.worker'
                        : 'graph.shell.threads.lane',
                      {n: lane + 1}
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    {item === null
                      ? t('graph.shell.threads.idle')
                      : t('graph.shell.threads.item', {n: item + 1})}
                  </span>
                  <span className="ml-auto font-mono text-muted-foreground">
                    {map.finished[lane] ?? 0}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
