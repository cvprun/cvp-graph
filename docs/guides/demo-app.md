# 데모 앱

`demo/` 는 라이브러리를 쓰는 서버 없는 정적 웹 앱이다. 그래프 하나를 브라우저 메모리에서 그리고 실행하며, 결과는
`.graph.json` 으로 내려받는다. 새로 고치면 작업이 사라진다.

## 구조

| 자리                    | 내용                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `demo/App.tsx`          | 화면 하나(라우터 없음). 위 띠 · 빈 화면 또는 편집 화면 · 바꾸기 확인 · 놓기 덮개 · 토스트를 조립한다                       |
| `demo/EditorScreen.tsx` | 편집 화면. 라이브러리의 `GraphEditor` 와 도구 줄 끝의 바뀜 표시 · 내보내기 단추. 처음 쓸 때 읽는다(`lazy`)                 |
| `demo/host.ts`          | 편집기에 주는 호스트. HTTP 요청 노드의 `fetch` 를 같은 출처 · GET · `/samples/http/` 로 좁힌다(아래 "HTTP 요청")           |
| `demo/graph-worker.ts`  | 병렬 맵(스레드)의 작업자 파일. `startGraphWorker({nodes: baseNodes})` 한 줄이다. `host.spawnWorker` 가 띄운다              |
| `demo/store/graph.ts`   | 지금 그래프(`{key, name, document}`)와 바뀜 표시(`dirty`)의 메모리 스토어(`useSyncExternalStore`)                          |
| `demo/intake/`          | 파일 읽기(`ingest.ts`: `.json` · 8 MiB · 문서 스키마(버전 1 · 2)) · 견본 목록(`samples.ts`) · 견본 받기(`demo-samples.ts`) |
| `demo/chrome/`          | 위 띠 · 빈 화면 · 견본 카드 · 확인 창 · 놓기 · 내려받기 · 테마 · 떠나기 확인                                               |
| `demo/ui/`              | 단추 · 대화상자 · 입력 칸 · 선택 상자(라이브러리의 `ui/` 는 공개 진입점이 아니라 데모가 사본을 둔다)                       |
| `demo/i18n/`            | 데모 문구(`demo` 이름공간, ko · en)와 편집기 문구(`graphI18n`) 등록                                                        |

## 흐름

1. 빈 화면에서 "빈 그래프로 시작" · "파일 열기" · 견본 카드를 고르거나, 창 어디에든 파일을 놓는다
2. 파일은 `ingest.ts` 가 읽는다. `.json` 이 아니거나 8 MiB(`GRAPH_DOCUMENT_MAX_BYTES`)를 넘거나 JSON 이 깨졌거나
   `graphDocumentSchema` 를 통과하지 못하면 까닭을 토스트로 알리고 지금 그래프는 그대로다. 여러 파일을 놓으면 첫
   `.json` 하나만 읽는다
3. 읽은 문서가 지금 그래프를 바꾼다. 내보내지 않은 변경이 있으면 먼저 묻는다(파일을 다 읽은 뒤에 묻는다). 그래프
   이름은 파일 이름에서 `.graph.json` · `.json` 을 뗀 것이다
4. 열 때마다 새 `graphKey` 를 받으므로 같은 파일을 다시 열어도 편집기가 다시 읽는다. 편집기가 알린 문서
   (`onDocumentChange`)를 스토어에 두고 "내보내지 않은 변경" 을 켠다. 이 동안 탭을 닫거나 새로 고치면 브라우저가 묻는다
5. "내보내기" 가 `<이름>.graph.json` 을 내려받고 표시를 끈다. 위 띠의 이름 칸에서 이름을 고친다(이름은 문서에 들지
   않으므로 바뀜으로 치지 않는다)

새 그래프는 빈 문서다(graph.cvp.run 이 새 그래프를 만들 때와 같다). 실행 · 고르기 · 확대는 문서를 바꾸지 않는다.

## 위 띠

