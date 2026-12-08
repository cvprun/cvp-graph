import {readFileSync} from 'node:fs';
import {join} from 'node:path';

import {act, render, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, describe, expect, it, vi} from 'vitest';

import App from '~/App';
import {setTheme} from '~/chrome/theme';
import {i18n} from '~/i18n';
import {graphStore} from '~/store/graph';

const HELLO = {
  version: 1,
  nodes: [
    {id: 'start', kind: 'event/on-start', position: {x: 0, y: 0}, data: {values: {}}},
    {id: 'print', kind: 'debug/print', position: {x: 280, y: 0}, data: {values: {}}},
  ],
  edges: [],
  variables: [],
  viewport: {x: 0, y: 0, zoom: 1},
};

/** 팔레트에서 두 번 눌러 시작 이벤트를 더한다. */
async function addStartNode(user: ReturnType<typeof userEvent.setup>) {
  await user.dblClick(
    document.querySelector('[data-node-kind="event/on-start"]') as HTMLElement
  );
}

function jsonFile(name: string, body: unknown): File {
  return new File([JSON.stringify(body)], name, {type: 'application/json'});
}

afterEach(() => {
  graphStore.close();
  vi.unstubAllGlobals();
  setTheme('system');
  void i18n.changeLanguage('ko');
});

describe('App', () => {
  it('shows the drop hint when no graph is open', () => {
    render(<App />);
    expect(screen.getByRole('heading', {name: '그래프 편집기'})).toBeInTheDocument();
    expect(screen.getByText(/끌어다 놓거나/)).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', {name: '그래프 이름'})
    ).not.toBeInTheDocument();
  });

  it('links the CVP logo and the repository', () => {
    render(<App />);
    expect(screen.getByRole('link', {name: 'CVP 홈페이지'})).toHaveAttribute(
      'href',
      'https://www.cvp.run'
    );
    expect(screen.getByRole('link', {name: 'GitHub 저장소'})).toHaveAttribute(
      'href',
      'https://github.com/cvprun/cvp-graph'
    );
  });

  it('switches the language and the theme from the icon menus', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('combobox', {name: '테마'}));
    await user.click(screen.getByRole('option', {name: '어둡게'}));
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');

    // 밝게도 클래스로 알린다. 화면 토큰은 `.light` 가 없으면 OS 의 어두운 테마를 따른다.
    await user.click(screen.getByRole('combobox', {name: '테마'}));
    await user.click(screen.getByRole('option', {name: '밝게'}));
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');

    await user.click(screen.getByRole('combobox', {name: '언어'}));
    await user.click(screen.getByRole('option', {name: 'English'}));
    expect(await screen.findByRole('combobox', {name: 'Language'})).toBeInTheDocument();
  });

  it('starts an empty graph and renames it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', {name: '빈 그래프로 시작'}));
    expect(await screen.findByTestId('graph-editor')).toBeInTheDocument();
    const name = screen.getByRole('textbox', {name: '그래프 이름'});
    expect(name).toHaveValue('제목 없는 그래프');
    // jsdom 에서는 모든 상자의 크기가 0 이라 패널 경계선(react-resizable-panels)이 포인터를 가로챈다. 누르지 않고
    // 초점을 옮겨 친다.
    act(() => name.focus());
    await user.clear(name);
    await user.type(name, '반복', {skipClick: true});
    expect(graphStore.getState().graph?.name).toBe('반복');
  });

  it('opens a graph file from the file picker', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.upload(
      screen.getByTestId('file-input'),
      jsonFile('hello.graph.json', HELLO)
    );
    expect(await screen.findByTestId('graph-editor')).toBeInTheDocument();
    expect(screen.getByRole('textbox', {name: '그래프 이름'})).toHaveValue('hello');
    expect(screen.getByTestId('status-bar')).toHaveTextContent('노드 2');
    expect(await screen.findByText('그래프를 열었습니다: hello')).toBeInTheDocument();
  });

  it('rejects a broken file and keeps the current graph', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.upload(
      screen.getByTestId('file-input'),
      jsonFile('hello.graph.json', HELLO)
    );
    await screen.findByTestId('graph-editor');
    const key = graphStore.getState().graph?.key;

    await user.upload(
      screen.getByTestId('file-input'),
      new File(['{"version":'], 'broken.json')
    );
    expect(
      await screen.findByText('열지 못했습니다: broken.json(JSON 문법 오류)')
    ).toBeInTheDocument();
    expect(graphStore.getState().graph?.key).toBe(key);
  });

  it('marks edits as unexported and clears the mark on export', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:graph');
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {createObjectURL, revokeObjectURL: vi.fn()})
    );
    render(<App />);
    await user.click(screen.getByRole('button', {name: '빈 그래프로 시작'}));
    const indicator = await screen.findByTestId('dirty-indicator');
    expect(indicator).toHaveTextContent('변경 없음');

    await addStartNode(user);
    expect(indicator).toHaveTextContent('내보내지 않은 변경');
    expect(graphStore.getState().graph?.document.graphs[0].nodes).toHaveLength(1);

    await user.click(screen.getByRole('button', {name: '내보내기'}));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(indicator).toHaveTextContent('변경 없음');
    expect(
      await screen.findByText('내보냈습니다: 제목 없는 그래프.graph.json')
    ).toBeInTheDocument();
  });

  it('asks before replacing a graph with unexported changes', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', {name: '빈 그래프로 시작'}));
    await screen.findByTestId('graph-editor');
    await addStartNode(user);
    const key = graphStore.getState().graph?.key;

    await user.click(screen.getByRole('button', {name: '새 그래프'}));
    expect(
      await screen.findByRole('dialog', {name: '내보내지 않은 변경이 있습니다'})
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name: '취소'}));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(graphStore.getState().graph?.key).toBe(key);

    await user.click(screen.getByRole('button', {name: '새 그래프'}));
    await user.click(await screen.findByRole('button', {name: '바꾸기'}));
    expect(graphStore.getState().graph?.key).not.toBe(key);
    expect(graphStore.getState().dirty).toBe(false);
    expect(screen.getByTestId('status-bar')).toHaveTextContent('노드 0');
  });

  it('opens a sample from its card and from the top bar', async () => {
    const user = userEvent.setup();
    const body = readFileSync(
      join(__dirname, '../public/samples/hello.graph.json'),
      'utf8'
    );
    const fetch = vi.fn(async () => new Response(body));
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    expect(screen.getByRole('heading', {name: '견본으로 해 보기'})).toBeInTheDocument();
    await user.click(screen.getByRole('button', {name: /^Hello/}));
    expect(await screen.findByTestId('graph-editor')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/samples/hello.graph.json');
    expect(screen.getByRole('textbox', {name: '그래프 이름'})).toHaveValue('Hello');
    expect(screen.getByTestId('status-bar')).toHaveTextContent('노드 3');

    await user.selectOptions(
      screen.getByRole('combobox', {name: '견본 열기'}),
      '반복과 변수'
    );
    await waitFor(() => expect(graphStore.getState().graph?.name).toBe('반복과 변수'));
  });

  it('tells when a sample cannot be loaded', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', {status: 404}))
    );
    render(<App />);
    await user.click(screen.getByRole('button', {name: /^Hello/}));
    expect(
      await screen.findByText('견본을 받지 못했습니다: Hello')
    ).toBeInTheDocument();
    expect(graphStore.getState().graph).toBeNull();
  });
});
