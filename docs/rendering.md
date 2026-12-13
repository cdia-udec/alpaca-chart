# Rendering: SVG or Canvas?

**Decision: SVG everywhere, with automatic path batching for dense marks.** Canvas was evaluated and rejected: batched SVG is faster than Canvas on every size we tested and keeps the properties that matter for a library used by agents.

## What we measured

Scatter plot, two colors, 720 × 420 px, Chromium (Playwright), time from inserting the markup to the second animation frame. Same machine, same data.

| Points | SVG, one `<circle>` per point | Canvas 2D (`arc` + `fill`) | SVG, one `<path>` per color | alpaca-chart (batched SVG, full chart) |
|---|---|---|---|---|
| 1,000 | 32 ms | 29 ms | 22 ms | 26 ms |
| 5,000 | 62 ms | 30 ms | 13 ms | 12 ms |
| 20,000 | 671 ms · 2.9 MB | 100 ms | 37 ms | 38 ms · 2.1 MB |
| 50,000 | 1,468 ms · 7.2 MB | 357 ms | 138 ms | 123 ms · 3.4 MB |

The cost of naive SVG is the DOM: one element per mark. Drawing all circles of one color as arcs inside a single `<path>` removes that cost, and the browser rasterizes one path faster than a script can issue tens of thousands of Canvas calls.

Reproduce it with `node scripts/bench.js` (needs Playwright with Chromium installed).

## Why SVG wins for this library

| Need | SVG | Canvas |
|---|---|---|
| Render on a server, in Node, with zero dependencies | Yes: SVG is a string | Needs a native module (`node-canvas`) or a headless browser |
| An agent can read and check its own output | Yes: titles, labels and values are text | No: a bitmap |
| Accessibility (`aria-label`, `<desc>`, screen readers, text selection) | Built in | Must be rebuilt by hand next to the canvas |
| Crisp at any zoom, print and PDF | Vector | Fixed resolution; must re-render for each pixel ratio |
| Paste into slides, Word, Figma, Markdown, email | Works as a file | Only as an image |
| Theming with CSS, dark mode, hover states | CSS classes | Manual redraw |
| 50,000+ points | Fast with batching (above) | Fast |

Canvas only wins when a chart needs hundreds of thousands of marks redrawn every frame, such as live streaming or animated particle fields. That is outside what a chart for decisions needs, and well past the point where a heatmap or a density plot (`kde`, `hist`) tells the story better than overplotted points.

## How batching works

`dotLayer()` in `src/svg.js` takes the circles a chart wants to draw:

- **Up to 1,500 points:** one `<circle>` each, with its own tooltip and hover state.
- **More than 1,500 points:** circles are grouped by style (color, radius, opacity) and each group becomes one `<path>` of arcs. A transparent `<rect class="pa-near">` carries the coordinates and tooltip text of up to 20,000 points, and the browser layer finds the nearest point within 14 px on hover and rings it.

Scatter, bubble, regplot, residplot, jointplot, strip and swarm use it automatically. No option is needed.

## Other performance choices

- **Text measurement without a DOM.** Width tables calibrated for humanist sans faces let labels be fitted, wrapped and truncated identically in Node and in the browser.
- **Numbers rounded to two decimals** in all coordinates keeps files small.
- **One file for the browser.** `toHTML()` and `dashboard()` inline the library (no dependencies) so interactive pages work offline, from a file, or inside an artifact. They inline only the modules the page uses: its chart types and, for maps, only the geometry it draws. A page with a line chart carries about 190 kB and a dashboard page about 235 kB, instead of the whole library (830 kB, minified at build time; the published package still has no dependencies). Maps add their geometry, the geometry registry and the loader; dashboard pages carry only the code that mounts filters, KPIs and tables, since the layout comes already drawn. Data used by several charts is embedded once, with field names written once.

## Readable by LLMs and crawlers

Search engines index HTML pages, not the inside of an SVG, so a chart does not grow for them by default. What every SVG already carries is enough for an LLM reading it as text: an `aria-label` with the chart's name (the `title`, the `ariaLabel`, or a name generated from the description instead of the bare type `"bar"`) and the `<desc>` with the summary `describe(spec)` returns, both before the CSS and the geometry.

Pages are where indexing happens. `toHTML()` and `dashboard()` put the summary in the HTML as text and the data in the `<head>` as JSON-LD (below). To carry the same block inside a standalone SVG (a file you will hand to a model, say), ask for it with `meta: true`:

```xml
<svg … role="img" aria-label="Biobío leads sales" aria-describedby="pa…-d">
  <title>Biobío leads sales</title>
  <desc id="pa…-d">Bar chart of sales in 2 categories. Highest: Biobío with 1,240.5 (56%)…</desc>
  <metadata class="pa-meta" data-type="application/ld+json">{"@context":"https://schema.org","@type":"Dataset","name":"Biobío leads sales","variableMeasured":["sales"],"distribution":{"@type":"DataDownload","encodingFormat":"text/csv","contentSize":"2 rows","text":"region,sales\nBiobío,1240.5\nÑuble,980"}}</metadata>
  <style>…</style> … geometry …
```

- **`<title>`**: the chart's name. The browser layer (`render()`, `toHTML`, dashboards) removes it when it adds its own tooltip, so the native one never shows on top. Spark lines and rails get none.
- **`<metadata>`**: schema.org `Dataset` as JSON-LD, with the data as CSV in `distribution.text`: only the fields the chart uses, raw values (`1240.5`, not `1.240,5`; dates as ISO), at most 50 rows and 4,000 characters, with `contentSize` saying how many rows there are and how many are included. Link columns (`href`) and `javascript:` values are left out. In the JSON `<`, `>` and `&` are escaped, so no value can close the element, a `<script>` or a CDATA section.

Cost of `meta: true` on the 97 gallery charts: a median of 885 bytes (7.7%) per SVG; on maps, under 1%. The default costs nothing.

| Option | Effect |
|---|---|
| default | the SVG as before, with a named `aria-label`; pages get the summary and JSON-LD |
| `meta: true` | also `<title>` and JSON-LD with up to 50 rows inside the SVG |
| `meta: { rows: 200 }` | the same with more (or fewer) rows; `rows: 0` keeps the JSON-LD without data |
| `meta: { title: false }` | no `<title>` (the name stays in `aria-label`) |
| `meta: false` | nothing: `aria-label` is the type and pages leave the chart out of their JSON-LD; `configure({ meta: false })` for every chart |
| `bare: true` | nothing added: the lean mark for table cells stays `aria-hidden` |

`toHTML()` pages always put it in the `<head>`: `<title>` (the `title` option, else the first chart's name), `<meta name="description">` and one `<script type="application/ld+json">` with every chart's `Dataset` (in `@graph` when there are several). Each figure gets a `<figcaption>` with its description: real HTML text, visually hidden, that crawlers and LLMs read. `dashboard()` does the same, with the shared rows once.
