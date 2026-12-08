import {
  DEFAULT_VIEWPORT,
  GRAPH_DOCUMENT_VERSION,
  MAIN_GRAPH_ID,
  type GraphDocument,
  type GraphPortType,
  type SerializedEdge,
  type SerializedNode,
} from '@/core/document';

/**
 * 성능을 재는 큰 견본(docs/plans/blueprint-editor.md 의 phase 4 · 14 · 23). 같은 씨앗에 같은 문서를 만든다. 기본 노드만
 * 쓰고, 모든 연결선은 있는 핀을 잇는다. 실행선은 시작 이벤트에서 시작하는 사슬이고, 값 선은 앞의 순수 노드에서 뒤의
 * 노드로만 가므로 순환이 없다.
 */
export interface LargeSampleOptions {
  /** 노드 수(프레임 포함). 기본 5,000. */
  nodes?: number;
  /** 연결선 수. 기본 6,000. 핀이 모자라면 그보다 적다. */
  edges?: number;
  /** 주석 프레임 수. 기본 30. */
  frames?: number;
  /** 씨앗. 기본 1. */
  seed?: number;
}

/** 같은 씨앗에 같은 수를 낸다(mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Template {
  kind: string;
  exec: boolean;
  /** 값 입력 핀과 타입. */
  inputs: [string, GraphPortType][];
  /** 값 출력 핀과 타입. */
  output?: [string, GraphPortType];
  values?: Record<string, unknown>;
}

const EXEC_TEMPLATES: Template[] = [
  {
    kind: 'debug/print',
    exec: true,
    inputs: [['message', 'any']],
    values: {message: ''},
  },
  {
    kind: 'var/set',
    exec: true,
    inputs: [['value', 'any']],
    output: ['value', 'any'],
    values: {variableId: 'v_count'},
  },
  {
    kind: 'array/push',
    exec: true,
    inputs: [
      ['array', 'array'],
      ['item', 'any'],
    ],
    output: ['array', 'array'],
  },
];

const PURE_TEMPLATES: Template[] = [
  {
    kind: 'math/add',
    exec: false,
    inputs: [
      ['a', 'float'],
      ['b', 'float'],
    ],
    output: ['result', 'float'],
    values: {a: 1, b: 2},
  },
  {
    kind: 'math/multiply',
    exec: false,
    inputs: [
      ['a', 'float'],
      ['b', 'float'],
    ],
    output: ['result', 'float'],
  },
  {
    kind: 'math/max',
    exec: false,
    inputs: [
      ['a', 'float'],
      ['b', 'float'],
    ],
    output: ['result', 'float'],
  },
  {
    kind: 'compare/greater',
    exec: false,
    inputs: [
      ['a', 'float'],
      ['b', 'float'],
    ],
    output: ['result', 'boolean'],
  },
  {
    kind: 'string/format',
    exec: false,
    inputs: [
      ['template', 'string'],
      ['arg0', 'any'],
      ['arg1', 'any'],
    ],
    output: ['result', 'string'],
    values: {template: '{0} / {1}'},
  },
  {
    kind: 'var/get',
    exec: false,
    inputs: [],
    output: ['value', 'any'],
    values: {variableId: 'v_count'},
  },
];

/** 받는 쪽 핀 타입에 이 출력 타입을 바로 이을 수 있는가(변환 노드 없이). */
function fits(output: GraphPortType, input: GraphPortType): boolean {
  if (output === input || input === 'any' || output === 'any') return true;
  return output === 'integer' && input === 'float';
}

const COLUMN = 280;
const ROW = 150;
const CHAIN = 24;

