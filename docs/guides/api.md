# 공개 API

`@cvprun/graph` 는 진입점이 넷이다. 편집기 화면이 필요 없으면(서버 · 워커에서 그래프를 실행하거나 문서를 검사할
때) `@cvprun/graph/engine` 만 가져온다. 작업자 스레드 파일은 `@cvprun/graph/worker` 를, 문서를 코드로 바꾸는 쪽은
`@cvprun/graph/codegen` 을 쓴다.

| 진입점                  | 내용                                                                                           | 실행 중에 가져오는 패키지                         |
| ----------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `@cvprun/graph`         | `GraphEditor` · 편집기 부품 · 스토어(`useGraphEditor`) · 단축키 · 문구 묶음 · 자동 정렬 + 엔진 | React · xyflow · zustand 등 `dependencies` · peer |
| `@cvprun/graph/engine`  | 실행 엔진 · 노드 정의와 레지스트리 · 문서 형식(타입 · 스키마 · 직렬화) · 검증 · 문구 해석      | `zod` 뿐. React · DOM 전역을 쓰지 않는다          |
| `@cvprun/graph/worker`  | 작업자 스레드 안에서 함수를 받아 실행하는 쪽(`startGraphWorker`) · 작업자 규약                 | `zod` 뿐. React · DOM 전역을 쓰지 않는다          |
| `@cvprun/graph/codegen` | 코드 내보내기(`generateCode`): 문서를 JavaScript · Python 으로 바꾼다                          | `zod` 뿐. React · DOM 전역을 쓰지 않는다          |

문서 형식은 [문서 형식](document-format.md) 을 본다.

## 설치

```sh
npm install @cvprun/graph react react-dom i18next react-i18next
```

peer 는 `react` · `react-dom`(19) · `i18next`(25 이상) · `react-i18next`(15 이상)다. 엔진만 쓰면 peer 는 필요 없다.

## `GraphEditor`

```tsx
import {GraphEditor, emptyGraphDocument, type GraphDocumentBody} from '@cvprun/graph';
import '@cvprun/graph/style.css';

function Editor({id, saved}: {id: string; saved: GraphDocumentBody | null}) {
  return (
    <div style={{height: '100vh', display: 'flex', flexDirection: 'column'}}>
      <GraphEditor
        graphKey={id}
        initialDocument={saved ?? emptyGraphDocument()}
        onDocumentChange={document => queueSave(id, document)}
        colorMode="dark"
      />
    </div>
  );
}
```

| prop               | 형                                      | 뜻                                                                                                                  |
| ------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `graphKey`         | `string`                                | 그래프를 가리키는 키. 바뀌면 `initialDocument` 를 다시 읽고 되돌리기 기록 · 실행 기록을 비운다                      |
| `initialDocument`  | `GraphDocumentBody`                     | 처음 문서(버전 1 도 받는다). 같은 `graphKey` 로는 다시 읽지 않는다(편집 중에 host 가 넘기는 문서가 바뀌어도 괜찮다) |
| `readOnly`         | `boolean`                               | 읽기 전용. 아래 "읽기 전용"                                                                                         |
| `onDocumentChange` | `(document: GraphDocumentBody) => void` | 문서가 바뀔 때마다 정규화한 버전 2 문서로 부른다. 고르기 · 크기 재기 · 실행처럼 문서가 그대로면 부르지 않는다       |
| `toolbarEnd`       | `ReactNode`                             | 도구 줄 오른쪽 끝에 그릴 것(저장 단추 · 저장 상태 등)                                                               |
| `colorMode`        | `'light' \| 'dark' \| 'system'`         | 캔버스(xyflow)의 색 모드. 기본 `'system'`. 나머지 색은 CSS 의 `.dark` 를 따른다(아래 "CSS")                         |
| `layoutStorage`    | `Pick<Storage, 'getItem' \| 'setItem'>` | 패널 크기를 기억할 저장소(`localStorage` 등). 주지 않으면 기억하지 않는다                                           |
| `nodes`            | `readonly NodeDef[]`                    | 쓸 노드. 기본 `baseNodes`. 커스텀 노드는 `[...baseNodes, myNode]`([커스텀 노드](custom-nodes.md))                   |
| `host`             | `RuntimeHost`                           | 실행에 쓸 호스트(계량 · 서버 호출 · 요청 등). 기본은 이 브라우저다                                                  |
| `className`        | `string`                                | 바깥 상자의 클래스                                                                                                  |

편집기는 부모를 꽉 채운다(`flex-1`). 부모가 높이를 정해야 한다(위 예처럼 세로 flex).

### 저장 단추

