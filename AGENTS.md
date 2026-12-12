# alpaca-chart · guide for AI agents

The basic data visualization library for building artifacts: one function, one JSON object. You give the data and say which field goes where; the library draws it (layout, colors, labels, number formats, accessibility).

Every chart comes out in the **Alpaca** style: navy `#082959` ink on the pale ground `#F4F8F7`, ice-blue facets for ramps, Geist and Geist Mono, and magenta `#DC008D` only for the one thing you `highlight`. You don't set any of it; leave colors and fonts alone unless the person asks.

```js
import { plot, safePlot } from 'alpaca-chart';
const svg = plot({ type: 'bar', data, x: 'region', y: 'sales' });
```

## How to use it

1. **`data` + fields (+ `type`) is a complete chart.** Everything else is optional: add an option when the person asks for it or the data needs it, not by default.
2. **No `title`, `subtitle` or `source` unless asked.** Each one adds a header line above or below the plot and shrinks it, so it changes the layout of the page the chart sits in. Use them when the person wants them or the chart goes out alone (a file, a slide), worded however they like.
3. **Choose a `data` shape that fits the table.** Rows (`[{ region: "Biobío", sales: 1240 }]`) for a few. For many, write the field names once: header + rows `[["region", "sales"], ["Biobío", 1240]]`, columns `{ region: [...], sales: [...] }`, or CSV text. For a wide table, `y: ["revenue", "costs"]`.
4. **Call `safePlot(spec)`**: it never throws. If `ok` is `false`, apply the `fix` of each error and call again. `warnings` and `suggestions` are proposals: take one only when it solves a problem the person has, and don't change the type, the layout or the text of a chart just to silence them.
5. `locale: "en"` for English number formats (the default is Spanish, `1.234,5`); also `"pt"`, `"fr"`, `"de"`, or `"auto"`. `padding` is 8 px top and bottom, 0 at the sides.

## Which type

A starting point, not a rule: any type that fits the data and the request is fine.

