import type {CSSProperties, ReactNode} from 'react';

import InlineBoolInput from '@/components/inputs/InlineBoolInput';
import InlineFloatInput from '@/components/inputs/InlineFloatInput';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import InlineStringInput from '@/components/inputs/InlineStringInput';
import {resolveChoiceLabel, resolveOptionLabel} from '@/core/i18n';
import {
  COMPACT_SYMBOLS,
  headerColors,
  type NodeBadge,
} from '@/editor/canvas/node-style';
import PinIcon from '@/editor/canvas/PinIcon';
import type {CanvasDecor} from '@/editor/canvas/renderer';
import {
  COMPACT_PADDING,
  HEADER_HEIGHT,
  NODE_PADDING,
  OPTION_ROW_HEIGHT,
  ROW_HEIGHT,
  type Scene,
  type ScenePort,
  type SceneNode,
} from '@/editor/canvas/scene';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {cn} from '@/ui/cn';

/**
 * DOM 층의 노드 하나(전체 단계). 줄 높이는 장면과 같아서(`HEADER_HEIGHT` · `OPTION_ROW_HEIGHT` · `ROW_HEIGHT`) 핀이
 * 캔버스의 연결선 끝과 맞는다. 값 입력은 `onValueChange` 가 있을 때만 고칠 수 있다.
 */

export interface NodeViewState {
  selected?: boolean;
  running?: boolean;
  error?: string;
  breakpoint?: boolean;
  /** 디버거가 여기서 멈췄다. */
  paused?: boolean;
  /** 마지막 값(짧은 글). */
  value?: string;
}

export interface NodeViewProps {
  node: SceneNode;
  scene: Scene;
  /** 잇는 중에 핀마다 받을 수 있는지. */
  pinState?: CanvasDecor['pinState'];
  state?: NodeViewState;
  onValueChange?(nodeId: string, key: string, value: unknown): void;
}

const BADGE_TEXT: Record<NodeBadge, string> = {
  async: '⏱',
  frontend: 'UI',
  backend: 'SRV',
};

function Badges({node}: {node: SceneNode}) {
  const {t} = useGraphI18n();
  if (node.badges.length === 0) return null;
  return (
    <span className="ml-auto flex shrink-0 gap-1">
      {node.badges.map(badge => (
        <span
          key={badge}
          data-badge={badge}
          title={t(`graph.canvas.badges.${badge}`)}
          className="rounded-sm bg-black/25 px-1 text-[10px] leading-4 font-semibold"
        >
          {BADGE_TEXT[badge]}
        </span>
      ))}
    </span>
  );
}

function ValueInput({
  port,
  value,
  onChange,
}: {
  port: ScenePort;
  value: unknown;
  onChange?: (value: unknown) => void;
}) {
  const disabled = !onChange;
  const commit = onChange ?? (() => {});
  if (port.type === 'float' || port.type === 'integer') {
    return (
      <InlineFloatInput
        value={typeof value === 'number' ? value : undefined}
        onChange={next => commit(port.type === 'integer' ? Math.trunc(next) : next)}
        disabled={disabled}
        ariaLabel={port.label || port.id}
      />
    );
  }
  if (port.type === 'string') {
    return (
      <InlineStringInput
        value={typeof value === 'string' ? value : undefined}
        onChange={commit}
        disabled={disabled}
        ariaLabel={port.label || port.id}
      />
    );
  }
  if (port.type === 'boolean') {
    return (
      <InlineBoolInput
        value={typeof value === 'boolean' ? value : undefined}
        onChange={commit}
        disabled={disabled}
        ariaLabel={port.label || port.id}
      />
    );
  }
  return null;
}

function Row({children, style}: {children: ReactNode; style?: CSSProperties}) {
  return (
    <div className="flex items-center gap-1.5" style={{height: ROW_HEIGHT, ...style}}>
      {children}
    </div>
  );
}

