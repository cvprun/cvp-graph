import {useEffect, useMemo, useRef, useState} from 'react';

import {Search} from 'lucide-react';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import {resolveCategoryLabel, resolveNodeLabel} from '@/core/i18n';
import {getAllNodeDefs} from '@/nodes/registry';
import type {NodeDef, PortType} from '@/core/schema';
import {areTypesCompatible} from '@/core/validation';
import {cn} from '@/ui/cn';

import type {TFunction} from 'i18next';

export interface ContextMenuFilter {
  portType: PortType;
  direction: 'source' | 'target';
}

export interface ContextMenuState {
  position: {x: number; y: number};
  filter?: ContextMenuFilter;
}

interface ContextMenuProps {
  state: ContextMenuState | null;
  onSelect: (kind: string) => void;
  onClose: () => void;
  className?: string;
}

function filterCompatible(
  def: NodeDef,
  filter: ContextMenuFilter | undefined
): boolean {
  if (!filter) return true;
  const ports = filter.direction === 'source' ? def.inputs : def.outputs;
  return ports.some(p => areTypesCompatible(p.type, filter.portType));
}

function matchesQuery(def: NodeDef, t: TFunction, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    resolveNodeLabel(def, t).toLowerCase().includes(q) ||
    def.kind.toLowerCase().includes(q) ||
    resolveCategoryLabel(def.category, t).toLowerCase().includes(q)
  );
}

export default function ContextMenu({
  state,
  onSelect,
  onClose,
  className,
}: ContextMenuProps) {
  const {t} = useGraphI18n();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [prevState, setPrevState] = useState(state);

  if (state !== prevState) {
    setPrevState(state);
    setQuery('');
  }

  useEffect(() => {
    if (!state) return;
    inputRef.current?.focus();
  }, [state]);

  useEffect(() => {
    if (!state) return;
    function onDocumentMouseDown(e: MouseEvent) {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDocumentMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocumentMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [state, onClose]);

  const rootRef = useRef<HTMLDivElement | null>(null);

  const items = useMemo(() => {
    if (!state) return [];
    return getAllNodeDefs().filter(
      d => filterCompatible(d, state.filter) && matchesQuery(d, t, query)
    );
  }, [state, query, t]);

  if (!state) return null;

  return (
    <div
      ref={rootRef}
      role="menu"
      style={{top: state.position.y, left: state.position.x}}
      className={cn(
        'fixed z-50 w-64 max-h-80 flex flex-col',
        'bg-popover text-popover-foreground border border-border rounded-md shadow-lg',
        className
      )}
    >
      <div className="p-2 border-b border-border">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('graph.palette.search')}
            className="w-full pl-7 pr-2 py-1 rounded-sm bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-ring"
          />
        </div>
        {state.filter && (
          <div className="mt-1.5 text-[10px] text-muted-foreground">
            {state.filter.direction === 'source'
              ? t('graph.palette.filteredByInput')
              : t('graph.palette.filteredByOutput')}{' '}
            <span className="text-foreground">{state.filter.portType}</span>
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto py-1">
        {items.length === 0 ? (
          <div className="px-3 py-2 text-xs text-muted-foreground">
            {t('graph.palette.noMatches')}
          </div>
        ) : (
          items.map(def => (
            <button
              key={def.kind}
              type="button"
              role="menuitem"
              onClick={() => onSelect(def.kind)}
              className="flex items-center gap-2 w-full px-3 py-1 hover:bg-accent hover:text-accent-foreground text-left"
            >
              <span
                className="w-2 h-2 rounded-sm shrink-0"
                style={{background: def.color}}
              />
              <span className="text-xs text-foreground truncate">
                {resolveNodeLabel(def, t)}
              </span>
              <span className="ml-auto text-[10px] text-muted-foreground shrink-0">
                {resolveCategoryLabel(def.category, t)}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
