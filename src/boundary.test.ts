import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';

import {describe, expect, it} from 'vitest';

/**
 * 라이브러리(src/)와 데모 앱(demo/)의 경계 시험(docs/guides/demo-app.md). 그리고 엔진 · 작업자 · 코드 내보내기 진입점(`src/engine.ts` · `src/worker.ts` · `src/codegen.ts`)이 React ·
 * DOM 없이 도는지 본다(docs/guides/api.md 의 "진입점"). ESLint 의 `no-restricted-imports`
 * 는 `import` 선언만 본다. 동적 `import('…')` · 타입의 `import('…')` · `new URL('…')` · `vi.mock('…')` 의
 * 경로는 이 시험이 소스 글자를 읽어 같은 규칙으로 본다.
 */

const REPO_DIR = join(__dirname, '..');
const PKG = JSON.parse(readFileSync(join(REPO_DIR, 'package.json'), 'utf8')) as {
  name: string;
  exports: Record<string, unknown>;
};

/** 데모가 가져와도 되는 패키지 경로: exports 의 JS 진입점과 CSS. */
const PUBLIC_SPECIFIERS = new Set(
  Object.keys(PKG.exports)
    .filter(key => key !== './package.json')
    .map(key => (key === '.' ? PKG.name : `${PKG.name}/${key.slice(2)}`))
);

/** 소스에서 주석을 지운다. 문자열 · 템플릿 문자열 안의 `//` · `/*` 는 그대로 둔다. */
function stripComments(source: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\') {
        out += next ?? '';
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      i = end === -1 ? source.length : end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const block = source.slice(i, end === -1 ? source.length : end + 2);
      // 줄 번호가 어긋나지 않게 줄바꿈은 남긴다.
      out += block.replace(/[^\n]/g, '');
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
    }
    out += ch;
    i += 1;
  }
  return out;
}

interface ImportSpecifier {
  path: string;
  line: number;
}

const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g,
  /\bnew\s+URL\s*\(\s*['"`]([^'"`]+)['"`]/g,
  /\bvi\s*\.\s*(?:mock|doMock|unmock|importActual|importMock)\s*\(\s*['"`]([^'"`]+)['"`]/g,
];

/** 소스가 가리키는 모듈 경로를 모두 뽑는다(주석 안의 글자는 무시). */
function importSpecifiers(source: string): ImportSpecifier[] {
  const code = stripComments(source);
  const found: ImportSpecifier[] = [];
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of code.matchAll(pattern)) {
      const index = match.index ?? 0;
      found.push({
        path: match[1],
        line: code.slice(0, index).split('\n').length,
      });
    }
  }
  return found.sort((a, b) => a.line - b.line || a.path.localeCompare(b.path));
}

/** 라이브러리 안의 파일이 가져와서는 안 되는 경로인가. */
function violatesLibrary(path: string): boolean {
  return (
    path.startsWith('~/') ||
    path.startsWith('./') ||
    path.startsWith('../') ||
    path === PKG.name ||
    path.startsWith(`${PKG.name}/`)
  );
}

/** 데모 앱 안의 파일이 가져와서는 안 되는 경로인가. */
function violatesDemo(path: string): boolean {
  if (path.startsWith('@/') || path.startsWith('./') || path.startsWith('../')) {
    return true;
  }
  if (path === PKG.name || path.startsWith(`${PKG.name}/`)) {
    return !PUBLIC_SPECIFIERS.has(path);
  }
  return false;
}

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

function violations(files: string[], test: (path: string) => boolean): string[] {
  const out: string[] = [];
  for (const file of files) {
    for (const spec of importSpecifiers(readFileSync(file, 'utf8'))) {
      if (test(spec.path)) {
        out.push(`${relative(REPO_DIR, file)}:${spec.line} ${spec.path}`);
      }
    }
  }
  return out;
}

describe('importSpecifiers', () => {
  it('collects static, side-effect, dynamic, type, URL and mock specifiers', () => {
    const source = [
      "import {a} from '@/lib/a';",
      "import '@/index.css';",
      "const b = await import('@/lib/b');",
      "type C = import('@/types/c').C;",
      "new Worker(new URL('@/lib/d.ts', import.meta.url));",
      "vi.mock('@/hooks/e', () => ({}));",
      "const f = await vi.importActual('@/lib/f');",
      "export {g} from './g';",
    ].join('\n');
    expect(importSpecifiers(source)).toEqual([
      {path: '@/lib/a', line: 1},
      {path: '@/index.css', line: 2},
      {path: '@/lib/b', line: 3},
      {path: '@/types/c', line: 4},
      {path: '@/lib/d.ts', line: 5},
      {path: '@/hooks/e', line: 6},
      {path: '@/lib/f', line: 7},
      {path: './g', line: 8},
    ]);
  });

  it('ignores text inside comments but keeps strings that contain comment markers', () => {
    const source = [
      "// import {x} from '@/lib/x';",
      "/* vi.mock('@/hooks/y') */",
      "const url = 'https://example.com/a'; import {z} from '@/lib/z';",
    ].join('\n');
    expect(importSpecifiers(source)).toEqual([{path: '@/lib/z', line: 3}]);
  });
});

