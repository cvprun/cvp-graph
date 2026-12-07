import {render, screen} from '@testing-library/react';
import {ReactFlowProvider} from '@xyflow/react';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import BlueprintNode from '@/components/nodes/BlueprintNode';

const baseNodeProps = {
  id: 'test-node',
  type: 'blueprint',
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

function renderNode(
  data: {kind: string; values?: Record<string, unknown>; label?: string},
  selected = false
) {
  return render(
    <ReactFlowProvider>
      <BlueprintNode
        {...baseNodeProps}
        data={{values: {}, ...data}}
        selected={selected}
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

describe('BlueprintNode', () => {
  it('renders On Start node header label', () => {
    renderNode({kind: 'event/on-start'});
    expect(screen.getByText('On Start')).toBeInTheDocument();
  });

  it('renders Add node header label', () => {
    renderNode({kind: 'math/add'});
    expect(screen.getByText('Add')).toBeInTheDocument();
  });

  it('renders Branch node header label', () => {
    renderNode({kind: 'flow/branch'});
    expect(screen.getByText('Branch')).toBeInTheDocument();
  });

  it('renders Print node header label', () => {
    renderNode({kind: 'debug/print'});
    expect(screen.getByText('Print')).toBeInTheDocument();
  });

  it('renders custom label when provided', () => {
    renderNode({kind: 'math/add', label: 'My Adder'});
    expect(screen.getByText('My Adder')).toBeInTheDocument();
  });

  it('renders fallback for unknown kind', () => {
    renderNode({kind: 'unknown/node'});
    expect(screen.getByText('Unknown node: unknown/node')).toBeInTheDocument();
  });

  it('applies a thicker selected border via the selected token', () => {
    const {container} = renderNode({kind: 'math/add'}, true);
    const nodeEl = container.firstChild as HTMLElement;
    expect(nodeEl.style.border).toContain('2px solid');
    expect(nodeEl.style.border).toContain('var(--graph-node-border-selected)');
  });

  it('applies header background color for event node', () => {
    const {container} = renderNode({kind: 'event/on-start'});
    const allDivs = Array.from(container.querySelectorAll('div')) as HTMLElement[];
    const header = allDivs.find(el => el.style.background === 'rgb(179, 48, 48)');
    expect(header).toBeDefined();
  });

  it('renders input port labels for Add node', () => {
    renderNode({kind: 'math/add'});
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
  });

  it('renders output port label for Add node', () => {
    renderNode({kind: 'math/add'});
    expect(screen.getByText('Result')).toBeInTheDocument();
  });

  it('renders expanded toggle (aria-expanded=true) by default', () => {
    renderNode({kind: 'math/add'});
    const toggle = screen.getByTestId('node-collapse-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-label', 'Collapse node');
  });

  it('renders collapsed toggle when data.collapsed=true', () => {
    render(
      <ReactFlowProvider>
        <BlueprintNode
          {...baseNodeProps}
          data={{kind: 'math/add', values: {}, collapsed: true}}
          selected={false}
        />
      </ReactFlowProvider>
    );
    const toggle = screen.getByTestId('node-collapse-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-label', 'Expand node');
  });
});
