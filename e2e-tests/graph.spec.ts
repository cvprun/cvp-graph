import {readFileSync} from 'node:fs';

import type {Locator, Page} from '@playwright/test';

import {dropFiles, fixture} from './files';
import {expect, test} from './fixtures';

// 노드는 캔버스 위 DOM 층에 그린다(가까이 볼 때). 연결선은 캔버스에 그리므로 상태 줄의 수로 센다.
const nodes = (page: Page) =>
  page.locator('[data-testid="graph-canvas"] [data-node-id]');
const status = (page: Page) => page.getByTestId('status-bar');
const log = (page: Page) => page.getByTestId('execution-log');
const startNode = (page: Page) => nodes(page).filter({hasText: '시작 이벤트'});
const printNode = (page: Page) => nodes(page).filter({hasText: '출력'});
const pin = (node: Locator, id: string, side: 'in' | 'out') =>
  node.locator(`[data-pin="${id}:${side}"]`);

async function startEmptyGraph(page: Page) {
  await page.goto('/');
  await page.getByRole('button', {name: '빈 그래프로 시작'}).click();
  await expect(page.getByTestId('graph-editor')).toBeVisible();
}

/** 팔레트에서 두 번 눌러 노드를 더한다(캔버스의 같은 자리에 놓인다). */
async function addFromPalette(page: Page, kind: string) {
  await page.locator(`[data-node-kind="${kind}"]`).dblclick();
}

async function dragBy(page: Page, target: Locator, dx: number, dy: number) {
  const box = await target.boundingBox();
  if (!box) throw new Error('no box');
  await page.mouse.move(box.x + 20, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 20 + dx, box.y + 10 + dy, {steps: 8});
  await page.mouse.up();
}

async function connect(page: Page, from: Locator, to: Locator) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error('no handle box');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {steps: 10});
  await page.mouse.up();
}

async function openFixture(page: Page, name: string) {
  await page.goto('/');
  await dropFiles(page, [fixture(name)]);
  await expect(page.getByTestId('graph-editor')).toBeVisible();
}

test('shows the drop hint and the sample cards', async ({page}) => {
  await page.goto('/');
  await expect(page.getByText(/끌어다 놓거나/)).toBeVisible();
  await expect(page.getByRole('heading', {name: '견본으로 해 보기'})).toBeVisible();
  for (const name of [
    'Hello',
    '반복과 변수',
    '배열 다루기',
    '주석과 정리',
    '함수',
    'HTTP 요청',
    '병렬',
    '디버그',
  ]) {
    await expect(
      page.getByRole('button', {name: new RegExp(`^${name}`)})
    ).toBeVisible();
  }
});

test('draws two nodes, wires them and runs the graph', async ({page}) => {
  await startEmptyGraph(page);
  await addFromPalette(page, 'event/on-start');
  await addFromPalette(page, 'debug/print');
  await expect(nodes(page)).toHaveCount(2);

  const print = printNode(page);
  await dragBy(page, print, 260, -120);
  await connect(page, pin(startNode(page), 'exec', 'out'), pin(print, 'exec', 'in'));
  await expect(status(page)).toContainText('연결 1');

  await page.getByRole('button', {name: '그래프 실행'}).click();
  await expect(log(page).getByText(/^아직 출력이 없습니다/)).toBeHidden();
  await expect(log(page).getByText(/^\d\d:\d\d:\d\d$/)).toHaveCount(1);
  await expect(page.getByTestId('dirty-indicator')).toHaveText('내보내지 않은 변경');
});

