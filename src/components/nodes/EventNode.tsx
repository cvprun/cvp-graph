import {memo} from 'react';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import {resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import {getNodeDef} from '@/nodes/registry';
import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintNode as BlueprintNodeType} from '@/types/graph';

import NodeEventName from '@/components/nodes/NodeEventName';
import PortHandle from '@/components/nodes/PortHandle';

import type {NodeProps} from '@xyflow/react';

function EventNode({id, data, selected}: NodeProps<BlueprintNodeType>) {
  const {t} = useGraphI18n();
  const def = getNodeDef(data.kind);
  const isExecuting = useGraphEditor(s => s.executingNodes[id] !== undefined);
  if (!def) {
    return (
      <div className="rounded-lg bg-destructive/10 text-destructive border border-destructive/40 px-3 py-2 text-xs">
        {t('graph.nodeErrors.unknownEvent')}: {data.kind}
      </div>
    );
  }

  return (
    <div
      className={isExecuting ? 'graph-node-executing' : undefined}
      style={{
        minWidth: 160,
        borderRadius: 12,
        border: selected
          ? '2px solid var(--graph-node-border-selected)'
          : '1px solid var(--graph-node-border)',
        background: 'var(--graph-node-surface)',
        color: 'var(--graph-node-foreground)',
        overflow: 'visible',
        boxShadow: '0 4px 12px rgba(179, 48, 48, 0.25)',
      }}
    >
      <div
        style={{
          background: `linear-gradient(90deg, ${def.color} 0%, ${def.color}CC 100%)`,
          borderRadius: '11px 11px 0 0',
          padding: '6px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span aria-hidden style={{color: '#FFF', fontSize: 10}}>
          ▶
        </span>
        <span className="text-white text-xs font-semibold tracking-wide">
          {data.label ?? resolveNodeLabel(def, t)}
        </span>
      </div>

      {data.kind === 'event/custom' && (
        <NodeEventName
          nodeId={id}
          mode="define"
          eventName={
            typeof data.values.eventName === 'string'
              ? data.values.eventName
              : undefined
          }
        />
      )}

      <div style={{padding: '8px 4px 8px 12px'}}>
        {def.outputs.map(port => (
          <div
            key={port.id}
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              minHeight: 28,
              gap: 6,
              position: 'relative',
            }}
          >
            {port.label && (
              <span className="text-xs pr-3" style={{color: 'var(--graph-node-muted)'}}>
                {resolvePortLabel(port, t)}
              </span>
            )}
            <PortHandle port={port} isInput={false} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default memo(EventNode);
