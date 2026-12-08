# 문서 형식

그래프 문서(`GraphDocumentBody` v1)의 모양 · 상한 · 노드 더하는 법이다. 데모 앱이 내보내는 `<이름>.graph.json` 과
graph.cvp.run 이 저장하는 문서가 같은 형식이라 서로 오갈 수 있다. 타입은 `src/core/document.ts`, 검사는
`src/core/document-schema.ts` 다. 둘 다 `@cvprun/graph/engine` 에서 가져온다.

## 개념

| 말     | 뜻                                                                                                                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 노드   | 실행 노드(흰 실행 핀 ▶ 으로 이어진다)와 순수 노드(값 핀만 있고 값이 필요할 때 계산된다). 이벤트 노드가 실행의 시작점이다                                  |
| 연결선 | 실행선(exec)과 값선(data). 값선은 포트 타입이 맞아야 이어지고, 정해진 쌍은 변환 노드를 끼워 자동으로 잇는다                                               |
| 변수   | 그래프의 이름 붙은 값. 변수 패널에서 만들고 캔버스로 끌어 '변수 읽기' 노드를 만든다                                                                       |
| 실행   | 브라우저에서 한다(`src/runtime/engine.ts`). 실행 단추는 모든 '시작 이벤트' 를 차례로, 드롭다운은 고른 커스텀 이벤트 하나를 실행한다. 최대 10,000 걸음이다 |

노드는 범주 10개 · 50종이다(`src/nodes/registry.test.ts` 가 수를 고정한다).

| 범주             | kind                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Events (3)       | `event/on-start` · `event/custom` · `event/call`                                                                                          |
| Flow Control (6) | `flow/branch` · `flow/for-loop` · `flow/for-each` · `flow/while` · `flow/sequence` · `flow/delay`                                         |
| Variables (2)    | `var/get` · `var/set`                                                                                                                     |
| Math (11)        | `math/add` · `subtract` · `multiply` · `divide` · `modulo` · `negate` · `abs` · `min` · `max` · `clamp` · `random`                        |
| Comparison (6)   | `compare/equal` · `not-equal` · `greater` · `less` · `gte` · `lte`                                                                        |
| Logic (3)        | `logic/and` · `logic/or` · `logic/not`                                                                                                    |
| String (5)       | `string/concat` · `length` · `contains` · `format` · `to-string`                                                                          |
| Array (6)        | `array/create` · `get` · `length` · `push` · `filter` · `map`                                                                             |
| Utility (7)      | `cast/float-to-int` · `cast/to-string` · `cast/to-bool` · `cast/string-to-int` · `cast/string-to-float` · `util/comment` · `util/reroute` |
| Debug (1)        | `debug/print`                                                                                                                             |

포트 · 변수의 값 타입은 `exec` · `boolean` · `integer` · `float` · `string` · `array` · `object` · `any` 여덟이다(`GRAPH_PORT_TYPES`).

## 문서 (`GraphDocumentBody` v1)

```json
{
  "version": 1,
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
      "data": {"values": {"message": "안녕"}, "label": "출력", "collapsed": false},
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
  "variables": [{"id": "v1", "name": "count", "type": "integer", "value": 3}],
  "viewport": {"x": 0, "y": 0, "zoom": 1}
}
```

- 스키마(`graphDocumentSchema`)는 모양만 본다(배열 · 좌표가 수 · 문자열 길이). `kind` · `portType` 의 값 목록은 보지
  않고, 모르는 키도 버리지 않는다 — 노드 정의는 `src/nodes/` 가 가진다
- 정의 없는 `kind` 의 노드는 편집기가 "알 수 없는 노드" 로 그리고 다시 내보내도 남는다. 실행 흐름이 그 노드에 닿으면
  오류 없이 멈춘다
- 노드 · 연결선 · 변수 id 는 1 ~ 256 자, `kind` 는 128 자, `portType` · 변수 `type` 은 32 자까지다
- `normalizeDocument` 는 모르는 버전 · 객체가 아닌 값을 빈 문서로 떨어뜨린다(옮겨 읽는 길은 아직 없다)

검증과 실행만 하는 코드(Worker · CLI)는 React 없이 이렇게 쓴다.

```ts
import {
  deserializeGraph,
  getNodeDef,
  graphDocumentSchema,
  GraphEngine,
  findDefaultEntries,
  GRAPH_DOCUMENT_MAX_BYTES,
} from '@cvprun/graph/engine';

const text = JSON.stringify(input);
if (new TextEncoder().encode(text).length > GRAPH_DOCUMENT_MAX_BYTES)
  throw new Error('too large');
const document = graphDocumentSchema.parse(input);

const {nodes, edges, variables} = deserializeGraph(document, getNodeDef);
const engine = new GraphEngine(getNodeDef);
const result = await engine.execute(
  nodes,
  edges,
  variables,
  findDefaultEntries(nodes).map(n => n.id),
  {onLog: entry => console.log(entry.message)}
);
```

## 상한

| 항목 | 값                                                                                                                |
| ---- | ----------------------------------------------------------------------------------------------------------------- |
| 문서 | 직렬화한 UTF-8 1 MiB(`GRAPH_DOCUMENT_MAX_BYTES`, 1,048,576 바이트). 스키마는 크기를 보지 않는다. 부르는 쪽이 본다 |
| 실행 | 한 번에 10,000 걸음(`GraphEngine.execute` 의 `maxSteps`)                                                          |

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
