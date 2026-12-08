import {useMemo} from 'react';

import {ArrowDown, ArrowUp, Copy, Plus, Trash2} from 'lucide-react';
import {useStore} from 'zustand';

import {VariablesList} from '@/components/editor/VariablesPanel';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import type {FunctionPin, GraphFunction, GraphPortType} from '@/core/document';
import type {SignatureChange} from '@/core/functions';
import type {NodeDef} from '@/core/schema';
import {defaultValueForType, nextVariableName, VARIABLE_TYPES} from '@/core/variables';
import {analyzeFunction} from '@/editor/function-info';
import {FRAME_COLORS} from '@/editor/useQuickEdit';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {Input} from '@/ui/input';
import {cn} from '@/ui/cn';

/**
 * 함수 패널(인스펙터 자리): 서명(이름 · 설명 · 입력 · 출력 · 순수 · 분류 · 색) · 지역 변수 · 알아낸 것(비동기 · 스레드 ·
 * 실행 위치) · 쓰이는 곳 · 복제 · 지우기. 서명을 고치면 호출 노드와 본문의 입력 · 반환이 함께 바뀐다.
 */
export interface FunctionPanelProps {
  store: EditorStore;
  fn: GraphFunction;
  nodes: readonly NodeDef[];
  onSignature(change: SignatureChange): void;
  onGoTo(graphId: string, nodeId: string): void;
}

const HEADING = 'text-[11px] tracking-wider text-muted-foreground uppercase';
const TYPE_OPTIONS = VARIABLE_TYPES.map(type => ({value: type, label: type}));
const ICON =
  'rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30';

