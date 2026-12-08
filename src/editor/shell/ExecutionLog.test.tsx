import {fireEvent, render, screen} from '@testing-library/react';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

import i18n from 'i18next';
import type {ExecutionLogEntry} from '@/core/graph';
import {ExecutionLogView} from '@/editor/shell/ExecutionLog';

function ExecutionLog({
  log = [],
  error = null,
  running = false,
  onPick,
}: {
  log?: ExecutionLogEntry[];
  error?: string | null;
  running?: boolean;
  onPick?(entry: ExecutionLogEntry): void;
}) {
  return (
    <ExecutionLogView
      log={log}
      error={error}
      running={running}
      onClear={() => {}}
      onPick={onPick}
    />
  );
}

// 옮긴 시험은 영어 문구로 단언한다(app.cvp.run 과 같다). 기본 언어(ko) 대신 영어로 돌린다.
beforeAll(async () => {
  await i18n.changeLanguage('en');
});
afterAll(async () => {
  await i18n.changeLanguage('ko');
});

describe('ExecutionLog', () => {
  it('shows idle placeholder when log is empty', () => {
    render(<ExecutionLog />);
    expect(screen.getByText(/No output yet/i)).toBeInTheDocument();
  });

  it('renders logs with their messages', () => {
    render(
      <ExecutionLog
        log={[
          {nodeId: 'n1', message: 'hello', level: 'info', timestamp: Date.now()},
          {nodeId: 'n2', message: 'warn!', level: 'warn', timestamp: Date.now()},
        ]}
      />
    );
    expect(screen.getByText('hello')).toBeInTheDocument();
    expect(screen.getByText('warn!')).toBeInTheDocument();
  });

  it('renders error banner when executionError is set', () => {
    render(<ExecutionLog error="boom" />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('boom');
  });

  it('shows Running label when executing', () => {
    render(<ExecutionLog running />);
    expect(screen.getByText('Running')).toBeInTheDocument();
  });

  it('로그 줄은 글자만 그리고 이미지 미리보기가 없다', () => {
    const {container} = render(
      <ExecutionLog
        log={[
          {nodeId: '', message: '<img src=x>', level: 'info', timestamp: Date.now()},
        ]}
      />
    );
    expect(screen.getByText('<img src=x>')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('goes to the node of a picked line', () => {
    const onPick = vi.fn();
    const entry: ExecutionLogEntry = {
      nodeId: 'n1',
      message: 'pick me',
      level: 'info',
      timestamp: 0,
    };
    render(<ExecutionLog log={[entry]} onPick={onPick} />);
    fireEvent.click(screen.getByText('pick me'));
    expect(onPick).toHaveBeenCalledWith(entry);
  });
});
