import {useRef, useEffect} from 'react';

import {useShallow} from 'zustand/react/shallow';

import type {ExecutionLogEntry} from '@/core/graph';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {useGraphEditor} from '@/store/graph-editor';
import {cn} from '@/ui/cn';

function levelColor(level: 'info' | 'warn' | 'error'): string {
  if (level === 'error') return 'var(--graph-log-error)';
  if (level === 'warn') return 'var(--graph-log-warn)';
  return 'var(--graph-log-info)';
}

export default function ExecutionLog() {
  const {log, error, isExecuting, clearLog} = useGraphEditor(
    useShallow(s => ({
      log: s.executionLog,
      error: s.executionError,
      isExecuting: s.isExecuting,
      clearLog: s.clearExecutionLog,
    }))
  );
  return (
    <ExecutionLogView
      log={log}
      error={error}
      running={isExecuting}
      onClear={clearLog}
    />
  );
}

export interface ExecutionLogViewProps {
  log: readonly ExecutionLogEntry[];
  error: string | null;
  running: boolean;
  onClear(): void;
  /** 기록 한 줄을 누르면(그 노드로 가기). */
  onPick?(entry: ExecutionLogEntry): void;
  /** 머리 줄을 숨긴다(바깥 탭이 이름을 보일 때). */
  bare?: boolean;
}

/** 실행 기록. 스토어와 떨어져 있어 두 편집기가 함께 쓴다. */
export function ExecutionLogView({
  log,
  error,
  running: isExecuting,
  onClear: clearLog,
  onPick,
  bare,
}: ExecutionLogViewProps) {
  const {t} = useGraphI18n();

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length, error]);

  return (
    <aside
      data-testid="execution-log"
      className={cn(
        'relative flex flex-col h-full w-full bg-background',
        bare && 'pt-0'
      )}
    >
      <header
        className={cn(
          'flex items-center justify-between px-3 h-9 border-b border-border shrink-0',
          bare && 'absolute top-0 right-0 h-8 border-0'
        )}
      >
        {!bare && (
          <span className="text-xs font-semibold tracking-wide">
            {t('graph.log.title')}
          </span>
        )}
        <div className="flex items-center gap-2">
          {isExecuting && (
            <span className="text-[10px] uppercase tracking-wider text-amber-400">
              {t('graph.log.running')}
            </span>
          )}
          <button
            type="button"
            onClick={clearLog}
            className="text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground disabled:opacity-40"
            disabled={log.length === 0 && !error}
          >
            {t('graph.log.clear')}
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto font-mono text-[11px] leading-relaxed p-3 space-y-1"
      >
        {log.length === 0 && !error && (
          <p className="text-muted-foreground italic">{t('graph.log.empty')}</p>
        )}
        {log.map((entry, i) => (
          <div key={i} className="space-y-1">
            <div
              className={cn(
                'flex gap-2',
                onPick && entry.nodeId && 'cursor-pointer hover:bg-accent'
              )}
              onClick={onPick && entry.nodeId ? () => onPick(entry) : undefined}
            >
              <span className="text-muted-foreground shrink-0">
                {new Date(entry.timestamp).toLocaleTimeString(undefined, {
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
              <span style={{color: levelColor(entry.level)}} className="break-words">
                {entry.message}
              </span>
            </div>
          </div>
        ))}
        {error && (
          <div className="flex gap-2 text-red-400" role="alert">
            <span className="shrink-0">{t('graph.log.errorPrefix')}</span>
            <span className="break-words">{error}</span>
          </div>
        )}
      </div>
    </aside>
  );
}
