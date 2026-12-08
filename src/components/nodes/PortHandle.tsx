import type {CSSProperties} from 'react';

import {Handle, Position, useConnection} from '@xyflow/react';

import DataPinIcon from '@/components/nodes/DataPinIcon';
import ExecPinIcon from '@/components/nodes/ExecPinIcon';
import {getNodeDef} from '@/nodes/registry';
import {PORT_COLORS} from '@/core/schema';
import type {PortDef, PortType} from '@/core/schema';
import {areTypesCompatible} from '@/core/validation';

interface PortHandleProps {
  port: PortDef;
  isInput: boolean;
}

type Compatibility = 'idle' | 'compatible' | 'incompatible';

const HANDLE_SIZE = 16;

function useHandleCompatibility(port: PortDef, isInput: boolean): Compatibility {
  return useConnection(state => {
    if (!state.inProgress) return 'idle';
    const fromHandle = state.fromHandle;
    const fromNode = state.fromNode;
    if (!fromHandle?.id || !fromNode) return 'idle';
    const fromIsSource = fromHandle.type === 'source';
    if (fromIsSource === !isInput) return 'incompatible';
    const kind = (fromNode.data as {kind?: string}).kind;
    if (!kind) return 'idle';
    const def = getNodeDef(kind);
    if (!def) return 'idle';
    const ports = fromIsSource ? def.outputs : def.inputs;
    const fromPortType: PortType | undefined = ports.find(
      p => p.id === fromHandle.id
    )?.type;
    if (!fromPortType) return 'idle';
    return areTypesCompatible(fromPortType, port.type) ? 'compatible' : 'incompatible';
  });
}

export default function PortHandle({port, isInput}: PortHandleProps) {
  const position = isInput ? Position.Left : Position.Right;
  const handleType = isInput ? 'target' : 'source';
  const isExec = port.type === 'exec';
  const compatibility = useHandleCompatibility(port, isInput);

  const opacity =
    compatibility === 'idle' ? 1 : compatibility === 'compatible' ? 1 : 0.25;

  const color = isExec ? 'var(--graph-exec-line)' : PORT_COLORS[port.type];

  const handleStyle: CSSProperties = {
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    background: 'transparent',
    border: 'none',
    borderRadius: 0,
    color,
    opacity,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    filter:
      compatibility === 'compatible' ? `drop-shadow(0 0 6px ${color})` : undefined,
  };

  const Icon = isExec ? ExecPinIcon : DataPinIcon;

  return (
    <Handle
      type={handleType}
      position={position}
      id={port.id}
      data-port-type={port.type}
      style={handleStyle}
    >
      <Icon width={HANDLE_SIZE} height={HANDLE_SIZE} style={{pointerEvents: 'none'}} />
    </Handle>
  );
}
