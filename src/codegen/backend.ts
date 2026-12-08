import type {ModuleIr, Stmt} from '@/codegen/ir';
import type {CodeLanguage, CodeMapEntry} from '@/codegen/types';
import type {PortType} from '@/core/schema';

/** 도우미 하나: 이름 · 코드 · 그것이 쓰는 다른 도우미. */
export interface HelperDef {
  code: string;
  deps?: readonly string[];
  /** 파일 머리에서 가져올 표준 모듈(Python). */
  imports?: readonly string[];
}

/** 언어마다 다른 것. 생성기(`generate.ts`)는 이것으로만 글자를 만든다. */
export interface Backend {
  language: CodeLanguage;
  style: 'camel' | 'snake';
  reserved: readonly string[];
  /** 도우미(이름 → 코드). 도우미 이름은 사용자 이름과 겹치지 않는 꼴이다(`$` · `_cg_` 로 시작). */
  helpers: Readonly<Record<string, HelperDef>>;
  /** 도우미의 식별자. */
  helperName(name: string): string;
  literal(value: unknown): string;
  /** 다른 식 안에 넣을 때 괄호가 필요하면 싼다. */
  wrap(expr: string): string;
  /** 핀 타입에 맞춘 값(`coerceInput` 과 같다). `any` 는 그대로. */
  coerce(type: PortType, expr: string, helper: (name: string) => string): string;
  /** JavaScript 의 참거짓 규칙으로 본 조건. */
  truthy(expr: string, helper: (name: string) => string): string;
  not(expr: string): string;
  same(a: string, b: string): string;
  member(expr: string, key: string): string;
  object(entries: readonly (readonly [string, string])[]): string;
  array(items: readonly string[]): string;
  call(fn: string, args: readonly string[]): string;
  awaited(expr: string): string;
  /** 노드 실패(`NodeFailure`) · 루프 신호 · 반환 신호를 만드는 식. */
  failure(message: string, code: string, helper: (name: string) => string): string;
  jump(kind: 'break' | 'continue', helper: (name: string) => string): string;
  returning(value: string, helper: (name: string) => string): string;
  /** 잡은 오류의 글자. */
  errorMessage(error: string): string;
  /** 아직 값이 없음(JavaScript 의 `undefined`). */
  missing: string;
  /** 출력기가 문장을 쓰며 부르는 도우미(생성기가 파일에 넣는다). */
  helpersFor?(stmt: Stmt): readonly string[];
  print(module: ModuleIr, helperCode: string[]): {code: string; map: CodeMapEntry[]};
}
