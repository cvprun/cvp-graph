import type {HostFetch, HostFetchInit, HostResponse} from '@/core/host';

/**
 * `host.fetch` 를 정책으로 좁힌다(docs/guides/custom-nodes.md 의 "HTTP 요청"). 데모 앱은 같은 출처의
 * `/samples/http/` 아래를 GET 하는 것만 허용한다. 정책에 맞지 않으면 요청을 보내지 않고 `FetchPolicyError` 를 던진다.
 */
export interface FetchPolicy {
  /** 허용하는 출처(`https://example.com`). */
  origins: readonly string[];
  /** 허용하는 메서드. 기본 GET 만. */
  methods?: readonly string[];
  /** 허용하는 경로의 앞부분(`/samples/http/`). 비우면 경로를 보지 않는다. */
  pathPrefixes?: readonly string[];
  /** 응답 본문의 UTF-8 바이트 상한. 기본 1 MiB. */
  maxBytes?: number;
  /** 시간 제한(ms). 기본 10,000. */
  timeoutMs?: number;
  /** 상대 주소를 풀 기준 주소. 브라우저에서는 `location.origin` 을 넘긴다. */
  base?: string;
}

export type FetchPolicyCode = 'blocked' | 'redirect' | 'too-large' | 'timeout';

export class FetchPolicyError extends Error {
  readonly code: FetchPolicyCode;

  constructor(message: string, code: FetchPolicyCode, options?: {cause?: unknown}) {
    super(message, options);
    this.name = 'FetchPolicyError';
    this.code = code;
  }
}

/** 표준 `fetch` 처럼 자격 증명 · 리다이렉트 설정을 받는 함수. */
export type StandardFetch = (
  url: string,
  init?: HostFetchInit & {credentials?: 'omit'; redirect?: 'error'}
) => Promise<HostResponse>;

export const DEFAULT_FETCH_MAX_BYTES = 1024 * 1024;
export const DEFAULT_FETCH_TIMEOUT_MS = 10000;

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** 경로에 `..` 조각이 숨어 있는가(퍼센트 인코딩 포함). */
function hasDotSegment(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  return decoded.split(/[/\\]/).some(part => part === '..' || part === '.');
}

export function restrictFetch(fetch: StandardFetch, policy: FetchPolicy): HostFetch {
  const methods = (policy.methods ?? ['GET']).map(m => m.toUpperCase());
  const maxBytes = policy.maxBytes ?? DEFAULT_FETCH_MAX_BYTES;
  const timeoutMs = policy.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const blocked = (why: string) =>
    new FetchPolicyError(`Blocked by policy: ${why}`, 'blocked');

  return async (raw, init = {}) => {
    let url: URL;
    try {
      url = new URL(raw, policy.base);
    } catch {
      throw blocked('not a valid URL');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw blocked(`scheme ${url.protocol}`);
    }
    if (url.username || url.password) throw blocked('credentials in the URL');
    if (!policy.origins.includes(url.origin)) throw blocked(`origin ${url.origin}`);
    const method = (init.method ?? 'GET').toUpperCase();
    if (!methods.includes(method)) throw blocked(`method ${method}`);
    if (policy.pathPrefixes && policy.pathPrefixes.length > 0) {
      if (
        hasDotSegment(url.pathname) ||
        !policy.pathPrefixes.some(p => url.pathname.startsWith(p))
      ) {
        throw blocked(`path ${url.pathname}`);
      }
    }

    const controller = new AbortController();
    const outer = init.signal;
    const onAbort = () => controller.abort();
    if (outer?.aborted) controller.abort();
    outer?.addEventListener('abort', onAbort, {once: true});
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const response = await fetch(url.href, {
        ...init,
        method,
        signal: controller.signal,
        credentials: 'omit',
        redirect: 'error',
      });
      if (response.status >= 300 && response.status < 400) {
        throw new FetchPolicyError('Blocked by policy: redirect', 'redirect');
      }
      if (response.url && !policy.origins.includes(new URL(response.url).origin)) {
        throw new FetchPolicyError('Blocked by policy: redirect', 'redirect');
      }
      const length = Number(response.headers.get('content-length') ?? '');
      if (Number.isFinite(length) && length > maxBytes) {
        throw new FetchPolicyError(
          `Response is larger than ${maxBytes} bytes`,
          'too-large'
        );
      }
      const text = await response.text();
      if (utf8Bytes(text) > maxBytes) {
        throw new FetchPolicyError(
          `Response is larger than ${maxBytes} bytes`,
          'too-large'
        );
      }
      return {
        ok: response.ok,
        status: response.status,
        url: response.url || url.href,
        headers: response.headers,
        text: async () => text,
      };
    } catch (err) {
      if (timedOut) {
        throw new FetchPolicyError(`Timed out after ${timeoutMs} ms`, 'timeout', {
          cause: err,
        });
      }
      if (outer?.aborted) throw new Error('aborted', {cause: err});
      throw err;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    }
  };
}
