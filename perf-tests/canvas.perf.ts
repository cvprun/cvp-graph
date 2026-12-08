import type {Browser, CDPSession, Page} from '@playwright/test';

import {generateLargeDocument} from '../src/editor/large-sample';
import {expect, test} from '../e2e-tests/fixtures';

/** 끝 조건: 팬 · 줌 · 끌기의 평균 프레임 시간(docs/plans/blueprint-editor.md 의 phase 23). */
const FRAME_BUDGET_MS = 16;

interface FrameSample {
  name: string;
  frames: number;
  /** 한 프레임에 주 스레드가 일한 평균 시간(ms). */
  average: number;
}

const samples: FrameSample[] = [];
const notes: Record<string, string> = {};

async function metric(cdp: CDPSession, name: string): Promise<number> {
  const {metrics} = await cdp.send('Performance.getMetrics');
  return metrics.find(m => m.name === name)?.value ?? 0;
}

interface TraceEvent {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  dur?: number;
  args?: {name?: string};
}

/**
 * 추적에서 렌더러 주 스레드가 일한 시간(ms)을 낸다. 맨 위 일(`RunTask`)의 합에서 그리기 파이프라인을 기다린 시간
 * (`Commit`: 앞 프레임의 래스터 · 합성이 끝나기를 기다린다)을 뺀다. 헤드리스 Chromium 은 GPU 없이 CPU 로 합성해서
 * 이 기다림이 길고, 그 시간에 주 스레드는 일하지 않는다.
 */
function mainThreadWork(trace: Buffer): number {
  const parsed = JSON.parse(trace.toString('utf8')) as
    TraceEvent[] | {traceEvents: TraceEvent[]};
  const events = Array.isArray(parsed) ? parsed : parsed.traceEvents;
  const mains = new Set(
    events
      .filter(
        e =>
          e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain'
      )
      .map(e => `${e.pid}:${e.tid}`)
  );
  const work = new Map<string, number>();
  for (const e of events) {
    const thread = `${e.pid}:${e.tid}`;
    if (e.ph !== 'X' || e.dur === undefined || !mains.has(thread)) continue;
    const sign = e.name === 'RunTask' ? 1 : e.name === 'Commit' ? -1 : 0;
    work.set(thread, (work.get(thread) ?? 0) + sign * e.dur);
  }
  // 렌더러가 여럿이면(빈 탭 등) 가장 바쁜 것이 이 페이지다.
  return Math.max(0, ...work.values()) / 1000;
}

/** 일을 하는 동안 그린 프레임 수와 주 스레드가 일한 시간을 재서 프레임마다 평균을 낸다. */
async function measure(
  page: Page,
  browser: Browser,
  name: string,
  work: () => Promise<void>
): Promise<FrameSample> {
  await page.evaluate(() => {
    const w = window as unknown as {__frames: number; __raf: number};
    w.__frames = 0;
    const tick = () => {
      w.__frames++;
      w.__raf = requestAnimationFrame(tick);
    };
    w.__raf = requestAnimationFrame(tick);
  });
  await browser.startTracing(page, {
    categories: [
      'disabled-by-default-devtools.timeline',
      'disabled-by-default-devtools.timeline.frame',
    ],
  });
  await work();
  await page.evaluate(
    () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
  const trace = await browser.stopTracing();
  const frames = await page.evaluate(() => {
    const w = window as unknown as {__frames: number; __raf: number};
    cancelAnimationFrame(w.__raf);
    return w.__frames;
  });
  const sample = {name, frames, average: mainThreadWork(trace) / Math.max(1, frames)};
  samples.push(sample);
  return sample;
}

async function canvasCenter(page: Page) {
  const box = await page.getByTestId('graph-canvas').boundingBox();
  if (!box) throw new Error('no canvas box');
  return {x: box.x + box.width / 2, y: box.y + box.height / 2, box};
}

async function pan(page: Page) {
  const {x, y} = await canvasCenter(page);
  await page.mouse.move(x, y);
  await page.mouse.down({button: 'middle'});
  for (let i = 1; i <= 90; i++) {
    await page.mouse.move(x + Math.sin(i / 8) * 200, y + Math.cos(i / 10) * 120);
  }
  await page.mouse.up({button: 'middle'});
}

async function zoom(page: Page) {
  const {x, y} = await canvasCenter(page);
  await page.mouse.move(x, y);
  // 들어갔다 나오기를 번갈아 해서 확대 상한 · 하한에 닿지 않고 처음 배율로 돌아온다.
  for (let i = 0; i < 60; i++) await page.mouse.wheel(0, i % 2 === 0 ? -120 : 120);
}

/** 화면 가운데 가까운 노드 하나를 이리저리 끈다. 가까이 보면 DOM 노드를, 멀리 보면 캔버스의 노드를 잡는다. */
async function dragNode(page: Page) {
  const at = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="graph-canvas"]')!;
    const rect = canvas.getBoundingClientRect();
    const dom = [...canvas.querySelectorAll<HTMLElement>('[data-node-id]')]
      .map(el => el.getBoundingClientRect())
      .filter(
        r =>
          r.width > 40 &&
          r.left > rect.left &&
          r.right < rect.right &&
          r.top > rect.top &&
          r.bottom < rect.bottom
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - rect.x - rect.width / 2, a.y - rect.y - rect.height / 2) -
          Math.hypot(b.x - rect.x - rect.width / 2, b.y - rect.y - rect.height / 2)
      )[0];
    return dom ? {x: dom.x + dom.width / 2, y: dom.y + 8} : null;
  });
  if (!at)
    throw new Error(
      `no node to drag: ${await page.getByTestId('status-bar').textContent()}, ${await page.locator('[data-node-id]').count()}`
    );
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let i = 1; i <= 90; i++) {
    await page.mouse.move(at.x + Math.sin(i / 8) * 160, at.y + Math.cos(i / 10) * 100);
  }
  await page.mouse.up();
}

