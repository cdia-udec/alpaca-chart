# alpaca-chart · guide for AI agents

One function, one JSON object: you give the data and say which field goes where; the library draws it (layout, colors, labels, number formats, accessibility). Every chart comes out in the **Cantaria** style (eight wool dyes on white, Archivo, magenta only for what you `highlight` while the rest goes undyed): leave colors and fonts alone unless the person asks. The style was called Alpaca until 0.19.0: `alpaca` and `cantaria` name the same theme and palette, and the old names keep working.

```js
import { plot, safePlot } from 'alpaca-chart';
const svg = plot({ type: 'bar', data, x: 'region', y: 'sales' });
```

## Rules

1. **`data` + fields (+ `type`) is a complete chart.** Add an option only when the person asks for it or the data needs it.
2. **No `title`, `subtitle` or `source` unless asked** (or the chart goes out alone: a file, a slide). Each one makes the chart taller; with a fixed `height` or `aspect` it shrinks the plot.
3. **`data` in the shape that fits:** rows `[{ region: "Biobío", sales: 1240 }]` for a few; header + rows `[["region", "sales"], ["Biobío", 1240]]`, columns `{ region: [...], sales: [...] }` or CSV text for many. Wide table: `y: ["revenue", "costs"]`.
4. **Call `safePlot(spec)`**: it never throws. If `ok` is `false`, apply each error's `fix` and call again. `warnings` and `suggestions` are proposals: don't change the type, layout or text just to silence them.
5. **`locale: "en"`** for English numbers (default Spanish, `1.234,5`; also `"pt"`, `"fr"`, `"de"`, `"auto"`).

## Which type

A starting point; any type that fits is fine. `?` = optional. seaborn names work (`histplot`, `boxplot`, `lmplot`, `pointplot`…), `hue` = `series`, and without `type` it is inferred.

| To show | `type` | Key fields |
|---|---|---|
| Compare categories | `bar` (`column`) | `x`, `y`, `series?`, `stack?: true \| "percent"`, `top?`, `line?` or `target?` (a goal, same axis) |
| Shares of a total, survey scales, steps | `pareto`, `funnel`, `likert`, `marimekko`, `lollipop` (variants of `bar`) | `x`, `y`, `series?`, `order?` |
| How a total builds up | `waterfall` | `x` step, `y` change, `total?` |
| Two values per row and their gap | `dumbbell` | `x`, `y`, `series` (2+), `diff?`, `sort?: "gap"` |
| Count or mean (+CI) per category | `count` / `barplot`, `point` (`forest` with intervals) | `x` (+ `y` for the mean), `hue?` |
| Change over time | `line` (`area` for volume, `streamgraph` for many) | `x` date or year, `y`, `series?`, `ci?` |
| Values at irregular dates (censuses) | `line` + `connect: false` | `mark?: "column"`, `spans?: true \| "growth"` |
| Different scales | `line` + `index: true`, or `facet` | **no dual axis**; `yScale: "log"` for growth |
| Ranks over time / first vs last | `bump` / `slope` | `x`, `y`, `series`, `top?` |
| Series or one row's range in a table cell | `spark` / `rail` | `x`, `y` / `value`, `min`, `max`, `band?` |
| Relationship | `scatter`, `bubble`, `regplot`, `residplot`, `jointplot` | `x`, `y`, `hue?`, `size?`, `label?`, `connect?`, `quadrants?` |
| Thousands of points | `hexbin` | `x`, `y` |
| Which measures move together | `corr`, `clustermap`, `pairplot` | `vars?`, `method?`, `hue?` |
| Distribution | `hist` (`kde: true`), `kde`, `ecdf`, `dotplot` | `x`, `hue?` |
| Distribution by category | `box`, `violin`, `strip`, `swarm` / `ridgeline` | `x` category, `y`, `hue?` / `x` measure, `y` category |
| Profile | `radar` | `axis`, `value`, `series` (≤ 4) |
| Part-to-whole | `donut` / `pie` (≤ 6), `waffle`, `treemap` / `sunburst` / `icicle` | `label`, `value` · `path: [lvl1, lvl2]`, `value`, `groupTitles?` |
| Many parts per row / shifting composition | `ribbon` / `alluvial` | `row`, `label`, `value` / `x`, `y`, `series` |
| Grid of magnitudes | `heatmap` | `x`, `y`, `value` |
| Daily values over months or years | `calendar` | `x` date, `value` |
| Clusters | `dendrogram` | `id`, `parent` or `linkage` + `labels`, `cut?` |
| Value per region | `choropleth` (`symbolmap` for totals) | `geo: "chile" \| "usa" \| "world"` or GeoJSON/TopoJSON, `key`, `value` |
| Places on a street map | `pointmap` | `lon`, `lat`, `size?`, `hue?` |
| Connections / flows | `network`, `chord`, `sankey` | `from`, `to`, `value?` |
| Age structure | `pyramid` | `age`, `sex`, `value` |
| Plan, process | `gantt`, `flowchart` | `task`, `start`, `end` · `nodes`, `edges` |
| Numbers / exact values | `kpi` / `table` | `items: [{ label, value, delta }]` / `columns?`, `total?` |
| Words in text | `wordcloud` | `text`, `value?` (prefer `bar` + `top`) |

