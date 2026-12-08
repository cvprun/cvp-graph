/**
 * 코드 내보내기의 공개 진입점(`@cvprun/graph/codegen`, docs/guides/codegen.md). 쓰지 않으면 묶음에 들어가지 않는다.
 * React · DOM 없이 돈다.
 */
import {Generator} from '@/codegen/generate';
import {jsBackend} from '@/codegen/js/backend';
import {pythonBackend} from '@/codegen/python/backend';
import type {Backend} from '@/codegen/backend';
import {stripComments} from '@/codegen/strip';
import type {CodeLanguage, GenerateOptions, GenerateResult} from '@/codegen/types';
import {normalizeDocument} from '@/core/serialization';
import type {GraphDocument, GraphDocumentV1} from '@/core/document';
import {baseNodes} from '@/nodes';

export {GENERATOR_KINDS} from '@/codegen/generate';
export {jsLiteral} from '@/codegen/js/backend';
export {pyLiteral} from '@/codegen/python/backend';
export {isAtomic} from '@/codegen/printer';
export {identifier} from '@/codegen/names';
export type {
  CodeLanguage,
  CodeMapEntry,
  CodegenIssue,
  CodegenIssueCode,
  GenerateOptions,
  GenerateResult,
} from '@/codegen/types';

const BACKENDS: Record<CodeLanguage, Backend> = {js: jsBackend, python: pythonBackend};

/**
 * 문서를 코드로 바꾼다. 결과는 코드 · 노드와 줄의 대응 · 문제 목록이다. 오류인 문제가 있으면 코드는 빈 글자다.
 *
 * `generateCode(document, {language: 'js'})` — 노드를 주지 않으면 기본 노드를 쓴다.
 */
export function generateCode(
  document: GraphDocument | GraphDocumentV1,
  options: Partial<GenerateOptions> & {language: CodeLanguage}
): GenerateResult {
  const backend = BACKENDS[options.language];
  if (!backend) throw new Error(`Unsupported language "${options.language}"`);
  const doc = normalizeDocument(document);
  const generator = new Generator(
    doc,
    {nodes: options.nodes ?? baseNodes, language: options.language},
    backend
  );
  const name = options.name ?? 'graph';
  const generated = generator.generate(name);
  const module = options.comments === false ? stripComments(generated) : generated;
  const issues = generator.issues;
  if (issues.some(issue => issue.severity === 'error')) {
    return {language: options.language, code: '', map: [], issues};
  }
  const helperCode = module.helpers.map(h => backend.helpers[h].code);
  const {code, map} = backend.print(module, helperCode);
  return {language: options.language, code, map, issues};
}
