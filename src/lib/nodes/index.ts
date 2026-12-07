import {arrayNodes} from '@/lib/nodes/array';
import {castNodes} from '@/lib/nodes/cast';
import {comparisonNodes} from '@/lib/nodes/comparison';
import {debugNodes} from '@/lib/nodes/debug';
import {eventNodes} from '@/lib/nodes/events';
import {flowControlNodes} from '@/lib/nodes/flow-control';
import {logicNodes} from '@/lib/nodes/logic';
import {mathNodes} from '@/lib/nodes/math';
import {stringNodes} from '@/lib/nodes/string';
import {utilNodes} from '@/lib/nodes/util';
import {variableNodes} from '@/lib/nodes/variables';

import type {NodeDef} from '@/lib/schema';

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
