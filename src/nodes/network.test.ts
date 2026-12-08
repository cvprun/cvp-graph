import {describe, expect, it, vi} from 'vitest';

import type {GraphDocument, SerializedEdge, SerializedNode} from '@/core/document';
import {FetchPolicyError, restrictFetch, type StandardFetch} from '@/core/fetch';
import type {HostFetch, HostResponse, RuntimeHost} from '@/core/host';
import {validateDocument} from '@/core/issues';
import {baseNodes} from '@/nodes';
import {createRuntime} from '@/runtime/engine';

function response(
  status: number,
  body: string,
  headers: Record<string, string> = {},
  url = ''
): HostResponse {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: {
      get: name => map.get(name.toLowerCase()) ?? null,
      forEach: fn => map.forEach((v, k) => fn(v, k)),
    },
    text: async () => body,
  };
}

let edgeCount = 0;
const node = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {}
): SerializedNode => ({
  id,
  kind,
  position: {x: 0, y: 0},
  data: {values},
});
function wire(spec: string, portType = 'exec'): SerializedEdge {
  const [from, to] = spec.split('>');
  const [source, sourceHandle = 'exec'] = from.split('.');
  const [target, targetHandle = 'exec'] = to.split('.');
  return {
    id: `h${++edgeCount}`,
    source,
    sourceHandle,
    target,
    targetHandle,
    portType: portType as SerializedEdge['portType'],
  };
}

/** 시작 → HTTP → 성공: 본문의 name 출력 / 실패: 오류 출력. */
function httpDoc(values: Record<string, unknown>): GraphDocument {
  return {
    version: 2,
    graphs: [
      {
        id: 'main',
        nodes: [
          node('s', 'event/on-start'),
          node('h', 'net/http', values),
          node('name', 'object/get', {key: 'name'}),
          node('ok', 'debug/print'),
          node('bad', 'debug/print'),
        ],
        edges: [
          wire('s>h'),
          wire('h.exec-success>ok'),
          wire('h.data>name.object', 'any'),
          wire('name.value>ok.message', 'any'),
          wire('h.exec-failure>bad'),
          wire('h.error>bad.message', 'string'),
        ],
        viewport: {x: 0, y: 0, zoom: 1},
      },
    ],
    functions: [],
    variables: [],
  };
}

async function run(
  values: Record<string, unknown>,
  host: RuntimeHost,
  signal?: AbortSignal
) {
  const runtime = createRuntime({
    nodes: baseNodes,
    host: {environment: 'browser', ...host},
  });
  const result = await runtime.run(httpDoc(values), {signal});
  return {...result, messages: result.logs.map(l => l.message)};
}

describe('HTTP request node', () => {
  it('goes to success with a parsed JSON body, status and headers', async () => {
    const fetch = vi.fn<HostFetch>(async () =>
      response(200, '{"name":"Ada"}', {'Content-Type': 'application/json'})
    );
    const r = await run({url: '/samples/http/user.json'}, {fetch});
    expect(r.messages).toEqual(['Ada']);
    expect(r.nodeOutputs.get('h')).toMatchObject({
      status: 200,
      data: {name: 'Ada'},
      responseHeaders: {'content-type': 'application/json'},
      error: '',
    });
    expect(fetch).toHaveBeenCalledWith(
      '/samples/http/user.json',
      expect.objectContaining({method: 'GET', headers: {}})
    );
  });

  it('sends a JSON body for POST and gives text bodies as strings', async () => {
    const fetch = vi.fn<HostFetch>(async () => response(201, 'created'));
    const r = await run(
      {url: 'https://api.test/x', method: 'POST', body: {a: 1}},
      {fetch}
    );
    expect(fetch.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      body: '{"a":1}',
      headers: {'content-type': 'application/json'},
    });
    expect(r.nodeOutputs.get('h')?.data).toBe('created');
  });

  it('goes to failure for non-2xx responses and network errors', async () => {
    const notFound = await run({url: '/x'}, {fetch: async () => response(404, 'nope')});
    expect(notFound.messages).toEqual(['HTTP 404']);
    expect(notFound.nodeOutputs.get('h')?.status).toBe(404);
    const down = await run(
      {url: '/x'},
      {
        fetch: async () => {
          throw new TypeError('Failed to fetch');
        },
      }
    );
    expect(down.messages).toEqual(['Failed to fetch']);
    expect(down.error).toBeUndefined();
  });

  it('times out to failure and cancels with the run signal', async () => {
    vi.useFakeTimers();
    try {
      const hanging: HostFetch = (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('aborted by signal'))
          );
        });
      const pending = run({url: '/slow', timeout: 2}, {fetch: hanging});
      await vi.advanceTimersByTimeAsync(2000);
      expect((await pending).messages).toEqual(['Timed out after 2 s']);

      const controller = new AbortController();
      const cancelled = run({url: '/slow'}, {fetch: hanging}, controller.signal);
      await vi.advanceTimersByTimeAsync(10);
      controller.abort();
      const r = await cancelled;
      expect(r.error?.message).toBe('aborted');
      expect(r.messages).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is reported before running when the host has no fetch', async () => {
    const issues = validateDocument(httpDoc({url: '/x'}), {
      nodes: baseNodes,
      host: {environment: 'browser'},
    });
    expect(issues.map(i => [i.code, i.nodeId, i.params.capability])).toEqual([
      ['host-missing', 'h', 'fetch'],
    ]);
    const r = await run({url: '/x'}, {});
    expect(r.stepCount).toBe(0);
    expect(r.error?.message).toMatch(/needs fetch/);
  });
});

