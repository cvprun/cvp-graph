import type {Backend} from '@/codegen/backend';
import type {FunctionDecl, ModuleIr, Stmt} from '@/codegen/ir';
import {Printer, unwrap, wrap} from '@/codegen/printer';
import {PY_HELPERS} from '@/codegen/python/helpers';

/** 이름으로 쓰지 않는 낱말(예약어 · 내장 이름 · 가져오는 모듈). 공백으로 나눈다. */
const RESERVED = (
  'False None True and as assert async await break class continue def del elif else ' +
  'except finally for from global if import in is lambda nonlocal not or pass raise ' +
  'return try while with yield match case type print len str int float bool list ' +
  'dict set tuple range enumerate min max abs sum sorted round object Exception ' +
  'BaseException isinstance id input open iter next map filter zip any all hash ' +
  'format repr chr ord vars dir super property asyncio json math re sys time random ' +
  'urllib functools main'
).split(' ');

/** Python 의 값 글자. `undefined` 와 `null` 은 모두 `None` 이다. */
export function pyLiteral(value: unknown): string {
  if (value === undefined || value === null) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'float("nan")';
    if (value === Infinity) return 'float("inf")';
    if (value === -Infinity) return '-float("inf")';
    if (Object.is(value, -0)) return '-0.0';
    const text = String(value);
    // 1e+21 · 1e-7 은 Python 에서 float 다. 정수 글자는 int 로 둔다.
    return text;
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(pyLiteral).join(', ')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).map(
      ([k, v]) => `${JSON.stringify(k)}: ${pyLiteral(v)}`
    );
    return `{${entries.join(', ')}}`;
  }
  return 'None';
}

const KEYWORD_VALUES = new Set(['None', 'True', 'False']);

/** 한 함수(이벤트 · 함수 · 지역 함수 · 병렬 가지)를 쓸 때 아는 것. */
interface Context {
  graphId: string;
  /** 모듈 변수. 함수 안에서 바꾸면 `global` 이 필요하다. */
  globals: ReadonlySet<string>;
  /** 둘러싼 함수들의 이름. 안쪽 함수에서 바꾸면 `nonlocal` 이 필요하다. */
  enclosing: ReadonlySet<string>;
  /** 병렬 가지 함수의 번호. */
  branches: {n: number};
}

const ASSIGN_LINE = /^\s*([A-Za-z_]\w*)\s*=(?!=)/;

/** 이 함수 몸통에서 값을 넣는 이름(안쪽 함수는 빼고). */
function assignedNames(body: readonly Stmt[], into = new Set<string>()): Set<string> {
  for (const stmt of body) {
    switch (stmt.k) {
      case 'assign':
        into.add(stmt.target);
        break;
      case 'let':
        into.add(stmt.name);
        break;
      case 'line':
        for (const line of stmt.text.split('\n')) {
          const m = ASSIGN_LINE.exec(line);
          if (m) into.add(m[1]);
        }
        break;
      case 'if':
        for (const arm of stmt.arms) assignedNames(arm.body, into);
        if (stmt.otherwise) assignedNames(stmt.otherwise, into);
        break;
      case 'for':
        into.add(stmt.counter);
        assignedNames(stmt.body, into);
        break;
      case 'forEach':
        into.add(stmt.index).add(stmt.item);
        assignedNames(stmt.body, into);
        break;
      case 'while':
        assignedNames(stmt.body, into);
        break;
      case 'doWhile':
        into.add(stmt.first);
        assignedNames(stmt.body, into);
        break;
      case 'try':
        into.add(stmt.error);
        assignedNames(stmt.body, into);
        assignedNames(stmt.handler, into);
        break;
      case 'catchJumps':
        into.add(stmt.error);
        assignedNames(stmt.body, into);
        break;
      case 'parallel':
        if (stmt.race !== undefined) into.add(stmt.race);
        break;
      default:
        break;
    }
  }
  return into;
}

/** `global` · `nonlocal` 선언과, 안쪽 함수에 넘길 둘러싼 이름. */
function declarations(
  p: Printer,
  ctx: Context,
  bound: readonly string[],
  body: readonly Stmt[]
): Context {
  const assigned = assignedNames(body);
  for (const name of bound) assigned.add(name);
  const globals = [...assigned].filter(name => ctx.globals.has(name)).sort();
  const nonlocals = [...assigned]
    .filter(
      name => !ctx.globals.has(name) && ctx.enclosing.has(name) && !bound.includes(name)
    )
    .sort();
  if (globals.length > 0) p.line(`global ${globals.join(', ')}`);
  if (nonlocals.length > 0) p.line(`nonlocal ${nonlocals.join(', ')}`);
  const enclosing = new Set(ctx.enclosing);
  for (const name of assigned) if (!ctx.globals.has(name)) enclosing.add(name);
  return {...ctx, enclosing};
}

/** 빈 끝 갈래를 지운다. 모두 비면 null. */
function trimArms(stmt: Extract<Stmt, {k: 'if'}>) {
  const arms = [...stmt.arms];
  const otherwise =
    stmt.otherwise && stmt.otherwise.length > 0 ? stmt.otherwise : undefined;
  if (!otherwise)
    while (arms.length > 0 && arms[arms.length - 1].body.length === 0) arms.pop();
  if (arms.length === 0 && !otherwise) return null;
  return {arms, otherwise};
}

