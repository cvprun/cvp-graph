import {beforeEach, describe, expect, it, vi} from 'vitest';

import {useGraphEditor} from '@/store/graph-editor';

const layoutGraph = vi.hoisted(() =>
  vi.fn(async (nodes: {id: string}[]) =>
    nodes.map((n, i) => ({id: n.id, position: {x: i * 500, y: 40}}))
  )
);
vi.mock('@/editor/layout', () => ({layoutGraph}));

beforeEach(() => {
  useGraphEditor.getState().reset();
  layoutGraph.mockClear();
});

describe('applyAutoLayout', () => {
  it('lays out with the measured node sizes', async () => {
    const {onNodesChange} = useGraphEditor.getState();
    onNodesChange([
      {type: 'dimensions', id: 'on-start', dimensions: {width: 260, height: 90}},
    ]);
    useGraphEditor.getState().addNode('debug/print', {x: 0, y: 0});

    await useGraphEditor.getState().applyAutoLayout();

    const [input] = layoutGraph.mock.calls[0];
    expect(input).toEqual([
      {id: 'on-start', width: 260, height: 90, position: {x: 80, y: 120}},
      {
        id: expect.any(String),
        width: undefined,
        height: undefined,
        position: {x: 0, y: 0},
      },
    ]);
    expect(useGraphEditor.getState().nodes.map(n => n.position)).toEqual([
      {x: 0, y: 40},
      {x: 500, y: 40},
    ]);
  });

  it('does nothing without nodes', async () => {
    useGraphEditor.setState({nodes: []});
    await useGraphEditor.getState().applyAutoLayout();
    expect(layoutGraph).not.toHaveBeenCalled();
  });
});
