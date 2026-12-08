import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import {temporal} from 'zundo';
import {create} from 'zustand';

import {findDefaultEntries, GraphEngine, type FunctionModel} from '@/runtime/engine';
import {findConversion} from '@/nodes/cast';
import {getActiveRegistry, getNodeDef} from '@/nodes/registry';
import type {RuntimeHost} from '@/core/host';
import {portTypeToEdgeType, shapeToNodeType, type PortType} from '@/core/schema';
import {isValidConnection} from '@/core/validation';
import type {
  BlueprintEdge,
  BlueprintNode,
  BlueprintNodeData,
  ExecutionLogEntry,
  GraphVariable,
} from '@/types/graph';

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

interface GraphClipboard {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
}

interface GraphEditorState {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  variables: GraphVariable[];
  clipboard: GraphClipboard | null;

  isExecuting: boolean;
  /** 실행 중인 노드(id → 겹쳐 실행 중인 수). 병렬 가지가 있으면 여럿이다. */
  executingNodes: Readonly<Record<string, number>>;
  activeExecEdgeIds: string[];
  executionLog: ExecutionLogEntry[];
  runtimeOutputs: Record<string, Record<string, unknown>>;
  executionError: string | null;

  onNodesChange: (changes: NodeChange<BlueprintNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<BlueprintEdge>[]) => void;
  onConnect: (connection: Connection) => void;

  addNode: (
    kind: string,
    position: {x: number; y: number},
    values?: Record<string, unknown>
  ) => void;
  removeNodes: (ids: string[]) => void;
  removeEdges: (ids: string[]) => void;
  updateNodeData: (id: string, patch: Partial<BlueprintNodeData>) => void;

  addVariable: (variable: Omit<GraphVariable, 'id'>) => void;
  updateVariable: (id: string, changes: Partial<GraphVariable>) => void;
  removeVariable: (id: string) => void;

  selectAll: () => void;
  deselectAll: () => void;
  deleteSelection: () => void;
  copySelection: () => void;
  pasteClipboard: (offset?: {x: number; y: number}) => void;
  duplicateSelection: () => void;
  wrapSelectionInComment: () => void;

  executeGraph: (entryNodeId?: string) => Promise<void>;
  stopExecution: () => void;
  clearExecutionLog: () => void;

  hydrate: (state: {
    nodes: BlueprintNode[];
    edges: BlueprintEdge[];
    variables: GraphVariable[];
  }) => void;

  applyAutoLayout: () => Promise<void>;

  reset: () => void;
}

let executionController: AbortController | null = null;

/** 실행에 쓰는 호스트. `GraphEditor` 의 `host` prop 이 바꾼다(편집기는 한 페이지에 하나다). */
let editorHost: RuntimeHost = {};
export function setEditorHost(host: RuntimeHost | undefined): void {
  editorHost = host ?? {};
}

/** 실행이 부를 수 있는 함수. 문서를 읽을 때 `GraphEditor` 가 정한다(지금의 편집기는 함수를 고치지 않는다). */
let editorFunctions: readonly FunctionModel[] = [];
export function setEditorFunctions(functions: readonly FunctionModel[]): void {
  editorFunctions = functions;
}
const activeEdgeTimers = new Map<string, ReturnType<typeof setTimeout>>();
const EDGE_ACTIVE_MS = 500;

const initialNodes: BlueprintNode[] = [
  {
    id: 'on-start',
    type: shapeToNodeType(getNodeDef('event/on-start')?.shape),
    position: {x: 80, y: 120},
    data: {kind: 'event/on-start', values: {}},
  },
];

/**
 * 주석 프레임 안에 통째로 든 노드 → 그 프레임. 자동 정렬이 프레임과 안의 노드를 한 덩어리로 옮긴다. 여러 프레임에
 * 들면 가장 작은 프레임이다.
 */
