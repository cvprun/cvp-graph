# 커스텀 노드

라이브러리를 쓰는 쪽이 자기 노드를 만들어 편집기와 실행에 넣는 방법이다. 기본 노드도 같은 방법(`defineNode`)으로
만든다. 모두 `@cvprun/graph/engine` 에서 가져온다.

## 노드 만들기

```ts
import {defineNode, t} from '@cvprun/graph/engine';

export const kvGet = defineNode({
  kind: 'acme/kv-get',
  label: 'KV Get',
  category: 'Storage',
  runtime: 'backend', // 'any'(기본) · 'frontend' · 'backend'
  inputs: {exec: t.exec(), key: t.string()},
  outputs: {exec: t.exec(), value: t.any()},
  cost: 1, // 실행할 때 host.meter 에 넘기는 계량 단위
  async run({inputs, host}) {
    const kv = host.env.KV as {get(key: string): Promise<unknown>};
    return {value: await kv.get(inputs.key)};
  },
});
```

| 칸         | 뜻                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| `kind`     | 겹치지 않는 이름. `회사/이름` 처럼 앞에 이름공간을 붙인다. 문서에 이 이름으로 저장된다                 |
| `label`    | 화면 이름. 번역이 있으면(`graph.nodes.<kind>.label`) 번역을 쓴다                                       |
| `category` | 팔레트의 범주. 색을 주지 않으면 범주 색(`CATEGORY_COLORS`), 없으면 회색이다                            |
| `inputs`   | 입력 핀. 키가 핀 id 이고 값은 `t.<타입>({label?, default?})` 다. 키의 순서가 화면의 순서다             |
| `outputs`  | 출력 핀. 입력과 같다                                                                                   |
| `runtime`  | 돌 수 있는 곳. 아래 "실행 위치"                                                                        |
| `pure`     | 실행 핀이 없는 값 노드인가. 비우면 실행 핀이 없을 때 참이다                                            |
| `event`    | 실행이 시작되는 노드인가                                                                               |
| `cost`     | 계량 단위. 기본 1, 0 이면 계량하지 않는다                                                              |
| `run`      | 노드가 하는 일. Promise 를 돌려주면 비동기 노드다                                                      |
| `requires` | 쓰는 호스트 기능(`'fetch'` · `'spawnWorker'` · `'callBackend'`). 호스트에 없으면 `host-missing` 문제다 |
| `emit`     | 코드 내보내기(`{js, python}`). 없으면 그 언어로 내보낼 수 없다([코드 내보내기](codegen.md))            |
| `options`  | 핀이 아닌 고정 선택지(`{id, label, choices, default}`). 값은 `values[id]` 로 받는다                    |

`run` 이 받는 것:

| 이름        | 뜻                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------- |
| `inputs`    | 입력 핀의 값. 핀 타입에 맞게 바꿔 준다(정수는 버림, 문자열은 JSON 으로, 배열 · 객체는 아니면 빈 것) |
| `values`    | 노드에 붙은 고정 값과 바꾸기 전의 입력                                                              |
| `host`      | 기본값을 채운 호스트(아래)                                                                          |
| `signal`    | 멈춤 신호. 오래 걸리는 일은 이것을 따른다                                                           |
| `log`       | 실행 기록에 이 노드의 이름으로 한 줄을 남긴다(`log(message, 'warn')`)                               |
| `variables` | 그래프 변수(id → 값)                                                                                |

출력은 출력 핀 id → 값이다. 실행 출력은 참인 것을 따라가고, 하나도 돌려주지 않으면 첫 실행 출력을 따라간다. 커스텀
노드는 "한 걸음" 노드다 — 값을 계산하거나, 실행하고 실행 출력 하나 이상을 고른다. 반복 · 함수 호출 같은 구조 노드는
기본 노드에만 있다.

## 편집기에 넣기

```tsx
import {baseNodes, GraphEditor} from '@cvprun/graph';
import {kvGet} from './nodes/kv-get';

const NODES = [...baseNodes, kvGet]; // 모듈 수준에 둔다(렌더마다 새 배열을 만들지 않는다)

<GraphEditor graphKey={id} initialDocument={doc} nodes={NODES} host={host} />;
```

같은 kind 를 두 번 넣으면 뒤의 것이 앞의 것을 덮는다(자리는 앞의 것). 편집기는 한 페이지에 하나라 `nodes` 는 모듈 수준의
등록부를 바꾼다.

## 실행하기

