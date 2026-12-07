import type {
  BlueprintEdge,
  BlueprintNode,
  ExecutionLogEntry,
  GraphVariable,
} from '@/types/graph';

import {EVENT_PAYLOAD_VARIABLE} from '@/lib/schema';

import type {ExecutionContext, NodeDef} from '@/lib/schema';

export interface EngineHooks {
  signal?: AbortSignal;
  maxSteps?: number;
  onNodeStart?: (nodeId: string) => void;
  onNodeEnd?: (nodeId: string) => void;
  onEdgeActive?: (edgeId: string) => void;
  onLog?: (entry: ExecutionLogEntry) => void;
}

export interface EngineResult {
  logs: ExecutionLogEntry[];
  variables: Map<string, unknown>;
  nodeOutputs: Map<string, Record<string, unknown>>;
  stepCount: number;
  error?: Error;
}

interface RunState {
  stepCount: number;
  pureStack: Set<string>;
}

const DEFAULT_MAX_STEPS = 10000;

export function findEventEntries(
  nodes: BlueprintNode[],
  getDef: (kind: string) => NodeDef | undefined
): BlueprintNode[] {
  return nodes.filter(n => {
    const def = getDef(n.data.kind);
    return def?.isEvent === true;
  });
}

/** ▶ 를 눌렀을 때 실행되는 진입점: On Start 는 전부 순서대로 실행한다. */
export function findDefaultEntries(nodes: BlueprintNode[]): BlueprintNode[] {
  return nodes.filter(n => n.data.kind === 'event/on-start');
}

export function customEventName(node: BlueprintNode): string {
  return String(node.data.values.eventName ?? '').trim();
}

export function findCustomEvents(nodes: BlueprintNode[]): BlueprintNode[] {
  return nodes.filter(n => n.data.kind === 'event/custom');
}

export class GraphEngine {
  constructor(private getDef: (kind: string) => NodeDef | undefined) {}

