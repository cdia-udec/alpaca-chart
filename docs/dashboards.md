# Dashboards

`dashboard(spec)` turns a handful of chart specs into a finished, self-contained HTML dashboard. Like a single chart, the design decisions come built in: you say what goes on the page, and the library decides where and how.

```js
import { dashboard } from 'alpaca-chart';
import { writeFileSync } from 'node:fs';

writeFileSync('sales.html', dashboard({
  title: 'How are southern sales doing?',
  subtitle: 'Sales by month, region and channel, 2024–2025, CLP millions',
  source: 'Commercial ERP',
  updated: '2026-01-05',
  locale: 'en',
  data: sales,                              // shared rows
  kpis: [
    { label: 'Sales 2025', field: 'sales', agg: 'sum', format: 'compact',
      compare: { field: 'year', current: 2025, previous: 2024 }, trendBy: 'month' },
    { label: 'Orders 2025', field: 'orders', agg: 'sum', format: 'compact',
      compare: { field: 'year', current: 2025, previous: 2024 } },
    { label: 'Online share', value: 0.361, delta: 0.13, format: 'percent', period: 'vs 2024' },
  ],
  filters: ['region', 'channel'],
  charts: [
    { type: 'line', x: 'month', y: 'sales', series: 'region', highlight: 'Ñuble',
      title: 'Ñuble grew 37% this year, faster than any other region' },
    { type: 'choropleth', geo: 'chile', key: 'region', value: 'sales', fitTo: ['Biobío', 'Ñuble', 'Maule', 'Araucanía'],
      title: 'Biobío makes 36% of sales' },
    { type: 'bar', x: 'channel', y: 'sales', series: 'year',
      title: 'Online is the only channel growing strongly' },
    { type: 'treemap', path: ['region', 'channel'], value: 'sales',
      title: 'Physical stores are still half the business' },
  ],
}));
```

The page works without JavaScript: every chart is drawn on the server, so it opens in any browser, prints and converts to PDF. When the browser build is available (it is, in Node), the page also gets tooltips, map zoom and live filters. In a web app, `renderDashboard('#board', spec)` draws the same dashboard into an element.

## What it decides for you

These defaults come from dashboard design practice: Stephen Few's *Information Dashboard Design*, the Z-pattern of reading, and what makes business dashboards hard to read.

| Rule | What alpaca-chart does |
|---|---|
| **Size** | Any number of charts fits; above 6 charts or 5 KPIs `lintDashboard` suggests (without blocking) splitting into pages. |
| **Numbers first** | KPIs go in one row at the top, at most 5 (warning above). Each one has a label, the figure, its change with an arrow **and** a sign (never color alone), the comparison period and an optional sparkline. |
| **Z-pattern reading** | The main chart comes right after the KPIs, at full width: the one marked `primary: true`, or else the first time series. |
| **Full rows, no holes** | A 12-column grid in balanced rows: 2 charts → 6 + 6 (8 + 4 when one is wide), 3 → 4 + 4 + 4, 4 → two rows of two, 5 → 3 + 2. Panels in a row share a height. |
| **Width follows the chart** | Time series, Gantt charts, heatmaps and flows read left to right, so they get wide panels. Donuts, KPIs and short rankings get narrow ones. Chile's map gets a narrow column. |
| **Same thing, same color** | One color map across every chart: "Ñuble" is the same color in the line, the treemap and the bars. `colors` pins colors for the whole page. |
| **One voice** | One theme, locale and typeface for every panel. The source appears once, at the bottom; a chart keeps its own source only when it differs. |
| **Filters as buttons** | `filters` become buttons when a field has up to 6 values, and a dropdown when it has more. They filter every chart that has the field, recompute the KPIs and say what is filtered in each subtitle. A filter on a chart's `time` field moves that chart to the chosen period. |
| **Phones** | One column in reading order; KPIs in two columns. |
| **Print** | Panels don't break across pages; the filter bar is not sticky on paper. |

## Spec

| Option | Meaning |
|---|---|
| `title`, `subtitle` | Optional. A heading for the page and a line under it. |
| `source`, `updated`, `note` | Footer and header metadata. |
| `locale`, `theme`, `font`, `palette` | Applied to every chart (`theme: "noche"` for a dark dashboard). |
| `data` | Shared rows. Charts without `data` use them; computed KPIs and filters work on them. |
| `kpis` | `[{ label, value, delta, period, trend, good, format }]` (fixed) or `[{ label, field, agg, over, scale, compare, trendBy, format }]` (computed). `agg`: `sum`, `mean`, `median`, `min`, `max`, `count`, `distinct`, `ratio` (with `over`). `compare: { field, current, previous }` shows the current period and its change. `trendBy: "month"` draws the sparkline. |
| `charts` | Chart specs, as in `plot()`. Per chart: `primary: true`, `size: "full" \| "large" \| "medium" \| "small"` or `span` (of 12). |
| `filters` | `["region"]` or `[{ field, label, control: "buttons" \| "select", value }]`. |
| `layout` | `"auto"` (default), `"executive"` (main chart full width, then pairs) or `"grid"` (equal panels). |
| `colors` | `{ "Biobío": "#3A47B8" }` for every chart. |
| `intro` | Story mode: opening paragraph(s), plain text. |
| `sections` | Story mode: `[{ title, text, insight, kpis, charts, note, id }]`. A headline that states a finding, its text, an optional callout, its KPIs and charts. |
| `insights` | `["sentence", …]`, `true` (computed from the data) or `false`. |
| `tabs` | Chart cards with Chart / Table / Sources tabs and downloads (default: on in story mode). Per chart: `tabs: false`, and `about` for the Sources tab. |

