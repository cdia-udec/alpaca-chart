# Dashboards

`dashboard(spec)` turns data into a finished, self-contained HTML dashboard. Every dashboard comes out in the same Alpaca template, so they all look alike and all work the same way: you bring the data and a few sentences, and the library decides the rest.

```js
import { dashboard } from 'alpaca-chart';
import { writeFileSync } from 'node:fs';

writeFileSync('sales.html', dashboard({
  title: 'Ñuble leads sales growth in the south',             // the main finding, as a sentence
  subtitle: 'Monthly sales by region and channel, 2024–2025, CLP millions',
  source: 'Commercial ERP',
  locale: 'en',
  data: sales,                                                 // that is enough
}));
```

With only `data` the dashboard builds itself: it finds the time field, the measures and the dimensions, and picks the KPIs, the main chart, the breakdowns, the filters and a few findings computed from the data. Anything you write (`kpis`, `charts`, `filters`) takes over from what it would pick.

The page works without JavaScript: every chart is drawn on the server, so it opens in any browser, prints and converts to PDF. With the browser build (always there in Node) it also gets tooltips, map zoom and live filters. In a web app, `renderDashboard('#board', spec)` draws the same dashboard into an element.

## The template

One layout for every dashboard and every report:

| Part | What it is |
|---|---|
| **Band** | A navy band across the top: an eyebrow (Dashboard or Report, the update date, the number of charts), the `title` as a headline, the `subtitle` and the `source`. |
| **KPIs** | Up to 5 cards that sit on the edge of the band: label, figure, change in a pill with an arrow **and** a sign (never color alone), the comparison period and a sparkline. |
| **Intro and key insights** | `intro` in a reading column; the key insights as a numbered card, each one linked to its chart. |
| **Filters** | Chips (a dropdown above 6 values), sticky at the top while you scroll. |
| **Cards** | Every chart is a white card on the pale ground: its title and subtitle in HTML, a Chart / Table / Sources switch on the right (it works without JavaScript) and SVG / CSV downloads. |
| **Sections** | In a report, numbered sections: a headline that states a finding, its text, an optional callout, its KPIs and its cards. |
| **Footer** | Sources and notes, once. |

Rows are worked out for you on a 12-column grid: the main chart (the first time series, or `primary: true`) goes full width; tables, flows, Gantt charts, calendars and two-level treemaps get a row of their own; the rest go in pairs, or three narrow ones together. The same entity keeps the same color in every chart. On phones it is one column with KPIs in two; on paper, no filters, no switches and cards kept whole. In the dark the ground is Alpaca navy and the cards a lighter blue.

## The automatic dashboard

| Role | How it is found | `spec` hint |
|---|---|---|
| Time | The first date or year field (or a numeric field called year, month, period…). | `time: "month"` or `false` |
| Measures | Numeric fields that are not ids or coordinates (up to 4). Rates, averages, prices and scores are averaged; the rest are added up. | `measures: ["sales", "margin"]` |
| Dimensions | Text fields with 2 to 60 values, fewest first (up to 4). | `dimensions: ["region", "channel"]` |

From those roles: one KPI per measure (the last period against the one before, with its trend), the main line chart by the shortest dimension, a bar chart per dimension (top 10 when there are more), the second measure by another dimension, a scatter when there is no time, and filters on the dimensions with up to 8 values. Findings are on (`insights: true`). `auto: false` turns all of it off. The build script prints what it chose (`auto: time "mes" · measures … → 2 KPIs, 4 charts`).

## Spec

