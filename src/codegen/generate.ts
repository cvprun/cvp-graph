import type {Backend} from '@/codegen/backend';
import type {FunctionDecl, ModuleIr, Stmt} from '@/codegen/ir';
import {NameTable} from '@/codegen/names';
import type {CodegenIssue, CodegenIssueCode, GenerateOptions} from '@/codegen/types';
import {emptyValue, skippedOutputs} from '@/core/control';
import {coerceInput} from '@/core/define-node';
import {
  MAIN_GRAPH_ID,
  type GraphDocument,
  type GraphFunction,
  type SerializedEdge,
  type SerializedNode,
} from '@/core/document';
import {
  calledFunctionId,
  createDefResolver,
  FUNCTION_CALL,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
  type DefResolver,
} from '@/core/functions';
import type {NodeDef, NodeEmitContext, PortDef, PortType} from '@/core/schema';

/**
 * 문서를 문장 나무(`ModuleIr`)로 바꾼다(docs/guides/codegen.md). 인터프리터(`runtime/interpreter.ts`)와 같은 차례로
 * 실행 흐름을 따라간다: 노드를 돌고, 열린 실행 출력을 차례로 따라간다. 여러 곳에서 들어오는 노드는 지역 함수로 뺀다.
 * 순수 노드는 쓰는 자리의 식으로 쓴다(인터프리터도 값을 읽을 때마다 계산한다).
 */

/** 생성기가 직접 쓰는 노드(실행 흐름 · 변수 · 이벤트 · 함수 · 병렬). `emit` 이 없어도 된다. */
export const GENERATOR_KINDS: ReadonlySet<string> = new Set([
  'event/on-start',
  'event/custom',
  'event/call',
  'event/tick',
  'flow/branch',
  'flow/if-else',
  'flow/switch',
  'flow/for-loop',
  'flow/for-each',
  'flow/while',
  'flow/do-while',
  'flow/sequence',
  'flow/break',
  'flow/continue',
  'flow/try-catch',
  'flow/do-once',
  'flow/gate',
  'flow/flip-flop',
  'var/get',
  'var/set',
  'var/increment',
  'var/decrement',
  'debug/timer',
  'parallel/branches',
  'parallel/race',
  'parallel/map',
  'util/comment',
  'util/memo',
  'util/bookmark',
  FUNCTION_CALL,
  FUNCTION_ENTRY,
  FUNCTION_RETURN,
]);

/** 문장 안의 문장들. */
function childBodies(stmt: Stmt): readonly (readonly Stmt[])[] {
  switch (stmt.k) {
    case 'if':
      return [...stmt.arms.map(arm => arm.body), stmt.otherwise ?? []];
    case 'for':
    case 'forEach':
    case 'while':
    case 'doWhile':
    case 'catchJumps':
    case 'local':
      return [stmt.body];
    case 'try':
      return [stmt.body, stmt.handler];
    case 'parallel':
      return stmt.branches;
    default:
      return [];
  }
}

const key = (id: string, handle: string | null | undefined) =>
  `${id}\u0000${handle ?? ''}`;

interface Scope {
  graphId: string;
  nodes: Map<string, SerializedNode>;
  list: SerializedNode[];
  execOut: Map<string, SerializedEdge>;
  dataIn: Map<string, SerializedEdge>;
  /** (노드, 들어온 실행 입력) 마다 들어오는 실행선 수. 둘 이상이면 지역 함수다. */
  incoming: Map<string, number>;
  fn?: GraphFunction;
  names: NameTable;
  /** 노드 출력 · 상태 변수(노드 id → 핀 → 이름). */
  outputs: Map<string, Map<string, string>>;
  /** 이 범위의 상태(함수면 함수 안, 이벤트 그래프면 모듈). */
  state: {name: string; value: string}[];
  params: Map<string, string>;
  locals: Map<string, string>;
  localFns: Map<string, string>;
  localDecls: Stmt[];
  catchJumps: boolean;
  jumpThrown: boolean;
  returnThrown: boolean;
}

/** 지금 쓰는 자리. */
interface Place {
  /** 같은 함수 안에서 둘러싼 루프가 있다(그냥 `break` 를 쓸 수 있다). */
  inLoop: boolean;
  /** 범위의 함수 안에 만든 함수(지역 함수 · 병렬 가지) 안이다. */
  nested: boolean;
}

const TOP: Place = {inLoop: false, nested: false};

export class Generator {
  readonly issues: CodegenIssue[] = [];
  private readonly doc: GraphDocument;
  private readonly backend: Backend;
  private readonly resolver: DefResolver;
  private readonly lookup: (kind: string) => NodeDef | undefined;
  private readonly names: NameTable;
  private readonly usedHelpers = new Set<string>();
  private readonly globals: {name: string; value: string; comment?: string}[] = [];
  private readonly variables = new Map<string, string>();
  private readonly functionNames = new Map<string, string>();
  private readonly eventFunctions = new Map<string, string>();
  private readonly decls: FunctionDecl[] = [];
  private readonly reported = new Set<string>();
  private readonly pureStack = new Set<string>();

  constructor(doc: GraphDocument, options: GenerateOptions, backend: Backend) {
    this.doc = doc;
    this.backend = backend;
    const byKind = new Map(options.nodes.map(def => [def.kind, def]));
    this.lookup = kind => byKind.get(kind);
    this.resolver = createDefResolver(this.lookup, doc.functions);
    this.names = new NameTable(backend.style, backend.reserved);
    for (const name of Object.keys(backend.helpers)) {
      this.names.reserve(backend.helperName(name));
    }
  }

