import type {NodeDef, NodeOptionDef, PortDef} from '@/core/schema';
import type {TFunction} from 'i18next';

function kindKey(kind: string): string {
  return kind.replace(/[/-]/g, '_');
}

function portKey(portId: string): string {
  return portId.replace(/-/g, '_');
}

function categoryKey(category: string): string {
  return category.toLowerCase().replace(/\s+/g, '_');
}

export function resolveNodeLabel(
  def: Pick<NodeDef, 'kind' | 'label'>,
  t: TFunction
): string {
  return t(`graph.nodes.${kindKey(def.kind)}.label`, {defaultValue: def.label});
}

export function resolveNodeDescription(
  def: Pick<NodeDef, 'kind' | 'description'>,
  t: TFunction
): string {
  return t(`graph.nodes.${kindKey(def.kind)}.description`, {
    defaultValue: def.description,
  });
}

export function resolveCategoryLabel(category: string, t: TFunction): string {
  return t(`graph.categories.${categoryKey(category)}`, {defaultValue: category});
}

export function resolveOptionLabel(option: NodeOptionDef, t: TFunction): string {
  return t(`graph.nodeOptions.${portKey(option.id)}`, {defaultValue: option.label});
}

export function resolveChoiceLabel(
  choice: {value: string; label: string},
  t: TFunction
): string {
  return t(`graph.nodeChoices.${portKey(choice.value)}`, {
    defaultValue: choice.label,
  });
}

export function resolvePortLabel(port: PortDef, t: TFunction): string {
  if (!port.label) return '';
  return t(`graph.ports.${portKey(port.id)}`, {defaultValue: port.label});
}