`onDocumentChange` 는 바뀔 때마다 부르므로 자동 저장의 디바운스는 host 가 한다. 단추를 누를 때 지금 문서를 바로 읽으려면
스토어에서 직렬화한다.

```tsx
import {GraphEditor, serializeGraph, useGraphEditor} from '@cvprun/graph';

function SaveButton({onSave}: {onSave: (document: GraphDocumentBody) => void}) {
  return (
    <button
      type="button"
      onClick={() => onSave(serializeGraph(useGraphEditor.getState()))}
    >
      저장
    </button>
  );
}

<GraphEditor
  graphKey={id}
  initialDocument={saved}
  toolbarEnd={<SaveButton onSave={save} />}
/>;
```

### 읽기 전용

`readOnly` 면 노드를 더하거나 옮기거나 잇거나 지우지 못하고, 노드 · 검사기 · 변수 패널의 입력과 자동 정렬 단추가
막히며, 편집 단축키(되돌리기 · 붙여넣기 · 복제 · 지우기 등)를 무시한다. 고르기 · 확대 · 복사 · 실행과 실행 진입점
고르기는 된다. 도구 줄 아래에 "보기 전용" 안내가 보인다. 부품을 직접 조립할 때는 `GraphReadOnlyContext` 를 쓴다.

### 편집기는 한 페이지에 하나

편집 상태(노드 · 연결선 · 변수 · 되돌리기 기록 · 실행 기록)는 모듈 수준의 zustand 스토어(`useGraphEditor`) 하나에
있다. `GraphEditor` 를 한 페이지에 둘 그리면 같은 그래프를 보인다. 그래프를 바꿀 때는 `graphKey` 를 바꾼다.

### 새 편집기(만드는 중)

`GraphEditorNext` 는 React Flow 없이 캔버스로 그리는 새 편집기다(docs/plans/blueprint-editor.md). 임시 이름이다:
phase 22 에서 `GraphEditor` 가 이것으로 바뀌고 이 이름은 없어진다.

| prop               | 뜻                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------- |
| `graphKey`         | 그래프를 가리키는 키. 바뀌면 `initialDocument` 를 다시 읽고 되돌리기 기록을 비운다 |
| `initialDocument`  | 처음 문서(버전 1 이면 올린다)                                                      |
| `graphId`          | 처음 열 그래프(기본 `main`)                                                        |
| `readOnly`         | 고르기 · 복사 · 화면 옮기기만 된다                                                 |
| `onDocumentChange` | 문서가 바뀔 때마다 문서 전체(v2)를 넘긴다. 고르기 · 화면 옮기기는 바뀜이 아니다    |
| `nodes`            | 노드 정의(기본 `baseNodes`)                                                        |
| `host`             | 실행에 쓸 호스트(기본은 이 브라우저)                                               |
| `toolbarEnd`       | 도구 줄의 오른쪽 끝에 그릴 것                                                      |
| `layoutStorage`    | 패널 크기 · 미니맵을 기억할 저장소(`cvp-graph-shell-*` 키). 없으면 기억하지 않는다 |

화면은 도구 줄(실행 · 진입점 · 중지 · 명령 팔레트 · 자동 정렬 · `toolbarEnd`) · 왼쪽(노드 팔레트 · 개요: 그래프 ·
함수 · 변수) · 그래프 탭 · 캔버스(확대 단추 · 미니맵 · 책갈피) · 아래 패널(실행 로그 · 문제) · 오른쪽 인스펙터 · 상태
줄(노드 · 연결 · 고른 것 · 화면 안의 노드 · 확대)이다. Ctrl K 는 명령과 노드를 한 창에서 찾는 명령 팔레트다. 실행 · 디버그: F5 실행(멈춰 있으면 계속) · Shift F5 중지 ·
F9 중단점 · F10 한 단계 · F11 안으로 · Shift F11 밖으로. Alt + 연결선 클릭은 그 값을 조사식에 더한다. 아래 패널에
중단점 · 조사식 · 호출 스택 탭이 있고, 실행한 노드 위에는 마지막 값이, 오류 난 노드에는 까닭이 붙는다. 실행을 막는
문제(서버 연결 없음 등)가 있으면 실행하지 않고 알린다. 함수: 개요의 + 로 만들고, 함수 그래프를 열고 아무것도 고르지
않으면 인스펙터 자리에 함수 패널(서명 · 지역 변수 · 비동기 · 작업자 스레드 · 실행 위치 · 쓰이는 곳 · 복제 · 지우기)이
뜬다. 서명을 고치면 호출 노드가 함께 바뀌고, 그래서 끊긴 연결선은 문제 패널에 뜬다. 고른 노드는 메뉴 · 명령
팔레트의 "함수로 묶기" 로 함수가 되고(Ctrl Z 로 되돌린다), 묶지 못하면 까닭을 알린다. 호출 노드를 두 번 누르면 그
함수로 들어간다. 도구 줄의 "내보내기" 는 코드 내보내기 창(JavaScript · Python · 나란히, 주석 넣기, 복사 · 파일
저장)을 연다. 고른 노드가 만든 줄을 밝히고, 내보낼 수 없는 노드를 목록으로 보인다(누르면 그 노드로 간다). 코드
생성 모듈은 창을 열 때 읽는다. 병렬 맵을 고르면 인스펙터에 부를 함수 · 한 번에 도는 수 · 스레드 조건(호스트 ·
함수 · 디버그)이 뜨고, 아래 패널의 스레드 탭은 병렬 맵마다 줄(작업자)이 맡은 요소와 진행을 보인다.

