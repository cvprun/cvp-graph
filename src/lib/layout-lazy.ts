import type {LaidOutPosition, LayoutInputEdge, LayoutInputNode} from '@/lib/layout';

export type {LaidOutPosition, LayoutInputEdge, LayoutInputNode};

/**
 * 자동 정렬(elkjs, 워커에서 돈다). elkjs 의 워커를 품은 조각(약 1.4 MB)은 처음 부를 때 읽는다. 편집기 스토어의
 * `applyAutoLayout` 도 같은 조각을 늦게 읽는다.
 */
export async function layoutGraph(
  nodes: LayoutInputNode[],
  edges: LayoutInputEdge[],
  options: Record<string, string> = {}
): Promise<LaidOutPosition[]> {
  const layout = await import('@/lib/layout');
  return layout.layoutGraph(nodes, edges, options);
}
