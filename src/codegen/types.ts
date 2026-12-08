import type {NodeDef} from '@/core/schema';

/**
 * 코드 내보내기의 타입(docs/guides/codegen.md). 생성기는 문서를 언어에 매이지 않는 문장 나무(`ir.ts`)로 바꾸고, 언어마다
 * 그 나무를 글자로 쓴다. 식은 노드의 `emit.js` · `emit.python` 이 그 언어로 만든다.
 */
export type CodeLanguage = 'js' | 'python';

export interface GenerateOptions {
  language: CodeLanguage;
  /** 쓸 노드. 진입점(`@cvprun/graph/codegen`)은 비우면 기본 노드를 쓴다. */
  nodes: readonly NodeDef[];
  /** 머리 주석에 쓰는 이름. */
  name?: string;
  /** 주석(주석 노드 · 함수 설명 · 원래 이름)을 넣는다. 기본 true. 머리 주석은 늘 넣는다. */
  comments?: boolean;
}

export type CodegenIssueCode =
  'no-emit' | 'unknown-node' | 'unknown-function' | 'pure-cycle' | 'unknown-variable';

export interface CodegenIssue {
  code: CodegenIssueCode;
  severity: 'error' | 'warning';
  message: string;
  graphId: string;
  nodeId?: string;
  kind?: string;
}

/** 노드 하나가 만든 줄(1 부터, 끝 줄 포함). */
export interface CodeMapEntry {
  graphId: string;
  nodeId: string;
  from: number;
  to: number;
}

export interface GenerateResult {
  language: CodeLanguage;
  /** 만든 코드. 오류인 문제가 있으면 빈 글자다. */
  code: string;
  map: CodeMapEntry[];
  issues: CodegenIssue[];
}
