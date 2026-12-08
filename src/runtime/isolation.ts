import {calledFunctionId, FUNCTION_CALL} from '@/core/functions';
import type {NodeDef} from '@/core/schema';
import type {FunctionModel} from '@/runtime/interpreter';

/**
 * 함수를 작업자 스레드로 보낼 수 있는가(docs/guides/document-format.md 의 "병렬"). 함수와 그것이 부르는 함수가 모두
 * 아래를 지켜야 한다.
 *
 * - 그래프 변수를 쓰지 않는다(지역 변수는 된다)
 * - 실행 위치가 `frontend` · `backend` 인 노드, 호스트 기능(`requires`)을 쓰는 노드, 이벤트 노드가 없다
 */
export type IsolationReason =
  'unknown-function' | 'graph-variable' | 'runtime' | 'host' | 'event' | 'unknown-node';

export type Isolation =
  | {ok: true; functionIds: string[]}
  | {ok: false; reason: IsolationReason; functionId: string; nodeId?: string};

/** 그래프 변수를 읽고 쓰는 노드. `values.variableId` 로 변수를 고른다. */
const VARIABLE_PREFIX = 'var/';
const PARALLEL_MAP = 'parallel/map';

export function isolationOf(
  functionId: string,
  functions: ReadonlyMap<string, FunctionModel>,
  def: (
    kind: string,
    functionId: string,
    node: FunctionModel['nodes'][number]
  ) => NodeDef | undefined
): Isolation {
  const seen = new Set<string>();
  const queue = [functionId];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const model = functions.get(id);
    if (!model) return {ok: false, reason: 'unknown-function', functionId: id};
    const locals = new Set(model.fn.variables.map(v => v.id));
    for (const node of model.nodes) {
      const kind = node.data.kind;
      const found = (reason: IsolationReason): Isolation => ({
        ok: false,
        reason,
        functionId: id,
        nodeId: node.id,
      });
      if (kind === FUNCTION_CALL || kind === PARALLEL_MAP) {
        queue.push(calledFunctionId(node));
      }
      const nodeDef = def(kind, id, node);
      if (!nodeDef) return found('unknown-node');
      if (kind.startsWith(VARIABLE_PREFIX)) {
        const variableId = node.data.values.variableId;
        if (typeof variableId !== 'string' || !locals.has(variableId)) {
          return found('graph-variable');
        }
      }
      if (nodeDef.runtime === 'frontend' || nodeDef.runtime === 'backend') {
        return found('runtime');
      }
      if (nodeDef.requires && nodeDef.requires.length > 0) return found('host');
      if (nodeDef.isEvent || kind === 'event/call') return found('event');
    }
  }
  return {ok: true, functionIds: [...seen]};
}