function newPinId(pins: readonly FunctionPin[], prefix: 'in' | 'out'): string {
  const taken = new Set(pins.map(p => p.id));
  let n = 0;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

function PinList({
  side,
  pins,
  disabled,
  onChange,
}: {
  side: 'inputs' | 'outputs';
  pins: readonly FunctionPin[];
  disabled: boolean;
  onChange(pins: FunctionPin[]): void;
}) {
  const {t} = useGraphI18n();
  const set = (index: number, patch: Partial<FunctionPin>) =>
    onChange(pins.map((p, i) => (i === index ? {...p, ...patch} : p)));
  const move = (index: number, by: number) => {
    const next = [...pins];
    const [pin] = next.splice(index, 1);
    next.splice(index + by, 0, pin);
    onChange(next);
  };
  const label = t(`graph.shell.function.${side}`);
  return (
    <div className="space-y-1.5" data-function-pins={side}>
      <div className="flex items-center justify-between">
        <p className={HEADING}>{label}</p>
        <button
          type="button"
          className={ICON}
          disabled={disabled}
          aria-label={t(`graph.shell.function.add.${side}`)}
          onClick={() =>
            onChange([
              ...pins,
              {
                id: newPinId(pins, side === 'inputs' ? 'in' : 'out'),
                name: `${side === 'inputs' ? 'in' : 'out'}${pins.length + 1}`,
                type: 'float',
                ...(side === 'inputs' ? {default: 0} : {}),
              },
            ])
          }
        >
          <Plus className="size-3.5" />
        </button>
      </div>
      {pins.length === 0 && (
        <p className="text-xs text-muted-foreground">
          {t('graph.shell.function.noPins')}
        </p>
      )}
      {pins.map((pin, index) => (
        <div key={pin.id} data-pin-row={pin.id} className="flex items-center gap-1">
          <Input
            className="h-7 min-w-0 flex-1 text-xs"
            value={pin.name}
            disabled={disabled}
            aria-label={t('graph.shell.function.pinName', {
              side: label,
              index: index + 1,
            })}
            onChange={e => set(index, {name: e.target.value})}
          />
          <InlineSelectInput
            value={pin.type}
            onChange={type =>
              set(index, {
                type: type as GraphPortType,
                ...(side === 'inputs'
                  ? {default: defaultValueForType(type as GraphPortType)}
                  : {}),
              })
            }
            options={TYPE_OPTIONS}
            disabled={disabled}
            ariaLabel={t('graph.shell.function.pinType', {name: pin.name})}
            className="w-20 max-w-none"
          />
          {side === 'inputs' &&
            (pin.type === 'float' ||
              pin.type === 'integer' ||
              pin.type === 'string') && (
              <Input
                className="h-7 w-16 text-xs"
                value={pin.default === undefined ? '' : String(pin.default)}
                disabled={disabled}
                aria-label={t('graph.shell.function.pinDefault', {name: pin.name})}
                onChange={e => {
                  const raw = e.target.value;
                  if (pin.type === 'string') set(index, {default: raw});
                  else if (raw === '' || !Number.isNaN(Number(raw)))
                    set(index, {
                      default:
                        raw === ''
                          ? 0
                          : pin.type === 'integer'
                            ? Math.trunc(Number(raw))
                            : Number(raw),
                    });
                }}
              />
            )}
          {side === 'inputs' && pin.type === 'boolean' && (
            <input
              type="checkbox"
              checked={pin.default === true}
              disabled={disabled}
              aria-label={t('graph.shell.function.pinDefault', {name: pin.name})}
              onChange={e => set(index, {default: e.target.checked})}
            />
          )}
          <button
            type="button"
            className={ICON}
            disabled={disabled || index === 0}
            aria-label={t('graph.shell.function.moveUp', {name: pin.name})}
            onClick={() => move(index, -1)}
          >
            <ArrowUp className="size-3" />
          </button>
          <button
            type="button"
            className={ICON}
            disabled={disabled || index === pins.length - 1}
            aria-label={t('graph.shell.function.moveDown', {name: pin.name})}
            onClick={() => move(index, 1)}
          >
            <ArrowDown className="size-3" />
          </button>
          <button
            type="button"
            className={ICON}
            disabled={disabled}
            aria-label={t('graph.shell.function.removePin', {name: pin.name})}
            onClick={() => onChange(pins.filter((_, i) => i !== index))}
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

export default function FunctionPanel({
  store,
  fn,
  nodes,
  onSignature,
  onGoTo,
}: FunctionPanelProps) {
  const {t} = useGraphI18n();
  const document = useStore(store, s => s.document);
  const readOnly = useStore(store, s => s.readOnly);
  const info = useMemo(
    () => analyzeFunction(document, fn.id, nodes),
    [document, fn.id, nodes]
  );
  const nodeName = (graphId: string, nodeId: string) => {
    const graph = document.graphs.find(g => g.id === graphId);
    const owner = document.functions.find(f => f.graph === graphId);
    const where = owner ? owner.name : t('graph.shell.mainGraph');
    return `${where} · ${graph?.nodes.find(n => n.id === nodeId)?.data.label || nodeId}`;
  };
  const isolation = info.isolation.ok
    ? t('graph.shell.function.threadOk')
    : t('graph.shell.function.threadNo', {
        reason: t(`graph.shell.function.isolation.${info.isolation.reason}`),
      });
  return (
    <div data-testid="function-panel" className="space-y-4">
      <div className="flex items-center gap-1">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{fn.name}</p>
        <button
          type="button"
          className={ICON}
          disabled={readOnly}
          aria-label={t('graph.shell.function.duplicate')}
          onClick={() => store.getState().duplicateFunction(fn.id)}
        >
          <Copy className="size-3.5" />
        </button>
        <button
          type="button"
          className={ICON}
          disabled={readOnly}
          aria-label={t('graph.shell.function.remove')}
          onClick={() => store.getState().removeFunction(fn.id)}
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <fieldset disabled={readOnly} className="m-0 min-w-0 space-y-3 border-0 p-0">
        <label className="block space-y-1">
          <span className={HEADING}>{t('graph.shell.function.name')}</span>
          <Input
            className="h-8 text-xs"
            value={fn.name}
            onChange={e => onSignature({name: e.target.value})}
          />
        </label>
        <label className="block space-y-1">
          <span className={HEADING}>{t('graph.shell.function.description')}</span>
          <textarea
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs outline-none focus:border-ring"
            rows={2}
            value={fn.description}
            onChange={e => onSignature({description: e.target.value})}
          />
        </label>
        <PinList
          side="inputs"
          pins={fn.inputs}
          disabled={readOnly}
          onChange={inputs => onSignature({inputs})}
        />
        <PinList
          side="outputs"
          pins={fn.outputs}
          disabled={readOnly}
          onChange={outputs => onSignature({outputs})}
        />
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={fn.pure}
            onChange={e => onSignature({pure: e.target.checked})}
          />
          {t('graph.shell.function.pure')}
        </label>
        <label className="block space-y-1">
          <span className={HEADING}>{t('graph.shell.function.category')}</span>
          <Input
            className="h-8 text-xs"
            value={fn.category ?? ''}
            placeholder="Functions"
            onChange={e => onSignature({category: e.target.value || undefined})}
          />
        </label>
        <div className="space-y-1">
          <p className={HEADING}>{t('graph.shell.function.color')}</p>
          <div className="flex gap-1.5">
            {FRAME_COLORS.map(color => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={fn.color === color}
                data-function-color={color}
                className={cn(
                  'size-5 rounded-full border-2',
                  fn.color === color ? 'border-foreground' : 'border-transparent'
                )}
                style={{background: color}}
                onClick={() =>
                  onSignature({color: fn.color === color ? undefined : color})
                }
              />
            ))}
          </div>
        </div>
      </fieldset>
      <fieldset
        disabled={readOnly}
        className="m-0 h-40 min-w-0 rounded-md border border-border p-0"
      >
        <VariablesList
          title={t('graph.shell.function.locals')}
          variables={fn.variables}
          onAdd={() =>
            store.getState().setFunctionVariables(fn.id, [
              ...fn.variables,
              {
                id: `local_${fn.id}_${fn.variables.length + 1}_${Date.now().toString(36)}`,
                name: nextVariableName([...document.variables, ...fn.variables]),
                type: 'float',
                value: 0,
              },
            ])
          }
          onUpdate={(id, patch) =>
            store.getState().setFunctionVariables(
              fn.id,
              fn.variables.map(v => (v.id === id ? {...v, ...patch} : v))
            )
          }
          onRemove={id =>
            store.getState().setFunctionVariables(
              fn.id,
              fn.variables.filter(v => v.id !== id)
            )
          }
        />
      </fieldset>
      <dl
        data-testid="function-info"
        className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs"
      >
        <dt className={HEADING}>{t('graph.shell.function.async')}</dt>
        <dd data-info="async">
          {t(info.async ? 'graph.shell.function.yes' : 'graph.shell.function.no')}
        </dd>
        <dt className={HEADING}>{t('graph.shell.function.thread')}</dt>
        <dd data-info="thread">{isolation}</dd>
        <dt className={HEADING}>{t('graph.shell.function.runtime')}</dt>
        <dd data-info="runtime">
          {t(`graph.shell.function.runtimes.${info.runtime}`)}
        </dd>
      </dl>
      <div className="space-y-1">
        <p className={HEADING}>
          {t('graph.shell.function.usages', {count: info.usages.length})}
        </p>
        {info.usages.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {t('graph.shell.function.noUsages')}
          </p>
        )}
        <ul data-testid="function-usages">
          {info.usages.map(use => (
            <li key={use.nodeId}>
              <button
                type="button"
                className="w-full truncate rounded px-1 py-0.5 text-left text-xs hover:bg-accent"
                onClick={() => onGoTo(use.graphId, use.nodeId)}
              >
                {nodeName(use.graphId, use.nodeId)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
