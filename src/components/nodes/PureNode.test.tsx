import {render, screen} from '@testing-library/react';
import {ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import PureNode from '@/components/nodes/PureNode';

const baseProps = {
  id: 'p1',
  type: 'pure',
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

function renderNode(kind: string) {
  return render(
    <ReactFlowProvider>
      <PureNode {...baseProps} data={{kind, values: {}}} selected={false} />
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

describe('PureNode', () => {
  it('renders Add label', () => {
    renderNode('math/add');
    expect(screen.getByText('Add')).toBeInTheDocument();
  });

  it('renders Pure node port labels', () => {
    renderNode('math/add');
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getByText('Result')).toBeInTheDocument();
  });

  it('renders fallback for unknown pure', () => {
    renderNode('pure/unknown');
    expect(screen.getByText(/Unknown pure/)).toBeInTheDocument();
  });
});
