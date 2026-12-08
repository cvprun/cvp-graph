import {useEffect, useMemo, useRef, useState} from 'react';

import {Copy, Download, X} from 'lucide-react';

import type {generateCode} from '@/codegen';
import type {CodeLanguage, GenerateResult} from '@/codegen/types';
import type {GraphDocument} from '@/core/document';
import type {NodeDef} from '@/core/schema';
import {tokenize, type TokenKind} from '@/editor/shell/highlight';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/**
 * 내보내기 창: JavaScript · Python · 나란히 보기, 주석 넣기, 복사 · 파일 저장. 고른 노드가 만든 줄을 밝히고, 내보낼 수
 * 없는 노드를 목록으로 보인다. 코드 생성 모듈(`@/codegen`)은 창을 열 때 읽는다.
 */
export interface ExportDialogProps {
  document: GraphDocument;
  nodes: readonly NodeDef[];
  /** 지금 열린 그래프와 고른 노드(밝힐 줄). */
  graphId: string;
  selected: ReadonlySet<string>;
  /** 파일 이름 · 머리 주석의 이름. */
  name?: string;
  graphName(graphId: string): string;
  onGoTo(graphId: string, nodeId: string): void;
  onClose(): void;
}

type View = CodeLanguage | 'both';
type Generate = typeof generateCode;

const TOKEN_CLASS: Record<TokenKind, string | undefined> = {
  keyword: 'text-(--graph-code-keyword)',
  string: 'text-(--graph-code-string)',
  number: 'text-(--graph-code-number)',
  comment: 'text-(--graph-code-comment) italic',
  plain: undefined,
};
const EXTENSION: Record<CodeLanguage, string> = {js: 'mjs', python: 'py'};
const LANGUAGE_NAME: Record<CodeLanguage, string> = {
  js: 'JavaScript',
  python: 'Python',
};

