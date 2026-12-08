import {arrayNodes} from '@/nodes/array';
import {castNodes} from '@/nodes/cast';
import {comparisonNodes} from '@/nodes/comparison';
import {debugNodes} from '@/nodes/debug';
import {eventNodes} from '@/nodes/events';
import {flowControlNodes} from '@/nodes/flow-control';
import {logicNodes} from '@/nodes/logic';
import {mathNodes} from '@/nodes/math';
import {stringNodes} from '@/nodes/string';
import {utilNodes} from '@/nodes/util';
import {variableNodes} from '@/nodes/variables';

import type {NodeDef} from '@/core/schema';

export const allNodeDefs: NodeDef[] = [
  ...eventNodes,
  ...flowControlNodes,
  ...variableNodes,
  ...mathNodes,
  ...comparisonNodes,
  ...logicNodes,
  ...stringNodes,
  ...arrayNodes,
  ...castNodes,
  ...debugNodes,
  ...utilNodes,
];