function frameParents(
  sized: {
    id: string;
    width?: number;
    height?: number;
    position: {x: number; y: number};
  }[],
  nodes: BlueprintNode[]
): Map<string, string> {
  const box = (n: (typeof sized)[number]) => ({
    x1: n.position.x,
    y1: n.position.y,
    x2: n.position.x + (n.width ?? 0),
    y2: n.position.y + (n.height ?? 0),
  });
  const frames = sized
    .filter(
      (_, i) =>
        nodes[i].data.kind === 'util/comment' && sized[i].width && sized[i].height
    )
    .map(n => ({id: n.id, ...box(n), area: (n.width ?? 0) * (n.height ?? 0)}))
    .sort((a, b) => a.area - b.area);
  const parents = new Map<string, string>();
  for (const node of sized) {
    const b = box(node);
    const frame = frames.find(
      f =>
        f.id !== node.id && f.x1 <= b.x1 && f.y1 <= b.y1 && b.x2 <= f.x2 && b.y2 <= f.y2
    );
    if (frame) parents.set(node.id, frame.id);
  }
  return parents;
}

function isSelectionOnlyChange(changes: NodeChange<BlueprintNode>[]): boolean {
  return (
    changes.length > 0 &&
    changes.every(c => c.type === 'select' || c.type === 'dimensions')
  );
}