/** 파일로 내려받는다. 브라우저가 아니면(시험) 아무것도 안 한다. */
function saveFile(name: string, text: string) {
  if (typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([text], {type: 'text/plain'}));
  const link = window.document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function CodePane({
  language,
  result,
  lit,
  fileName,
  graphName,
  onGoTo,
}: {
  language: CodeLanguage;
  result: GenerateResult;
  lit: ReadonlySet<number>;
  fileName: string;
  graphName(graphId: string): string;
  onGoTo(graphId: string, nodeId: string): void;
}) {
  const {t} = useGraphI18n();
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => (result.code ? result.code.split('\n') : []), [result]);
  const first = lit.size > 0 ? Math.min(...lit) : 0;
  // 밝힌 첫 줄을 보이게 한다.
  useEffect(() => {
    if (!first) return;
    const line = codeRef.current?.querySelector(`[data-line="${first}"]`);
    line?.scrollIntoView?.({block: 'center'});
  }, [first]);
  const problems = result.issues.filter(i => i.nodeId);
  return (
    <section
      data-export-pane={language}
      aria-label={LANGUAGE_NAME[language]}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3 text-xs">
        <span className="font-semibold">{LANGUAGE_NAME[language]}</span>
        <span className="font-mono text-muted-foreground">{fileName}</span>
        <span className="ml-auto" role="status">
          {copied ? t('graph.shell.export.copied') : ''}
        </span>
        <button
          type="button"
          disabled={!result.code}
          aria-label={t('graph.shell.export.copy', {language: LANGUAGE_NAME[language]})}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted disabled:opacity-40"
          onClick={() => {
            void navigator.clipboard?.writeText(result.code).then(
              () => setCopied(true),
              () => setCopied(false)
            );
          }}
        >
          <Copy className="size-3.5" />
          {t('graph.shell.export.copyShort')}
        </button>
        <button
          type="button"
          disabled={!result.code}
          aria-label={t('graph.shell.export.save', {language: LANGUAGE_NAME[language]})}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted disabled:opacity-40"
          onClick={() => saveFile(fileName, result.code)}
        >
          <Download className="size-3.5" />
          {t('graph.shell.export.saveShort')}
        </button>
      </header>
      {problems.length > 0 && (
        <div className="max-h-32 shrink-0 overflow-y-auto border-b border-border bg-muted/40 py-1 text-xs">
          <p className="px-3 py-0.5 font-medium text-(--graph-log-warn)">
            {t('graph.shell.export.cannot', {count: problems.length})}
          </p>
          <ul data-testid={`export-issues-${language}`}>
            {problems.map((issue, index) => (
              <li key={`${issue.graphId}:${issue.nodeId}:${issue.code}:${index}`}>
                <button
                  type="button"
                  data-export-issue={issue.code}
                  className="flex w-full gap-2 px-3 py-0.5 text-left hover:bg-accent"
                  onClick={() => onGoTo(issue.graphId, issue.nodeId as string)}
                >
                  <span className="font-mono">{issue.kind ?? issue.nodeId}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {issue.message}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {graphName(issue.graphId)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div
        ref={codeRef}
        data-testid={`export-code-${language}`}
        className="min-h-0 flex-1 overflow-auto bg-background py-2 font-mono text-[12px] leading-5"
      >
        {lines.length === 0 ? (
          <p className="px-3 font-sans text-xs text-muted-foreground">
            {t('graph.shell.export.noCode')}
          </p>
        ) : (
          lines.map((line, index) => {
            const n = index + 1;
            const on = lit.has(n);
            return (
              <div
                key={n}
                data-line={n}
                data-lit={on || undefined}
                className={cn(
                  'flex pr-3 whitespace-pre',
                  on && 'bg-(--graph-code-highlight)'
                )}
              >
                <span className="w-12 shrink-0 pr-3 text-right text-muted-foreground select-none">
                  {n}
                </span>
                <code>
                  {tokenize(line, language).map((token, i) => (
                    <span key={i} className={TOKEN_CLASS[token.kind]}>
                      {token.text}
                    </span>
                  ))}
                </code>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

export default function ExportDialog({
  document,
  nodes,
  graphId,
  selected,
  name = 'graph',
  graphName,
  onGoTo,
  onClose,
}: ExportDialogProps) {
  const {t} = useGraphI18n();
  const [generate, setGenerate] = useState<Generate | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>('js');
  const [comments, setComments] = useState(true);
  useEffect(() => {
    let live = true;
    import('@/codegen').then(
      module => live && setGenerate(() => module.generateCode),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, []);
  const languages: CodeLanguage[] = view === 'both' ? ['js', 'python'] : [view];
  const results = useMemo(() => {
    if (!generate) return null;
    const out = new Map<CodeLanguage, GenerateResult>();
    for (const language of view === 'both' ? (['js', 'python'] as const) : [view])
      out.set(language, generate(document, {language, nodes, name, comments}));
    return out;
  }, [generate, document, nodes, name, comments, view]);
  const litLines = (result: GenerateResult) => {
    const lit = new Set<number>();
    for (const entry of result.map) {
      if (entry.graphId !== graphId || !selected.has(entry.nodeId)) continue;
      for (let n = entry.from; n <= entry.to; n++) lit.add(n);
    }
    return lit;
  };
  const tab = (id: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === id}
      className={cn(
        'rounded px-2 py-1 text-xs',
        view === id
          ? 'bg-accent font-semibold text-accent-foreground'
          : 'hover:bg-muted'
      )}
      onClick={() => setView(id)}
    >
      {label}
    </button>
  );
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/40 p-6"
      onPointerDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('graph.shell.export.title')}
        data-testid="export-dialog"
        className="flex h-full max-h-[48rem] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xl"
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
          <h2 className="mr-2 text-sm font-semibold">
            {t('graph.shell.export.title')}
          </h2>
          {tab('js', 'JavaScript')}
          {tab('python', 'Python')}
          {tab('both', t('graph.shell.export.both'))}
          <label className="ml-3 flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={comments}
              onChange={e => setComments(e.target.checked)}
            />
            {t('graph.shell.export.comments')}
          </label>
          {selected.size > 0 && (
            <span className="text-xs text-muted-foreground">
              {t('graph.shell.export.litHint', {count: selected.size})}
            </span>
          )}
          <button
            type="button"
            autoFocus
            aria-label={t('graph.shell.export.close')}
            className="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={onClose}
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 divide-x divide-border">
          {failed ? (
            <p role="alert" className="p-4 text-sm text-(--graph-log-error)">
              {t('graph.shell.export.loadFailed')}
            </p>
          ) : !results ? (
            <p className="p-4 text-sm text-muted-foreground">
              {t('graph.shell.export.loading')}
            </p>
          ) : (
            languages.map(language => {
              const result = results.get(language);
              return result ? (
                <CodePane
                  key={language}
                  language={language}
                  result={result}
                  lit={litLines(result)}
                  fileName={`${name}.${EXTENSION[language]}`}
                  graphName={graphName}
                  onGoTo={onGoTo}
                />
              ) : null;
            })
          )}
        </div>
      </div>
    </div>
  );
}