| To show | `type` | Key fields |
|---|---|---|
| Compare categories | `bar` | `x`, `y`, `series?`, `stack?` (`true` / `"percent"`), `top?` |
| Two values per row and the distance between them (men vs women, before vs after) | `dumbbell` | `x` row, `y`, `series` (2+), `diff?` (last − first, signed), `sort?: "gap"`, `xDomain?` / `zero?` |
| Count rows per category | `countplot` | `x` |
| Mean per category with a CI | `barplot` or `point` | `x`, `y`, `hue?` |
| Change over time | `line` | `x` date (`"2024-03"`) or year, `y`, `series?`; `ci: true` with several observations per x |
| Counts at irregular dates (censuses) | `line` + `connect: false` | dots, or `mark: "column"` (+ `barWidth`), at their true x with no line between; `xTicks: "data"`, `spans: true` (average change per year of each span) or `"growth"` (compound annual rate; exact dates + `xFormat: "year"`) |
| A project plan or schedule | `gantt` | `task`, `start`, `end` (or `duration`), `group?`, `progress?`, `dependsOn?`, `today?`, `collapsed?` |
| Volume over time | `area` | like `line`; stacks with `series` |
| The shape of a series in a table cell | `spark` | `x`, `y`, `width`/`height` any size (e.g. 108×26), `fill?`, `series?` |
| One row of a distribution in a table cell | `rail` | `value`, `min`, `max`, `band?: [lo, hi]`, `median?`, `refs?: [{ field \| value, label }]`, `clip?` / `domain?` (past an end → chevron); 160×18 by default; `bare: true` when a page repeats it in every row |
| Who passed whom over time | `bump` (`slope` for first vs last) | `x` period, `y` value (or `rank`), `series`, `top?`, `ends?: "first-last"` |
| Measures on different scales | `line` + `index: true`, or `facet` | **there is no dual axis** |
| Exponential growth | `line` + `yScale: "log"` | |
| Relationship between two measures | `regplot` (fit + CI) / `scatter` / `bubble` | `x`, `y`, `hue?`, `size?`, `label?` |
| Relationship + marginals | `jointplot` | `x`, `y` |
| Which measures move together | `corr` (`correlation`) | `vars?` (default: every numeric field), `method?` (`"spearman"`), `alpha?: 0.05`; `cluster: true` or `type: "clustermap"` groups them with a dendrogram |
| Every pair of measures at once | `pairplot` (`splom`) | `vars` (3–6), `hue?`, `corner?`, `kind?: "reg"` |
| Distribution of one measure | `hist` (`kde: true`), `kde`, `ecdf` | `x`, `hue?` |
| Distribution by category | `box`, `violin`, `strip`, `swarm` | `x` category, `y` measure, `hue?` |
| Distribution where each thing stays one thing | `dotplot` | `x`, `bin?`, `label?`, `series?`, `highlight?`, `ticks?: [[value, label]]` |
| Multi-dimensional profile | `radar` | `axis`, `value`, `series` (≤ 4 series) |
| Hierarchical part-to-whole | `treemap` or `sunburst` | `path: [level1, level2, …]`, `value` |
| Each row a whole split into many parts that differ by row (provinces per census) | `ribbon` | `row`, `label`, `value`, `scale?: "share"`, `rows?`, `breaks?` |
| Part-to-whole, ≤ 6 parts | `donut` / `pie` | `label`, `value`; `half: true` for a semicircle |
| Magnitude on a grid | `heatmap` | `x`, `y`, `value` |
| A count as a number of things | `waffle` | `series`, `value?` (or one square per row), `columns?`, `unit?` |
| How things group, and at what height | `dendrogram` | rows `id`, `parent`, `heightField?` or `linkage` + `labels`; `cut?`, `clusters?` |
| A value per region, state or country | `choropleth` (`symbolmap` for totals) | `geo: "chile" \| "usa" \| "world"` or any GeoJSON/TopoJSON object, `key`, `value` (text → one color per category) |
| Dots at real places on a street map | `pointmap` | `lon`, `lat` (auto-detected), `size?`, `hue?`, `value?`, `label?`; `tiles: "osm"` (default) / `"esri-gray"` / `"esri-dark"`, or carto-* / mapbox-* with `tilesKey` |
| Who is connected to whom | `network` | edges `from`, `to`, `value?`; `nodes?` with `group`; `layout?` |
| Exchanges between a few groups | `chord` | `from`, `to`, `value` |
| Age structure | `pyramid` | `age`, `sex`, `value` |
| Age structure census by census | `pyramid` + `views` + `perYear: true` | one view per census (`{ id, label, data }`), irregular brackets per year of age (`ageBounds: "touching" | "auto"` or `ageEnd` for books whose brackets touch; `overflow: "mark"` so month brackets do not set the scale), `compareData` outline on top, `viewSelector` for CSS-only switching |
| A process with decisions | `flowchart` | `nodes` (`type`, `lane`), `edges` (`label`) |
| Flows between stages | `sankey` | `from`, `to`, `value` |
| How a composition shifts from one period to the next | `alluvial` | `x` period, `y` value, `series`; `scale: "share"`, `breaks: [{ before, label }]` where two counts do not compare, `orientation: "vertical"` for a phone. Ribbons never switch series: use `sankey` only for measured flows |
| One or more numbers | `kpi` | `items: [{ label, value, delta, period, trend, target, good }]` |
| Exact values to look up | `table` | `columns?: [field \| { field, type, label, format, good, target }]`, `sortBy?`, `total?`, `group?`; types `bar`, `delta`, `heat`, `sparkline`, `progress`, `badge`, `check` are inferred when omitted |
| What comes up most in text | `wordcloud` | `text` (field or raw text), `value?`, `series?`; prefer `bar` + `top` to compare exactly |

seaborn names work (`histplot`, `kdeplot`, `boxplot`, `violinplot`, `lmplot`, `stripplot`, `swarmplot`, `pointplot`), and `hue` is an alias of `series`. Leave `type` out to infer it from the data.

## Most useful options

