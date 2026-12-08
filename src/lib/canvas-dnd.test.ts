import {describe, expect, it} from 'vitest';

import {
  acceptsCanvasDrag,
  buildAutoConnection,
  NODE_DRAG_MIME,
  readCanvasDropPayload,
  VARIABLE_DRAG_MIME,
  type PendingPinDrop,
} from '@/lib/canvas-dnd';
import {getNodeDef} from '@/nodes/registry';

function transfer(entries: Record<string, string>) {
  return {getData: (type: string) => entries[type] ?? ''};
}

describe('acceptsCanvasDrag', () => {
  it('accepts node and variable payloads', () => {
    expect(acceptsCanvasDrag([NODE_DRAG_MIME])).toBe(true);
    expect(acceptsCanvasDrag([VARIABLE_DRAG_MIME])).toBe(true);
  });

  it('ignores unrelated payloads', () => {
    expect(acceptsCanvasDrag(['text/plain', 'Files'])).toBe(false);
    expect(acceptsCanvasDrag([])).toBe(false);
  });
});

describe('readCanvasDropPayload', () => {
  it('reads a node kind', () => {
    expect(readCanvasDropPayload(transfer({[NODE_DRAG_MIME]: 'math/add'}))).toEqual({
      type: 'node',
      kind: 'math/add',
    });
  });

  it('reads a variable id', () => {
    expect(readCanvasDropPayload(transfer({[VARIABLE_DRAG_MIME]: 'v1'}))).toEqual({
      type: 'variable',
      variableId: 'v1',
    });
  });

  it('prefers the variable payload when both are present', () => {
    const payload = readCanvasDropPayload(
      transfer({[NODE_DRAG_MIME]: 'math/add', [VARIABLE_DRAG_MIME]: 'v1'})
    );
    expect(payload).toEqual({type: 'variable', variableId: 'v1'});
  });

  it('returns null for an unrelated drop', () => {
    expect(readCanvasDropPayload(transfer({'text/plain': 'hi'}))).toBeNull();
  });
});

describe('buildAutoConnection', () => {
  const fromOutput: PendingPinDrop = {
    fromNodeId: 'add',
    fromHandleId: 'result',
    fromHandleType: 'source',
    portType: 'float',
  };

  it('links a dragged output into the new node input', () => {
    const connection = buildAutoConnection(
      fromOutput,
      'print',
      getNodeDef('debug/print')!
    );
    expect(connection).toEqual({
      source: 'add',
      sourceHandle: 'result',
      target: 'print',
      targetHandle: 'message',
    });
  });

  it('reverses the direction when an input pin was dragged', () => {
    const fromInput: PendingPinDrop = {
      fromNodeId: 'print',
      fromHandleId: 'message',
      fromHandleType: 'target',
      portType: 'any',
    };
    const connection = buildAutoConnection(fromInput, 'add', getNodeDef('math/add')!);
    expect(connection).toEqual({
      source: 'add',
      sourceHandle: 'result',
      target: 'print',
      targetHandle: 'message',
    });
  });

  it('skips exec pins when a data pin was dragged', () => {
    const connection = buildAutoConnection(
      fromOutput,
      'print',
      getNodeDef('debug/print')!
    );
    expect(connection?.targetHandle).not.toBe('exec');
  });

  it('returns null when no port is compatible', () => {
    const execDrop: PendingPinDrop = {
      fromNodeId: 'start',
      fromHandleId: 'exec',
      fromHandleType: 'source',
      portType: 'exec',
    };
    expect(buildAutoConnection(execDrop, 'add', getNodeDef('math/add')!)).toBeNull();
  });
});
