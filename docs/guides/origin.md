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

옮기며 바꾼 것:

- 엔진 진입점(`src/engine.ts`)을 새로 두었다. React · DOM 없이 돌고 실행 중에 `zod` 만 가져온다
- 자동 정렬의 공개 함수 `layoutGraph`(`src/lib/layout-lazy.ts`)를 새로 두었다. elkjs 워커를 품은 조각을 처음 부를 때
  읽는다. 라이브러리 빌드는 워커를 JS 안에 묶는다(`vite.lib.config.ts` 의 `cvp-inline-workers`, [게시](publishing.md))
- `serialization.ts` 에도 같은 값을 돌려주는 `emptyGraphDocument` 가 있다(원본 그대로). 공개 진입점은
  `document-schema.ts` 의 것을 내보낸다
