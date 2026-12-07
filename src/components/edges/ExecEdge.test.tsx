import {render} from '@testing-library/react';
import {Position, ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import ExecEdge from '@/components/edges/ExecEdge';
import {useGraphEditor} from '@/store/graph-editor';

const baseEdgeProps = {
  id: 'exec-edge-1',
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

function renderEdge() {
  return render(
    <ReactFlowProvider>
      <svg>
        <ExecEdge {...baseEdgeProps} data={undefined} />
      </svg>
    </ReactFlowProvider>
  );
}

beforeEach(() => {
  useGraphEditor.getState().reset();
});

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('ExecEdge', () => {
  it('renders themed exec stroke with width 3 when idle', () => {
    const {container} = renderEdge();
    const path = container.querySelector('path');
    expect(path).toBeInTheDocument();
    expect(path?.style.stroke).toBe('var(--graph-exec-line)');
    expect(path?.style.strokeWidth).toBe('3');
    expect(container.querySelector('circle')).toBeNull();
  });

  it('renders yellow stroke, active class, and a particle when the edge is executing', () => {
    useGraphEditor.setState({activeExecEdgeIds: [baseEdgeProps.id]});
    const {container} = renderEdge();
    const path = container.querySelector('path');
    expect(path?.style.stroke).toBe('rgb(250, 204, 21)');
    expect(path?.classList.contains('graph-edge-active')).toBe(true);
    expect(container.querySelector('circle')).toBeInTheDocument();
    expect(container.querySelector('animateMotion')).toBeInTheDocument();
  });
});
