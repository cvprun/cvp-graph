import {useState} from 'react';

import type {Rect} from '@/editor/canvas/geometry';

/**
 * 캔버스 위에서 글을 고친다(프레임 이름 · 메모). DOM 층(세계 좌표)에 둔다. 한 줄은 Enter, 여러 줄은 Ctrl + Enter
 * 나 바깥을 누르면 넣고 Escape 는 버린다.
 */
export interface InlineTextEditorProps {
  rect: Rect;
  value: string;
  multiline?: boolean;
  label: string;
  onCommit(value: string): void;
  onCancel(): void;
}

export default function InlineTextEditor({
  rect,
  value,
  multiline,
  label,
  onCommit,
  onCancel,
}: InlineTextEditorProps) {
  const [draft, setDraft] = useState(value);
  const common = {
    ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (el && el !== document.activeElement) {
        el.focus({preventScroll: true});
        el.select();
      }
    },
    value: draft,
    'aria-label': label,
    'data-testid': 'inline-text-editor',
    className:
      'pointer-events-auto absolute z-10 rounded border border-(--graph-node-border-selected) bg-(--graph-node-surface) p-2 text-[13px] text-(--graph-node-foreground) outline-none',
    onBlur: () => onCommit(draft),
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onCommit(draft);
      }
    },
  };
  if (multiline) {
    return (
      <textarea
        {...common}
        onChange={e => setDraft(e.target.value)}
        style={{
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
          resize: 'none',
        }}
      />
    );
  }
  return (
    <input
      {...common}
      onChange={e => setDraft(e.target.value)}
      style={{left: rect.x, top: rect.y, width: Math.max(160, rect.width), height: 32}}
    />
  );
}
