import {type DragEvent as ReactDragEvent, useMemo, useState} from 'react';

import {ChevronDown, ChevronRight, Search} from 'lucide-react';

import {useGraphReadOnly} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import Hint from '@/ui/Hint';
import {NODE_DRAG_MIME} from '@/lib/canvas-dnd';
import {
  resolveCategoryLabel,
  resolveNodeDescription,
  resolveNodeLabel,
} from '@/core/i18n';
import {getAllNodeDefs} from '@/nodes/registry';
import type {NodeDef} from '@/core/schema';
import {cn} from '@/ui/cn';

import type {TFunction} from 'i18next';

interface NodePaletteProps {
  onPickNode?: (kind: string) => void;
  /** 보일 노드. 없으면 등록부의 노드 전부. */
  defs?: readonly NodeDef[];
  className?: string;
}

function matchesQuery(def: NodeDef, t: TFunction, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const label = resolveNodeLabel(def, t).toLowerCase();
  const category = resolveCategoryLabel(def.category, t).toLowerCase();
  const description = resolveNodeDescription(def, t).toLowerCase();
  return (
    label.includes(q) ||
    def.kind.toLowerCase().includes(q) ||
    category.includes(q) ||
    description.includes(q)
  );
}

export default function NodePalette({onPickNode, defs, className}: NodePaletteProps) {
  const {t} = useGraphI18n();
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  // 읽기 전용이면 노드를 끌거나 두 번 눌러 더하지 못한다(찾기와 설명은 그대로다).
  const readOnly = useGraphReadOnly();

  const groups = useMemo(() => {
    const filtered = (defs ?? getAllNodeDefs()).filter(d => matchesQuery(d, t, query));
    const byCategory: Record<string, NodeDef[]> = {};
    for (const def of filtered) {
      (byCategory[def.category] ??= []).push(def);
    }
    return Object.entries(byCategory).sort(([a], [b]) =>
      resolveCategoryLabel(a, t).localeCompare(resolveCategoryLabel(b, t))
    );
  }, [query, t, defs]);

  function toggleCategory(name: string) {
    setCollapsed(c => ({...c, [name]: !c[name]}));
  }

  function handleDragStart(e: ReactDragEvent<HTMLDivElement>, kind: string) {
    e.dataTransfer.setData(NODE_DRAG_MIME, kind);
    e.dataTransfer.effectAllowed = 'move';
  }

  return (
    <div className={cn('flex flex-col h-full w-full bg-card', className)}>
      {/* Search */}
      <div className="p-2 border-b border-border">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('graph.palette.search')}
            className="w-full pl-7 pr-2 py-1 rounded-sm bg-background border border-border text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-ring"
          />
        </div>
      </div>

      {/* Category tree */}
      <div className="flex-1 overflow-y-auto py-1">
        {groups.length === 0 ? (
          <div className="px-3 py-2 text-xs text-muted-foreground">
            {t('graph.palette.noMatches')}
          </div>
        ) : (
          groups.map(([category, defs]) => {
            const isCollapsed = collapsed[category] && !query;
            return (
              <div key={category}>
                <button
                  type="button"
                  onClick={() => toggleCategory(category)}
                  className="flex items-center w-full px-2 py-1 text-[11px] uppercase tracking-wide text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3 h-3 mr-1" />
                  ) : (
                    <ChevronDown className="w-3 h-3 mr-1" />
                  )}
                  {resolveCategoryLabel(category, t)}
                  <span className="ml-auto text-muted-foreground">{defs.length}</span>
                </button>
                {!isCollapsed &&
                  defs.map(def => (
                    <Hint key={def.kind} label={resolveNodeDescription(def, t)}>
                      <div
                        draggable={!readOnly}
                        aria-disabled={readOnly || undefined}
                        onDragStart={e => handleDragStart(e, def.kind)}
                        onDoubleClick={
                          readOnly ? undefined : () => onPickNode?.(def.kind)
                        }
                        className="group flex items-center gap-2 px-3 py-1 cursor-grab active:cursor-grabbing hover:bg-accent"
                        data-node-kind={def.kind}
                      >
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{background: def.color}}
                        />
                        <span className="text-xs text-foreground truncate">
                          {resolveNodeLabel(def, t)}
                        </span>
                      </div>
                    </Hint>
                  ))}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
