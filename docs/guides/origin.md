# 이식 기준

이 저장소의 라이브러리(`src/`)는 [graph.cvp.run](https://graph.cvp.run) 의 Blueprint 그래프 편집기와 실행 엔진을 옮겨 온
것이다. 그쪽과 차이를 따질 때 아래 기준을 쓴다. 저장소의 뼈대(도구 · 빌드 · CI · 데모 틀)는 `cvp-labeling-timeseries`
`b22c100` 에서, 워커 묶기는 `cvp-labeling-3d` `146f482` 에서 가져왔다.

| 항목        | 값                                                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 기준 커밋   | graph.cvp.run `26760a5`(2026-12-07)                                                                                              |
| 엔진 · 문서 | `src/react-app/lib/graph/` → `src/lib/`(별칭 `@/lib/graph/` → `@/lib/`, 상대 경로 → `@/lib/…`)                                   |
| 문서 타입   | `src/shared/types/graphs.ts` 의 문서 부분 → `src/types/document.ts`. `src/react-app/types/graph.ts` → `src/types/graph.ts`       |
| 문서 스키마 | `src/shared/schemas/graph.ts` 의 `graphDocumentSchema` · `emptyGraphDocument` → `src/lib/document-schema.ts`(시험은 문서 부분만) |
| 문구        | `src/react-app/i18n/locales/{ko,en}/common.json` 의 `graph.*` → `src/i18n/locales/{ko,en}.json`(키는 그대로)                     |
| 화면 토큰   | `src/react-app/index.css` → `src/styles/theme.css`(Tailwind 가져오기 · 자동 아이콘 · 로딩 골격 · 표 스택을 뺐다)                 |

옮긴 뒤에 엔진 쪽을 층으로 나눴다(`docs/plans/blueprint-editor.md` 의 phase 1). 위 표의 `src/lib/` · `src/types/document.ts`
는 지금 `src/core/`(문서 · 검증 · 직렬화) · `src/nodes/`(노드 정의 · 레지스트리) · `src/runtime/`(실행 엔진)에 있다.

옮기며 바꾼 것:

- 엔진 진입점(`src/engine.ts`)을 새로 두었다. React · DOM 없이 돌고 실행 중에 `zod` 만 가져온다
- 자동 정렬의 공개 함수 `layoutGraph`(`src/lib/layout-lazy.ts`)를 새로 두었다. elkjs 워커를 품은 조각을 처음 부를 때
  읽는다. 라이브러리 빌드는 워커를 JS 안에 묶는다(`vite.lib.config.ts` 의 `cvp-inline-workers`, [게시](publishing.md))
- `serialization.ts` 에도 같은 값을 돌려주는 `emptyGraphDocument` 가 있다(원본 그대로). 공개 진입점은
  `document-schema.ts` 의 것을 내보낸다
- 문서 스키마(`graphDocumentSchema`)를 처음 검사할 때 만든다(`z.lazy`). 엄격한 CSP 에서 모듈을 읽기만 해도 zod 가
  eval 을 떠보지 않게 한다([문서 형식](document-format.md) 의 "엄격한 CSP 와 zod")
- 부품 · 스토어 · 단축키: `src/react-app/components/graph/` → `src/components/`, `stores/graph-editor.ts` →
  `src/store/`, `hooks/useGraphHotkeys.ts` → `src/hooks/`, `components/ui/` 의 단추 · 입력 · 라벨 · 툴팁 · `Hint` ·
  `NumberInput` → `src/ui/`(`ButtonLink` 와 react-router 는 뺐다), `lib/utils` 의 `cn` → `src/ui/cn.ts`
- 문구 이름공간을 `cvpGraph` 로 따로 두었다(`useGraphI18n`, `graphI18n`). host 의 `common` 과 섞이지 않는다. 키는
  그대로고 `graphs.readOnly` 만 데려왔다. 그 문구는 "보기 전용입니다. 실행할 수 있지만 고칠 수 없습니다."로 바꿨다
  (원본은 서버 권한을 말한다)
- `GraphCanvas` 의 색 모드를 앱 테마 훅 대신 `colorMode` prop 으로 받는다. xyflow 의 CSS 는 부품이 아니라
  `src/styles/index.css` 가 가져온다(라이브러리 `style.css` 에 묶인다)
- 읽기 전용(`GraphReadOnlyContext`)을 새로 두었다. 원본 페이지는 읽기 전용이면 편집기를 그리지 않았다. 여기서는
  편집기를 그리고 노드 · 캔버스 · 팔레트 · 단축키의 편집을 막는다. 실행 · 진입점 고르기 · 고르기 · 확대는 된다
- `GraphEditor`(`src/GraphEditor.tsx`)는 원본의 편집기 페이지(`src/react-app/pages/(app)/proj/graphs/[graphId]/index.tsx`)에서 서버 조회 ·
  자동 저장 · 저장 충돌 · 떠나기 확인을 뺀 것이다. 패널 배치와 저장 키(`cvp-graph-editor-*`)는 같다. 패널 크기는
  `layoutStorage` 를 줄 때만 기억한다
- 캔버스의 xyflow 표시(attribution)를 숨기지 않는다(원본은 `proOptions.hideAttribution`). 숨기기는 React Flow Pro
  구독자에게만 허락되고, 개발 빌드가 경고를 남긴다
- 자동 정렬이 노드의 잰 크기(`node.measured`)를 넘긴다(`useGraphEditor` 의 `applyAutoLayout`). 원본은 `node.width` ·
  `height` 를 넘겨, xyflow 12 에서는 늘 기본값(180 × 100)으로 정렬해 넓은 노드가 겹쳤다