  async execute(
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    variables: GraphVariable[],
    entry: string | string[],
    hooks: EngineHooks = {}
  ): Promise<EngineResult> {
    const logs: ExecutionLogEntry[] = [];
    const nodeOutputs = new Map<string, Record<string, unknown>>();
    const varMap = new Map<string, unknown>();
    for (const v of variables) varMap.set(v.id, v.value);

    const ctx: ExecutionContext = {
      variables: varMap,
      log: (nodeId, message) => {
        const entry: ExecutionLogEntry = {
          nodeId,
          message,
          level: 'info',
          timestamp: Date.now(),
        };
        logs.push(entry);
        hooks.onLog?.(entry);
      },
      setExecutingNode: () => {},
      signal: hooks.signal,
    };

    const maxSteps = hooks.maxSteps ?? DEFAULT_MAX_STEPS;
    const state: RunState = {stepCount: 0, pureStack: new Set()};

    const entryIds = Array.isArray(entry) ? entry : [entry];

    try {
      for (const entryId of entryIds) {
        await this.runFrom(
          entryId,
          nodes,
          edges,
          ctx,
          nodeOutputs,
          state,
          maxSteps,
          hooks
        );
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (error.message !== 'aborted') {
        logs.push({
          nodeId: '',
          message: error.message,
          level: 'error',
          timestamp: Date.now(),
        });
        hooks.onLog?.(logs[logs.length - 1]);
      }
      return {
        logs,
        variables: varMap,
        nodeOutputs,
        stepCount: state.stepCount,
        error,
      };
    }

    return {
      logs,
      variables: varMap,
      nodeOutputs,
      stepCount: state.stepCount,
    };
  }

  private checkAbort(signal?: AbortSignal): void {
    if (signal?.aborted) throw new Error('aborted');
  }

  private async runFrom(
    nodeId: string,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    this.checkAbort(ctx.signal);
    state.stepCount++;
    if (state.stepCount > maxSteps) {
      throw new Error(`Max execution steps exceeded (${maxSteps})`);
    }

    const node = nodes.find(n => n.id === nodeId);
    if (!node) return;
    const def = this.getDef(node.data.kind);
    if (!def) return;

    hooks.onNodeStart?.(nodeId);
    try {
      switch (def.kind) {
        case 'flow/for-loop':
          await this.runForLoop(
            node,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            maxSteps,
            hooks
          );
          return;
        case 'flow/for-each':
          await this.runForEach(
            node,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            maxSteps,
            hooks
          );
          return;
        case 'flow/while':
          await this.runWhile(
            node,
            def,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            maxSteps,
            hooks
          );
          return;
        case 'event/call':
          await this.runCall(
            node,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            maxSteps,
            hooks
          );
          return;
        case 'flow/sequence':
          await this.runSequence(
            node,
            def,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            maxSteps,
            hooks
          );
          return;
        default:
          await this.runDefault(
            node,
            def,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            maxSteps,
            hooks
          );
      }
    } finally {
      hooks.onNodeEnd?.(nodeId);
    }
  }

  private async runDefault(
    node: BlueprintNode,
    def: NodeDef,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    const inputs = await this.resolveInputs(
      node,
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      hooks
    );
    const outputs = await def.compute(inputs, ctx);
    this.mergeOutputs(nodeOutputs, node.id, outputs);

    for (const port of def.outputs) {
      if (port.type !== 'exec') continue;
      if (!outputs[port.id]) continue;
      await this.followExec(
        node.id,
        port.id,
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        maxSteps,
        hooks
      );
    }
  }

  private async runForLoop(
    node: BlueprintNode,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    const inputs = await this.resolveInputs(
      node,
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      hooks
    );
    const first = Math.trunc(Number(inputs.first ?? 0));
    const last = Math.trunc(Number(inputs.last ?? 0));
    for (let i = first; i <= last; i++) {
      this.checkAbort(ctx.signal);
      this.mergeOutputs(nodeOutputs, node.id, {index: i});
      await this.followExec(
        node.id,
        'exec-body',
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        maxSteps,
        hooks
      );
    }
    await this.followExec(
      node.id,
      'exec-completed',
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      maxSteps,
      hooks
    );
  }

  private async runForEach(
    node: BlueprintNode,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    const inputs = await this.resolveInputs(
      node,
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      hooks
    );
    const array = Array.isArray(inputs.array) ? inputs.array : [];
    for (let i = 0; i < array.length; i++) {
      this.checkAbort(ctx.signal);
      this.mergeOutputs(nodeOutputs, node.id, {element: array[i], index: i});
      await this.followExec(
        node.id,
        'exec-body',
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        maxSteps,
        hooks
      );
    }
    await this.followExec(
      node.id,
      'exec-completed',
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      maxSteps,
      hooks
    );
  }

  private async runWhile(
    node: BlueprintNode,
    _def: NodeDef,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    while (true) {
      this.checkAbort(ctx.signal);
      if (state.stepCount > maxSteps) {
        throw new Error(`Max execution steps exceeded (${maxSteps})`);
      }
      const inputs = await this.resolveInputs(
        node,
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        hooks
      );
      if (!inputs.condition) break;
      await this.followExec(
        node.id,
        'exec-body',
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        maxSteps,
        hooks
      );
    }
    await this.followExec(
      node.id,
      'exec-completed',
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      maxSteps,
      hooks
    );
  }

  private async runSequence(
    node: BlueprintNode,
    def: NodeDef,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    const execPorts = def.outputs.filter(p => p.type === 'exec');
    for (const port of execPorts) {
      this.checkAbort(ctx.signal);
      await this.followExec(
        node.id,
        port.id,
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        maxSteps,
        hooks
      );
    }
  }

  /**
   * 이름으로 커스텀 이벤트를 찾아 그 자리에서 실행한다(동기 호출).
   * payload 는 런타임 변수에 잠깐 얹었다가 호출이 끝나면 되돌린다 —
   * 중첩 호출이 서로의 payload 를 덮어쓰지 않게 하기 위해서다.
   */
  private async runCall(
    node: BlueprintNode,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    const inputs = await this.resolveInputs(
      node,
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      hooks
    );
    const eventName = String(inputs.eventName ?? '').trim();
    const target = eventName
      ? nodes.find(
          n => n.data.kind === 'event/custom' && customEventName(n) === eventName
        )
      : undefined;

    if (!eventName) {
      ctx.log('', 'Call Event: no event selected');
    } else if (!target) {
      ctx.log('', `Call Event: no custom event named "${eventName}"`);
    } else {
      const previous = ctx.variables.get(EVENT_PAYLOAD_VARIABLE);
      ctx.variables.set(EVENT_PAYLOAD_VARIABLE, inputs.payload);
      try {
        await this.runFrom(
          target.id,
          nodes,
          edges,
          ctx,
          nodeOutputs,
          state,
          maxSteps,
          hooks
        );
      } finally {
        ctx.variables.set(EVENT_PAYLOAD_VARIABLE, previous);
      }
    }

    this.mergeOutputs(nodeOutputs, node.id, {exec: true});
    await this.followExec(
      node.id,
      'exec',
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      maxSteps,
      hooks
    );
  }

  private async followExec(
    sourceId: string,
    sourceHandle: string,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    maxSteps: number,
    hooks: EngineHooks
  ): Promise<void> {
    const edge = edges.find(
      e => e.source === sourceId && e.sourceHandle === sourceHandle
    );
    if (!edge) return;
    hooks.onEdgeActive?.(edge.id);
    await this.runFrom(
      edge.target,
      nodes,
      edges,
      ctx,
      nodeOutputs,
      state,
      maxSteps,
      hooks
    );
  }

  private async resolveInputs(
    node: BlueprintNode,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    hooks: EngineHooks
  ): Promise<Record<string, unknown>> {
    const def = this.getDef(node.data.kind);
    if (!def) return {};

    const result: Record<string, unknown> = {};
    for (const key of Object.keys(node.data.values)) {
      result[key] = node.data.values[key];
    }

    for (const port of def.inputs) {
      if (port.type === 'exec') continue;
      const edge = edges.find(e => e.target === node.id && e.targetHandle === port.id);
      if (edge) {
        const sourceNode = nodes.find(n => n.id === edge.source);
        const sourceDef = sourceNode ? this.getDef(sourceNode.data.kind) : undefined;
        if (!sourceNode || !sourceDef) {
          result[port.id] = node.data.values[port.id] ?? port.default;
          continue;
        }
        if (sourceDef.isPure) {
          const outs = await this.evaluatePure(
            sourceNode,
            sourceDef,
            nodes,
            edges,
            ctx,
            nodeOutputs,
            state,
            hooks
          );
          result[port.id] = outs[edge.sourceHandle ?? ''];
        } else {
          const outs = nodeOutputs.get(sourceNode.id) ?? {};
          result[port.id] = outs[edge.sourceHandle ?? ''];
        }
      } else if (result[port.id] === undefined) {
        result[port.id] = port.default;
      }
    }

    return result;
  }

  private async evaluatePure(
    node: BlueprintNode,
    def: NodeDef,
    nodes: BlueprintNode[],
    edges: BlueprintEdge[],
    ctx: ExecutionContext,
    nodeOutputs: Map<string, Record<string, unknown>>,
    state: RunState,
    hooks: EngineHooks
  ): Promise<Record<string, unknown>> {
    if (state.pureStack.has(node.id)) {
      throw new Error(`Cycle detected in pure evaluation at ${node.id}`);
    }
    state.pureStack.add(node.id);
    try {
      const inputs = await this.resolveInputs(
        node,
        nodes,
        edges,
        ctx,
        nodeOutputs,
        state,
        hooks
      );
      const outputs = await def.compute(inputs, ctx);
      this.mergeOutputs(nodeOutputs, node.id, outputs);
      return outputs;
    } finally {
      state.pureStack.delete(node.id);
    }
  }

  private mergeOutputs(
    nodeOutputs: Map<string, Record<string, unknown>>,
    nodeId: string,
    outputs: Record<string, unknown>
  ): void {
    const existing = nodeOutputs.get(nodeId) ?? {};
    nodeOutputs.set(nodeId, {...existing, ...outputs});
  }
}
