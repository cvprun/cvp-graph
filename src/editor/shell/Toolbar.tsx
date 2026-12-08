import type {ReactNode} from 'react';

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  FileCode,
  LayoutGrid,
  Pause,
  Play,
  Redo2,
  Search,
  Server,
  ServerOff,
  Square,
} from 'lucide-react';

import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import type {RuntimeEnvironment} from '@/core/host';
import type {DebugCommand} from '@/runtime/debug';
import {GraphReadOnlyContext} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {Button} from '@/ui/button';

/**
 * 새 편집기의 도구 줄: 실행 · 진입점 · 중지 · 디버그(멈춤 · 계속 · 한 단계 · 안으로 · 밖으로) · 명령 팔레트 · 자동 정렬 ·
 * 실행 위치 · `toolbarEnd`.
 */
export interface ToolbarProps {
  running: boolean;
  /** 디버거가 멈춰 있다. */
  paused: boolean;
  onDebug(command: DebugCommand | 'pause'): void;
  /** 실행하는 곳과 서버 연결. */
  location: {environment: RuntimeEnvironment; backend: boolean};
  readOnly: boolean;
  /** 고를 수 있는 진입점(이름이 있는 커스텀 이벤트). */
  entries: readonly {id: string; name: string}[];
  entry: string;
  onEntryChange(id: string): void;
  onRun(): void;
  onStop(): void;
  onLayout(): void;
  onCommands(): void;
  /** 코드 내보내기 창을 연다. */
  onExport(): void;
  end?: ReactNode;
}

export default function Toolbar({
  running,
  paused,
  onDebug,
  location,
  readOnly,
  entries,
  entry,
  onEntryChange,
  onRun,
  onStop,
  onLayout,
  onCommands,
  onExport,
  end,
}: ToolbarProps) {
  const {t} = useGraphI18n();
  return (
    <div
      data-testid="editor-toolbar"
      role="toolbar"
      aria-label={t('graph.shell.toolbar')}
      className="flex h-11 shrink-0 items-center gap-1.5 border-b border-border px-(--page-gutter-x)"
    >
      <Button
        type="button"
        size="sm"
        aria-label={t('graph.toolbar.runAria')}
        onClick={onRun}
        disabled={running}
        className="bg-emerald-600 text-white hover:bg-emerald-500"
      >
        <Play className="h-3.5 w-3.5" />
        {t('graph.toolbar.run')}
      </Button>
      {entries.length > 0 && (
        // 진입점 고르기는 읽기 전용이어도 된다(실행은 문서를 바꾸지 않는다).
        <GraphReadOnlyContext.Provider value={false}>
          <InlineSelectInput
            value={entry}
            onChange={onEntryChange}
            options={entries.map(e => ({value: e.id, label: e.name}))}
            placeholder={t('graph.toolbar.allOnStart')}
            ariaLabel={t('graph.toolbar.entryPoint')}
            disabled={running}
            className="h-8"
          />
        </GraphReadOnlyContext.Provider>
      )}
      <Button
        type="button"
        size="sm"
        variant="destructive"
        aria-label={t('graph.toolbar.stopAria')}
        onClick={onStop}
        disabled={!running}
      >
        <Square className="h-3.5 w-3.5" />
        {t('graph.toolbar.stop')}
      </Button>
      {running && (
        <div
          role="group"
          aria-label={t('graph.shell.debug.controls')}
          className="flex items-center gap-0.5"
        >
          {paused ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={t('graph.shell.debug.continue')}
                title="F5"
                onClick={() => onDebug('continue')}
              >
                <Play className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={t('graph.shell.debug.stepOver')}
                title="F10"
                onClick={() => onDebug('step-over')}
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={t('graph.shell.debug.stepInto')}
                title="F11"
                onClick={() => onDebug('step-into')}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={t('graph.shell.debug.stepOut')}
                title="Shift F11"
                onClick={() => onDebug('step-out')}
              >
                <ArrowUpFromLine className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label={t('graph.shell.debug.pause')}
              onClick={() => onDebug('pause')}
            >
              <Pause className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-label={t('graph.shell.commandsAria')}
        onClick={onCommands}
      >
        <Search className="h-3.5 w-3.5" />
        {t('graph.shell.commands')}
        <kbd className="ml-1 text-[10px] text-muted-foreground">Ctrl K</kbd>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-label={t('graph.toolbar.layoutAria')}
        onClick={onLayout}
        disabled={running || readOnly}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        {t('graph.toolbar.layout')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        aria-label={t('graph.shell.export.open')}
        onClick={onExport}
      >
        <FileCode className="h-3.5 w-3.5" />
        {t('graph.shell.export.button')}
      </Button>
      <span
        data-testid="run-location"
        className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground"
        title={t(
          location.backend
            ? 'graph.shell.location.backend'
            : 'graph.shell.location.noBackend'
        )}
      >
        {location.backend ? (
          <Server className="size-3.5" />
        ) : (
          <ServerOff className="size-3.5" />
        )}
        {t(`graph.shell.location.${location.environment}`)}
      </span>
      {end ? <div className="flex items-center gap-2">{end}</div> : null}
    </div>
  );
}
