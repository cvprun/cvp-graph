import type {HelperDef} from '@/codegen/backend';

/**
 * 내보낸 Python 이 쓰는 도우미. 쓰인 것만 파일에 든다. 이름(키)은 JavaScript 도우미(`js/helpers.ts`)와 같고, 뜻도
 * 같다: JavaScript 의 수 · 글자 · 참거짓 규칙을 따른다(나눗셈 · 나머지 · 반올림 · 수의 글자 · `==`). Python 에는
 * `undefined` 가 없어 `null` 과 함께 `None` 이다.
 */
export const PY_HELPERS: Readonly<Record<string, HelperDef>> = {
  host: {
    code: `def _default_log(message, level):
    print(message, file=sys.stderr if level in ("warn", "error") else sys.stdout)


async def _default_sleep(ms):
    await asyncio.sleep(ms / 1000)


# The outside world. main(host) can replace any of these.
_host = {
    "log": _default_log,
    "now": lambda: int(time.time() * 1000),
    "random": random.random,
    "sleep": _default_sleep,
    "fetch": None,
}`,
    imports: ['asyncio', 'random', 'sys', 'time'],
  },
  log: {
    code: `def _log(message, level="info"):
    _host["log"](message, level)`,
    deps: ['host'],
  },
  logged: {
    code: `def _logged(message, value):
    _log(message)
    return value`,
    deps: ['log'],
  },
  now: {code: `def _now():\n    return _host["now"]()`, deps: ['host']},
  random: {code: `def _random():\n    return _host["random"]()`, deps: ['host']},
  randomIn: {
    code: `def _random_in(low, high):
    return low + _host["random"]() * (high - low)`,
    deps: ['host'],
  },
  sleep: {code: `async def _sleep(ms):\n    await _host["sleep"](ms)`, deps: ['host']},
  Failure: {
    code: `class _Failure(Exception):
    def __init__(self, message, code):
        super().__init__(message)
        self.code = code`,
  },
  Jump: {
    code: `class _Jump(Exception):
    def __init__(self, jump):
        super().__init__("Break outside a loop" if jump == "break" else "Continue outside a loop")
        self.jump = jump`,
  },
  Return: {
    code: `class _Return(Exception):
    def __init__(self, value):
        super().__init__("Return")
        self.value = value`,
  },
  catchable: {
    code: `def _catchable(error):
    return not isinstance(error, (_Jump, _Return))`,
    deps: ['Jump', 'Return'],
  },
  isNum: {
    code: `def _is_num(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)`,
  },
  numText: {
    code: `def _num_text(value):
    """A number as JavaScript writes it: 2 not 2.0, 1e+21, 1e-7, NaN, Infinity."""
    if value != value:
        return "NaN"
    if value in (math.inf, -math.inf):
        return "Infinity" if value > 0 else "-Infinity"
    if value == 0:
        return "0"
    if isinstance(value, int) and abs(value) < 10**21:
        return str(value)
    text = repr(float(value))
    sign = "-" if text.startswith("-") else ""
    mantissa, _, exponent = text.lstrip("-").partition("e")
    whole, _, fraction = mantissa.partition(".")
    raw = whole + fraction
    digits = raw.lstrip("0")
    n = len(whole) + (int(exponent) if exponent else 0) - (len(raw) - len(digits))
    digits = digits.rstrip("0") or "0"
    k = len(digits)
    if k <= n <= 21:
        return sign + digits + "0" * (n - k)
    if 0 < n <= 21:
        return sign + digits[:n] + "." + digits[n:]
    if -6 < n <= 0:
        return sign + "0." + "0" * -n + digits
    e = n - 1
    rest = "." + digits[1:] if k > 1 else ""
    return f"{sign}{digits[0]}{rest}e{'+' if e >= 0 else '-'}{abs(e)}"`,
    imports: ['math'],
  },
  json: {
    code: `def _json(value):
    """JSON.stringify: no spaces, numbers as JavaScript writes them."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if _is_num(value):
        return _num_text(value) if math.isfinite(value) else "null"
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(_json(item) for item in value) + "]"
    if isinstance(value, dict):
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + _json(value[k]) for k in _keys(value)) + "}"
    return "null"`,
    deps: ['isNum', 'numText', 'keys'],
    imports: ['json', 'math'],
  },
  keys: {
    code: `def _keys(obj):
    """Keys in JavaScript order: whole-number keys first and in order, then the rest as added."""
    numbers = sorted((k for k in obj if re.fullmatch(r"0|[1-9]\\d{0,9}", k) and int(k) < 2**32 - 1), key=int)
    return numbers + [k for k in obj if k not in numbers]`,
    imports: ['re'],
  },
  str: {
    code: `def _str(value):
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if _is_num(value):
        return _num_text(value)
    return _json(value)`,
    deps: ['isNum', 'numText', 'json'],
  },
  toString: {
    code: `def _to_string(value):
    """String(value), with null and undefined as ''."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if _is_num(value):
        return _num_text(value)
    if isinstance(value, list):
        return ",".join(_to_string(item) for item in value)
    return "[object Object]"`,
    deps: ['isNum', 'numText'],
  },
  parseNumber: {
    code: `def _parse_number(text):
    """Number(text): '' is 0, anything that is not a whole number is NaN."""
    text = text.strip()
    if text == "":
        return 0
    if re.fullmatch(r"[+-]?Infinity", text):
        return -math.inf if text.startswith("-") else math.inf
    for prefix, base in (("0x", 16), ("0o", 8), ("0b", 2)):
        if text[:2].lower() == prefix:
            try:
                return int(text[2:], base)
            except ValueError:
                return math.nan
    if re.fullmatch(r"[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?", text):
        return float(text)
    return math.nan`,
    imports: ['math', 're'],
  },
  num: {
    code: `def _num(value):
    """Number(value ?? 0)."""
    if value is None:
        return 0
    if isinstance(value, bool):
        return 1 if value else 0
    if _is_num(value):
        return value
    if isinstance(value, str):
        return _parse_number(value)
    if isinstance(value, list):
        return _parse_number(_to_string(value))
    return math.nan`,
    deps: ['isNum', 'parseNumber', 'toString'],
    imports: ['math'],
  },
  int: {
    code: `def _int(value):
    """Math.trunc(Number(value ?? 0)). NaN and Infinity stay as they are."""
    n = _num(value)
    return int(n) if math.isfinite(n) else n`,
    deps: ['num'],
    imports: ['math'],
  },
  arr: {code: `def _arr(value):\n    return value if isinstance(value, list) else []`},
  obj: {code: `def _obj(value):\n    return value if isinstance(value, dict) else {}`},
  truthy: {
    code: `def _truthy(value):
    """JavaScript truthiness: [] and {} are true, NaN is false."""
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if _is_num(value):
        return value != 0 and value == value
    if isinstance(value, str):
        return value != ""
    return True`,
    deps: ['isNum'],
  },
  same: {
    code: `def _same(a, b):
    """a === b: no conversions, arrays and objects by identity."""
    if a is None or b is None or isinstance(a, (bool, list, dict)) or isinstance(b, (bool, list, dict)):
        return a is b
    if isinstance(a, str) or isinstance(b, str):
        return isinstance(a, str) and isinstance(b, str) and a == b
    return a == b`,
  },
  orDefault: {
    code: `def _or_default(value, fallback):\n    return fallback if value is None else value`,
  },
  neg: {code: `def _neg(value):\n    return -value`},
  step: {
    code: `def _step(current, by):
    n = _num(current)
    return (n if math.isfinite(n) else 0) + by`,
    deps: ['num'],
    imports: ['math'],
  },
  range: {
    code: `def _range(first, last):
    """first..last, both ends included. Nothing when an end is not a number."""
    if isinstance(first, int) and isinstance(last, int):
        return range(first, last + 1)
    return range(0)`,
  },
  timerLabel: {
    code: `def _timer_label(label):\n    return _to_string(label).strip() or "Timer"`,
    deps: ['toString'],
  },
  timerText: {
    code: `def _timer_text(label, ms):\n    return f"{label}: {_num_text(ms)} ms"`,
    deps: ['numText'],
  },
  tickCount: {
    code: `def _tick_count(value):
    n = _int(value)
    return max(0, min(10000, n)) if math.isfinite(n) else 0`,
    deps: ['int'],
    imports: ['math'],
  },
  tickMs: {
    code: `def _tick_ms(value):
    seconds = _num(value)
    return max(0, seconds) * 1000 if math.isfinite(seconds) else 0`,
    deps: ['num'],
    imports: ['math'],
  },
  all: {
    code: `async def _all(*branches):
    """Runs the branches together. When one fails, the others are cancelled."""
    tasks = [asyncio.ensure_future(branch) for branch in branches]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_EXCEPTION)
        for task in tasks:
            if task.done() and not task.cancelled() and task.exception() is not None:
                raise task.exception()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)`,
    imports: ['asyncio'],
  },
  race: {
    code: `async def _race(*branches):
    """The number of the first branch to finish. The others are cancelled."""
    tasks = [asyncio.ensure_future(branch) for branch in branches]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        return next(iter(done)).result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)`,
    imports: ['asyncio'],
  },
  parallelLimit: {
    code: `def _parallel_limit(value):
    n = _num(4 if value is None else value)
    return max(1, min(64, int(n))) if math.isfinite(n) else 4`,
    deps: ['num'],
    imports: ['math'],
  },
  parallelMap: {
    code: `async def _parallel_map(items, limit, fn, arity, single, names):
    """Calls fn for every item, at most limit at a time, and keeps the original order."""
    results = [None] * len(items)
    next_index = 0

    async def worker():
        nonlocal next_index
        while next_index < len(items):
            i = next_index
            next_index += 1
            out = await fn(*[items[i], i][:arity])
            if single is not None:
                results[i] = out
            elif names:
                results[i] = {name: out[key] for key, name in names.items()}

    await asyncio.gather(*(worker() for _ in range(min(limit, len(items)))))
    return results`,
    imports: ['asyncio'],
  },
  // ── 노드 ──
  roundHalfAway: {
    code: `def _round_half_away(value, digits):
    """Rounds half away from zero on the decimal form of the number."""
    if not math.isfinite(value):
        return 0
    d = max(-15, min(15, int(digits) if math.isfinite(digits) else 0))
    size = abs(value)
    if size * 10.0**d >= 2**52:
        return value
    text = _num_text(size)
    exact = "e" not in text
    shifted = float(f"{text}e{d}") if exact else size * 10.0**d
    rounded = math.floor(shifted + 0.5)
    back = float(f"{rounded}e{-d}") if exact else rounded / 10.0**d
    result = math.copysign(back, value)
    return result if result != 0 else 0`,
    deps: ['numText'],
    imports: ['math'],
  },
  divide: {code: `def _divide(a, b):\n    return 0 if b == 0 else a / b`},
  modulo: {
    code: `def _modulo(a, b):
    """a % b with the sign of a, like JavaScript."""
    if b == 0:
        return 0
    if not math.isfinite(a) or b != b:
        return math.nan
    return math.fmod(a, b)`,
    imports: ['math'],
  },
  sqrt: {
    code: `def _sqrt(value):\n    return 0 if value < 0 else math.sqrt(value)`,
    imports: ['math'],
  },
  power: {
    code: `def _power(base, exponent):
    if base in (1, -1) and exponent in (math.inf, -math.inf):
        return 0
    try:
        result = math.pow(base, exponent)
    except (OverflowError, ValueError):
        return 0
    return result if math.isfinite(result) else 0`,
    imports: ['math'],
  },
  min: {
    code: `def _min(a, b):\n    return math.nan if a != a or b != b else min(a, b)`,
    imports: ['math'],
  },
  max: {
    code: `def _max(a, b):\n    return math.nan if a != a or b != b else max(a, b)`,
    imports: ['math'],
  },
  floor: {
    code: `def _floor(value):\n    return math.floor(value) if math.isfinite(value) else value`,
    imports: ['math'],
  },
  ceil: {
    code: `def _ceil(value):\n    return math.ceil(value) if math.isfinite(value) else value`,
    imports: ['math'],
  },
  sin: {
    code: `def _sin(value):\n    return math.sin(value) if math.isfinite(value) else math.nan`,
    imports: ['math'],
  },
  cos: {
    code: `def _cos(value):\n    return math.cos(value) if math.isfinite(value) else math.nan`,
    imports: ['math'],
  },
  len16: {
    code: `def _len16(text):
    """The length in UTF-16 code units, like JavaScript."""
    return len(text.encode("utf-16-le")) // 2`,
  },
  printText: {
    code: `def _print_text(message):\n    return message if isinstance(message, str) else _json(message)`,
    deps: ['json'],
  },
  format: {
    code: `def _format(template, *args):
    def arg(match):
        i = int(match.group(1))
        return _str(args[i]) if i < len(args) else ""

    return re.sub(r"\\{(\\d+)\\}", arg, template)`,
    deps: ['str'],
    imports: ['re'],
  },
  split: {
    code: `def _split(value, separator):\n    return list(value) if separator == "" else value.split(separator)`,
  },
  join: {
    code: `def _join(array, separator):\n    return separator.join(_str(item) for item in array)`,
    deps: ['str'],
  },
  substring: {
    code: `def _substring(value, start, length):
    chars = list(value)
    at = 0 if not math.isfinite(start) else len(chars) + start if start < 0 else start
    begin = max(0, min(len(chars), at))
    end = len(chars) if length < 0 else min(len(chars), begin + length)
    return "".join(chars[begin:end])`,
    imports: ['math'],
  },
  replace: {
    code: `def _replace(value, search, replacement):\n    return value if search == "" else value.replace(search, replacement)`,
  },
  changeCase: {
    code: `def _change_case(value, op):
    if op == "lower":
        return value.lower()
    if op == "capitalize":
        return value[:1].upper() + value[1:].lower()
    return value.upper()`,
  },
  parseInt: {
    code: `def _parse_int(value):
    match = re.match(r"\\s*([+-]?\\d+)", _to_string(value))
    return int(match.group(1)) if match else 0`,
    deps: ['toString'],
    imports: ['re'],
  },
  parseFloat: {
    code: `def _parse_float(value):
    match = re.match(r"\\s*([+-]?)(Infinity|(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?)", _to_string(value))
    if not match:
        return 0
    if match.group(2) == "Infinity":
        return -math.inf if match.group(1) == "-" else math.inf
    return float(match.group(1) + match.group(2))`,
    deps: ['toString'],
    imports: ['math', 're'],
  },
  arrayCreate: {
    code: `def _array_create(*items):\n    return [item for item in items if item is not None]`,
  },
  at: {
    code: `def _at(array, index):
    return array[index] if isinstance(index, int) and 0 <= index < len(array) else None`,
  },
  setIndex: {
    code: `def _set_index(array, index, item):
    if not (isinstance(index, int) and 0 <= index <= len(array)):
        return array
    return [*array[:index], item, *array[index + 1 :]]`,
  },
  removeAt: {
    code: `def _remove_at(array, at):
    index = len(array) + at if isinstance(at, int) and at < 0 else at
    if not (isinstance(index, int) and 0 <= index < len(array)):
        return {"array": array, "item": None}
    return {"array": array[:index] + array[index + 1 :], "item": array[index]}`,
  },
  filter: {
    code: `def _filter(array, op, operand):
    def keep(item):
        if op == "not-empty":
            return item is not None and item != ""
        if op == "equal":
            return _same(item, operand)
        if op == "not-equal":
            return not _same(item, operand)
        if op == "greater":
            return _num(item) > _num(operand)
        if op == "greater-equal":
            return _num(item) >= _num(operand)
        if op == "less":
            return _num(item) < _num(operand)
        if op == "less-equal":
            return _num(item) <= _num(operand)
        return _truthy(item)

    return [item for item in array if keep(item)]`,
    deps: ['same', 'num', 'truthy'],
  },
  map: {
    code: `def _map(array, op, operand):
    def change(item):
        if op == "add":
            return _num(item) + _num(operand)
        if op == "multiply":
            return _num(item) * _num(operand)
        if op == "get-property":
            key = _to_string(operand)
            if isinstance(item, dict):
                return item.get(key)
            if isinstance(item, list) and key.isdigit() and int(key) < len(item):
                return item[int(key)]
            return None
        return _to_string(item)

    return [change(item) for item in array]`,
    deps: ['num', 'toString'],
  },
  reduce: {
    code: `def _reduce(array, op, initial):
    items = [n if math.isfinite(n) else 0 for n in (_num(v) for v in array)]
    if op == "count":
        return len(array)
    if not items:
        return initial
    if op == "product":
        return math.prod(items)
    if op == "min":
        return min(items)
    if op == "max":
        return max(items)
    if op == "average":
        return sum(items) / len(items)
    return sum(items)`,
    deps: ['num'],
    imports: ['math'],
  },
  compare: {
    code: `def _compare(a, b):
    """Numbers by size, then everything else as strings."""
    an, bn = _is_num(a), _is_num(b)
    if an and bn:
        return a - b
    if an != bn:
        return -1 if an else 1
    left = a if isinstance(a, str) else _json(a)
    right = b if isinstance(b, str) else _json(b)
    return -1 if left < right else 1 if left > right else 0`,
    deps: ['isNum', 'json'],
  },
  sort: {
    code: `def _sort(array, key, descending):
    def pick(item):
        return item[key] if key and isinstance(item, dict) and key in item else item

    sign = -1 if descending else 1
    return sorted(array, key=functools.cmp_to_key(lambda a, b: sign * _compare(pick(a), pick(b))))`,
    deps: ['compare'],
    imports: ['functools'],
  },
  objectCreate: {
    code: `def _object_create(*pairs):
    result = {}
    for i in range(0, len(pairs), 2):
        if pairs[i] != "":
            result = {**result, pairs[i]: pairs[i + 1]}
    return result`,
  },
  objectGet: {
    code: `def _object_get(obj, key):\n    return {"value": obj.get(key), "found": key in obj}`,
  },
  http: {
    code: `async def _urllib_fetch(url, init):
    def run():
        body = None if init["body"] is None else init["body"].encode("utf-8")
        request = urllib.request.Request(url, data=body, headers=init["headers"], method=init["method"])
        try:
            with urllib.request.urlopen(request) as response:
                return {"status": response.status, "headers": dict(response.headers.items()), "text": response.read().decode("utf-8", "replace")}
        except urllib.error.HTTPError as error:
            return {"status": error.code, "headers": dict(error.headers.items()), "text": error.read().decode("utf-8", "replace")}

    return await asyncio.to_thread(run)


async def _http(url, method, headers, body, timeout):
    """HTTP request: 2xx succeeds; other responses, errors and timeouts fail."""

    def fail(error, status=0):
        return {"ok": False, "status": status, "data": None, "headers": {}, "error": error}

    seconds = min(300, max(0.1, timeout if math.isfinite(timeout) else 30))
    sent = {k: _str(v) for k, v in headers.items() if v is not None}
    init = {"method": method, "headers": sent, "body": None}
    if method != "GET" and body is not None and body != "":
        if isinstance(body, str):
            init["body"] = body
        else:
            init["body"] = _json(body)
            if not any(k.lower() == "content-type" for k in sent):
                sent["content-type"] = "application/json"
    try:
        response = await asyncio.wait_for((_host["fetch"] or _urllib_fetch)(url, init), seconds)
    except asyncio.TimeoutError:
        return fail(f"Timed out after {_num_text(seconds)} s")
    except Exception as error:
        return fail(str(error))
    status = response["status"]
    text = response["text"]
    if len(text.encode("utf-8")) > 4 * 1024 * 1024:
        return fail(f"Response is larger than {4 * 1024 * 1024} bytes", status)
    received = {k.lower(): v for k, v in response["headers"].items()}
    data = text
    if re.search("json", received.get("content-type", ""), re.I) or re.match(r"\\s*[\\[{]", text):
        try:
            data = json.loads(text)
        except ValueError:
            data = text
    ok = 200 <= status < 300
    return {"ok": ok, "status": status, "data": data, "headers": received, "error": "" if ok else f"HTTP {status}"}`,
    deps: ['host', 'str', 'json', 'numText'],
    imports: ['asyncio', 'json', 'math', 're', 'urllib.error', 'urllib.request'],
  },
};