export function generateLargeDocument(options: LargeSampleOptions = {}): GraphDocument {
  const total = options.nodes ?? 5000;
  const wanted = options.edges ?? 6000;
  const frameCount = Math.min(options.frames ?? 30, Math.max(0, total - 2));
  const random = seededRandom(options.seed ?? 1);
  const hex = () =>
    Math.floor(random() * 0xffffffff)
      .toString(16)
      .padStart(8, '0');
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

  const body = total - frameCount;
  const execCount = Math.round(body * 0.4);
  const chains = Math.max(1, Math.ceil(execCount / CHAIN));

  const nodes: SerializedNode[] = [];
  const templates = new Map<string, Template>();
  const edges: SerializedEdge[] = [];
  const add = (template: Template, x: number, y: number) => {
    const id = `n_${hex()}`;
    nodes.push({
      id,
      kind: template.kind,
      position: {x, y},
      data: {values: {...(template.values ?? {})}},
    });
    templates.set(id, template);
    return id;
  };
  const wire = (
    source: string,
    sourceHandle: string,
    target: string,
    targetHandle: string,
    portType: GraphPortType
  ) => {
    edges.push({
      id: `e_${hex()}`,
      source,
      sourceHandle,
      target,
      targetHandle,
      portType,
    });
  };

  // 실행 사슬: 시작 이벤트 → 실행 노드 …
  const consumers: string[] = [];
  let made = 0;
  for (let c = 0; c < chains && made < execCount; c++) {
    const y = c * ROW * 3;
    let previous = add({kind: 'event/on-start', exec: true, inputs: []}, 0, y);
    made++;
    for (let i = 1; i < CHAIN && made < execCount; i++) {
      const id = add(pick(EXEC_TEMPLATES), i * COLUMN, y);
      if (edges.length < wanted) wire(previous, 'exec', id, 'exec', 'exec');
      consumers.push(id);
      previous = id;
      made++;
    }
  }

  // 순수 노드: 사슬 아래 줄에 놓는다. 뒤에서 앞 순수 노드를 읽으므로 순환이 없다.
  const pureCount = body - made;
  const pures: string[] = [];
  const positionOf = new Map(nodes.map(n => [n.id, n.position]));
  for (let i = 0; i < pureCount; i++) {
    const host = consumers[i % Math.max(1, consumers.length)];
    const at = positionOf.get(host) ?? {x: 0, y: 0};
    const layer = 1 + Math.floor(i / Math.max(1, consumers.length));
    const id = add(pick(PURE_TEMPLATES), at.x - (layer % 2) * 60, at.y + layer * ROW);
    pures.push(id);
  }

  // 값 선: 앞 순수 노드의 출력 → 아직 비어 있는 뒤 노드의 입력.
  const taken = new Set<string>();
  const targets = [...pures, ...consumers];
  let attempts = 0;
  while (edges.length < wanted && attempts < wanted * 20 && pures.length > 1) {
    attempts++;
    const ti = Math.floor(random() * targets.length);
    const target = targets[ti];
    const template = templates.get(target)!;
    if (template.inputs.length === 0) continue;
    const [pin, type] = pick(template.inputs);
    if (taken.has(`${target}:${pin}`)) continue;
    // 순수 노드끼리는 앞 번호에서만 받는다.
    const limit = ti < pures.length ? ti : pures.length;
    if (limit === 0) continue;
    const source = pures[Math.floor(random() * limit)];
    const output = templates.get(source)!.output!;
    if (!fits(output[1], type)) continue;
    taken.add(`${target}:${pin}`);
    wire(source, output[0], target, pin, output[1] === 'any' ? type : output[1]);
  }

  // 프레임: 사슬 몇 개를 감싼다.
  for (let f = 0; f < frameCount; f++) {
    const c = f % chains;
    const id = `n_${hex()}`;
    nodes.push({
      id,
      kind: 'util/comment',
      position: {x: -40, y: c * ROW * 3 - 60},
      data: {values: {text: `Frame ${f + 1}`}},
      size: {width: CHAIN * COLUMN + 80, height: ROW * 3 - 20},
    });
  }

  return {
    version: GRAPH_DOCUMENT_VERSION,
    graphs: [{id: MAIN_GRAPH_ID, nodes, edges, viewport: DEFAULT_VIEWPORT}],
    functions: [],
    variables: [{id: 'v_count', name: 'count', type: 'integer', value: 0}],
  };
}