  use = (helper: string): string => {
    if (!(helper in this.backend.helpers)) {
      throw new Error(`Unknown codegen helper "${helper}"`);
    }
    const visit = (name: string) => {
      if (this.usedHelpers.has(name)) return;
      this.usedHelpers.add(name);
      for (const dep of this.backend.helpers[name].deps ?? []) visit(dep);
    };
    visit(helper);
    return this.backend.helperName(helper);
  };

  generate(name: string): ModuleIr {
    const b = this.backend;
    // `main` 이 바깥 세상을 바꾼다.
    this.use('host');
    for (const v of this.doc.variables) {
      const id = this.names.make(v.name, 'variable');
      this.variables.set(v.id, id);
      this.globals.push({name: id, value: b.literal(v.value), comment: v.name});
    }
    for (const fn of this.doc.functions) {
      this.functionNames.set(fn.id, this.names.make(fn.name, 'function'));
    }
    const main = this.doc.graphs.find(g => g.id === MAIN_GRAPH_ID) ?? {
      id: MAIN_GRAPH_ID,
      nodes: [],
      edges: [],
    };
    const mainScope = this.scope(
      main.id,
      main.nodes,
      main.edges,
      undefined,
      this.names
    );
    // 커스텀 이벤트 이름을 먼저 정한다(호출이 앞에 나올 수 있다).
    for (const node of mainScope.list) {
      if (node.kind === 'event/custom') {
        const eventName = String(node.data.values.eventName ?? '').trim();
        if (eventName && !this.eventFunctions.has(eventName)) {
          this.eventFunctions.set(eventName, this.names.make(eventName, 'event'));
        }
      }
    }
    // 이벤트 함수 이름을 먼저 정한다(다시 만들 때도 같은 이름).
    const eventNames = new Map<string, string>();
    for (const node of mainScope.list) {
      if (node.data.skipped) continue;
      if (node.kind === 'event/on-start')
        eventNames.set(node.id, this.names.make('on start'));
      if (node.kind === 'event/tick')
        eventNames.set(node.id, this.names.make('on tick'));
    }
    const buildEvents = () => {
      const decls: FunctionDecl[] = [];
      for (const node of mainScope.list) {
        const def = this.def(node, mainScope);
        if (!def?.isEvent || node.data.skipped) continue;
        const decl = this.eventFunction(node, def, mainScope, eventNames.get(node.id));
        if (decl) decls.push(decl);
      }
      return decls;
    };
    let events = buildEvents();
    if (mainScope.jumpThrown) {
      // 루프 신호를 던지는 곳이 있으면 루프가 신호를 잡도록 다시 만든다.
      mainScope.catchJumps = true;
      mainScope.localFns.clear();
      mainScope.localDecls = [];
      events = buildEvents();
    }
    this.decls.push(...events);
    const entries = [
      ...mainScope.list.filter(n => n.kind === 'event/on-start'),
      ...mainScope.list.filter(n => n.kind === 'event/tick'),
    ]
      .map(n => eventNames.get(n.id))
      .filter((n): n is string => n !== undefined);
    for (const fn of this.doc.functions) this.functionDecl(fn);
    // 이벤트 그래프의 상태 · 지역 함수는 모듈에 둔다.
    this.globals.push(...mainScope.state);
    const localDecls = mainScope.localDecls.map(stmt => {
      const local = stmt as Extract<Stmt, {k: 'local'}>;
      return {
        name: local.name,
        params: [],
        locals: [],
        body: local.body,
        exported: false,
        catchReturn: false,
        graphId: mainScope.graphId,
      } satisfies FunctionDecl;
    });
    const functions = [...this.decls, ...localDecls];
    const visit = (body: readonly Stmt[]) => {
      for (const stmt of body) {
        for (const helper of this.backend.helpersFor?.(stmt) ?? []) this.use(helper);
        for (const inner of childBodies(stmt)) visit(inner);
      }
    };
    for (const decl of functions) {
      if (decl.catchReturn) this.use('Return');
      visit(decl.body);
    }
    return {
      name,
      globals: this.globals,
      functions,
      entries,
      helpers: Object.keys(this.backend.helpers).filter(h => this.usedHelpers.has(h)),
    };
  }

  // ── 범위 ─────────────────────────────────────────────────────────────

