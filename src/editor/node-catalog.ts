import type {GraphDocument, GraphPortType} from '@/core/document';
import {FUNCTION_CALL, FUNCTION_KINDS, type DefResolver} from '@/core/functions';
import type {NodeDef} from '@/core/schema';
import {typeMatch} from '@/editor/document-ops';

/**
 * 노드 찾기 · 팔레트가 보이는 목록: 기본 노드와 커스텀 노드, 함수마다 호출 노드, 변수마다 읽기 · 쓰기 노드.
 */
export interface CatalogEntry {
  key: string;
  kind: string;
  def: NodeDef;
  label: string;
  category: string;
  /** 노드를 만들 때 넣는 값(함수 · 변수 id). */
  values?: Record<string, unknown>;
  /** 찾을 때 함께 보는 글(영어 이름 · 종류). */
  keywords: string;
}

export interface CatalogText {
  nodeLabel(def: NodeDef): string;
  categoryLabel(category: string): string;
  variableGet(name: string): string;
  variableSet(name: string): string;
}

export function buildCatalog(
  doc: GraphDocument,
  nodes: readonly NodeDef[],
  resolver: DefResolver,
  text: CatalogText
): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  for (const def of nodes) {
    if (FUNCTION_KINDS.has(def.kind)) continue;
    if (def.kind === 'var/get' || def.kind === 'var/set') continue;
    entries.push({
      key: def.kind,
      kind: def.kind,
      def,
      label: text.nodeLabel(def),
      category: text.categoryLabel(def.category),
      keywords: `${def.label} ${def.kind}`.toLowerCase(),
    });
  }
  for (const fn of doc.functions) {
    const values = {functionId: fn.id};
    const def = resolver.def({kind: FUNCTION_CALL, data: {values}});
    if (!def) continue;
    entries.push({
      key: `fn:${fn.id}`,
      kind: FUNCTION_CALL,
      def,
      label: fn.name,
      category: text.categoryLabel(fn.category ?? def.category),
      values,
      keywords: `${fn.name} function call`.toLowerCase(),
    });
  }
  for (const variable of doc.variables) {
    for (const kind of ['var/get', 'var/set'] as const) {
      const def = resolver.def({kind});
      if (!def) continue;
      entries.push({
        key: `${kind}:${variable.id}`,
        kind,
        def,
        label:
          kind === 'var/get'
            ? text.variableGet(variable.name)
            : text.variableSet(variable.name),
        category: text.categoryLabel(def.category),
        values: {variableId: variable.id},
        keywords: `${variable.name} ${kind} ${def.label}`.toLowerCase(),
      });
    }
  }
  return entries;
}

/** 잡은 핀과 이을 수 있는가. `side` 는 새 노드에서 이을 쪽이다(출력 핀에서 끌었으면 `in`). */
export function entryMatch(
  entry: CatalogEntry,
  pin: {side: 'in' | 'out'; type: GraphPortType} | undefined
): 'direct' | 'convert' | null {
  if (!pin) return 'direct';
  const list = pin.side === 'in' ? entry.def.inputs : entry.def.outputs;
  let best: 'direct' | 'convert' | null = null;
  for (const port of list) {
    const match =
      pin.side === 'in'
        ? typeMatch(pin.type, port.type)
        : typeMatch(port.type, pin.type);
    if (match === 'direct') return 'direct';
    if (match === 'convert') best = 'convert';
  }
  return best;
}

/** 찾는 글과 맞는가. 낱말마다 이름 · 범주 · 영어 이름 · 종류 어딘가에 있어야 한다. */
export function entryMatchesQuery(entry: CatalogEntry, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${entry.label} ${entry.category} ${entry.keywords}`.toLowerCase();
  return words.every(w => hay.includes(w));
}
