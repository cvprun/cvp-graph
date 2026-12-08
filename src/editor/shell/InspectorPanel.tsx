import {useMemo, memo} from 'react';

import {Check, X} from 'lucide-react';
import {useStore} from 'zustand';

import InlineBoolInput from '@/editor/inputs/InlineBoolInput';
import InlineFloatInput from '@/editor/inputs/InlineFloatInput';
import InlineSelectInput from '@/editor/inputs/InlineSelectInput';
import InlineStringInput from '@/editor/inputs/InlineStringInput';
import type {GraphDocument, SerializedNode} from '@/core/document';
import {calledFunctionId} from '@/core/functions';
import type {RuntimeHost} from '@/core/host';
import {
  resolveCategoryLabel,
  resolveChoiceLabel,
  resolveNodeDescription,
  resolveNodeLabel,
  resolveOptionLabel,
  resolvePortLabel,
} from '@/core/i18n';
import type {NodeDef, PortDef} from '@/core/schema';
import {functionOfGraph, graphOf, patchNodeData} from '@/editor/document-ops';
import {analyzeFunction} from '@/editor/function-info';
import type {EditorStore} from '@/editor/store';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {Input} from '@/ui/input';
import {parallelLimit} from '@/runtime/interpreter';
import {Label} from '@/ui/label';

/**
 * 오른쪽 인스펙터: 고른 노드 하나의 이름 · 종류 · 범주 · 설명 · 변수 · 선택지 · 입력 값 · 접기 · 건너뛰기. 이어진
 * 입력은 선이 값을 정하므로 고치지 못한다.
 */

const HEADING = 'text-[11px] tracking-wider text-muted-foreground uppercase';

