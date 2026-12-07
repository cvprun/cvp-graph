import react from '@vitejs/plugin-react';
import {defineConfig, type Plugin} from 'vite';

import {isExternal, packageAliases, packageInfo} from './scripts/package-info.mjs';

const ROOT = import.meta.dirname;
const {entries, externals} = packageInfo(ROOT);

const ELK_WORKER = 'elkjs/lib/elk-worker.min.js?worker';

/**
 * 자동 정렬(elkjs)의 워커를 라이브러리 JS 안에 묶는다(`?worker&inline`, docs/guides/publishing.md 의 "워커").
 * `?worker` 는 Vite 만 아는 가져오기라 결과물에 남으면 다른 번들러의 소비자가 풀지 못하고, 따로 낸 워커 파일은
 * 소비자의 번들러가 옮기지 않는다. 데모 앱 빌드는 이 플러그인을 쓰지 않아 워커가 따로 나온다.
 */
function inlineWorkers(): Plugin {
  return {
    name: 'cvp-inline-workers',
    enforce: 'pre',
    transform(code, id) {
      if (!/[\\/]src[\\/]lib[\\/]layout\.ts$/.test(id)) return null;
      if (!code.includes(`'${ELK_WORKER}'`))
        throw new Error(`${id}: 워커를 찾지 못했다`);
      return {
        code: code.replace(`'${ELK_WORKER}'`, `'${ELK_WORKER}&inline'`),
        map: null,
      };
    },
  };
}

const WORKER_MAP = /^assets\/elk-worker[\w.-]*\.js\.map$/;
const WORKER_MAP_COMMENT = /\/\/# sourceMappingURL=elk-worker[\w.-]*\.js\.map/g;

/**
 * 인라인 워커의 소스 맵을 버린다. 워커는 elkjs 가 이미 줄여 낸 파일이라 그 맵(약 4.5 MB)은 쓸모가 없고, 워커가
 * `blob:` 주소에서 돌아 맵을 가리키는 주석도 닿지 않는다.
 */
function dropWorkerSourceMap(): Plugin {
  return {
    name: 'cvp-drop-worker-source-map',
    renderChunk(code) {
      if (!code.includes('sourceMappingURL=elk-worker')) return null;
      return {code: code.replace(WORKER_MAP_COMMENT, ''), map: null};
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        for (const name of Object.keys(bundle)) {
          if (WORKER_MAP.test(name)) delete bundle[name];
        }
      },
    },
  };
}

/**
 * npm 라이브러리(src/)의 JS 빌드. 결과는 dist-lib/ 이고 scripts/build-lib.mjs 가 CSS · 타입 선언을 더한다.
 * dependencies · peerDependencies 는 묶지 않는다(소비자의 번들러가 하나로 모은다). 인라인 워커(`?worker`)만은
 * elkjs 의 워커 파일을 품어야 하므로 묶는다.
 */
export default defineConfig({
  plugins: [inlineWorkers(), dropWorkerSourceMap(), react()],
  resolve: {alias: packageAliases(ROOT)},
  // 인라인 워커는 `blob:` 주소에서 돈다. 상대 경로의 조각을 읽을 수 없으므로 워커 하나를 한 파일로 묶는다.
  worker: {
    format: 'es',
    rolldownOptions: {output: {codeSplitting: false, minify: true}},
  },
  build: {
    outDir: 'dist-lib',
    emptyOutDir: false,
    copyPublicDir: false,
    sourcemap: true,
    minify: false,
    target: 'es2022',
    lib: {entry: entries, formats: ['es']},
    rolldownOptions: {
      external: id => !id.includes('?worker') && isExternal(id, externals),
      output: {chunkFileNames: 'chunks/[name]-[hash].js'},
    },
  },
});