왼쪽부터 CVP 로고(<https://www.cvp.run> 을 새 탭으로 연다) · 앱 이름 · 그래프 이름 칸 · 견본 열기 · 열기 · 새
그래프 · 언어 · 테마 · 저장소 링크다. 로고 · 언어 · 테마 선택 상자 · GitHub 마크는 뼈대
(`cvp-labeling-timeseries`)의 것과 같다. 테마는 `<html>` 에 `.dark` 나 `.light` 를 붙인다(`theme.css` 는 `.light` 가
없으면 OS 의 어두운 테마를 따른다). 편집기의 캔버스는 `<html>` 의 클래스가 바뀌면 색을 다시 읽는다.

탭 아이콘(`public/favicon.svg`)은 app.cvp.run 의 `favicon.svg` 에 이 라이브러리의 배지(보라색 바탕의 노드 그래프)를
얹은 것이다. 배지의 색과 그림은 `cvp-*` 라이브러리마다 달라 데모를 여럿 열어도 탭에서 구분된다.

## 견본

빈 화면의 "견본으로 해 보기" 카드와 위 띠의 "견본 열기" 가 `public/samples/` 의 그래프를 같은 출처에서 받아(`fetch`)
놓은 파일과 같은 길로 연다. 그래서 CSP 는 `connect-src 'self'` 로 충분하다. 그래프 이름은 견본의 이름(문구)이다.

| 견본                       | 파일                             | 실행한 로그의 마지막 줄   |
| -------------------------- | -------------------------------- | ------------------------- |
| Hello                      | `hello.graph.json`               | `Hello, graph!`           |
| 반복과 변수                | `loop-and-variables.graph.json`  | `sum of even numbers = 6` |
| 배열 다루기                | `arrays.graph.json`              | `second item x 2 = 40`    |
| 주석과 정리(흐트러진 배치) | `comments-and-layout.graph.json` | `called greet 2 times`    |
| 함수                       | `functions.graph.json`           | `5² + 12² = 169`          |
| HTTP 요청                  | `http-request.graph.json`        | `todos: 3`                |
| 병렬                       | `parallel.graph.json`            | `sum of squares = 50`     |
| 디버그                     | `debug.graph.json`               | `checked 3 steps`         |

견본은 이 저장소에서 데모로 열어 내보낸 것(문서 형식 v2)이고 미리보기 그림은 데모의 캔버스를 찍어 832 × 422 로 줄인
것이다(CC0 1.0, `public/samples/LICENSES.md`). `demo/intake/samples.test.ts` 가 견본마다 스키마 통과 · 노드 수 · 파일 크기 · 실행
결과를 보고, E2E 가 데모에서 여덟을 차례로 열어 실행한다. 견본을 고치면 `samples.ts` 의 `nodes` · `bytes` 와 시험의
마지막 줄을 함께 고친다. 라이브러리 빌드는 `public/` 을 옮기지 않으므로(`copyPublicDir: false`) npm 패키지에는
들어가지 않는다.

## 경계

| 자리          | 가져올 수 있는 것                                                                 |
| ------------- | --------------------------------------------------------------------------------- |
| `src/`        | `@/…`(자기 `src/`)와 npm 패키지                                                   |
| `demo/`       | `~/…`(자기 `demo/`) · `@cvprun/graph` 의 공개 진입점(`/engine` · `/worker`) · npm |
| `e2e-tests/`  | Playwright 와 Node 내장 모듈                                                      |
| `perf-tests/` | 위에 더해 `e2e-tests/` 의 준비물과 큰 견본 생성기(`src/editor/large-sample.ts`)   |

ESLint `no-restricted-imports` 가 편집 중에 알리고, `src/boundary.test.ts` 가 동적 `import()` · `new URL()` ·
`vi.mock()` 의 경로까지 본다. 데모는 패키지 이름으로만 라이브러리를 가져오므로 공개 진입점에 없는 것은 쓰지 못한다.
개발 · 빌드에서는 `scripts/package-info.mjs` 의 별칭이 패키지 이름을 `src/` 로 잇는다. 소비자가 받는 tarball 의 길은
`pack:check` 의 브라우저 스모크가 본다([게시](publishing.md)).

## 덩어리

| 덩어리    | 크기(gzip) | 받는 때                                                            |
| --------- | ---------- | ------------------------------------------------------------------ |
| 첫 화면   | 약 169 kB  | 처음. React(68) · i18next(20) · 선택 상자 · sonner · 데모 코드(80) |
| 편집 화면 | 약 96 kB   | 처음 그래프를 열 때. 라이브러리의 편집기(캔버스) · zustand         |
| 파일 읽기 | 약 27 kB   | 처음 파일 · 견본을 받을 때. 문서 스키마(zod)                       |
| 코드 생성 | 약 20 kB   | 처음 코드 내보내기 창을 열 때                                      |
| 자동 정렬 | 약 3 kB    | 처음 자동 정렬을 누를 때. 직접 구현한 층 배치                      |

첫 화면은 React(`react` 덩어리) · 문구(`i18n` 덩어리) · 나머지로 나눠 받는다(`package.json` 의 `config.demoChunks`). 한
덩어리가 Vite 의 경고 한도(500 kB)를 넘지 않게 하고, 자주 바뀌지 않는 의존성을 따로 캐시하게 한다. 합은 같다.

새 그래프의 빈 문서는 데모가 만든다(`newGraphDocument`). 라이브러리의 `emptyGraphDocument` 는 문서 스키마와 한 모듈에
있어 쓰면 첫 화면에 zod 가 든다.

## 부수 효과

루트 `package.json` 의 `"sideEffects": ["**/*.css"]` 는 라이브러리 소비자를 위한 값이다. 데모 파일까지 부수 효과가
없다고 읽히면 데모 빌드가 비어 버리므로 `demo/package.json` 이 `"sideEffects": true` 로 덮는다.

## HTTP 요청

데모의 서버 호출은 HTTP 요청 노드 하나뿐이고, 같은 출처에 올린 정적 JSON 을 읽는 것만 된다. `demo/host.ts` 가
`restrictFetch` 로 `host.fetch` 를 좁힌다.

| 정책       | 값                                                                 |
| ---------- | ------------------------------------------------------------------ |
| 출처       | 페이지와 같은 출처(`location.origin`)                              |
| 메서드     | GET                                                                |
| 경로       | `/samples/http/` 아래(`..` 조각은 퍼센트 인코딩이어도 거부한다)    |
| 자격 증명  | 보내지 않는다(`credentials: 'omit'`)                               |
| 리다이렉트 | 받지 않는다(`redirect: 'error'`, 다른 출처의 응답 주소도 거부한다) |
| 응답 크기  | 256 kB 까지                                                        |
| 시간 제한  | 10 초                                                              |

정책에 맞지 않는 요청은 보내지 않고 노드의 실패(`Blocked by policy: …`)로 나간다. 견본 응답은
`public/samples/http/` 에 있다(`user.json` · `todos.json`). CSP 는 그대로 `connect-src 'self'` 다.

## 헤더

`public/_headers` 가 Cloudflare Pages 의 응답 헤더(CSP 등)다. 같은 출처하고만 통신하므로 `default-src 'self'` 이고,
워커는 같은 출처의 파일만 띄운다(`worker-src 'self'`). 병렬 맵(스레드)의 작업자는 `new Worker(new URL('~/graph-worker.ts',
import.meta.url))` 로 띄우고, Vite 가 `assets/graph-worker-*.js` 로 묶는다. `script-src` 에 `'unsafe-eval'` 이 없으므로 파일 읽기
모듈이 `configureStrictCsp()` 를 부른다. `./dev` 는 이 파일을 쓰지 않으므로 E2E 는 `npm run preview`(`wrangler pages
dev dist`)로 띄운 결과를 본다.
