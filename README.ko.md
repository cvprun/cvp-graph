# cvp-graph

[English](README.md)

React 용 Blueprint 방식 비주얼 프로그래밍 그래프 편집기 · 실행 엔진([`@cvprun/graph`](https://www.npmjs.com/package/@cvprun/graph))과
그것으로 만든 서버 없는 데모 앱이다. 그래프를 그리고 브라우저에서 실행하고 JSON 으로 내보낸다. 파일은 기기 밖으로
나가지 않는다.

- **편집기**: 다이어그램 라이브러리 없이 그리는 캔버스(노드 5,000 개에서도 프레임마다 16 ms 이하), 형이 있는 핀
  (실행 · 데이터), 그래프 탭, 함수, 변수, 인스펙터, 명령 팔레트, 빠른 편집(Tab 으로 노드 찾기 · 맞춤 · 선에 끼우기 ·
  프레임 · 메모), 미니맵, 되돌리기 · 다시 하기, 읽기 전용, 자동 정렬(직접 구현한 층 배치)
- **디버거**: 중단점 · 한 단계씩 · 조사식 · 호출 스택 · 노드 위의 값 · 병렬 맵의 스레드 보기
- **엔진**: 이벤트 · 흐름 · 변수 · 산술 · 비교 · 논리 · 문자열 · 배열 · 객체 · 함수 · 형 변환 · 디버그 · HTTP 요청 ·
  병렬의 노드 100 개. JavaScript 가 도는 곳이면 어디서든(Web Worker 에서도) 돌고 `zod` 만 쓴다
- **코드 내보내기**: 그래프를 혼자 도는 JavaScript · Python 파일로 바꾼다
- **문서**: 버전이 있는 JSON 본문(`GraphDocumentBody`, 그래프 여럿과 함수를 담는 버전 2)과 zod 스키마 · 버전 1
  올리기 · 8 MiB 상한

## 설치

```sh
npm install @cvprun/graph react react-dom i18next react-i18next
```

```tsx
import {GraphEditor, emptyGraphDocument, graphI18n} from '@cvprun/graph';
import '@cvprun/graph/style.css';

// i18next 에 graphI18n.resources 를 graphI18n.ns 이름공간으로 먼저 등록한다.
<GraphEditor
  graphKey="my-graph"
  initialDocument={emptyGraphDocument()}
  onDocumentChange={document => save(document)}
/>;
```

React 없이 문서를 검사하거나 실행하려면 `@cvprun/graph/engine` 을, 문서를 혼자 도는 JavaScript · Python 파일로 바꾸려면
`@cvprun/graph/codegen` 을 쓴다. 자세한 것은 안내서를 본다.

| 안내서                                      | 내용                                                   |
| ------------------------------------------- | ------------------------------------------------------ |
| [공개 API](docs/guides/api.md)              | 진입점 · `GraphEditor` prop · 문구 · CSS · 엄격한 CSP  |
| [문서 형식](docs/guides/document-format.md) | `GraphDocumentBody` · 상한 · 노드 더하기               |
| [커스텀 노드](docs/guides/custom-nodes.md)  | 자기 노드 · 실행 호스트 · 노드가 돌 수 있는 곳         |
| [코드 내보내기](docs/guides/codegen.md)     | `generateCode`: 문서를 JavaScript · Python 으로 바꾼다 |
| [캔버스](docs/guides/canvas.md)             | 캔버스를 그리는 법 · 성능 시험과 잰 값                 |
| [데모 앱](docs/guides/demo-app.md)          | 데모 앱의 구조 · 견본 · 덩어리 · 헤더                  |
| [게시](docs/guides/publishing.md)           | 라이브러리 빌드 · 패키지 점검 · 게시                   |
| [이식 기준](docs/guides/origin.md)          | 코드를 어디서 가져왔고 옮기며 무엇을 바꿨는가          |

## 데모 앱

`npm run dev` 로 띄운다. 빈 그래프로 시작하거나 `.graph.json` 파일을 열거나 견본 여덟(함수 · HTTP 요청 · 병렬 · 디버그 등) 가운데 하나를 골라 고치고
실행한 뒤 내보낸다. 작업은 탭의 메모리에만 있다.

## 스크립트

| 스크립트                | 하는 일                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `npm run dev`           | 데모 앱 개발 서버(포트 48942)                               |
| `npm run build`         | 타입 검사와 데모 앱 빌드(`dist/`)                           |
| `npm run build:lib`     | 라이브러리 빌드(`dist-lib/`: ESM · 타입 선언 · CSS)         |
| `npm run preview`       | `dist/` 를 `wrangler pages dev` 로 띄운다(운영과 같은 헤더) |
| `npm test`              | 단위 시험(Vitest)                                           |
| `npm run e2e`           | `dist/` 에 대한 E2E 시험(Playwright · Chromium)             |
| `npm run perf`          | 노드 5,000 에서 캔버스 성능 시험(CI 에는 들지 않는다)       |
| `npm run pack:check`    | 라이브러리를 빌드하고 npm 패키지를 점검한다                 |
| `npm run storybook:dev` | 라이브러리 부품의 Storybook(포트 6032)                      |
| `./check-all.sh`        | 위를 모두 CI 순서로                                         |

`./node` · `./npm` · `./npx` 는 처음 쓸 때 고정한 Node.js 버전(`.node-version`)을 저장소 안에 설치한다.

## 라이선스

[MIT](LICENSE). `public/samples/` 의 견본 그래프는 [CC0 1.0](public/samples/LICENSES.md) 이다.