function stateClass(state: NodeViewState | undefined) {
  return cn(
    state?.running && 'graph-node-executing',
    state?.paused &&
      'outline-3 outline-offset-4 outline-dashed outline-(--graph-log-warn)',
    state?.selected &&
      'outline-2 outline-offset-1 outline-(--graph-node-border-selected)',
    state?.error &&
      !state.selected &&
      'outline-2 outline-offset-1 outline-(--graph-log-error)'
  );
}

/** 노드 둘레의 디버그 표시: 중단점 점 · 마지막 값 배지 · 오류 까닭. */
function DebugMarks({state}: {state?: NodeViewState}) {
  return (
    <>
      {state?.breakpoint && (
        <span
          data-breakpoint
          className="absolute -top-1.5 -left-1.5 size-3 rounded-full bg-(--graph-log-error) ring-2 ring-(--graph-node-surface)"
        />
      )}
      {state?.value !== undefined && (
        <span
          data-value-badge
          className="absolute right-0 bottom-full mb-1 max-w-48 truncate rounded bg-gray-900/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gray-50"
        >
          {state.value}
        </span>
      )}
      {state?.error && (
        <span
          role="alert"
          data-node-error
          className="absolute top-full left-0 mt-1 max-w-64 rounded bg-(--graph-log-error) px-1.5 py-0.5 text-[11px] text-white"
        >
          {state.error}
        </span>
      )}
    </>
  );
}

function Pin({
  node,
  port,
  side,
  linked,
  pinState,
}: {
  node: string;
  port: ScenePort;
  side: 'in' | 'out';
  linked: boolean;
  pinState?: CanvasDecor['pinState'];
}) {
  const state = pinState?.(node, port.id, side, port.type);
  return (
    <span
      data-pin={`${port.id}:${side}`}
      data-pin-state={state}
      className={cn(
        'flex rounded-full',
        state === 'no' && 'opacity-25',
        (state === 'ok' || state === 'convert') &&
          'ring-2 ring-(--graph-node-border-selected)'
      )}
    >
      <PinIcon type={port.type} linked={linked} />
    </span>
  );
}

