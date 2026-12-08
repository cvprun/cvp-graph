/**
 * 노드가 이유(code)를 붙여 던지는 오류. 인터프리터는 이것을 같은 `code` 의 `GraphRuntimeError` 로 바꾼다. 다른
 * 오류는 `node-failed` 가 된다.
 */
export class NodeFailure extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = 'NodeFailure';
    this.code = code;
  }
}
