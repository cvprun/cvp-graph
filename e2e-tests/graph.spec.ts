import {readFileSync} from 'node:fs';

import type {Locator, Page} from '@playwright/test';

import {dropFiles, fixture} from './files';
import {expect, test} from './fixtures';

const nodes = (page: Page) => page.locator('.react-flow__node');
const edges = (page: Page) => page.locator('.react-flow__edge');
const log = (page: Page) => page.getByTestId('execution-log');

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
  for (const name of ['Hello', '반복과 변수', '배열 다루기', '주석과 정리']) {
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

  const print = nodes(page).nth(1);
  await dragBy(page, print, 260, -120);
  await connect(
    page,
    nodes(page).nth(0).locator('.react-flow__handle.source[data-handleid="exec"]'),
    print.locator('.react-flow__handle.target[data-handleid="exec"]')
  );
  await expect(edges(page)).toHaveCount(1);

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

  const pane = page.locator('.react-flow__pane');
  const box = await pane.boundingBox();
  if (!box) throw new Error('no pane box');
  await grip.dragTo(pane, {targetPosition: {x: box.width / 2, y: box.height / 2}});
  await expect(nodes(page)).toHaveCount(1);
  await expect(nodes(page).first()).toContainText('변수 읽기');
});

test('undoes and redoes adding a node', async ({page}) => {
  await startEmptyGraph(page);
  await addFromPalette(page, 'event/on-start');
  await addFromPalette(page, 'debug/print');
  await expect(nodes(page)).toHaveCount(2);

  // 단축키는 입력란 밖에서만 듣는다. 빈 캔버스를 눌러 초점을 옮긴다.
  await page.locator('.react-flow__pane').click({position: {x: 10, y: 10}});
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
  await dragBy(page, nodes(page).nth(1), 260, -120);
  await connect(
    page,
    nodes(page).nth(0).locator('.react-flow__handle.source[data-handleid="exec"]'),
    nodes(page).nth(1).locator('.react-flow__handle.target[data-handleid="exec"]')
  );
  await expect(edges(page)).toHaveCount(1);
  await page.getByRole('textbox', {name: '그래프 이름'}).fill('내보내기 시험');

  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: '내보내기'}).click();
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
  await expect(edges(other)).toHaveCount(1);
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
  ];
  await page.goto('/');
  await page.getByRole('button', {name: /^Hello/}).click();
  await expect(page.getByTestId('graph-editor')).toBeVisible();

  for (const [name, last] of samples) {
    await page.getByRole('combobox', {name: '견본 열기'}).selectOption({label: name});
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
