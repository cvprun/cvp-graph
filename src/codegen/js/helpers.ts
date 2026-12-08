import type {HelperDef} from '@/codegen/backend';

/**
 * 내보낸 JavaScript 가 쓰는 도우미. 쓰인 것만 파일에 든다. 노드의 `run`(src/nodes/)과 같은 뜻이어야 한다 —
 * `src/codegen/js/equivalence.test.ts` 가 노드마다 견준다. 이름은 `$` 로 시작한다(사용자 이름과 겹치지 않는다).
 */
export const JS_HELPERS: Readonly<Record<string, HelperDef>> = {
  host: {
    code: `/** The outside world. main(host) can replace any of these. */
const $host = {
  log(message, level) {
    (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(message);
  },
  now: () => Date.now(),
  random: () => Math.random(),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  fetch: (url, init) => fetch(url, init),
};`,
  },
  log: {
    code: `function $log(message, level = 'info') {
  $host.log(message, level);
}`,
    deps: ['host'],
  },
  logged: {
    code: `function $logged(message, value) {
  $log(message);
  return value;
}`,
    deps: ['log'],
  },
  now: {code: `const $now = () => $host.now();`, deps: ['host']},
  random: {code: `const $random = () => $host.random();`, deps: ['host']},
  randomIn: {
    code: `const $randomIn = (min, max) => min + $host.random() * (max - min);`,
    deps: ['host'],
  },
  sleep: {code: `const $sleep = ms => $host.sleep(ms);`, deps: ['host']},
  Failure: {
    code: `class $Failure extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}`,
  },
  Jump: {
    code: `class $Jump extends Error {
  constructor(jump) {
    super(jump === 'break' ? 'Break outside a loop' : 'Continue outside a loop');
    this.jump = jump;
  }
}`,
  },
  Return: {
    code: `class $Return extends Error {
  constructor(value) {
    super('Return');
    this.value = value;
  }
}`,
  },
  catchable: {
    code: `function $catchable(error) {
  return error instanceof Error && !(error instanceof $Jump) && !(error instanceof $Return);
}`,
    deps: ['Jump', 'Return'],
  },
  num: {code: `const $num = value => Number(value ?? 0);`},
  int: {code: `const $int = value => Math.trunc(Number(value ?? 0));`},
  str: {
    code: `function $str(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}`,
  },
  arr: {code: `const $arr = value => (Array.isArray(value) ? value : []);`},
  obj: {
    code: `const $obj = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};`,
  },
  orDefault: {
    code: `const $orDefault = (value, fallback) => (value !== undefined ? value : fallback);`,
  },
  neg: {code: `const $neg = value => -value;`},
  step: {
    code: `function $step(current, by) {
  const n = Number(current);
  return (Number.isFinite(n) ? n : 0) + by;
}`,
  },
  timerLabel: {
    code: `const $timerLabel = label => String(label ?? '').trim() || 'Timer';`,
  },
  timerText: {code: `const $timerText = (label, ms) => \`\${label}: \${ms} ms\`;`},
  tickCount: {
    code: `function $tickCount(value) {
  const n = Math.trunc(Number(value ?? 0));
  return Number.isFinite(n) ? Math.max(0, Math.min(10000, n)) : 0;
}`,
  },
  tickMs: {
    code: `function $tickMs(value) {
  const seconds = Number(value ?? 0);
  return Number.isFinite(seconds) ? Math.max(0, seconds) * 1000 : 0;
}`,
  },
  parallelLimit: {
    code: `function $parallelLimit(value) {
  const n = Math.trunc(Number(value ?? 4));
  return Number.isFinite(n) ? Math.max(1, Math.min(64, n)) : 4;
}`,
  },
  parallelMap: {
    code: `/** Calls fn for every item, at most limit at a time, and keeps the original order. */
async function $parallelMap(items, limit, fn, arity, single, names) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      const out = await fn(...[items[i], i].slice(0, arity));
      results[i] =
        single !== null
          ? out
          : names
            ? Object.fromEntries(Object.entries(names).map(([id, name]) => [name, out[id]]))
            : undefined;
    }
  };
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, worker));
  return results;
}`,
  },
  // ── 노드 ──
  finite: {code: `const $finite = value => (Number.isFinite(value) ? value : 0);`},
  roundHalfAway: {
    code: `/** Rounds half away from zero on the decimal form of the number. */
function $roundHalfAway(value, digits) {
  if (!Number.isFinite(value)) return 0;
  const d = Math.max(-15, Math.min(15, Number.isFinite(digits) ? Math.trunc(digits) : 0));
  const abs = Math.abs(value);
  if (abs * 10 ** d >= 2 ** 52) return value;
  const text = String(abs);
  const exact = !text.includes('e');
  const shifted = exact ? Number(\`\${text}e\${d}\`) : abs * 10 ** d;
  const rounded = Math.floor(shifted + 0.5);
  const back = exact ? Number(\`\${rounded}e\${-d}\`) : rounded / 10 ** d;
  return Math.sign(value) * back || 0;
}`,
  },
  divide: {code: `const $divide = (a, b) => (b === 0 ? 0 : a / b);`},
  modulo: {code: `const $modulo = (a, b) => (b === 0 ? 0 : a % b);`},
  sqrt: {code: `const $sqrt = value => (value < 0 ? 0 : Math.sqrt(value));`},
  printText: {
    code: `const $printText = message => (typeof message === 'string' ? message : JSON.stringify(message));`,
  },
  format: {
    code: `function $format(template, ...args) {
  return template.replace(/\\{(\\d+)\\}/g, (_, index) => {
    const i = Number(index);
    return i >= 0 && i < args.length ? $str(args[i]) : '';
  });
}`,
    deps: ['str'],
  },
  split: {
    code: `const $split = (value, separator) =>
  separator === '' ? Array.from(value) : value.split(separator);`,
  },
  join: {
    code: `const $join = (array, separator) => array.map($str).join(separator);`,
    deps: ['str'],
  },
  substring: {
    code: `function $substring(value, start, length) {
  const chars = Array.from(value);
  const at = !Number.isFinite(start) ? 0 : start < 0 ? chars.length + start : start;
  const from = Math.max(0, Math.min(chars.length, at));
  const end = length < 0 ? chars.length : Math.min(chars.length, from + length);
  return chars.slice(from, end).join('');
}`,
  },
  replace: {
    code: `const $replace = (value, search, replacement) =>
  search === '' ? value : value.split(search).join(replacement);`,
  },
  changeCase: {
    code: `function $changeCase(value, op) {
  if (op === 'lower') return value.toLowerCase();
  if (op === 'capitalize') return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
  return value.toUpperCase();
}`,
  },
  toString: {
    code: `const $toString = value => (value === undefined || value === null ? '' : String(value));`,
  },
  parseInt: {
    code: `function $parseInt(value) {
  const n = parseInt(String(value ?? ''), 10);
  return Number.isNaN(n) ? 0 : n;
}`,
  },
  parseFloat: {
    code: `function $parseFloat(value) {
  const n = parseFloat(String(value ?? ''));
  return Number.isNaN(n) ? 0 : n;
}`,
  },
  arrayCreate: {
    code: `const $arrayCreate = (...items) => items.filter(v => v !== undefined);`,
  },
  setIndex: {
    code: `function $setIndex(array, index, item) {
  if (!(index >= 0 && index <= array.length)) return array;
  const next = [...array];
  next[index] = item;
  return next;
}`,
  },
  removeAt: {
    code: `function $removeAt(array, at) {
  const index = at < 0 ? array.length + at : at;
  if (!(index >= 0 && index < array.length)) return {array, item: undefined};
  return {array: [...array.slice(0, index), ...array.slice(index + 1)], item: array[index]};
}`,
  },
  filter: {
    code: `function $filter(array, op, operand) {
  return array.filter(item => {
    switch (op) {
      case 'not-empty':
        return item !== undefined && item !== null && item !== '';
      case 'equal':
        return item === operand;
      case 'not-equal':
        return item !== operand;
      case 'greater':
        return Number(item) > Number(operand);
      case 'greater-equal':
        return Number(item) >= Number(operand);
      case 'less':
        return Number(item) < Number(operand);
      case 'less-equal':
        return Number(item) <= Number(operand);
      default:
        return Boolean(item);
    }
  });
}`,
  },
  map: {
    code: `function $map(array, op, operand) {
  return array.map(item => {
    switch (op) {
      case 'add':
        return Number(item) + Number(operand);
      case 'multiply':
        return Number(item) * Number(operand);
      case 'get-property':
        return typeof item !== 'object' || item === null ? undefined : item[String(operand)];
      default:
        return String(item);
    }
  });
}`,
  },
  reduce: {
    code: `function $reduce(array, op, initial) {
  const items = array.map(value => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  });
  if (op === 'count') return array.length;
  if (items.length === 0) return initial;
  switch (op) {
    case 'product':
      return items.reduce((a, b) => a * b, 1);
    case 'min':
      return Math.min(...items);
    case 'max':
      return Math.max(...items);
    case 'average':
      return items.reduce((a, b) => a + b, 0) / items.length;
    default:
      return items.reduce((a, b) => a + b, 0);
  }
}`,
  },
  compare: {
    code: `/** Numbers by size, then everything else as strings by code point. */
function $compare(a, b) {
  const an = typeof a === 'number';
  const bn = typeof b === 'number';
  if (an && bn) return a - b;
  if (an !== bn) return an ? -1 : 1;
  const as = typeof a === 'string' ? a : (JSON.stringify(a) ?? '');
  const bs = typeof b === 'string' ? b : (JSON.stringify(b) ?? '');
  return as < bs ? -1 : as > bs ? 1 : 0;
}`,
  },
  sort: {
    code: `function $sort(array, key, descending) {
  const pick = item =>
    key && typeof item === 'object' && item !== null && Object.hasOwn(item, key) ? item[key] : item;
  const sign = descending ? -1 : 1;
  return [...array].sort((a, b) => sign * $compare(pick(a), pick(b)));
}`,
    deps: ['compare'],
  },
  objectCreate: {
    code: `function $objectCreate(...pairs) {
  let object = {};
  for (let i = 0; i < pairs.length; i += 2) {
    if (pairs[i] !== '') object = {...object, [pairs[i]]: pairs[i + 1]};
  }
  return object;
}`,
  },
  objectGet: {
    code: `function $objectGet(object, key) {
  const found = Object.hasOwn(object, key);
  return {value: found ? object[key] : undefined, found};
}`,
  },
  objectSet: {
    code: `const $objectSet = (object, key, value) => ({...object, [key]: value});`,
  },
  http: {
    code: `/** HTTP request: 2xx succeeds; other responses, errors and timeouts fail. */
async function $http(url, method, headers, body, timeout) {
  const fail = (error, status = 0) => ({ok: false, status, data: undefined, headers: {}, error});
  const seconds = Math.min(300, Math.max(0.1, Number.isFinite(timeout) ? timeout : 30));
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, seconds * 1000);
  try {
    const sent = {};
    for (const [k, v] of Object.entries(headers)) if (v !== undefined && v !== null) sent[k] = $str(v);
    const init = {method, headers: sent, signal: controller.signal};
    if (method !== 'GET' && body !== undefined && body !== null && body !== '') {
      if (typeof body === 'string') init.body = body;
      else {
        init.body = JSON.stringify(body);
        if (!Object.keys(sent).some(k => k.toLowerCase() === 'content-type')) {
          sent['content-type'] = 'application/json';
        }
      }
    }
    const response = await $host.fetch(url, init);
    const text = await response.text();
    if (new TextEncoder().encode(text).length > 4 * 1024 * 1024) {
      return fail(\`Response is larger than \${4 * 1024 * 1024} bytes\`, response.status);
    }
    const received = {};
    response.headers.forEach((value, k) => {
      received[k] = value;
    });
    let data = text;
    if (/json/i.test(response.headers.get('content-type') ?? '') || /^\\s*[[{]/.test(text)) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    const ok = response.status >= 200 && response.status < 300;
    return {ok, status: response.status, data, headers: received, error: ok ? '' : \`HTTP \${response.status}\`};
  } catch (error) {
    if (timedOut) return fail(\`Timed out after \${seconds} s\`);
    return fail(error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timer);
  }
}`,
    deps: ['host', 'str'],
  },
};
