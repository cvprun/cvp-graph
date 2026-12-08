import type {DragEvent as ReactDragEvent} from 'react';

import {GripVertical, Plus, Trash2} from 'lucide-react';
import {useShallow} from 'zustand/react/shallow';

import {useGraphI18n} from '@/i18n/useGraphI18n';
import Hint from '@/ui/Hint';
import InlineSelectInput from '@/components/inputs/InlineSelectInput';
import NumberInput from '@/ui/NumberInput';
import {Button} from '@/ui/button';
import {VARIABLE_DRAG_MIME} from '@/lib/canvas-dnd';
import {PORT_COLORS, type PortType} from '@/core/schema';
import {defaultValueForType, nextVariableName, VARIABLE_TYPES} from '@/core/variables';
import {cn} from '@/ui/cn';
import {useGraphEditor} from '@/store/graph-editor';
import type {GraphVariable} from '@/types/graph';

const TYPE_OPTIONS = VARIABLE_TYPES.map(type => ({value: type, label: type}));

const FIELD_CLASS =
  'w-full px-1 py-0.5 rounded-sm bg-background border border-border text-xs text-foreground outline-none focus:border-ring';

function VariableValueEditor({
  variable,
  onChange,
}: {
  variable: GraphVariable;
  onChange: (next: unknown) => void;
}) {
  const {t} = useGraphI18n();
  const ariaLabel = `${t('graph.variables.valueAria')}: ${variable.name}`;

  if (variable.type === 'boolean') {
    return (
      <input
        type="checkbox"
        checked={variable.value === true}
        onChange={e => onChange(e.target.checked)}
        aria-label={ariaLabel}
        className="w-3 h-3 cursor-pointer"
      />
    );
  }

  if (variable.type === 'integer' || variable.type === 'float') {
    return (
      <NumberInput
        spinnerSize="xs"
        value={typeof variable.value === 'number' ? variable.value : ''}
        onChange={e => {
          const raw = e.target.value;
          if (raw === '') {
            onChange(undefined);
            return;
          }
          const parsed = Number(raw);
          if (Number.isNaN(parsed)) return;
          onChange(variable.type === 'integer' ? Math.trunc(parsed) : parsed);
        }}
        aria-label={ariaLabel}
        wrapperClassName="w-full"
        className={cn(FIELD_CLASS, 'h-6')}
      />
    );
  }

  if (variable.type === 'string') {
    return (
      <input
        type="text"
        value={typeof variable.value === 'string' ? variable.value : ''}
        onChange={e => onChange(e.target.value)}
        aria-label={ariaLabel}
        className={FIELD_CLASS}
      />
    );
  }

  return (
    <span className="text-[11px] text-muted-foreground italic">
      {t('graph.variables.unsupportedValue')}
    </span>
  );
}

interface VariablesPanelProps {
  className?: string;
}

export default function VariablesPanel({className}: VariablesPanelProps) {
  const variables = useGraphEditor(useShallow(s => s.variables));
  const addVariable = useGraphEditor(s => s.addVariable);
  const updateVariable = useGraphEditor(s => s.updateVariable);
  const removeVariable = useGraphEditor(s => s.removeVariable);
  return (
    <VariablesList
      className={className}
      variables={variables}
      onAdd={() =>
        addVariable({
          name: nextVariableName(variables),
          type: 'float',
          value: defaultValueForType('float'),
        })
      }
      onUpdate={updateVariable}
      onRemove={removeVariable}
    />
  );
}

export interface VariablesListProps {
  variables: readonly GraphVariable[];
  onAdd(): void;
  onUpdate(id: string, patch: Partial<GraphVariable>): void;
  onRemove(id: string): void;
  /** 머리 줄의 이름. 없으면 "변수". */
  title?: string;
  className?: string;
}

/** 변수 목록(이름 · 타입 · 기본값 · 끌어 놓기). 스토어와 떨어져 있어 두 편집기가 함께 쓴다. */
export function VariablesList({
  variables,
  onAdd: handleAdd,
  onUpdate: updateVariable,
  onRemove: removeVariable,
  title,
  className,
}: VariablesListProps) {
  const {t} = useGraphI18n();

  function handleTypeChange(variable: GraphVariable, next: string) {
    const type = next as PortType;
    updateVariable(variable.id, {type, value: defaultValueForType(type)});
  }

  function handleDragStart(event: ReactDragEvent<HTMLSpanElement>, id: string) {
    event.dataTransfer.setData(VARIABLE_DRAG_MIME, id);
    event.dataTransfer.effectAllowed = 'move';
  }

  return (
    <div
      data-testid="variables-panel"
      className={cn('flex flex-col h-full w-full bg-card', className)}
    >
      <header className="flex items-center justify-between px-2 h-9 border-b border-border shrink-0">
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
          {title ?? t('graph.variables.title')}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={handleAdd}
          aria-label={t('graph.variables.add')}
        >
          <Plus className="w-3.5 h-3.5" />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {variables.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('graph.variables.empty')}</p>
        ) : (
          <>
            {variables.map(variable => (
              <div
                key={variable.id}
                data-variable-id={variable.id}
                className="rounded-sm border border-border bg-background p-1.5 space-y-1"
              >
                <div className="flex items-center gap-1">
                  <Hint label={t('graph.variables.hint')}>
                    <span
                      draggable
                      onDragStart={e => handleDragStart(e, variable.id)}
                      data-testid={`variable-grip-${variable.id}`}
                      className="flex items-center shrink-0 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground"
                    >
                      <GripVertical className="w-3 h-3" />
                    </span>
                  </Hint>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{background: PORT_COLORS[variable.type]}}
                  />
                  <input
                    type="text"
                    value={variable.name}
                    onChange={e => updateVariable(variable.id, {name: e.target.value})}
                    aria-label={`${t('graph.variables.nameAria')}: ${variable.name}`}
                    placeholder={t('graph.variables.namePlaceholder')}
                    className={FIELD_CLASS}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-5 w-5 shrink-0"
                    onClick={() => removeVariable(variable.id)}
                    aria-label={`${t('graph.variables.delete')}: ${variable.name}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <InlineSelectInput
                    value={variable.type}
                    onChange={next => handleTypeChange(variable, next)}
                    options={TYPE_OPTIONS}
                    ariaLabel={`${t('graph.variables.typeAria')}: ${variable.name}`}
                    className="w-[84px] max-w-none"
                  />
                  <div className="flex-1 min-w-0 flex items-center">
                    <VariableValueEditor
                      variable={variable}
                      onChange={next => updateVariable(variable.id, {value: next})}
                    />
                  </div>
                </div>
              </div>
            ))}
            <p className="text-[11px] text-muted-foreground pt-1">
              {t('graph.variables.hint')}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