test('adds a variable and drops it on the canvas as a Get node', async ({page}) => {
  await startEmptyGraph(page);
  await page.getByRole('button', {name: '변수 추가'}).click();
  const grip = page.locator('[data-testid^="variable-grip-"]');
  await expect(grip).toHaveCount(1);

  const canvas = page.getByTestId('graph-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('no canvas box');
  await grip.dragTo(canvas, {targetPosition: {x: box.width / 2, y: box.height / 2}});
  await expect(nodes(page)).toHaveCount(1);
  // 변수 노드는 변수 이름을 보인다.
  await expect(nodes(page).first()).toContainText('var1');
});

test('undoes and redoes adding a node', async ({page}) => {
  await startEmptyGraph(page);
  await addFromPalette(page, 'event/on-start');
  await addFromPalette(page, 'debug/print');
  await expect(nodes(page)).toHaveCount(2);

  // 단축키는 입력란 밖에서만 듣는다. 빈 캔버스를 눌러 초점을 옮긴다.
  await page.getByTestId('graph-canvas').click({position: {x: 10, y: 10}});
  await page.keyboard.press('Control+z');
  await expect(nodes(page)).toHaveCount(1);
  await page.keyboard.press('Control+y');
  await expect(nodes(page)).toHaveCount(2);
});

test('auto layout moves overlapping nodes apart', async ({page}) => {
  await openFixture(page, 'two-nodes.graph.json');
  await expect(nodes(page)).toHaveCount(2);
  const transform = (i: number) => nodes(page).nth(i).getAttribute('style');
  // 준비물의 두 노드는 같은 자리에 있다.
  expect(await transform(0)).toBe(await transform(1));

  await page.getByRole('button', {name: '자동 정렬'}).click();
  // CSP 위반은 fixtures 가 본다.
  await expect
    .poll(async () => (await transform(0)) !== (await transform(1)))
    .toBe(true);
  await expect(page.getByTestId('dirty-indicator')).toHaveText('내보내지 않은 변경');
});

test('exports the graph and opens the export in a new tab', async ({page, context}) => {
  await startEmptyGraph(page);
  await addFromPalette(page, 'event/on-start');
  await addFromPalette(page, 'debug/print');
  await dragBy(page, printNode(page), 260, -120);
  await connect(
    page,
    pin(startNode(page), 'exec', 'out'),
    pin(printNode(page), 'exec', 'in')
  );
  await expect(status(page)).toContainText('연결 1');
  await page.getByRole('textbox', {name: '그래프 이름'}).fill('내보내기 시험');

  const download = page.waitForEvent('download');
  // 편집기의 "코드 내보내기" 와 다른, 데모의 파일 내보내기 단추다.
  await page.getByRole('button', {name: '내보내기', exact: true}).click();
  const exported = await download;
  expect(exported.suggestedFilename()).toBe('내보내기 시험.graph.json');
  const file = await exported.path();
  const document = JSON.parse(readFileSync(file, 'utf8')) as {
    version: number;
    graphs: {id: string; nodes: unknown[]; edges: unknown[]}[];
  };
  expect(document.version).toBe(2);
  expect(document.graphs.map(g => g.id)).toEqual(['main']);
  expect(document.graphs[0].nodes).toHaveLength(2);
  expect(document.graphs[0].edges).toHaveLength(1);
  await expect(page.getByTestId('dirty-indicator')).toHaveText('변경 없음');

  const other = await context.newPage();
  const errors: string[] = [];
  other.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  await other.goto('/');
  await other.getByTestId('file-input').setInputFiles({
    name: '내보내기 시험.graph.json',
    mimeType: 'application/json',
    buffer: readFileSync(file),
  });
  await expect(other.getByTestId('graph-editor')).toBeVisible();
  await expect(nodes(other)).toHaveCount(2);
  await expect(status(other)).toContainText('연결 1');
  await expect(other.getByRole('textbox', {name: '그래프 이름'})).toHaveValue(
    '내보내기 시험'
  );
  expect(errors).toEqual([]);
});

test('rejects a broken file and keeps the current graph', async ({page}) => {
  await openFixture(page, 'two-nodes.graph.json');
  await expect(nodes(page)).toHaveCount(2);

  await dropFiles(page, [{name: 'broken.json', content: '{"version": 1, "nodes": ['}]);
  await expect(
    page.getByText('열지 못했습니다: broken.json(JSON 문법 오류)')
  ).toBeVisible();
  await expect(nodes(page)).toHaveCount(2);
  await expect(page.getByRole('textbox', {name: '그래프 이름'})).toHaveValue(
    'two-nodes'
  );
});

test('runs every sample to its expected last log line', async ({page}) => {
  const samples: [string, string][] = [
    ['Hello', 'Hello, graph!'],
    ['반복과 변수', 'sum of even numbers = 6'],
    ['배열 다루기', 'second item x 2 = 40'],
    ['주석과 정리', 'called greet 2 times'],
    ['함수', '5² + 12² = 169'],
    ['HTTP 요청', 'todos: 3'],
    ['병렬', 'sum of squares = 50'],
    ['디버그', 'checked 3 steps'],
  ];
  await page.goto('/');
  await page.getByRole('button', {name: /^Hello/}).click();
  const editor = page.getByTestId('graph-editor');
  await expect(editor).toBeVisible();

  for (const [i, [name, last]] of samples.entries()) {
    if (i > 0) {
      // 새 견본은 새 편집기(graphKey)로 연다. 바뀐 뒤에 실행해야 옛 편집기에서 돌지 않는다.
      const before = await editor.getAttribute('data-graph-key');
      await page.getByRole('combobox', {name: '견본 열기'}).selectOption({label: name});
      await expect(editor).not.toHaveAttribute('data-graph-key', before ?? '');
    }
    await expect(page.getByRole('textbox', {name: '그래프 이름'})).toHaveValue(name);
    await page.getByRole('button', {name: '그래프 실행'}).click();
    await expect(log(page).getByText(last, {exact: true})).toBeVisible();
    await expect(page.getByRole('button', {name: '그래프 실행'})).toBeEnabled();
  }
});

test('lets the HTTP node read the sample responses and refuses other origins', async ({
  page,
}) => {
  await openFixture(page, 'http.graph.json');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.getByRole('button', {name: '그래프 실행'}).click();
  await expect(log(page).getByText('Ada Lovelace', {exact: true})).toBeVisible();
  await expect(
    log(page).getByText('Blocked by policy: origin https://example.com', {exact: true})
  ).toBeVisible();
  await expect(log(page).getByText('outside succeeded')).toHaveCount(0);
  // 바깥 주소로는 요청을 보내지 않는다.
  expect(requests.filter(url => url.includes('example.com'))).toEqual([]);
  expect(requests.some(url => url.endsWith('/samples/http/user.json'))).toBe(true);
});

test('runs a parallel map on real Web Workers', async ({page}) => {
  await openFixture(page, 'parallel-map.graph.json');
  const workers: string[] = [];
  page.on('worker', worker => workers.push(worker.url()));
  await page.getByRole('button', {name: '그래프 실행'}).click();
  await expect(log(page).getByText('[9,16,25]', {exact: true})).toBeVisible();
  await expect(log(page).getByText(/Running concurrently/)).toHaveCount(0);
  // 동시 수 2 → 작업자 둘. 같은 출처의 파일이다.
  expect(workers).toHaveLength(2);
  const origin = new URL(page.url()).origin;
  for (const url of workers)
    expect(url.startsWith(`${origin}/assets/graph-worker-`)).toBe(true);
});

test('creates a function and edits its signature', async ({page}) => {
  await startEmptyGraph(page);
  await page.getByRole('button', {name: '새 함수'}).click();
  await expect(page.getByRole('tab', {name: '새함수'})).toHaveAttribute(
    'aria-selected',
    'true'
  );
  const panel = page.getByTestId('function-panel');
  await panel.getByRole('textbox', {name: '이름'}).fill('double');
  await panel.getByRole('button', {name: '입력 더하기'}).click();
  await expect(panel.locator('[data-pin-row]')).toHaveCount(1);
  await expect(page.getByRole('tab', {name: 'double'})).toBeVisible();
  // 함수 본문에는 입력 · 반환 노드가 있다.
  await expect(nodes(page)).toHaveCount(2);
  await expect(page.getByTestId('dirty-indicator')).toHaveText('내보내지 않은 변경');
});

test('pauses at a breakpoint and continues', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button', {name: /^Hello/}).click();
  const print = page.locator('[data-node-id="print"]');
  await expect(print).toBeVisible();
  const box = await print.boundingBox();
  if (!box) throw new Error('no node box');
  await page.mouse.click(box.x + 30, box.y + 10);
  await page.keyboard.press('F9');
  await expect(print.locator('[data-breakpoint]')).toBeVisible();

  await page.getByRole('button', {name: '그래프 실행'}).click();
  await expect(print).toHaveAttribute('data-paused', 'true');
  await expect(log(page).getByText('Hello, graph!', {exact: true})).toHaveCount(0);
  await page.getByRole('button', {name: '계속'}).click();
  await expect(log(page).getByText('Hello, graph!', {exact: true})).toBeVisible();
  await expect(print).not.toHaveAttribute('data-paused');
});

test('exports the graph as JavaScript and Python code', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button', {name: /^Hello/}).click();
  await expect(page.locator('[data-node-id="print"]')).toBeVisible();
  await page.getByRole('button', {name: '코드 내보내기'}).click();
  const dialog = page.getByRole('dialog', {name: '코드 내보내기'});
  await expect(dialog.getByTestId('export-code-js')).toContainText(
    'export async function main'
  );
  await dialog.getByRole('button', {name: 'Python'}).click();
  await expect(dialog.getByTestId('export-code-python')).toContainText(
    'async def main'
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
