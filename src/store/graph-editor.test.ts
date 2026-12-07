import {beforeEach, describe, expect, it} from 'vitest';

import {useGraphEditor} from '@/store/graph-editor';

beforeEach(() => {
  useGraphEditor.getState().reset();
});

function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (predicate()) return resolve();
      if (Date.now() - start > timeoutMs) return reject(new Error('timeout'));
      setTimeout(tick, 5);
    };
    tick();
  });
}

describe('graph editor store — execution', () => {
  it('executeGraph runs from OnStart and populates log + runtimeOutputs', async () => {
    const s = useGraphEditor.getState();
    s.addNode('debug/print', {x: 200, y: 200});
    const printNode = useGraphEditor
      .getState()
      .nodes.find(n => n.data.kind === 'debug/print')!;
    s.updateNodeData(printNode.id, {values: {message: 'hi'}});
    s.onConnect({
      source: 'on-start',
      sourceHandle: 'exec',
      target: printNode.id,
      targetHandle: 'exec',
    });

    await s.executeGraph();

    const state = useGraphEditor.getState();
    expect(state.isExecuting).toBe(false);
    expect(state.executionError).toBeNull();
    expect(state.executionLog.map(l => l.message)).toEqual(['hi']);
    expect(state.runtimeOutputs[printNode.id]).toBeDefined();
  });

  it('stopExecution aborts a delay-based flow', async () => {
    const s = useGraphEditor.getState();
    s.addNode('flow/delay', {x: 200, y: 200});
    const delayNode = useGraphEditor
      .getState()
      .nodes.find(n => n.data.kind === 'flow/delay')!;
    s.updateNodeData(delayNode.id, {values: {duration: 5}});
    s.onConnect({
      source: 'on-start',
      sourceHandle: 'exec',
      target: delayNode.id,
      targetHandle: 'exec',
    });

    const promise = s.executeGraph();
    await waitFor(() => useGraphEditor.getState().isExecuting, 500);
    s.stopExecution();
    await promise;

    const state = useGraphEditor.getState();
    expect(state.isExecuting).toBe(false);
    expect(state.executingNodeId).toBeNull();
  });

  it('clearExecutionLog resets log and error', () => {
    useGraphEditor.setState({
      executionLog: [{nodeId: 'x', message: 'err', level: 'error', timestamp: 0}],
      executionError: 'boom',
    });
    useGraphEditor.getState().clearExecutionLog();
    expect(useGraphEditor.getState().executionLog).toEqual([]);
    expect(useGraphEditor.getState().executionError).toBeNull();
  });
});

describe('graph editor store — onConnect auto-conversion', () => {
  it('inserts a cast node when connecting string → float', () => {
    const s = useGraphEditor.getState();
    s.addNode('string/to-string', {x: 0, y: 0});
    s.addNode('math/add', {x: 400, y: 0});
    const stringNode = useGraphEditor
      .getState()
      .nodes.find(n => n.data.kind === 'string/to-string')!;
    const addNode = useGraphEditor
      .getState()
      .nodes.find(n => n.data.kind === 'math/add')!;
    s.onConnect({
      source: stringNode.id,
      sourceHandle: 'result',
      target: addNode.id,
      targetHandle: 'a',
    });
    const state = useGraphEditor.getState();
    const cast = state.nodes.find(n => n.data.kind === 'cast/string-to-float');
    expect(cast).toBeDefined();
    expect(state.edges).toHaveLength(2);
    expect(
      state.edges.some(e => e.source === stringNode.id && e.target === cast!.id)
    ).toBe(true);
    expect(
      state.edges.some(e => e.source === cast!.id && e.target === addNode.id)
    ).toBe(true);
  });

  it('does not insert a cast when types match', () => {
    const s = useGraphEditor.getState();
    s.addNode('math/add', {x: 0, y: 0});
    s.addNode('math/subtract', {x: 400, y: 0});
    const addN = useGraphEditor.getState().nodes.find(n => n.data.kind === 'math/add')!;
    const subN = useGraphEditor
      .getState()
      .nodes.find(n => n.data.kind === 'math/subtract')!;
    s.onConnect({
      source: addN.id,
      sourceHandle: 'result',
      target: subN.id,
      targetHandle: 'a',
    });
    const state = useGraphEditor.getState();
    expect(state.nodes.some(n => n.data.kind.startsWith('cast/'))).toBe(false);
    expect(state.edges).toHaveLength(1);
  });
});

