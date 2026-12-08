import {useEffect, useRef} from 'react';

import {useClampedPosition} from '@/editor/useClampedPosition';
import {cn} from '@/ui/cn';

/** 우클릭 메뉴. 항목 · 구분선 · 색 견본 줄을 둔다. 바깥을 누르거나 Escape 면 닫는다. */
export type MenuItem =
  | {
      kind: 'action';
      id: string;
      label: string;
      shortcut?: string;
      disabled?: boolean;
      run(): void;
    }
  | {kind: 'separator'}
  | {
      kind: 'colors';
      id: string;
      label: string;
      colors: readonly string[];
      pick(color: string | null): void;
    };

export interface CanvasMenuProps {
  position: {x: number; y: number};
  items: readonly MenuItem[];
  onClose(): void;
}

export default function CanvasMenu({position, items, onClose}: CanvasMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const place = useClampedPosition(ref, position);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [onClose]);
  return (
    <div
      ref={ref}
      role="menu"
      data-testid="canvas-menu"
      className="absolute z-20 min-w-48 rounded-md border border-border bg-popover py-1 text-xs text-popover-foreground shadow-lg"
      style={{left: place.x, top: place.y}}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const buttons = [
          ...(ref.current?.querySelectorAll<HTMLButtonElement>(
            '[role="menuitem"]:not(:disabled)'
          ) ?? []),
        ];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          buttons[
            (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
          ];
        next?.focus();
      }}
    >
      {items.map((item, index) => {
        if (item.kind === 'separator') {
          return (
            <div
              key={`sep-${index}`}
              role="separator"
              className="my-1 h-px bg-border"
            />
          );
        }
        if (item.kind === 'colors') {
          return (
            <div
              key={item.id}
              className="flex items-center gap-1 px-3 py-1.5"
              aria-label={item.label}
            >
              <span className="mr-auto text-muted-foreground">{item.label}</span>
              {[null, ...item.colors].map(color => (
                <button
                  key={color ?? 'none'}
                  type="button"
                  role="menuitem"
                  aria-label={color ?? 'none'}
                  data-color={color ?? 'none'}
                  className={cn(
                    'size-4 rounded-sm border border-border',
                    color === null &&
                      'bg-[linear-gradient(135deg,transparent_45%,currentColor_45%,currentColor_55%,transparent_55%)]'
                  )}
                  style={color ? {background: color} : undefined}
                  onClick={() => {
                    item.pick(color);
                    onClose();
                  }}
                />
              ))}
            </div>
          );
        }
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            data-menu-item={item.id}
            disabled={item.disabled}
            className="flex w-full items-center gap-4 px-3 py-1.5 text-left hover:bg-accent focus:bg-accent focus:outline-none disabled:opacity-40"
            onClick={() => {
              item.run();
              onClose();
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && (
              <span className="ml-auto text-muted-foreground">{item.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
