import {memo, useCallback} from 'react';

import {ChevronDown, ChevronRight} from 'lucide-react';
import {useShallow} from 'zustand/react/shallow';

import {useGraphReadOnly} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineBoolInput from '@/components/inputs/InlineBoolInput';
import InlineFloatInput from '@/components/inputs/InlineFloatInput';
import InlineStringInput from '@/components/inputs/InlineStringInput';
import {resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import {getNodeDef} from '@/nodes/registry';
import type {PortDef} from '@/core/schema';
import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintNode as BlueprintNodeType} from '@/types/graph';

import NodeEventName from '@/components/nodes/NodeEventName';
import NodeOptionSelects from '@/components/nodes/NodeOptionSelects';
import NodeVariableSelect from '@/components/nodes/NodeVariableSelect';
import PortHandle from '@/components/nodes/PortHandle';
import PortValueBadge from '@/components/nodes/PortValueBadge';

import type {NodeProps} from '@xyflow/react';

function InlinePortInput({
  port,
  value,
  onCommit,
  ariaLabel,
}: {
  port: PortDef;
  value: unknown;
  onCommit: (next: unknown) => void;
  ariaLabel: string;
}) {
  if (port.type === 'float' || port.type === 'integer') {
    const numValue = typeof value === 'number' ? value : undefined;
    return (
      <InlineFloatInput
        value={numValue}
        onChange={next => onCommit(port.type === 'integer' ? Math.trunc(next) : next)}
        ariaLabel={ariaLabel}
      />
    );
  }
  if (port.type === 'string') {
    return (
      <InlineStringInput
        value={typeof value === 'string' ? value : undefined}
        onChange={onCommit}
        ariaLabel={ariaLabel}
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
  return null;
}

function BlueprintNode({id, data, selected}: NodeProps<BlueprintNodeType>) {
  const {t} = useGraphI18n();
  const def = getNodeDef(data.kind);
  const connectedHandles = useGraphEditor(
    useShallow(s => s.edges.filter(e => e.target === id).map(e => e.targetHandle ?? ''))
  );
  const connectedHandleSet = new Set(connectedHandles);
  const updateNodeData = useGraphEditor(s => s.updateNodeData);
  const readOnly = useGraphReadOnly();
  const isExecuting = useGraphEditor(s => s.executingNodes[id] !== undefined);
  const runtimeOutputs = useGraphEditor(s => s.runtimeOutputs[id]);

  const commitValue = useCallback(
    (portId: string, next: unknown) => {
      const state = useGraphEditor.getState();
      const node = state.nodes.find(n => n.id === id);
      if (!node) return;
      updateNodeData(id, {values: {...node.data.values, [portId]: next}});
    },
    [id, updateNodeData]
  );

  const toggleCollapsed = useCallback(() => {
    updateNodeData(id, {collapsed: !data.collapsed});
  }, [id, data.collapsed, updateNodeData]);

  if (!def) {
    return (
      <div className="rounded-lg bg-destructive/10 text-destructive border border-destructive/40 px-3 py-2 text-xs">
        {t('graph.nodeErrors.unknownNode')}: {data.kind}
      </div>
    );
  }

  const collapsed = data.collapsed === true;
  const maxRows = Math.max(def.inputs.length, def.outputs.length);

  return (
    <div
      className={isExecuting ? 'graph-node-executing' : undefined}
      style={{
        minWidth: 180,
        borderRadius: 8,
        border: selected
          ? '2px solid var(--graph-node-border-selected)'
          : '1px solid var(--graph-node-border)',
        background: 'var(--graph-node-surface)',
        color: 'var(--graph-node-foreground)',
        overflow: 'visible',
      }}
    >
      {/* Header */}
      <div
        style={{
          background: def.color,
          borderRadius: selected ? '6px 6px 0 0' : '7px 7px 0 0',
          padding: '5px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        }}
      >
        <span className="text-white text-xs font-semibold tracking-wide truncate">
          {data.label ?? resolveNodeLabel(def, t)}
        </span>
        <button
          type="button"
          aria-label={
            collapsed ? t('graph.nodeActions.expand') : t('graph.nodeActions.collapse')
          }
          aria-expanded={!collapsed}
          data-testid="node-collapse-toggle"
          onClick={toggleCollapsed}
          disabled={readOnly}
          className="nodrag flex items-center justify-center w-4 h-4 text-white/80 hover:text-white"
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Variable selector */}
      {def.category === 'Variables' && !collapsed && (
        <NodeVariableSelect
          nodeId={id}
          variableId={
            typeof data.values.variableId === 'string'
              ? data.values.variableId
              : undefined
          }
        />
      )}

      {/* Call target */}
      {data.kind === 'event/call' && !collapsed && (
        <NodeEventName
          nodeId={id}
          mode="call"
          eventName={
            typeof data.values.eventName === 'string'
              ? data.values.eventName
              : undefined
          }
        />
      )}

      {/* Node options */}
      {def.options && !collapsed && (
        <NodeOptionSelects nodeId={id} options={def.options} values={data.values} />
      )}

      {/* Port rows */}
      <div
        className="py-2"
        style={
          collapsed
            ? {maxHeight: 0, padding: 0, overflow: 'hidden', visibility: 'hidden'}
            : undefined
        }
      >
        {Array.from({length: maxRows}, (_, i) => {
          const inputPort = def.inputs[i];
          const outputPort = def.outputs[i];

          return (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                alignItems: 'center',
                minHeight: 28,
                position: 'relative',
              }}
            >
              {/* Input port */}
              <div className="flex items-center gap-1 pl-2">
                {inputPort && (
                  <>
                    <PortHandle port={inputPort} isInput={true} />
                    {inputPort.label && (
                      <span
                        className="text-xs pl-3"
                        style={{color: 'var(--graph-node-muted)'}}
                      >
                        {resolvePortLabel(inputPort, t)}
                      </span>
                    )}
                    {inputPort.type !== 'exec' &&
                      !connectedHandleSet.has(inputPort.id) && (
                        <div className="pl-2">
                          <InlinePortInput
                            port={inputPort}
                            value={data.values[inputPort.id]}
                            onCommit={next => commitValue(inputPort.id, next)}
                            ariaLabel={resolvePortLabel(inputPort, t) || inputPort.id}
                          />
                        </div>
                      )}
                  </>
                )}
              </div>

              {/* Output port */}
              <div className="flex items-center justify-end gap-1 pr-2">
                {outputPort && (
                  <>
                    {outputPort.type !== 'exec' && runtimeOutputs && (
                      <PortValueBadge value={runtimeOutputs[outputPort.id]} />
                    )}
                    {outputPort.label && (
                      <span
                        className="text-xs pr-3"
                        style={{color: 'var(--graph-node-muted)'}}
                      >
                        {resolvePortLabel(outputPort, t)}
                      </span>
                    )}
                    <PortHandle port={outputPort} isInput={false} />
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(BlueprintNode);