export const useGraphEditor = create<GraphEditorState>()(
  temporal(
    (set, get) => ({
      nodes: initialNodes,
      edges: [],
      variables: [],
      clipboard: null,

      isExecuting: false,
      executingNodes: {},
      activeExecEdgeIds: [],
      executionLog: [],
      runtimeOutputs: {},
      executionError: null,

      onNodesChange: changes => {
        const temp = useGraphEditor.temporal.getState();
        const skipHistory = isSelectionOnlyChange(changes);
        if (skipHistory) temp.pause();
        set({nodes: applyNodeChanges(changes, get().nodes)});
        if (skipHistory) temp.resume();
      },

      onEdgesChange: changes => {
        const temp = useGraphEditor.temporal.getState();
        const skipHistory = changes.every(c => c.type === 'select');
        if (skipHistory) temp.pause();
        set({edges: applyEdgeChanges(changes, get().edges)});
        if (skipHistory) temp.resume();
      },

      onConnect: connection => {
        const {nodes, edges} = get();
        if (!isValidConnection(connection, {nodes, edges, getNodeDef})) return;

        const sourceNode = nodes.find(n => n.id === connection.source);
        const targetNode = nodes.find(n => n.id === connection.target);
        const sourceDef = sourceNode ? getNodeDef(sourceNode.data.kind) : undefined;
        const targetDef = targetNode ? getNodeDef(targetNode.data.kind) : undefined;
        const sourcePort = sourceDef?.outputs.find(
          p => p.id === connection.sourceHandle
        );
        const targetPort = targetDef?.inputs.find(
          p => p.id === connection.targetHandle
        );
        const sourceType: PortType = sourcePort?.type ?? 'any';
        const targetType: PortType = targetPort?.type ?? 'any';

        const castKind = findConversion(sourceType, targetType);
        const castDef = castKind ? getNodeDef(castKind) : undefined;
        if (castDef && sourceNode && targetNode) {
          const midX = (sourceNode.position.x + targetNode.position.x) / 2;
          const midY = (sourceNode.position.y + targetNode.position.y) / 2;
          const castNodeObj: BlueprintNode = {
            id: newId('n'),
            type: shapeToNodeType(castDef.shape),
            position: {x: midX, y: midY},
            data: {kind: castDef.kind, values: {}},
          };
          const sourceEdge: BlueprintEdge = {
            id: newId('e'),
            source: connection.source!,
            sourceHandle: connection.sourceHandle ?? undefined,
            target: castNodeObj.id,
            targetHandle: castDef.inputs[0].id,
            type: portTypeToEdgeType(sourceType),
            data: {portType: sourceType},
          };
          const targetEdge: BlueprintEdge = {
            id: newId('e'),
            source: castNodeObj.id,
            sourceHandle: castDef.outputs[0].id,
            target: connection.target!,
            targetHandle: connection.targetHandle ?? undefined,
            type: portTypeToEdgeType(targetType),
            data: {portType: targetType},
          };
          set({
            nodes: [...nodes, castNodeObj],
            edges: [...edges, sourceEdge, targetEdge],
          });
          return;
        }

        const edge: BlueprintEdge = {
          id: newId('e'),
          source: connection.source!,
          target: connection.target!,
          sourceHandle: connection.sourceHandle ?? undefined,
          targetHandle: connection.targetHandle ?? undefined,
          type: portTypeToEdgeType(sourceType),
          data: {portType: sourceType},
        };
        set({edges: addEdge(edge, get().edges)});
      },

      addNode: (kind, position, values) => {
        const def = getNodeDef(kind);
        if (!def) return;
        const baseData: BlueprintNode['data'] = {
          kind,
          values: values ? {...values} : {},
        };
        const node: BlueprintNode = {
          id: newId('n'),
          type: shapeToNodeType(def.shape),
          position,
          data: baseData,
          ...(def.shape === 'comment'
            ? {width: 220, height: 140, style: {width: 220, height: 140}}
            : {}),
        };
        set({nodes: [...get().nodes, node]});
      },

      removeNodes: ids => {
        const idSet = new Set(ids);
        set({
          nodes: get().nodes.filter(n => !idSet.has(n.id)),
          edges: get().edges.filter(e => !idSet.has(e.source) && !idSet.has(e.target)),
        });
      },

      removeEdges: ids => {
        const idSet = new Set(ids);
        set({edges: get().edges.filter(e => !idSet.has(e.id))});
      },

      updateNodeData: (id, patch) => {
        set({
          nodes: get().nodes.map(n =>
            n.id === id ? {...n, data: {...n.data, ...patch}} : n
          ),
        });
      },

      addVariable: variable => {
        const next: GraphVariable = {...variable, id: newId('v')};
        set({variables: [...get().variables, next]});
      },

      updateVariable: (id, changes) => {
        set({
          variables: get().variables.map(v => (v.id === id ? {...v, ...changes} : v)),
        });
      },

      removeVariable: id => {
        set({variables: get().variables.filter(v => v.id !== id)});
      },

      selectAll: () => {
        const temp = useGraphEditor.temporal.getState();
        temp.pause();
        set({
          nodes: get().nodes.map(n => ({...n, selected: true})),
          edges: get().edges.map(e => ({...e, selected: true})),
        });
        temp.resume();
      },

      deselectAll: () => {
        const temp = useGraphEditor.temporal.getState();
        temp.pause();
        set({
          nodes: get().nodes.map(n => (n.selected ? {...n, selected: false} : n)),
          edges: get().edges.map(e => (e.selected ? {...e, selected: false} : e)),
        });
        temp.resume();
      },

      deleteSelection: () => {
        const {nodes, edges} = get();
        const selectedNodeIds = new Set(nodes.filter(n => n.selected).map(n => n.id));
        const selectedEdgeIds = new Set(edges.filter(e => e.selected).map(e => e.id));
        if (selectedNodeIds.size === 0 && selectedEdgeIds.size === 0) return;
        set({
          nodes: nodes.filter(n => !selectedNodeIds.has(n.id)),
          edges: edges.filter(
            e =>
              !selectedEdgeIds.has(e.id) &&
              !selectedNodeIds.has(e.source) &&
              !selectedNodeIds.has(e.target)
          ),
        });
      },

      copySelection: () => {
        const {nodes, edges} = get();
        const selectedNodes = nodes.filter(n => n.selected);
        if (selectedNodes.length === 0) {
          set({clipboard: null});
          return;
        }
        const selectedIds = new Set(selectedNodes.map(n => n.id));
        const selectedEdges = edges.filter(
          e => selectedIds.has(e.source) && selectedIds.has(e.target)
        );
        const temp = useGraphEditor.temporal.getState();
        temp.pause();
        set({
          clipboard: {
            nodes: selectedNodes.map(n => ({...n, selected: false})),
            edges: selectedEdges.map(e => ({...e, selected: false})),
          },
        });
        temp.resume();
      },

      pasteClipboard: (offset = {x: 40, y: 40}) => {
        const {clipboard, nodes, edges} = get();
        if (!clipboard || clipboard.nodes.length === 0) return;
        const idMap = new Map<string, string>();
        const newNodes: BlueprintNode[] = clipboard.nodes.map(n => {
          const id = newId('n');
          idMap.set(n.id, id);
          return {
            ...n,
            id,
            position: {x: n.position.x + offset.x, y: n.position.y + offset.y},
            selected: true,
          };
        });
        const newEdges: BlueprintEdge[] = clipboard.edges.map(e => ({
          ...e,
          id: newId('e'),
          source: idMap.get(e.source) ?? e.source,
          target: idMap.get(e.target) ?? e.target,
          selected: false,
        }));
        set({
          nodes: [
            ...nodes.map(n => (n.selected ? {...n, selected: false} : n)),
            ...newNodes,
          ],
          edges: [...edges, ...newEdges],
        });
      },

      duplicateSelection: () => {
        const {nodes, edges} = get();
        const selectedNodes = nodes.filter(n => n.selected);
        if (selectedNodes.length === 0) return;
        const selectedIds = new Set(selectedNodes.map(n => n.id));
        const selectedEdges = edges.filter(
          e => selectedIds.has(e.source) && selectedIds.has(e.target)
        );
        const idMap = new Map<string, string>();
        const newNodes: BlueprintNode[] = selectedNodes.map(n => {
          const id = newId('n');
          idMap.set(n.id, id);
          return {
            ...n,
            id,
            position: {x: n.position.x + 40, y: n.position.y + 40},
            selected: true,
          };
        });
        const newEdges: BlueprintEdge[] = selectedEdges.map(e => ({
          ...e,
          id: newId('e'),
          source: idMap.get(e.source) ?? e.source,
          target: idMap.get(e.target) ?? e.target,
          selected: false,
        }));
        set({
          nodes: [
            ...nodes.map(n => (n.selected ? {...n, selected: false} : n)),
            ...newNodes,
          ],
          edges: [...edges, ...newEdges],
        });
      },

      wrapSelectionInComment: () => {
        const {nodes} = get();
        const selected = nodes.filter(n => n.selected);
        if (selected.length === 0) return;
        const def = getNodeDef('util/comment');
        if (!def) return;

        const PAD = 32;
        const MIN_W = 160;
        const MIN_H = 120;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const n of selected) {
          const w = n.width ?? n.measured?.width ?? 180;
          const h = n.height ?? n.measured?.height ?? 100;
          minX = Math.min(minX, n.position.x);
          minY = Math.min(minY, n.position.y);
          maxX = Math.max(maxX, n.position.x + w);
          maxY = Math.max(maxY, n.position.y + h);
        }
        const x = minX - PAD;
        const y = minY - PAD;
        const width = Math.max(maxX - minX + PAD * 2, MIN_W);
        const height = Math.max(maxY - minY + PAD * 2, MIN_H);

        const comment: BlueprintNode = {
          id: newId('n'),
          type: shapeToNodeType(def.shape),
          position: {x, y},
          width,
          height,
          style: {width, height},
          zIndex: -1,
          selected: true,
          data: {kind: 'util/comment', values: {}},
        };
        set({
          nodes: [
            comment,
            ...nodes.map(n => (n.selected ? {...n, selected: false} : n)),
          ],
        });
      },

      executeGraph: async entryNodeId => {
        if (get().isExecuting) return;
        const temp = useGraphEditor.temporal.getState();
        temp.pause();

        const {nodes, edges, variables} = get();
        // 진입점을 고르지 않으면 On Start 를 모두 순서대로 실행한다.
        const entryIds = entryNodeId
          ? [entryNodeId]
          : findDefaultEntries(nodes).map(n => n.id);
        if (entryIds.length === 0) {
          set({executionError: 'No On Start node to run'});
          temp.resume();
          return;
        }

        executionController = new AbortController();
        const runtimeOutputs: Record<string, Record<string, unknown>> = {};

        set({
          isExecuting: true,
          executionLog: [],
          executingNodes: {},
          activeExecEdgeIds: [],
          runtimeOutputs: {},
          executionError: null,
        });

        const engine = new GraphEngine(getActiveRegistry(), editorHost);
        const result = await engine.execute(
          nodes,
          edges,
          variables,
          entryIds,
          {
            signal: executionController.signal,
            onLog: entry => set({executionLog: [...get().executionLog, entry]}),
            onNodeStart: id => {
              const executing = get().executingNodes;
              set({executingNodes: {...executing, [id]: (executing[id] ?? 0) + 1}});
            },
            onNodeEnd: id => {
              const {[id]: count = 0, ...rest} = get().executingNodes;
              set({executingNodes: count > 1 ? {...rest, [id]: count - 1} : rest});
            },
            onEdgeActive: id => {
              const existing = activeEdgeTimers.get(id);
              if (existing) clearTimeout(existing);
              set({activeExecEdgeIds: [...new Set([...get().activeExecEdgeIds, id])]});
              const timer = setTimeout(() => {
                set({
                  activeExecEdgeIds: get().activeExecEdgeIds.filter(x => x !== id),
                });
                activeEdgeTimers.delete(id);
              }, EDGE_ACTIVE_MS);
              activeEdgeTimers.set(id, timer);
            },
          },
          editorFunctions
        );

        for (const [nodeId, outputs] of result.nodeOutputs) {
          runtimeOutputs[nodeId] = outputs;
        }

        set({
          isExecuting: false,
          executingNodes: {},
          runtimeOutputs,
          executionError: result.error?.message ?? null,
        });
        executionController = null;
        temp.resume();
      },

      stopExecution: () => {
        executionController?.abort();
      },

      clearExecutionLog: () => {
        set({executionLog: [], executionError: null});
      },

      applyAutoLayout: async () => {
        const {nodes, edges} = get();
        if (nodes.length === 0) return;
        const {layoutGraph} = await import('@/editor/layout');
        // xyflow 12 는 잰 크기를 `measured` 에 둔다(`width` · `height` 는 사용자가 정한 크기다). 잰 크기를 넘겨야
        // 노드가 겹치지 않는다(docs/guides/origin.md).
        const sized = nodes.map(n => ({
          id: n.id,
          width: n.measured?.width ?? n.width,
          height: n.measured?.height ?? n.height,
          position: n.position,
        }));
        const parents = frameParents(sized, nodes);
        const positions = await layoutGraph(
          sized.map(n => (parents.has(n.id) ? {...n, parentId: parents.get(n.id)} : n)),
          edges.map(e => ({
            id: e.id,
            source: e.source,
            target: e.target,
            exec: e.data?.portType === 'exec',
          }))
        );
        const positionById = new Map(positions.map(p => [p.id, p.position]));
        set({
          nodes: get().nodes.map(n => {
            const next = positionById.get(n.id);
            return next ? {...n, position: next} : n;
          }),
        });
      },

      hydrate: ({nodes, edges, variables}) => {
        set({
          nodes,
          edges,
          variables,
          clipboard: null,
          executionLog: [],
          runtimeOutputs: {},
          executionError: null,
          executingNodes: {},
          activeExecEdgeIds: [],
          isExecuting: false,
        });
        useGraphEditor.temporal.getState().clear();
      },

      reset: () => {
        set({
          nodes: initialNodes,
          edges: [],
          variables: [],
          clipboard: null,
          executionLog: [],
          runtimeOutputs: {},
          executionError: null,
          executingNodes: {},
          activeExecEdgeIds: [],
          isExecuting: false,
        });
        useGraphEditor.temporal.getState().clear();
      },
    }),
    {
      partialize: state => ({
        nodes: state.nodes,
        edges: state.edges,
        variables: state.variables,
      }),
      limit: 100,
    }
  )
);