function printBody(p: Printer, ctx: Context, body: readonly Stmt[]): void {
  const before = p.lines.length;
  for (const stmt of body) printStmt(p, ctx, stmt);
  if (p.lines.length === before) p.line('pass');
}

/** `async def name():` 와 그 몸통. 안쪽 함수다. */
function printNested(
  p: Printer,
  ctx: Context,
  name: string,
  body: readonly Stmt[]
): void {
  p.line(`async def ${name}():`);
  p.indent(() => {
    const inner = declarations(p, ctx, [], body);
    printBody(p, inner, body);
  });
}

function cond(expr: string): string {
  return unwrap(expr);
}

function printStmt(p: Printer, ctx: Context, stmt: Stmt): void {
  const node = 'node' in stmt ? stmt.node : undefined;
  p.mark(ctx.graphId, node, () => {
    switch (stmt.k) {
      case 'line':
        p.line(unwrap(stmt.text));
        return;
      case 'assign':
        p.line(`${stmt.target} = ${unwrap(stmt.value)}`);
        return;
      case 'let':
        p.line(`${stmt.name} = ${unwrap(stmt.value)}`);
        return;
      case 'comment':
        p.line(`# ${stmt.text}`);
        return;
      case 'if': {
        const trimmed = trimArms(stmt);
        if (!trimmed) return;
        const {arms, otherwise} = trimmed;
        if (arms.length === 0 && otherwise) {
          printBody(p, ctx, otherwise);
          return;
        }
        arms.forEach((arm, i) => {
          p.line(`${i === 0 ? 'if' : 'elif'} ${cond(arm.cond)}:`);
          p.indent(() => printBody(p, ctx, arm.body));
        });
        if (otherwise) {
          p.line('else:');
          p.indent(() => printBody(p, ctx, otherwise));
        }
        return;
      }
      case 'for': {
        const literal = /^-?\d+$/;
        const range =
          literal.test(stmt.from) && literal.test(stmt.to)
            ? `range(${stmt.from}, ${Number(stmt.to) + 1})`
            : `_range(${unwrap(stmt.from)}, ${unwrap(stmt.to)})`;
        p.line(`for ${stmt.counter} in ${range}:`);
        p.indent(() => printBody(p, ctx, stmt.body));
        return;
      }
      case 'forEach':
        p.line(`for ${stmt.index}, ${stmt.item} in enumerate(${unwrap(stmt.array)}):`);
        p.indent(() => printBody(p, ctx, stmt.body));
        return;
      case 'while':
        p.line(`while ${cond(stmt.cond)}:`);
        p.indent(() => printBody(p, ctx, stmt.body));
        return;
      case 'doWhile':
        // 본문을 먼저 한 번 돈다. `continue` 도 조건을 거친다.
        p.line(`${stmt.first} = True`);
        p.line(`while ${stmt.first} or ${wrap(stmt.cond)}:`);
        p.indent(() => {
          p.line(`${stmt.first} = False`);
          printBody(p, ctx, stmt.body);
        });
        return;
      case 'break':
        p.line('break');
        return;
      case 'continue':
        p.line('continue');
        return;
      case 'try':
        p.line('try:');
        p.indent(() => printBody(p, ctx, stmt.body));
        p.line(`except Exception as ${stmt.error}:`);
        p.indent(() => {
          p.line(`if ${cond(stmt.rethrowIf)}:`);
          p.indent(() => p.line('raise'));
          printBody(p, ctx, stmt.handler);
        });
        return;
      case 'catchJumps':
        p.line('try:');
        p.indent(() => printBody(p, ctx, stmt.body));
        p.line(`except _Jump as ${stmt.error}:`);
        p.indent(() => {
          p.line(`if ${stmt.error}.jump == "break":`);
          p.indent(() => p.line('break'));
        });
        return;
      case 'return':
        p.line(stmt.value ? `return ${unwrap(stmt.value)}` : 'return');
        return;
      case 'throw':
        p.line(`raise ${unwrap(stmt.value)}`);
        return;
      case 'local':
        printNested(p, ctx, stmt.name, stmt.body);
        return;
      case 'parallel': {
        if (stmt.race !== undefined && stmt.branches.length === 0) {
          p.line(`${stmt.race} = -1`);
          return;
        }
        const names = stmt.branches.map((branch, i) => {
          const name = `_branch_${++ctx.branches.n}`;
          const body =
            stmt.race !== undefined
              ? [...branch, {k: 'return', value: String(stmt.ids?.[i] ?? i)} as Stmt]
              : branch;
          printNested(p, ctx, name, body);
          return `${name}()`;
        });
        if (stmt.race !== undefined) {
          p.line(`${stmt.race} = await _race(${names.join(', ')})`);
        } else {
          p.line(`await _all(${names.join(', ')})`);
        }
        return;
      }
    }
  });
}

