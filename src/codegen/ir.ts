/**
 * 언어에 매이지 않는 문장 나무. 식(`string`)은 이미 대상 언어의 글자다. 문장의 짜임(조건 · 반복 · 함수)만 언어마다 다르게
 * 쓴다. `node` 는 그 문장을 만든 노드다(줄 대응).
 */
export type Stmt =
  | {k: 'line'; text: string; node?: string}
  | {k: 'assign'; target: string; value: string; node?: string}
  /** 그 자리에서만 쓰는 새 이름. */
  | {k: 'let'; name: string; value: string; node?: string}
  | {k: 'if'; arms: {cond: string; body: Stmt[]}[]; otherwise?: Stmt[]; node?: string}
  | {
      k: 'for';
      counter: string;
      from: string;
      to: string;
      /** 끝 값을 한 번만 계산해 담을 이름. */
      last: string;
      body: Stmt[];
      node?: string;
    }
  | {
      k: 'forEach';
      index: string;
      item: string;
      array: string;
      body: Stmt[];
      node?: string;
    }
  | {k: 'while'; cond: string; body: Stmt[]; node?: string}
  | {k: 'doWhile'; cond: string; body: Stmt[]; node?: string; first: string}
  | {k: 'break'; node?: string}
  | {k: 'continue'; node?: string}
  | {
      k: 'try';
      body: Stmt[];
      error: string;
      /** 잡지 않을 오류를 다시 던지는 검사 식(오류 변수를 쓴다). */
      rethrowIf: string;
      handler: Stmt[];
      node?: string;
    }
  | {k: 'catchJumps'; body: Stmt[]; error: string; node?: string}
  | {k: 'return'; value?: string; node?: string}
  | {k: 'throw'; value: string; node?: string}
  | {k: 'local'; name: string; body: Stmt[]; node?: string}
  | {
      k: 'parallel';
      branches: Stmt[][];
      /** 먼저 끝난 것: 끝난 가지의 번호(`ids`)를 담을 변수. */
      race?: string;
      ids?: number[];
      node?: string;
    }
  | {k: 'comment'; text: string};

export interface FunctionDecl {
  name: string;
  params: string[];
  /** 함수 안에서 쓰는 지역 상태(지역 변수 · 노드 출력 · 한 번만 같은 상태)와 처음 값. */
  locals: {name: string; value: string}[];
  body: Stmt[];
  exported: boolean;
  /** 함수 밖으로 반환 신호를 잡는다(가지 · 지역 함수 안의 반환). */
  catchReturn: boolean;
  comment?: string;
  graphId: string;
}

export interface ModuleIr {
  name: string;
  /** 모듈 상태(그래프 변수 · 이벤트 그래프의 노드 출력)와 처음 값. */
  globals: {name: string; value: string; comment?: string}[];
  functions: FunctionDecl[];
  /** `main` 이 차례로 부르는 이벤트 함수. */
  entries: string[];
  helpers: string[];
}
