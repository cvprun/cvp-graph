# CLAUDE.md

cvp-graph: Blueprint 그래프 편집기 · 실행 엔진 npm 라이브러리(`@cvprun/graph`, `src/`)와 서버 없는 데모 앱(`demo/`).
공개 저장소다. 구조와 스크립트는 [README](README.ko.md) 를 본다.

## 명령어

`node`, `npm`, `npx` 대신 `./node`, `./npm`, `./npx` 를 쓴다(저장소 안의 Node 24).

"모두 통과" 는 `./check-all.sh` 의 모든 단계(format · lint · build · pack · storybook · test · e2e) 통과를 뜻한다.
시험 출력에 콘솔 블록(`stderr |` · `stdout |`)이 있으면 실패로 본다(`env -u AI_AGENT -u CLAUDECODE NO_COLOR=1 ./test run`).

## 두 결과물

| 결과물     | 명령                | 폴더        | 쓰는 곳                                                                      |
| ---------- | ------------------- | ----------- | ---------------------------------------------------------------------------- |
| 데모 앱    | `npm run build`     | `dist/`     | Cloudflare Pages(`React (Vite)` 프리셋)                                      |
| 라이브러리 | `npm run build:lib` | `dist-lib/` | npm(버전 태그 `0.1.0` → `.github/workflows/publish.yml`, Trusted Publishing) |

## 경계

- `src/`(라이브러리)는 `@/…`(자기 `src/`)와 npm 패키지만 가져온다. 상대 경로 · `~/…` · 자기 패키지 이름은 안 된다
- `demo/`(데모 앱)는 `~/…`(자기 `demo/`) · 자기 패키지 이름(공개 진입점) · npm 패키지만 가져온다
- `src/engine.ts`(엔진 진입점)에서 닿는 모듈은 React · DOM 전역을 쓰지 않고, 실행 중에 가져오는 npm 패키지는 `zod` 뿐이다
- 엔진 쪽은 층으로 나뉜다: `src/core/`(문서 · 그래프 모델 · 검증)는 `@/core` 만, `src/nodes/`(기본 노드)는
  `@/core` · `@/nodes` 만, `src/runtime/`(실행)은 `@/core` · `@/runtime` 만 가져온다. 셋 다 React · zustand 같은 화면
  라이브러리를 타입으로도 가져오지 않는다(시험 파일은 뺀다)
- `src/codegen/`(코드 생성)은 `@/core` · `@/codegen` 만 가져온다. 편집기(`src/editor/`)는 엔진 쪽 층 · `@/i18n` ·
  `@/ui` · 자기 것만 가져오고, 엔진 쪽 층은 편집기를 가져오지 못한다
- ESLint 와 `src/boundary.test.ts` 가 지킨다
- 데모 앱의 데이터는 메모리에만 있다. 서버 호출을 더하지 않는다. 예외는 HTTP 요청 노드가 같은 출처의
  `/samples/http/` 아래 정적 JSON 을 GET 하는 것 하나다(`demo/host.ts`)

## 안내서

| 할 일                                | 볼 곳                                                            |
| ------------------------------------ | ---------------------------------------------------------------- |
| 공개 API(진입점 · prop · 문구 · CSS) | [docs/guides/api.md](docs/guides/api.md)                         |
| 문서 형식 · 노드 더하기              | [docs/guides/document-format.md](docs/guides/document-format.md) |
| 커스텀 노드 · 호스트 · 실행 위치     | [docs/guides/custom-nodes.md](docs/guides/custom-nodes.md)       |
| 코드 내보내기 · 노드의 `emit`        | [docs/guides/codegen.md](docs/guides/codegen.md)                 |
| 캔버스 그리기 · 성능 시험 · 잰 값    | [docs/guides/canvas.md](docs/guides/canvas.md)                   |
| 데모 앱 · 견본                       | [docs/guides/demo-app.md](docs/guides/demo-app.md)               |
| 라이브러리 빌드 · 패키지 점검 · 게시 | [docs/guides/publishing.md](docs/guides/publishing.md)           |
| graph.cvp.run 과의 차이              | [docs/guides/origin.md](docs/guides/origin.md)                   |

## 시험

- 라이브러리 시험은 `src/**/*.test.{ts,tsx}`, 데모 시험은 `demo/**/*.test.{ts,tsx}` 다(vitest 프로젝트 `lib` · `demo`)
- E2E(`e2e-tests/`)는 `dist/` 를 `wrangler pages dev` 로 띄워 돈다. 모든 시험이 콘솔 오류 · 경고 · CSP 위반 0 을 본다
- 기본 노드는 모두 노드 · 실행 시험과 코드 내보내기 일치 시험(JavaScript · Python)에서 돌아야 한다.
  `src/codegen/coverage.test.ts` 가 지킨다(노드 더하기: [docs/guides/document-format.md](docs/guides/document-format.md))
- 견본(`public/samples/`)을 고치면 `demo/intake/samples.ts` 의 `nodes` · `bytes` 와 `samples.test.ts` 의 마지막 줄을 함께 고친다
- 성능 시험(`perf-tests/`, `npm run perf`)은 `./check-all.sh` 에 들지 않는다. 캔버스 · 편집기의 그리기를 고치면 돌린다
  ([docs/guides/canvas.md](docs/guides/canvas.md))
- 포트: dev 48942 · preview/E2E 48952 · Storybook 6032

## 글

- 커밋은 영어 Conventional Commits(제목 50자 이내)
- README.md 는 영어, README.ko.md · CLAUDE.md · docs/ 는 한국어(문어체 `~한다`)
- 공개 저장소다. 비밀 · 개인 이름 · 이메일 · 비공개 저장소의 경로를 넣지 않는다