- `highlight: "Ñuble"`: emphasize one category or series and mute the rest. One name goes magenta (the Alpaca accent); several keep their own colors. `highlightColor` changes it. `exclude: ["Maule"]` drops entries and recomputes the chart; colors stay put.
- `legend: "top" | "bottom" | "left" | "right" | false`: where the legend goes (top by default; a color bar, as in heatmaps, `corr`, maps and treemaps by change, goes at the bottom unless you set it).
- `colorScale: "viridis"`: any matplotlib colormap for heatmaps, maps and treemaps by change (`"RdBu"` diverges around 0; `_r` reverses; or a list of colors). `palette: "tab10"` for categories.
- `palette: "nordico"`: a palette family (`alpaca` is the default: five navy-to-ice blues, the 6th series on goes gray; `cdia` is the old 8-color CDIA set; `arcilla`, `nordico`, `tinta` are five muted colors each): validated colors plus matching ramps, with a dark variant under `theme: "noche"` (the Alpaca navy window). `palettes: ["alpaca", "arcilla", "nordico", "tinta"]` (or `true`) bakes the alternatives into one SVG; `data-palette="nordico"` on any ancestor switches, and `toHTML` adds the buttons.
- `dashed` for what is not a firm number (estimates, projections, provisional figures): a name, a list, or a data field (`dashed: "provisional"`). Shapes keep their color, with a hatched fill and a dashed outline. On a time axis, `dashedFrom: 2025` dashes lines, areas and columns from that year on. Set `dashedLabel` ("Projection", "Preliminary") so the legend says what the hatching means.
- `facet: "region"` (+ `columns`): one panel per value, on a shared scale.
- `time: "year"`: one period at a time (the latest) with % change vs the previous one. Time controls are **off by default**: add `slider: true` only when the person asks to move through periods (buttons for ≤ 8 periods, a minimal slider otherwise; `"buttons"` / `"slider"` force one, `play: false` hides play). Treemaps can be colored by change with `colorBy: "change"`.
- `refLines: [{ y: 600, label: "Target" }]` and `annotations: [{ x: "2024-01", label: "New branch" }]`.
- `format: "percent" | "currency" | "compact" | "integer"` or `{ prefix, suffix, decimals }`.
- `xScale` / `yScale: "log"`.
- `table`: more than 15 rows paginate in tens (`pageSize`), phones get one card per row, and the browser adds sort, search and paging. Use `good: "down"` on costs so ▲ turns red, `progress` with `target: "budget"` for spent vs budget, and `total: true` for a totals row.
- `theme: "noche"` or a JSON object (`{ extends, categorical, type, marks, font }`); `palette: [...]` for your own colors.
- `aspect: "16:9" | "4:3" | "1:1" | "4:5" | "reel"` (or `"W:H"`, or a number): the whole SVG in that exact proportion (16:9 → 960×540, reel → 540×960), the plot filling what is left. Vertical formats adapt for a phone (bigger text, legend on top, labels above bars). Only when the person asks for a format (a slide, a post, a story); `table` and `kpi` ignore it.
- `font: "Poppins"` and `textScale: 1.5` (presentation mode); `configure({ font, textScale })` sets them for every chart.
- `network` + `focus: "node id"`: center a node and highlight its neighbors.
- Your own map: `geo: <GeoJSON or TopoJSON>`; the matching property is found for you (`featureKey` to force it). Add `markers: [{ lon, lat, label }]`, `layers: [{ geo, label }]` for rivers or routes, and `fitTo: ["Biobío"]` or a `[lonMin, latMin, lonMax, latMax]` box to zoom.
- Maps for a static site: `geo: { paths: { id: "M…Z" } }` takes outlines already projected (no projection runs); `views: [{ id, label, value }, …]` bakes several readings of one geometry into one SVG (switch with `data-view`, `alpaca-chart/views`, or with CSS alone: `viewSelector: "#block:has(input[value={id}]:checked)"`); `highlight` + `highlightMode: "outline"` outlines without dimming, `highlightColor`/`highlightWidth` style the ring; `fitPadding: 0.01` tightens `fitTo`; `ariaLabel` names an untitled map for screen readers; `pathPrecision: 1, simplify: 0.5` shrink the paths; `fitTo: "mainland"` drops far islands; `microstates: true` draws Singapore or Malta as dots; world countries match by ISO-2 too.
- Thousands of map dots: `markers` are lean (border, opacity and color on the group or one class per color); `stroke: false`, `opacity`, `minRadius`, `precision: 1` and a `tooltip` of their own shrink them further. `views[].markers` gives each view its own points (CSS switches them with the view); `only: [ids]` draws some regions of a `sprite` in the whole file's frame; `links.ends: { radius: [min, max], skip }` sizes or drops end dots; `edgeLabels: [{ at, label }]` writes names along an edge, outside the land; `inlineSize: false` lets page CSS size the SVG.
- `gantt`: day `end` dates are inclusive; a row without `end` is a milestone. `today` draws today's line on a live plan. `collapsed: ["Phase 2"]` (or `true`) folds phases into one summary bar; in the browser a click on a phase toggles it.
- `network` + `layout: "force" | "circular" | "radial" | "concentric" | "clusters" | "tree" | "grid"` picks the placement; `curveness: 0` straightens edges.
- `pointmap` draws on OpenStreetMap tiles by default (`tiles: "esri-gray"`, `"mapbox-light"` + `tilesKey`, or your own `{ url, attribution }`). Tiles load only when the SVG is inline or in `toHTML`, not inside `<img>`.
- Your own look for every chart: `registerTheme("acme", { background, text, grid: { color, dash }, categorical: "tab10", font })` then `configure({ theme: "acme" })`.
- `geo: "usa"`: states match by postal code ("TX"), English or Spanish name, or FIPS ("48"). Alaska and Hawaii are insets; Puerto Rico appears only when your data has it. In the browser, maps zoom on click, Ctrl/⌘ + scroll or pinch.