편집기마다 스토어가 하나라 한 페이지에 여럿을 둘 수 있다(지금의 `GraphEditor` 와 다르다). 클립보드는 편집기 사이에
함께 쓴다. 편집: 누르기 · Shift 누르기 · 빈 곳 끌기(상자) · Ctrl A 로 고르고, 끌어 옮기고(프레임은 머리를 잡으면 안의
노드와 함께), 핀을 끌어 잇는다(맞는 핀은 밝아지고 타입이 다르면 변환 노드를 끼운다). Ctrl + 핀 끌기는 연결 옮기기,
Alt + 핀 클릭은 끊기다. Delete · Ctrl C/V/D/Z/Y 와 팔레트 · 변수 끌어 놓기(`application/cvp-node-kind` ·
`application/cvp-graph-variable`, Alt 를 누르고 놓으면 변수 쓰기)가 된다. 캔버스 색은 CSS 변수 `--graph-canvas-background` ·
`--graph-grid-minor` · `--graph-grid-major` · `--graph-pin-<타입>` · `--graph-memo-*` 과 노드 · 프레임 변수에서 읽고,
`<html>` 의 클래스나 OS 설정이 바뀌면 다시 읽는다. 노드는 형태(이벤트 · 실행 · 순수 · 간략 · 변수 알약 · 함수 호출 ·
리라우트 · 프레임 · 메모)마다 다르게 그리고, 핀은 타입마다 모양(실행 오각형 · 배열 둥근 사각형 · 객체 육각형 · 그 밖은
원)과 색이 다르다. 머리 띠의 글자는 바탕과 4.5:1 이 되게 흰색 · 검은색을 고르고, 둘 다 모자라면 바탕을 어둡게 한다.

빠른 편집: Tab · 빈 곳 우클릭 · 핀을 빈 곳에 놓기로 노드 찾기를 연다(핀에서 열면 이을 수 있는 노드만, 변환을 끼우는
것은 "변환" 표시). 끌면 다른 노드의 선에 달라붙고(Alt 는 끈다), 선이 없는 노드를 선 위에 놓으면 끼우고, 흔들면
선을 뺀다. Alt + 빈 곳 끌기는 선 자르기, 값 선 두 번 누르기는 리라우트, Q 는 선 곧게 펴기다. C 는 프레임으로 묶기,
H 는 접기, M 은 건너뛰기, Ctrl F 는 그래프에서 찾기다. 프레임 이름과 메모는 두 번 눌러 고치고, 프레임 색
(`values.color`)과 맞춤은 우클릭 메뉴에 있다.

### 부품을 직접 조립하기

`GraphCanvas` · `NodePalette` · `NodeInspector` · `VariablesPanel` · `ExecutionLog` · `EditorToolbar` 를 따로 내보낸다.
모두 같은 스토어를 읽는다. 문서를 채우는 것은 `useGraphEditor.getState().hydrate(deserializeGraph(normalizeDocument(doc),
getNodeDef))` 이고, 바뀜을 아는 것은 `useGraphEditor.subscribe` 와 `hasDocumentChange` 다(`src/GraphEditor.tsx` 가 하는
것과 같다). 캔버스는 단축키(`useGraphHotkeys`)를 스스로 건다.

## 문구

편집기의 문구는 i18next 이름공간 `cvpGraph` 에 있다(ko · en). host 의 i18next 에 `graphI18n` 을 등록한다. host 의 다른
이름공간과 섞이지 않는다.

```ts
import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';
import {graphI18n} from '@cvprun/graph';

void i18n.use(initReactI18next).init({
  resources: {
    ko: {app: koApp, [graphI18n.ns]: graphI18n.resources.ko},
    en: {app: enApp, [graphI18n.ns]: graphI18n.resources.en},
  },
  ns: ['app', graphI18n.ns],
  defaultNS: 'app',
  fallbackLng: 'en',
});
```

