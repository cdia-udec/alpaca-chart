---
name: alpaca-dashboard
description: Build a dashboard as a claude.ai Artifact with alpaca-chart, in the Alpaca style (navy and ice-blue, Geist, magenta only for what is highlighted, the Alpaca loader while data loads). Use this skill whenever the user asks for a dashboard, tablero, panel de indicadores, KPI page, scorecard, metrics or monitoring page to view or share, from data in the conversation, a file, a database or a connected source, even if they do not say "artifact" or "skill". It covers the spec, the offline build, live data and publishing. Not for one chart (use the alpaca-chart skill) or a dashboard that belongs in the user's codebase.
license: MIT
metadata:
  version: "0.15.0"
  repository: https://github.com/cdia-udec/alpaca-chart
---

# alpaca-dashboard

A dashboard here is one HTML page, built from one JSON spec by alpaca-chart and published as an
Artifact. The library works out widths, rows, shared colors, KPIs and filters; the page carries the
whole library inline (no CDN, no npm), shows the Alpaca loader while it starts, and draws light or
dark to match the viewer.

The person chose this skill for dashboards: publish the page it builds with the Artifact tool,
instead of starting from a Dashboard Artifact type or writing chart code by hand.

## 1. Write the spec

Save a `board.json` in the scratchpad. It is a `safeDashboard` spec:

```json
{
  "locale": "es",
  "data": [{ "mes": "2025-01", "year": 2025, "region": "Biobío", "canal": "Web", "ventas": 1240 }],
  "kpis": [
    { "label": "Ventas", "field": "ventas", "agg": "sum",
      "compare": { "field": "year", "current": 2025, "previous": 2024 }, "trendBy": "mes" }
  ],
  "charts": [
    { "type": "line", "x": "mes", "y": "ventas", "series": "region" },
    { "type": "bar", "x": "region", "y": "ventas", "highlight": "Ñuble" },
    { "type": "donut", "label": "canal", "value": "ventas" }
  ],
  "filters": ["canal", "region"]
}
```

- **One shared `data`** table; every chart and KPI reads from it and every filter applies to all.
  A chart may bring its own `data` when it is a different table.
- **KPIs**: up to 5 in one row. Computed from a `field` (`agg`: sum, mean, count, distinct, min, max, first, last, or ratio with `over`),
  with `compare` for the change vs a previous period and `trendBy` for the sparkline. A fixed
  number is `{ "label", "value", "delta" }`.
- **Charts**: any alpaca-chart spec without `data`. The first time series (or `"primary": true`)
  goes full width; the rest fill balanced rows. 3–6 charts read best. Pick each type from the
  table in the alpaca-chart guide (`AGENTS.md`), and give each chart one question to answer.
- **Filters**: fields with a few values become buttons, more become a select.
- **`title`, `subtitle`, `source`**: a published dashboard goes out alone, so give it a `title`
  that states the main finding ("One in four young people looking for work can't find it"), a
  `subtitle` with what, where and when, and a `source` whenever the numbers come from outside
  the conversation. Each chart's `title` states its own finding, checked against the data. The
  Artifact's name comes from `--title` (below), not from the spec.
- **Fixed KPIs** for figures you already have: `{ "label", "value", "delta", "period" }`. `delta`
  is a fraction (0.12 = +12%); for seats, points or counts add `"deltaFormat": "number"` (or a
  format like `{ "decimals": 1, "suffix": " pts" }`). `previous` instead of `delta` computes the
  change; `note` writes a line under a figure with no change; `good: "down"` for rates where
  up is bad.
- **Leave colors and fonts alone.** The Alpaca style is the default: navy `#082959` ink on
  `#F4F8F7`, five navy-to-ice blues for series (the 6th on goes gray, so keep 5 or fewer per
  chart, or `highlight` one), ice-to-navy ramps, Geist and Geist Mono. Magenta `#DC008D` is only
  for the one thing a chart `highlight`s; never ask for it anywhere else. The same entity keeps the
  same color in every chart.
- `locale: "en"` for English formats (the default is Spanish, `1.234,5`).

### A board, or a story

Pick the shape from what the person needs:

- **A board** (the spec above): numbers to check at a glance, a monitor, a scorecard. KPIs on top,
  the main chart wide, the rest in balanced rows.
- **A story**, like an Our World in Data article: when the page has to explain what changed, where
  and why it matters, or goes out alone to readers who were not in the conversation. Add `intro`
  and `sections`:

```json
{
  "locale": "en",
  "title": "Ñuble is the fastest-growing region in the south",
  "subtitle": "Sales by month, region and channel, 2024–2025, CLP millions",
  "source": "Commercial ERP",
  "data": [ ... ],
  "intro": "Southern sales grew 19% in 2025. The rise was uneven: Ñuble grew 37% …",
  "kpis": [ ... ],
  "filters": ["region", "channel"],
  "sections": [
    { "title": "Ñuble grew 37% in 2025, faster than any other region",
      "text": "All four regions sell more than a year ago, but Ñuble started lower …",
      "charts": [{ "type": "line", "x": "month", "y": "sales", "series": "region", "highlight": "Ñuble",
                   "title": "Monthly sales by region", "subtitle": "CLP millions" }] },
    { "title": "Online is the only channel growing strongly",
      "text": "Stores and wholesale grow little.",
      "insight": "The online share went from 32% in 2024 to 36% in 2025.",
      "charts": [{ "type": "bar", "x": "channel", "y": "sales", "series": "year",
                   "title": "Sales by channel and year", "about": "Net of returns." }] }
  ]
}
```

