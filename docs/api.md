# API reference

```js
import {
  plot, safePlot, lint, describe, render, toHTML, configure,
  dashboard, safeDashboard, renderDashboard, lintDashboard, planDashboard,
  schema, dashboardSchema, toolDefinition, validatePalette, registerGeo, countWords,
} from 'alpaca-chart';
```

Full types are in [`index.d.ts`](../index.d.ts) and every spec option in [`schema.json`](../schema.json).

## Drawing

### `plot(spec)`

Draws a chart and returns an SVG string. Works in Node, Deno, Bun and the browser. Throws a `PlotError` when the spec cannot be drawn; the error's `hint` says how to fix it.

```js
const svg = plot({ type: 'bar', data, x: 'region', y: 'sales', title: 'Biobío leads with 30%' });
```

The root `<svg>` carries `style="max-width:100%;height:auto;…"` so it shrinks with its container. `inlineSize: false` leaves those two out (width, height and viewBox stay), so a page's CSS sets the size without `!important`.

### `safePlot(spec)`

The version to expose as an agent tool: it never throws.

```js
const { ok, svg, type, description, errors, warnings, suggestions } = safePlot(spec);
```

| Field | Meaning |
|---|---|
| `ok` | `true` when the chart was drawn and `errors` is empty. |
| `svg` | The SVG string, or `null`. With `ok: false` there may still be a drawing: fix the errors before using it. |
| `type` | The resolved chart type (useful when `type` was inferred). |
| `description` | Alt text for the chart. |
| `errors` | Problems that stop the chart: `{ code, message, fix }`. |
| `warnings` | Problems that make the chart misleading or hard to read. |
| `suggestions` | Design improvements, such as a better title or `highlight`. |

### `lint(spec)`

Reviews a spec without drawing it and returns `{ ok, type, errors, warnings, suggestions }`. Messages follow the spec's `locale` (Spanish by default, English with `locale: "en"`); each one carries a `fix` with the change to make.

### `dashboard(spec)` · `safeDashboard(spec)` · `renderDashboard(el, spec)`

A self-contained HTML dashboard with best-practice layout, shared colors, KPIs and filters. `safeDashboard` never throws and returns `{ ok, html, plan, errors, warnings, suggestions }`; a chart that cannot be drawn gives `ok: false` with an error that names it, and still the `html` with the rest; `renderDashboard` draws into an element in the browser; `lintDashboard` reviews; `planDashboard` returns the layout decisions. See [Dashboards](dashboards.md).

### `describe(spec)`

Returns a text description of the chart, such as "Highest: Biobío with 1,240 (30%)…". The same text goes into the SVG's `<desc>` for screen readers.

### `skinCSS(specs)`

