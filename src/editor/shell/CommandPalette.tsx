import {useEffect, useMemo, useRef, useState} from 'react';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/** 명령 팔레트(Ctrl K): 명령과 노드를 한 창에서 찾는다. 노드를 고르면 화면 가운데에 놓는다. */
export interface PaletteItem {
  id: string;
  group: 'command' | 'node';
  label: string;
  /** 오른쪽에 보이는 것(단축키 · 범주). */
  hint?: string;
  /** 찾기에 더 쓰는 글(노드 종류 등). */
  keywords?: string;
  color?: string;
  disabled?: boolean;
  run(): void;
}

const LIMIT = 60;

export default function CommandPalette({
  items,
  onClose,
}: {
  items: readonly PaletteItem[];
  onClose(): void;
}) {
  const {t} = useGraphI18n();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => inputRef.current?.focus({preventScroll: true}), []);
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (item: PaletteItem) => {
      const hay =
        `${item.label} ${item.hint ?? ''} ${item.keywords ?? ''}`.toLowerCase();
      return words.every(w => hay.includes(w));
    };
    // 찾는 말이 없으면 명령만 보인다.
    const list =
      words.length === 0 ? items.filter(i => i.group === 'command') : items.filter(hit);
    return list.filter(i => !i.disabled).slice(0, LIMIT);
  }, [items, query]);
  const current = Math.min(active, Math.max(0, shown.length - 1));
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${current}"]`)
      ?.scrollIntoView?.({block: 'nearest'});
  }, [current]);
  const pick = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };
  return (
    <div
      className="absolute inset-0 z-30 flex justify-center bg-black/20 pt-16"
      onPointerDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label={t('graph.shell.palette.title')}
        data-testid="command-palette"
        className="flex h-fit max-h-[60%] w-[min(32rem,90%)] flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-xl"
      >
        <input
          ref={inputRef}
          value={query}
          placeholder={t('graph.shell.palette.placeholder')}
          aria-label={t('graph.shell.palette.placeholder')}
          className="border-b border-border bg-transparent px-4 py-3 text-sm outline-none"
          onChange={e => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowDown')
              setActive(Math.min(shown.length - 1, current + 1));
            else if (e.key === 'ArrowUp') setActive(Math.max(0, current - 1));
            else if (e.key === 'Enter') pick(shown[current]);
            else return;
            e.preventDefault();
          }}
        />
        <div ref={listRef} role="listbox" className="overflow-y-auto py-1 text-sm">
          {shown.length === 0 && (
            <div className="px-4 py-2 text-xs text-muted-foreground">
              {t('graph.shell.palette.empty')}
            </div>
          )}
          {shown.map((item, index) => (
            <button
              key={`${item.group}:${item.id}`}
              type="button"
              role="option"
              aria-selected={index === current}
              data-index={index}
              data-palette-item={item.id}
              className={cn(
                'flex w-full items-center gap-2 px-4 py-1.5 text-left',
                index === current && 'bg-accent text-accent-foreground'
              )}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(item)}
            >
              <span
                className={cn(
                  'size-2 shrink-0',
                  item.group === 'node'
                    ? 'rounded-sm'
                    : 'rounded-full bg-muted-foreground/50'
                )}
                style={item.color ? {background: item.color} : undefined}
              />
              <span className="truncate">{item.label}</span>
              {item.hint && (
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                  {item.hint}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
