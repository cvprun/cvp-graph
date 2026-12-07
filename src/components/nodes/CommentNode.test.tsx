import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import CommentNode from '@/components/nodes/CommentNode';
import {useGraphEditor} from '@/store/graph-editor';

const baseProps = {
  id: 'c1',
  type: 'comment',
  xPos: 0,
  yPos: 0,
  positionAbsoluteX: 0,
  positionAbsoluteY: 0,
  selected: false,
  isConnectable: true,
  zIndex: 0,
  dragging: false,
  deletable: true,
  selectable: true,
  draggable: true,
};

function renderNode(overrides: {label?: string; selected?: boolean} = {}) {
  useGraphEditor.setState({
    nodes: [
      {
        id: 'c1',
        type: 'comment',
        position: {x: 0, y: 0},
        data: {kind: 'util/comment', values: {}, label: overrides.label ?? 'Comment'},
      },
    ],
  });
  return render(
    <ReactFlowProvider>
      <CommentNode
        {...baseProps}
        data={{
          kind: 'util/comment',
          values: {},
          label: overrides.label ?? 'Comment',
        }}
        selected={overrides.selected ?? false}
      />
    </ReactFlowProvider>
  );
}

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('CommentNode', () => {
  it('renders default label', () => {
    renderNode();
    expect(screen.getByLabelText('Comment text')).toHaveValue('Comment');
  });

  it('renders provided label', () => {
    renderNode({label: 'Section A'});
    expect(screen.getByLabelText('Comment text')).toHaveValue('Section A');
  });

  it('commits label change on blur', async () => {
    const user = userEvent.setup();
    renderNode({label: 'Old'});
    const textarea = screen.getByLabelText('Comment text');
    await user.clear(textarea);
    await user.type(textarea, 'New');
    textarea.blur();
    expect(useGraphEditor.getState().nodes[0].data.label).toBe('New');
  });
});
