import {memo} from 'react';

import {BaseEdge, getBezierPath} from '@xyflow/react';

import {PORT_COLORS} from '@/core/schema';
import type {BlueprintEdge as BlueprintEdgeType} from '@/types/graph';

import type {EdgeProps} from '@xyflow/react';

function DataEdge({
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<BlueprintEdgeType>) {
  const [path] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const portType = data?.portType;
  const stroke = portType ? (PORT_COLORS[portType] ?? '#888888') : '#888888';

  return (
    <BaseEdge path={path} markerEnd={markerEnd} style={{stroke, strokeWidth: 2}} />
  );
}

export default memo(DataEdge);
