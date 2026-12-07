/**
 * 빈 화면 · 위 막대에서 바로 고르는 견본 그래프. 파일은 `public/samples/` 에 있고(라이선스는
 * `public/samples/LICENSES.md`), 고르면 받아서 놓은 파일과 같은 길(`readGraphFile`)로 연다. 목록은
 * `~/intake/samples` 에 둔다.
 */
export interface DemoSample {
  /** 이름 · 설명 문구의 키(`demoSamples.sets.<id>.{name,description}`). */
  id: string;
  /** `public/samples/` 아래의 그래프 파일. */
  file: string;
  /** 카드의 미리보기 그림(`public/samples/` 아래). */
  thumb: string;
  /** 노드 수(카드에 보인다). 시험이 실제 파일과 맞춘다. */
  nodes: number;
  /** 파일 크기(카드에 보인다). 시험이 실제 파일과 맞춘다. */
  bytes: number;
}

export function sampleUrl(path: string): string {
  return `${import.meta.env.BASE_URL}samples/${path}`;
}

/** 견본 파일을 받아 `File` 로 돌려준다. 파일 이름은 `fileName` 이다(그래프 이름이 된다). 받지 못하면 던진다. */
export async function fetchSample(sample: DemoSample, fileName: string): Promise<File> {
  const response = await fetch(sampleUrl(sample.file));
  if (!response.ok) throw new Error(`${sample.file}: HTTP ${response.status}`);
  const blob = await response.blob();
  return new File([blob], fileName, {type: 'application/json'});
}