function printFunction(p: Printer, ctx: Context, decl: FunctionDecl): void {
  p.line(`async def ${decl.name}(${decl.params.join(', ')}):`);
  p.indent(() => {
    if (decl.comment) p.line(JSON.stringify(decl.comment).replace(/^"|"$/g, '"""'));
    const bound = [...decl.params, ...decl.locals.map(l => l.name)];
    const inner = declarations(p, {...ctx, graphId: decl.graphId}, bound, decl.body);
    for (const local of decl.locals) p.line(`${local.name} = ${local.value}`);
    if (decl.catchReturn) {
      p.line('try:');
      p.indent(() => printBody(p, inner, decl.body));
      p.line('except _Return as signal:');
      p.indent(() => p.line('return signal.value'));
    } else {
      printBody(p, inner, decl.body);
    }
  });
}

export const pythonBackend: Backend = {
  language: 'python',
  style: 'snake',
  reserved: RESERVED,
  helpers: PY_HELPERS,
  helperName: name =>
    /^[A-Z]/.test(name)
      ? `_${name}`
      : `_${name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}`,
  literal: pyLiteral,
  wrap,
  coerce(type, expr, helper) {
    switch (type) {
      case 'boolean':
        return `${helper('truthy')}(${expr})`;
      case 'integer':
        return `${helper('int')}(${expr})`;
      case 'float':
        return `${helper('num')}(${expr})`;
      case 'string':
        return `${helper('str')}(${expr})`;
      case 'array':
        return `${helper('arr')}(${expr})`;
      case 'object':
        return `${helper('obj')}(${expr})`;
      default:
        return expr;
    }
  },
  truthy: (expr, helper) =>
    expr === 'True' || expr === 'False' ? expr : `${helper('truthy')}(${unwrap(expr)})`,
  not: expr => `not ${wrap(expr)}`,
  same: (a, b) =>
    KEYWORD_VALUES.has(b) ? `${wrap(a)} is ${b}` : `${wrap(a)} == ${wrap(b)}`,
  member: (expr, key) => `${wrap(expr)}[${JSON.stringify(key)}]`,
  object: entries =>
    `{${entries.map(([k, v]) => `${JSON.stringify(k)}: ${v}`).join(', ')}}`,
  array: items => `[${items.join(', ')}]`,
  call: (fn, args) => `${fn}(${args.join(', ')})`,
  awaited: expr => `(await ${expr})`,
  failure: (message, code, helper) =>
    `${helper('Failure')}(${message}, ${JSON.stringify(code)})`,
  jump: (kind, helper) => `${helper('Jump')}(${JSON.stringify(kind)})`,
  returning: (value, helper) => `${helper('Return')}(${value || 'None'})`,
  errorMessage: error => `str(${error})`,
  missing: 'None',
  helpersFor(stmt) {
    if (stmt.k === 'for' && !(/^-?\d+$/.test(stmt.from) && /^-?\d+$/.test(stmt.to)))
      return ['range'];
    if (stmt.k === 'parallel') return [stmt.race !== undefined ? 'race' : 'all'];
    if (stmt.k === 'catchJumps') return ['Jump'];
    return [];
  },
  print(module: ModuleIr, helperCode: string[]) {
    const p = new Printer('    ');
    const imports = new Set(['asyncio', 'sys']);
    for (const name of module.helpers) {
      for (const m of PY_HELPERS[name].imports ?? []) imports.add(m);
    }
    p.line(`# ${module.name}`);
    p.line(
      '# Generated by @cvprun/graph. Run it with `python3 <file>.py` (3.10 or later), or import it and call main().'
    );
    for (const m of [...imports].sort()) p.line(`import ${m}`);
    p.line();
    for (const code of helperCode) {
      p.line();
      p.line(code);
      p.line();
    }
    if (module.globals.length > 0) {
      p.line();
      for (const g of module.globals) {
        const note =
          g.comment && g.comment !== g.name
            ? `  # ${g.comment.replace(/\n/g, ' ')}`
            : '';
        p.line(`${g.name} = ${g.value}${note}`);
      }
    }
    const ctx: Context = {
      graphId: 'main',
      globals: new Set(module.globals.map(g => g.name)),
      enclosing: new Set(),
      branches: {n: 0},
    };
    for (const decl of module.functions) {
      p.line();
      p.line();
      printFunction(p, ctx, decl);
    }
    p.line();
    p.line();
    p.line('async def main(host=None):');
    p.indent(() => {
      p.line(
        '"""Runs every start event, then every tick event. Returns the error that stopped the run, if any."""'
      );
      p.line('_host.update(host or {})');
      p.line('try:');
      p.indent(() => {
        for (const entry of module.entries) p.line(`await ${entry}()`);
        if (module.entries.length === 0) p.line('pass');
      });
      p.line('except Exception as error:');
      p.indent(() => {
        p.line('_host["log"](str(error), "error")');
        p.line('return error');
      });
      p.line('return None');
    });
    p.line();
    p.line();
    p.line('if __name__ == "__main__":');
    p.indent(() => p.line('sys.exit(1 if asyncio.run(main()) is not None else 0)'));
    return {code: `${p.lines.join('\n')}\n`, map: p.map};
  },
};
