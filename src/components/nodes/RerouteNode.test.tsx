import {render, screen} from '@testing-library/react';
import {ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import RerouteNode from '@/components/nodes/RerouteNode';

const baseProps = {
  id: 'r1',
  type: 'reroute',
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

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('RerouteNode', () => {
  it('renders as an accessible reroute', () => {
    render(
      <ReactFlowProvider>
        <RerouteNode
          {...baseProps}
          data={{kind: 'util/reroute', values: {}}}
          selected={false}
        />
      </ReactFlowProvider>
    );
    expect(screen.getByLabelText('Reroute')).toBeInTheDocument();
  });

  it('applies selected border style when selected', () => {
    const {container} = render(
      <ReactFlowProvider>
        <RerouteNode
          {...baseProps}
          data={{kind: 'util/reroute', values: {}}}
          selected={true}
        />
      </ReactFlowProvider>
    );
    const el = container.querySelector('[aria-label="Reroute"]') as HTMLElement;
    expect(el.style.border).toContain('2px solid');
    expect(el.style.border).toContain('var(--graph-node-border-selected)');
  });
});
