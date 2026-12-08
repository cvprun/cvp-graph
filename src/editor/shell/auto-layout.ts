import type {GraphBody} from '@/core/document';
import type {Point} from '@/editor/canvas/geometry';
import type {Scene} from '@/editor/canvas/scene';

/**
 * 열린 그래프를 자동 정렬한 새 자리. 노드 크기는 장면(잰 크기)에서 읽고, 프레임 안에 다 든 노드는 가장 작은 그
 * 프레임과 한 덩어리로 옮긴다. 정렬 코드는 누를 때 가져온다.
 */
export async function autoLayout(
  scene: Scene,
  body: GraphBody
): Promise<Map<string, Point>> {
  const {layoutGraph} = await import('@/editor/layout');
  const frames = [...scene.nodes.values()]
    .filter(n => n.form === 'frame')
    .sort((a, b) => a.rect.width * a.rect.height - b.rect.width * b.rect.height);
  const parentOf = (id: string) => {
    const r = scene.nodes.get(id)?.rect;
    if (!r) return undefined;
    return frames.find(
      f =>
        f.id !== id &&
        f.rect.x <= r.x &&
        f.rect.y <= r.y &&
        r.x + r.width <= f.rect.x + f.rect.width &&
        r.y + r.height <= f.rect.y + f.rect.height
    )?.id;
  };
  const positions = await layoutGraph(
    body.nodes.map(n => {
      const r = scene.nodes.get(n.id)?.rect;
      const parentId = parentOf(n.id);
      return {
        id: n.id,
        width: r?.width,
        height: r?.height,
        position: n.position,
        ...(parentId ? {parentId} : {}),
      };
    }),
    body.edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      exec: e.portType === 'exec',
    }))
  );
  return new Map(positions.map(p => [p.id, p.position]));
}
