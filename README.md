# Web CSV Viewer

**[Open the live app →](https://adrianscheit.github.io/web-csv-viewer/)**

A small static web app for inspecting large numeric CSV files directly in the
browser. Everything happens locally in the browser tab: no uploads, no cookies,
no tracking.

## Features

- **Sources:** open a local file, drag & drop it anywhere on the page, or load
  the bundled `sample.csv` with the **Sample data** button. No remote/arbitrary
  URL fetching: everything is either a local file you pick or the same-origin
  sample shipped with the page.
- **One canvas, stacked panels:** a normalized summary panel plus one panel per
  varying column, all sharing one x-axis.
- **Hover inspection:** move the pointer over the chart to see a crosshair and
  a tooltip with the domain value (timestamp / x value) and every column's value
  at the nearest data row. Matching points are highlighted in each panel.
- **Explore:** scroll to zoom around the cursor, drag to pan, double-click to
  reset the view.
- **Automatic analysis:** min / max / average per column; constant columns and
  columns without numeric data are listed separately.
- **Fast on big files:** column-major `Float64Array` storage and a streaming
  style parser; a 70 MB CSV parses in about 0.4 s. Dense series are drawn as a
  per-pixel min/max envelope, so rendering stays quick with millions of rows.
- **Minimal UI:** plain HTML/CSS, system fonts, light and dark theme via
  `prefers-color-scheme`, no frameworks and no runtime dependencies.

## CSV format

- UTF-8 / ASCII text with optional BOM.
- Comma as field separator, `\n` or `\r\n` as line separator; blank lines are ignored.
- The first non-empty line is the header (column titles).
- The first column is the **domain** (x-axis / timestamp); every other column is
  a series drawn against it.
- Fields are numbers with a dot as decimal separator (`1.5`, `-2`, `1e-3`);
  surrounding whitespace, quotes and simple quoted values are accepted.
- Empty, missing or non-numeric fields are treated as missing values and create
  gaps in the plot.
- Domain values should normally be ascending. Non-monotonic domains still plot;
  hover reports the row closest to the cursor in pixel space.
- Rows with fewer fields than the header are padded with missing values; extra
  fields are ignored. Commas or newlines inside quoted fields are not supported.

## Local development

Requirements: [Bun](https://bun.sh) (no Node.js, webpack or http-server needed).

```sh
bun install
bun run dev      # builds, serves pages/ at http://localhost:3000, rebuilds on src/ changes
```

| Script             | What it does                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `bun run dev`      | Dev build + static server on port 3000 (`PORT=…` to change) + watch |
| `bun run build`    | Minified production bundle into `pages/` (`main.js`, `main.css`)    |
| `bun run serve`    | Serve the already built `pages/` directory without rebuilding       |
| `bun run check`    | TypeScript type check (`tsc --noEmit`)                              |
| `bun run test`     | Unit tests (`bun test`)                                             |
| `bun run gen`      | Regenerate `pages/sample.csv` (sin/cos sample, 4000 rows)           |
| `bun run fixtures` | Regenerate edge-case CSV files in `fixtures/`                       |
| `bun run bench`    | Benchmark parser + stats on synthetic data (10k / 100k / 1M rows)   |
| `bun run big`      | Generate a large synthetic CSV in `tmp/big.csv` (1M rows, ~70 MB)   |

`bun scripts/big-data.ts [rows] [output]` accepts a custom row count and output
path, e.g. `bun scripts/big-data.ts 250000 tmp/medium.csv`. The generated
`fixtures/*.csv` files (constant columns, empty columns, missing values,
non-monotonic/flat domains, CRLF+BOM, many columns, invalid single column) are
handy for manual checks via the file picker and are kept in sync with the
generator by the test suite.

### Tests

`bun run test` covers the dependency-free logic without needing a browser:

- `src/csv.test.ts` — parser edge cases plus a randomized comparison against a
  naive reference parser (line endings, BOM, quotes, missing fields, …).
- `src/dataset.test.ts` — column statistics, constant/empty/plottable
  classification, palette cycling.
- `src/util.test.ts` — number/byte formatting and nice axis ticks.
- `src/view.test.ts` — pure view math extracted for testing: zoom/pan clamping,
  hover lookup table and the dense-data min/max envelope.
- `scripts/*.test.ts` — synthetic data generator, sample generator (also checks
  `pages/sample.csv` is current) and fixtures.

Deployment is automatic: pushes to `main` run
`.github/workflows/pipeline.yml`, which typechecks, tests, builds and publishes
`pages/` to GitHub Pages with Bun.

## Architecture

```
src/csv.ts       fast CSV parser → column-major Float64Array
src/dataset.ts   Column / Dataset models and statistics
src/util.ts      number/byte formatting, nice axis ticks
src/view.ts      pure view math: zoom/pan clamping, hover lookup, min/max envelope
src/chart.ts     single-canvas chart, zoom/pan, hover overlay and tooltip
src/dom.ts       page element access, status line, metadata and constant chips
src/main.ts      wiring: file input, drag & drop, sample loader, loading pipeline
src/style.css    minimal light/dark styles
serve.ts         Bun dev static server with optional rebuild watcher
scripts/         helper scripts: sample/synthetic/big data, fixtures, benchmark
fixtures/        generated edge-case CSV files for manual checks and tests
```

### Why one canvas and not WebGL2?

- A single 2D canvas keeps the whole chart in one coordinate space: panels are
  vertically stacked with a shared x-axis, one resize/redraw path, one pointer
  handler and one tooltip.
- The chart is drawn **once** per resize/zoom/pan into an offscreen bitmap
  cache. Hovering only blits that bitmap (`drawImage`) and draws a crosshair,
  markers and the HTML tooltip, so pointer movement stays cheap even for tall
  multi-panel charts.
- For dense data the renderer collapses each pixel column to its min/max value,
  which reduces millions of segments to one vertical span per pixel.
- WebGL2 would add shader plumbing, text layout work (panels titles, stats,
  tick labels still need 2D canvas or a font atlas), context-loss handling and
  buffer management, while 2D canvas is already GPU-accelerated and the heavy
  path is cached. It is not worth the complexity for this workload.

## Security

- **No remote data fetching.** The app only reads local files you pick/drop and
  the bundled, same-origin `sample.csv`. The former `?fetch=<url>` query
  parameter (which silently fetched an arbitrary, link-controlled URL on page
  load) and the "Load URL" form were removed: a crafted link could make the
  browser send requests to arbitrary hosts (intranet probing, CORS reads,
  client-side DoS), and arbitrary remote loads ruled out a strict CSP.
- **Meta security headers** in `pages/index.html`: a strict
  `Content-Security-Policy` (`default-src 'none'`, same-origin scripts/styles
  and `connect-src`, `base-uri 'none'`, `form-action 'none'`,
  `require-trusted-types-for 'script'`) and `referrer` set to `no-referrer`.
- **DOM safety:** CSV-derived text (titles, tooltips, status) is written with
  `textContent` / `createElement` / canvas only — never `innerHTML`, `eval` or
  inline scripts/styles.
- **Limitation:** GitHub Pages serves static files without custom response
  headers, so header-only protections — `frame-ancestors` / `X-Frame-Options`
  (clickjacking), `X-Content-Type-Options: nosniff`, `Permissions-Policy`, COOP
  — cannot be delivered and are ignored in `<meta>`. If you self-host, add them
  at the server.

## Limitations

- Numeric data only; dates/timestamps must be numeric (e.g. epoch seconds).
- No quoted multi-line fields, no custom delimiters or decimal commas.
- Hover resolution is one data row per pixel column; very dense data shows the
  envelope rather than every sample.
- Touch devices support tap/drag panning; pinch zoom and keyboard navigation
  are not implemented.
