import type {Backend} from '@/codegen/backend';
import type {FunctionDecl, ModuleIr, Stmt} from '@/codegen/ir';
import {JS_HELPERS} from '@/codegen/js/helpers';
import type {CodeMapEntry} from '@/codegen/types';

/** 이름으로 쓰지 않는 낱말(예약어 · 내보낸 코드가 쓰는 전역). 공백으로 나눈다. */
const RESERVED = (
  'await break case catch class const continue debugger default delete do else enum ' +
  'export extends false finally for function if implements import in instanceof ' +
  'interface let new null package private protected public return static super ' +
  'switch this throw true try typeof var void while with yield async of arguments ' +
  'eval undefined NaN Infinity main console globalThis Math Number String Boolean ' +
  'Array Object JSON Promise Error Date fetch setTimeout clearTimeout'
).split(' ');

/** JavaScript 의 값 글자. `undefined` · NaN · 무한대 · -0 도 쓴다. `__proto__` 키는 계산된 키로 쓴다. */
export function jsLiteral(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (value === Infinity) return 'Infinity';
    if (value === -Infinity) return '-Infinity';
    if (Object.is(value, -0)) return '-0';
    return String(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean')
    return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(jsLiteral).join(', ')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).map(([k, v]) => {
      const name = k === '__proto__' ? `[${JSON.stringify(k)}]` : propertyKey(k);
      return `${name}: ${jsLiteral(v)}`;
    });
    return entries.length === 0 ? '{}' : `{${entries.join(', ')}}`;
  }
  return 'undefined';
}

function propertyKey(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
}

class Printer {
  readonly lines: string[] = [];
  readonly map: CodeMapEntry[] = [];
  private depth = 0;
  private readonly graphId: string;

  constructor(graphId = 'main') {
    this.graphId = graphId;
  }

  line(text = ''): void {
    if (text === '') {
      this.lines.push('');
      return;
    }
    for (const part of text.split('\n'))
      this.lines.push(`${'  '.repeat(this.depth)}${part}`);
  }

  indent(fn: () => void): void {
    this.depth++;
    fn();
    this.depth--;
  }

  /** `node` 가 만든 줄을 기록한다. */
  mark(graphId: string, node: string | undefined, fn: () => void): void {
    const from = this.lines.length + 1;
    fn();
    if (node) this.map.push({graphId, nodeId: node, from, to: this.lines.length});
  }

  get graph(): string {
    return this.graphId;
  }
}

const statement = (text: string) => {
  const plain = unwrap(text);
  return /[;}]$/.test(plain.trimEnd()) ? plain : `${plain};`;
};

/** 바깥 괄호 한 겹이 식 전체를 싸면 벗긴다. */
export function unwrap(expr: string): string {
  const text = expr.trim();
  if (!text.startsWith('(') || !text.endsWith(')')) return expr;
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      depth--;
      if (depth === 0) return i === text.length - 1 ? text.slice(1, -1) : expr;
    }
  }
  return expr;
}

