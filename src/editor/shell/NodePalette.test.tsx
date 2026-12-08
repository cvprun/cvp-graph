import {fireEvent, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import NodePalette from '@/editor/shell/NodePalette';
import {baseNodes} from '@/nodes';
import {NODE_DRAG_MIME} from '@/editor/canvas-dnd';

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('NodePalette', () => {
  it('renders registered node categories', () => {
    render(<NodePalette defs={baseNodes} />);
    expect(screen.getByText(/Events/i)).toBeInTheDocument();
    expect(screen.getByText(/Math/i)).toBeInTheDocument();
    expect(screen.getByText(/Debug/i)).toBeInTheDocument();
  });

  it('filters by query', async () => {
    const user = userEvent.setup();
    render(<NodePalette defs={baseNodes} />);
    await user.type(screen.getByPlaceholderText(/search nodes/i), 'add');
    expect(screen.getByText('Add')).toBeInTheDocument();
    expect(screen.queryByText('Print')).not.toBeInTheDocument();
  });

  it('shows "No matches" when query has no results', async () => {
    const user = userEvent.setup();
    render(<NodePalette defs={baseNodes} />);
    await user.type(
      screen.getByPlaceholderText(/search nodes/i),
      'definitely-not-a-node'
    );
    expect(screen.getByText(/no matches/i)).toBeInTheDocument();
  });

  it('calls onPickNode on double click', async () => {
    const user = userEvent.setup();
    const onPickNode = vi.fn();
    render(<NodePalette defs={baseNodes} onPickNode={onPickNode} />);
    await user.dblClick(screen.getByText('Add'));
    expect(onPickNode).toHaveBeenCalledWith('math/add');
  });

  it('stores the node kind in dataTransfer on drag start', () => {
    render(<NodePalette defs={baseNodes} />);
    const item = screen.getByText('Add').closest('[data-node-kind]') as HTMLElement;
    expect(item).toBeTruthy();

    const setData = vi.fn();
    fireEvent.dragStart(item, {
      dataTransfer: {setData, effectAllowed: 'none'},
    });
    expect(setData).toHaveBeenCalledWith(NODE_DRAG_MIME, 'math/add');
  });
});
