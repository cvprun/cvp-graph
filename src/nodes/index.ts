import {arrayNodes} from '@/nodes/array';
import {castNodes} from '@/nodes/cast';
import {comparisonNodes} from '@/nodes/comparison';
import {debugNodes} from '@/nodes/debug';
import {attachEmit, JS_EMIT} from '@/nodes/emit-js';
import {PY_EMIT} from '@/nodes/emit-python';
import {eventNodes} from '@/nodes/events';
import {flowControlNodes} from '@/nodes/flow-control';
import {functionNodes} from '@/nodes/functions';
import {logicNodes} from '@/nodes/logic';
import {mathNodes} from '@/nodes/math';
import {networkNodes} from '@/nodes/network';
import {parallelNodes} from '@/nodes/parallel';
import {objectNodes} from '@/nodes/object';
import {stringNodes} from '@/nodes/string';
import {utilNodes} from '@/nodes/util';
import {variableNodes} from '@/nodes/variables';

import type {NodeDef} from '@/core/schema';

/** 기본 노드. 커스텀 노드와 함께 넘길 때 `[...baseNodes, myNode]` 로 쓴다. */
export const baseNodes: readonly NodeDef[] = [
  ...eventNodes,
  ...flowControlNodes,
  ...variableNodes,
  ...functionNodes,
  ...mathNodes,
  ...comparisonNodes,
  ...logicNodes,
  ...stringNodes,
  ...arrayNodes,
  ...objectNodes,
  ...castNodes,
  ...debugNodes,
  ...networkNodes,
  ...parallelNodes,
  ...utilNodes,
];

attachEmit(baseNodes, 'js', JS_EMIT);
attachEmit(baseNodes, 'python', PY_EMIT);

/** `baseNodes` 의 옛 이름. */
export const allNodeDefs: NodeDef[] = [...baseNodes];