| Option | Meaning |
|---|---|
| `title`, `subtitle`, `source` | The headline (a finding), what, where and when, and where the numbers come from. |
| `updated`, `note`, `kicker` | The date in the eyebrow, a footer note, and the eyebrow's first word (default Dashboard / Report). |
| `locale`, `theme`, `font`, `palette` | For every chart (`theme: "noche"` for dark). |
| `data` | Shared rows. Charts without `data` use them; KPIs and filters work on them. |
| `time`, `measures`, `dimensions`, `auto` | Hints for the automatic dashboard, or `auto: false`. |
| `kpis` | Fixed: `[{ label, value, delta, previous, period, note, trend, good, format, deltaFormat }]`. Computed: `[{ label, field, agg, over, scale, compare, trendBy, format }]`. `agg`: `sum`, `mean`, `median`, `min`, `max`, `count`, `distinct`, `ratio` (with `over`). `compare: { field, current, previous }`; `trendBy: "month"` draws the sparkline. A rate compared with `deltaFormat: "points"` changes in points ("+0.4 pts"); a change that rounds to zero reads "no change". |
| `charts` | Chart specs, as in `plot()`. `primary: true` marks the main one; `about` adds a note to its Sources view; `tabs: false` leaves it without the switch. |
| `filters` | `["region"]` or `[{ field, label, control: "buttons" \| "select", value }]`. |
| `colors` | `{ "Biobío": "#2E5297" }` for every chart. A measure by its field name too: `{ "sales": "#2E5297" }`. |
| `intro`, `sections` | A report: opening paragraphs, and `[{ title, text, insight, kpis, charts, note, id }]`. |
| `insights` | `["sentence", …]`, `true` (computed) or `false`. |

Older layout options still work but are no longer needed: `span` and `size` per chart, `layout: "executive" | "grid"`, `tabs: true`, and `cards: false` for the plain charts of earlier versions.

## A report

When the page has to explain what changed and why, add `intro` and `sections`. Same template, with numbered sections:

```js
dashboard({
  title: 'Ñuble is the fastest-growing region in the south',
  subtitle: 'Sales by month, region and channel, 2024–2025, CLP millions',
  source: 'Commercial ERP', locale: 'en',
  data: sales,
  intro: 'Southern sales grew 19% in 2025. The rise was uneven: …',
  kpis: [{ label: 'Sales 2025', field: 'sales', compare: { field: 'year', current: 2025, previous: 2024 }, trendBy: 'month' }],
  sections: [
    { title: 'Ñuble grew 37% in 2025, faster than any other region',   // a finding, as a sentence
      text: 'All four regions sell more than a year ago, but …',
      charts: [{ type: 'line', x: 'month', y: 'sales', series: 'region', highlight: 'Ñuble',
                 title: 'Monthly sales by region', subtitle: 'CLP millions' }] },
    { title: 'Online is the only channel growing strongly',
      insight: 'The online share went from 32% in 2024 to 36% in 2025.',
      charts: [{ type: 'bar', x: 'channel', y: 'sales', series: 'year', title: 'Sales by channel and year' }] },
  ],
});
```

Computed findings (`insights: true`, and by default in a report with no text of its own) are modest one-line facts from the data: the largest change between the first and last period (in points for rates), who leads and their share (only when adding up makes sense), a map's highest and lowest, a dumbbell's widest gap. Nothing is invented, and the card says they were computed. `lintDashboard` flags section headlines that read like labels.

## For agents

```js
import { safeDashboard, toolDefinition } from 'alpaca-chart';

const tool = toolDefinition({ kind: 'dashboard' });   // JSON Schema of the dashboard spec
const { ok, html, plan, errors, warnings, suggestions } = safeDashboard(input);
```

`safeDashboard` never throws. When a chart cannot be drawn, `ok` is `false` and its error says which one (`{ code, message, fix, chart }`, counting from 0); `html` still has the rest of the page. It reviews the dashboard as a whole (too many charts or KPIs, several pies, mixed themes, filters on fields no chart has) and every chart in it, tagging each issue with the chart's number and title. `planDashboard(spec)` returns the decisions (panels, widths, rows, colors, filters and, for an automatic dashboard, `auto: { time, measures, dimensions }`) without drawing anything.