describe('boundary rules', () => {
  it('lets the library import only src/ and npm packages', () => {
    expect(violatesLibrary('@/lib/a')).toBe(false);
    expect(violatesLibrary('react')).toBe(false);
    expect(violatesLibrary('~/host/store')).toBe(true);
    expect(violatesLibrary('./a')).toBe(true);
    expect(violatesLibrary('../a')).toBe(true);
    expect(violatesLibrary(PKG.name)).toBe(true);
  });

  it('lets the demo import only demo/, the public entries and npm packages', () => {
    expect(violatesDemo('~/host/store')).toBe(false);
    expect(violatesDemo(PKG.name)).toBe(false);
    expect(violatesDemo(`${PKG.name}/style.css`)).toBe(false);
    expect(violatesDemo('react')).toBe(false);
    expect(violatesDemo(`${PKG.name}/lib/internal`)).toBe(true);
    expect(violatesDemo('@/lib/a')).toBe(true);
    expect(violatesDemo('./a')).toBe(true);
  });
});

describe('repository boundaries', () => {
  it('the library imports only src/ and npm packages', () => {
    // 이 파일은 시험용 글자(`'./g'` 등)를 담고 있어 뺀다.
    const files = sourceFiles(join(REPO_DIR, 'src')).filter(
      file => file !== join(REPO_DIR, 'src', 'boundary.test.ts')
    );
    expect(violations(files, violatesLibrary)).toEqual([]);
  });

  it('the demo app imports only demo/, the public entries and npm packages', () => {
    const files = [
      ...sourceFiles(join(REPO_DIR, 'demo')),
      ...sourceFiles(join(REPO_DIR, '.storybook')),
    ];
    expect(violations(files, violatesDemo)).toEqual([]);
  });
});

/** 엔진 진입점이 실행 중에 가져와도 되는 npm 패키지. 타입만 가져오는 것은 세지 않는다. */
const ENGINE_RUNTIME_PACKAGES = new Set(['zod']);

/** 엔진 쪽 모듈이 쓰면 안 되는 브라우저 전역. */
const DOM_GLOBAL = /\b(window|document|localStorage|sessionStorage|navigator)\s*\./;

interface ModuleImport {
  path: string;
  typeOnly: boolean;
}

/** 정적 가져오기 · 다시 내보내기와 동적 `import()` 를 뽑는다. `import type` 과 모두 `type` 인 묶음은 타입 전용이다. */
function moduleImports(source: string): ModuleImport[] {
  const code = stripComments(source);
  const found: ModuleImport[] = [];
  const statement =
    /\b(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g;
  for (const match of code.matchAll(statement)) {
    const [, , typeKeyword, clause, path] = match;
    const braces = /^\{([^}]*)\}$/.exec(clause.trim());
    const names = braces
      ? braces[1]
          .split(',')
          .map(name => name.trim())
          .filter(Boolean)
      : [];
    const allTypes = names.length > 0 && names.every(name => name.startsWith('type '));
    found.push({path, typeOnly: Boolean(typeKeyword) || allTypes});
  }
  for (const match of code.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)) {
    found.push({path: match[1], typeOnly: false});
  }
  for (const match of code.matchAll(/\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g)) {
    found.push({path: match[1], typeOnly: false});
  }
  return found;
}

/** `@/x` 를 src/ 의 파일로 푼다. */
function resolveLibraryPath(path: string): string | null {
  const base = join(REPO_DIR, 'src', path.slice(2));
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

/** 진입점에서 실행 중에 닿는 src/ 의 파일과 npm 패키지를 모은다(타입 전용 가져오기는 따라가지 않는다). */
function runtimeReach(entry: string): {files: string[]; packages: string[]} {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) {
      continue;
    }
    files.add(file);
    for (const spec of moduleImports(readFileSync(file, 'utf8'))) {
      if (spec.typeOnly) {
        continue;
      }
      if (spec.path.startsWith('@/')) {
        const resolved = resolveLibraryPath(spec.path);
        if (resolved && /\.tsx?$/.test(resolved)) {
          queue.push(resolved);
        } else {
          packages.add(spec.path);
        }
      } else {
        const parts = spec.path.split('/');
        packages.add(
          spec.path.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
        );
      }
    }
  }
  return {files: [...files].sort(), packages: [...packages].sort()};
}

