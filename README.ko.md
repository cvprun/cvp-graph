# cvp-graph

[English](README.md)

React 용 Blueprint 그래프(비주얼 프로그래밍) 편집기와 실행 엔진([`@cvprun/graph`](https://www.npmjs.com/package/@cvprun/graph)),
그리고 그 위에 만든 서버 없는 데모 앱이다. 브라우저에서 그래프를 그리고 실행하고 JSON 으로 내보낸다. 파일은 기기 밖으로
나가지 않는다.

> 만드는 중이다. 편집기와 엔진을 graph.cvp.run 에서 옮기고 있다.

## 스크립트

| 스크립트                | 내용                                                        |
| ----------------------- | ----------------------------------------------------------- |
| `npm run dev`           | 데모 앱 개발 서버(포트 48942)                               |
| `npm run build`         | 타입 검사와 데모 앱 빌드(`dist/`)                           |
| `npm run build:lib`     | 라이브러리 빌드(`dist-lib/`: ESM · 타입 선언 · CSS)         |
| `npm run preview`       | `dist/` 를 `wrangler pages dev` 로 띄운다(배포와 같은 헤더) |
| `npm test`              | 단위 시험(Vitest)                                           |
| `npm run e2e`           | `dist/` 의 E2E 시험(Playwright, Chromium)                   |
| `npm run pack:check`    | 라이브러리를 빌드하고 npm 패키지를 점검한다                 |
| `npm run storybook:dev` | 라이브러리 부품의 Storybook(포트 6032)                      |
| `./check-all.sh`        | 위 전부를 CI 와 같은 순서로                                 |

`./node` · `./npm` · `./npx` 래퍼는 처음 쓸 때 고정한 Node.js 버전(`.node-version`)을 저장소 안에 설치한다.

## 라이선스

[MIT](LICENSE).
