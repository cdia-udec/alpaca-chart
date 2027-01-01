# alpaca-chart

**The basic building block for charts and dashboards in AI artifacts.** One JSON spec in, a finished, accessible chart out, in the Cantaria style: navy ink on white, eight wool dyes, Archivo, and magenta only for what you highlight. The style was called Alpaca until 0.19.0, and the old names keep working.

A project of CDIA, Faculty of Engineering, Universidad de Concepción.

**[Documentation, live examples and playground →](https://cdia-udec.github.io/alpaca-chart/)**

Data and field names go in; an accessible SVG comes out, with careful typography, colorblind-safe colors and tooltips. Over 50 chart types: the ones people reach for in seaborn, waterfalls, Pareto charts, funnels, survey scales, ridgelines, hexbins, calendars, sparklines, bump and slope charts, waffles, dot plots and dendrograms, multi-level treemaps and sunbursts, choropleth maps of Chile, the United States and the world, networks, chord diagrams, population pyramids, flow charts and Gantt charts, plus word clouds, a dashboard builder with best-practice layouts, opt-in time controls, small multiples, subplots and fully JSON-configurable themes. Zero dependencies. Runs in Node, Deno, Bun and the browser.

```bash
npm install alpaca-chart
```

```js
import { plot } from 'alpaca-chart';

const svg = plot({
  data: [
    { region: 'Biobío', sales: 1240 },
    { region: 'Araucanía', sales: 880 },
    { region: 'Ñuble', sales: 610 },
  ],
  x: 'region',
  y: 'sales',
  locale: 'en',
});
```

![Columns](examples/svg/barras.svg)

## Artifacts

alpaca-chart is made to be the base of an artifact: every chart is a self-contained SVG, `toHTML()` and `dashboard()` return one page with the library inline (no CDN, no build), and anything that waits shows the library's loader (`loader()`), never a generic spinner. Two Agent Skills ship with it:

- [`skills/alpaca-chart`](skills/alpaca-chart/SKILL.md): any chart, in any output.
- [`skills/alpaca-dashboard`](skills/alpaca-dashboard/SKILL.md): a dashboard published as a claude.ai Artifact, from one spec. `node skills/alpaca-dashboard/scripts/dashboard.cjs board.json -o board.html --title "Ventas regionales"` builds a page that shows the loader, then draws the dashboard light or dark to match the viewer; `--live` adds a `loadData()` hook for data that must stay current. Three examples with real data (the 2026 US midterms, youth unemployment in Chile, NeurIPS 2026) are in [`skills/alpaca-dashboard/examples`](skills/alpaca-dashboard/examples) and [live on the site](https://cdia-udec.github.io/alpaca-chart/dashboard/#alpaca-dashboard). To install it in Claude Code:

  ```bash
  curl -sL https://cdia-udec.github.io/alpaca-chart/skill/alpaca-dashboard-skill.zip -o /tmp/alpaca-dashboard.zip && unzip -oq /tmp/alpaca-dashboard.zip -d ~/.claude/skills
  ```

  In the Claude app, upload the same .zip under Settings → Capabilities → Skills.

The [interactive gallery](https://cdia-udec.github.io/alpaca-chart/examples/), 114 charts with the code for each one, is also in [`examples/index.html`](examples/index.html). Try any spec live in the [playground](https://cdia-udec.github.io/alpaca-chart/playground/).

## Why

Agents are good at data and bad at charts: dual axes, 12-slice pies, overlapping labels. alpaca-chart takes drawing decisions out of the agent's hands. Its rules of good practice are written into the code:

- **Only what you ask for.** `data` and the fields are a whole chart; title, subtitle and source are optional, and `describe` writes the alt text either way.
- **One axis.** There is no dual axis; `index: true` rebases series to 100, `facet` draws panels on a shared scale, and `plots` puts different charts side by side.
- **Labels at the end of every line**, always. When they collide they are spread apart and joined to their point by a thin leader line; a legend appears only when needed.
- **Every pixel for the data.** Title, legend and source add height instead of taking it from the plot. The y axis sits inside the plot on its gridline; margins and type scale down on phones; treemaps, sunbursts, horizontal bars, heatmaps and KPI tiles size their own height.
- **Color follows the entity.** Eight distinct, validated colors in a fixed order; "Copper" keeps its color when you filter, drill down or move through periods. One solid color per category.
- **Legend and chart are connected.** Hover a legend key to light up its marks, click to pin, shift + click to drop that entry (axes and shares recompute, colors stay put). In treemaps a click zooms the whole plot to the category. The legend goes top by default (a color bar goes at the bottom), or `legend: "top" | "bottom" | "left" | "right"`.
- **Tooltips that never cover the title.** They sit next to the hovered mark, stay inside the chart, and their header wears the mark's color with white or dark text picked by contrast. Arrow keys walk through the data; on a phone, a tap reads a mark.
- **Estimates look like estimates.** `dashed` hatches the shapes that are projections or provisional figures (same color, striped fill, dashed outline) and `dashedFrom: 2025` turns lines, areas and columns dashed from that point on, over a soft labeled band. The legend says what the hatching means; hovering it lights up just those shapes.
- **Maps you can explore.** Click a state or region to zoom to it, Ctrl/⌘ + scroll or pinch to zoom, drag to pan; +/−/reset buttons for the keyboard. Hovering outlines the shape instead of dimming the map, and each color class in the legend lights up its regions. Moving through years, colors glide from one to the next.
- **Networks you can explore.** Curved edges in the source node's color, sized nodes and labels that never pile up. Pick the placement with `layout` (force, circular, radial, concentric, clusters, tree, grid). Click a node and it glides to the center with its connections highlighted; click again or press Esc to go back.
- **Thin marks, quiet grid.** 3 px rounded data ends, 2.25 px lines, 2 px surface gaps instead of borders.
- **Locale-aware numbers.** Spanish (Chile) by default: `1.234,5`, `56,1%`, `$18.500`. `locale: 'en'` gives `1,234.5`.

## Chart types

| Purpose | `type` (aliases) |
|---|---|
| Compare categories | `bar` (`barplot` with confidence intervals), `count` (`countplot`), `dumbbell` (two values per row joined by a line), `waterfall`, `pareto`, `funnel`, `likert`, `marimekko`, `lollipop` |
| Change over time | `line` (`lineplot`, `ci` for a confidence band), `area`, `streamgraph`, `spark` (a sparkline for a table cell), `bump` (rank over time), `slope` (first vs last value) |
| Relationships | `scatter`, `bubble`, `hexbin` (thousands of points by cell), `regplot` (`lmplot`), `residplot`, `jointplot`, `corr` (correlation matrix; `clustermap` with a dendrogram), `pairplot` (`splom`), `dendrogram` (a tree you already computed, cut into colored groups) |
| Profiles | `radar` (`spider`) |
| Distributions | `hist` (`histplot`), `kde` (`kdeplot`), `ecdf`, `box` (`boxplot`), `violin`, `strip`, `swarm` (`beeswarm`), `point` (`pointplot`), `forest` (estimates with intervals), `ridgeline` (one density per row), `dotplot` (Wilkinson: one named dot per row) |
| Part-to-whole | `treemap` (any depth, with % change over time), `sunburst`, `icicle`, `donut`, `pie`, `waffle` (a count as squares), `ribbon` (each row a whole split into many parts) |
| Maps | `choropleth` (Chile by region, US by state, world by country, or your own GeoJSON / TopoJSON with markers, layers and framing), `symbolmap`, `pointmap` (lat/lon dots over OpenStreetMap or Mapbox tiles) |
| Projects | `gantt` (`timeline`, `roadmap`): phases that fold and unfold, progress, milestones, dependencies and a today line |
| Networks and flows | `network`, `chord`, `sankey`, `flowchart` (with swimlanes) |
| Populations | `pyramid` |
| Grids | `heatmap`, `calendar` (one value per day) |
| Numbers | `kpi` |
| Exact values | `table`: an indicator per column (data bars, ▲/▼ changes, cell colors, sparklines, progress against a target, status pills, ✓, range rails), pages of 10, cards on phones, click-to-sort and search in the browser, language recognized from the text; `rail` draws one table row's rail on its own, for an HTML table you keep |
| Text | `wordcloud` (words sized by frequency, or raw text to count) |
| Several charts in one | `subplots` (`plots: [spec, spec]` with `columns` or a `layout` mosaic), `facet` for one panel per value |
| Dashboards | `dashboard({ title, kpis, charts, filters })`: a whole HTML dashboard with best-practice layout ([guide](docs/dashboards.md)) |

Leave `type` out and it is inferred: dates → `line`, two measures → `scatter`, `source`/`target` → `sankey`, `path` → `treemap`, categories → `bar`. Every option is documented in [`docs/charts.md`](docs/charts.md).

| | | |
|---|---|---|
| ![](examples/svg/lineas.svg) | ![](examples/svg/treemap-niveles.svg) | ![](examples/svg/regresion.svg) |
| ![](examples/svg/violin.svg) | ![](examples/svg/sunburst.svg) | ![](examples/svg/histograma.svg) |
| ![](examples/svg/radar.svg) | ![](examples/svg/sankey.svg) | ![](examples/svg/conjunto.svg) |
| ![](examples/svg/mapa-chile.svg) | ![](examples/svg/cuerdas.svg) | ![](examples/svg/piramide.svg) |
| ![](examples/svg/cascada.svg) | ![](examples/svg/crestas.svg) | ![](examples/svg/subplots.svg) |

## Time, panels and drill-down

```js
// One period at a time (the latest). Controls are opt-in: `slider: true` adds
// period buttons (few periods) or a minimal slider (many), with a play button.
plot({ type: 'treemap', data, path: ['sector', 'product'], value: 'value', time: 'year', slider: true });

// Time series: `slider: true` adds a two-handle range in the browser.
render('#chart', { type: 'line', data, x: 'month', y: 'sales', series: 'region', slider: true });

// Small multiples (seaborn's col / col_wrap) with shared scales and colors.
plot({ type: 'area', data, x: 'month', y: 'sales', facet: 'region', columns: 3 });

// A grid of two fields, and different charts in one figure.
plot({ type: 'line', data, x: 'month', y: 'sales', row: 'channel', col: 'region' });
plot({ data, layout: ['AA', 'BC'], letters: true, plots: [
  { type: 'line', x: 'month', y: 'sales', series: 'region' },
  { type: 'bar', x: 'region', y: 'sales' },
  { type: 'box', x: 'region', y: 'sales' },
] });

// Treemaps and sunbursts of any depth; click a group to drill down.
plot({ type: 'sunburst', data, path: ['area', 'unit', 'item'], value: 'amount', focus: ['Teaching'] });

// Log scales with 1-2-5 ticks and no empty decades.
plot({ type: 'line', data, x: 'month', y: 'users', series: 'platform', yScale: 'log' });
```

## One switch for fonts and text size

```js
import { configure } from 'alpaca-chart';

configure({ font: 'Poppins', textScale: 1.5 });   // every chart from now on
plot({ ...spec, textScale: 2 });                  // or per chart: presentation mode
configure(null);                                  // back to defaults
```

`font` takes a Google Fonts name (it is loaded for you in the browser and in `toHTML()`), a CSS stack or `{ family, import }`. `textScale` multiplies every text size and the layout is recomputed with the real sizes, so labels at ×2 still never overlap. `configure()` also accepts `locale`, `theme`, `palette` or any other spec option.

## Themes are JSON

Everything visual is a JSON object merged over a base theme, so an agent can apply a brand without touching code. See [`docs/themes.md`](docs/themes.md).

```js
plot({
  ...spec,
  theme: {
    extends: 'papel',              // or 'noche' (dark)
    categorical: 'okabe-ito',      // palette name or a list of colors in fixed order
    surface: '#FFFFFF',
    font: { family: "'Poppins', sans-serif" },
    type: { title: 22, titleWeight: 700 },
    marks: { lineWidth: 3, barRadius: 8, barMax: 44 },
    axes: { inside: false },
  },
});
```

Register it once and every chart uses it; the default look never changes unless you ask:

```js
registerTheme('acme', { background: '#FFF', text: '#111827', grid: { color: '#EEF0F4', dash: '2 3' }, categorical: 'tab10', font: 'Inter' });
configure({ theme: 'acme' });
```

Every matplotlib colormap works by name for heatmaps, maps and treemaps by change: `colorScale: 'viridis'`, `'RdBu_r'`, or your own list of colors ([color scales](docs/colorscales.md)).

`validatePalette(colors)` checks a custom palette with the same tests the built-in one passed (lightness band, chroma floor, colorblind separation, normal-vision separation), and `lint` runs it for you.

## SVG, not Canvas

alpaca-chart renders SVG. Dense charts (more than 1,500 points) are drawn automatically as one path per color, with a nearest-point tooltip layer, which paints faster than Canvas while keeping vector output, server-side rendering and accessible text. The benchmark and the reasoning are in [`docs/rendering.md`](docs/rendering.md).

| Points | SVG, one node per point | Canvas | alpaca-chart (batched SVG) |
|---|---|---|---|
| 5,000 | 62 ms | 30 ms | 12 ms |
| 20,000 | 671 ms | 100 ms | 38 ms |
| 50,000 | 1,468 ms | 357 ms | 123 ms |

## API

```js
import { plot, safePlot, lint, describe, render, toHTML, schema, toolDefinition, validatePalette } from 'alpaca-chart';
```

| Function | Returns |
|---|---|
| `plot(spec)` | SVG string. Throws `PlotError` with a fix hint. |
| `safePlot(spec)` | `{ ok, svg, description, errors, warnings, suggestions }`. Never throws. |
| `lint(spec)` | Review of the spec without drawing: errors and design suggestions. |
| `describe(spec)` | Alt text ("Highest: Biobío with 1,240 (30%)…"). |
| `render(el, spec)` | Browser: tooltips, responsive width, drill-down, and time controls when the spec asks for them. |
| `toHTML(specs)` | A self-contained, interactive HTML page in one file. |
| `schema` / `toolDefinition({ flavor, compact })` | JSON Schema of the spec and a tool definition for Claude (`anthropic`) or OpenAI (`openai`); `compact: true` takes about 9,000 characters instead of 109,000. |
| `validatePalette(colors, opts)` | `{ ok, checks }`. |

In the browser without a bundler, `<script src="dist/alpaca-chart.js"></script>` defines `window.alpacaChart` (`window.cantariaChart` is the same object). Full types are in [`index.d.ts`](index.d.ts) and every option in [`schema.json`](schema.json).

## Teach your AI to use it (Agent Skill)

[`skills/alpaca-chart/SKILL.md`](skills/alpaca-chart/SKILL.md) tells any AI assistant to make its charts with alpaca-chart, with the essentials built in. It also checks npm for a newer release and reads the latest guide when there is one.

```bash
npx skills add cdia-udec/alpaca-chart
```

That works for Claude Code, Cursor, Codex and other agents that read skills. By hand, for Claude Code:

```bash
mkdir -p ~/.claude/skills/alpaca-chart && curl -sL https://raw.githubusercontent.com/cdia-udec/alpaca-chart/master/skills/alpaca-chart/SKILL.md -o ~/.claude/skills/alpaca-chart/SKILL.md
```

In the Claude app, zip the `skills/alpaca-chart` folder and upload it under Settings → Capabilities → Skills.

## As an agent tool

```js
import Anthropic from '@anthropic-ai/sdk';
import { safePlot, toolDefinition } from 'alpaca-chart';

const client = new Anthropic();
const res = await client.messages.create({
  model: process.env.ANTHROPIC_MODEL, // the model you use
  max_tokens: 4096,
  tools: [toolDefinition()],
  messages: [{ role: 'user', content: 'Plot the distribution of service times per clinic: …' }],
});
const call = res.content.find((b) => b.type === 'tool_use');
const { ok, svg, errors, suggestions } = safePlot(call.input);
// If !ok, send `errors` back as the tool_result: every error carries a `fix`.
```

[`AGENTS.md`](AGENTS.md) is a short guide meant to be pasted into an agent's system prompt.

## CLI

```bash
npx alpaca-chart spec.json -o chart.svg       # SVG
npx alpaca-chart specs.json -o report.html    # several interactive charts on one page
npx alpaca-chart spec.json --lint             # review and suggestions
npx alpaca-chart --tool                       # tool definition
```

## Built-in palette

| Theme | Surface | Categorical (fixed order) |
|---|---|---|
| `papel` (alias `cantaria`, `alpaca`) | `#FFFFFF` | `#3A3DC1` `#F37255` `#B094E2` `#009399` `#E3A638` `#763E7F` `#5CBE96` `#AD5B33` |
| `noche` (alias `cantaria-noche`, `alpaca-noche`) | `#071D40` | `#515FD5` `#E36445` `#A781CC` `#008F88` `#BE8A1D` `#91529B` `#3BA17B` `#A75A2F` |

The Cantaria style: navy `#082959` ink, eight wool dyes for series, a ramp from raw wool to indigo, and magenta `#DC008D` only for the one series or category you `highlight`, never in axes, text or controls. Both palettes pass the lightness, chroma, colorblind (adjacent ΔE OKLab ≥ 8) and normal-vision (≥ 15) checks; from the 9th series on, marks go gray. The order is part of the validation. Typefaces: Archivo (its width axis: wide for titles, narrow for labels) and Chivo Mono for code, falling back to `system-ui`.

While something loads, show the library's loader, never a generic spinner: `loader()` (the alpaca icon with light running over its facets), `loader({ kind: 'cantaria' })` (the cantaria, a Chilean stag beetle, beating its wings) or `loader({ kind: 'spinner' })` (six triangles, in the text color).

### Palette families

Fourteen families of eight colors, each with a dark variant and its own sequential and diverging ramps: `alpaca` (default, also `cantaria`), `cdia`, `arcilla`, `nordico`, `tinta`, `fiesta`, `tierra`, `bosque`, `joya`, `pastel`, `costa`, `ocaso`, `cobre` and `hielo`.

```js
plot({ ...spec, palette: 'nordico' });                               // one family (dark variant under theme: 'noche')
plot({ ...spec, palettes: ['alpaca', 'arcilla', 'nordico', 'tinta'] }); // alternatives in one SVG
// <html data-palette="tinta"> switches them; toHTML() adds the buttons
```

See [Themes](docs/themes.md#palette-families).

## Development

```bash
npm test                 # tests (node:test)
npm run build            # dist/alpaca-chart.js for the browser
npm run examples         # regenerates examples/svg and examples/index.html
npm run site             # builds the GitHub Pages site into _site/ (docs, gallery, playground)
```

MIT © Carlos Navarrete