describe('graph editor store — wrapSelectionInComment', () => {
  it('does nothing when nothing is selected', () => {
    const before = useGraphEditor.getState().nodes.length;
    useGraphEditor.getState().wrapSelectionInComment();
    expect(useGraphEditor.getState().nodes.length).toBe(before);
  });

  it('wraps selected nodes in a comment node positioned behind them', () => {
    useGraphEditor.setState({
      nodes: [
        {
          id: 'a',
          type: 'blueprint',
          position: {x: 100, y: 100},
          width: 180,
          height: 100,
          data: {kind: 'math/add', values: {}},
          selected: true,
        },
        {
          id: 'b',
          type: 'blueprint',
          position: {x: 400, y: 260},
          width: 180,
          height: 100,
          data: {kind: 'math/subtract', values: {}},
          selected: true,
        },
      ],
    });
    useGraphEditor.getState().wrapSelectionInComment();
    const nodes = useGraphEditor.getState().nodes;
    expect(nodes.length).toBe(3);
    const comment = nodes.find(n => n.data.kind === 'util/comment');
    expect(comment).toBeDefined();
    expect(comment?.selected).toBe(true);
    expect(comment?.zIndex).toBe(-1);
    expect(comment!.position.x).toBeLessThan(100);
    expect(comment!.position.y).toBeLessThan(100);
    expect(comment!.width).toBeGreaterThanOrEqual(580 - 100);
    expect(comment!.height).toBeGreaterThanOrEqual(360 - 100);
    expect(nodes.filter(n => n.selected && n.data.kind !== 'util/comment')).toEqual([]);
  });
  it('seeds a new node with initial values', () => {
    useGraphEditor.getState().addNode('var/get', {x: 10, y: 20}, {variableId: 'v1'});
    const node = useGraphEditor.getState().nodes.find(n => n.data.kind === 'var/get');
    expect(node?.data.values.variableId).toBe('v1');
  });

  it('leaves values empty when none are given', () => {
    useGraphEditor.getState().addNode('math/add', {x: 0, y: 0});
    const node = useGraphEditor.getState().nodes.find(n => n.data.kind === 'math/add');
    expect(node?.data.values).toEqual({});
  });
});

describe('graph editor store — entry points', () => {
  function print(id: string, message: string) {
    useGraphEditor.setState(state => ({
      nodes: [
        ...state.nodes,
        {
          id,
          type: 'blueprint',
          position: {x: 0, y: 0},
          data: {kind: 'debug/print', values: {message}},
        },
      ],
    }));
  }

  function connect(source: string, target: string) {
    useGraphEditor.getState().onConnect({
      source,
      sourceHandle: 'exec',
      target,
      targetHandle: 'exec',
    });
  }

  it('runs every On Start node', async () => {
    useGraphEditor.setState(state => ({
      nodes: [
        ...state.nodes,
        {
          id: 'on-start-2',
          type: 'event',
          position: {x: 0, y: 200},
          data: {kind: 'event/on-start', values: {}},
        },
      ],
    }));
    print('p1', 'first');
    print('p2', 'second');
    connect('on-start', 'p1');
    connect('on-start-2', 'p2');

    await useGraphEditor.getState().executeGraph();

    expect(useGraphEditor.getState().executionLog.map(l => l.message)).toEqual([
      'first',
      'second',
    ]);
  });

  it('runs a single entry when one is named', async () => {
    useGraphEditor.setState(state => ({
      nodes: [
        ...state.nodes,
        {
          id: 'evt',
          type: 'event',
          position: {x: 0, y: 200},
          data: {kind: 'event/custom', values: {eventName: 'greet'}},
        },
      ],
    }));
    print('p1', 'from start');
    print('p2', 'from event');
    connect('on-start', 'p1');
    connect('evt', 'p2');

    await useGraphEditor.getState().executeGraph('evt');

    expect(useGraphEditor.getState().executionLog.map(l => l.message)).toEqual([
      'from event',
    ]);
  });

  it('reports a graph with no On Start node', async () => {
    useGraphEditor.setState({nodes: []});
    await useGraphEditor.getState().executeGraph();
    expect(useGraphEditor.getState().executionError).toMatch(/no on start/i);
  });
});
