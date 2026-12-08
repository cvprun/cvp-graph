import type {ModuleIr, Stmt} from '@/codegen/ir';

/**
 * 주석을 뺀 모듈: 주석 문장(주석 노드 · 스레드 안내) · 함수 설명 · 변수의 원래 이름을 뺀다. 파일 머리 주석과 `main`
 * 의 설명은 출력기가 쓰므로 남는다.
 */
export function stripComments(module: ModuleIr): ModuleIr {
  const body = (stmts: Stmt[]): Stmt[] =>
    stmts.filter(s => s.k !== 'comment').map(stmt);
  const stmt = (s: Stmt): Stmt => {
    switch (s.k) {
      case 'if':
        return {
          ...s,
          arms: s.arms.map(arm => ({...arm, body: body(arm.body)})),
          ...(s.otherwise ? {otherwise: body(s.otherwise)} : {}),
        };
      case 'for':
      case 'forEach':
      case 'while':
      case 'doWhile':
      case 'catchJumps':
      case 'local':
        return {...s, body: body(s.body)};
      case 'try':
        return {...s, body: body(s.body), handler: body(s.handler)};
      case 'parallel':
        return {...s, branches: s.branches.map(body)};
      default:
        return s;
    }
  };
  return {
    ...module,
    globals: module.globals.map(g => ({...g, comment: undefined})),
    functions: module.functions.map(f => ({
      ...f,
      comment: undefined,
      body: body(f.body),
    })),
  };
}
