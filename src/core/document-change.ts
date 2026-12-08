import type {GraphVariable} from '@/core/document';
import type {GraphEdge, GraphNode} from '@/core/graph';

/**
 * 편집기 상태의 변화가 저장할 문서를 바꾸는가. xyflow 는 노드 크기를 잴 때(`dimensions`) · 고를 때(`select`)도
 * 노드 배열을 새로 만든다. 그것을 편집으로 세면 그래프를 열기만 해도 "저장되지 않은 변경 사항" 이 되고 자동
 * 저장이 걸린다. 그래서 직렬화(`serializeGraph`)에 들어가는 값 — 노드의 id · 종류 · data · 위치 · 크기 · 부모,
 * 연결선의 양 끝 · 핸들 · data, 변수 — 만 견준다. 드래그 중의 위치 변화는 편집이다.
 */
export interface EditorDocument {
  nodes: GraphNode[];
  edges: GraphEdge[];
  variables: GraphVariable[];
}

function nodeChanged(a: GraphNode, b: GraphNode): boolean {
  return (
    a.id !== b.id ||
    a.type !== b.type ||
    a.data !== b.data ||
    a.position.x !== b.position.x ||
    a.position.y !== b.position.y ||
    a.width !== b.width ||
    a.height !== b.height ||
    a.parentId !== b.parentId
  );
}

function edgeChanged(a: GraphEdge, b: GraphEdge): boolean {
  return (
    a.id !== b.id ||
    a.source !== b.source ||
    a.target !== b.target ||
    a.sourceHandle !== b.sourceHandle ||
    a.targetHandle !== b.targetHandle ||
    a.data !== b.data
  );
}

function listChanged<T>(
  prev: readonly T[],
  next: readonly T[],
  changed: (a: T, b: T) => boolean
): boolean {
  if (prev === next) {
    return false;
  }
  if (prev.length !== next.length) {
    return true;
  }
  return next.some((item, index) => item !== prev[index] && changed(prev[index], item));
}

export function hasDocumentChange(prev: EditorDocument, next: EditorDocument): boolean {
  return (
    prev.variables !== next.variables ||
    listChanged(prev.nodes, next.nodes, nodeChanged) ||
    listChanged(prev.edges, next.edges, edgeChanged)
  );
}
