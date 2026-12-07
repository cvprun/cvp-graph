import {render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import ContextMenu from '@/components/editor/ContextMenu';

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('ContextMenu', () => {
  it('returns null when state is null', () => {
    const {container} = render(
      <ContextMenu state={null} onSelect={() => {}} onClose={() => {}} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders node items when open', () => {
    render(
      <ContextMenu
        state={{position: {x: 100, y: 100}}}
        onSelect={() => {}}
        onClose={() => {}}
      />
    );
    expect(screen.getByText('Add')).toBeInTheDocument();
    expect(screen.getByText('Print')).toBeInTheDocument();
  });

  it('filters by search query', async () => {
    const user = userEvent.setup();
    render(
      <ContextMenu
        state={{position: {x: 100, y: 100}}}
        onSelect={() => {}}
        onClose={() => {}}
      />
    );
    await user.type(screen.getByPlaceholderText(/search nodes/i), 'branch');
    expect(screen.getByText('Branch')).toBeInTheDocument();
    expect(screen.queryByText('Print')).not.toBeInTheDocument();
  });

  it('filters by source port type (direction=source → check target inputs)', () => {
    render(
      <ContextMenu
        state={{
          position: {x: 100, y: 100},
          filter: {portType: 'float', direction: 'source'},
        }}
        onSelect={() => {}}
        onClose={() => {}}
      />
    );
    // math/add inputs include float → should appear
    expect(screen.getByText('Add')).toBeInTheDocument();
    // event/on-start has no inputs → should NOT appear
    expect(screen.queryByText('On Start')).not.toBeInTheDocument();
  });

  it('calls onSelect when an item is clicked', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ContextMenu
        state={{position: {x: 50, y: 50}}}
        onSelect={onSelect}
        onClose={() => {}}
      />
    );
    await user.click(screen.getByText('Add'));
    expect(onSelect).toHaveBeenCalledWith('math/add');
  });

  it('calls onClose when Escape is pressed', () => {
    const onClose = vi.fn();
    render(
      <ContextMenu
        state={{position: {x: 50, y: 50}}}
        onSelect={() => {}}
        onClose={onClose}
      />
    );
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));
    expect(onClose).toHaveBeenCalled();
  });
});
