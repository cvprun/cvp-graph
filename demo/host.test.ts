import {describe, expect, it, vi} from 'vitest';

import {FetchPolicyError} from '@cvprun/graph/engine';

import {createDemoHost} from '~/host';

describe('demo host', () => {
  it('only GETs same-origin files under /samples/http/', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('{"ok":true}', {
          status: 200,
          headers: {'content-type': 'application/json'},
        })
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const host = createDemoHost('https://demo.test');
      const res = await host.fetch!('/samples/http/user.json');
      expect(await res.text()).toBe('{"ok":true}');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://demo.test/samples/http/user.json',
        expect.objectContaining({credentials: 'omit', redirect: 'error', method: 'GET'})
      );
      for (const [url, method] of [
        ['https://example.com/samples/http/user.json', 'GET'],
        ['/assets/index.js', 'GET'],
        ['/samples/http/user.json', 'POST'],
      ]) {
        await expect(host.fetch!(url, {method})).rejects.toBeInstanceOf(
          FetchPolicyError
        );
      }
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