export default function NodeView({
  node,
  scene,
  state,
  pinState,
  onValueChange,
}: NodeViewProps) {
  const {t} = useGraphI18n();
  const {rect, form} = node;
  const common = {
    'data-node-id': node.id,
    'data-node-form': form,
    'data-selected': state?.selected || undefined,
    'data-paused': state?.paused || undefined,
    'data-running': state?.running || undefined,
    'data-error': state?.error ? true : undefined,
    'data-skipped': node.skipped || undefined,
    title: state?.error,
  };
  const position: CSSProperties = {left: rect.x, top: rect.y, minWidth: rect.width};
  const linked = (port: ScenePort, side: 'in' | 'out') =>
    scene.isLinked(node.id, port.id, side);

  if (form === 'pill') {
    const out = node.outputs[0];
    return (
      <div
        {...common}
        className={cn(
          'pointer-events-auto absolute flex items-center gap-2 rounded-full border-2 px-3 text-xs font-semibold',
          'bg-(--graph-node-surface) text-(--graph-node-foreground)',
          node.skipped && 'opacity-45',
          stateClass(state)
        )}
        style={{...position, height: rect.height, borderColor: node.color}}
      >
        <span className="truncate">{node.label}</span>
        {out && (
          <span className="mr-[-6px] ml-auto">
            <Pin
              node={node.id}
              port={out}
              side="out"
              linked={linked(out, 'out')}
              pinState={pinState}
            />
          </span>
        )}
        <DebugMarks state={state} />
      </div>
    );
  }

  if (form === 'memo') {
    return (
      <div
        {...common}
        className={cn(
          'pointer-events-auto absolute overflow-hidden rounded border p-2.5 text-[13px] leading-[18px] whitespace-pre-wrap',
          'border-(--graph-memo-border) bg-(--graph-memo-surface) text-(--graph-memo-foreground)',
          stateClass(state)
        )}
        style={{...position, width: rect.width, height: rect.height}}
      >
        {typeof node.values.text === 'string' ? node.values.text : ''}
      </div>
    );
  }

  const compact = form === 'compact';
  const rows = Math.max(node.inputs.length, node.outputs.length);
  const options = node.def?.options ?? [];
  return (
    <div
      {...common}
      className={cn(
        'pointer-events-auto absolute border text-xs shadow-sm',
        'border-(--graph-node-border) bg-(--graph-node-surface) text-(--graph-node-foreground)',
        form === 'event' ? 'rounded-[10px]' : 'rounded-md',
        node.skipped && 'opacity-45',
        stateClass(state)
      )}
      style={position}
    >
      {!compact && (
        <div
          className={cn(
            'flex items-center gap-2 px-2.5 font-semibold',
            form === 'event' ? 'rounded-t-[9px]' : 'rounded-t-[5px]',
            node.collapsed && (form === 'event' ? 'rounded-b-[9px]' : 'rounded-b-[5px]')
          )}
          style={{
            height: HEADER_HEIGHT,
            background: headerColors(node.color).background,
            color: headerColors(node.color).text,
          }}
        >
          {form === 'call' && <span aria-hidden>ƒ</span>}
          <span className="truncate">{node.label}</span>
          <Badges node={node} />
        </div>
      )}
      {!node.collapsed &&
        options.map(option => {
          const value = node.values[option.id];
          return (
            <div
              key={option.id}
              className="flex items-center gap-2 px-2.5"
              style={{height: OPTION_ROW_HEIGHT}}
            >
              <span className="text-(--graph-node-muted)">
                {resolveOptionLabel(option, t)}
              </span>
              <InlineSelectInput
                value={typeof value === 'string' ? value : option.default}
                onChange={next => onValueChange?.(node.id, option.id, next)}
                options={option.choices.map(c => ({
                  value: c.value,
                  label: resolveChoiceLabel(c, t),
                }))}
                disabled={!onValueChange}
                ariaLabel={resolveOptionLabel(option, t)}
              />
            </div>
          );
        })}
      {!node.collapsed && (
        <div
          className="relative grid grid-cols-[auto_auto] justify-between gap-x-3"
          style={{
            paddingBottom: compact ? COMPACT_PADDING - 1 : NODE_PADDING,
            paddingTop: compact ? COMPACT_PADDING - 1 : 0,
            height: compact ? rect.height - 2 : undefined,
          }}
        >
          {compact && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg font-semibold"
            >
              {COMPACT_SYMBOLS[node.kind]}
            </span>
          )}
          <div
            className={cn(
              compact && node.inputs.length === 1 && 'flex flex-col justify-center'
            )}
          >
            {node.inputs.map(port => {
              const isLinked = linked(port, 'in');
              return (
                <Row key={port.id} style={{paddingLeft: 1}}>
                  <Pin
                    node={node.id}
                    port={port}
                    side="in"
                    linked={isLinked}
                    pinState={pinState}
                  />
                  {!compact && port.label && (
                    <span className="truncate">{port.label}</span>
                  )}
                  {!isLinked && !compact && (
                    <ValueInput
                      port={port}
                      value={node.values[port.id]}
                      onChange={
                        onValueChange
                          ? value => onValueChange(node.id, port.id, value)
                          : undefined
                      }
                    />
                  )}
                </Row>
              );
            })}
          </div>
          <div
            className={cn(
              compact && node.outputs.length === 1 && 'flex flex-col justify-center'
            )}
            style={{gridRow: 1, gridColumn: 2}}
          >
            {node.outputs.map(port => (
              <Row key={port.id} style={{justifyContent: 'flex-end', paddingRight: 1}}>
                {!compact && port.label && (
                  <span className="truncate">{port.label}</span>
                )}
                <Pin
                  node={node.id}
                  port={port}
                  side="out"
                  linked={linked(port, 'out')}
                  pinState={pinState}
                />
              </Row>
            ))}
          </div>
          {rows === 0 && <span />}
        </div>
      )}
      <DebugMarks state={state} />
    </div>
  );
}
