# 게시

## 빌드

`npm run build:lib`(`scripts/build-lib.mjs`)가 `dist-lib/` 를 만든다.

1. JS: vite lib 모드(`vite.lib.config.ts`). 진입점은 `package.json` 의 `exports` 를 따르고(`"./x"` → `src/x.ts`),
   `dependencies` · `peerDependencies` 는 묶지 않는다
2. 타입 선언: `tsc -p tsconfig.lib.json`. 선언 파일의 `@/…` 별칭을 상대 경로로 바꾸고 Node ESM 이 읽도록 `.js`
   확장자(폴더면 `/index.js`)를 붙인다
3. CSS: `style.css`(Tailwind CLI 로 컴파일, Tailwind 를 쓰지 않는 소비자용) · `theme.css`(Tailwind v4 원본,
   Tailwind 를 쓰는 소비자가 자기 CSS 에서 가져온다)

## 점검

`npm run pack:check`(`scripts/pack-check.mjs`)는 라이브러리를 새로 빌드한 뒤 아래를 본다.

| 단계         | 내용                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| publint      | `--strict`. 경고도 실패다                                                                                  |
| attw         | `--profile esm-only`. CSS · `package.json` 진입점은 뺀다                                                   |
| tarball 목록 | `dist-lib/**` · `package.json` · `README*.md` · `LICENSE` 만 있다                                          |
| 가져오기     | `dist-lib` 의 JS 가 가져오는 패키지가 모두 `dependencies` · `peerDependencies` 에 있다. `node:` 는 안 된다 |
| 스모크       | tarball 을 최소 프로젝트에 풀어 `tsc` 와 `vite build`(React 플러그인)를 경고 없이 돌린다                   |
| 브라우저     | `scripts/pack-smoke-browser.mjs`: 아래 "자동 정렬 워커" 를 헤드리스 Chromium 에서 확인한다                 |

## 자동 정렬 워커

자동 정렬(`layoutGraph`)은 elkjs 를 워커에서 돌린다(`src/lib/layout.ts` 의 `elkjs/lib/elk-worker.min.js?worker`).
라이브러리 빌드에서 워커를 따로 낸 파일로 두면 소비자의 번들러가 그 경로를 찾지 못한다. 그래서 `vite.lib.config.ts` 의
두 플러그인이 워커를 JS 안에 묶는다.

| 플러그인                     | 하는 일                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `cvp-inline-workers`         | `layout.ts` 의 `?worker` 를 `?worker&inline` 으로 바꾼다. elkjs 는 `dependencies` 라 바깥으로 빼지만 `?worker` 경로는 묶는다 |
| `cvp-drop-worker-source-map` | 워커 빌드가 이미 줄인 elkjs 에 내는 4.5 MB 소스 맵과 그것을 가리키는 주석을 지운다                                           |

- 인라인 워커는 `blob:` 주소로 뜬다. 소비자의 CSP 에 `worker-src blob:` 이 있어야 한다([공개 API](api.md) 의 "엄격한
  CSP")
- 워커를 품은 조각(`dist-lib/chunks/layout-*.js`, 약 1.4 MB)은 편집기 진입점이 동적 가져오기(`src/lib/layout-lazy.ts`)로
  처음 자동 정렬할 때 읽는다. 엔진 진입점은 이 조각을 읽지 않는다
- 소비자 스모크의 `vite build` 는 이 조각 때문에 500 kB 경고를 내므로 `package.json` 의 `config.smokeChunkSizeWarningLimit`
  을 1500 으로 둔다

데모 앱은 `src/` 를 별칭으로 읽어 이 길을 타지 않는다(워커를 따로 낸 파일로 쓴다). 그래서 `pack:check` 가 tarball 을
설치한 페이지에서 `layoutGraph` 를 부르는 페이지를 빌드하고 데모 앱과 같은 CSP(`public/_headers`)로 띄워 본다. 워커가
`blob:` 주소로 뜨고 노드마다 위치를 차례로 돌려주며, 응답 오류 · 콘솔 오류 · CSP 위반 · 워커 오류가 0 이어야 한다. 포트는
preview 포트(`config.previewPort`)다.

## 게시

1. `package.json` 의 `version` 을 올리고 커밋한다
2. 같은 이름의 태그를 민다: `git tag v0.1.0 && git push origin v0.1.0`
3. `.github/workflows/publish.yml` 이 태그와 `version` 이 같은지 보고, CI 와 같은 점검을 돈 뒤 `npm publish` 한다

인증은 npm 의 Trusted Publishing(OIDC)이다. 저장소에 npm 토큰 비밀을 두지 않는다. npm 의 패키지 설정에서 이 저장소와
`publish.yml` 을 Trusted Publisher 로 등록해야 한다. 패키지가 아직 없어 등록할 수 없으면 첫 버전만 로컬에서
`npm publish --access public` 으로 내고 등록한 뒤 다음 버전부터 태그로 낸다. `publishConfig.provenance` 가 켜져 있어
워크플로가 낸 버전에는 출처 증명이 붙는다.
