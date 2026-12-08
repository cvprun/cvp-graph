import {useEffect, useMemo, useRef, useState} from 'react';

import type {Scene} from '@/editor/canvas/scene';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/** 그래프에서 찾기(Ctrl F): 이름 · 종류 · 글 값으로 노드를 찾고 고르면 그 노드로 간다. */
export interface GraphSearchProps {
  scene: Scene;
  onPick(nodeId: string): void;
  onClose(): void;
}

const LIMIT = 100;

function text(values: Record<string, unknown>): string {
  return Object.values(values)
    .filter(v => typeof v === 'string')
    .join(' ');
}

export default function GraphSearch({scene, onPick, onClose}: GraphSearchProps) {
  const {t} = useGraphI18n();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus({preventScroll: true}), []);
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const out = [];
    for (const node of scene.nodes.values()) {
      const hay = `${node.label} ${node.kind} ${text(node.values)}`.toLowerCase();
      if (words.every(w => hay.includes(w))) out.push(node);
      if (out.length >= LIMIT) break;
    }
    return out;
  }, [scene, query]);
  const current = Math.min(active, Math.max(0, results.length - 1));
  return (
    <div
      role="search"
      data-testid="graph-search"
      className="absolute top-2 right-2 z-20 flex w-72 flex-col overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
      onPointerDown={e => e.stopPropagation()}
    >
      <input
        ref={inputRef}
        value={query}
        placeholder={t('graph.canvas.search.placeholder')}
        aria-label={t('graph.canvas.search.placeholder')}
        className="bg-transparent px-3 py-2 text-sm outline-none"
        onChange={e => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
          else if (e.key === 'ArrowDown')
            setActive(Math.min(results.length - 1, current + 1));
          else if (e.key === 'ArrowUp') setActive(Math.max(0, current - 1));
          else if (e.key === 'Enter' && results[current]) onPick(results[current].id);
          else return;
          e.preventDefault();
        }}
      />
      {query && (
        <div className="max-h-64 overflow-y-auto border-t border-border py-1 text-xs">
          {results.length === 0 && (
            <div className="px-3 py-2 text-muted-foreground">
              {t('graph.canvas.search.empty')}
            </div>
          )}
          {results.map((node, index) => (
            <button
              key={node.id}
              type="button"
              data-result={node.id}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-1.5 text-left',
                index === current && 'bg-accent text-accent-foreground'
              )}
              onMouseEnter={() => setActive(index)}
              onClick={() => onPick(node.id)}
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{background: node.color}}
              />
              <span className="truncate">{node.label}</span>
              <span className="ml-auto shrink-0 text-muted-foreground">
                {node.kind}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
