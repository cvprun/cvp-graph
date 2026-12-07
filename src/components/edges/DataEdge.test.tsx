import {render} from '@testing-library/react';
import {Position, ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import DataEdge from '@/components/edges/DataEdge';

const baseEdgeProps = {
  id: 'test-edge',
  source: 'node-a',
  target: 'node-b',
  sourceX: 0,
  sourceY: 0,
  targetX: 200,
  targetY: 0,
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
  selected: false,
  animated: false,
  interactionWidth: 20,
  label: undefined,
  labelStyle: undefined,
  labelShowBg: undefined,
  labelBgStyle: undefined,
  labelBgPadding: undefined,
  labelBgBorderRadius: undefined,
  markerStart: undefined,
  markerEnd: undefined,
  pathOptions: undefined,
  sourceHandleId: null,
  targetHandleId: null,
  style: undefined,
  className: undefined,
  deletable: true,
  selectable: true,
};

function renderEdge(data?: {portType?: string}) {
  return render(
    <ReactFlowProvider>
      <svg>
        <DataEdge {...baseEdgeProps} data={data as never} />
      </svg>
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

describe('DataEdge', () => {
  it('renders float edge with green stroke and width 2', () => {
    const {container} = renderEdge({portType: 'float'});
    const path = container.querySelector('path');
    expect(path).toBeInTheDocument();
    expect(path?.style.stroke).toBe('rgb(163, 217, 119)');
    expect(path?.style.strokeWidth).toBe('2');
  });

  it('renders boolean edge with red stroke and width 2', () => {
    const {container} = renderEdge({portType: 'boolean'});
    const path = container.querySelector('path');
    expect(path).toBeInTheDocument();
    expect(path?.style.stroke).toBe('rgb(204, 51, 51)');
    expect(path?.style.strokeWidth).toBe('2');
  });

  it('renders fallback gray stroke when data is undefined', () => {
    const {container} = renderEdge(undefined);
    const path = container.querySelector('path');
    expect(path).toBeInTheDocument();
    expect(path?.style.stroke).toBe('rgb(136, 136, 136)');
  });

  it('renders fallback gray stroke when portType is missing', () => {
    const {container} = renderEdge({});
    const path = container.querySelector('path');
    expect(path).toBeInTheDocument();
    expect(path?.style.stroke).toBe('rgb(136, 136, 136)');
  });
});