// 흔한 노트북 화면 크기.
test.use({viewport: {width: 1600, height: 1000}});

test('stays within the frame budget on 5,000 nodes and 6,000 wires', async ({
  page,
  browser,
}) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  // 느린 기계 흉내: `PERF_CPU_SLOWDOWN=4 npm run perf` 는 CPU 를 4 배 느리게 한다.
  const slowdown = Number(process.env.PERF_CPU_SLOWDOWN ?? 1);
  if (slowdown > 1) await cdp.send('Emulation.setCPUThrottlingRate', {rate: slowdown});
  const doc = generateLargeDocument();
  const buffer = Buffer.from(JSON.stringify(doc));
  notes['브라우저'] = `Chromium ${browser.version()}(헤드리스), CPU 감속 ${slowdown}배`;
  notes['문서 크기'] = `${(buffer.length / 1024 / 1024).toFixed(2)} MiB`;

  await page.goto('/');
  const opened = Date.now();
  await page.getByTestId('file-input').setInputFiles({
    name: 'large.graph.json',
    mimeType: 'application/json',
    buffer,
  });
  const status = page.getByTestId('status-bar');
  await expect(status).toContainText('노드 5000', {timeout: 60_000});
  await page.evaluate(
    () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
  notes['문서 열기'] = `${Date.now() - opened} ms`;
  notes['열린 뒤 JS 힙'] =
    `${((await metric(cdp, 'JSHeapUsedSize')) / 1024 / 1024).toFixed(0)} MiB`;
  notes['열린 뒤 DOM 노드'] = `${await metric(cdp, 'Nodes')}`;

  // 자동 정렬: 아직 고친 것이 없으므로 "내보내지 않은 변경" 이 켜지면 정렬한 문서가 나온 것이다. 재고 나서 되돌린다.
  const dirty = page.getByTestId('dirty-indicator');
  await expect(dirty).toHaveText('변경 없음');
  const layout = Date.now();
  await page.getByRole('button', {name: '자동 정렬'}).click();
  await expect(dirty).toHaveText('내보내지 않은 변경', {timeout: 60_000});
  await page.evaluate(
    () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
  notes['자동 정렬(누르고 그려질 때까지)'] = `${Date.now() - layout} ms`;
  const corner = await canvasCenter(page);
  await page.mouse.click(corner.box.x + 4, corner.box.y + 4);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Home');

  // 처음에는 전체가 보이게 맞춘다(멀리 보기: 캔버스가 모든 노드 · 연결선을 그린다).
  await measure(page, browser, '멀리: 팬', () => pan(page));
  await measure(page, browser, '멀리: 줌', () => zoom(page));

  // 가까이 보기: DOM 노드를 함께 그린다. 전체를 보인 뒤 가운데로 다가가고, 화면에 노드가 적으면 노드가 들어올 때까지
  // 옮긴다.
  const {x, y, box} = await canvasCenter(page);
  await page.mouse.click(box.x + 4, box.y + 4);
  await page.keyboard.press('Home');
  await page.mouse.move(x, y);
  const read = async (pattern: RegExp) =>
    Number((await status.textContent())?.match(pattern)?.[1] ?? 0);
  // DOM 노드를 그리는 가장 먼 배율(60%) 가까이에서 잰다. 화면에 노드가 가장 많다.
  while ((await read(/확대 (\d+)%/)) < 66) await page.mouse.wheel(0, -30);
  for (let i = 0; (await read(/화면 안 (\d+)/)) < 30; i++) {
    if (i >= 40) throw new Error('no node in view');
    await page.mouse.move(x, y);
    await page.mouse.down({button: 'middle'});
    await page.mouse.move(x - 250, y - 150 * Math.sign(Math.sin(i)), {steps: 4});
    await page.mouse.up({button: 'middle'});
  }
  await expect(
    page.locator('[data-testid="graph-canvas"] [data-node-id]').first()
  ).toBeVisible();
  notes['가까이 볼 때'] = (await status.textContent()) ?? '';
  await measure(page, browser, '가까이: 팬', () => pan(page));
  await measure(page, browser, '가까이: 줌', () => zoom(page));
  await measure(page, browser, '가까이: 노드 끌기', () => dragNode(page));

  notes['끝난 뒤 JS 힙'] =
    `${((await metric(cdp, 'JSHeapUsedSize')) / 1024 / 1024).toFixed(0)} MiB`;

  console.log(
    [
      '',
      ...samples.map(
        s =>
          `${s.name.padEnd(14)} ${s.average.toFixed(1).padStart(5)} ms/frame (${s.frames} frames)`
      ),
      ...Object.entries(notes).map(([k, v]) => `${k}: ${v}`),
    ].join('\n')
  );
  for (const sample of samples) {
    expect(sample.average, sample.name).toBeLessThanOrEqual(FRAME_BUDGET_MS);
  }
});
