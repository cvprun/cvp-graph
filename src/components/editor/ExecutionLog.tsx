import {useRef, useEffect} from 'react';

import {useShallow} from 'zustand/react/shallow';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import {useGraphEditor} from '@/store/graph-editor';

function levelColor(level: 'info' | 'warn' | 'error'): string {
  if (level === 'error') return 'var(--graph-log-error)';
  if (level === 'warn') return 'var(--graph-log-warn)';
  return 'var(--graph-log-info)';
}

export default function ExecutionLog() {
  const {t} = useGraphI18n();
  const {log, error, isExecuting, clearLog} = useGraphEditor(
    useShallow(s => ({
      log: s.executionLog,
      error: s.executionError,
      isExecuting: s.isExecuting,
      clearLog: s.clearExecutionLog,
    }))
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log.length, error]);

  return (
    <aside
      data-testid="execution-log"
      className="flex flex-col h-full w-full bg-background"
    >
      <header className="flex items-center justify-between px-3 h-9 border-b border-border shrink-0">
        <span className="text-xs font-semibold tracking-wide">
          {t('graph.log.title')}
        </span>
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
            <div className="flex gap-2">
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
