import {useState} from 'react';

import {Bookmark, Map as MapIcon, Maximize, Minus, Plus} from 'lucide-react';
import {useStore} from 'zustand';

import {graphOf} from '@/editor/document-ops';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

export const BOOKMARK_KIND = 'util/bookmark';

/** 캔버스 오른쪽 위의 단추: 확대 · 축소 · 전체 보기 · 미니맵 · 책갈피(목록 · 더하기). */
export interface CanvasControlsProps {
  store: EditorStore;
  minimap: boolean;
  onMinimap(on: boolean): void;
  onZoom(factor: number): void;
  onFit(): void;
  onGoTo(nodeId: string): void;
  onAddBookmark(): void;
}

const BUTTON =
  'flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:text-foreground';

export default function CanvasControls({
  store,
  minimap,
  onMinimap,
  onZoom,
  onFit,
  onGoTo,
  onAddBookmark,
}: CanvasControlsProps) {
  const {t} = useGraphI18n();
  const [open, setOpen] = useState(false);
  const readOnly = useStore(store, s => s.readOnly);
  const nodes = useStore(store, s => graphOf(s.document, s.graphId)?.nodes);
  const bookmarks = (nodes ?? []).filter(n => n.kind === BOOKMARK_KIND);
  return (
    <div
      data-testid="canvas-controls"
      className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1"
    >
      <div className="flex items-center gap-0.5 rounded-md border border-border bg-card/90 p-0.5 shadow">
        <button
          type="button"
          className={BUTTON}
          aria-label={t('graph.shell.controls.zoomIn')}
          onClick={() => onZoom(1.25)}
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          className={BUTTON}
          aria-label={t('graph.shell.controls.zoomOut')}
          onClick={() => onZoom(0.8)}
        >
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          className={BUTTON}
          aria-label={t('graph.shell.controls.fit')}
          onClick={onFit}
        >
          <Maximize className="size-4" />
        </button>
        <button
          type="button"
          className={BUTTON}
          aria-pressed={minimap}
          aria-label={t('graph.shell.controls.minimap')}
          onClick={() => onMinimap(!minimap)}
        >
          <MapIcon className="size-4" />
        </button>
        <button
          type="button"
          className={BUTTON}
          aria-expanded={open}
          aria-label={t('graph.shell.controls.bookmarks')}
          onClick={() => setOpen(!open)}
        >
          <Bookmark className="size-4" />
        </button>
      </div>
      {open && (
        <div
          data-testid="bookmarks"
          className="w-52 overflow-hidden rounded-md border border-border bg-popover py-1 text-xs text-popover-foreground shadow-lg"
        >
          {bookmarks.length === 0 && (
            <p className="px-3 py-1.5 text-muted-foreground">
              {t('graph.shell.controls.noBookmarks')}
            </p>
          )}
          {bookmarks.map(node => (
            <button
              key={node.id}
              type="button"
              data-bookmark={node.id}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-accent"
              onClick={() => {
                setOpen(false);
                onGoTo(node.id);
              }}
            >
              <Bookmark className="size-3 shrink-0 text-sky-500" />
              <span className="truncate">
                {node.data.label || t('graph.nodes.util_bookmark.label')}
              </span>
            </button>
          ))}
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            disabled={readOnly}
            className={cn(
              'flex w-full items-center gap-2 px-3 py-1.5 text-left enabled:hover:bg-accent disabled:opacity-50'
            )}
            onClick={() => {
              setOpen(false);
              onAddBookmark();
            }}
          >
            <Plus className="size-3 shrink-0" />
            {t('graph.shell.controls.addBookmark')}
          </button>
        </div>
      )}
    </div>
  );
}
