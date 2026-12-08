# 문서 형식

그래프 문서(`GraphDocument` 버전 2)의 모양 · 상한 · 노드 더하는 법이다. 데모 앱이 내보내는 `<이름>.graph.json` 과
graph.cvp.run 이 저장하는 문서가 같은 형식이라 서로 오갈 수 있다. 타입은 `src/core/document.ts`, 검사는
`src/core/document-schema.ts` 다. 둘 다 `@cvprun/graph/engine` 에서 가져온다.

## 개념

| 말     | 뜻                                                                                                                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 노드   | 실행 노드(흰 실행 핀 ▶ 으로 이어진다)와 순수 노드(값 핀만 있고 값이 필요할 때 계산된다). 이벤트 노드가 실행의 시작점이다                                  |
| 연결선 | 실행선(exec)과 값선(data). 값선은 포트 타입이 맞아야 이어지고, 정해진 쌍은 변환 노드를 끼워 자동으로 잇는다                                               |
| 변수   | 그래프의 이름 붙은 값. 변수 패널에서 만들고 캔버스로 끌어 '변수 읽기' 노드를 만든다                                                                       |
| 실행   | 브라우저에서 한다(`src/runtime/engine.ts`). 실행 단추는 모든 '시작 이벤트' 를 차례로, 드롭다운은 고른 커스텀 이벤트 하나를 실행한다. 최대 10,000 걸음이다 |

노드는 범주 14개 · 100종이다(`src/nodes/registry.test.ts` 가 수를 고정한다).