## Story mode: a dashboard that reads like an article

A dashboard answers "how are we doing?" at a glance. Sometimes the page has to explain instead: what changed, where, and why it matters, the way an Our World in Data article or a newspaper data story does. Add `intro` and `sections` and the same call lays the page out as an article:

```js
dashboard({
  title: 'Ñuble is the fastest-growing region in the south',     // the main finding
  subtitle: 'Sales by month, region and channel, 2024–2025, CLP millions',
  source: 'Commercial ERP', updated: '2026-01-05', locale: 'en',
  data: sales,
  intro: 'Southern sales grew 19% in 2025. The rise was uneven: …',
  kpis: [ /* as before */ ],
  filters: ['region', 'channel'],
  insights: true,                                                  // key insights computed from the data
  sections: [
    {
      title: 'Ñuble grew 37% in 2025, faster than any other region', // a finding, as a sentence
      text: 'All four regions sell more than a year ago, but …',     // one or two short paragraphs
      charts: [{ type: 'line', x: 'month', y: 'sales', series: 'region', highlight: 'Ñuble',
                 title: 'Monthly sales by region', subtitle: 'CLP millions' }],
    },
    {
      title: 'Online is the only channel growing strongly',
      text: 'Stores and wholesale grow little …',
      insight: 'The online share went from 32% in 2024 to 36% in 2025.', // a "Key insight" callout
      charts: [{ type: 'bar', x: 'channel', y: 'sales', series: 'year',
                 title: 'Sales by channel and year', about: 'Net of returns.' }],
    },
  ],
});
```

What you get:

| Part | What it does |
|---|---|
| **Header** | The title as a headline, the subtitle as a dek, then a byline with the update date and source. |
| **Intro** | `intro`: plain text in a reading column of about 65 characters (a list, or paragraphs separated by a blank line). Charts stay wider than the text. |
| **Key insights** | `insights: ["…", "…"]` shows your sentences in a box at the top. `insights: true` computes a few modest one-line findings from the data, one per chart, each linked to its chart: the largest change between the first and last period (in points for rates), who leads and their share of the total (only when adding up makes sense), a map's highest and lowest, a dumbbell's widest gap. Nothing is invented: a chart with nothing safe to say gives nothing, and the box says the findings were computed. By default they appear in story mode only when you wrote no text; `insights: false` turns them off. Locale-aware (es, en, pt, fr, de). |
| **Sections** | Each `{ title, text, insight, kpis, charts, note, id }` is a numbered section: a headline that states the finding (a sentence, not a label: `lintDashboard` flags headlines of fewer than four words), its paragraph, an optional callout, its own KPIs, then its charts in the author's order. |
| **Chart cards** | Every chart becomes a card: its `title` and `subtitle` in HTML above the chart (they wrap like text), and tabs below it: **Chart**, **Table** (the data the chart shows, aggregated like the chart, up to 400 rows in a scrollable box) and **Sources** (source, note, the chart's `about`, the rows and fields, the update date). The tabs are radio buttons and CSS, so they work without JavaScript and in a static file. With JavaScript, **SVG** and **CSV** downloads appear. A chart's own `source` shows under it; the page's source appears once, at the end, under "Sources and notes". |
| **Filters** | The same `filters`, drawn as chips. They filter every chart, its table and every computed KPI, in every section. |
| **Rhythm** | Generous space between sections, a 12-column grid inside each one (a narrow chart alone in its row stops at 800 px), one column on phones with no horizontal scroll, and for print: charts only, no tabs, cards kept whole. |

Top-level `kpis` and `charts` still work in story mode and go before the first section. Colors stay shared across sections: "Ñuble" is the same color in every chart on the page.

The cards also work in a classic dashboard: `tabs: true` gives every chart the Chart / Table / Sources tabs and the downloads, and `insights: true` adds the key-insights box under the KPIs. `tabs: false` on one chart leaves that one as a plain chart.

## For agents

```js
import { safeDashboard, toolDefinition } from 'alpaca-chart';

const tool = toolDefinition({ kind: 'dashboard' });   // JSON Schema of the dashboard spec
const { ok, html, errors, warnings, suggestions } = safeDashboard(input);
```

`safeDashboard` never throws. It reviews the dashboard as a whole (too many charts or KPIs, several pies, mixed themes, filters on fields no chart has, panels without a title) and every chart in it, tagging each issue with the chart's number and title so the model knows which one to fix. `planDashboard(spec)` returns the layout decisions (panels, widths, rows, colors, filters) without drawing anything.
