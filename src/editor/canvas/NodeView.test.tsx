import {fireEvent, render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';

import {createDefResolver} from '@/core/functions';
import {FORMS_DOCUMENT} from '@/editor/canvas/forms.testing';
import NodeView from '@/editor/canvas/NodeView';
import {buildScene} from '@/editor/canvas/scene';
import {baseNodes} from '@/nodes';

const byKind = new Map(baseNodes.map(d => [d.kind, d]));
const scene = buildScene(
  FORMS_DOCUMENT.graphs[0],
  createDefResolver(kind => byKind.get(kind), FORMS_DOCUMENT.functions),
  {variables: FORMS_DOCUMENT.variables}
);
const node = (id: string) => {
  const found = scene.nodes.get(id);
  if (!found) throw new Error(id);
  return found;
};

describe('NodeView', () => {
  it('draws pins filled when linked and hollow when not', () => {
    const {container} = render(<NodeView node={node('add')} scene={scene} />);
    const pins = container.querySelectorAll('[data-pin-type]');
    expect(pins).toHaveLength(3);
    expect(pins[0].hasAttribute('data-linked')).toBe(true); // a ← get
    expect(pins[1].hasAttribute('data-linked')).toBe(false); // b
    expect(screen.getByText('+')).toBeInTheDocument();
  });

  it('shows value inputs for unlinked pins and edits them only with onValueChange', () => {
    const {rerender} = render(<NodeView node={node('concat')} scene={scene} />);
    const input = screen.getByRole('textbox', {name: 'A'});
    expect(input).toBeDisabled();
    expect(input).toHaveValue('total = ');
    // 이어진 b 에는 입력이 없다.
    expect(screen.queryByRole('textbox', {name: 'B'})).toBeNull();

    const onValueChange = vi.fn();
    rerender(
      <NodeView node={node('concat')} scene={scene} onValueChange={onValueChange} />
    );
    fireEvent.change(screen.getByRole('textbox', {name: 'A'}), {
      target: {value: 'sum = '},
    });
    fireEvent.blur(screen.getByRole('textbox', {name: 'A'}));
    expect(onValueChange).toHaveBeenCalledWith('concat', 'a', 'sum = ');
  });

  it('draws the variable pill, the function call and the memo', () => {
    const {container: pill} = render(<NodeView node={node('get')} scene={scene} />);
    expect(pill.querySelector('[data-node-form="pill"]')).toHaveTextContent('total');
    const {container: call} = render(<NodeView node={node('call')} scene={scene} />);
    expect(call.querySelector('[data-node-form="call"]')).toHaveTextContent('Twice');
    const {container: memo} = render(<NodeView node={node('memo')} scene={scene} />);
    expect(memo.querySelector('[data-node-form="memo"]')).toHaveTextContent(
      'Memo: adds one'
    );
  });

  it('marks async nodes and node states', () => {
    const {container} = render(
      <NodeView
        node={node('http')}
        scene={scene}
        state={{selected: true, running: true, error: 'boom', breakpoint: true}}
      />
    );
    const root = container.querySelector('[data-node-id="http"]');
    expect(root?.querySelector('[data-badge="async"]')).not.toBeNull();
    expect(root).toHaveAttribute('data-selected');
    expect(root).toHaveAttribute('data-running');
    expect(root).toHaveAttribute('data-error');
    expect(root).toHaveAttribute('title', 'boom');
    expect(root?.querySelector('[data-breakpoint]')).not.toBeNull();
    const {container: skipped} = render(
      <NodeView node={node('branch')} scene={scene} />
    );
    expect(skipped.querySelector('[data-node-id="branch"]')).toHaveAttribute(
      'data-skipped'
    );
  });
});
