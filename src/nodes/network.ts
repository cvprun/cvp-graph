import {defineNode, t} from '@/core/define-node';
import {utf8Bytes} from '@/core/fetch';
import type {HostFetchInit} from '@/core/host';
import type {NodeDef} from '@/core/schema';
import {asString} from '@/nodes/string';

/** HTTP 요청 노드가 받는 응답 본문의 상한. 호스트의 정책(`restrictFetch`)이 더 좁을 수 있다. */
export const HTTP_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
/** 시간 제한(초)의 범위. */
const TIMEOUT_MIN = 0.1;
const TIMEOUT_MAX = 300;

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

function headersOf(value: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, v] of Object.entries(value)) {
    if (v !== undefined && v !== null) out[key] = asString(v);
  }
  return out;
}

/** JSON 응답(content-type 이 json 이거나 본문이 JSON 으로 읽히는 것)은 값으로, 아니면 문자열로. */
function parseBody(text: string, contentType: string | null): unknown {
  const looksJson = /json/i.test(contentType ?? '') || /^\s*[[{]/.test(text);
  if (!looksJson) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const http = defineNode({
  kind: 'net/http',
  label: 'HTTP Request',
  category: 'Network',
  color: '#0F766E',
  description:
    'HTTP 요청을 보냅니다. 2xx 응답은 성공으로, 그 밖의 응답 · 네트워크 오류 · 정책 거부 · 시간 초과는 실패로 갑니다',
  requires: ['fetch'],
  inputs: {
    exec: t.exec(),
    url: t.string({default: ''}),
    headers: t.object(),
    body: t.any(),
    timeout: t.float({default: 30, label: 'Timeout (s)'}),
  },
  outputs: {
    'exec-success': t.exec(),
    status: t.integer(),
    data: t.any({label: 'Body'}),
    responseHeaders: t.object({label: 'Headers'}),
    'exec-failure': t.exec(),
    error: t.string(),
  },
  options: [
    {
      id: 'method',
      label: 'Method',
      default: 'GET',
      choices: METHODS.map(m => ({value: m, label: m})),
    },
  ],
  run: async ({inputs, values, host, signal}) => {
    const fail = (error: string, status = 0) => ({
      'exec-failure': true,
      status,
      data: undefined,
      responseHeaders: {},
      error,
    });
    if (!host.fetch) return fail('This host cannot make HTTP requests');
    const method = METHODS.find(m => m === values.method) ?? 'GET';
    const seconds = Math.min(
      TIMEOUT_MAX,
      Math.max(TIMEOUT_MIN, Number.isFinite(inputs.timeout) ? inputs.timeout : 30)
    );
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal?.aborted) throw new Error('aborted');
    signal?.addEventListener('abort', onAbort, {once: true});
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, seconds * 1000);
    try {
      const headers = headersOf(inputs.headers);
      const init: HostFetchInit = {method, headers, signal: controller.signal};
      const body = inputs.body;
      if (method !== 'GET' && body !== undefined && body !== null && body !== '') {
        if (typeof body === 'string') init.body = body;
        else {
          init.body = JSON.stringify(body);
          if (!Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) {
            headers['content-type'] = 'application/json';
          }
        }
      }
      const response = await host.fetch(inputs.url, init);
      const text = await response.text();
      if (utf8Bytes(text) > HTTP_MAX_RESPONSE_BYTES) {
        return fail(
          `Response is larger than ${HTTP_MAX_RESPONSE_BYTES} bytes`,
          response.status
        );
      }
      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });
      const data = parseBody(text, response.headers.get('content-type'));
      const ok = response.status >= 200 && response.status < 300;
      return ok
        ? {
            'exec-success': true,
            status: response.status,
            data,
            responseHeaders,
            error: '',
          }
        : {
            'exec-failure': true,
            status: response.status,
            data,
            responseHeaders,
            error: `HTTP ${response.status}`,
          };
    } catch (err) {
      if (signal?.aborted) throw new Error('aborted', {cause: err});
      if (timedOut) return fail(`Timed out after ${seconds} s`);
      return fail(err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  },
});

export const networkNodes: NodeDef[] = [http];