function printBody(p: Printer, graphId: string, body: Stmt[]): void {
  for (const stmt of body) printStmt(p, graphId, stmt);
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

function printStmt(p: Printer, graphId: string, stmt: Stmt): void {
  const node = 'node' in stmt ? stmt.node : undefined;
  p.mark(graphId, node, () => {
    switch (stmt.k) {
      case 'line':
        p.line(statement(stmt.text));
        return;
      case 'assign':
        p.line(`${stmt.target} = ${unwrap(stmt.value)};`);
        return;
      case 'let':
        p.line(`let ${stmt.name} = ${unwrap(stmt.value)};`);
        return;
      case 'comment':
        p.line(`// ${stmt.text}`);
        return;
      case 'if': {
        const trimmed = trimArms(stmt);
        if (!trimmed) return;
        const {arms, otherwise} = trimmed;
        if (arms.length === 0 && otherwise) {
          printBody(p, graphId, otherwise);
          return;
        }
        arms.forEach((arm, i) => {
          p.line(`${i === 0 ? 'if' : '} else if'} (${unwrap(arm.cond)}) {`);
          p.indent(() => printBody(p, graphId, arm.body));
        });
        if (otherwise) {
          p.line('} else {');
          p.indent(() => printBody(p, graphId, otherwise));
        }
        p.line('}');
        return;
      }
      case 'for':
        p.line(
          `for (let ${stmt.counter} = ${stmt.from}, ${stmt.last} = ${stmt.to}; ${stmt.counter} <= ${stmt.last}; ${stmt.counter}++) {`
        );
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line('}');
        return;
      case 'forEach':
        p.line(
          `for (const [${stmt.index}, ${stmt.item}] of ${stmt.array}.entries()) {`
        );
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line('}');
        return;
      case 'while':
        p.line(`while (${unwrap(stmt.cond)}) {`);
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line('}');
        return;
      case 'doWhile':
        p.line('do {');
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line(`} while (${unwrap(stmt.cond)});`);
        return;
      case 'break':
        p.line('break;');
        return;
      case 'continue':
        p.line('continue;');
        return;
      case 'try':
        p.line('try {');
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line(`} catch (${stmt.error}) {`);
        p.indent(() => {
          p.line(`if (${stmt.rethrowIf}) throw ${stmt.error};`);
          printBody(p, graphId, stmt.handler);
        });
        p.line('}');
        return;
      case 'catchJumps':
        p.line('try {');
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line(`} catch (${stmt.error}) {`);
        p.indent(() => {
          p.line(`if (!(${stmt.error} instanceof $Jump)) throw ${stmt.error};`);
          p.line(`if (${stmt.error}.jump === 'break') break;`);
        });
        p.line('}');
        return;
      case 'return':
        p.line(stmt.value ? `return ${unwrap(stmt.value)};` : 'return;');
        return;
      case 'throw':
        p.line(`throw ${unwrap(stmt.value)};`);
        return;
      case 'local':
        p.line(`async function ${stmt.name}() {`);
        p.indent(() => printBody(p, graphId, stmt.body));
        p.line('}');
        return;
      case 'parallel': {
        if (stmt.race !== undefined) {
          if (stmt.branches.length === 0) {
            p.line(`${stmt.race} = -1;`);
            return;
          }
          p.line(`${stmt.race} = await Promise.race([`);
        } else {
          p.line('await Promise.all([');
        }
        p.indent(() => {
          stmt.branches.forEach((branch, i) => {
            p.line('(async () => {');
            p.indent(() => {
              printBody(p, graphId, branch);
              if (stmt.race !== undefined) p.line(`return ${stmt.ids?.[i] ?? i};`);
            });
            p.line('})(),');
          });
        });
        p.line(']);');
        return;
      }
    }
  });
}

function printFunction(p: Printer, decl: FunctionDecl): void {
  if (decl.comment) p.line(`/** ${decl.comment.replace(/\*\//g, '* /')} */`);
  p.line(
    `${decl.exported ? 'export ' : ''}async function ${decl.name}(${decl.params.join(', ')}) {`
  );
  p.indent(() => {
    for (const local of decl.locals) p.line(`let ${local.name} = ${local.value};`);
    if (decl.catchReturn) {
      p.line('try {');
      p.indent(() => printBody(p, decl.graphId, decl.body));
      p.line('} catch (signal) {');
      p.indent(() => {
        p.line('if (signal instanceof $Return) return signal.value;');
        p.line('throw signal;');
      });
      p.line('}');
    } else {
      printBody(p, decl.graphId, decl.body);
    }
  });
  p.line('}');
}

export const jsBackend: Backend = {
  language: 'js',
  style: 'camel',
  reserved: RESERVED,
  helpers: JS_HELPERS,
  helperName: name => (name === 'host' ? '$host' : `$${name}`),
  literal: jsLiteral,
  wrap: expr => wrap(expr),
  coerce(type, expr, helper) {
    switch (type) {
      case 'boolean':
        return `Boolean(${expr})`;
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
  truthy: expr => expr,
  not: expr => `!${wrap(expr)}`,
  same: (a, b) => `${wrap(a)} === ${wrap(b)}`,
  member: (expr, key) =>
    /^[A-Za-z_$][\w$]*$/.test(key)
      ? `${wrap(expr)}.${key}`
      : `${wrap(expr)}[${JSON.stringify(key)}]`,
  object: entries =>
    entries.length === 0
      ? '{}'
      : `{${entries.map(([k, v]) => `${k === '__proto__' ? `[${JSON.stringify(k)}]` : propertyKey(k)}: ${v}`).join(', ')}}`,
  array: items => `[${items.join(', ')}]`,
  call: (fn, args) => `${fn}(${args.join(', ')})`,
  awaited: expr => `(await ${expr})`,
  failure: (message, code, helper) =>
    `new ${helper('Failure')}(${message}, ${JSON.stringify(code)})`,
  jump: (kind, helper) => `new ${helper('Jump')}(${JSON.stringify(kind)})`,
  returning: (value, helper) => `new ${helper('Return')}(${value || 'undefined'})`,
  errorMessage: error => `${error}.message`,
  missing: 'undefined',
  print(module: ModuleIr, helperCode: string[]) {
    const p = new Printer();
    p.line(`// ${module.name}`);
    p.line(
      '// Generated by @cvprun/graph. Run it with `node <file>.mjs`, or import it and call main().'
    );
    p.line();
    for (const code of helperCode) {
      p.line(code);
      p.line();
    }
    if (module.globals.length > 0) {
      for (const g of module.globals) {
        p.line(
          `let ${g.name} = ${g.value};${g.comment && g.comment !== g.name ? ` // ${g.comment.replace(/\n/g, ' ')}` : ''}`
        );
      }
      p.line();
    }
    for (const decl of module.functions) {
      printFunction(p, decl);
      p.line();
    }
    p.line(
      '/** Runs every start event, then every tick event. Returns the error that stopped the run, if any. */'
    );
    p.line('export async function main(host = {}) {');
    p.indent(() => {
      p.line('Object.assign($host, host);');
      p.line('try {');
      p.indent(() => {
        for (const entry of module.entries) p.line(`await ${entry}();`);
      });
      p.line('} catch (error) {');
      p.indent(() => {
        p.line(
          "$host.log(error instanceof Error ? error.message : String(error), 'error');"
        );
        p.line('return error;');
      });
      p.line('}');
      p.line('return undefined;');
    });
    p.line('}');
    p.line();
    p.line(
      'if (import.meta.filename !== undefined && import.meta.filename === globalThis.process?.argv?.[1]) {'
    );
    p.indent(() => {
      p.line('if ((await main()) !== undefined) globalThis.process.exitCode = 1;');
    });
    p.line('}');
    return {code: `${p.lines.join('\n')}\n`, map: p.map};
  },
};

/** 다른 식 안에 넣을 때 괄호가 필요하면 싼다. */
export function wrap(expr: string): string {
  return isAtomic(expr) ? expr : `(${expr})`;
}

/** 이름 · 수 · 글자 · 부르기 · 괄호처럼 한 덩어리인 식인가. */
export function isAtomic(expr: string): boolean {
  const text = expr.trim();
  if (/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(text)) return true;
  if (/^\d+(\.\d+)?(e[+-]?\d+)?$/.test(text)) return true;
  // 앞의 이름(없어도 된다) 뒤 괄호 · 대괄호가 끝까지 하나로 닫히는가.
  const head = /^[A-Za-z_$][\w$.]*/.exec(text)?.[0] ?? '';
  const rest = text.slice(head.length);
  if (rest === '' || (!'([{"\''.includes(rest[0]) && rest[0] !== '`')) return false;
  return closesAtEnd(rest);
}

function closesAtEnd(text: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) {
        quote = null;
        if (depth === 0 && i !== text.length - 1) return false;
      }
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      depth--;
      if (depth === 0) {
        // 닫힌 뒤 이어지는 부르기 · 속성은 한 덩어리다.
        const tail = text.slice(i + 1);
        if (tail === '') return true;
        if (/^(\.[A-Za-z_$][\w$]*)/.test(tail) || '(['.includes(tail[0])) {
          const m = /^(\.[A-Za-z_$][\w$]*)*/.exec(tail)?.[0] ?? '';
          return tail.length === m.length || closesAtEnd(tail.slice(m.length));
        }
        return false;
      }
    }
  }
  return (
    depth === 0 &&
    quote === null &&
    text.length > 0 &&
    (text[0] === '"' || text[0] === "'")
  );
}