| 범주              | kind                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Events (4)        | `event/on-start` · `event/custom` · `event/call` · `event/tick`                                                                                                                      |
| Flow Control (15) | `flow/branch` · `for-loop` · `for-each` · `while` · `sequence` · `delay` · `if-else` · `switch` · `do-while` · `break` · `continue` · `do-once` · `gate` · `flip-flop` · `try-catch` |
| Variables (4)     | `var/get` · `var/set` · `var/increment` · `var/decrement`                                                                                                                            |
| Functions (3)     | `fn/call` · `fn/entry` · `fn/return`(핀은 함수의 서명에서 나온다)                                                                                                                    |
| Math (18)         | `math/add` · `subtract` · `multiply` · `divide` · `modulo` · `negate` · `abs` · `min` · `max` · `clamp` · `random` · `power` · `sqrt` · `round` · `floor` · `ceil` · `sin` · `cos`   |
| Comparison (6)    | `compare/equal` · `not-equal` · `greater` · `less` · `gte` · `lte`                                                                                                                   |
| Logic (5)         | `logic/and` · `logic/or` · `logic/not` · `logic/xor` · `logic/select`                                                                                                                |
| String (10)       | `string/concat` · `length` · `contains` · `format` · `to-string` · `split` · `join` · `substring` · `replace` · `case`                                                               |
| Array (10)        | `array/create` · `get` · `length` · `push` · `filter` · `map` · `set` · `remove` · `reduce` · `sort`                                                                                 |
| Object (5)        | `object/create` · `get` · `set` · `keys` · `merge`                                                                                                                                   |
| Utility (9)       | `cast/float-to-int` · `cast/to-string` · `cast/to-bool` · `cast/string-to-int` · `cast/string-to-float` · `util/comment` · `util/reroute` · `util/memo` · `util/bookmark`            |
| Debug (7)         | `debug/print` · `watch` · `breakpoint` · `assert` · `timer` · `preview` · `log`                                                                                                      |
| Network (1)       | `net/http`([HTTP 요청](custom-nodes.md#http-요청))                                                                                                                                   |
| Parallel (3)      | `parallel/branches` · `race` · `map`([병렬](#병렬))                                                                                                                                  |

## 제어 흐름

제어 흐름 노드의 목록과 뜻은 `src/core/control.ts` 의 표(`CONTROL_FLOW`) 하나에 있다. 인터프리터와 코드 내보내기가
같은 표를 본다. 구조 노드(표의 `structural`)는 실행을 엔진이 맡는다.

| 노드                        | 뜻                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| If-Else 체인 · 스위치       | 처음 참인 조건 · 처음 같은 경우의 출력으로 간다. 없으면 Else · Default. 스위치는 값을 문자열로 바꿔 견준다                                                          |
| For · For Each · While      | 본문을 되풀이한 뒤 Completed 로 간다. 차례마다 한 걸음을 센다                                                                                                       |
| Do-While                    | 본문을 한 번 돈 뒤 조건이 참인 동안 되풀이한다                                                                                                                      |
| 중단 · 계속                 | 가장 가까운 루프를 빠져나가거나(그 루프의 Completed 로 간다) 다음 차례로 간다. 루프 밖이면 `jump-outside-loop` 오류다. 커스텀 이벤트 호출 · 함수 호출을 넘지 않는다 |
| 한 번만 · 게이트 · 플립플롭 | 한 번 실행하는 동안 상태를 가진다. 들어온 실행 입력(Reset · Open · Close · Toggle)으로 상태를 바꾼다                                                                |
| Try-Catch                   | Try 에서 난 오류를 잡아 `error` 에 문구를 싣고 Catch 로 간다. 그 뒤 늘 Completed 로 간다                                                                            |
| 틱 이벤트                   | 바로 한 번 돌고 `interval` 초씩 기다리며 `count` 번까지 돈다(상한 10,000). 실행 단추는 시작 이벤트들 다음에 틱 이벤트들을 돈다                                      |

오류:

- Try-Catch 는 Try 로 이어진 실행(그 안의 이벤트 호출 · 순수 노드 계산을 포함한다)에서 난 오류를 잡는다. 멈춤
  신호 · 걸음 수 상한(`max-steps`) · 중단 · 계속은 잡지 않는다. 잡은 오류는 기록에 경고로 남는다
- 잡지 않은 오류는 실행을 끝낸다. 결과의 `error` 에 담기고 기록에 오류로 남는다

건너뜀(`data.skipped`):

- 실행하지 않고 실행 출력 하나로 지나간다. 보통은 첫 실행 출력이고, 루프 · Try-Catch 는 Completed, If-Else 체인은
  Else, 스위치는 Default 다(표의 `skipTo`)
- 값 출력은 같은 타입의 첫 값 입력을 넘기고, 없으면 그 타입의 빈 값(거짓 · 0 · 빈 문자열 · 빈 배열 · 빈 객체)이다
- 건너뛴 이벤트는 시작하지 않는다. 건너뛴 순수 노드도 같은 규칙으로 값을 넘긴다

## 병렬

병렬 노드는 가지를 한 스레드에서 함께 돈다. 한 가지가 기다리는 동안(지연 · HTTP 요청 · 틱) 다른 가지가 돈다.
병렬 맵은 실행 방식(`values.mode`)을 스레드(`thread`)로 두면 함수를 Web Worker 에서 돌린다([작업자
스레드](custom-nodes.md#작업자-스레드)). 기본은 동시(`concurrent`)다.

| 노드                           | 뜻                                                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 병렬 분기(`parallel/branches`) | 이어진 가지(Branch 0 ~ 3)를 함께 돌고 모두 끝나면 Completed 로 간다                                                                          |
| 먼저 끝난 것(`parallel/race`)  | 가지를 함께 돌다가 한 가지가 끝나면 나머지를 멈추고, 끝난 가지의 번호를 `winner` 에 싣고 Completed 로 간다                                   |
| 병렬 맵(`parallel/map`)        | 배열의 요소마다 함수(`values.functionId`)를 부른다. 함수의 첫 입력에 요소, 둘째 입력에 차례를 준다. 결과는 처음 순서대로 `results` 에 모은다 |

- 병렬 맵은 한 번에 `concurrency` 개(1 ~ 64, 기본 4)까지 돈다. 함수의 출력이 하나면 결과는 그 값이고, 여럿이면 핀
  이름 → 값의 객체다
- 한 가지가 실패하면 나머지 가지를 멈추고 그 오류로 실행이 끝난다(Try-Catch 로 잡을 수 있다)
- 멈춤 신호와 걸음 수 상한은 모든 가지에 하나로 걸린다. 가지마다 멈춤 신호를 따로 받아 노드(`signal`)와 HTTP 요청이
  취소된다
- 가지는 노드 출력 · 변수 · 한 번만 같은 상태를 같이 본다. 같은 변수를 여러 가지가 바꾸면 나중에 쓴 값이 남는다
- 함수 안의 가지에서 반환에 닿으면 그 함수 호출이 끝나고 다른 가지는 멈춘다
- 디버그는 한 번에 한 곳에서만 멈춘다. 다른 가지는 이어갈 때까지 다음 노드 앞에서 기다린다
- 실행 훅의 `onNodeStart` · `onNodeEnd` 는 겹쳐 올 수 있다. 편집기는 실행 중인 노드를 여럿 표시한다
  (`executingNodes`)

## 디버그

실행 옵션 `debug` 에 `DebugSession` 을 넘기면 디버그 실행이다. 넘기지 않은 실행은 중단점 · 조사식을 보지 않는다.

```ts
import {DebugSession} from '@cvprun/graph/engine';

const session = new DebugSession({
  breakpoints: [{graphId: 'main', nodeId: 'n2'}],
  watches: [{id: 'w1', kind: 'variable', variableId: 'count'}],
  onPause: state => show(state), // 멈춘 자리 · 호출 스택 · 변수 · 핀 값
  onWatch: entry => append(entry),
});
const result = await runtime.run(doc, {debug: session});
// 단추: session.resume() · stepOver() · stepInto() · stepOut() · pause() · stop()
```

- 멈추는 곳은 실행 노드다(실행 직전). 중단점은 그래프 id 와 노드 id 로 정하고 문서에 넣지 않는다. 중단점 노드
  (`debug/breakpoint`)는 디버그 실행에서 늘 멈춘다
- 한 단계: `stepOver` 는 같은 함수(또는 바깥)의 다음 실행 노드, `stepInto` 는 함수 안이라도 다음 실행 노드,
  `stepOut` 은 부른 쪽의 다음 실행 노드에서 멈춘다. `pause` 는 도는 중에 다음 실행 노드에서 멈춘다
- 멈춘 상태(`PausedState`): 자리(`graphId` · `nodeId`) · 까닭 · 걸음 수 · 호출 스택(맨 앞이 지금, 함수 프레임은 호출
  노드를 가진다) · 그래프 변수 · 지역 변수 · 지금 프레임에서 계산된 핀 값
- `stop` 은 멈춰 있으면 바로, 아니면 다음 노드에서 실행을 `aborted` 로 끝낸다
- 조사식은 핀(`{kind: 'pin', graphId, nodeId, pin}`)이나 변수(`{kind: 'variable', variableId}`)다. 값이 바뀔 때마다
  (처음 본 값 포함) 한 줄을 기록한다(`watchLog`). 조사식 노드(`debug/watch`)는 지날 때마다 한 줄이다
- 실행 기록의 항목은 수준(`info` · `warn` · `error`)과 자리(`graphId` · `nodeId`)를 가진다

디버그 노드:

| 노드                   | 뜻                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------- |
| 조사식(`watch`)        | 디버그 실행에서 지나가는 값을 조사식 기록에 남긴다. 값을 그대로 넘긴다                 |
| 중단점(`breakpoint`)   | 디버그 실행에서 여기서 멈춘다. 계량하지 않는다                                         |
| 단언(`assert`)         | 조건이 거짓이면 `assert-failed` 오류로 실행을 끝낸다(디버그가 아니어도)                |
| 구간 시간(`timer`)     | 본문(Body)을 돈 뒤 걸린 시간(ms, `host.now`)을 기록하고 `ms` 로 내고 Completed 로 간다 |
| 값 미리보기(`preview`) | 값을 그대로 넘기는 순수 노드. 편집기가 마지막 값을 노드에 보인다                       |
| 기록(`log`)            | 정보 · 경고 · 오류 수준으로 한 줄을 남긴다                                             |

커스텀 노드는 `NodeFailure(message, code)` 를 던져 오류에 이유를 붙인다(`GraphRuntimeError` 의 `code` 가 된다).

## 함수

함수는 `functions` 의 서명과 `graphs` 의 본문 그래프로 이뤄진다. 노드 셋이 함수를 다룬다.

| 노드                  | 핀                                                                        |
| --------------------- | ------------------------------------------------------------------------- |
| 함수 호출(`fn/call`)  | `values.functionId` 의 함수. 입력 핀 = 서명의 입력, 출력 핀 = 서명의 출력 |
| 함수 입력(`fn/entry`) | 본문의 시작. 출력 핀 = 서명의 입력                                        |
| 반환(`fn/return`)     | 함수를 끝낸다. 입력 핀 = 서명의 출력. 본문에 여럿 둘 수 있다              |

순수 함수(`pure`)는 세 노드 모두 실행 핀이 없다. 호출 노드는 값이 필요할 때 첫 반환 노드의 입력을 계산한다. 핀 id 는
서명의 핀 id 다(비지 않고 겹치지 않으며 `exec` 로 시작하지 않는다). 노드 정의는 핀 없는 자리표시이고, 실제 핀은
`createDefResolver(lookup, functions)` 가 서명으로 만든다.

실행:

- 호출마다 새 프레임(입력 · 지역 변수 · 노드 출력 · 한 번만 같은 상태)을 만든다. 지역 변수는 호출마다 서명의
  `variables` 값에서 시작한다. 변수 노드의 `variableId` 가 지역 변수 id 면 지역 변수를, 아니면 그래프 변수를 쓴다
- 반환 노드에 닿으면 함수가 끝나고 그 입력이 출력이 된다. 닿지 않고 끝나면 출력은 핀의 `default`(없으면 그 타입의
  빈 값)이고, 호출 노드는 그대로 실행을 잇는다
- 재귀를 할 수 있다. 호출 깊이가 256(`DEFAULT_MAX_CALL_DEPTH`, 실행 옵션 `maxCallDepth`)을 넘으면 `call-depth` 오류다
- 중단 · 계속은 함수 밖으로 나가지 않는다(`jump-outside-loop`)

검증(`validateDocument`)이 함수에서 보는 것: 없는 함수를 부르는 호출(`unknown-function`), 같은 이름의 함수
(`duplicate-function-name`), 본문 그래프가 없는 함수(`function-graph-missing`), 쓸 수 없는 핀 id
(`function-pin-invalid`), 순수 함수 본문의 실행 노드(`pure-side-effect`, 경고), 반환에 닿지 않고 끝나는 실행 경로
(`no-return-path`, 경고). 서명에 없는 핀에 붙은 연결선은 `unknown-port` 다.

문서 고치기(모두 새 문서를 돌려준다):

| 함수                                                    | 하는 일                                                                                                                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createFunction(doc, {name, inputs?, outputs?, pure?})` | 빈 함수(함수 입력 → 반환)를 더한다. 이름이 겹치면 뒤에 수를 붙인다                                                                                            |
| `updateFunctionSignature(doc, id, change, lookup)`      | 서명을 고친다. 이름 · 순서만 바뀐 핀의 연결은 남기고, 지운 핀의 연결 · 고정 값과 새 타입에 맞지 않는 연결은 지운다. 순수로 바꾸면 함수 노드의 실행선을 지운다 |
| `extractFunction(doc, graphId, ids, {name, lookup})`    | 고른 노드를 함수로 묶고 그 자리에 호출 노드를 놓는다. 경계의 값 연결이 입력 · 출력 핀이 된다. 실행 노드가 없으면 순수 함수다                                  |

함수로 묶을 수 없는 경우(`ExtractFailure`): 고른 것이 없음(`empty`), 이벤트 노드가 있음(`contains-event`), 함수
입력 · 반환이 있음(`contains-function-node`), 실행이 들어가는 자리가 둘 이상(`multiple-exec-inputs`), 경계를 나가는
실행선이 둘 이상(`multiple-exec-outputs`), 핀이 32 개를 넘음(`too-many-pins`).

## 값 노드

값 노드는 내보낸 JavaScript · Python 과 결과가 같도록 규칙을 하나로 정했다.

- 수가 아닌 결과(무한대 · NaN)는 0 이다: 0 으로 나누기, 음수의 제곱근, 넘치는 거듭제곱
- 반올림(`math/round`)은 0.5 를 0 에서 먼 쪽으로 보낸다(2.5 → 3, -2.5 → -3). 10진 표기로 반올림해 2.675 는 2.68 이다
- 정렬(`array/sort`)은 수를 크기로, 나머지는 문자열의 코드 포인트 순으로 견주고 수가 문자열보다 앞이다(로캘을 쓰지 않는다)
- 문자열의 위치 · 길이는 글자(코드 포인트) 단위다. 음수 시작 위치는 끝에서 센다
- 배열 · 객체 노드는 받은 값을 고치지 않고 새 값을 돌려준다. 객체는 자기 속성만 읽고, `__proto__` 같은 키도 보통
  속성으로 쓴다

포트 · 변수의 값 타입은 `exec` · `boolean` · `integer` · `float` · `string` · `array` · `object` · `any` 여덟이다(`GRAPH_PORT_TYPES`).

## 문서 (`GraphDocument` 버전 2)

본문은 모두 `graphs` 에 있다. id 가 `main` 인 그래프가 이벤트 그래프(시작 이벤트가 있는 본 그래프)이고, 함수는
`graph` 로 자기 본문을 가리킨다. 변수(`variables`)는 모든 그래프가 함께 쓴다.

```json
{
  "version": 2,
  "graphs": [
    {
      "id": "main",
      "nodes": [
        {
          "id": "n1",
          "kind": "event/on-start",
          "position": {"x": 0, "y": 0},
          "data": {"values": {}}
        },
        {
          "id": "n2",
          "kind": "debug/print",
          "position": {"x": 280, "y": 0},
          "data": {"values": {"message": "안녕"}, "label": "출력", "skipped": false},
          "size": {"width": 200, "height": 80}
        }
      ],
      "edges": [
        {
          "id": "e1",
          "source": "n1",
          "sourceHandle": "exec",
          "target": "n2",
          "targetHandle": "exec",
          "portType": "exec"
        }
      ],
      "viewport": {"x": 0, "y": 0, "zoom": 1}
    },
    {"id": "fn_1", "nodes": [], "edges": [], "viewport": {"x": 0, "y": 0, "zoom": 1}}
  ],
  "functions": [
    {
      "id": "fn_1",
      "name": "fetchUser",
      "description": "",
      "inputs": [{"id": "id", "name": "id", "type": "integer", "default": 1}],
      "outputs": [{"id": "ok", "name": "ok", "type": "boolean"}],
      "pure": false,
      "graph": "fn_1",
      "variables": []
    }
  ],
  "variables": [{"id": "v1", "name": "count", "type": "integer", "value": 3}]
}
```

| 칸                      | 뜻                                                                             |
| ----------------------- | ------------------------------------------------------------------------------ |
| `graphs[].id`           | 그래프 id. `main` 이 이벤트 그래프다. 없으면 읽을 때 빈 것을 맨 앞에 더한다    |
| `data.skipped`          | 건너뜀. 실행하지 않고 첫 실행 출력으로 지나간다. 거짓이면 쓰지 않는다          |
| `functions[].inputs`    | 입력 핀(`id` · `name` · `type` · `default`). 이어지지 않으면 `default` 를 쓴다 |
| `functions[].pure`      | 순수 함수. 호출 노드에 실행 핀이 없다                                          |
| `functions[].graph`     | 본문 그래프의 id                                                               |
| `functions[].variables` | 지역 변수. 호출마다 새로 만든다                                                |
| `category` · `color`    | 함수 호출 노드의 팔레트 범주와 머리 색(고를 수 있다)                           |

### 버전 1

옛 문서(버전 1)는 그래프 하나뿐인 모양이다(`version` · `nodes` · `edges` · `variables` · `viewport`). 스키마는 두
버전을 모두 받고, `normalizeDocument` 가 버전 1 을 버전 2 로 올린다(`upgradeDocumentV1`): 그 그래프가 `main` 이 되고
함수는 없다. 저장 · 내보내기는 버전 2 로만 한다. 그래서 버전 1 파일을 읽고 아무것도 고치지 않아도 다시 내보내면
버전 2 가 된다.

### 편집기

편집기(`GraphEditor`)는 문서 전체를 고친다. 그래프마다 탭으로 열고, 함수를 만들거나 서명을 고치면 함수 본문 그래프와
호출 노드를 함께 바꾼다. `onDocumentChange` 는 버전 2 문서 전체를 넘긴다.

### 규칙

- 스키마(`graphDocumentSchema`)는 모양만 본다(배열 · 좌표가 수 · 문자열 길이 · 개수 상한). `kind` · `portType` 의 값
  목록은 보지 않고, 모르는 키도 버리지 않는다 — 노드 정의는 `src/nodes/` 가 가진다
- 정의 없는 `kind` 의 노드는 편집기가 `kind` 를 이름으로 핀 없이 그리고 문제 패널에 "알 수 없는 노드" 로 알린다. 다시
  내보내도 남는다. 실행 흐름이 그 노드에 닿으면 오류 없이 멈춘다
- 노드 · 연결선 · 변수 id 는 1 ~ 256 자, `kind` 는 128 자, `portType` · 변수 `type` 은 32 자까지다
- `normalizeDocument` 는 버전 1 을 올리고, 모르는 버전 · 객체가 아닌 값을 빈 문서로 떨어뜨린다

검증과 실행만 하는 코드(Worker · CLI)는 React 없이 이렇게 쓴다.

```ts
import {
  baseNodes,
  createRuntime,
  graphDocumentSchema,
  normalizeDocument,
  GRAPH_DOCUMENT_MAX_BYTES,
} from '@cvprun/graph/engine';

const text = JSON.stringify(input);
if (new TextEncoder().encode(text).length > GRAPH_DOCUMENT_MAX_BYTES)
  throw new Error('too large');
const doc = normalizeDocument(graphDocumentSchema.parse(input)); // 버전 1 도 받는다

const runtime = createRuntime({nodes: baseNodes});
const result = await runtime.run(doc, {onLog: entry => console.log(entry.message)});
```

## 상한

| 항목   | 값                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------- |
| 문서   | 직렬화한 UTF-8 8 MiB(`GRAPH_DOCUMENT_MAX_BYTES`, 8,388,608 바이트). 스키마는 크기를 보지 않는다. 부르는 쪽이 본다 |
| 그래프 | 한 문서에 256 개(`GRAPH_MAX_GRAPHS`). 이벤트 그래프 하나와 함수 본문들이다                                        |
| 함수   | 255 개(`GRAPH_MAX_FUNCTIONS`). 이름은 1 ~ 128 자(`GRAPH_NAME_MAX`), 설명은 2,000 자, 입력 · 출력 핀은 각 32 개    |
| 실행   | 한 번에 10,000 걸음(`DEFAULT_MAX_STEPS`)                                                                          |

문서 상한은 노드 5,000 · 연결선 6,000 · 프레임 30 의 견본(`src/editor/large-sample.ts`)으로 정했다. 그 문서는 압축한
JSON 이 1.22 MiB(1,278,376 바이트), 들여쓴 JSON 이 2.44 MiB(2,558,980 바이트)다. 들여쓴 것의 세 배쯤을 두어 노드
이름 · 긴 값 · 함수 본문이 붙어도 들어가게 했다. graph.cvp.run 처럼 문서를 D1 한 행(1 MiB 안팎)에 두는 host 는 자기
상한을 따로 둔다.

## 엄격한 CSP 와 zod

zod 4 는 객체 스키마로 처음 검사할 때 `new Function` 으로 eval 이 되는지 떠본다. 시도는 잡아 삼키지만 엄격한
CSP(`script-src 'self'`, `'unsafe-eval'` 없음)는 그 시도를 위반으로 보고한다(`securitypolicyviolation` · 콘솔
오류). `graphDocumentSchema` 는 처음 검사할 때 만들므로(`z.lazy`) 모듈을 읽기만 해서는 떠보지 않는다. 그런 CSP 의
host 는 처음 검사하기 전에 한 번 부른다.

```ts
import {configureStrictCsp} from '@cvprun/graph/engine';

configureStrictCsp(); // z.config({jitless: true}) 를 이 패키지의 zod 에 건다
```

데모 앱이 이렇게 한다(`demo/main.tsx`). 검사 결과는 같고 느려지는 것은 큰 문서에서도 눈에 띄지 않는다. zod 설정은
전역이라 같은 zod 를 쓰는 host 의 다른 스키마에도 적용된다.

## 노드 더하기

이 저장소의 기본 노드를 더할 때의 차례다. 라이브러리를 쓰는 쪽이 자기 노드를 만드는 것은 [커스텀 노드](custom-nodes.md)
를 본다. 둘 다 `defineNode` 로 만든다.

1. `src/nodes/<범주>.ts` 에 `defineNode({...})` 를 더하고 그 파일의 배열에 넣는다. 새 범주면 `src/nodes/index.ts` 의
   `baseNodes` 에 묶음을 더하고 `src/core/schema.ts` 의 `CATEGORY_COLORS` 에 색을 둔다
2. `run` 은 입력 값만 보고 출력 값을 돌려준다. 시각 · 난수 · 기다림 · 요청은 `host` 로만 만진다. `eval` 은 쓰지 않는다
3. 문구: `src/i18n/locales/{ko,en}.json` 의 `graph.nodes.<kind 의 / 와 - 를 _ 로>.{label,description}`, 새 포트 id 는
   `graph.ports.<id>`, 새 범주는 `graph.categories.<이름>`
4. `src/nodes/registry.test.ts` 의 노드 수(`NODE_COUNT`)를 고친다 — 이 시험이 ko · en 문구와 kind 의 1:1 도 본다
5. kind 를 바꾸면 옛 문서를 위해 `src/core/serialization.ts` 의 `RENAMED_KINDS` 에 옛 → 새를 적는다
6. 코드 내보내기: `src/nodes/emit-js.ts` · `src/nodes/emit-python.ts` 에 그 kind 의 코드를 더한다([코드 내보내기](codegen.md))
7. 시험: `src/nodes/` 나 `src/runtime/` 의 시험에서 kind 를 불러 결과를 보고, 일치 시험의 문서에서 그 노드가 실행되게
   한다. 값 노드는 저절로 들고, 실행 노드는 `src/codegen/equivalence.testing.ts` 의 `FLOW_CASES` 에 더한다.
   `src/codegen/coverage.test.ts` 가 기본 노드마다 둘을 본다. 실행되지 않는 노드(핀 없는 메모)만 그 파일의 `NOT_RUN`
   에 까닭과 함께 둔다
