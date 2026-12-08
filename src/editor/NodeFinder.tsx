import {useEffect, useMemo, useRef, useState} from 'react';

import type {GraphPortType} from '@/core/document';
import {entryMatch, entryMatchesQuery, type CatalogEntry} from '@/editor/node-catalog';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {useClampedPosition} from '@/editor/useClampedPosition';
import {cn} from '@/ui/cn';

/**
 * 노드 찾기(Tab · 우클릭 · 핀을 빈 곳에 놓기). 핀에서 열면 그 핀과 이을 수 있는 노드만 보이고, 변환 노드를 끼워야 하는
 * 것은 표시한다. 위아래 화살표 · Enter · Escape 로 고른다.
 */
export interface NodeFinderProps {
  entries: readonly CatalogEntry[];
  /** 화면 좌표(캔버스 안). */
  position: {x: number; y: number};
  /** 이을 핀: 새 노드의 `side` 쪽 핀으로 잇는다. */
  pin?: {side: 'in' | 'out'; type: GraphPortType};
  onPick(entry: CatalogEntry): void;
  onClose(): void;
}

const LIMIT = 200;

export default function NodeFinder({
  entries,
  position,
  pin,
  onPick,
  onClose,
}: NodeFinderProps) {
  const {t} = useGraphI18n();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // autoFocus 는 캔버스를 밀어 움직일 수 있어 화면을 움직이지 않고 맞춘다.
  useEffect(() => inputRef.current?.focus({preventScroll: true}), []);
  const place = useClampedPosition(rootRef, position);
  const items = useMemo(() => {
    const out: {entry: CatalogEntry; convert: boolean}[] = [];
    for (const entry of entries) {
      const match = entryMatch(entry, pin);
      if (!match || !entryMatchesQuery(entry, query)) continue;
      out.push({entry, convert: match === 'convert'});
    }
    // 바로 잇는 것이 먼저, 그다음 범주 · 이름 차례.
    out.sort(
      (a, b) =>
        Number(a.convert) - Number(b.convert) ||
        a.entry.category.localeCompare(b.entry.category) ||
        a.entry.label.localeCompare(b.entry.label)
    );
    return out.slice(0, LIMIT);
  }, [entries, pin, query]);
  const current = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${current}"]`)
      ?.scrollIntoView({block: 'nearest'});
  }, [current]);

  return (
    <div
      role="dialog"
      aria-label={t('graph.canvas.finder.title')}
      ref={rootRef}
      data-testid="node-finder"
      className="absolute z-20 flex w-72 flex-col overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
      style={{left: place.x, top: place.y}}
      onPointerDown={e => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={query}
        placeholder={t('graph.canvas.finder.placeholder')}
        aria-label={t('graph.canvas.finder.placeholder')}
        className="border-b border-border bg-transparent px-3 py-2 text-sm outline-none"
        onChange={e => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive(Math.min(items.length - 1, current + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(Math.max(0, current - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const item = items[current];
            if (item) onPick(item.entry);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
          e.stopPropagation();
        }}
        onBlur={e => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) onClose();
        }}
      />
      <div
        ref={listRef}
        role="listbox"
        className="max-h-72 overflow-y-auto py-1 text-xs"
      >
        {items.length === 0 && (
          <div className="px-3 py-2 text-muted-foreground">
            {t('graph.canvas.finder.empty')}
          </div>
        )}
        {items.map(({entry, convert}, index) => (
          <button
            key={entry.key}
            type="button"
            role="option"
            aria-selected={index === current}
            data-index={index}
            data-kind={entry.kind}
            className={cn(
              'flex w-full items-center gap-2 px-3 py-1.5 text-left',
              index === current && 'bg-accent text-accent-foreground'
            )}
            onMouseEnter={() => setActive(index)}
            onMouseDown={e => e.preventDefault()}
            onClick={() => onPick(entry)}
          >
            <span
              className="size-2 shrink-0 rounded-full"
              style={{background: entry.def.color}}
            />
            <span className="truncate">{entry.label}</span>
            {convert && (
              <span className="rounded-sm bg-muted px-1 text-[10px] text-muted-foreground">
                {t('graph.canvas.finder.convert')}
              </span>
            )}
            <span className="ml-auto shrink-0 text-muted-foreground">
              {entry.category}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
