import {defineConfig} from '@playwright/test';

import base from './playwright.config';

/**
 * 성능 시험(docs/guides/canvas.md). 기본 E2E 와 같은 서버(dist/ 를 wrangler pages dev 로)를 띄우되 시험 폴더가 다르고
 * 하나씩 돈다. 기계에 따라 수치가 다르므로 `./check-all.sh` 에는 들지 않고 `npm run perf` 로 따로 돈다.
 */
export default defineConfig({
  ...base,
  testDir: './perf-tests',
  testMatch: '**/*.perf.ts',
  // 시험이 `@/…` 를 쓰는 큰 견본 생성기(src/editor/large-sample.ts)를 가져온다.
  tsconfig: './tsconfig.node.json',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: 'list',
  // 추적 기록(스냅숏)은 주 스레드 시간에 들어가므로 끈다.
  use: {...base.use, trace: 'off'},
});
