import {render, screen} from '@testing-library/react';
import {ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import EventNode from '@/components/nodes/EventNode';

const baseProps = {
  id: 'e1',
  type: 'event',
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

function renderNode(kind: string, selected = false) {
  return render(
    <ReactFlowProvider>
      <EventNode {...baseProps} data={{kind, values: {}}} selected={selected} />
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

describe('EventNode', () => {
  it('renders On Start label', () => {
    renderNode('event/on-start');
    expect(screen.getByText('On Start')).toBeInTheDocument();
  });

  it('renders Custom Event label', () => {
    renderNode('event/custom');
    expect(screen.getByText('Custom Event')).toBeInTheDocument();
  });

  it('renders fallback for unknown event', () => {
    renderNode('event/unknown');
    expect(screen.getByText(/Unknown event/)).toBeInTheDocument();
  });
});
