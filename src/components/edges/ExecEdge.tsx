import {memo} from 'react';

import {BaseEdge, getBezierPath} from '@xyflow/react';

import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintEdge as BlueprintEdgeType} from '@/types/graph';

import type {EdgeProps} from '@xyflow/react';

function ExecEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  markerEnd,
}: EdgeProps<BlueprintEdgeType>) {
  const [path] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isActive = useGraphEditor(s => s.activeExecEdgeIds.includes(id));
  const stroke = isActive ? '#FACC15' : 'var(--graph-exec-line)';

  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        className={isActive ? 'graph-edge-active' : undefined}
        style={{stroke, strokeWidth: 3}}
      />
      {isActive && (
        <circle r={4} fill="var(--graph-exec-line)" opacity={0.95}>
          <animateMotion dur="0.9s" repeatCount="indefinite" path={path} />
        </circle>
      )}
    </>
  );
}

export default memo(ExecEdge);
