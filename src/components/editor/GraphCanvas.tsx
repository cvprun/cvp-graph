import {
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useState,
} from 'react';

import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type EdgeTypes,
  type FinalConnectionState,
  type IsValidConnection,
  type NodeTypes,
  type OnConnectEnd,
} from '@xyflow/react';
import {useShallow} from 'zustand/react/shallow';

import {useGraphReadOnly} from '@/components/read-only';
import DataEdge from '@/components/edges/DataEdge';
import ExecEdge from '@/components/edges/ExecEdge';
import ContextMenu, {type ContextMenuState} from '@/components/editor/ContextMenu';
import BlueprintNode from '@/components/nodes/BlueprintNode';
import CommentNode from '@/components/nodes/CommentNode';
import EventNode from '@/components/nodes/EventNode';
import PureNode from '@/components/nodes/PureNode';
import RerouteNode from '@/components/nodes/RerouteNode';
import {useGraphHotkeys} from '@/hooks/useGraphHotkeys';
import {
  acceptsCanvasDrag,
  buildAutoConnection,
  readCanvasDropPayload,
  type PendingPinDrop,
} from '@/lib/canvas-dnd';
import {getNodeDef} from '@/nodes/registry';
import {isValidConnection} from '@/core/validation';
import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintEdge as BlueprintEdgeT} from '@/types/graph';

// xyflow 의 CSS 는 라이브러리의 CSS(`src/styles/index.css`)가 가져온다. JS 가 CSS 를 가져오면 라이브러리 빌드의
// `style.css` 에 들지 않는다(docs/guides/api.md 의 "CSS").

const nodeTypes: NodeTypes = {
  blueprint: BlueprintNode,
  event: EventNode,
  pure: PureNode,
  comment: CommentNode,
  reroute: RerouteNode,
};
const edgeTypes: EdgeTypes = {data: DataEdge, exec: ExecEdge};
const defaultEdgeOptions = {type: 'data'};
const VISIBLE_ONLY_THRESHOLD = 200;

/** xyflow 의 색 모드. `system` 이면 xyflow 가 OS 설정을 따른다. */
export type GraphColorMode = 'light' | 'dark' | 'system';

export interface GraphCanvasProps {
  /** 캔버스(xyflow)의 색 모드. 기본 `system`. host 의 테마를 넘긴다. */
  colorMode?: GraphColorMode;
}

interface PendingConnection extends PendingPinDrop {
  dropPosition: {x: number; y: number};
}

function GraphCanvasInner({colorMode = 'system'}: GraphCanvasProps) {
  // 읽기 전용이면 노드를 옮기거나 잇거나 지우거나 더하지 못한다. 고르기 · 확대 · 실행은 된다.
  const readOnly = useGraphReadOnly();
  useGraphHotkeys({readOnly});
  const {screenToFlowPosition} = useReactFlow();

  const {nodes, edges, onNodesChange, onEdgesChange, onConnect} = useGraphEditor(
    useShallow(s => ({
      nodes: s.nodes,
      edges: s.edges,
      onNodesChange: s.onNodesChange,
      onEdgesChange: s.onEdgesChange,
      onConnect: s.onConnect,
    }))
  );

  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [pending, setPending] = useState<PendingConnection | null>(null);

  const handleIsValid = useCallback<IsValidConnection<BlueprintEdgeT>>(
    (connection: Connection | BlueprintEdgeT) => {
      return isValidConnection(connection as Connection, {
        nodes: useGraphEditor.getState().nodes,
        edges: useGraphEditor.getState().edges,
        getNodeDef,
      });
    },
    []
  );

  const handleDragOver = useCallback((event: ReactDragEvent) => {
    if (acceptsCanvasDrag(event.dataTransfer.types)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    }
  }, []);

  const handleDrop = useCallback(
    (event: ReactDragEvent) => {
      const payload = readCanvasDropPayload(event.dataTransfer);
      if (!payload || readOnly) return;
      event.preventDefault();
      const position = screenToFlowPosition({x: event.clientX, y: event.clientY});
      if (payload.type === 'variable') {
        useGraphEditor
          .getState()
          .addNode('var/get', position, {variableId: payload.variableId});
        return;
      }
      useGraphEditor.getState().addNode(payload.kind, position);
    },
    [readOnly, screenToFlowPosition]
  );

  const handlePaneContextMenu = useCallback(
    (event: ReactMouseEvent | MouseEvent) => {
      event.preventDefault();
      if (readOnly) return;
      const native = event as MouseEvent;
      setPending(null);
      setMenu({position: {x: native.clientX, y: native.clientY}});
    },
    [readOnly]
  );

  const handleConnectEnd = useCallback<OnConnectEnd>(
    (event, connectionState: FinalConnectionState) => {
      if (connectionState.isValid || readOnly) return;
      const fromNode = connectionState.fromNode;
      const fromHandle = connectionState.fromHandle;
      if (!fromNode || !fromHandle?.id) return;
      const fromKind = (fromNode.data as {kind?: string}).kind;
      if (!fromKind) return;
      const def = getNodeDef(fromKind);
      if (!def) return;
      const ports = fromHandle.type === 'source' ? def.outputs : def.inputs;
      const port = ports.find(p => p.id === fromHandle.id);
      if (!port) return;

      const {clientX, clientY} =
        'touches' in event ? event.changedTouches[0] : (event as MouseEvent);

      const dropPosition = screenToFlowPosition({x: clientX, y: clientY});

      setPending({
        fromNodeId: fromNode.id,
        fromHandleId: fromHandle.id,
        fromHandleType: fromHandle.type,
        portType: port.type,
        dropPosition,
      });
      setMenu({
        position: {x: clientX, y: clientY},
        filter: {
          portType: port.type,
          direction: fromHandle.type,
        },
      });
    },
    [readOnly, screenToFlowPosition]
  );

  const handleMenuSelect = useCallback(
    (kind: string) => {
      const def = getNodeDef(kind);
      if (!def) {
        setMenu(null);
        setPending(null);
        return;
      }

      const state = useGraphEditor.getState();

      if (pending) {
        state.addNode(kind, pending.dropPosition);
        const nextNodes = useGraphEditor.getState().nodes;
        const newNode = nextNodes[nextNodes.length - 1];
        if (newNode) {
          const connection = buildAutoConnection(pending, newNode.id, def);
          if (connection) state.onConnect(connection);
        }
      } else {
        const position = screenToFlowPosition({
          x: menu?.position.x ?? 200,
          y: menu?.position.y ?? 200,
        });
        state.addNode(kind, position);
      }

      setMenu(null);
      setPending(null);
    },
    [menu, pending, screenToFlowPosition]
  );

  const handleMenuClose = useCallback(() => {
    setMenu(null);
    setPending(null);
  }, []);

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectEnd={handleConnectEnd}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onPaneClick={handleMenuClose}
        onPaneContextMenu={handlePaneContextMenu}
        isValidConnection={handleIsValid}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        onlyRenderVisibleElements={nodes.length >= VISIBLE_ONLY_THRESHOLD}
        colorMode={colorMode}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        edgesReconnectable={!readOnly}
        deleteKeyCode={readOnly ? null : undefined}
        // xyflow 의 표시(attribution)는 숨기지 않는다. 숨기기는 React Flow Pro 구독자에게만 허락된다
        // (원본은 숨겼다, docs/guides/origin.md).
        fitView
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
      <ContextMenu state={menu} onSelect={handleMenuSelect} onClose={handleMenuClose} />
    </div>
  );
}

export default function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