## Options agents need most

- `highlight: "Ñuble"`: that one goes magenta, the rest muted (several keep their colors). `exclude: ["Maule"]` drops entries and recomputes.
- `legend: "top" | "bottom" | "left" | "right" | false`.
- `format: "percent" | "currency" | "compact" | "integer"` or `{ prefix, suffix, decimals }`; `xScale` / `yScale: "log"`.
- `facet: "region"` (+ `columns`): one panel per value on a shared scale; `row` + `col`: a grid of two fields; `sharey: false | "row" | "col"`.
- **Different charts in one figure:** `plots: [spec, spec, …]` (type `subplots`), each inheriting data and fields; `columns`, `layout: ["AAB", "CCB"]`, `widths`, `sharex`, `letters: true`.
- `aspect: "16:9" | "4:3" | "1:1" | "4:5" | "reel"`: only when the person asks for a format (slide, post, story).
- `dashed` (a name, list or field) or `dashedFrom: 2025` for estimates and projections, with `dashedLabel: "Projection"`.
- `refLines: [{ y: 600, label: "Target" }]`, `annotations: [{ x: "2024-01", label: "New branch" }]`.
- `colorScale: "viridis"` (any matplotlib map, `"RdBu"` diverges at 0) for ramps; `palette: "tab10"`, a family (`"nordico"`, `"arcilla"`, `"tinta"`) or `[colors]` for categories; `theme: "noche"` for dark.
- `time: "year"`: the latest period with % change; `slider: true` only when the person asks to move through periods.
- `font`, `textScale: 1.5` for presentations; `configure({ … })` sets defaults for every chart.

The library already handles: more than 8 series (the 9th on goes gray; use `highlight` or `facet`), colliding labels, donuts over 6 parts ("Other"), long labels (horizontal), numbers as text ("1.234,5", "12%"), empty categories ("(no data)"), and tens of thousands of points.

## Dashboards

Call `safeDashboard({ data, kpis, charts, filters })` (tool: `toolDefinition({ kind: 'dashboard' })`). Widths, rows, shared colors and filters are worked out for you.

- KPIs from a field: `{ label, field, agg: "sum", compare: { field: "year", current: 2025, previous: 2024 }, trendBy: "month" }`; up to 5 per row.
- The first time series (or `primary: true`) goes full width; `filters: ["region"]` filter every chart and KPI.
- A page that explains: `intro` + `sections: [{ title, text, charts }]`, each `title` a finding as a sentence. `insights: true` adds findings computed from the data: check them before publishing.

## Outputs

- `plot(spec)` → SVG string; `toHTML([specs])` → self-contained page with tooltips and controls; `describe(spec)` → alt text.
- `loader()` → the library's loader for any wait, never a generic spinner.
- CLI: `npx alpaca-chart spec.json -o chart.svg`.

Everything else (every option of every type, maps, tables, themes, LLM metadata): https://cdia-udec.github.io/alpaca-chart/docs/ (`docs/charts.md`, `docs/api.md`, `docs/dashboards.md`, `docs/themes.md`), and the full JSON Schema via `schema` / `toolDefinition()`.
