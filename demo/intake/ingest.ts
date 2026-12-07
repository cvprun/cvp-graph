/**
 * 받은 파일을 그래프 문서로 읽는다. `.json` 만 받고, 크기 상한(`GRAPH_DOCUMENT_MAX_BYTES`)을 넘으면 읽지 않는다.
 * 문서는 라이브러리의 `graphDocumentSchema` 로 검사한다(docs/guides/document-format.md). 스키마(zod)가 크므로 `App`
 * 은 이 모듈을 처음 파일을 받을 때 읽는다.
 */
import {
  configureStrictCsp,
  GRAPH_DOCUMENT_MAX_BYTES,
  graphDocumentSchema,
  normalizeDocument,
  type GraphDocumentBody,
} from '@cvprun/graph/engine';

// 데모의 CSP 는 eval 을 막는다(public/_headers). 처음 검사하기 전에 zod 가 eval 을 떠보지 않게 한다.
configureStrictCsp();

/** 받지 않은 까닭. 문구 키는 `intake.reason.<까닭>` 이다. */
export type IngestFailure = 'unsupported' | 'tooLarge' | 'notJson' | 'notGraph';

export type IngestResult =
  | {ok: true; name: string; document: GraphDocumentBody}
  | {ok: false; file: string; reason: IngestFailure};

export function isGraphFileName(name: string): boolean {
  return /\.json$/i.test(name);
}

/** 파일 이름에서 그래프 이름을 얻는다(`반복.graph.json` → `반복`). */
export function graphNameFromFile(fileName: string): string {
  return fileName.replace(/(\.graph)?\.json$/i, '') || fileName;
}

export async function readGraphFile(file: File): Promise<IngestResult> {
  const fail = (reason: IngestFailure): IngestResult => ({
    ok: false,
    file: file.name,
    reason,
  });
  if (!isGraphFileName(file.name)) return fail('unsupported');
  if (file.size > GRAPH_DOCUMENT_MAX_BYTES) return fail('tooLarge');

  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    return fail('notJson');
  }
  const parsed = graphDocumentSchema.safeParse(json);
  if (!parsed.success) return fail('notGraph');
  return {
    ok: true,
    name: graphNameFromFile(file.name),
    document: normalizeDocument(parsed.data),
  };
}
