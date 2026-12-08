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

노드는 범주 11개 · 85종이다(`src/nodes/registry.test.ts` 가 수를 고정한다).

| 범주              | kind                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Events (4)        | `event/on-start` · `event/custom` · `event/call` · `event/tick`                                                                                                                      |
| Flow Control (15) | `flow/branch` · `for-loop` · `for-each` · `while` · `sequence` · `delay` · `if-else` · `switch` · `do-while` · `break` · `continue` · `do-once` · `gate` · `flip-flop` · `try-catch` |
| Variables (4)     | `var/get` · `var/set` · `var/increment` · `var/decrement`                                                                                                                            |
| Math (18)         | `math/add` · `subtract` · `multiply` · `divide` · `modulo` · `negate` · `abs` · `min` · `max` · `clamp` · `random` · `power` · `sqrt` · `round` · `floor` · `ceil` · `sin` · `cos`   |
| Comparison (6)    | `compare/equal` · `not-equal` · `greater` · `less` · `gte` · `lte`                                                                                                                   |
| Logic (5)         | `logic/and` · `logic/or` · `logic/not` · `logic/xor` · `logic/select`                                                                                                                |
| String (10)       | `string/concat` · `length` · `contains` · `format` · `to-string` · `split` · `join` · `substring` · `replace` · `case`                                                               |
| Array (10)        | `array/create` · `get` · `length` · `push` · `filter` · `map` · `set` · `remove` · `reduce` · `sort`                                                                                 |
| Object (5)        | `object/create` · `get` · `set` · `keys` · `merge`                                                                                                                                   |
| Utility (7)       | `cast/float-to-int` · `cast/to-string` · `cast/to-bool` · `cast/string-to-int` · `cast/string-to-float` · `util/comment` · `util/reroute`                                            |
| Debug (1)         | `debug/print`                                                                                                                                                                        |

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

### 지금의 편집기

지금의 편집기(`GraphEditor`)는 이벤트 그래프(`main`)만 그리고 고친다. 다른 그래프와 함수는 읽은 그대로 지켜
`onDocumentChange` 로 넘기는 문서에 다시 넣는다(`serializeGraph(model, base)`).

### 규칙

- 스키마(`graphDocumentSchema`)는 모양만 본다(배열 · 좌표가 수 · 문자열 길이 · 개수 상한). `kind` · `portType` 의 값
  목록은 보지 않고, 모르는 키도 버리지 않는다 — 노드 정의는 `src/nodes/` 가 가진다
- 정의 없는 `kind` 의 노드는 편집기가 "알 수 없는 노드" 로 그리고 다시 내보내도 남는다. 실행 흐름이 그 노드에 닿으면
  오류 없이 멈춘다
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
