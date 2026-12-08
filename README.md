# cvp-graph

[한국어](README.ko.md)

A Blueprint-style visual programming graph editor and engine for React, published as
[`@cvprun/graph`](https://www.npmjs.com/package/@cvprun/graph), and a server-less demo app built on
it. Draw a graph, run it in your browser and export it as JSON. Files never leave your device.

- **Editor**: node palette with search, canvas with typed pins (exec and data), variables, an
  inspector, undo and redo, copy and paste, comments, reroutes, read-only mode and auto layout
  (a built-in layered layout)
- **Engine**: 100 nodes in events, flow control, variables, math, comparison, logic, strings,
  arrays, objects, functions, casts, debug, HTTP requests and parallel runs. It runs anywhere JavaScript runs and needs only `zod`
- **Document**: a versioned JSON body (`GraphDocumentBody`) with a zod schema, version 1 upgrade and
  an 8 MiB limit

## Install

```sh
npm install @cvprun/graph react react-dom i18next react-i18next
```

```tsx
import {GraphEditor, emptyGraphDocument, graphI18n} from '@cvprun/graph';
import '@cvprun/graph/style.css';

// Register graphI18n.resources under graphI18n.ns in your i18next instance first.
<GraphEditor
  graphKey="my-graph"
  initialDocument={emptyGraphDocument()}
  onDocumentChange={document => save(document)}
/>;
```

Use `@cvprun/graph/engine` to validate or run documents without React, and
`@cvprun/graph/codegen` to turn a document into a standalone JavaScript or Python file. See the guides (in Korean)
for details:

| Guide                                             | Contents                                                    |
| ------------------------------------------------- | ----------------------------------------------------------- |
| [Public API](docs/guides/api.md)                  | Entry points, `GraphEditor` props, strings, CSS, strict CSP |
| [Document format](docs/guides/document-format.md) | `GraphDocumentBody`, limits, adding a node                  |
| [Code export](docs/guides/codegen.md)             | `generateCode`: turn a document into JavaScript or Python   |
| [Demo app](docs/guides/demo-app.md)               | How the demo app is built, samples, chunks, headers         |
| [Publishing](docs/guides/publishing.md)           | Library build, package checks, the inlined layout worker    |
| [Origin](docs/guides/origin.md)                   | Where the code came from and what changed on the way        |

## Demo app

`npm run dev` starts it. Start an empty graph, open a `.graph.json` file or pick one of the four
samples, edit and run it, then export it. Work lives only in the tab's memory.

## Scripts

| Script                  | What it does                                                   |
| ----------------------- | -------------------------------------------------------------- |
| `npm run dev`           | Demo app dev server (port 48942)                               |
| `npm run build`         | Type check and build the demo app (`dist/`)                    |
| `npm run build:lib`     | Build the library (`dist-lib/`: ESM, type declarations, CSS)   |
| `npm run preview`       | Serve `dist/` with `wrangler pages dev` (same headers as prod) |
| `npm test`              | Unit tests (Vitest)                                            |
| `npm run e2e`           | E2E tests against `dist/` (Playwright, Chromium)               |
| `npm run perf`          | Canvas performance test on 5,000 nodes (not part of CI)        |
| `npm run pack:check`    | Build the library and check the npm package                    |
| `npm run storybook:dev` | Storybook of the library parts (port 6032)                     |
| `./check-all.sh`        | All of the above, in CI order                                  |

The `./node`, `./npm` and `./npx` wrappers install the pinned Node.js version (`.node-version`)
inside the repository on first use.

## License

[MIT](LICENSE). The sample graphs in `public/samples/` are
[CC0 1.0](public/samples/LICENSES.md).
