import ELK, {type ELK as ELKType, type ElkNode} from 'elkjs/lib/elk-api';
import ElkWorker from 'elkjs/lib/elk-worker.min.js?worker';

/**
 * 레이아웃이 실제로 읽는 것만 요구한다. Blueprint 노드도, 워크플로우 노드도
 * 이 모양을 만족하므로 elk 워커를 한 인스턴스로 공유할 수 있다 —
 * 두 벌을 두면 워커가 둘 실행된다.
 */
export interface LayoutInputNode {
  id: string;
  width?: number;
  height?: number;
}

export interface LayoutInputEdge {
  id: string;
  source: string;
  target: string;
}

const DEFAULT_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.layered.spacing.nodeNodeBetweenLayers': '80',
  'elk.spacing.nodeNode': '40',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
};

let cachedElk: ELKType | null = null;
function getElk(): ELKType {
  if (cachedElk) return cachedElk;
  cachedElk = new ELK({
    workerFactory: () => new ElkWorker(),
  });
  return cachedElk;
}

export interface LaidOutPosition {
  id: string;
  position: {x: number; y: number};
}

export async function layoutGraph(
  nodes: LayoutInputNode[],
  edges: LayoutInputEdge[],
  options: Record<string, string> = {}
): Promise<LaidOutPosition[]> {
  if (nodes.length === 0) return [];

  const elkGraph: ElkNode = {
    id: 'root',
    layoutOptions: {...DEFAULT_OPTIONS, ...options},
    children: nodes.map(n => ({
      id: n.id,
      width: n.width ?? 180,
      height: n.height ?? 100,
    })),
    edges: edges.map(e => ({
      id: e.id,
      sources: [e.source],
      targets: [e.target],
    })),
  };

  const laid = await getElk().layout(elkGraph);
  const positions: LaidOutPosition[] = [];
  for (const child of laid.children ?? []) {
    if (typeof child.x === 'number' && typeof child.y === 'number') {
      positions.push({id: child.id, position: {x: child.x, y: child.y}});
    }
  }
  return positions;
}
