import {act, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {createDefResolver} from '@/core/functions';
import GraphCanvasNext from '@/editor/canvas/GraphCanvasNext';
import {buildScene} from '@/editor/canvas/scene';
import {baseNodes} from '@/nodes';

const byKind = new Map(baseNodes.map(d => [d.kind, d]));
const scene = buildScene(
  {
    id: 'main',
    nodes: [
      {id: 's', kind: 'event/on-start', position: {x: 0, y: 0}, data: {values: {}}},
      {id: 'p', kind: 'debug/print', position: {x: 400, y: 0}, data: {values: {}}},
    ],
    edges: [],
  },
  createDefResolver(kind => byKind.get(kind))
);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 1000,
    height: 600,
    right: 1000,
    bottom: 600,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function frame() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20);
  });
}

describe('GraphCanvasNext', () => {
  it('fits the graph, zooms around the pointer and fits again with Home', async () => {
    const onViewportChange = vi.fn();
    render(<GraphCanvasNext scene={scene} onViewportChange={onViewportChange} />);
    await frame();
    const canvas = screen.getByTestId('graph-canvas-next');
    expect(canvas.dataset.zoom).toBe('1.000');
    // 화면 안의 두 노드를 DOM 으로 그린다.
    expect(canvas.dataset.domNodes).toBe('2');
    expect(document.querySelector('[data-node-id="p"]')).not.toBeNull();

    fireEvent.wheel(canvas, {deltaY: 500, clientX: 500, clientY: 300});
    await frame();
    expect(Number(canvas.dataset.zoom)).toBeLessThan(0.6);
    expect(canvas.dataset.domNodes).toBe('0');

    fireEvent.keyDown(canvas, {key: 'Home'});
    await frame();
    expect(canvas.dataset.zoom).toBe('1.000');
    expect(onViewportChange).toHaveBeenCalled();
  });

  it('pans with the middle button and with Space + drag', async () => {
    const onViewportChange = vi.fn();
    render(
      <GraphCanvasNext
        scene={scene}
        initialViewport={{x: 0, y: 0, zoom: 1}}
        onViewportChange={onViewportChange}
      />
    );
    await frame();
    const canvas = screen.getByTestId('graph-canvas-next');
    fireEvent.pointerDown(canvas, {button: 1, pointerId: 1, clientX: 10, clientY: 10});
    fireEvent.pointerMove(canvas, {pointerId: 1, clientX: 40, clientY: 30});
    fireEvent.pointerUp(canvas, {pointerId: 1});
    expect(onViewportChange).toHaveBeenLastCalledWith({x: 30, y: 20, zoom: 1});

    // 왼쪽 단추만으로는 옮기지 않는다.
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 2, clientX: 0, clientY: 0});
    fireEvent.pointerMove(canvas, {pointerId: 2, clientX: 100, clientY: 0});
    fireEvent.pointerUp(canvas, {pointerId: 2});
    expect(onViewportChange).toHaveBeenLastCalledWith({x: 30, y: 20, zoom: 1});

    fireEvent.keyDown(canvas, {key: ' '});
    expect(canvas.style.cursor).toBe('grab');
    fireEvent.pointerDown(canvas, {button: 0, pointerId: 3, clientX: 0, clientY: 0});
    fireEvent.pointerMove(canvas, {pointerId: 3, clientX: -10, clientY: 5});
    fireEvent.pointerUp(canvas, {pointerId: 3});
    fireEvent.keyUp(canvas, {key: ' '});
    expect(onViewportChange).toHaveBeenLastCalledWith({x: 20, y: 25, zoom: 1});
    expect(canvas.style.cursor).toBe('default');
  });

  it('fits the selection with F', async () => {
    const onViewportChange = vi.fn();
    render(
      <GraphCanvasNext
        scene={scene}
        selection={['p']}
        initialViewport={{x: 0, y: 0, zoom: 0.5}}
        onViewportChange={onViewportChange}
      />
    );
    await frame();
    fireEvent.keyDown(screen.getByTestId('graph-canvas-next'), {key: 'f'});
    const p = scene.nodes.get('p')?.rect;
    const v = onViewportChange.mock.calls.at(-1)?.[0];
    expect(v.zoom).toBe(1);
    expect((p?.x ?? 0) * v.zoom + v.x + ((p?.width ?? 0) * v.zoom) / 2).toBe(500);
  });
});