언어는 host 의 `i18n.language` 를 따른다. 노드 · 포트 · 범주 이름은 엔진의 `resolveNodeLabel` 등이 같은 문구에서
찾는다(문구가 없으면 노드 정의의 영어 이름을 쓴다).

## CSS

| 파일                      | 쓰는 곳                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `@cvprun/graph/style.css` | Tailwind 를 쓰지 않는 host. 컴파일한 Tailwind 유틸리티 · 화면 토큰 · xyflow 의 CSS 가 다 들었다                          |
| `@cvprun/graph/theme.css` | Tailwind v4 를 쓰는 host. 화면 토큰(`@theme`)만 있다. 클래스는 host 의 Tailwind 가 만들고 xyflow 의 CSS 는 따로 가져온다 |

```css
/* Tailwind v4 host */
@import 'tailwindcss';
@import '@cvprun/graph/theme.css';
@import '@xyflow/react/dist/style.css';
@source '../node_modules/@cvprun/graph/dist-lib';
```

어두운 테마는 `<html class="dark">` 로 켠다. 클래스가 없으면 OS 설정(`prefers-color-scheme`)을 따르므로, 사용자가 밝게를
고른 것은 `<html class="light">` 로 알린다(데모의 `demo/chrome/theme.ts`). JS 는 CSS 를 가져오지 않는다.

## 엄격한 CSP

데모 앱의 CSP(`public/_headers`)가 기준이다. 편집기가 바라는 것은 하나다.

- `'unsafe-eval'` 이 없으면 처음 문서를 검사하기 전에 `configureStrictCsp()` 를 부른다(zod 가 eval 을 떠보지 않게
  한다, [문서 형식](document-format.md) 의 "엄격한 CSP 와 zod")

그 밖에 바깥 주소로 나가는 요청은 없다. 스타일은 `style-src 'unsafe-inline'` 이 필요하다(xyflow 가 노드 위치를 인라인
스타일로 둔다).

## 엔진만 쓰기

```ts
import {baseNodes, createRuntime, graphDocumentSchema} from '@cvprun/graph/engine';

const parsed = graphDocumentSchema.safeParse(JSON.parse(text));
if (!parsed.success) throw new Error('not a graph document');

const runtime = createRuntime({
  nodes: baseNodes,
  host: {meter: (kind, cost) => usage.add(kind, cost)},
});
const result = await runtime.run(parsed.data, {
  maxSteps: 10_000,
  onLog: entry => console.log(entry.message),
});
```

`run` 은 문서(저장 형식)나 실행 모델(`{nodes, edges, variables}`)을 받고 `{logs, variables, nodeOutputs, stepCount,
issues, error?}` 를 돌려준다. 진입점(`entry`)을 비우면 모든 시작 이벤트를 차례로 돈다. 노드 id 를 주면 그 노드부터 돈다
(커스텀 이벤트 노드를 주면 `payload` 는 비어 있다. 값과 함께 부르는 것은 그래프 안의 `event/call` 노드다).

- 실행 전에 `validate` 와 같은 검사를 하고 그 결과를 `issues` 에 싣는다. 실행 위치 문제(서버 전용 노드인데 서버가
  없다 등)가 있으면 실행하지 않고 `error` 를 채운다. 문제 하나는 `{code, severity, nodeId?, edgeId?, message,
messageKey, params}` 이고 `messageKey` 는 `graph.issues.<code>` 다
- 걸음 수 상한(`maxSteps`, 기본 10,000)을 넘거나 `signal` 로 멈추면 `error` 가 있다. 노드가 던진 오류는
  `GraphRuntimeError` 이고 `nodeId` 를 싣는다
- 옛 API `new GraphEngine(getNodeDef, host).execute(nodes, edges, variables, entries, hooks)` 도 그대로 쓸 수 있다

호스트(`RuntimeHost`)와 커스텀 노드는 [커스텀 노드](custom-nodes.md) 를 본다.

## 자동 정렬만 쓰기

`layoutGraph(nodes, edges)` 는 `{id, width?, height?}` 노드와 `{id, source, target}` 연결선을 받아 위치를 돌려준다.
층 배치를 직접 구현했고 워커 없이 같은 스레드에서 돈다(노드 5,000 · 연결 6,000 에서 약 0.1 초). 같은 입력에는 같은
결과를 낸다. 노드에 `position` 과 `parentId` 를 주면 `parentId` 가 가리키는 노드(프레임 등)와 그 아래 노드들이 지금의
상대 위치를 지키며 한 덩어리로 옮겨지고, 연결선에 `exec: true` 를 주면 실행선을 먼저 따라 층과 순서를 정한다. 기다릴
필요가 없으면 같은 결과를 바로 돌려주는 `layoutGraphSync` 를 쓴다.
