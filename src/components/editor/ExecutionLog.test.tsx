import {render, screen} from '@testing-library/react';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

import i18n from 'i18next';
import ExecutionLog from '@/components/editor/ExecutionLog';
import {useGraphEditor} from '@/store/graph-editor';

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

describe('ExecutionLog', () => {
  it('shows idle placeholder when log is empty', () => {
    render(<ExecutionLog />);
    expect(screen.getByText(/No output yet/i)).toBeInTheDocument();
  });

  it('renders logs with their messages', () => {
    useGraphEditor.setState({
      executionLog: [
        {nodeId: 'n1', message: 'hello', level: 'info', timestamp: Date.now()},
        {nodeId: 'n2', message: 'warn!', level: 'warn', timestamp: Date.now()},
      ],
    });
    render(<ExecutionLog />);
    expect(screen.getByText('hello')).toBeInTheDocument();
    expect(screen.getByText('warn!')).toBeInTheDocument();
  });

  it('renders error banner when executionError is set', () => {
    useGraphEditor.setState({executionError: 'boom'});
    render(<ExecutionLog />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('boom');
  });

  it('shows Running label when executing', () => {
    useGraphEditor.setState({isExecuting: true});
    render(<ExecutionLog />);
    expect(screen.getByText('Running')).toBeInTheDocument();
  });

  it('로그 줄은 글자만 그리고 이미지 미리보기가 없다', () => {
    useGraphEditor.setState({
      executionLog: [
        {nodeId: '', message: '<img src=x>', level: 'info', timestamp: Date.now()},
      ],
    });
    const {container} = render(<ExecutionLog />);
    expect(screen.getByText('<img src=x>')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});
