import {type FocusEvent, memo, useCallback} from 'react';

import {NodeResizer, type NodeProps} from '@xyflow/react';

import {useGraphReadOnly} from '@/components/read-only';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {useGraphEditor} from '@/store/graph-editor';
import type {BlueprintNode as BlueprintNodeType} from '@/types/graph';

function CommentNode({id, data, selected}: NodeProps<BlueprintNodeType>) {
  const {t} = useGraphI18n();
  const updateNodeData = useGraphEditor(s => s.updateNodeData);
  const readOnly = useGraphReadOnly();

  const handleLabelChange = useCallback(
    (event: FocusEvent<HTMLTextAreaElement>) => {
      updateNodeData(id, {label: event.target.value});
    },
    [id, updateNodeData]
  );

  const label = data.label ?? t('graph.nodeActions.commentPlaceholder');
  const borderColor = 'var(--graph-comment-border)';

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        border: selected ? `2px solid ${borderColor}` : `1px dashed ${borderColor}`,
        borderRadius: 8,
        background: 'var(--graph-comment-surface)',
        color: 'var(--graph-comment-foreground)',
        display: 'flex',
        flexDirection: 'column',
        minWidth: 160,
        minHeight: 120,
      }}
      className="nodrag"
    >
      <NodeResizer
        minWidth={160}
        minHeight={120}
        isVisible={selected && !readOnly}
        lineStyle={{borderColor}}
        handleStyle={{background: borderColor, width: 8, height: 8}}
      />
      <textarea
        aria-label={t('graph.nodeActions.commentText')}
        className="nodrag nopan"
        defaultValue={label}
        readOnly={readOnly}
        onBlur={handleLabelChange}
        style={{
          flex: 1,
          resize: 'none',
          border: 'none',
          outline: 'none',
          background: 'transparent',
          color: 'var(--graph-comment-foreground)',
          padding: '8px 12px',
          fontSize: 12,
          fontWeight: 600,
          fontFamily: 'inherit',
        }}
      />
    </div>
  );
}

export default memo(CommentNode);