## Mistakes the library already handles

- More than 5 series → the 6th onward turn gray; `lint` suggests `highlight` or `facet` (`palette: "cdia"` has 8 colors if the person really needs them all).
- Colliding line labels → spread apart with leader lines.
- Donut with more than 6 parts → folds into "Other".
- Long category labels → switches to horizontal.
- Hard-to-tell custom palette → `lint` names the offending pair.
- Numbers as text ("1.234,5", "12%", "$ 3.000") → parsed automatically.
- Tens of thousands of points → drawn as batched paths, still fast.
- Empty categories (`null`, `""`) → grouped as "(no data)" / "(sin dato)", never a "null" label.

## Dashboards

When someone asks for a dashboard, call `safeDashboard({ data, kpis, charts, filters })` (tool: `toolDefinition({ kind: 'dashboard' })`); `title`, `subtitle` and `source` are optional here too. Widths, rows, shared colors and filters are worked out for you:

- KPIs are computed from `data` when you give a field: `{ label, field, agg: "sum", compare: { field: "year", current: 2025, previous: 2024 }, trendBy: "month" }`. Up to 5 fit one row.
- The first time series (or the chart with `primary: true`) goes full width; the rest fill balanced rows, for any number of charts.
- `filters: ["region", "channel"]` become buttons that filter every chart and KPI.
- For a page that explains (like an Our World in Data article), add `intro` and `sections: [{ title, text, insight, charts }]`: each `title` states a finding as a sentence, and each chart becomes a card with Chart / Table / Sources tabs. `insights: true` adds a few findings computed from the data; check them before you publish.

## Outputs

- `plot(spec)` → SVG string. Drop it into HTML, Markdown, an `.svg` file or a PDF.
- `toHTML([spec1, spec2])` → self-contained page with tooltips, sliders and drill-down.
- `describe(spec)` → alt text for the chart.
- Readable by LLMs and crawlers at no cost: every SVG names itself in `aria-label` and summarizes itself in `<desc>`; `toHTML` and dashboards add the summary as HTML text and a schema.org `Dataset` JSON-LD with the data (≤ 50 rows) in the `<head>`. `meta: true` puts `<title>` and that JSON-LD inside the SVG too (+~8%); `meta: false` for none.
- `loader({ label?, kind?: "alpaca" | "spinner", size?, locale? })` → HTML of the Alpaca loader (the icon with light running over its facets, or the six-triangle spinner) for any wait: data that is still loading, a chart about to render. Never a generic spinner. `render()` shows it on its own while a map downloads (`loading: false` turns it off).
- `schema` / `toolDefinition()` → JSON Schema and tool definition (Anthropic or OpenAI).
- CLI: `npx alpaca-chart spec.json -o chart.svg`.