```ts
import {baseNodes, createRuntime} from '@cvprun/graph/engine';

const runtime = createRuntime({nodes: [...baseNodes, kvGet], host});
const issues = runtime.validate(doc); // 실행 전에 문제를 본다
const result = await runtime.run(doc, {signal});
```

`run` 은 실행 전에 `validate` 를 하고, 실행 위치 문제가 있으면 실행하지 않는다. 결과의 `issues` 에 문제 목록이 든다.

## 실행 위치

| `runtime`  | 브라우저                                   | 작업자 스레드 | 서버   |
| ---------- | ------------------------------------------ | ------------- | ------ |
| `any`      | 돈다                                       | 돈다          | 돈다   |
| `frontend` | 돈다                                       | 막는다        | 막는다 |
| `backend`  | `host.callBackend` 가 있으면 서버에 맡긴다 | 막는다        | 돈다   |

`host.environment` 가 그래프가 도는 곳이다(비우면 전역을 보고 고른다: 문서가 있으면 브라우저, 작업자 전역이면 작업자,
아니면 서버). 막는 노드는 `validate` 가 `backend-unavailable` · `frontend-only` 문제로 알리고, 그래도 실행에 닿으면
`GraphRuntimeError`(같은 `code`)로 멈춘다. 서버에 맡긴 노드는 이쪽에서 계량하지 않는다(서버가 계량한다).

## 호스트

노드는 바깥 세상을 호스트로만 만진다. 같은 노드가 브라우저 · 작업자 · 서버에서 도는 근거다. 모든 칸은 고를 수 있다.

| 이름                | 쓰임                                                                                               | 기본                       |
| ------------------- | -------------------------------------------------------------------------------------------------- | -------------------------- |
| `environment`       | `'browser'` · `'worker'` · `'server'`                                                              | 전역을 보고 고른다         |
| `fetch`             | HTTP 요청 노드. 없으면 그 노드는 `host-missing` 문제가 된다(아래 "HTTP 요청")                      | 없음                       |
| `log`               | 실행 기록 한 줄마다 불린다                                                                         | 없음                       |
| `now` · `random`    | 시각 · 난수. 시험에서 고정한다                                                                     | `Date.now` · `Math.random` |
| `sleep(ms, signal)` | 기다림(지연 노드). 시험에서 가짜 시계로 바꾼다                                                     | `setTimeout`               |
| `env`               | 서버 바인딩과 비밀 값                                                                              | 빈 객체                    |
| `meter(kind, cost)` | 노드가 실행될 때마다 불린다. 과금은 나중에 여기에 건다                                             | 없음                       |
| `callBackend(call)` | 편집기가 서버 전용 노드를 서버에 맡길 때. `{kind, nodeId, inputs, signal}` 을 받아 출력을 돌려준다 | 없음(막는다)               |
| `spawnWorker()`     | 스레드 병렬. 없으면 동시 실행으로 바꾼다                                                           | 없음                       |

계량 훅은 구조 노드 · 값 노드를 포함해 실행되는 노드마다 한 번 불린다(`cost` 가 0 인 노드는 빼고). 주석 · 리라우트는
`cost: 0` 이다.

## HTTP 요청

HTTP 요청 노드(`net/http`)는 `host.fetch` 로만 요청한다. 표준 `fetch` 를 그대로 주면 무엇이든 요청하므로, 사용자가
그래프를 만드는 곳에서는 `restrictFetch` 로 좁혀서 준다.

```ts
import {restrictFetch} from '@cvprun/graph/engine';

const host = {
  fetch: restrictFetch((url, init) => fetch(url, init), {
    base: location.origin, // 상대 주소를 풀 기준
    origins: ['https://api.example.com'], // 허용하는 출처
    methods: ['GET', 'POST'], // 기본 GET 만
    pathPrefixes: ['/v1/'], // 비우면 경로를 보지 않는다
    maxBytes: 1024 * 1024, // 응답 본문 상한(기본 1 MiB)
    timeoutMs: 10000, // 시간 제한(기본 10 초)
  }),
};
```

`restrictFetch` 는 http · https 만, 주소에 든 자격 증명 없이, 정한 출처 · 메서드 · 경로(`..` 조각 거부)만 보낸다.
요청은 자격 증명 없이(`credentials: 'omit'`) 리다이렉트를 받지 않고(`redirect: 'error'`) 보낸다. 맞지 않으면 보내지
않고 `FetchPolicyError`(`code`: `blocked` · `redirect` · `too-large` · `timeout`)를 던진다.

노드의 동작:

