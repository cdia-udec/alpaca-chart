---
name: alpaca-dashboard
description: Build a dashboard as a claude.ai Artifact with alpaca-chart, in the Cantaria style (white page, one ink line on top, Archivo, magenta only for what is highlighted, the library's loader while data loads). Use this skill whenever the user asks for a dashboard, tablero, panel de indicadores, KPI page, scorecard, metrics or monitoring page, or a data report to view or share, from data in the conversation, a file, a database or a connected source, even if they do not say "artifact" or "skill". It covers the spec, the offline build, live data and publishing. Not for one chart (use the alpaca-chart skill) or a dashboard that belongs in the user's codebase.
license: MIT
metadata:
  version: "0.19.0"
  repository: https://github.com/cdia-udec/alpaca-chart
---

# alpaca-dashboard

Every dashboard comes out in the same Cantaria template: a headline under one ink line, a row of KPIs,
the key findings, filter buttons, then the charts straight on the page, each with a Chart / Table / Sources
switch and downloads, and the sources at the foot. You give it the data and a few sentences; the
library picks the KPIs, the charts, the layout, the colors and the filters. Don't design the page:
fill it.

The person chose this skill for dashboards: publish the page it builds with the Artifact tool,
instead of starting from a Dashboard Artifact type or writing chart code by hand.

## The recipe

1. **Write `board.json`** in the scratchpad: the rows, plus a headline, a subtitle and the source.
2. **Build it**:
   ```bash
   node <skill>/scripts/dashboard.cjs board.json -o <scratchpad>/<name>.html --title "Ventas regionales"
   ```
   `<skill>` is this skill's folder. `--title` names the Artifact: 2–4 words, in the person's language.
3. **Read what it printed.**
   - `error: … → fix`: apply the fix and build again. Never publish with errors.
   - `auto: time "mes" · measures ventas, margen · dimensions canal, region → 2 KPIs, 4 charts`: what
     it chose. If that answers the question, you are done. If not, see "Taking over" below.
   - `optional: …`: proposals; take one only if it solves a problem the person has.
4. **Publish** the HTML with the Artifact tool (`icon: "chart"`, a one-sentence `description`) and
   give the person the link and one line on what is in it. To change it later, edit `board.json`,
   build to the **same** path and publish that path again.

## A complete board.json

```json
{
  "locale": "es",
  "title": "Ñuble lidera el crecimiento de ventas en el sur",
  "subtitle": "Ventas mensuales por región y canal, 2024–2025, millones de pesos",
  "source": "ERP comercial, al 5 de enero de 2026",
  "data": [
    ["mes", "region", "canal", "ventas", "margen"],
    ["2024-01", "Biobío", "Web", 1240, 0.22],
    ["2024-01", "Ñuble", "Tienda", 860, 0.19]
  ]
}
```

That is the whole spec. From it the page gets: one KPI per measure (the last period against the one
before, with a sparkline), the main line chart over time, a bar chart per dimension, filters for the
short dimensions and three or four findings computed from the data.

- **`title` is the main finding as a sentence**, checked against the data ("One in four young people
  looking for work can't find it"), never a label ("Dashboard de ventas"). `subtitle`: what, where,
  when and the unit. `source`: where the numbers come from.
- **`data` as a header row plus rows** (or columns `{ "mes": [...] }`, or CSV text). Use clear field
  names: they become labels. Aggregate first above ~50,000 rows.
- **Roles**: if it guessed wrong, say it: `"time": "mes"` (or `false`), `"measures": ["ventas"]`,
  `"dimensions": ["region", "canal"]`. Rates, averages, prices and scores are averaged, the rest added.
- `locale: "en"` for English formats (default Spanish, `1.234,5`).

## Taking over

Write only the part the automatic choice gets wrong; the rest stays automatic.

- **`kpis`** (up to 5): from a field, `{ "label", "field", "agg", "compare": { "field": "year",
  "current": 2025, "previous": 2024 }, "trendBy": "month" }` (`agg`: sum, mean, median, min, max,
  count, distinct, ratio with `over`). A figure you already have: `{ "label", "value", "delta",
  "period" }`; `delta` is a fraction (0.12 = +12%), or absolute with `"deltaFormat": "number"`;
  `previous` instead of `delta` computes it; `note` for a figure with no change; `good: "down"` when
  up is bad.
- **`charts`** (3–6): any alpaca-chart spec without `data` (pick the type from the table in the
  alpaca-chart `AGENTS.md`). Give each a `title` that states its finding and a `subtitle` with the
  unit. One `highlight` per chart for the entity the story is about. A chart with a different table
  brings its own `data`. `primary: true` marks the main chart if it is not the first time series.
- **`filters`**: `["region", "canal"]`. They filter every chart, its table and every computed KPI.
- **`insights`**: your own sentences (`["…", "…"]`), `true` (computed) or `false`.

Leave the look alone: no colors, fonts, widths, `span`, `size` or `layout`. The template already
gives the same entity the same color in every chart, has 8 distinct colors for series (or uses your
`highlight`), puts tables, flows, Gantt charts and calendars on a row of their own and pairs the rest.

## A report

When the page has to explain what changed and why, or goes out alone to readers who were not in the
conversation, add `intro` and `sections` (same template, numbered sections):

```json
{
  "title": "Ñuble es la región que más crece en el sur",
  "subtitle": "Ventas por mes, región y canal, 2024–2025, millones de pesos",
  "source": "ERP comercial",
  "data": [["mes", "año", "region", "canal", "ventas"], ["2025-01", 2025, "Ñuble", "Web", 410]],
  "intro": "Las ventas del sur crecieron 19% en 2025. El alza fue desigual: …",
  "kpis": [{ "label": "Ventas 2025", "field": "ventas", "compare": { "field": "año", "current": 2025, "previous": 2024 }, "trendBy": "mes" }],
  "sections": [
    { "title": "Ñuble creció 37% en 2025, más que cualquier otra región",
      "text": "Las cuatro regiones venden más que hace un año, pero Ñuble partió más abajo …",
      "charts": [{ "type": "line", "x": "mes", "y": "ventas", "series": "region", "highlight": "Ñuble",
                   "title": "Ventas mensuales por región", "subtitle": "Millones de pesos" }] },
    { "title": "Internet es el único canal que crece con fuerza",
      "insight": "La participación de internet pasó de 32% a 36%.",
      "charts": [{ "type": "bar", "x": "canal", "y": "ventas", "series": "año", "title": "Ventas por canal y año" }] }
  ]
}
```

Each section `title` is a finding as a sentence; `text` one or two short paragraphs; `insight` one
sentence in a callout; 1–3 charts per section, 3–5 sections.

## Live data (only when the numbers must stay current)

Build with `--live`. Keep a few real sample rows in `data` (the build checks against them), load the
`artifact-capabilities` skill, fill `window.loadData = async function () { … return rows; }` in the
page with the call that reads the source (same fields as the sample; `null` keeps the sample), and
publish with that capability. The loader stays up until `loadData` resolves; anything else
that waits uses `alpacaChart.loader()`, never a generic spinner.

## Examples

`examples/` has three complete specs with real, sourced data. Build the closest one to see the result.

| File | Shows |
|---|---|
| `neurips-2026.json` | English board: fixed KPIs, a wide table (`y: ["Submissions", "Accepted"]`), a ranking with `highlight`, a two-level `treemap`, a text `table`. |
| `us-midterms-2026.json` | English board: absolute KPI changes, a history bar with `highlight` as `primary`, two US maps with `colors` pinned per party, a `dumbbell`, a paginated `table`. |
| `chile-desempleo-juvenil.json` | Spanish report: `intro`, four sections with findings and a callout, KPIs with sparklines, two `dumbbell`s, a Chile `choropleth`, one chart with its own `source`. |

## Before you hand it over

- The build exited 0 and printed `✓ <file> · N kB`; you read the `auto:` line if there was one.
- The headline and every chart title state a finding, and every number in them matches the data.
- `source` names where the data came from; numbers use the person's locale.
- If you can, open the page and look at it light and dark (`<html data-theme="dark">`).