- Each section `title` is a **finding, as a sentence**, checked against the data, not a label
  ("Online is the only channel growing strongly", not "Channels"). `text` is one or two short
  paragraphs of plain text; `insight` is one sentence in a callout. 1–3 charts per section, 3–5
  sections.
- Every chart becomes a card with **Chart / Table / Sources** tabs (they work without
  JavaScript) and SVG/CSV downloads. Its `title` and `subtitle` go above it as text: give each a
  `subtitle` with the unit. `about` adds a longer note to its Sources tab. A chart's own `source`
  shows under it; the page `source` appears once at the end.
- `insights`: your own sentences (`["…", "…"]`) for the key-insights box at the top, or `true` to
  compute a few one-line findings from the data (the largest change, the leader and its share, a
  map's extremes). They are computed, not invented, but read them before publishing: drop any that
  is true yet beside the point. With no `intro` or section text, story mode computes them by
  itself; `false` turns them off.
- In a board, `"tabs": true` gives every chart the same tabs and downloads.

Charts that need a different table each (results by state, a history, a ranking) carry their own
`data`; then there is no shared `data` and no `filters`.

Large tables: write field names once (`[["mes", "region", "ventas"], ["2025-01", "Biobío", 1240], …]`
or columns `{ "mes": [...], "ventas": [...] }`). Aggregate first if there are more than ~50,000 rows.

### Examples

`examples/` in this skill has three complete specs with real, sourced data. Read the one closest to
the request before writing a new spec, and build it to see the result:

| File | Shows |
|---|---|
| `us-midterms-2026.json` | English. Fixed KPIs with absolute changes, a history bar with one `highlight`, two US maps colored by a text result with `colors` pinned per party, a `dumbbell`, a paginated `table`. |
| `chile-desempleo-juvenil.json` | Spanish, **a story**: `intro`, four `sections` with a headline and text each, a callout `insight`, chart cards with tabs. A long monthly series with three groups, KPIs with sparklines (`trend`), two `dumbbell`s with `diff`, a Chile `choropleth`, an `area`, one chart with its own `source`. |
| `neurips-2026.json` | English, a board with `"tabs": true`. A wide table (`y: ["Submissions", "Accepted"]`), `span` to set widths, a ranking with `highlight`, a two-level `treemap`, a text `table`. |

## 2. Build the page

```bash
node <skill>/scripts/dashboard.cjs board.json -o <scratchpad>/<name>.html --title "Ventas regionales"
```

`<skill>` is this skill's folder. The script runs the same checks as `safeDashboard`:

- `error: …` lines and exit 1 → apply each `→ fix` to `board.json` and run it again. Never publish
  a dashboard with errors.
- `optional: …` lines are proposals. Take one only when it solves a problem the person has; do not
  change chart types or text just to silence them.
- `--title` names the page: 2–4 words, what the dashboard is about ("Ventas regionales"), in the
  person's language.
- `--lint` prints the report as JSON without building; `--schema` prints every dashboard option.

The page already meets the Artifact page contract: `<title>`, color tokens on `:root` with a dark
variant (the Alpaca navy window), an explicit background, a 16 px gutter and no horizontal scroll
at phone width.

## 3. Live data (only when the data must stay current)

When the numbers come from a source that changes (a database, a connector, rows people add),
build with `--live`:

```bash
node <skill>/scripts/dashboard.cjs board.json -o <scratchpad>/<name>.html --title "Ventas en vivo" --live
```

1. Keep a small sample of real rows in `board.json`'s `data`, with every field the charts use: the
   build validates against it.
2. Load the `artifact-capabilities` skill and find the call that reads the source.
3. In the page, fill `window.loadData = async function () { … return rows; }`. Return rows in
   the same shape as the sample (any accepted table shape works). Returning `null` keeps the
   sample. A thrown error shows a plain message in place of the dashboard.
4. Publish with the capability the call needs (`capabilities` on the Artifact publish).

The Alpaca loader stays on screen until `loadData` resolves.

## 4. Publish

Publish the HTML with the Artifact tool: `file_path` = the built page, `icon: "chart"`, and a
one-sentence `description`. Give the person the link and one line on what is in it.

To change it later, edit `board.json`, build to the **same** path and publish that path again (same
URL). For an artifact from an earlier conversation, read it first and publish with its `url`.

## 5. Loading states

Anything that waits shows the Alpaca loader, never a generic spinner or a skeleton. The built page
does it for you. If you write extra markup around the dashboard, use the library:

```js
el.innerHTML = alpacaChart.loader({ label: 'cargando datos' });   // the icon, light running over its facets
el.innerHTML = alpacaChart.loader({ kind: 'spinner' });           // six triangles, inline, in the text color
```

## 6. Before you hand it over

- The script exited 0 and printed `✓ <file> · N kB` (well under 16 MB; maps add ~185 kB).
- Every chart answers one question and has 5 series or fewer, or a `highlight`.
- In a story, every section headline is a sentence with a finding, and every computed insight
  still says something worth reading.
- Every number in a title or KPI matches the data, and the `source` names where it came from.
- Numbers use the person's locale.
- If you can, open the page and look at it in light and dark (`<html data-theme="dark">`).
