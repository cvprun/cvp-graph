# 견본 라이선스

이 폴더는 데모 앱의 "견본으로 해 보기" 가 받는 파일이다(`demo/intake/samples.ts`). 모두 이 저장소에서 만들었다.
그래프는 데모 앱으로 열어 내보낸 `.graph.json` 이고, 미리보기 그림(`*.png`)은 데모 앱의 캔버스를 찍은 것이다.
"주석과 정리"(`comments-and-layout`)는 자동 정렬 전후를 보도록 손으로 놓은 배치 그대로 두었고, 나머지는 자동 정렬한
뒤 내보냈다.

## 라이선스

[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) — 저작권을 포기한다. 출처를 밝히지 않고 어디에든 써도
된다. 저장소의 나머지(코드 · 문서)는 MIT 라이선스다(`LICENSE`).

| 파일                             | 내용                                                         | 실행한 로그의 마지막 줄   |
| -------------------------------- | ------------------------------------------------------------ | ------------------------- |
| `hello.graph.json`               | 시작 이벤트 → 문자열 잇기 → 출력                             | `Hello, graph!`           |
| `loop-and-variables.graph.json`  | For 반복 · 나머지 · 분기 · 변수로 1 ~ 5 의 짝수 합           | `sum of even numbers = 6` |
| `arrays.graph.json`              | 배열 만들기 · 길이 · For Each · 요소 읽기 · 형 변환 · 곱셈   | `second item x 2 = 40`    |
| `comments-and-layout.graph.json` | 코멘트 · 리라우트 · 커스텀 이벤트 호출 · 변수(흐트러진 배치) | `called greet 2 times`    |

`http/` 는 HTTP 요청 노드가 데모에서 읽는 견본 응답이다(`user.json` · `todos.json`, 같은 CC0 1.0).
