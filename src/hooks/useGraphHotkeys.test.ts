import {renderHook} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {useGraphHotkeys} from '@/hooks/useGraphHotkeys';
import {useGraphEditor} from '@/store/graph-editor';

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({fitView: vi.fn()}),
}));

function fireKey(init: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, ...init}));
}

function mount() {
  return renderHook(() => useGraphHotkeys());
}

describe('useGraphHotkeys', () => {
  beforeEach(() => {
    useGraphEditor.getState().reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Delete key invokes deleteSelection when something is selected', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.getState(), 'deleteSelection');
    useGraphEditor.setState({
      nodes: [
        {
          id: 'x',
          type: 'blueprint',
          position: {x: 0, y: 0},
          data: {kind: 'math/add', values: {}},
          selected: true,
        },
      ],
    });
    fireKey({key: 'Delete'});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('Ctrl+C invokes copySelection', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.getState(), 'copySelection');
    fireKey({key: 'c', ctrlKey: true});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('Ctrl+V invokes pasteClipboard', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.getState(), 'pasteClipboard');
    fireKey({key: 'v', ctrlKey: true});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('Ctrl+D invokes duplicateSelection', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.getState(), 'duplicateSelection');
    fireKey({key: 'd', ctrlKey: true});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('Ctrl+A invokes selectAll', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.getState(), 'selectAll');
    fireKey({key: 'a', ctrlKey: true});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('Ctrl+Z triggers temporal.undo', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.temporal.getState(), 'undo');
    fireKey({key: 'z', ctrlKey: true});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('Ctrl+Shift+Z triggers temporal.redo', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.temporal.getState(), 'redo');
    fireKey({key: 'z', ctrlKey: true, shiftKey: true});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('C key invokes wrapSelectionInComment when a node is selected', () => {
    const {unmount} = mount();
    const spy = vi.spyOn(useGraphEditor.getState(), 'wrapSelectionInComment');
    useGraphEditor.setState({
      nodes: [
        {
          id: 'x',
          type: 'blueprint',
          position: {x: 0, y: 0},
          data: {kind: 'math/add', values: {}},
          selected: true,
        },
      ],
    });
    fireKey({key: 'c'});
    unmount();
    expect(spy).toHaveBeenCalled();
  });

  it('C key does nothing when no node is selected', () => {
    useGraphEditor.setState({nodes: []});
    const {unmount} = mount();
    const before = useGraphEditor.getState().nodes.length;
    fireKey({key: 'c'});
    unmount();
    expect(useGraphEditor.getState().nodes.length).toBe(before);
  });
});