function formatValue(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function PortValue({
  port,
  value,
  label,
  disabled,
  onChange,
}: {
  port: PortDef;
  value: unknown;
  label: string;
  disabled: boolean;
  onChange(next: unknown): void;
}) {
  if (port.type === 'float' || port.type === 'integer') {
    return (
      <InlineFloatInput
        value={typeof value === 'number' ? value : undefined}
        onChange={next => onChange(port.type === 'integer' ? Math.trunc(next) : next)}
        ariaLabel={label}
        disabled={disabled}
        wrapperClassName="w-full"
        className="h-7"
      />
    );
  }
  if (port.type === 'string') {
    return (
      <InlineStringInput
        value={typeof value === 'string' ? value : undefined}
        onChange={onChange}
        ariaLabel={label}
        disabled={disabled}
        className="h-7 w-full px-1.5"
      />
    );
  }
  if (port.type === 'boolean') {
    return (
      <InlineBoolInput
        value={typeof value === 'boolean' ? value : undefined}
        onChange={onChange}
        ariaLabel={label}
        disabled={disabled}
      />
    );
  }
  return (
    <p className="truncate font-mono text-xs text-muted-foreground">
      {formatValue(value) || '—'}
    </p>
  );
}

/**
 * 병렬 맵의 실행 방식 안내: 한 번에 도는 수, 스레드 방식이면 작업자 스레드로 보낼 조건(호스트 · 함수 · 디버그)을
 * 하나씩 보인다. 조건이 맞지 않으면 실행은 동시 방식으로 바뀐다.
 */
function ParallelConditions({
  document,
  node,
  nodes,
  host,
  debugging,
}: {
  document: GraphDocument;
  node: SerializedNode;
  nodes: readonly NodeDef[];
  host?: RuntimeHost;
  debugging: boolean;
}) {
  const {t} = useGraphI18n();
  const functionId = calledFunctionId(node);
  const info = useMemo(
    () => (functionId ? analyzeFunction(document, functionId, nodes) : null),
    [document, functionId, nodes]
  );
  const count = parallelLimit(node.data.values.concurrency);
  const thread = node.data.values.mode === 'thread';
  const conditions = [
    {id: 'host', ok: Boolean(host?.spawnWorker), label: t('graph.shell.parallel.host')},
    {
      id: 'function',
      ok: info?.isolation.ok ?? false,
      label:
        info && !info.isolation.ok
          ? t('graph.shell.function.threadNo', {
              reason: t(`graph.shell.function.isolation.${info.isolation.reason}`),
            })
          : t('graph.shell.parallel.function'),
    },
    {id: 'debug', ok: !debugging, label: t('graph.shell.parallel.debug')},
  ];
  return (
    <div data-testid="parallel-conditions" className="space-y-1 text-xs">
      <p className={HEADING}>{t('graph.shell.parallel.title')}</p>
      <p data-parallel-workers>
        {t(
          thread ? 'graph.shell.parallel.workers' : 'graph.shell.parallel.concurrent',
          {
            count,
          }
        )}
      </p>
      {thread && (
        <ul className="space-y-0.5">
          {conditions.map(c => (
            <li
              key={c.id}
              data-condition={c.id}
              data-ok={c.ok}
              className="flex items-start gap-1.5"
            >
              {c.ok ? (
                <Check className="mt-0.5 size-3.5 shrink-0 text-(--graph-log-info)" />
              ) : (
                <X className="mt-0.5 size-3.5 shrink-0 text-(--graph-log-error)" />
              )}
              <span>{c.label}</span>
            </li>
          ))}
          <li className="text-muted-foreground">
            {t('graph.shell.parallel.fallback')}
          </li>
        </ul>
      )}
    </div>
  );
}

export interface InspectorPanelProps {
  store: EditorStore;
  nodes?: readonly NodeDef[];
  host?: RuntimeHost;
  /** 중단점 · 조사식이 있다(병렬 맵이 주 스레드에서 돈다). */
  debugging?: boolean;
}

function InspectorPanel({
  store,
  nodes = [],
  host,
  debugging = false,
}: InspectorPanelProps) {
  const {t} = useGraphI18n();
  const selected = useStore(store, s => s.selectedNodes);
  const graphId = useStore(store, s => s.graphId);
  const document = useStore(store, s => s.document);
  const readOnly = useStore(store, s => s.readOnly);
  const body = graphOf(document, graphId);
  const id = selected.size === 1 ? [...selected][0] : null;
  const node: SerializedNode | undefined = id
    ? body?.nodes.find(n => n.id === id)
    : undefined;
  const def = node
    ? store.getState().resolver().def(node, functionOfGraph(document, graphId))
    : undefined;

  const patch = (next: Parameters<typeof patchNodeData>[3]) => {
    if (!node) return;
    store.getState().edit((doc, g) => patchNodeData(doc, g, [node.id], next), {
      nodes: [node.id],
    });
  };

  let content;
  if (selected.size > 1) {
    content = (
      <p className="text-xs text-muted-foreground">
        {t('graph.shell.inspector.many', {count: selected.size})}
      </p>
    );
  } else if (!node) {
    content = (
      <p className="text-xs text-muted-foreground italic">
        {t('graph.inspector.empty')}
      </p>
    );
  } else {
    const connected = new Set(
      body?.edges.filter(e => e.target === node.id).map(e => e.targetHandle)
    );
    const ports = def?.inputs.filter(p => p.type !== 'exec') ?? [];
    const description = def ? resolveNodeDescription(def, t) : '';
    const usesVariable = node.kind === 'var/get' || node.kind === 'var/set';
    const callsFunction = node.kind === 'fn/call' || node.kind === 'parallel/map';
    const runs = def?.inputs.some(p => p.type === 'exec') ?? false;
    content = (
      <>
        <div className="space-y-1.5">
          <Label htmlFor="inspector-next-label" className={HEADING}>
            {t('graph.inspector.label')}
          </Label>
          <Input
            id="inspector-next-label"
            className="h-8 text-xs"
            value={node.data.label ?? ''}
            placeholder={def ? resolveNodeLabel(def, t) : node.kind}
            disabled={readOnly}
            onChange={e => patch(() => ({label: e.target.value}))}
          />
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className={HEADING}>{t('graph.inspector.kind')}</dt>
          <dd className="truncate font-mono">{node.kind}</dd>
          {def && (
            <>
              <dt className={HEADING}>{t('graph.inspector.category')}</dt>
              <dd>{resolveCategoryLabel(def.category, t)}</dd>
            </>
          )}
        </dl>
        {description && <p className="text-xs text-foreground/80">{description}</p>}
        {usesVariable && (
          <div className="space-y-1">
            <p className={HEADING}>{t('graph.shell.inspector.variable')}</p>
            <InlineSelectInput
              value={
                typeof node.data.values.variableId === 'string'
                  ? node.data.values.variableId
                  : ''
              }
              onChange={next => patch(() => ({values: {variableId: next}}))}
              options={document.variables.map(v => ({value: v.id, label: v.name}))}
              placeholder={t('graph.variables.select')}
              ariaLabel={t('graph.shell.inspector.variable')}
              disabled={readOnly}
              className="w-full max-w-none"
            />
          </div>
        )}
        {callsFunction && (
          <div className="space-y-1">
            <p className={HEADING}>{t('graph.shell.inspector.function')}</p>
            <InlineSelectInput
              value={calledFunctionId(node)}
              onChange={next => patch(() => ({values: {functionId: next}}))}
              options={document.functions.map(f => ({value: f.id, label: f.name}))}
              placeholder={t('graph.shell.inspector.pickFunction')}
              ariaLabel={t('graph.shell.inspector.function')}
              disabled={readOnly}
              className="w-full max-w-none"
            />
          </div>
        )}
        {(def?.options ?? []).map(option => {
          const value = node.data.values[option.id];
          const label = resolveOptionLabel(option, t);
          return (
            <div key={option.id} className="space-y-1">
              <p className={HEADING}>{label}</p>
              <InlineSelectInput
                value={typeof value === 'string' ? value : option.default}
                onChange={next => patch(() => ({values: {[option.id]: next}}))}
                options={option.choices.map(c => ({
                  value: c.value,
                  label: resolveChoiceLabel(c, t),
                }))}
                ariaLabel={label}
                disabled={readOnly}
                className="w-full max-w-none"
              />
            </div>
          );
        })}
        {node.kind === 'parallel/map' && (
          <ParallelConditions
            document={document}
            node={node}
            nodes={nodes}
            host={host}
            debugging={debugging}
          />
        )}
        {ports.length > 0 && (
          <div className="space-y-1.5">
            <p className={HEADING}>{t('graph.inspector.inputValues')}</p>
            <ul className="space-y-2">
              {ports.map(port => {
                const label = resolvePortLabel(port, t) || port.id;
                const linked = connected.has(port.id);
                return (
                  <li key={port.id} className="space-y-1" data-inspector-port={port.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-muted-foreground">
                        {label}
                      </span>
                      {linked && (
                        <span className="shrink-0 text-[10px] text-muted-foreground italic">
                          {t('graph.inspector.connected')}
                        </span>
                      )}
                    </div>
                    {linked ? null : (
                      <PortValue
                        port={port}
                        value={node.data.values[port.id]}
                        label={label}
                        disabled={readOnly}
                        onChange={next => patch(() => ({values: {[port.id]: next}}))}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="flex flex-col gap-1.5 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={node.data.collapsed === true}
              disabled={readOnly}
              onChange={e => patch(() => ({collapsed: e.target.checked}))}
            />
            {t('graph.shell.inspector.collapsed')}
          </label>
          {runs && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={node.data.skipped === true}
                disabled={readOnly}
                onChange={e => patch(() => ({skipped: e.target.checked}))}
              />
              {t('graph.shell.inspector.skipped')}
            </label>
          )}
        </div>
      </>
    );
  }

  return (
    <section
      data-testid="node-inspector"
      aria-label={t('graph.inspector.title')}
      className="flex h-full w-full flex-col bg-background"
    >
      <header className="flex h-9 shrink-0 items-center border-b border-border px-3">
        <span className="text-xs font-semibold tracking-wide">
          {t('graph.inspector.title')}
        </span>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">{content}</div>
    </section>
  );
}

// 편집기가 다시 그려져도(끌기 중 매 움직임) 받은 값이 같으면 다시 그리지 않는다.
export default memo(InspectorPanel);
