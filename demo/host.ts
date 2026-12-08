import {restrictFetch, type RuntimeHost} from '@cvprun/graph/engine';

/**
 * 데모 앱이 편집기에 주는 호스트(docs/guides/demo-app.md 의 "HTTP 요청"). HTTP 요청 노드는 같은 출처의
 * `/samples/http/` 아래 정적 JSON 을 GET 하는 것만 할 수 있다. 자격 증명을 보내지 않고 리다이렉트를 받지 않으며 응답은
 * 256 kB 까지다. 그 밖의 요청은 보내지 않고 노드의 실패로 나간다. 병렬 맵(스레드)은 같은 출처의 작업자
 * 파일(`demo/graph-worker.ts`)을 띄운다.
 */
export const DEMO_HTTP_PREFIX = '/samples/http/';
export const DEMO_HTTP_MAX_BYTES = 256 * 1024;
export const DEMO_HTTP_TIMEOUT_MS = 10000;

export function createDemoHost(origin: string): RuntimeHost {
  return {
    // 병렬 맵(스레드)의 작업자. 같은 출처의 파일이다.
    spawnWorker: () =>
      new Worker(new URL('~/graph-worker.ts', import.meta.url), {
        type: 'module',
        name: 'graph-worker',
      }),
    fetch: restrictFetch((url, init) => fetch(url, init), {
      base: origin,
      origins: [origin],
      methods: ['GET'],
      pathPrefixes: [DEMO_HTTP_PREFIX],
      maxBytes: DEMO_HTTP_MAX_BYTES,
      timeoutMs: DEMO_HTTP_TIMEOUT_MS,
    }),
  };
}