  private scope(
    graphId: string,
    nodes: SerializedNode[],
    edges: SerializedEdge[],
    fn: GraphFunction | undefined,
    names: NameTable
  ): Scope {
    const byId = new Map<string, SerializedNode>();
    for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node);
    const execOut = new Map<string, SerializedEdge>();
    const dataIn = new Map<string, SerializedEdge>();
    for (const edge of edges) {
      const out = key(edge.source, edge.sourceHandle);
      if (!execOut.has(out)) execOut.set(out, edge);
      const into = key(edge.target, edge.targetHandle);
      if (!dataIn.has(into)) dataIn.set(into, edge);
    }
    const incoming = new Map<string, number>();
    for (const edge of execOut.values()) {
      if (edge.portType !== 'exec') continue;
      const into = key(edge.target, edge.targetHandle ?? 'exec');
      incoming.set(into, (incoming.get(into) ?? 0) + 1);
    }
    return {
      graphId,
      nodes: byId,
      list: [...byId.values()],
      execOut,
      dataIn,
      incoming,
      fn,
      names,
      outputs: new Map(),
      state: [],
      params: new Map(),
      locals: new Map(),
      localFns: new Map(),
      localDecls: [],
      catchJumps: false,
      jumpThrown: false,
      returnThrown: false,
    };
  }

  private def(node: SerializedNode, scope: Scope): NodeDef | undefined {
    const def = this.resolver.def(node, scope.fn?.id);
    if (!def) this.report('unknown-node', `Unknown node "${node.kind}"`, scope, node);
    else if (!GENERATOR_KINDS.has(def.kind) && !this.emitFn(def)) {
      this.report(
        'no-emit',
        `${def.label} (${def.kind}) cannot be exported to ${this.backend.language === 'js' ? 'JavaScript' : 'Python'}`,
        scope,
        node
      );
    }
    return def;
  }

  private emitFn(def: NodeDef) {
    return this.backend.language === 'js' ? def.emit?.js : def.emit?.python;
  }

  private report(
    code: CodegenIssueCode,
    message: string,
    scope: Scope,
    node?: SerializedNode,
    severity: 'error' | 'warning' = 'error'
  ): void {
    const id = `${code}\u0000${scope.graphId}\u0000${node?.id ?? ''}`;
    if (this.reported.has(id)) return;
    this.reported.add(id);
    this.issues.push({
      code,
      severity,
      message,
      graphId: scope.graphId,
      ...(node ? {nodeId: node.id, kind: node.kind} : {}),
    });
  }

  /** 노드 출력을 담는 변수(처음 부를 때 만든다). */
  private outputVar(
    scope: Scope,
    node: SerializedNode,
    port: PortDef | string
  ): string {
    const portId = typeof port === 'string' ? port : port.id;
    let byPort = scope.outputs.get(node.id);
    if (!byPort) {
      byPort = new Map();
      scope.outputs.set(node.id, byPort);
    }
    let name = byPort.get(portId);
    if (!name) {
      const def = this.resolver.def(node, scope.fn?.id);
      const portDef =
        typeof port === 'string' ? def?.outputs.find(p => p.id === portId) : port;
      const label = def?.label ?? node.kind;
      name = scope.names.make(`${label} ${portDef?.label || portId}`, 'value');
      byPort.set(portId, name);
      const type: PortType = portDef?.type ?? 'any';
      scope.state.push({
        name,
        value:
          type === 'exec'
            ? this.backend.literal(false)
            : this.backend.literal(emptyValue(type) ?? undefined),
      });
    }
    return name;
  }

  /** 한 번만 · 게이트 · 플립플롭의 상태(처음은 값 없음). */
  private stateVar(scope: Scope, node: SerializedNode, label: string): string {
    return this.outputVar(scope, node, `\u0000${label}`);
  }

  // ── 값(식) ───────────────────────────────────────────────────────────

  /** 노드에 붙은 값 또는 핀 기본값(이어지지 않은 입력). */
  private rawLiteral(node: SerializedNode, port: PortDef): unknown {
    const value = node.data.values[port.id];
    return value === undefined ? port.default : value;
  }

  /** 입력 핀의 식. `coerce` 면 핀 타입에 맞춘다(노드의 `run` 이 받는 값). */
  private input(
    scope: Scope,
    node: SerializedNode,
    port: PortDef,
    coerce: boolean
  ): string {
    const b = this.backend;
    const edge = scope.dataIn.get(key(node.id, port.id));
    if (!edge) {
      const raw = this.rawLiteral(node, port);
      if (!coerce) return b.literal(raw);
      return b.literal(coerceInput(port.type, raw === undefined ? port.default : raw));
    }
    const source = scope.nodes.get(edge.source);
    const sourceDef = source ? this.def(source, scope) : undefined;
    if (!source || !sourceDef) {
      const raw = node.data.values[port.id] ?? port.default;
      return b.literal(coerce ? coerceInput(port.type, raw) : raw);
    }
    const handle = edge.sourceHandle ?? '';
    const sourcePort = sourceDef.outputs.find(p => p.id === handle);
    let expr: string;
    if (source.kind === FUNCTION_ENTRY) {
      expr = scope.params.get(handle) ?? b.missing;
    } else if (sourceDef.isPure) {
      expr = this.pure(scope, source, sourceDef, handle);
    } else {
      expr = this.outputVar(scope, source, sourcePort ?? handle);
    }
    if (!coerce) return expr;
    const from = sourcePort?.type;
    // 같은 타입의 출력은 이미 그 타입이다(값이 없는 출력도 빈 값으로 시작한다).
    if (
      port.type !== 'any' &&
      (from === port.type || (from === 'integer' && port.type === 'float'))
    )
      return expr;
    // 값이 없으면(`undefined`) 핀의 기본값을 쓴다(`defineNode` 와 같다). 타입이 정해진 출력은 늘 값이 있다.
    const filled =
      port.default === undefined || (from !== undefined && from !== 'any')
        ? expr
        : b.call(this.use('orDefault'), [expr, b.literal(port.default)]);
    return port.type === 'any' ? filled : b.coerce(port.type, filled, this.use);
  }

  /** 받은 값을 `type` 에 맞춘 식. 이어지지 않은 입력은 지금 바꿔 값 글자로 쓴다. */
  private rawAs(
    scope: Scope,
    node: SerializedNode,
    def: NodeDef,
    portId: string,
    type: PortType
  ): string {
    const b = this.backend;
    const port = def.inputs.find(p => p.id === portId);
    if (!port) return b.literal(coerceInput(type, undefined));
    if (!scope.dataIn.has(key(node.id, port.id))) {
      return b.literal(coerceInput(type, this.rawLiteral(node, port)));
    }
    return b.coerce(type, b.wrap(this.input(scope, node, port, false)), this.use);
  }

  private inputs(scope: Scope, node: SerializedNode, def: NodeDef) {
    const coerced: Record<string, string> = {};
    const raw: Record<string, string> = {};
    for (const port of def.inputs) {
      if (port.type === 'exec') continue;
      Object.defineProperty(coerced, port.id, {
        enumerable: true,
        get: () => this.backend.wrap(this.input(scope, node, port, true)),
      });
      Object.defineProperty(raw, port.id, {
        enumerable: true,
        get: () => this.backend.wrap(this.input(scope, node, port, false)),
      });
    }
    return {coerced, raw};
  }

  /** 순수 노드 출력 `port` 의 식. */
  private pure(scope: Scope, node: SerializedNode, def: NodeDef, port: string): string {
    const b = this.backend;
    const stackKey = `${scope.graphId}\u0000${node.id}`;
    if (this.pureStack.has(stackKey)) {
      this.report('pure-cycle', `Cycle in pure nodes at ${node.id}`, scope, node);
      return b.missing;
    }
    this.pureStack.add(stackKey);
    try {
      const dataOutputs = def.outputs.filter(p => p.type !== 'exec');
      if (node.data.skipped) {
        const {raw} = this.inputs(scope, node, def);
        const out = def.outputs.find(p => p.id === port);
        const same = def.inputs.find(p => p.type !== 'exec' && p.type === out?.type);
        return same ? raw[same.id] : b.literal(out ? emptyValue(out.type) : undefined);
      }
      if (node.kind === 'var/get') return this.variableRead(scope, node);
      if (node.kind === FUNCTION_CALL) {
        const value = this.callFunction(scope, node, def);
        const fn = this.resolver.functions.get(calledFunctionId(node));
        return fn && fn.outputs.length > 1 ? b.member(value, port) : value;
      }
      const emit = this.emitFn(def);
      if (!emit) return b.missing;
      const {coerced, raw} = this.inputs(scope, node, def);
      const expr = emit(coerced, this.emitContext(scope, node, raw, {}));
      return dataOutputs.length > 1 ? b.member(`(${expr})`, port) : expr;
    } finally {
      this.pureStack.delete(stackKey);
    }
  }

  private emitContext(
    scope: Scope,
    node: SerializedNode,
    raw: Record<string, string>,
    outputs: Record<string, string>
  ): NodeEmitContext {
    return {
      values: node.data.values,
      outputs,
      raw,
      helper: this.use,
      literal: value => this.backend.literal(value),
      temp: label => scope.names.make(label, 'tmp'),
      nodeId: node.id,
    };
  }

  private variableName(scope: Scope, variableId: unknown): string | undefined {
    if (typeof variableId !== 'string') return undefined;
    return scope.locals.get(variableId) ?? this.variables.get(variableId);
  }

  private log(message: string, level = 'info'): string {
    const b = this.backend;
    return b.call(this.use('log'), [message, b.literal(level)]);
  }

  private variableRead(scope: Scope, node: SerializedNode): string {
    const b = this.backend;
    const variableId = node.data.values.variableId;
    const name = this.variableName(scope, variableId);
    if (name) return name;
    const message = variableId
      ? `Get Variable: unknown variable (${String(variableId)})`
      : 'Get Variable: no variable selected';
    return b.call(this.use('logged'), [b.literal(message), b.missing]);
  }

  /** 함수를 부르는 식(`await f(...)`). 입력은 바꾸지 않고 넘긴다(인터프리터와 같다). */
  private callFunction(scope: Scope, node: SerializedNode, def: NodeDef): string {
    const b = this.backend;
    const fnId = calledFunctionId(node);
    const fn = this.resolver.functions.get(fnId);
    const name = this.functionNames.get(fnId);
    if (!fn || !name) {
      this.report('unknown-function', `Unknown function "${fnId}"`, scope, node);
      return b.missing;
    }
    const args = fn.inputs.map(pin => {
      const port = def.inputs.find(p => p.id === pin.id);
      return port ? this.input(scope, node, port, false) : b.missing;
    });
    return b.awaited(b.call(name, args));
  }

  // ── 실행 흐름(문장) ──────────────────────────────────────────────────

  /** `nodeId` 의 `port` 출력을 따라간다. */
  private follow(scope: Scope, nodeId: string, port: string, place: Place): Stmt[] {
    const edge = scope.execOut.get(key(nodeId, port));
    if (!edge) return [];
    return this.runFrom(scope, edge.target, edge.targetHandle ?? 'exec', place);
  }

  private runFrom(scope: Scope, nodeId: string, via: string, place: Place): Stmt[] {
    const node = scope.nodes.get(nodeId);
    if (!node) return [];
    const def = this.def(node, scope);
    if (!def) return [];
    if (node.data.skipped && def.isEvent) return [];
    const k = key(nodeId, via);
    if ((scope.incoming.get(k) ?? 0) > 1) {
      let name = scope.localFns.get(k);
      if (!name) {
        name = scope.names.make(
          `${def.label} ${via === 'exec' ? '' : via.replace(/^exec-/, '')}`,
          'step'
        );
        scope.localFns.set(k, name);
        const body = this.nodeBody(scope, node, def, via, {
          inLoop: false,
          nested: true,
        });
        scope.localDecls.push({k: 'local', name, body, node: node.id});
      }
      return [
        {
          k: 'line',
          text: this.backend.awaited(this.backend.call(name, [])),
          node: node.id,
        },
      ];
    }
    return this.nodeBody(scope, node, def, via, place);
  }

  private nodeBody(
    scope: Scope,
    node: SerializedNode,
    def: NodeDef,
    via: string,
    place: Place
  ): Stmt[] {
    const b = this.backend;
    const id = node.id;
    if (node.data.skipped) {
      const {raw} = this.inputs(scope, node, def);
      const rawValues: Record<string, unknown> = {};
      const {exec} = skippedOutputs(def, rawValues);
      const out: Stmt[] = [];
      for (const port of def.outputs) {
        if (port.type === 'exec') continue;
        const same = def.inputs.find(p => p.type !== 'exec' && p.type === port.type);
        out.push({
          k: 'assign',
          target: this.outputVar(scope, node, port),
          value: same ? raw[same.id] : b.literal(emptyValue(port.type)),
          node: id,
        });
      }
      return exec ? [...out, ...this.follow(scope, id, exec, place)] : out;
    }
    const {coerced, raw} = this.inputs(scope, node, def);
    switch (node.kind) {
      case 'event/on-start':
      case FUNCTION_ENTRY:
        return this.follow(scope, id, 'exec', place);
      case 'flow/branch':
        return [
          {
            k: 'if',
            arms: [
              {
                cond: coerced.condition,
                body: this.follow(scope, id, 'exec-true', place),
              },
            ],
            otherwise: this.follow(scope, id, 'exec-false', place),
            node: id,
          },
        ];
      case 'flow/if-else':
        return [
          {
            k: 'if',
            arms: [0, 1, 2].map(i => ({
              cond: coerced[`cond${i}`],
              body: this.follow(scope, id, `exec-then${i}`, place),
            })),
            otherwise: this.follow(scope, id, 'exec-else', place),
            node: id,
          },
        ];
      case 'flow/switch': {
        const value = scope.names.make('switch value', 'value');
        return [
          {
            k: 'let',
            name: value,
            value: b.call(this.use('str'), [raw.value]),
            node: id,
          },
          {
            k: 'if',
            arms: [0, 1, 2].map(i => ({
              cond: b.same(value, coerced[`case${i}`]),
              body: this.follow(scope, id, `exec-case${i}`, place),
            })),
            otherwise: this.follow(scope, id, 'exec-default', place),
            node: id,
          },
        ];
      }
      case 'flow/sequence':
        return def.outputs
          .filter(p => p.type === 'exec')
          .flatMap(p => this.follow(scope, id, p.id, place));
      case 'flow/for-loop': {
        const counter = scope.names.make('i', 'i');
        const index = this.outputVar(scope, node, 'index');
        const body = this.loopBody(scope, node, place, [
          {k: 'assign', target: index, value: counter},
        ]);
        return [
          {
            k: 'for',
            counter,
            from: this.rawAs(scope, node, def, 'first', 'integer'),
            to: this.rawAs(scope, node, def, 'last', 'integer'),
            last: scope.names.make('last'),
            body,
            node: id,
          },
          ...this.follow(scope, id, 'exec-completed', place),
        ];
      }
      case 'flow/for-each': {
        const index = scope.names.make('i', 'i');
        const item = scope.names.make('item', 'item');
        const body = this.loopBody(scope, node, place, [
          {k: 'assign', target: this.outputVar(scope, node, 'element'), value: item},
          {k: 'assign', target: this.outputVar(scope, node, 'index'), value: index},
        ]);
        return [
          {
            k: 'forEach',
            index,
            item,
            array: this.rawAs(scope, node, def, 'array', 'array'),
            body,
            node: id,
          },
          ...this.follow(scope, id, 'exec-completed', place),
        ];
      }
      case 'flow/while':
        return [
          {
            k: 'while',
            cond: b.truthy(raw.condition, this.use),
            body: this.loopBody(scope, node, place, []),
            node: id,
          },
          ...this.follow(scope, id, 'exec-completed', place),
        ];
      case 'flow/do-while':
        return [
          {
            k: 'doWhile',
            cond: b.truthy(raw.condition, this.use),
            body: this.loopBody(scope, node, place, []),
            first: scope.names.make('first', 'first'),
            node: id,
          },
          ...this.follow(scope, id, 'exec-completed', place),
        ];
      case 'flow/break':
      case 'flow/continue': {
        const jump = node.kind === 'flow/break' ? 'break' : 'continue';
        if (place.inLoop) return [{k: jump, node: id}];
        scope.jumpThrown = true;
        return [{k: 'throw', value: b.jump(jump, this.use), node: id}];
      }
      case 'flow/try-catch': {
        const error = scope.names.make('error', 'error');
        const message = this.outputVar(scope, node, 'error');
        return [
          {
            k: 'try',
            body: this.follow(scope, id, 'exec-try', place),
            error,
            rethrowIf: b.not(b.call(this.use('catchable'), [error])),
            handler: [
              {k: 'assign', target: message, value: b.errorMessage(error)},
              {k: 'line', text: this.log(message, 'warn')},
              ...this.follow(scope, id, 'exec-catch', place),
            ],
            node: id,
          },
          ...this.follow(scope, id, 'exec-completed', place),
        ];
      }
      case 'flow/do-once': {
        const closed = this.stateVar(scope, node, 'closed');
        const init: Stmt = {
          k: 'if',
          arms: [
            {
              cond: b.same(closed, b.missing),
              body: [
                {
                  k: 'assign',
                  target: closed,
                  value: b.truthy(raw.startClosed, this.use),
                },
              ],
            },
          ],
          node: id,
        };
        if (via === 'exec-reset') {
          return [
            init,
            {k: 'assign', target: closed, value: b.literal(false), node: id},
          ];
        }
        return [
          init,
          {
            k: 'if',
            arms: [
              {
                cond: b.not(closed),
                body: [
                  {k: 'assign', target: closed, value: b.literal(true)},
                  ...this.follow(scope, id, 'exec', place),
                ],
              },
            ],
            node: id,
          },
        ];
      }
      case 'flow/gate': {
        const open = this.stateVar(scope, node, 'open');
        const init: Stmt = {
          k: 'if',
          arms: [
            {
              cond: b.same(open, b.missing),
              body: [
                {
                  k: 'assign',
                  target: open,
                  value: b.not(b.truthy(raw.startClosed, this.use)),
                },
              ],
            },
          ],
          node: id,
        };
        const set = (value: string): Stmt[] => [
          init,
          {k: 'assign', target: open, value, node: id},
        ];
        if (via === 'exec-open') return set(b.literal(true));
        if (via === 'exec-close') return set(b.literal(false));
        if (via === 'exec-toggle') return set(b.not(b.same(open, b.literal(true))));
        return [
          init,
          {
            k: 'if',
            arms: [
              {
                cond: b.same(open, b.literal(true)),
                body: this.follow(scope, id, 'exec', place),
              },
            ],
            node: id,
          },
        ];
      }
      case 'flow/flip-flop': {
        const isA = this.outputVar(scope, node, 'isA');
        return [
          {
            k: 'assign',
            target: isA,
            value: b.not(b.same(isA, b.literal(true))),
            node: id,
          },
          {
            k: 'if',
            arms: [{cond: isA, body: this.follow(scope, id, 'exec-a', place)}],
            otherwise: this.follow(scope, id, 'exec-b', place),
            node: id,
          },
        ];
      }
      case 'event/call':
        return [
          ...this.callEvent(scope, node, raw),
          ...this.follow(scope, id, 'exec', place),
        ];
      case 'debug/timer': {
        const start = scope.names.make('started', 'started');
        const ms = this.outputVar(scope, node, 'ms');
        const now = b.call(this.use('now'), []);
        const label = b.call(this.use('timerLabel'), [raw.label]);
        return [
          {k: 'let', name: start, value: now, node: id},
          ...this.follow(scope, id, 'exec-body', place),
          {k: 'assign', target: ms, value: `${now} - ${start}`, node: id},
          {
            k: 'line',
            text: this.log(b.call(this.use('timerText'), [label, ms])),
            node: id,
          },
          ...this.follow(scope, id, 'exec-completed', place),
        ];
      }
      case 'var/set': {
        const value = this.outputVar(scope, node, 'value');
        const out: Stmt[] = [{k: 'assign', target: value, value: raw.value, node: id}];
        const name = this.variableName(scope, node.data.values.variableId);
        if (name) out.push({k: 'assign', target: name, value, node: id});
        else
          out.push({
            k: 'line',
            text: this.unknownVariable(node, 'Set Variable'),
            node: id,
          });
        return [...out, ...this.follow(scope, id, 'exec', place)];
      }
      case 'var/increment':
      case 'var/decrement': {
        const value = this.outputVar(scope, node, 'value');
        const name = this.variableName(scope, node.data.values.variableId);
        const label = node.kind === 'var/increment' ? 'Increment' : 'Decrement';
        const out: Stmt[] = [];
        if (name) {
          const by = coerced.by;
          const step =
            node.kind === 'var/increment' ? by : b.call(this.use('neg'), [by]);
          out.push(
            {
              k: 'assign',
              target: name,
              value: b.call(this.use('step'), [name, step]),
              node: id,
            },
            {k: 'assign', target: value, value: name, node: id}
          );
        } else {
          out.push(
            {k: 'line', text: this.unknownVariable(node, label), node: id},
            {k: 'assign', target: value, value: b.missing, node: id}
          );
        }
        return [...out, ...this.follow(scope, id, 'exec', place)];
      }
      case FUNCTION_CALL: {
        const fn = this.resolver.functions.get(calledFunctionId(node));
        const call = this.callFunction(scope, node, def);
        const out: Stmt[] = [];
        if (!fn || fn.outputs.length === 0) out.push({k: 'line', text: call, node: id});
        else if (fn.outputs.length === 1) {
          out.push({
            k: 'assign',
            target: this.outputVar(scope, node, fn.outputs[0].id),
            value: call,
            node: id,
          });
        } else {
          const result = scope.names.make(`${fn.name} result`, 'result');
          out.push({k: 'let', name: result, value: call, node: id});
          for (const pin of fn.outputs) {
            out.push({
              k: 'assign',
              target: this.outputVar(scope, node, pin.id),
              value: b.member(result, pin.id),
              node: id,
            });
          }
        }
        return [...out, ...this.follow(scope, id, 'exec', place)];
      }
      case FUNCTION_RETURN:
        return this.returnStmt(scope, node, def, place);
      case 'parallel/branches':
      case 'parallel/race':
        return this.parallel(scope, node, def, place);
      case 'parallel/map':
        return [
          ...this.parallelMap(scope, node, raw),
          ...this.follow(scope, id, 'exec', place),
        ];
      default:
        return this.plainNode(scope, node, def, coerced, raw, place);
    }
  }

  private unknownVariable(node: SerializedNode, label: string): string {
    const variableId = node.data.values.variableId;
    return this.log(
      this.backend.literal(
        variableId
          ? `${label}: unknown variable (${String(variableId)})`
          : `${label}: no variable selected`
      )
    );
  }

  /** 루프 본문. 같은 함수 안이면 그냥 `break` · `continue` 를 쓰고, 신호를 던지는 곳이 있으면 잡는다. */
  private loopBody(
    scope: Scope,
    node: SerializedNode,
    place: Place,
    head: Stmt[]
  ): Stmt[] {
    const body = [
      ...head,
      ...this.follow(scope, node.id, 'exec-body', {...place, inLoop: true}),
    ];
    if (!scope.catchJumps) return body;
    this.use('Jump');
    return [
      {
        k: 'catchJumps',
        body,
        error: scope.names.make('signal', 'signal'),
        node: node.id,
      },
    ];
  }

  private callEvent(
    scope: Scope,
    node: SerializedNode,
    raw: Record<string, string>
  ): Stmt[] {
    const b = this.backend;
    const eventName = String(node.data.values.eventName ?? '').trim();
    const target = eventName
      ? scope.list.find(
          n =>
            n.kind === 'event/custom' &&
            String(n.data.values.eventName ?? '').trim() === eventName
        )
      : undefined;
    const name = target ? this.eventFunctions.get(eventName) : undefined;
    if (!eventName) {
      return [
        {
          k: 'line',
          text: this.log(b.literal('Call Event: no event selected')),
          node: node.id,
        },
      ];
    }
    if (!target || !name || scope.graphId !== MAIN_GRAPH_ID) {
      return [
        {
          k: 'line',
          text: this.log(b.literal(`Call Event: no custom event named "${eventName}"`)),
          node: node.id,
        },
      ];
    }
    return [{k: 'line', text: b.awaited(b.call(name, [raw.payload])), node: node.id}];
  }

  private returnStmt(
    scope: Scope,
    node: SerializedNode,
    def: NodeDef,
    place: Place
  ): Stmt[] {
    const b = this.backend;
    const fn = scope.fn;
    if (!fn) {
      return [
        {
          k: 'throw',
          value: b.failure(
            b.literal('Return outside a function'),
            'return-outside-function',
            this.use
          ),
          node: node.id,
        },
      ];
    }
    const value = this.returnValue(scope, node, def, fn);
    if (!place.nested) return [{k: 'return', value, node: node.id}];
    scope.returnThrown = true;
    return [{k: 'throw', value: b.returning(value, this.use), node: node.id}];
  }

  /** 반환 노드의 값. 값이 없는 출력은 핀 기본값이다. */
  private returnValue(
    scope: Scope,
    node: SerializedNode | undefined,
    def: NodeDef | undefined,
    fn: GraphFunction
  ): string {
    const b = this.backend;
    const values = fn.outputs.map(pin => {
      const fallback = b.literal(pin.default ?? emptyValue(pin.type));
      const port = def?.inputs.find(p => p.id === pin.id);
      if (!node || !port) return fallback;
      const edge = scope.dataIn.get(key(node.id, port.id));
      if (!edge) {
        const raw = this.rawLiteral(node, port);
        return raw === undefined ? fallback : b.literal(raw);
      }
      return b.call(this.use('orDefault'), [
        this.input(scope, node, port, false),
        fallback,
      ]);
    });
    if (fn.outputs.length === 0) return '';
    if (fn.outputs.length === 1) return values[0];
    return b.object(fn.outputs.map((pin, i) => [pin.id, values[i]] as const));
  }

  private parallel(
    scope: Scope,
    node: SerializedNode,
    def: NodeDef,
    place: Place
  ): Stmt[] {
    const ports = def.outputs
      .filter(p => p.type === 'exec' && p.id.startsWith('exec-branch'))
      .map(p => p.id)
      .filter(id => scope.execOut.has(key(node.id, id)));
    const inner: Place = {inLoop: false, nested: true};
    const branches = ports.map(port => ({
      id: Number(port.replace('exec-branch', '')),
      body: this.follow(scope, node.id, port, inner),
    }));
    const stmt: Stmt =
      node.kind === 'parallel/race'
        ? {
            k: 'parallel',
            branches: branches.map(br => br.body),
            race: this.outputVar(scope, node, 'winner'),
            ids: branches.map(br => br.id),
            node: node.id,
          }
        : {k: 'parallel', branches: branches.map(br => br.body), node: node.id};
    return [stmt, ...this.follow(scope, node.id, 'exec-completed', place)];
  }

  private parallelMap(
    scope: Scope,
    node: SerializedNode,
    raw: Record<string, string>
  ): Stmt[] {
    const b = this.backend;
    const fnId = calledFunctionId(node);
    const fn = this.resolver.functions.get(fnId);
    const name = this.functionNames.get(fnId);
    const results = this.outputVar(scope, node, 'results');
    if (!fn || !name) {
      this.report('unknown-function', `Unknown function "${fnId}"`, scope, node);
      return [];
    }
    const out: Stmt[] = [];
    if (node.data.values.mode === 'thread') {
      out.push({
        k: 'comment',
        text: 'Ran on worker threads in the editor; runs concurrently here.',
      });
    }
    const names =
      fn.outputs.length > 1
        ? b.object(fn.outputs.map(p => [p.id, b.literal(p.name)] as const))
        : b.literal(null);
    out.push({
      k: 'assign',
      target: results,
      value: b.awaited(
        b.call(this.use('parallelMap'), [
          b.coerce('array', raw.array, this.use),
          b.call(this.use('parallelLimit'), [raw.concurrency]),
          name,
          b.literal(Math.min(2, fn.inputs.length)),
          b.literal(fn.outputs.length === 1 ? fn.outputs[0].id : null),
          names,
        ])
      ),
      node: node.id,
    });
    return out;
  }

  /** `emit` 으로 쓰는 실행 노드. 실행 출력이 여럿이면 노드가 정한 것들을 차례로 따라간다. */
  private plainNode(
    scope: Scope,
    node: SerializedNode,
    def: NodeDef,
    coerced: Record<string, string>,
    raw: Record<string, string>,
    place: Place
  ): Stmt[] {
    const emit = this.emitFn(def);
    if (!emit) return [];
    const execOutputs = def.outputs.filter(p => p.type === 'exec');
    const outputs: Record<string, string> = {};
    for (const port of def.outputs) {
      if (port.type === 'exec' && execOutputs.length <= 1) continue;
      Object.defineProperty(outputs, port.id, {
        enumerable: true,
        get: () =>
          port.type === 'exec'
            ? this.execFlag(scope, node, port.id)
            : this.outputVar(scope, node, port),
      });
    }
    const text = emit(coerced, this.emitContext(scope, node, raw, outputs));
    const out: Stmt[] = text ? [{k: 'line', text, node: node.id}] : [];
    if (execOutputs.length <= 1) {
      return execOutputs[0]
        ? [...out, ...this.follow(scope, node.id, execOutputs[0].id, place)]
        : out;
    }
    for (const port of execOutputs) {
      const flag = this.execFlag(scope, node, port.id);
      const next = this.follow(scope, node.id, port.id, place);
      if (next.length > 0)
        out.push({k: 'if', arms: [{cond: flag, body: next}], node: node.id});
    }
    return out;
  }

  private execFlag(scope: Scope, node: SerializedNode, port: string): string {
    return this.outputVar(scope, node, port);
  }

  // ── 함수 ─────────────────────────────────────────────────────────────

  private eventFunction(
    node: SerializedNode,
    def: NodeDef,
    scope: Scope,
    fixedName: string | undefined
  ): FunctionDecl | null {
    const b = this.backend;
    const decl = (name: string, params: string[], body: Stmt[]): FunctionDecl => ({
      name,
      params,
      locals: [],
      body,
      exported: true,
      catchReturn: false,
      graphId: scope.graphId,
    });
    switch (node.kind) {
      case 'event/on-start':
        return fixedName
          ? decl(fixedName, [], this.runFrom(scope, node.id, 'exec', TOP))
          : null;
      case 'event/custom': {
        const eventName = String(node.data.values.eventName ?? '').trim();
        const name = this.eventFunctions.get(eventName);
        // 같은 이름의 둘째 이벤트는 부를 수 없다(인터프리터도 첫째를 부른다).
        const first = scope.list.find(
          n =>
            n.kind === 'event/custom' &&
            String(n.data.values.eventName ?? '').trim() === eventName
        );
        if (!name || first !== node) return null;
        const payload = scope.names.make('payload');
        return decl(
          name,
          [payload],
          [
            {
              k: 'assign',
              target: this.outputVar(scope, node, 'payload'),
              value: payload,
              node: node.id,
            },
            ...this.follow(scope, node.id, 'exec', TOP),
          ]
        );
      }
      case 'event/tick': {
        if (!fixedName) return null;
        const {raw} = this.inputs(scope, node, def);
        const tick = this.outputVar(scope, node, 'tick');
        const count = scope.names.make('tick count');
        const ms = scope.names.make('interval ms');
        const i = scope.names.make('i');
        return decl(
          fixedName,
          [],
          [
            {
              k: 'let',
              name: count,
              value: b.call(this.use('tickCount'), [raw.count]),
              node: node.id,
            },
            {
              k: 'let',
              name: ms,
              value: b.call(this.use('tickMs'), [raw.interval]),
              node: node.id,
            },
            {
              k: 'for',
              counter: i,
              from: b.literal(0),
              to: `${count} - 1`,
              last: scope.names.make('last'),
              body: [
                {
                  k: 'if',
                  arms: [
                    {
                      cond: `${i} > 0`,
                      body: [
                        {k: 'line', text: b.awaited(b.call(this.use('sleep'), [ms]))},
                      ],
                    },
                  ],
                },
                {k: 'assign', target: tick, value: i},
                ...this.follow(scope, node.id, 'exec', TOP),
              ],
              node: node.id,
            },
          ]
        );
      }
      default:
        return null;
    }
  }

  private functionDecl(fn: GraphFunction): void {
    const name = this.functionNames.get(fn.id);
    if (!name) return;
    const graph = this.doc.graphs.find(g => g.id === fn.graph) ?? {
      id: fn.graph,
      nodes: [],
      edges: [],
    };
    const build = (catchJumps: boolean) => {
      const scope = this.scope(
        graph.id,
        graph.nodes,
        graph.edges,
        fn,
        this.names.child()
      );
      scope.catchJumps = catchJumps;
      const params = fn.inputs.map(pin => {
        const param = scope.names.make(pin.name, 'input');
        scope.params.set(pin.id, param);
        return param;
      });
      const locals = fn.variables.map(v => {
        const local = scope.names.make(v.name, 'local');
        scope.locals.set(v.id, local);
        return {name: local, value: this.backend.literal(v.value)};
      });
      let body: Stmt[];
      if (fn.pure) {
        const ret = scope.list.find(n => n.kind === FUNCTION_RETURN);
        const retDef = ret ? this.resolver.def(ret, fn.id) : undefined;
        const value = this.returnValue(scope, ret, retDef, fn);
        body = value ? [{k: 'return', value, node: ret?.id}] : [];
      } else {
        const entry = scope.list.find(n => n.kind === FUNCTION_ENTRY);
        body = entry ? this.runFrom(scope, entry.id, 'exec', TOP) : [];
        const fallback = this.returnValue(scope, undefined, undefined, fn);
        body.push(fallback ? {k: 'return', value: fallback} : {k: 'return'});
      }
      return {scope, params, locals, body};
    };
    let built = build(false);
    if (built.scope.jumpThrown) built = build(true);
    const {scope, params, locals, body} = built;
    this.decls.push({
      name,
      params,
      locals: [...locals, ...scope.state],
      body: [...scope.localDecls, ...body],
      exported: true,
      catchReturn: scope.returnThrown,
      comment: fn.description || undefined,
      graphId: scope.graphId,
    });
  }
}
