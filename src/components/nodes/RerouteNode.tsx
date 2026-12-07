import {memo} from 'react';

import {Handle, Position, type NodeProps} from '@xyflow/react';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import type {BlueprintNode as BlueprintNodeType} from '@/types/graph';

function RerouteNode({selected}: NodeProps<BlueprintNodeType>) {
  const {t} = useGraphI18n();
  return (
    <div
      aria-label={t('graph.nodeActions.reroute')}
      style={{
        width: 16,
        height: 16,
        borderRadius: '50%',
        background: 'var(--graph-reroute-dot)',
        border: selected
          ? '2px solid var(--graph-node-border-selected)'
          : '1px solid var(--graph-node-border)',
        position: 'relative',
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="value"
        style={{
          width: 10,
          height: 10,
          background: 'var(--graph-node-muted)',
          border: '1px solid var(--graph-node-border)',
          left: -1,
        }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="value"
        style={{
          width: 10,
          height: 10,
          background: 'var(--graph-node-muted)',
          border: '1px solid var(--graph-node-border)',
          right: -1,
        }}
      />
    </div>
  );
}

export default memo(RerouteNode);
