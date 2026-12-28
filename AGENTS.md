# AGENTS.md

Guidance for AI coding agents working on this repository.

## Project summary

`web-csv-viewer` is a static, browser-only viewer for large numeric CSV files,
published to GitHub Pages from the `pages/` directory. The first CSV column is
the domain (x-axis, often a timestamp); every other column is plotted as a
series. The app is plain TypeScript + DOM + Canvas 2D with a single CSS file,
no frameworks and **no runtime dependencies**.

Tooling is Bun-only: `bun install`, `bun build` (bundler), `bun serve.ts` (dev
static server), `bun test` (tests). There is no Node.js, webpack, ts-loader or
http-server. TypeScript is the only build-time dependency (plus `@types/bun`).

## Commands

| Command         | Purpose                                                        |
| --------------- | -------------------------------------------------------------- |
| `bun install`   | Install dev dependencies (`typescript`, `@types/bun`)          |
| `bun run dev`   | Build + serve `pages/` on `http://localhost:3000`, rebuild on `src/` changes |
| `bun run build` | Production build (`bun build src/main.ts --outdir pages --minify`) |
| `bun run serve` | Serve `pages/` without rebuilding (`--no-build`)               |
| `bun run check` | TypeScript check with `tsc --noEmit`                           |
| `bun run test`  | Unit tests (`bun test`)                                        |
| `bun run gen`   | Regenerate `pages/sample.csv`                                  |

Before finishing any change run `bun run check`, `bun run test` and
`bun run build`. For UI changes, also load `http://localhost:3000/?fetch=sample.csv`
in a browser and verify hover, zoom, pan and dark mode.

## Repository layout

- `src/csv.ts` — parser: `parseCsv(text)` → `{ titles, columns: Float64Array[], rowCount }`.
- `src/dataset.ts` — `Column` / `Dataset` models, stats (min/max/sum/count), palette, classification into `plottable` / `constants` / `empty`.
- `src/util.ts` — `formatNumber`, `formatBytes`, `niceTicks`, `clamp`, `nextFrame`.
- `src/chart.ts` — `ChartView`: single canvas with stacked panels, shared x-axis, bitmap cache, hover crosshair + tooltip, wheel zoom, drag pan, double-click reset.
- `src/dom.ts` — page element lookup, status line, metadata and constant chips.
- `src/main.ts` — bootstrap: file picker, drag & drop, URL fetch (`?fetch=`), parse → validate → render pipeline.
- `src/style.css` — all styles (CSS custom properties, light/dark via `prefers-color-scheme`).
- `pages/index.html` — static page shell (loads `main.js` as an ES module and `main.css`).
- `serve.ts` — Bun static server for `pages/` with `--watch` rebuild and `--no-build`.
- `generate-sample-data.ts` — prints the sin/cos sample CSV.
- `src/csv.test.ts` — Bun tests for parser and dataset classification.
- `.github/workflows/pipeline.yml` — Bun setup, typecheck, test, build, deploy to Pages.

## Conventions

- TypeScript strict mode, `verbatimModuleSyntax`, bundler resolution, `noEmit`.
  Use `import type` for type-only imports.
- 2-space indentation, double quotes, semicolons, explicit return types on
  exported functions and class methods.
- Browser code targets `ES2022` + DOM; never import Node built-ins in `src/`.
- No runtime dependencies. Ask before adding any library; prefer small local
  helpers. Dev dependencies stay limited to TypeScript and Bun types unless
  there is a strong reason.
- Keep CSS minimal: one stylesheet, CSS variables in `:root`, dark theme via
  `@media (prefers-color-scheme: dark)`. Do not introduce CSS frameworks.
- Build output goes to `pages/` and is git-ignored (`main.js`, `main.css`);
  `pages/index.html` and `pages/sample.csv` are committed.
- Do not use `innerHTML` with CSV-derived data (column titles) — build DOM with
  `textContent` / `createElement` to avoid injection.
- Keep comments short and reserved for non-obvious intent (e.g. the decimation
  and boundary-clamping logic in `src/chart.ts`).

## Data rules

- Column-major `Float64Array` storage; never create per-row objects or split the
  whole file into strings/arrays.
- Missing or non-finite values (`NaN`, `±Infinity`, empty fields) are skipped in
  stats and rendering, and shown as `–` in the tooltip.
- First non-empty line is the header; first column is the domain. Validation in
  `src/main.ts` requires ≥2 columns, ≥2 rows and a domain with numeric data.
- Columns are classified as `plottable` (has data and varies), `constants`
  (single value) or `empty` (no numeric data). Constant/empty columns are listed
  in `#meta` instead of being plotted.

## Performance rules

- `ChartView` renders the static chart into an offscreen `cache` canvas; hover
  only blits the cache and draws the crosshair/markers (`drawOverlay`). Do not
  move full chart rendering into pointer handlers.
- Per-render passes must stay `O(rows)`: `buildLookup` maps each pixel column to
  the nearest row (used by `findNearestRow` for `O(1)`-ish hover), and dense
  series (`rowCount > width * 2`) are drawn as per-pixel min/max envelopes.
- Reuse scratch typed arrays (`nearestRow`, `bestDistance`, `bucketMinY`,
  `bucketMaxY`); avoid per-frame allocations in hot loops.
- Zoom/pan re-renders are coalesced with `requestAnimationFrame`
  (`scheduleRender`); overlays with `scheduleOverlay`.
- Canvas backing height is capped (`MAX_BACKING_HEIGHT`) and panel height is
  scaled down (`PANEL_BUDGET_HEIGHT`) when there are many columns.
- There is no WebGL2 path by design; see README "Why one canvas and not WebGL2?".

## Verification checklist

- `bun run check` — no TypeScript errors.
- `bun run test` — parser/dataset tests pass.
- `bun run build` — `pages/main.js` and `pages/main.css` emitted.
- `bun run dev` + `?fetch=sample.csv`: hover tooltip shows domain value and all
  series values, crosshair + dots align, scroll zoom / drag pan / double-click
  reset work, dark mode and narrow viewport look correct.
- Test edge cases when touching parsing/rendering: constant columns, empty
  columns, missing values (gaps), BOM/CRLF, single-column error, flat domain,
  non-monotonic domain, and a large file (e.g. 200k rows) for envelope mode.

