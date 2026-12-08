import {memo, useCallback} from 'react';

import {useShallow} from 'zustand/react/shallow';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import InlineBoolInput from '@/components/inputs/InlineBoolInput';
import InlineFloatInput from '@/components/inputs/InlineFloatInput';
import InlineStringInput from '@/components/inputs/InlineStringInput';
import {resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import {getNodeDef} from '@/nodes/registry';
import type {PortDef} from '@/core/schema';
import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintNode as BlueprintNodeType} from '@/types/graph';

import NodeOptionSelects from '@/components/nodes/NodeOptionSelects';
import NodeVariableSelect from '@/components/nodes/NodeVariableSelect';
import PortHandle from '@/components/nodes/PortHandle';
import PortValueBadge from '@/components/nodes/PortValueBadge';

import type {NodeProps} from '@xyflow/react';

function InlineInput({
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

function PureNode({id, data, selected}: NodeProps<BlueprintNodeType>) {
  const {t} = useGraphI18n();
  const def = getNodeDef(data.kind);
  const connectedHandles = useGraphEditor(
    useShallow(s => s.edges.filter(e => e.target === id).map(e => e.targetHandle ?? ''))
  );
  const connectedSet = new Set(connectedHandles);
  const updateNodeData = useGraphEditor(s => s.updateNodeData);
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

  if (!def) {
    return (
      <div className="rounded-full bg-destructive/10 text-destructive border border-destructive/40 px-3 py-2 text-xs">
        {t('graph.nodeErrors.unknownPure')}: {data.kind}
      </div>
    );
  }

  const rows = Math.max(def.inputs.length, def.outputs.length);

  return (
    <div
      className={isExecuting ? 'graph-node-executing' : undefined}
      style={{
        minWidth: 160,
        borderRadius: 12,
        border: selected
          ? '2px solid var(--graph-node-border-selected)'
          : `1px solid ${def.color}`,
        background: 'var(--graph-node-surface)',
        color: 'var(--graph-node-foreground)',
        overflow: 'visible',
        padding: '4px 4px 6px 4px',
      }}
    >
      <div
        style={{
          textAlign: 'center',
          padding: '2px 6px',
          color: def.color,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
        }}
      >
        {data.label ?? resolveNodeLabel(def, t)}
      </div>

      {def.category === 'Variables' && (
        <NodeVariableSelect
          nodeId={id}
          variableId={
            typeof data.values.variableId === 'string'
              ? data.values.variableId
              : undefined
          }
        />
      )}

      {def.options && (
        <NodeOptionSelects nodeId={id} options={def.options} values={data.values} />
      )}

      <div>
        {Array.from({length: rows}, (_, i) => {
          const input = def.inputs[i];
          const output = def.outputs[i];
          return (
            <div
              key={i}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                alignItems: 'center',
                minHeight: 24,
                position: 'relative',
              }}
            >
              <div className="flex items-center gap-1 pl-2">
                {input && (
                  <>
                    <PortHandle port={input} isInput={true} />
                    {input.label && (
                      <span
                        className="text-xs pl-3"
                        style={{color: 'var(--graph-node-muted)'}}
                      >
                        {resolvePortLabel(input, t)}
                      </span>
                    )}
                    {!connectedSet.has(input.id) && (
                      <div className="pl-2">
                        <InlineInput
                          port={input}
                          value={data.values[input.id]}
                          onCommit={next => commitValue(input.id, next)}
                          ariaLabel={resolvePortLabel(input, t) || input.id}
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="flex items-center justify-end gap-1 pr-2">
                {output && (
                  <>
                    {output.type !== 'exec' && runtimeOutputs && (
                      <PortValueBadge value={runtimeOutputs[output.id]} />
                    )}
                    {output.label && (
                      <span
                        className="text-xs pr-3"
                        style={{color: 'var(--graph-node-muted)'}}
                      >
                        {resolvePortLabel(output, t)}
                      </span>
                    )}
                    <PortHandle port={output} isInput={false} />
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

export default memo(PureNode);