The skin rules of `bare` specs drawn with `bare: { skinCSS: false }`, to write once in the page instead of once per SVG: `".pa-skins{--pa-k1:#6e86c8}html.classic .pa-skins{--pa-k1:#0b3f8c}"`. Each variable appears once however many specs share it; empty when only page variables change between skins. See [Light marks](themes.md#light-marks-bare).

### `compact: true` (spec option)

For HTML pages with many inline charts and no alpaca-chart runtime: the same drawing, in a browser, in fewer bytes.

- **skins**: a skin color is a class (`class="f3"`) instead of `fill="#hex" style="fill:var(--pa-s3)"`. The rule `.f3{fill:var(--pa-s3)!important}` takes the place of the inline style, so it still wins over the page's own non-important rules. A presentation attribute an inline style already overrides is dropped (except `none` and `transparent`).
- **root**: no `xmlns`, `font-family="inherit"`, `data-pa-mode/lang/top`, nor the inline size style (moved to `.pa-chart{max-width:100%!important;height:auto!important}`); with no title, the accessible name is the `<desc>` (`aria-labelledby`).
- **tips**: the lines of a chart's tooltips go once on the root (`data-tips`, one per line) and each mark carries their base-36 indices (`data-t="0 4 a"`), only when that is smaller and never in a map with views. Read them with `tipOf(el)` from `alpaca-chart/views` (`TIP_SELECTOR` for `closest()`).
- **hoist**: an inheritable attribute (font-size, text-anchor, stroke-width…) that every child of a `<g>` declares moves to the `<g>` (the most repeated value; the rest stay on their child). Never `fill` or `stroke`.
- Line hover columns (`crosshair: false`) go in one `<g class="pa-cols" fill="transparent">`.

`compact: { tips: false }` (or `skins`, `root`, `hoist`) turns one part off. The rules go in each SVG's `<style>`, or once in the page with `baseCSS({ compact: true })` and `baseCSS: false`. Not for a standalone SVG file or an `<img>`.

### `baseCSS({ accent, compact })`

The rules every chart carries in its `<style>` and that are the same in all of them (hover dimming, keyboard focus, map zoom; about 430 bytes), to write once in the page's stylesheet when the charts are drawn with `baseCSS: false`. Unlike `bare`, the chart keeps its `role`, `aria-label` and `<desc>`, and what is its own (skins, views) stays in its `<style>`. `accent` is the colour of the focus outline: any CSS colour or `var(--x)`; `currentColor` by default.

```js
const css = baseCSS({ accent: 'var(--accent)' });   // into site.css, once
plot({ ...spec, baseCSS: false });                    // each chart, without them
```

## In the browser

### `render(target, spec, opts?)`

Draws into an element (a CSS selector or a DOM node) with tooltips, responsive width, time controls when the spec asks for them (`slider: true`), drill-down for treemaps and sunbursts, click-to-focus for networks, collapsible Gantt phases, and legend clicks (shift + click excludes an entry; in treemaps and sunbursts a click zooms to the category).

```js
const chart = alpacaChart.render('#chart', spec);
chart.update({ ...spec, highlight: 'Ñuble' });   // redraw
chart.destroy();                                // remove listeners and markup
```

| Option | Meaning |
|---|---|
| `controls` | `false` hides time controls even when the spec asks for them (`slider: true`). |

The handle exposes `svg` (the current `<svg>` element), `spec` and `view`: what the reader changed since it was drawn, such as the sort, page and search of a table, the period or the zoomed group. `render(el, { ...spec, ...view })` brings that state back.

Charts also read by keyboard and by touch: see [In the browser](charts.md#in-the-browser).

### `attach(root)`

Adds tooltips to a container that already holds an alpaca-chart SVG, for example one rendered on the server.

### `loader(opts?)`

The HTML of the library's loader (a `<div role="status">`, ready for `innerHTML`) for any wait: data that is still loading, a chart about to render. Use it instead of a generic spinner. It respects `prefers-reduced-motion`.

| Option | Meaning |
|---|---|
| `kind` | `"alpaca"` (default: the icon with light running over its facets), `"cantaria"` (the cantaria, a Chilean stag beetle, beating its wings) or `"spinner"` (six triangles, in the text color). |
| `label` | A visible status line under it, in Archivo. Without it, "Cargando…" (or "Loading…" with `locale: "en"`) is there for screen readers only. |
| `size` | Size in px (96, or 16 for the spinner). |
| `color` | Tints the spinner, the beetle's body and the status line. |

`render()` shows it on its own while a map downloads by URL; the spec's `loading: false` turns that off (`loading: "spinner"` or a text picks the kind or the label).

#### Live example

The icon (`kind: "alpaca"`), the beetle (`kind: "cantaria"`) and the spinner on the light ground and in the dark theme. The button shows the loader for 1.5 s and then draws the chart in its place, as a page does once its data arrives. The beetle, the spinner and the status line take the page's text color, so they read in either theme; with `prefers-reduced-motion` they stand still, and screen readers hear the label (`role="status"`). Outside the site, see it in the [examples gallery](https://cdia-udec.github.io/alpaca-chart/examples/#loader).

```js
const el = document.getElementById('chart');
// while the data loads (or { kind: 'spinner' })
el.innerHTML = loader({ label: 'Loading data…', locale: 'en' });
const data = await fetch('/sales.json').then((r) => r.json());
// the chart replaces the loader
render(el, { type: 'bar', data, x: 'region', y: 'sales' });
```

### `toHTML(specs, opts?)`

A self-contained HTML page with one or more interactive charts. Only the library modules the page needs are inlined (its chart types and map geometries), and shared data goes in once.

| Option | Default | Meaning |
|---|---|---|
| `title` | `"Gráficos"` | Page title. |
| `lang` | `"es"` | Page language. |
| `columns` | `1` | Two or more lay charts out in a grid. |

## Configuration

### `configure(options)`

Sets defaults for every later chart; the spec always wins.

```js
configure({ font: 'Poppins', textScale: 1.5, locale: 'en' });
configure();       // returns the current defaults
configure(null);   // clears them
```

It accepts any spec option: `font`, `textScale`, `locale`, `theme`, `palette`, `ramp`, `colorScale`, `legend` and so on. A spec's own `theme` object is merged over the global one.

### `registerTheme(name, theme)`

Registers a named theme (merged over `extends`, `papel` by default) so `theme: name` and `configure({ theme: name })` can use it. See [Themes](themes.md#your-own-theme-everywhere).

```js
registerTheme('acme', { background: '#FFF', text: '#111', categorical: 'tab10', grid: { dash: '2 3' } });
configure({ theme: 'acme' });
```

### `colorScaleNames()` · `resolveColorScale(name)`

All color scale names grouped by kind (`sequential`, `diverging`, `cyclic`, `qualitative`), and the stops of one scale: `{ name, stops, kind }`. `interpolateColor(stops, t)` returns the color at `t ∈ [0, 1]` (OKLab).

### `validatePalette(colors, opts?)`

Checks a custom palette with the same tests the built-in one passes. See [themes](themes.md#validating-a-palette).

```js
validatePalette(['#223C6A', '#E69B0A', '#D21428'], { mode: 'light', surface: '#FFFFFF' });
// → { ok: false, checks: [{ name: 'lightness', status: 'fail', detail: '…' }, …] }
```

### `registerGeo(name, featureCollection, aliases?)`

Registers your own GeoJSON so specs can use `geo: name`. Chile and the world are built in.

## For agents

### `toolDefinition({ name?, flavor?, kind?, compact? })`

Returns a tool definition built from the JSON Schema: `flavor: "anthropic"` (default) gives `{ name, description, input_schema }`, `flavor: "openai"` gives `{ type: "function", function: { … } }`. `kind: "dashboard"` describes a dashboard instead of a chart.

The full definition takes about 109,000 characters. `compact: true` keeps the types and main options in about 9,000: use it when context is short, and let the errors of `safePlot` guide the rest.

```js
import Anthropic from '@anthropic-ai/sdk';
import { safePlot, toolDefinition } from 'alpaca-chart';

const client = new Anthropic();
const res = await client.messages.create({
  model: process.env.ANTHROPIC_MODEL,
  max_tokens: 4096,
  tools: [toolDefinition()],
  messages: [{ role: 'user', content: 'Plot the distribution of service times per clinic: …' }],
});
const call = res.content.find((b) => b.type === 'tool_use');
const { ok, svg, errors } = safePlot(call.input);
// If !ok, send `errors` back as the tool_result: every error carries a `fix`.
```

### `schema`

The JSON Schema of a spec, also published as [`schema.json`](../schema.json) and importable as `alpaca-chart/schema.json`.

## Helpers

| Export | Meaning |
|---|---|
| `TYPES` | Every chart type name. |
| `themes`, `getTheme(t)`, `themeFor(spec)` | Built-in themes and the resolved theme of a spec. |
| `palettes`, `ramps` | Named categorical palettes and sequential/diverging ramps. |
| `timeValues(spec)` | Sorted values of the `time` field. |
| `makeFormat(fmt, locale, values)` | The number formatter a chart would use. |
| `formatNumber(v, decimals, locale)`, `formatCompact(v, locale)` | Locale-aware number formatting. |
| `squarify(items, x, y, w, h)` | The treemap layout algorithm. |
| `bundleSource()` | Node only: the browser build as a string, for inlining. |

## Package entry points

| Import | Contents |
|---|---|
| `alpaca-chart` | Everything above (ES module). |
| `alpaca-chart/core` | `plot()`, `configure()`, themes, skins and every chart type except maps and tables. No bundled geometries, lint, schema or dashboards: for bundlers without tree-shaking. |
| `alpaca-chart/types/<file>` | The base plus one family: `line` (line, area), `bar` (bar, column, count), `scatter`, `treemap`, `sunburst`, `donut`, `dist`, `regplot`, `categorical`, `radar`, `network`, `chord`, `pyramid`, `flowchart`, `gantt`, `wordcloud`, `heatmap`, `corr`, `sankey`, `kpi`, `waterfall`, `ridgeline`, `hexbin`, `calendar`, `subplots`, `choropleth` (also registers `symbolmap`), `pointmap`, `bump`, `waffle`, `dendrogram`, `dotplot`, `dumbbell`, `ribbon`, `alluvial`, `rail`, `spark`. The two map entries bring no geometries: pass your own. Import several to combine them. |
| `alpaca-chart/maps` | The base plus `choropleth`, `symbolmap`, `pointmap` and `registerGeo()`, without the bundled geometries: pass your own GeoJSON/TopoJSON. |
| `alpaca-chart/table` | The base plus `table`. |
| `alpaca-chart/schema.json` | The JSON Schema. |
| `alpaca-chart/browser` | `dist/alpaca-chart.js`: a `<script>` that defines `window.alpacaChart`, and `window.cantariaChart` for the same object. |
| `alpaca-chart/browser/geo` | `dist/alpaca-chart-geo.js`: Chile and world geometries for the browser build. |
| `alpaca-chart/geo/chile`, `alpaca-chart/geo/world` | The geometries as ES modules. |
