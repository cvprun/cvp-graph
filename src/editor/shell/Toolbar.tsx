import type {ReactNode} from 'react';

import {LayoutGrid, Play, Search, Square} from 'lucide-react';

import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import {GraphReadOnlyContext} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {Button} from '@/ui/button';

/** 새 편집기의 도구 줄: 실행 · 진입점 · 중지 · 명령 팔레트 · 자동 정렬 · `toolbarEnd`. */
export interface ToolbarProps {
  running: boolean;
  readOnly: boolean;
  /** 고를 수 있는 진입점(이름이 있는 커스텀 이벤트). */
  entries: readonly {id: string; name: string}[];
  entry: string;
  onEntryChange(id: string): void;
  onRun(): void;
  onStop(): void;
  onLayout(): void;
  onCommands(): void;
  end?: ReactNode;
}

export default function Toolbar({
  running,
  readOnly,
  entries,
  entry,
  onEntryChange,
  onRun,
  onStop,
  onLayout,
  onCommands,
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
      {end ? <div className="ml-auto flex items-center gap-2">{end}</div> : null}
    </div>
  );
}
