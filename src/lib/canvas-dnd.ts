import {areTypesCompatible} from '@/core/validation';

import type {NodeDef, PortType} from '@/core/schema';
import type {Connection} from '@xyflow/react';

/** 팔레트에서 캔버스로 노드를 끌어 놓을 때 쓰는 drag payload MIME. */
export const NODE_DRAG_MIME = 'application/cvp-node-kind';

/** 변수 패널에서 캔버스로 변수를 끌어 놓을 때 쓰는 drag payload MIME. */
export const VARIABLE_DRAG_MIME = 'application/cvp-graph-variable';

export type CanvasDropPayload =
  {type: 'node'; kind: string} | {type: 'variable'; variableId: string};

export function acceptsCanvasDrag(types: readonly string[]): boolean {
  return types.includes(NODE_DRAG_MIME) || types.includes(VARIABLE_DRAG_MIME);
}

/** 변수 payload 가 노드 payload 보다 우선한다 — 변수는 항상 `var/get` 으로 떨어진다. */
export function readCanvasDropPayload(dataTransfer: {
  getData: (type: string) => string;
}): CanvasDropPayload | null {
  const variableId = dataTransfer.getData(VARIABLE_DRAG_MIME);
  if (variableId) return {type: 'variable', variableId};

  const kind = dataTransfer.getData(NODE_DRAG_MIME);
  if (kind) return {type: 'node', kind};

  return null;
}

/** 핀을 빈 캔버스에 떨어뜨려 노드를 새로 만들었을 때, 원래 핀과 이어 줄 연결 정보. */
export interface PendingPinDrop {
  fromNodeId: string;
  fromHandleId: string;
  fromHandleType: 'source' | 'target';
  portType: PortType;
}

export function buildAutoConnection(
  pending: PendingPinDrop,
  newNodeId: string,
  def: NodeDef
): Connection | null {
  const candidates = pending.fromHandleType === 'source' ? def.inputs : def.outputs;
  const compatible = candidates.find(p => areTypesCompatible(p.type, pending.portType));
  if (!compatible) return null;

  return pending.fromHandleType === 'source'
    ? {
        source: pending.fromNodeId,
        sourceHandle: pending.fromHandleId,
        target: newNodeId,
        targetHandle: compatible.id,
      }
    : {
        source: newNodeId,
        sourceHandle: compatible.id,
        target: pending.fromNodeId,
        targetHandle: pending.fromHandleId,
      };
}
