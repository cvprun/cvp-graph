/**
 * 그래프 패키지의 브라우저 스모크(`scripts/pack-check.mjs` 가 tarball 스모크 뒤에 부른다, docs/guides/publishing.md).
 *
 * 소비자처럼 tarball 을 설치한 폴더에서 `@cvprun/graph` 의 `layoutGraph`(자동 정렬)를 부르는 페이지를 `vite build`
 * 하고, 데모 앱과 같은 CSP(`public/_headers`)로 띄워 헤드리스 Chromium 에서 아래를 본다.
 *
 * - 자동 정렬이 노드마다 위치를 연결 순서대로 돌려준다
 * - 응답 오류(4xx · 5xx) · 콘솔 오류 · 페이지 오류 · CSP 위반이 0 이다
 */
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {chromium} from '@playwright/test';
import react from '@vitejs/plugin-react';
import {build, preview} from 'vite';

import {packageInfo} from './package-info.mjs';

/** `public/_headers` 의 `/*` 절에서 CSP 를 읽는다. */
function demoCsp(root) {
  const line = readFileSync(join(root, 'public/_headers'), 'utf8')
    .split('\n')
    .find(l => l.trim().startsWith('Content-Security-Policy:'));
  if (!line) throw new Error('public/_headers 에 CSP 가 없다');
  return line.trim().slice('Content-Security-Policy:'.length).trim();
}

const PAGE = `
import {layoutGraph} from '@cvprun/graph';

// CSP 위반을 모은다.
const violations = [];
document.addEventListener('securitypolicyviolation', event => {
  violations.push(event.violatedDirective + ' ' + event.blockedURI);
});

async function run() {
  const nodes = [{id: 'a'}, {id: 'b', width: 220, height: 120}, {id: 'c'}];
  const edges = [
    {id: 'ab', source: 'a', target: 'b'},
    {id: 'bc', source: 'b', target: 'c'},
  ];
  const positions = await layoutGraph(nodes, edges);
  return {
    positions: positions.length,
    ordered: positions.find(p => p.id === 'a').position.x < positions.find(p => p.id === 'c').position.x,
    violations,
  };
}

run().then(
  result => (window.__smoke = result),
  error => (window.__smoke = {error: String((error && error.stack) || error)})
);
`;

/** @param {{root: string, smoke: string}} options */
export default async function browserSmoke({root, smoke}) {
  // 이 저장소가 쓰기로 한 포트만 쓴다(E2E 의 preview 포트. pack 단계는 E2E 와 함께 돌지 않는다).
  const {previewPort} = packageInfo(root);
  const dir = join(smoke, 'browser');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'main.js'), PAGE);
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html><body><script type="module" src="/main.js"></script></body></html>\n'
  );

  await build({
    root: dir,
    configFile: false,
    logLevel: 'warn',
    // 소비자처럼 React 플러그인을 켠다(의존성의 "use client" 지시문을 처리한다).
    plugins: [react()],
    build: {
      // 이 빌드는 동작만 본다(소비자 조각 크기는 앞의 스모크가 본다).
      chunkSizeWarningLimit: 4096,
    },
  });

  const server = await preview({
    root: dir,
    configFile: false,
    logLevel: 'warn',
    preview: {
      port: previewPort,
      strictPort: true,
      headers: {'Content-Security-Policy': demoCsp(root)},
    },
  });
  const browser = await chromium.launch();
  const problems = [];
  try {
    const page = await browser.newPage();
    page.on(
      'console',
      m => m.type() === 'error' && problems.push(`console: ${m.text()}`)
    );
    page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
    page.on(
      'response',
      r => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`)
    );
    await page.goto(`http://localhost:${previewPort}/`);
    const done = await page
      .waitForFunction(() => '__smoke' in globalThis, null, {timeout: 30_000})
      .then(() => true)
      .catch(() => false);
    const result = done ? await page.evaluate(() => globalThis.__smoke) : null;
    console.log('브라우저 스모크:', JSON.stringify(result));
    if (!result) problems.push('30초 안에 끝나지 않았다');
    else if (result.error) problems.push(result.error);
    else {
      if (result.positions !== 3) problems.push('자동 정렬이 위치를 돌려주지 않았다');
      if (!result.ordered) problems.push('자동 정렬의 순서가 연결과 맞지 않는다');
      if (result.violations.length > 0)
        problems.push(`CSP 위반: ${result.violations.join(', ')}`);
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
  if (problems.length > 0) {
    throw new Error(`브라우저 스모크 실패:\n${problems.join('\n')}`);
  }
}
