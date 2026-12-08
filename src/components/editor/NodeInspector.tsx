import {useCallback, useMemo} from 'react';

import {useShallow} from 'zustand/react/shallow';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineBoolInput from '@/components/inputs/InlineBoolInput';
import InlineFloatInput from '@/components/inputs/InlineFloatInput';
import InlineStringInput from '@/components/inputs/InlineStringInput';
import {Input} from '@/ui/input';
import {Label} from '@/ui/label';
import {
  resolveCategoryLabel,
  resolveNodeDescription,
  resolveNodeLabel,
  resolvePortLabel,
} from '@/core/i18n';
import {getNodeDef} from '@/nodes/registry';
import type {PortDef} from '@/core/schema';
import {useGraphEditor} from '@/store/graph-editor';

function formatValue(value: unknown): string {
  if (value === undefined) return '';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function PortValueInput({
  port,
  value,
  ariaLabel,
  onCommit,
}: {
  port: PortDef;
  value: unknown;
  ariaLabel: string;
  onCommit: (next: unknown) => void;
}) {
  if (port.type === 'float' || port.type === 'integer') {
    return (
      <InlineFloatInput
        value={typeof value === 'number' ? value : undefined}
        onChange={next => onCommit(port.type === 'integer' ? Math.trunc(next) : next)}
        ariaLabel={ariaLabel}
        wrapperClassName="w-full"
        className="h-7"
      />
    );
  }

  if (port.type === 'string') {
    return (
      <InlineStringInput
        value={typeof value === 'string' ? value : undefined}
        onChange={onCommit}
        ariaLabel={ariaLabel}
        className="w-full h-7 px-1.5"
      />
    );
  }

  if (port.type === 'boolean') {
    return (
      <InlineBoolInput
        value={typeof value === 'boolean' ? value : undefined}
        onChange={onCommit}
        ariaLabel={ariaLabel}
      />
    );
  }

  return (
    <p className="text-xs font-mono text-muted-foreground truncate">
      {formatValue(value) || '—'}
    </p>
  );
}

export default function NodeInspector() {
  const {t} = useGraphI18n();
  const {selectedId, nodes, edges, updateNodeData} = useGraphEditor(
    useShallow(s => {
      const selected = s.nodes.find(n => n.selected);
      return {
        selectedId: selected?.id ?? null,
        nodes: s.nodes,
        edges: s.edges,
        updateNodeData: s.updateNodeData,
      };
    })
  );

  const node = useMemo(
    () => (selectedId ? (nodes.find(n => n.id === selectedId) ?? null) : null),
    [selectedId, nodes]
  );
  const def = node ? getNodeDef(node.data.kind) : undefined;
  const defLabel = def ? resolveNodeLabel(def, t) : '';
  const defCategory = def ? resolveCategoryLabel(def.category, t) : '';
  const defDescription = def ? resolveNodeDescription(def, t) : '';

  /** 연결된 입력은 와이어가 값을 결정하므로 편집할 수 없다. */
  const connectedHandles = useMemo(() => {
    if (!selectedId) return new Set<string>();
    return new Set(
      edges.filter(e => e.target === selectedId).map(e => e.targetHandle ?? '')
    );
  }, [edges, selectedId]);

  const valuePorts = useMemo(
    () => def?.inputs.filter(p => p.type !== 'exec') ?? [],
    [def]
  );

  const commitValue = useCallback(
    (portId: string, next: unknown) => {
      const current = useGraphEditor.getState().nodes.find(n => n.id === selectedId);
      if (!current) return;
      updateNodeData(current.id, {values: {...current.data.values, [portId]: next}});
    },
    [selectedId, updateNodeData]
  );

  return (
    <section
      data-testid="node-inspector"
      className="flex flex-col h-full w-full bg-background"
    >
      <header className="flex items-center px-3 h-9 border-b border-border">
        <span className="text-xs font-semibold tracking-wide">
          {t('graph.inspector.title')}
        </span>
      </header>
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {!node || !def ? (
          <p className="text-xs text-muted-foreground italic">
            {t('graph.inspector.empty')}
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <Label
                htmlFor="inspector-label"
                className="text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                {t('graph.inspector.label')}
              </Label>
              <Input
                id="inspector-label"
                className="h-8 text-xs"
                value={node.data.label ?? ''}
                placeholder={defLabel}
                onChange={e =>
                  updateNodeData(node.id, {label: e.target.value || undefined})
                }
              />
            </div>

            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {t('graph.inspector.kind')}
              </p>
              <p className="text-xs font-mono">{node.data.kind}</p>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {t('graph.inspector.category')}
              </p>
              <p className="text-xs">{defCategory}</p>
            </div>

            {defDescription && (
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {t('graph.inspector.description')}
                </p>
                <p className="text-xs text-foreground/80">{defDescription}</p>
              </div>
            )}

            {valuePorts.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {t('graph.inspector.inputValues')}
                </p>
                <ul className="space-y-2">
                  {valuePorts.map(port => {
                    const label = resolvePortLabel(port, t) || port.id;
                    const isConnected = connectedHandles.has(port.id);
                    return (
                      <li key={port.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-muted-foreground truncate">
                            {label}
                          </span>
                          {isConnected && (
                            <span className="text-[10px] text-muted-foreground italic shrink-0">
                              {t('graph.inspector.connected')}
                            </span>
                          )}
                        </div>
                        {isConnected ? (
                          <p className="text-xs font-mono truncate">
                            {formatValue(node.data.values[port.id]) || '—'}
                          </p>
                        ) : (
                          <PortValueInput
                            port={port}
                            value={node.data.values[port.id]}
                            ariaLabel={label}
                            onCommit={next => commitValue(port.id, next)}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
