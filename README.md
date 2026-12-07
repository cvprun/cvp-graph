# cvp-graph

[한국어](README.ko.md)

A Blueprint-style visual programming graph editor and engine for React, published as
[`@cvprun/graph`](https://www.npmjs.com/package/@cvprun/graph), and a server-less demo app built on
it. Draw a graph, run it in your browser and export it as JSON. Files never leave your device.

> Work in progress. The editor and the engine are being moved in from graph.cvp.run.

## Scripts

| Script                  | What it does                                                   |
| ----------------------- | -------------------------------------------------------------- |
| `npm run dev`           | Demo app dev server (port 48942)                               |
| `npm run build`         | Type check and build the demo app (`dist/`)                    |
| `npm run build:lib`     | Build the library (`dist-lib/`: ESM, type declarations, CSS)   |
| `npm run preview`       | Serve `dist/` with `wrangler pages dev` (same headers as prod) |
| `npm test`              | Unit tests (Vitest)                                            |
| `npm run e2e`           | E2E tests against `dist/` (Playwright, Chromium)               |
| `npm run pack:check`    | Build the library and check the npm package                    |
| `npm run storybook:dev` | Storybook of the library parts (port 6032)                     |
| `./check-all.sh`        | All of the above, in CI order                                  |

The `./node`, `./npm` and `./npx` wrappers install the pinned Node.js version (`.node-version`)
inside the repository on first use.

## License

[MIT](LICENSE).
