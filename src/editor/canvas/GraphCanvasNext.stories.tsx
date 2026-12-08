import {useMemo} from 'react';

import {createDefResolver} from '@/core/functions';
import {resolveNodeLabel, resolvePortLabel} from '@/core/i18n';
import {FORMS_DOCUMENT} from '@/editor/canvas/forms.testing';
import GraphCanvasNext from '@/editor/canvas/GraphCanvasNext';
import type {CanvasDecor} from '@/editor/canvas/renderer';
import {buildScene} from '@/editor/canvas/scene';
import {useGraphI18n} from '@/i18n/useGraphI18n';
import {baseNodes} from '@/nodes';

import type {Meta, StoryObj} from '@storybook/react-vite';

/** 노드 형태를 한 번씩 다 쓴 문서를 새 캔버스로 그린다. */
function FormsCanvas({zoom, decor}: {zoom: number; decor?: CanvasDecor}) {
  const {t} = useGraphI18n();
  const scene = useMemo(() => {
    const byKind = new Map(baseNodes.map(d => [d.kind, d]));
    return buildScene(
      FORMS_DOCUMENT.graphs[0],
      createDefResolver(kind => byKind.get(kind), FORMS_DOCUMENT.functions),
      {
        variables: FORMS_DOCUMENT.variables,
        nodeLabel: def => resolveNodeLabel(def, t),
        portLabel: port => resolvePortLabel(port, t),
      }
    );
  }, [t]);
  return (
    <div style={{height: '100vh'}}>
      <GraphCanvasNext
        key={zoom}
        scene={scene}
        initialViewport={{x: 80, y: 110, zoom}}
        decor={decor}
        panOnDrag
      />
    </div>
  );
}

const meta = {
  title: 'Editor/Canvas',
  component: FormsCanvas,
  parameters: {layout: 'fullscreen'},
  args: {zoom: 1},
  argTypes: {zoom: {control: {type: 'range', min: 0.1, max: 2, step: 0.05}}},
} satisfies Meta<typeof FormsCanvas>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 전체 단계(DOM 노드): 이벤트 · 실행 · 순수 · 간략 · 변수 알약 · 함수 호출 · 리라우트 · 프레임 · 메모. */
export const Forms: Story = {};

/** 같은 문서를 어두운 테마로. */
export const FormsDark: Story = {globals: {theme: 'dark'}};

/** 요약 단계(0.25 ~ 0.6): 머리와 핀만 캔버스에 그린다. */
export const Summary: Story = {args: {zoom: 0.45}};

/** 블록 단계(0.25 미만): 범주 색 사각형과 곧은 연결선. */
export const Blocks: Story = {args: {zoom: 0.2}};

/** 상태: 고름 · 실행 중(흐르는 선) · 오류 · 중단점 · 건너뜀(브랜치). */
export const States: Story = {
  args: {
    decor: {
      selectedNodes: new Set(['set']),
      selectedEdges: new Set(['e3']),
      runningNodes: new Set(['call']),
      runningEdges: new Set(['e4']),
      errorNodes: new Map([['http', 'HTTP 403']]),
      errorEdges: new Set(['e6']),
      breakpoints: new Set(['print']),
    },
  },
};

/** 상태를 요약 단계로. */
export const StatesSummary: Story = {args: {...States.args, zoom: 0.45}};