| 상황                                            | 나가는 곳 | 출력                                                               |
| ----------------------------------------------- | --------- | ------------------------------------------------------------------ |
| 2xx 응답                                        | 성공      | `status` · `data`(JSON 이면 값, 아니면 문자열) · `responseHeaders` |
| 그 밖의 응답                                    | 실패      | 위와 같고 `error` 는 `HTTP <상태>`                                 |
| 네트워크 오류 · 정책 거부 · 시간 초과 · 큰 응답 | 실패      | `status` 0, `error` 에 까닭                                        |
| 실행 멈춤                                       | —         | 요청을 취소하고 실행이 `aborted` 로 끝난다                         |

메서드는 노드의 선택지(GET · POST · PUT · PATCH · DELETE)다. 본문은 GET 이 아니면 보내고, 문자열이 아니면 JSON 으로
바꿔 `content-type: application/json` 을 붙인다. 시간 제한은 입력 `timeout`(초, 0.1 ~ 300, 기본 30), 응답 상한은
4 MiB(`HTTP_MAX_RESPONSE_BYTES`)다. 호스트의 정책이 더 좁으면 그것이 먼저다.

## 작업자 스레드

병렬 맵의 실행 방식을 스레드(`values.mode: 'thread'`)로 두면 함수를 Web Worker 에서 돌린다. 호스트가
`spawnWorker` 로 작업자를 만들어 주고, 작업자 파일은 `@cvprun/graph/worker` 의 `startGraphWorker` 를 부른다.

```ts
// graph-worker.ts(작업자 파일)
import {baseNodes} from '@cvprun/graph/engine';
import {startGraphWorker} from '@cvprun/graph/worker';

startGraphWorker({nodes: [...baseNodes, myNode]});

// 주 스레드
const host = {
  spawnWorker: () =>
    new Worker(new URL('./graph-worker.ts', import.meta.url), {type: 'module'}),
};
```

- 작업자에게 주는 노드는 주 스레드와 같아야 한다. 모르는 노드를 만나면 그 작업이 오류로 끝난다
- 작업자는 실행마다 동시 수만큼 만들어 다시 쓰고, 실행이 끝나거나 멈추면 끝낸다(`terminate`). 함수 본문은 작업자마다
  한 번만 보낸다
- 작업자의 기록 · 계량(`meter`)은 주 스레드의 호스트로 넘어온다. 걸음 수는 실행 전체의 상한에 더해진다
- 아래이면 작업자를 쓰지 않고 동시 실행으로 돌리며 기록에 경고로 까닭을 남긴다(`Running concurrently instead of on
threads: …`)
  - 호스트에 `spawnWorker` 가 없다
  - 디버그 세션에 중단점 · 조사식이 있거나 한 단계 · 멈춤 중이다(`DebugController.allowsThreads()` 가 거짓). 빈
    세션은 막지 않는다
  - 함수(와 그것이 부르는 함수)가 그래프 변수를 쓴다(지역 변수는 된다)
  - 실행 위치가 `frontend` · `backend` 인 노드, 호스트 기능(`requires`)을 쓰는 노드, 이벤트 노드가 있다
  - 배열의 요소가 원시 값 · 배열 · 보통 객체가 아니다(`isPortable`)

실행 옵션 `onParallel(event)` 은 병렬 맵의 진행을 알린다: `{nodeId, graphId, mode, lane, lanes, item, total, state}`
(`state` 는 `start` · `done` · `error`, `lane` 은 줄 · 작업자의 번호). 편집기의 스레드 패널이 이것을 쓴다.

규약(`src/runtime/worker-protocol.ts`): 모든 메시지에 버전 `v`(지금 1)가 있고 다른 버전은 받지 않는다.

| 방향        | `type`   | 내용                                                                                                        |
| ----------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| 주 → 작업자 | `run`    | `id` · `programId`(처음이면 `program`: 함수 본문들) · `functionId` · `args` · 남은 걸음 수 · 남은 호출 깊이 |
| 주 → 작업자 | `cancel` | `id` 의 실행을 멈춘다. 주 스레드는 그 작업자를 끝내고 버린다                                                |
| 작업자 → 주 | `log`    | 기록 한 줄                                                                                                  |
| 작업자 → 주 | `meter`  | 계량 한 번(`kind` · `cost`)                                                                                 |
| 작업자 → 주 | `done`   | 함수의 출력(핀 id → 값) · 쓴 걸음 수                                                                        |
| 작업자 → 주 | `error`  | `message` · `code` · `nodeId` · 쓴 걸음 수. 주 스레드가 `GraphRuntimeError` 로 올린다                       |