describe('restrictFetch', () => {
  const ORIGIN = 'https://demo.test';
  const base = vi.fn<StandardFetch>(async url =>
    response(200, '{"ok":true}', {'content-type': 'application/json'}, url)
  );
  const fetch = restrictFetch(base, {
    base: ORIGIN,
    origins: [ORIGIN],
    methods: ['GET'],
    pathPrefixes: ['/samples/http/'],
    maxBytes: 64,
    timeoutMs: 1000,
  });

  it('lets same-origin GET under the prefix through without credentials or redirects', async () => {
    const res = await fetch('/samples/http/user.json');
    expect(await res.text()).toBe('{"ok":true}');
    expect(base).toHaveBeenLastCalledWith(
      `${ORIGIN}/samples/http/user.json`,
      expect.objectContaining({method: 'GET', credentials: 'omit', redirect: 'error'})
    );
  });

  it.each([
    ['another origin', 'https://evil.test/samples/http/a.json', 'GET'],
    ['another path', '/api/secret', 'GET'],
    ['a dot segment', '/samples/http/%2e%2e/secret.json', 'GET'],
    ['another method', '/samples/http/a.json', 'POST'],
    ['another scheme', 'file:///etc/passwd', 'GET'],
    ['credentials in the URL', 'https://u:p@demo.test/samples/http/a.json', 'GET'],
  ])('refuses %s without sending', async (_why, url, method) => {
    base.mockClear();
    await expect(fetch(url, {method})).rejects.toBeInstanceOf(FetchPolicyError);
    expect(base).not.toHaveBeenCalled();
  });

  it('refuses redirects and responses over the size limit', async () => {
    const redirecting = restrictFetch(async () => response(302, ''), {
      origins: [ORIGIN],
      base: ORIGIN,
    });
    await expect(redirecting('/a')).rejects.toMatchObject({code: 'redirect'});
    const moved = restrictFetch(
      async () => response(200, '{}', {}, 'https://evil.test/a'),
      {
        origins: [ORIGIN],
        base: ORIGIN,
      }
    );
    await expect(moved('/a')).rejects.toMatchObject({code: 'redirect'});
    const big = restrictFetch(async () => response(200, 'x'.repeat(65)), {
      origins: [ORIGIN],
      base: ORIGIN,
      maxBytes: 64,
    });
    await expect(big('/a')).rejects.toMatchObject({code: 'too-large'});
    const declared = restrictFetch(
      async () => response(200, '', {'content-length': '999'}),
      {
        origins: [ORIGIN],
        base: ORIGIN,
        maxBytes: 64,
      }
    );
    await expect(declared('/a')).rejects.toMatchObject({code: 'too-large'});
  });

  it('times out', async () => {
    vi.useFakeTimers();
    try {
      const slow = restrictFetch(
        (_url, init) =>
          new Promise((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new Error('abort')))
          ),
        {origins: [ORIGIN], base: ORIGIN, timeoutMs: 500}
      );
      const pending = expect(slow('/a')).rejects.toMatchObject({code: 'timeout'});
      await vi.advanceTimersByTimeAsync(500);
      await pending;
    } finally {
      vi.useRealTimers();
    }
  });

  it('reaches the node as a failure', async () => {
    const r = await run({url: 'https://evil.test/x'}, {fetch});
    expect(r.messages).toEqual(['Blocked by policy: origin https://evil.test']);
  });
});