describe('moduleImports', () => {
  it('tells type-only imports from runtime imports', () => {
    const source = [
      "import type {A} from 'react';",
      "import {type B, type C} from '@xyflow/react';",
      "import {type D, e} from 'zod';",
      "export {f} from '@/lib/f';",
      "export type {G} from '@/lib/g';",
      "const h = await import('@/lib/h');",
    ].join('\n');
    expect(moduleImports(source)).toEqual([
      {path: 'react', typeOnly: true},
      {path: '@xyflow/react', typeOnly: true},
      {path: 'zod', typeOnly: false},
      {path: '@/lib/f', typeOnly: false},
      {path: '@/lib/g', typeOnly: true},
      {path: '@/lib/h', typeOnly: false},
    ]);
  });
});

describe.each(['engine.ts', 'worker.ts', 'codegen.ts'])('entry %s', entry => {
  const reach = runtimeReach(join(REPO_DIR, 'src', entry));

  it('reaches no npm package at runtime but zod', () => {
    expect(reach.packages.filter(name => !ENGINE_RUNTIME_PACKAGES.has(name))).toEqual(
      []
    );
  });

  it('reaches no React component and no DOM global', () => {
    const offenders = reach.files.filter(
      file =>
        file.endsWith('.tsx') ||
        DOM_GLOBAL.test(stripComments(readFileSync(file, 'utf8')))
    );
    expect(offenders.map(file => relative(REPO_DIR, file))).toEqual([]);
  });
});

/**
 * 엔진 쪽 층과 그 층이 가져올 수 있는 src/ 의 폴더(docs/plans/blueprint-editor.md 의 "구조"). eslint.config.js 의
 * `LAYERS` 와 같다. 시험 파일은 빼고, 타입 전용 가져오기도 센다.
 */
const LAYERS: readonly {dir: string; allowed: readonly string[]}[] = [
  {dir: 'core', allowed: ['core']},
  {dir: 'nodes', allowed: ['core', 'nodes']},
  {dir: 'runtime', allowed: ['core', 'runtime']},
  {dir: 'codegen', allowed: ['core', 'codegen']},
];

/** 엔진 쪽 층이 타입으로도 가져오지 않는 패키지. */
const UI_PACKAGES = new Set([
  'react',
  'react-dom',
  'react-i18next',
  'zustand',
  'elkjs',
]);

/** 편집기 층과 그 층이 가져올 수 있는 src/ 의 폴더. eslint.config.js 의 `EDITOR_LAYER` 와 같다. */
const EDITOR_LAYER = {
  dir: 'editor',
  allowed: ['core', 'nodes', 'runtime', 'codegen', 'editor', 'i18n', 'ui'],
};

function packageName(path: string): string {
  const parts = path.split('/');
  return path.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

describe('engine layers', () => {
  for (const {dir, allowed} of LAYERS) {
    it(`src/${dir}/ imports only ${allowed.map(a => `@/${a}`).join(', ')} and no UI package`, () => {
      const files = sourceFiles(join(REPO_DIR, 'src', dir)).filter(
        file => !/\.test\.tsx?$/.test(file)
      );
      expect(files.length).toBeGreaterThan(0);
      const offenders: string[] = [];
      for (const file of files) {
        for (const spec of importSpecifiers(readFileSync(file, 'utf8'))) {
          const bad = spec.path.startsWith('@/')
            ? !allowed.some(
                a => spec.path === `@/${a}` || spec.path.startsWith(`@/${a}/`)
              )
            : UI_PACKAGES.has(packageName(spec.path));
          if (bad)
            offenders.push(`${relative(REPO_DIR, file)}:${spec.line} ${spec.path}`);
        }
      }
      expect(offenders).toEqual([]);
    });
  }
});

describe('editor layer', () => {
  it(`src/editor/ imports only ${EDITOR_LAYER.allowed.map(a => `@/${a}`).join(', ')}`, () => {
    const files = sourceFiles(join(REPO_DIR, 'src', EDITOR_LAYER.dir)).filter(
      file => !/\.test\.tsx?$/.test(file)
    );
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const file of files) {
      for (const spec of importSpecifiers(readFileSync(file, 'utf8'))) {
        if (!spec.path.startsWith('@/')) continue;
        const ok = EDITOR_LAYER.allowed.some(
          a => spec.path === `@/${a}` || spec.path.startsWith(`@/${a}/`)
        );
        if (!ok)
          offenders.push(`${relative(REPO_DIR, file)}:${spec.line} ${spec.path}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no engine layer imports the editor', () => {
    const offenders: string[] = [];
    for (const dir of ['core', 'nodes', 'runtime', 'codegen']) {
      for (const file of sourceFiles(join(REPO_DIR, 'src', dir))) {
        for (const spec of importSpecifiers(readFileSync(file, 'utf8'))) {
          if (spec.path === '@/editor' || spec.path.startsWith('@/editor/'))
            offenders.push(`${relative(REPO_DIR, file)}:${spec.line} ${spec.path}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
