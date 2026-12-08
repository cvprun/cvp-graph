import {useMemo} from 'react';

import type {GraphDocument, GraphDocumentV1} from '@/core/document';
import {MAIN_GRAPH_ID} from '@/core/document';
import {createDefResolver} from '@/core/functions';
import {resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import type {NodeDef} from '@/core/schema';
import {normalizeDocument} from '@/core/serialization';
import GraphCanvasNext from '@/editor/canvas/GraphCanvasNext';
import {buildScene} from '@/editor/canvas/scene';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {baseNodes} from '@/nodes';
import {cn} from '@/ui/cn';

/**
 * 새 편집기(만드는 중, docs/plans/blueprint-editor.md). 지금은 문서를 읽기 전용으로 그린다. phase 22 에서
 * `GraphEditor` 를 이것으로 바꾸고 이 이름은 지운다.
 */
export interface GraphEditorNextProps {
  /** 그래프를 가리키는 키. 바뀌면 문서를 다시 읽는다. */
  graphKey: string;
  initialDocument: GraphDocument | GraphDocumentV1;
  /** 그릴 그래프. 기본 `main`. */
  graphId?: string;
  nodes?: readonly NodeDef[];
  className?: string;
}

export default function GraphEditorNext({
  graphKey,
  initialDocument,
  graphId = MAIN_GRAPH_ID,
  nodes = baseNodes,
  className,
}: GraphEditorNextProps) {
  const {t} = useGraphI18n();
  // graphKey 가 같으면 처음 문서를 다시 읽지 않는다(GraphEditor 와 같다).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const document = useMemo(() => normalizeDocument(initialDocument), [graphKey]);
  const {scene, viewport} = useMemo(() => {
    const byKind = new Map(nodes.map(def => [def.kind, def]));
    const resolver = createDefResolver(kind => byKind.get(kind), document.functions);
    const graph = document.graphs.find(g => g.id === graphId) ?? {
      id: graphId,
      nodes: [],
      edges: [],
      viewport: {x: 0, y: 0, zoom: 1},
    };
    const fn = document.functions.find(f => f.graph === graphId);
    const scene = buildScene(graph, resolver, {
      functionId: fn?.id,
      variables: document.variables,
      nodeLabel: def => resolveNodeLabel(def, t),
      portLabel: port => resolvePortLabel(port, t),
    });
    return {scene, viewport: graph.viewport};
  }, [document, graphId, nodes, t]);
  const fresh = viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1;
  return (
    <div
      className={cn('h-full w-full bg-background', className)}
      data-graph-key={graphKey}
    >
      <GraphCanvasNext
        key={`${graphKey}:${graphId}`}
        scene={scene}
        initialViewport={fresh ? undefined : viewport}
        panOnDrag
      />
    </div>
  );
}
