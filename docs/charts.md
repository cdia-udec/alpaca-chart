# Chart reference

Every chart takes a spec with `data` (rows) plus field names for each role. The options below are specific to each type; the [common options](#common-options) apply to all of them. Every option is also described in [`schema.json`](../schema.json).

## Common options

| Option | Meaning |
|---|---|
| `type` | Chart type or alias. Omit (or `"auto"`) to infer it from the data. |
| `data` | Array of row objects. Also header + rows `[["region", "sales"], ["Biobío", 1240]]` (or `{ columns, rows }`), columns `{ region: [...], sales: [...] }`, CSV/TSV text, `{ A: 1, B: 2 }` and arrays of numbers. |
| `title` | Optional. Drawn above the chart; wraps, never truncated. Title, subtitle, source and legend add height: the plot keeps its size, unless you fix `height` or `aspect`. |
| `subtitle` | Optional. How to read the chart: measure, unit, period. |
| `source` | Optional. Data source, shown small at the bottom right. |
| `ariaLabel` | The accessible name (the `aria-label` a screen reader reads) without drawing a title. Default: `title`, or a sentence written from the data ("Bar chart of sales by region…") when there is none. |
| `idPrefix` | Base of the SVG's internal ids: aria description, clip paths, gradients, hatch patterns, arrow markers (on maps also the clip path and the no-data pattern); each becomes `<idPrefix>-<kind>`. Without it, every id carries a hash of what the chart draws, colors left out (skins and `var(--x)` colors keep the same ids): two charts that draw differently never share an id, and the same chart gives the same ids in every build. Set it when the same chart appears twice on a page, or when ids must not change with the data; facet panels get `-0`, `-1`… |
| `series` / `hue` | Field that splits the data into colored groups. |
| `highlight` | One name or a list: emphasize these, mute the rest. |
| `colors` | `{ "name": "#hex" }` to pin an entity's color. |
| `format`, `xFormat`, `yFormat` | `"number" \| "compact" \| "percent" \| "currency" \| "integer"` or `{ prefix, suffix, decimals, currency }`. From JavaScript, also a function `(value) => string`: your own number rules for labels, tooltips and axis ticks. In `line`, `area` and `bar`, `yFormat` writes only the value-axis ticks and `format` the labels and tooltips (`yFormat` defaults to `format`). |
| `locale` | `"es"` (default: `1.234,5`), `"en"` (`1,234.5`), `"pt"`, `"fr"` (`1 234,5`), `"de"`, or `"auto"`: recognized from the title, subtitle, column names and categories. Tables use `"auto"` when `locale` is omitted. |
| `xLabel`, `yLabel` | Axis titles (horizontal, never rotated). `""` drops the title and frees its space. |
| `xScale`, `yScale` | `"log"` where it makes sense. Bars stay linear, because their length starts at 0, and `lint` says so. |
| `xDomain`, `yDomain` | Fixed `[min, max]`: two numbers, or two dates. Anything else is an error. `valueDomain` does the same for the value axis of box, violin, strip, swarm, point and radar. |
| `refLines` | `[{ y: 600, label: "Target" }]` (or `x`, or `value` for bars). `"mean"` and `"median"` compute the value: `[{ y: "mean" }]`, in scatter, `regplot`, `jointplot`, `hist`, `kde`, `ecdf` and `dumbbell`. |
| `facet` (`col`), `columns`, `sharey`, `sharex` | Small multiples, one panel per value; `row` + `col` make a grid of two fields. `sharey: "span"` gives every panel the same span with its own floor, and the same plot size in pixels (axis margins and end-label room are matched across panels), so a slope means the same change in each; `panelNote: 'field'` writes a line under each panel name, and every panel reserves the room it needs, so panels never overlap and keep equal plot heights; `panelColor: true` writes each panel name in its series colour (or `{ panel: color }`, or a function `(panel, rows) => color`); panels leave room for their y tick labels as a lone chart does, the same in every panel; an annotation with `panel` goes only to that panel; `legend: false` hides the shared legend. More in [Panels](#panels-one-chart-per-value). |
| `plots` | Different charts in one SVG. See [Subplots](#subplots-different-charts-in-one-figure). |
| `time`, `timeValue` | One period at a time: the latest by default, or `timeValue`. The period is appended to the subtitle. |
| `slider`, `play` | Browser time controls, **off by default**. `slider: true` adds period buttons when there are few periods (≤ 8) and a minimal slider when there are many; line and area charts get a two-handle range. `"buttons"` or `"slider"` force one; `play: false` hides the play button. |
| `compare` | With `time`: compare against `"previous"` (default), `"first"`, a given period, or `false`. |
| `theme`, `palette`, `ramp` | See [themes](themes.md). |
| `colorScale` (`cmap`) | Any matplotlib colormap (`"viridis"`, `"RdBu_r"`…) or your own list of colors. See [color scales](colorscales.md). |
| `font`, `textScale` | Typeface (Google Fonts name, CSS stack or `{ family, import }`) and a text-size multiplier (aliases `fontScale`, `labelScale`). Set them for every chart with `configure()`. |
| `width`, `height` | Pixels. Without `height` the plot area is about 440 px tall at 720 px wide, and title, legend and source are added to it. Height is automatic for horizontal bars, heatmaps, KPI tiles, and narrow treemaps, sunbursts and radars. When the content does not fit in `height`, the SVG grows before it cuts anything. |
| `aspect` | A fixed proportion for the whole SVG, title, legend and source included: `"16:9"` (960×540), `"4:3"` (800×600), `"1:1"` (720×720), `"4:5"` feed post (640×800), `"9:16"` / `"reel"` / `"story"` (540×960), any `"W:H"`, or a number (width / height). The plot fills what the header, legend and source leave; `width` (or `height`) alone scales the format, and `width` + `height` together win. The vertical formats are read on a phone: text 1.2–1.3× larger (unless you set `textScale`), the legend on top, long category names written above horizontal bars, more than 6 categories as rows, fewer axis ticks, the alluvial turned vertical. A chart whose content cannot fit (a map much wider than tall in a reel) is centered at scale with background around it: the proportion stays exact and nothing is cut. `table`, `kpi`, `spark` and `rail` are sized by their content and ignore it. |
| `padding` | Margin in px. Default 8 top and bottom, 0 at the sides. A number, `[vertical, horizontal]`, `[top, right, bottom, left]` or `{ top, right, bottom, left }`. |
| `legend` | Position: `"bottom"` (default: it shares its row with the source), `"top"`, `"left"`, `"right"`, or `false` to hide it. Side legends move to the bottom below 520 px. Setting a position also forces a legend where the chart would otherwise label lines directly. |
| `exclude` | One name or a list: drop these legend entries (series, first-level groups) and recompute axes, shares and layout. Colors stay fixed and the excluded entries stay in the legend, faded and struck through. |
| `context` | line/area with `facet`: the other panels' lines in gray behind each one, to compare without jumping. On by default with one line per panel; `false` removes them. |
| `empty` | What to write when `data` has no rows (`"No region passes 2,000"`): the title and the base line stay and the sentence takes the place of the marks, instead of an error. |
| `tooltip` | What each mark says on hover beyond its value: a list of fields (`"Field: value"` lines from the mark's rows), or `{ title, fields: [field \| { field, label, format }], text, replace }` where `text` is a field with pre-written lines, `replace: true` drops the default lines and `omit: ["Name"]` drops only the default lines with that name (the text before the colon: `"Scale"` drops "Scale: 0–40"; a `RegExp` from JS), or `false`. From JavaScript, also `(d) => text \| { title, lines }` with `d.rows`, `d.lines`. A mark made of several rows (a treemap group, a year with several series) shows a field only when its rows agree. |
| `href` | Treemap tiles, horizontal bar names and scatter dots link to the URL in this field (paths and http(s) only). |
| `sprite` | Path of an outlines file written once with `mapSprite(spec)`: regions become `<use>`, the page carries no geometry. |
| `spriteBase` | With `sprite`: regions with no data, tooltip or link are drawn by one `<use href="file#all">` instead of one each. |
| `xBands` | Shaded ranges of the x axis behind columns, lines and areas: `[{ from, to, label, color }]`. |

### Panels: one chart per value

`facet: "region"` draws the same chart once per value, on shared scales. `row` and `col` together draw a grid: one row per value of the first, one column per value of the second. Each axis title is written once for the whole grid, and all panels use one number format.

```js
plot({ type: 'line', data, x: 'month', y: 'sales', row: 'channel', col: 'region', sharey: 'row' });
```

| Option | Meaning |
|---|---|
| `columns` | Panels per row, with `facet`. |
| `facetOrder`, `rowOrder` | Order of the panels (or columns) and of the rows. |
| `sharex`, `sharey` | `true` (default): one scale. `"row"` / `"col"`: one per row or column. `false`: each panel its own. `sharey: "span"`: the same span, each with its own floor. |
| `panelHeight`, `panelGap` | Height of each panel, and px between panels (18). |

### Subplots: different charts in one figure

`plots` is a list of ordinary specs drawn in one SVG (it implies `type: "subplots"`). Each panel inherits `data`, the fields, `locale`, theme, palette and `highlight` from the outer spec, and overrides what it names. The same series has the same color in every panel, and panels that show the same series share one legend. The plot areas line up. On a phone the panels stack.

```js
plot({
  data, layout: ['AA', 'BC'], letters: true,
  plots: [
    { type: 'line', x: 'month', y: 'sales', series: 'region', title: 'Sales by month' },
    { type: 'bar', x: 'region', y: 'sales', title: 'Total' },
    { type: 'box', x: 'region', y: 'sales', title: 'Spread between months' },
  ],
});
```

| Option | Meaning |
|---|---|
| `plots` | The panels, up to 24. |
| `columns` | Panels per row. Inside a panel, `span` and `rowSpan` say how many columns and rows it takes. |
| `layout` | A mosaic instead of `columns`: one letter per panel, in order (A is `plots[0]`), `"."` for an empty cell: `["AAB", "CCB"]`. |
| `widths`, `heights` | Relative sizes of the columns and rows: `[2, 1]`. |
| `sharex`, `sharey` | `false` by default. `true`, `"row"` or `"col"` give panels one scale, labeled only on the outer ones. With `sharex`, a line over columns by year, month or date passes through the center of each column, and two panels of columns keep the same places. |
| `letters` | A letter before each panel title: `true` or `"a"` → a), `"A"` → A), `"(a)"` → (a). |
| `panelGap`, `panelHeight` | Px between panels (20) and height of each one. |

### In the browser

- **Tooltips** sit next to the hovered mark, never over the title or subtitle, and stay inside the chart. Their header takes the mark's color, with white or dark text depending on contrast.
- **Legend**: hovering a key highlights its marks; a click pins the highlight. **Shift + click** excludes that entry (click it again to bring it back). In treemaps and sunbursts a plain click zooms the whole plot to that category; click it again, a breadcrumb, or press Esc to go back.
- **Keyboard and touch**: with the chart focused, the arrow keys walk through its marks and Esc closes the tooltip or releases a pinned legend key. On a touch screen a tap reads a mark; on a map the first tap reads the region and the second zooms to it.

## Compare

### `bar` · `column` · `barplot` · `count` (`countplot`)

`x` category, `y` value. Columns for few short categories, horizontal bars when labels are long or there are many; values at the bar tips and no axis when every bar is labeled.

| Option | Meaning |
|---|---|
| `stack` | `true` stacks series; `"percent"` stacks to 100%; `"diverging"` and `"marimekko"` are [variants](#bar-variants). |
| `stackGap` | Stacked bars: px between segments (default `2`). `0` joins them: with many series the white gaps wash out the thin segments. |
| `horizontal` | Force orientation. |
| `sort` | `"desc"` (default for categories), `"asc"`, `"none"`, `"alpha"`. Years, dates, months, weekdays and age bands keep their natural order. |
| `order` | Your own category order, or series order when it names series. |
| `line` | Vertical bars: a field (or a list) drawn as a line with points over the bars, on the same axis. For another unit use [subplots](#subplots-different-charts-in-one-figure): there is no second axis. |
| `target` | A field with each bar's target, drawn as a tick across it. |
| `band` | `{ lower, upper, label }`: error bars from two fields. |
| `annotations` | `[{ x: "Maule", label: "Strike" }]`: a note over a category; with `to`, a shaded span. |
| `top` | Keep the N largest, fold the rest into "Other" (automatic past 40 categories). |
| `ci`, `errorbar`, `estimator` | `barplot`: mean ± 95% CI (`"ci"`), `"sd"` or `"se"` error bars. A sum has no interval. |
| `aggregate` | `"sum"` (default), `"mean"`, `"max"`, `"min"`, `"count"`, `"first"`, `"last"`. `countplot` counts rows. |
| `labels` | `true`, `false` or `"auto"`. `true` also writes the values of grouped bars. |
| `barWidth` | Max bar thickness in px. |
| `xGroup` / `yGroup` | Field that groups consecutive categories (either name works, in both orientations): a tinted band with the group name runs along the category axis, with a thin line between groups. Nothing is reordered, so set `sort: "none"` to keep your order. |
| `xTicks` / `yTicks` | `{ every: N }`: label every Nth category (thinned further only if labels still collide). A shown label is cut to the room of N categories, not of one. Date categories thin to calendar steps (months 1, 2, 3, 4, 6, 12…; years 1, 2, 5, 10…), measured on the label widths. |

The value axis always ends on the first round value at or above the largest bar, and that last tick is always labeled, also on a phone: the number of ticks follows the width of their labels.

**Missing values.** A missing value is never a zero: the bar is not drawn, the tooltip says `missingLabel` ("sin dato" / "no data") and `missingMark: "n/a"` writes it at the base. With `stack: "percent"`, a `format` function receives the share as a fraction (0–1).

**Diverging from a value.** `baseline: 100` draws each bar from 100 instead of 0, up or down (an index where Chile = 100). The axis, value labels, tooltips and `refLines` stay in the original scale (112, not +12), and a line marks the base: `baselineLabel: "Chile"` writes "Chile · 100" on it (above the bars when they are horizontal), and `false` drops it. It is ignored for stacked bars. Pick a round base, because the ticks are counted from it. Phones get the same chart, with the base label kept off the first bar.

### Bar variants

Five charts made of bars, each with a name of its own as `type`. They take the options of `bar`.

| `type` | Same as | What it draws |
|---|---|---|
| `pareto` | `pareto: true` | Bars from largest to smallest and the cumulative share, on one axis from 0 to 100% of the total. `pareto: 80` also draws that level and mutes the categories past it. |
| `funnel` | `mark: "funnel"` | Centered bars in the given order, with each step's share of the first and of the previous one. |
| `likert` | `stack: "diverging"` | Answers on a scale: one side left of zero, the other right, the neutral one split in two. Name the answers from one extreme to the other in `order`. Shares of each row, unless `normalize: false`. |
| `marimekko` | `stack: "marimekko"` | Column width is the category's total and segment height its share, so areas compare. |
| `lollipop` | `mark: "lollipop"` | A thin stem and a dot instead of a bar, in either orientation. |

```js
plot({ type: 'pareto', data, x: 'reason', y: 'complaints', pareto: 80 });
plot({ type: 'likert', data, x: 'statement', y: 'people', series: 'answer',
  order: ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'] });
```

### `waterfall` (`waterfallchart`, `cascada`)

How a total builds up: `x` is the step and `y` its change. Each bar starts where the last one ended; rises, falls and totals have their own colors.

```js
plot({ type: 'waterfall', data, x: 'item', y: 'amount', start: 120, startLabel: 'Opening balance', totalLabel: 'Closing balance' });
```

| Option | Meaning |
|---|---|
| `start`, `startLabel` | An opening balance (a number) and its name. |
| `total` | Which rows are totals, drawn from zero: a field that marks them, or a list of names. A final total is added unless the last row is one; `false` adds none. |
| `totalLabel` | Name of the total it adds. |
| `horizontal`, `barWidth` | Force the orientation; widest a bar can be, in px. |
| `missingLabel` | What a step without a value says ("no data"). |

## Time

### `line` · `area`

`x` date (`"2024-03"`, `"2024-03-15"`, `Date`), year or number; `y` value or list of fields (wide table → series).

| Option | Meaning |
|---|---|
| `labels` | End labels (default on for every series that fits; colliding labels get leader lines). |
| `annotations` | `[{ x: "2024-01", label: "New branch" }]`; with `to`, a range: `{ x: 1879, to: 1884, label: "War of the Pacific" }` is shaded and its label is never truncated. |
| `index` | Rebase each series to 100 at its first value. |
| `ci`, `errorbar`, `estimator` | seaborn `lineplot`: mean and confidence band when there are several rows per x. A sum has no band. |
| `curve` | `"linear"` (default), `"smooth"` (monotone, never invents peaks), `"step"`. |
| `zero` | Force the y axis to include zero (on by default for areas and when it costs little). |
| `points` | Markers on every point (automatic for short series); a list of series names (or `{ series: true }`) puts them only on those. |
| `lineWidths` | Stroke width per series, e.g. `{ "1991–2020 mean": 3.5 }`; the rest keep the default. |
| `stack` | Areas: `true` (default with series), `"percent"`, `"center"` around a central axis (`type: "streamgraph"`: thickness is the value, so there is no y axis), or `false` to overlap. |
| `fill` | Single line: `false` removes the soft gradient. |
| `xRange` | Visible range `[from, to]`; this is what the range slider sets (`slider: true`). |

**Counts at irregular dates: no line between them.** Censuses, surveys every few years: nobody counted in between, and a line reads as interpolation. `connect: false` draws each value as a dot at its true x with nothing joining them; `mark: "column"` draws a column of fixed width (`barWidth`, px) from zero instead. `xTicks: "data"` puts a tick at each counted year. `spans: true` writes, under the axis, the average change per year of each span between two marks, with a bracket from mark to mark (`"change"` for the whole difference, `"growth"` for the compound average annual growth rate, "+1,8 % al año", or your own `[{ from, to, label }]`). For growth between censuses, give exact dates as x (`"1895-11-28"`) so the years between them are exact, and `xFormat: "year"` to label them by year. Span labels wrap to two lines and take the first free row: at most 2 rows on a phone and 3 otherwise. A label that still does not fit keeps its bracket and tooltip but no text. A second figure at the same x (preliminary vs final) is a `dashed` series: a hatched column beside the firm one, or a hollow ring around its dot. End labels are off by default; the legend names series.

```js
plot({ type: 'line', data, x: 'year', y: 'population', series: 'figure', mark: 'column', xTicks: 'data',
  spans: true, dashed: ['Preliminary'], dashedLabel: 'Preliminary',
  annotations: [{ x: 1879, to: 1884, label: 'War of the Pacific' }] });
```

**Given intervals and tooltips without a runtime.** `band: { lower: 'lo', upper: 'hi', label: '80% interval' }` draws an interval that comes already computed (a model's projection, a published range) as is, with no estimator, and names it in the legend; it combines with `dashedFrom`. `crosshair: false` (implied by `tooltip`) writes one column per x with its own `data-tip` instead of the browser crosshair, for pages that bring their own tooltip layer.

### `spark` (`sparkline`)

The shape of one series, on its own min–max scale (no zero): it answers "how did it move", and the number next to it says "how much". No axes, grid, labels, legend or title drawn (the title stays in `aria-label` for screen readers), and no minimum size, so it fits a table cell: `width: 108, height: 26`. A dot marks the last value; a missing value is a gap. One invisible strip per x carries the tooltip. The line fills the whole box: the only inset is half the stroke, plus the end dot's radius on the side where the dot sits (it touches the right edge; above and below only when the last value is near the top or bottom), so no blank band is left around it.

| Option | Meaning |
|---|---|
| `series` | A few lines on one shared scale. |
| `fill` | Soft wash under the line (`true` or an opacity), down to the bottom edge; to the zero line when the series crosses 0. |
| `zero` | `true` puts 0 in the scale (the wash then starts at 0): for a magnitude whose level matters, not only its shape. |
| `padding` | Air around the drawing (none by default), on top of the stroke inset. |
| `dot`, `dotRadius`, `lineWidth` | End dot (`dot: false` hides it) and stroke. |
| `yDomain` | Fix the scale (e.g. to compare sparklines in a column). |

### `rail` (`riel`, `range-rail`)

One row of a distribution, sized for a table cell (`width: 160, height: 18` by default; it works from ~130 to ~330 px): a line from `min` to `max`, the middle `band: [lo, hi]` shaded, a `median` notch, the row's `value` as a dot and any number of reference ticks. It is the `range` column of `table` as a mark of its own, for a page that keeps its HTML table (links, icons, notes, a phone layout) and only needs the rail drawn on the server. No chrome: one invisible box carries a `data-tip` that names every part.

```js
plot({ type: 'rail', data: [row], value: 'chile', min: 'lo', max: 'hi', band: ['q1', 'q3'], median: 'med',
  refs: [{ field: 'region', label: 'Biobío' }, { value: 12, label: 'Target' }],
  valueLabel: 'Chile', minLabel: 'lowestName', maxLabel: 'highestName', clip: true, format: (v) => fmt(v) });
```

| Option | Meaning |
|---|---|
| `data` | One row (the first is drawn). Leave it out when every part is a number. |
| `value`, `min`, `max`, `median` | Each a field of the row or a fixed number. |
| `band` | `[lo, hi]` of the shaded band (e.g. the quartiles). |
| `refs` | Reference ticks: `[{ field \| value, label, color }]`; `label` is text or a field of the row. `ref` + `refLabel` is the one-tick shorthand. |
| `clip` | The scale is `[min, max]`: a value past an end is a chevron at that end (and says so in the tooltip) instead of stretching the scale; a reference past an end is an open chevron. |
| `domain` | The scale, `[from, to]` as numbers or fields (e.g. `["p5", "p95"]`); clips like `clip`. Without `min`/`max` the rail spans the whole domain. `domainLabel` adds a tooltip line naming it. |
| `fallback` | A row with no `min`/`max` and no `domain` has no rail: it prints its figure (`"value"`, default) or nothing (`"none"`), never a lone dot. |
| `valueLabel`, `minLabel`, `maxLabel`, `bandLabel`, `medianLabel` | Names in the tooltip (text or a field of the row). With `minLabel`/`maxLabel` the tooltip lists both ends ("Lowest · Colchane: 7.1") instead of "Range: a–b". |
| `color`, `colors` | The dot's colour; `colors: { rail, band, median, ref, value, bandStroke }` per part (`bandStroke` outlines the band with 1 px, inside it). Any colour may be `var(--x, #fallback)`, and `skins` work as in any chart. |
| `railWidth`, `halo` | Thickness of the min–max line in px (default 2 at 18 px tall; above 18 px every part grows with the height, up to 1.5× at 27 px, so a taller rail fills its box); `halo: false` drops the ring in the background colour around the dot (and the value chevron). |
| `outsideLabel` | How the tooltip says a value or reference falls past a clipped end (default "beyond the scale" / «fuera de la escala»), e.g. «más allá de la comuna más alta». |
| `format`, `dotRadius`, `tooltip`, `title` | A format (a function from JS), the dot size, extra tooltip fields (`tooltip: { omit: ["Scale"] }` drops one default line by name), and the tooltip heading (also the `aria-label`). Without a `title` the first line ("Value: 12.3") comes first in `data-tip`, so a host that reads `data-tip` as "heading\nlines" shows it as the heading. |
| `bare` | The light SVG for a page that repeats the rail in every row: ~0.7 KB with its tooltip instead of ~2 KB. See [Light marks](themes.md#light-marks-bare). |

### `dumbbell` (`pesas`, `dot-range`, `connected-dot`)

Two or more values of the same row joined by a line: one row per category (`x`), one dot per `series` on a horizontal value axis, and a line from the lowest to the highest. It reads both the level of each row and the distance between its series (men and women, before and after) without implying anything between rows: no line runs from one row to the next. Each end carries its figure, the lowest on the left and the highest on the right.

```js
plot({ type: 'dumbbell', data, x: 'year', y: 'years', series: 'sex',
  xDomain: [0, 80], diff: 'Women − men', format: { decimals: 1 } });
```

| Option | Meaning |
|---|---|
| `sort` | Data order by default (years stay years); `"desc"` / `"asc"` by the highest value of the row, `"gap"` by the distance between its ends, `"alpha"`. |
| `diff` | `true` writes at the end of each row the last series minus the first, signed (`+7.0`); a string also heads that column and names the line in the row's tooltip. |
| `xDomain`, `zero` | The value axis: `[from, to]`, or `zero: true` to include 0 (a level that doubled reads as doubled). |
| `labels` | `false` drops the figures at the ends (the tooltip keeps them). |
| `xFormat` | Format of the axis ticks; by default `format`, or the ticks' own decimals when `format` is a function. |
| `dotRadius` | Dot radius in px (6; 5 on a phone). |
| `highlight` | A row (or list) keeps its colors; the rest are muted. |
| `missingLabel` | What a row without any value says (`"sin dato"` / `"no data"`); it is never drawn as 0. A row with one value gets its dot and no line. |
| `colors`, `legend`, `tooltip`, `format` | As in every chart. Each dot is a mark with its own tooltip (over its row of `data`); the whole row is another, listing every series and the difference. |

### `bump` (`rank`, `ranking`) · `slope` (`slopegraph`)

`x` period, `y` value and `series`, with names at both ends.

`slope` compares the first and the last period: the value is on the y axis and written at each end.

`bump` shows who passed whom: the value is ranked per period, largest first (or give `rank` with ranks you already have). The y axis is the rank, 1 on top. Names go on both ends (rank + name on the left; on phones, the rank alone), and a ▲/▼ at the right end says how many places each series moved. Ties break by name, so the drawing is deterministic.

| Option | Meaning |
|---|---|
| `scale` | `"value"` (default for `slope`) or `"rank"` (default for `bump`). |
| `top` | Keep series that were in the top N at some period (default 12; 40 in `slope`). A rank below N is drawn hollow on a "below N" row; the tooltip has the real rank. |
| `ends` | `"first-last"`: only the first and last period (`slope` sets it). |
| `refLines` | `slope`: `[{ y: 50, label: "Target" }]`. |
| `rank` | Field with ranks already computed (1 = first) instead of ranking `y`. |
| `highlight` | One or more series in color; the rest in `dim`. |

## Projects

### `gantt` (`timeline`, `roadmap`, `schedule`, `cronograma`)

One row per task: `task`, `start` and `end` (or `duration`). Dates like `"2026-03-02"` or `"2026-03"`, with hours (`"2026-03-02T08:00"`), or plain numbers for weeks, sprints or years. Day dates are **inclusive**: a task from March 3 to March 5 lasts 3 days. A row without `end` (or with `duration: 0`, or a true `milestone` field) is a milestone, drawn as a diamond with its date; with day dates, an `end` equal to `start` is a one-day bar.

The time axis sits on top, like a calendar. With `group`, each phase opens with its name and a thin summary bar in its color, so no legend is needed. The filled part of each bar is the progress; the rest stays in a light tint of the same color. Dependencies are thin right-angle arrows behind the bars.

```js
plot({
  type: 'gantt',
  title: 'The project goes live on June 15; the ERP integration is the critical path',
  data: [
    { phase: 'Design', task: 'Data model', start: '2026-02-09', end: '2026-03-06', progress: 80 },
    { phase: 'Build', task: 'ERP integration', start: '2026-03-16', end: '2026-04-30', progress: 10, after: 'Data model' },
    { phase: 'Launch', task: 'Go-live', start: '2026-06-15' },
  ],
  task: 'task', start: 'start', end: 'end', group: 'phase', progress: 'progress', dependsOn: 'after',
  today: '2026-03-12', locale: 'en',
});
```

| Option | Meaning |
|---|---|
| `task`, `start`, `end` | Field names (detected when they are called `task`/`tarea`, `start`/`inicio`, `end`/`fin`). |
| `duration` | Length instead of `end`: days on a date axis, units on a numeric one. |
| `group` (`series`, `hue`) | Phase or team: one colored section per value. `groupHeaders: false` uses a color legend instead. |
| `progress` | 0–1 or 0–100. Shown as the filled part, with the percentage inside the bar when it fits. |
| `dependsOn` | Field with the predecessor's name, or several: `"A, B"`. |
| `milestone` | Boolean field that forces milestones. |
| `today` | A date (or `true`) for the "today" line, labeled on the axis. `refLines: [{ x, label }]` adds more. |
| `dashed`, `dashedLabel` | Hatch tentative tasks: a field (`dashed: "tentative"`), names or phases. |
| `highlight` | Emphasize a task or a whole phase. |
| `sort` | `"start"` orders tasks by date (default: data order, grouped by phase). |
| `rowHeight`, `xLabel`, `unit` | Row height in px; axis title and unit for numeric axes. |
| `collapsed`, `collapsible` | Phases drawn as one summary row (duration-weighted progress, milestone diamonds): a list of names or `true`. In the browser a click on a phase toggles it (Alt + click toggles all); the time axis and name column stay put. `collapsible: false` hides the chevrons. |
| `critical`, `criticalColor` | Outline the critical path: tasks with zero slack along `dependsOn` (working days on day dates), with accent arrows. |
| `weekends` | Weekend bands on day-date plans of up to 120 days; `false` turns them off. |

`lint` warns about tasks that end before they start and suggests a `today` line. The alt text names the span, the longest task, the milestones and the overall progress weighted by duration.

## Relationships

### `scatter` · `bubble`

`x`, `y` numeric; `size` for bubbles (area-proportional); `label` field with `labels` (number of points or list of names) for selective labels; `trend: true` adds a least-squares line with R².

`hollow: 'field'` (or `filled`) draws some dots hollow: a second encoding without a second color.

| Option | Meaning |
|---|---|
| `hue` | A category gives one color per group; a number, a color ramp with its scale. |
| `connect` | Joins the points: a field gives the order (a year) and labels both ends; `true` follows the data order. One path per series. |
| `quadrants` | `{ x, y, labels }`: two cut lines (the medians by default) and the name of each zone: top left, top right, bottom left, bottom right. `true` draws only the cuts. |
| `annotations` | `{ x, y, label }` rings that point; only `x` or only `y` draws a line across. |

`x` can also be a date.

### `hexbin` (`hist2d`)

Thousands of points on two numeric axes, counted by cell: darker cells hold more points. For when a scatter turns into a blot.

```js
plot({ type: 'hexbin', data: trips, x: 'km', y: 'minutes' });
```

| Option | Meaning |
|---|---|
| `bins` | Cells across the x axis. |
| `shape` | `"hex"` (default) or `"square"`. |
| `xScale`, `yScale` | `"log"` for data over several orders of magnitude. |

### `regplot` (`lmplot`) · `residplot` · `jointplot`

| Option | Meaning |
|---|---|
| `ci` | Confidence band level (95 by default, `false` to hide). |
| `order` | Polynomial degree. |
| `lowess` (+ `frac`) | Local regression instead of a line. |
| `logx` | Fit `y ~ log(x)` and use a log x axis. |
| `scatter` | `false` hides the points. |
| `truncate` | Draw the fit only over the data range (default `true`). |
| `annotate` | Show R² and n. |
| `label`, `labels` | Name selected points. |
| `kind` | `jointplot`: `"scatter"` or `"reg"`. |
| `marginal` | `jointplot`: `"hist"` or `"kde"`. |
| `hue` | One color per group, in `residplot` too. |

### `corr` (`correlation`, `corrplot`) · `clustermap`

Correlation matrix of numeric fields, computed for you from the rows (pairwise complete cases, like `df.corr()`). Each pair appears once, below the diagonal, on a diverging scale fixed at −1 to 1, so the same color means the same strength in every chart. Long labels turn 45°. The tooltip gives r, n and the p-value.

```js
plot({ type: 'corr', data, vars: ['income', 'schooling', 'poverty', 'density'], alpha: 0.05,
  title: 'Where schooling is higher, income is higher (r = 0.85) and poverty lower (r = −0.81)' });
```

| Option | Meaning |
|---|---|
| `vars` | Fields to relate, in order. Default: every numeric field. `y: [...]` works too. |
| `method` | `"pearson"` (default) or `"spearman"` (ranks: monotonic relations, robust to outliers). |
| `triangle` | `"lower"` (default) or `"full"`. |
| `cluster` | Reorder by hierarchical clustering (average linkage on 1 − r) and draw the dendrogram on top. `type: "clustermap"` sets it and shows the full matrix; `dendrogram: false` keeps the order without the tree. |
| `alpha` | Grey out pairs with p ≥ alpha (Student's t) and add a legend key. |
| `order` | Variable order (list). |
| `highlight` | One variable: its row and column stay, the rest fade. |
| `labelsFor` | Display names, e.g. `{ areas_verdes: "Green space" }`. |
| `x`, `y`, `value` | Draw a matrix you already computed, in long form (one row per pair). |

### `dendrogram` (`dendrograma`, `hclust`)

How things group, and at what height they join. The tree comes in already computed, either as rows `{ id, parent, height }` (field names in `id`, `parent`, `heightField`; a node with three or more children is drawn as elbows at the same height) or as a scipy `linkage` matrix with its `labels`. Without heights the tree is drawn by levels. The library does not cluster anything itself (`corr` with `cluster: true` does, for correlations).

| Option | Meaning |
|---|---|
| `cut` | Height to cut at: each subtree below it is a group in its own categorical color, named along its leaves with its size; above the cut, grey. A dashed line marks the cut. |
| `clusters` | Group names, in leaf order. |
| `orientation` | `"horizontal"` (root left, default) or `"vertical"` (root on top). |
| `labels` | Leaf labels: `"auto"` (every k-th when they do not fit), `true`, `false`; with `linkage`, the list of leaf names. |
| `label` | Rows input: field with the display name of each leaf. |
| `series` | Rows input: a field that colors each leaf (a swatch at its end and the weight bar), with a legend unless `legend: false`. No `cut` needed; `colors` fixes a category's color. |
| `size` | Rows input: each leaf's weight (how many things hang off it), a bar with its figure beside the name (`sizeFormat` formats it). Each join adds up its leaves. Vertical trees show it in the tooltip only. |
| `sub` | Rows input: a second line under each leaf name (horizontal); each leaf gets twice the height. A `"\n"` in the value splits it into several lines, and every row grows to fit the longest. |
| `xLabel` | Title of the height axis ("Ward merge height": a merge height is not a distance, say what it is). |
| `tickFormat` | Format of the height-axis ticks, apart from `format` (tooltips): `format: { decimals: 2 }, tickFormat: "integer"`. `xFormat` (horizontal) or `yFormat` (vertical) also work. The axis takes up to 4 ticks, fewer when their labels would touch (a narrow `treeWidth`). |
| `tooltip` | Through the usual `tooltip` (fields of the leaf's row, `text`, `replace`…). Set it (`true` keeps the default lines) and every join gets a card too: its height, how many leaves, their total weight, and the fields of its own row. |
| `labelWidth` / `treeWidth` | The names column takes at most 30% of the width (120 px vertical); `labelWidth` sets that cap in px. `treeWidth` (horizontal) fixes the tree's width instead and gives the names the rest: `width: 1236, treeWidth: 250`. |
| `subWidth` | With `sub` and `size` (horizontal): `"label"` (default) fits the `sub` lines into the names column, which widens to hold them and pushes the count bar right; `"full"` lets them run under the count column too (the bar and its figure move up to the name line), so a phone layout keeps both: `width: 358, treeWidth: 48, subWidth: "full"`. |

### `pairplot` (`pairs`, `splom`, `scattermatrix`)

Scatter-plot matrix: each pair as a scatter below the diagonal, each variable's distribution on it (histogram, or density with `hue`), and Pearson r above, tinted by strength and split by `hue` group when there is room. Axes are shared by column and row; tick labels sit only on the outer edges.

| Option | Meaning |
|---|---|
| `vars` | Fields to plot (3–6 read best). Default: the first 6 numeric fields. |
| `hue` | Color by group, with a legend. |
| `diag` | `"hist"` or `"kde"`. |
| `upper` | `"corr"` (default), `"scatter"` or `false`. `corner: true` keeps only the lower triangle. |
| `kind` | `"reg"` adds a least-squares line to every scatter panel. |
| `radius`, `bins`, `panelSize` | Point radius, histogram bins, maximum panel size. |

### `radar` (`spider`)

Long data (`axis`, `value`, `series`) or wide data (`axes: [fields]`, one row per series with `label`). `normalize` scales each axis to its own maximum (tooltips keep raw values); `grid: "polygon" | "circle"`; `domain`. Best with ≤ 4 series.

## Distributions

### `hist` (`histplot`) · `kde` (`kdeplot`) · `ecdf`

| Option | Meaning |
|---|---|
| `bins`, `binWidth` | Bin count or width (default: Freedman–Diaconis, rounded to nice edges). Whole numbers with few values get one centered bar each. |
| `stat` | `"count"`, `"percent"`, `"density"`, `"probability"`. |
| `kde` | Overlay a density curve on the histogram. |
| `multiple` | With `hue`: `"layer"`, `"stack"`, `"dodge"`, `"fill"`. |
| `element` | `"bars"` or `"step"`. |
| `cumulative` | Cumulative distribution. |
| `fill`, `bwAdjust`, `cut`, `rug` | Density options. |
| `clip` | `[min, max]`: where the density stops. Without it, a measure with no negatives already stops at 0 and a percentage at 100%. |
| `complementary` | `ecdf`: plot 1 − F(x). |

### `box` · `violin` · `strip` · `swarm` (`beeswarm`) · `point` (`pointplot`)

`x` category and `y` measure (swap them, or set `horizontal`, for horizontal). Long labels or many categories switch to horizontal automatically. Months, weekdays and age bands keep their natural order. On a log scale, values of 0 or less are left out, with a warning.

| Option | Meaning |
|---|---|
| `points` | Box: overlay the observations. |
| `showMeans` | Mark the mean. |
| `inner` | Violin: `"box"` (default), `"quartiles"`, `"points"`, `"none"`. |
| `split` | Violin with two `hue` levels: one half each. |
| `scale` | Violin width: `"width"`, `"area"`, `"count"`. |
| `jitter`, `dodge`, `radius` | Strip and swarm layout. Strip and swarm dots carry their own row's `tooltip` (`{ title, text, replace: true }`). In a swarm `radius` is a starting value: it shrinks until the widest cluster fits its band. |
| `fixedRadius` | Swarm: keep `radius` as given. Horizontal, without `rowHeight` or `height`, the rows grow until the widest cluster fits; otherwise the dots that do not fit are pressed against the edge of their band and overlap. |
| `leanDots` | Strip and swarm: lean dot markup. The style (fill, its opacity, the ring) goes once on a `<g class="pa-dots">` per run of same-styled dots, and each dot keeps only `cx`/`cy` (one decimal), `r` and its tooltip; with `skins`, the color variable also goes once on the group. Fewer bytes, mostly with skins. Dots have no stroke of their own, so the page styles the hover ring: `.pa-dots .pa-m:hover { stroke: var(--ink); stroke-width: 2px }` (the chart ships one in `currentColor`). A host tooltip that reads the color from the dot's `fill` attribute should read the computed fill (or the group's). Above 1,500 dots the dense layer applies as always. |
| `rowHeight` | Horizontal charts: px per category row, the exact pitch between rows (default 46; with `hue` and `dodge`, 22 per group + 12). Sets the height when `height` is not given. |
| `rowLine` | A guide line along each category, across the value axis and behind the marks: `true` solid, `"dashed"` dashed (2 3), in the theme's grid color. |
| `clamp` | With a value domain (`xDomain` horizontal, `yDomain` vertical): values outside are drawn on its edge, and the edge tick says so ("≤ 0.0001%", "≥ 100%") when some value lies beyond. `"always"` marks both edge ticks even when nothing lies beyond. On a log axis a 0 sits on the low edge. |
| `yLabelPosition` | Horizontal charts: `"above"` writes each row's name above it, left-aligned, so the value axis keeps the full width (a phone). In strip and swarm each row is a strip of `rowHeight` with the name on top and the dots under it, the name right above its highest dot. |
| `xLabelPosition` | Horizontal charts: `"top"` puts the value axis (tick labels and its title) over the rows instead of under them; the chart keeps its height. With `yLabelPosition: "above"` a phone reads the scale first. |
| `estimator`, `errorbar` | Point plot: `"mean"`/`"median"`/`"sum"` and `"ci"`/`"sd"`/`"se"`/`"pi"`. A sum has no interval. |
| `join` | Point plot: the line between categories (default `true`, except in horizontal rows of one series whose names have no order). |
| `band` | Point plot: `{ lower, upper }`, an interval you already have. |
| `order`, `hueOrder` | Category and group order. |
| `xGroup` / `yGroup`, `xTicks` / `yTicks` | Grouped category axis and thinned category labels, as in `bar`. |

### `forest` (`forestplot`)

Estimates with their intervals, one row per study or group: a square, its interval, a line at the value of no effect and the figures on the right. It is `point` with `forest: true`.

```js
plot({ type: 'forest', data, x: 'study', y: 'effect', band: { lower: 'low', upper: 'high' }, size: 'patients' });
```

| Option | Meaning |
|---|---|
| `band` | `{ lower, upper }`: fields with the interval. Without it, it is computed from the rows. |
| `size` | The weight of each row: a larger square. |
| `xScale` | `"log"` for ratios: the line of no effect is then at 1 instead of 0. `refLines` replaces that line. |

### `ridgeline` (`ridge`, `joyplot`)

One density per group in stacked rows on one axis: `x` the measure, `y` the group. It compares many distributions (12 months, 20 cities) where overlaid curves would tangle. A short tick marks each median.

```js
plot({ type: 'ridgeline', data, x: 'temperature', y: 'month' });
```

| Option | Meaning |
|---|---|
| `sort` | Data order by default (months stay months); `"median"` puts the lowest median on top, `"desc"` the highest. `order` gives your own. |
| `fill` | `"median"` (default) shades each row by its median; `true` uses one color; `false` draws only the outline. |
| `hue` | Two or more groups in each row. |
| `overlap` | Share of the tallest ridge that may cover the row above (0.6; 0.4 with `hue`; `0` for none). |
| `median` | `false` drops the median tick. |
| `rowHeight` | Px between rows. |
| `bwAdjust`, `cut`, `clip`, `xScale` | Density options, as in `kde`. |

### `dotplot` (`dot-plot`, `wilkinson`)

One dot per row, stacked by bin (Wilkinson): a histogram where each thing is still one thing, to point at, name and highlight. `x` numeric is binned; `x` categorical stacks per category.

| Option | Meaning |
|---|---|
| `bin`, `bins` | Bin width in units of `x`, or a number of bins (default 30). |
| `label` | Field with each dot's name (tooltip, and the label of a highlighted dot). |
| `series` | Dot colors. |
| `highlight` | A name (or list): that dot gets a ring and its name; the rest go lighter. |
| `ticks` | Your own axis ticks: `[[500000, "$500k"], [1000000, "$1M"]]`. |
| `dotSize` | Largest dot diameter in px (default 14); a dot is also never wider than its bin. |
| `dotRadius` | The dot radius in px, without the bin-width cap: a fine bin in a narrow box keeps readable dots (neighbouring bins may touch). With an explicit `height` it still shrinks so the tallest stack fits. |
| `refLines` | Reference values that are not one more dot (the national figure): `[{ x: 18.4, label: "Chile" }]`, drawn as a vertical line behind the dots with its label on top (`label · value`; `showValue: false` writes the label alone, on the line and in the tooltip) and its own tooltip. `dash: true` dashes the line (3 3), or give an SVG pattern (`"4 2"`). `x` may be a field whose rows all hold the same value (with `facet`, each panel's own). The axis widens to include it. |

## Part-to-whole

### `treemap` · `sunburst` · `icicle`

`path: [level1, level2, …]` of any depth (or `group` + `label`), `value`. Rows with the same path are summed. A branch may end early: leave its last levels empty. `icicle` (a sunburst with `layout: "icicle"`) draws the levels as columns, left to right: long names fit and sizes compare more precisely.

| Option | Meaning |
|---|---|
| `depth` | Show only the first N levels. |
| `focus` | Path to drill into, e.g. `["Mining"]`. In the browser, clicking a group or its legend key does it (the category fills the whole plot) and breadcrumbs or Esc go back. |
| `exclude` | Level-1 groups to leave out; the rest fill the plane and shares are recomputed. Shift + click on a legend key does it in the browser. |
| `showValues` | Append values to the labels. |
| `groupTitles` | A title over each group's block: its name and share of the total (and its value with `showValues`), semi-bold, on the background above the block. `true` titles the first visible level, a list of depths (`[1, 2]`) those levels, `false` none. Default `"auto"`: first-level titles always (they replace the legend when every group has room for its name), and second-level titles when there are three or more levels and they fit. A title is drawn only where the block is at least 56 px wide and three titles tall; a smaller group whose tiles carry no labels gets its name inside the block instead, and the tiniest keep it in the tooltip. The title's area is added to the group's, not taken from its tiles, so every tile still measures its value at one scale. |
| `foldSmall` | The tiles of a group with no room for their name go together in one “+5” tile, with the area of all of them; its tooltip lists them. On by default; `false` draws every tile. |
| `tileLabels` | `"wrap"`: a long name goes on as many lines as the tile's height allows, with its share under it whenever that fits at some size; then the name alone; as a last resort it is cut with "…". Default `"auto"`: a name only when it fits whole. A share under 0.05% prints as "<0.1%", never "0%". |
| `shareOf` | With `focus`: what share each tile prints, `"group"` (default), `"total"` or `"both"` ("53% · 11% of total"). When the figure does not fit, a shorter one instead of none: `"both"` falls back to the group share, `"total"` to the bare figure (the tooltip says what it is a share of). |
| `colorBy` | `"change"` colors tiles by % change vs the comparison period (growth cool, decline warm); `"label"` colors a single-level treemap by item. |
| `compareData` | Rows of an earlier period to compute changes without `time`. |
| `hole`, `centerValue`, `centerLabel` | Sunburst center. |
| `colors` | A first-level group by its name; a deeper one by its full path: `{ "Mining › Copper": "#B5562E" }`. |

Areas are exact: a group title's band is added to the group's area rather than taken from its tiles. Each level-1 group reads as one block: its tiles share one solid color (no gradient, no transparency), a wide background-colored gutter (6 px, 4 px under 560 px wide) separates it from the other groups and thin 1.5 px gutters separate its tiles (2 px between deeper subgroups); the legend lists each group's share. Tooltips name the full path (Mining › Copper), the share of the total and of the group. With `time`, every tile also shows its change vs the previous period (▲ 12%). Colors belong to the level-1 group and are computed over the full tree and across all periods, so they never change when drilling or sliding.

### `pyramid` (`populationpyramid`)

Age groups (`age` or `y`), two sides (`sex`, `series` or `hue`) and a value. Back-to-back bars with the ages in the center column; `percent: true` for shares of the population; `compareData`, or `time` + `compare`, draws an earlier year as a stepped outline (both periods need the same brackets; if not, `safePlot` warns and `perYear: true` compares them).

**Census by census, with irregular brackets.** Old censuses group ages differently (quinquennial, decennial, 0-6 and 7-14…). `perYear: true` turns the age axis into years: each bar is as tall as its bracket is wide and as long as its value divided by the years it covers (people per year of age, or with `percent` the share of the population per year of age), so brackets of different widths compare and another census overlays as an outline. Brackets are read from the labels (`"0-4"`, `"0 a 4"`, `"80 y más"`, `"80+"`, `"menos de 1"`, a single age) or from `ageFrom` / `ageTo` fields (empty `ageTo` = open). Labels may be in months (`"hasta 1 mes"`, `"de 1 a 3 meses"`, `"de 6 meses a 1 año"`). An open bracket is hatched up to `ageMax` (default 100) and named; an unknown-age row (`"Ignorada"`, `"sin dato"`, `"unknown"`, or your own `ageUnknown`) is written apart under the pyramid, never spread over the brackets. A label it cannot read stops with an error rather than being dropped.

**Where a bracket ends.** By default a printed end is the last age included: `"0-4"` and `ageTo: 4` cover up to 5. Old books print brackets that touch instead (`"de 7 a 15"`, `"de 15 a 25"`; `"hasta 1 mes"`, `"de 1 a 3 meses"`): there the end is where the next bracket starts. Say so rather than subtracting 1: `ageBounds: "touching"` reads every printed end (label or `ageTo`) that way, and a bracket with no end that is not the last ends at the next start; `ageBounds: "auto"` reads ends as inclusive except where that would overlap the next bracket, which covers mixed tables (`"menores de 1 año"`, `"de 1 a 5"`, `"de 6 a 9"`); or give an `ageEnd` field, always exclusive, which wins over `ageTo` in the rows where it is filled. With `"touching"` or `"auto"`, brackets that still overlap stop with an error. A view may set its own `ageBounds`.

| printed | `inclusive` (default) | `touching` | `auto` (next starts at…) |
| --- | --- | --- | --- |
| `0-4` | 0 to 5 | 0 to 4 | 0 to 5 (5) |
| `de 7 a 15` | 7 to 16 | 7 to 15 | 7 to 15 (15) |
| `hasta 1 mes` | 0 to 2 months | 0 to 1 month | 0 to 1 month (1 month) |

**Bars beyond the scale.** Month brackets per year of age are very long (a month's births times twelve) and would shrink every other census to fit them. `overflow: "mark"` keeps them out of the common scale: brackets under one year do not set it, and a bar that goes beyond is cut at the frame edge with an outward tip and its value written above it (contiguous ones share one tip and the largest value; each tooltip says it is off the scale). A bar beyond a fixed `xDomain` is always cut and marked the same way. The scale of the views does not change.

`views: [{ id, label, data, compareData? }, …]` puts several pyramids in one SVG with one frame and one value scale. Each view draws its bars, side shares and unknown-age note in its own `.pv<i>` group. A spec-level `compareData` outline (say, the latest census) is drawn once, on top of every view; a `compareData` inside a view shows only in that view. Switching works as with maps: `data-view` on the root (`alpaca-chart/views`), or `viewSelector` with a radio and no script. Each mark carries its own `data-tip`, and only the visible view can be hovered. Views cannot change the frame (`width`, `height`, `perYear`, `percent`, `xDomain`, `ageMax`, `sides`, `colors`, `format`…). Without `perYear`, every view must have the same brackets. In a `facet`, pyramids share their value scale (and with `perYear`, their age axis).

```js
plot({ type: 'pyramid', age: 'edad', sex: 'sexo', value: 'personas', percent: true, perYear: true,
  compareData: rows2024, compareLabel: 'Censo 2024',
  views: [{ id: 'c1895', label: '1895', data: rows1895 }, { id: 'c1930', label: '1930', data: rows1930 }, { id: 'c2024', label: '2024', data: rows2024 }],
  viewSelector: '#piramide:has(input[value={id}]:checked)' });
```

### `donut` · `pie`

`label`, `value`. More than `maxSlices` (6) folds into "Other".

| Option | Meaning |
|---|---|
| `labels` | `"auto"`, `"inside"`, `"outside"` (leader lines), `"legend"`, `false`. |
| `half` | Semicircle. |
| `thickness` | Ring thickness (pie is `1`). |
| `sort` | `"desc"` or `"none"`. |
| `centerValue`, `centerLabel` | Donut center. |
| `legend` | `"top"`, `"bottom"`, `"left"`, `"right"`: where the table of names, shares and values goes. By default beside the ring, or under it when narrower. `false` writes the names around the ring. |

### `waffle` (`squares`, `unit-chart`)

A count drawn as squares: one square per row, or per unit of `value`, by `series`, largest first, filled row by row. The part reads as a number of things, not only a share. When the total passes `maxSquares` (400), each square is worth a round `unit` and the legend says so ("1 square = 5"); squares per series are split by largest remainder, so they always add up to the rounded total. The legend carries each count; one tooltip per series with count and share. `facet` gives one wall per value.

| Option | Meaning |
|---|---|
| `value` | Field to add up (otherwise one square per row). |
| `unit`, `maxSquares` | What a square is worth; when the round unit kicks in. |
| `perSquare` | Each square is its own mark (a `<rect>`, with `rx` when rounded) with its own row's tooltip (one check, one person), in data order within each series; pair it with `tooltip: { title, text, replace: true }`. Only while a square is one unit; past `maxSquares` it falls back to one tooltip per series. |
| `columns` | Squares per row (default 10, 20 or 25 by total). |
| `cellRadius` | Corner radius of each square in px; `0` for square corners (default: the theme's bar radius, at most a quarter of the square). |
| `order` | Series order (default: largest first). |

### `ribbon` (`cinta`)

Each row is a whole split into its parts, in data order, with each part's name written inside when it fits. It is the one-series stacked bar for what a stacked bar does badly: many different parts per row (a census's provinces, a province's districts) that don't repeat from one row to the next, so they get no legend and no colour each. Parts alternate in tone with a thin slot between them; a name that doesn't fit goes to the tooltip.

```js
plot({ type: 'ribbon', data, row: 'census', label: 'province', value: 'people',
  rows: [{ id: '1907', note: 'first count' }], breaks: [{ before: '1930', label: 'Province split' }] });
```

| Option | Meaning |
|---|---|
| `row`, `label`, `value` | The row each part belongs to (default `"row"`, or `y`), the part's name (or `x`) and its size. |
| `scale` | `"shared"` (default) gives each row the length of its total on one scale, so wholes compare; `"share"` takes every row to 100 % and parts compare. |
| `rows` | `[{ id, label, note, href }]`: row order, its name on the left (linking to `href`), a note after the total. |
| `breaks` | `[{ before: rowId, label }]`: a dashed line with its text before a row (an event between two counts). |
| `highlight` | Row ids or part names that keep their colours; the rest are muted. |
| `href`, `detail` | Fields: a link for each part, and extra tooltip lines (split by `\n`). |
| `partValue` | The figure under a part's name when the row is tall enough: `"value"` (default) or `"share"`. |
| `rowHeight`, `rowGap`, `gap` | Row height, px between rows, px of slot between parts (1.5). |
| `rowLabels`, `total`, `labelColor` | `false` drops the row names or the totals; the colour of the names inside the parts. |

## Maps

### `choropleth` (`map`) · `symbolmap` (`bubblemap`)

Chilean regions (`geo: "chile"`, default), US states (`geo: "usa"`) and world countries (`geo: "world"`) ship with the library, and **any geometry of your own** works too (see below). `key` is the data field to match and `value` the measure; a text `value` (a party, a language, a zone) colors by category with a legend of swatches. Matching is forgiving: names, codes and aliases, ignoring accents, case and "Región de" ("RM", "Biobio", "XIII", "Aisén", "ARG", "EE.UU.", "TX", "Nueva York", "48").

**United States.** 50 states and DC in an Albers equal-area projection (`albersUsa`): Alaska (at 0.35×) and Hawaii sit in insets at the bottom left with a fine dashed frame; Puerto Rico gets its own inset only when the data includes it (`territories: true` forces it). Each state shows its postal code, plus the value when it fits; the small northeastern states (VT, NH, MA, RI, CT, NJ, DE, MD, DC) are labeled in a column on the right with leader lines. `values: false` keeps only the codes; `labels: false` removes them.

| Option | Meaning |
|---|---|
| `geo` | `"chile"`, `"usa"`, `"world"`, a name registered with `registerGeo()`, a GeoJSON or TopoJSON object, paths already projected (`{ paths, points?, names? }`), or (browser) a URL. |
| `featureKey`, `nameKey` | Feature property to match, and the one with the display name (both detected when omitted). |
| `fitTo` | Zoom to regions, a `[lonMin, latMin, lonMax, latMax]` box, `"markers"`, or `"mainland"` (far islands and claims out of the frame). |
| `fitPadding` | Margin around what `fitTo` frames: a fraction of the framed extent on each side (default `0.06`; `0` is flush) or pixels (`"12px"`). |
| `highlight`, `highlightMode` | Outline some regions; in `symbolmap` and `pointmap` the highlighted circles go magenta. `"dim"` (default) also draws the rest at half opacity; `"outline"` only outlines. With `labels: false` nothing is written. |
| `highlightColor`, `highlightWidth` | The outline's color (default the theme ink; a skin, a view or `var(--x, fallback)` can set it) and width in px (default 1.5). |
| `views` | Several readings (indicators, years) of one geometry in one SVG; the page flips `data-view`, or a selector outside the SVG does (`viewSelector`). See below. |
| `pathPrecision`, `simplify` | Compact paths (the default): relative, rounded to `pathPrecision` decimals (1), simplified on screen with a tolerance in pixels; `pathPrecision: null` for absolute paths. |
| `microstates` | World: Singapore, Malta, Bahrain and 71 more drawn as dots (`true`: those with data; `"all"`). |
| `href` | Data field with a URL: each region links to it (paths and http(s) only). |
| `links` | Lines between places, above the regions: `[{ from, to, value }]` or `{ data, from, to, value, color, curveness, width: [min, max], widthScale, opacity, label, fromLabel, toLabel, format, ends }`. Ends are region keys or `[lon, lat]`. |
| `orientation`, `rotate` | `"landscape"` lays a tall territory on its side, north on the left; `"portrait"` stands a wide one up; `rotate: 90 \| -90 \| 180` turns the projected map clockwise. Labels stay upright. |
| `markers`, `layers` | Points by lon/lat on top; extra GeoJSON lines, polygons or points over or under the map. |
| `only` | Draw only these regions (codes or names). With `sprite`, framed in the whole file's coordinates. |
| `edgeLabels` | A rail of names along one side of a wide map, outside the land: `[{ at, label }]` or `{ data, side, max, ticks }`. |
| `inlineSize` | `false` leaves `max-width:100%;height:auto` out of the root's inline style (any chart). |
| `scale`, `classes` | `"quantile"` (default), `"equal"`, `"continuous"` or a list of breaks; 5 classes by default. Breaks are rounded to two digits of the range; on skewed data where that would merge classes (US$ 100 thousand to 27 billion), each break is rounded to two digits of its own magnitude instead. |
| `midpoint` / `diverging` | Diverging classes around a value (e.g. 0 for changes). |
| `missing` | `"plain"` drops the hatch and the "No data" legend entry; `"context"` also drops the tooltip (regions drawn only as surroundings). |
| `labels`, `bars` | Chile gets a north-to-south column with name, bar and value; `bars: false` hides the bars. World maps label the top N. |
| `projection` | `"mercator"`, `"equalEarth"`, `"albersUsa"`, `"equirectangular"`, `"conic"`, `"identity"`, `"planar"` or `{ type, parallels, rotate }` (picked automatically). |
| `borderColor`, `borderWidth` | Region borders. |
| `dashed`, `dashedLabel` | Hatch some regions (preliminary figures, disputed areas): names, codes or a data field. They keep their class color. |
| `maxRadius` | `symbolmap`: largest circle radius. A negative value is a hollow circle of its size. |

#### Your own geometry: GeoJSON and TopoJSON

`geo` takes whatever you have: a GeoJSON `FeatureCollection`, a single `Feature`, an array of features or a bare geometry, or a TopoJSON `Topology` (`geoObject` picks the object; default the first). Polygons are filled, lines are stroked and points become dots colored by value. In the browser, `render()` also accepts a URL and downloads it once: `geo: "/maps/comunas.topojson"`. In Node, read the file and pass the object.

```js
import { readFileSync } from 'node:fs';
const comunas = JSON.parse(readFileSync('comunas-biobio.geojson', 'utf8'));
plot({
  type: 'choropleth',
  geo: comunas,                       // properties: { CUT_COM: "08101", NOM_COM: "Concepción", … }
  data: [{ comuna: 'Concepción', poverty: 7.1 }, { comuna: 'Coronel', poverty: 12.4 }],
  key: 'comuna', value: 'poverty',   // NOM_COM is found automatically
  markers: { data: hospitals, lon: 'lon', lat: 'lat', label: 'name', legend: 'Hospital' },
  layers: [{ geo: rivers, label: 'Biobío river', stroke: '#5BA3E0', width: 2 }],
  fitTo: ['Concepción', 'Talcahuano', 'Hualpén'],
});
```

- **Matching without configuration.** Rows are matched against the usual keys (code, id, ISO-2, ISO-3, name, aliases); if some rows don't match, alpaca-chart finds the feature property whose values do (`NOM_COM`, `CUT_REG`, `GEOID`, `ADMIN`…). `featureKey` forces one. Display names come from `nameKey`, or the first of `name`, `NOMBRE`, `NAME_1`, `ADMIN` and similar.
- **Projections.** Picked from the geometry: Mercator for a country or region, Equal Earth for the world, and a plain cartesian plane when coordinates are not longitudes and latitudes (UTM metres, for instance). Set `projection` to `"equirectangular"`, `"conic"` (or `{ type: "conic", parallels: [-30, -45], rotate: 72 }`), `"identity"` (coordinates used as they are, y down, for pre-projected or hand-drawn maps; `flipY: true` for y up) or `"planar"` (y up).
- **Framing.** `fitTo` zooms to some regions, a box `[lonMin, latMin, lonMax, latMax]` or `"markers"`; the rest of the map stays as clipped context. `fitTo: "mainland"` leaves out far islands and claims (Rapa Nui, Juan Fernández, Antarctica), found by the sea gap that separates them rather than by a list. `tall: false` turns off the side column for elongated shapes.
- **Markers.** `markers: [{ lon, lat, label, value }]` or `{ data, lon, lat, label, size, color, legend, maxRadius }`: dots on top, area-proportional when there is a `size`, labels placed where they don't collide. `minRadius` (default 3) is the smallest dot of a size field, `radius` (4.5) the dot without one. A dot carries only its position, radius, tooltip and key: the border sits on the `.pa-markers` group (`stroke: false` or a color, `strokeWidth`, default the background at 1.5 px), `opacity` sets every dot's fill opacity there (default 0.8 on dots over 6 px), and the color is the group's `fill` when there is one, or one class per color (`pk0`, `pk1`…) with one rule in the map's `<style>`. A page restyles them without `!important`, a skin changes one rule instead of every dot, and a `var(--x, fallback)` color works. `precision` rounds `cx`, `cy` and `r` (default `pathPrecision`, else 2 decimals); `inset` is the margin kept at the map edge for a dot and its label (12 px). `tooltip` writes each dot's card like the chart `tooltip` does, over the marker's row (`{ fields, text, title, replace }`, a function `(d) => …` with `d.row`, or `false`), and `format` sets the number format of its size apart from the map's. Nine thousand dots weigh about 57 bytes each plus their tooltip.
- **Lines between places.** `links: { data: trade, from: 'origin', to: 'partner', value: 'usd' }` draws one curved line per row from region to region (or `[lon, lat]`), width proportional to the value, one color, no arrowheads: a line is a relation, not a route. Each line is a mark with its own tooltip and `data-key="from→to"`; ends that match no region are listed in the description instead of being drawn. With `labels: false` the map carries no text at all. `widthScale: "sqrt"` sizes lines by the square root of value/max, so small flows stay visible next to a giant one. A `[lon, lat]` end is named "lat, lon" in the tooltip (on already-projected paths, "x, y"); `fromLabel` / `toLabel` name a field with each end's name instead ("Port of San Antonio"). `format` sets the number format of the line tooltips apart from the map's. `ends: true` (or `{ radius }`) puts a dot at every place a line joins, once per place. `ends: { radius: [min, max] }` sizes each dot by the sum of the lines meeting there (area-proportional with `scale: "sqrt"`, the default, or `"linear"`); `skip: ["__o"]` leaves those keys without a dot and `skipPoints: true` every point region (a place already drawn as a dot). The dots take their color from the group (one color) or a class (several), never from an inline style, so `.pa-link-ends [data-key="X"] { fill: … }` restyles one without `!important`.
- **Lying down.** `orientation: "landscape"` turns a long, thin territory (Chile, Norway, Vietnam, a river basin) a quarter turn after projecting, north on the left so north-to-south reads left to right; framing, hit areas, markers and links follow, and labels stay upright. `rotate: 90 | -90 | 180` sets the turn by hand.
- **Keys for your page.** Every region, link and marker carries `data-key`: the key your data used for it (a CUT code, an ISO code, a name), or its code or name when it has no data. A page can wire its own lists and highlights to them. Shared attributes are written once: the regions' `stroke`, `stroke-width` and `stroke-linejoin` sit on the `.pa-regions` group, the highlight outline's on `.pa-outlines`, and a region carries `data-color` only when it is not its `fill` (lines, hatched regions). Regions no longer carry the old `data-k`: read `data-key`.
- **Names along an edge.** `edgeLabels: [{ at, label, key? }]` (or `{ data, at, label, key, side, max, ticks }`) draws a rail outside the land of a wide map, at the bottom by default (`side: "top" | "right" | "left"`): a tick at each place (a region key, or `[x, y]` / `[lon, lat]`) and its name. Names are placed in the order given, the first being the one that matters most; one that would collide, or comes after `max`, is still written but hidden (`display="none"`, class `pa-edge-off`), so the page can show it on hover. Each item is a `<g class="pa-edge" data-key>`. Chile lying down gets its regions under the strip, where they cover nothing.
- **Layers.** `layers: [{ geo, label, stroke, width, fill, dash, opacity, below }]` overlays rivers, roads, routes, faults or district lines (or draws them under the regions with `below: true`). A `label` adds a legend key.
- **Style.** `borderColor`, `borderWidth`, `pointRadius`, `lineWidth`, `ramp` (a named or custom sequential ramp), `palette` and `colors` (categories).
- **Register once, use by name.** `registerGeo('biobio', comunas, ['comunas-biobio'])` and then `geo: 'biobio'` in every spec, which keeps tool calls short for an agent.

#### Maps for a static site: projected paths, views and no library in the browser

A site that builds its pages ahead of time can draw every map on the server and ship finished SVG, with nothing of alpaca-chart in the browser.

**Paths projected at build time.** `geo: { paths: { id: "M…Z" }, points?: { id: [x, y] }, names?: { id: name } }` takes SVG path strings already projected and simplified (a `map.json` with one outline per comuna), in pixels with y down. No TopoJSON and no projection run: each path is read to points (`M L H V Z C S Q T A`, absolute or relative) and framed, turned (`orientation: "landscape"`), keyed and colored like any map. A value may be `{ d, at: [x, y] }`, where `at` anchors lines; `points` are places too small for an outline, drawn as dots of `pointRadius`.

**Compact paths.** A detailed map weighs what its coordinates weigh. Paths are written as relative commands rounded to `pathPrecision` decimals, in pixels (1 by default: about 40% fewer bytes than absolute coordinates, with no visible change), and `simplify: 0.5` drops points within half a pixel of the line (Douglas–Peucker on screen). On the 345 comunas of Chile at 1,180 px, the paths go from 516 KB to 176 KB (39 KB gzipped) with no visible change. `pathPrecision: null` writes absolute paths, as before.

**Outlines in a file of their own.** A site that shows the same map on hundreds of pages need not repeat its outlines on each. `mapSprite(spec)` writes an SVG with one `<path id>` per region, projected but not framed (its longer side measures 1000); publish it once (`/maps/chile.svg`) and the browser caches it. With `sprite: "/maps/chile.svg"`, each region is a `<use href="/maps/chile.svg#id">` inside a group whose transform frames and turns the file, so one file serves the wide map, the phone map and every framing (`fitTo` a region). Colors, view classes, tooltips and links stay on the `<use>`; dots are still drawn inline. `only: [ids]` draws a subset (one region's comunas) with the transform of the whole file: give the full geometry and the ids to draw, never a geometry cut down to them (its frame would be another, and every `<use>` would land off). Chile's 345 comunas: the file is 90 KB (26 KB gzipped); each map on a page is 62 KB (10 KB gzipped) with one view, 26 KB gzipped with six. A file loaded from another origin needs CORS, and an SVG opened on its own (in an `<img>`) does not load it. When almost nothing on the map has data (twelve places on a country of 345 communes), `spriteBase: true` draws the rest with a single `<use>` to the group `mapSprite()` writes around all areas (`#all`), and the regions with data, a tooltip or a link on top: hundreds of elements fewer per map. Those background regions have no element of their own (no `data-key`, no class), so leave it off if the page styles or looks them up one by one. It is ignored, and every region keeps its `<use>`, with `only`, when the map omits areas of the file, with `highlightMode: "dim"` or with dashed regions; the file must be written by a version that has the group.

**Views.** `views: [{ id, label, value, … }, …]` draws several readings of one geometry in one SVG. Each view is a patch of the spec (`value`, `data`, `format`, `colorScale`, `scale`, `classes`, `thresholds`, `colors`, `legendTitle`, `tooltip`, plus `highlight`, `links` and `markers` for that view only; `markers: false` leaves a view without points). The first view is drawn as usual. Every other view travels as data: one class per region and view (`pv2-3`: view 2, color class 3), its tooltip in `data-vtip-<id>`, and a `<style>` inside the SVG that paints the view named by `data-view` on the root and hides the other views' legends, labels and lines. Skins and `var(--x, fallback)` colors work as in any chart. Views cannot change the shapes or the frame (`geo`, `key`, `fitTo`, `only`, `orientation`, `width`, `title`, `viewSelector`, `highlightMode`…). A view may bring its own `highlightColor` and `highlightWidth`. With `markers` in a view, every view draws its own batch (a view without them takes the spec's) inside its `pv<i>` group, so switching a view switches its points with the same rule; the dots of all views share one class per color. A view with no data and the first view's ground (one that only switches `markers` or `links`) does not repaint regions: no view classes or rules, and when every view is like that a region whose card is the same in all of them carries only `data-tip`.

```js
plot({
  type: 'choropleth', geo: { paths: map.paths, names: map.label }, data: comunas, key: 'id',
  orientation: 'landscape', fitTo: 'mainland', pathPrecision: 1, simplify: 0.5, href: 'url',
  views: [
    { id: 'inmigrantes', label: 'Foreign-born', value: 'pct_inmigrantes', format: { suffix: '%' } },
    { id: 'mayores', label: 'Aged 65+', value: 'pct_65_mas', highlight: 'c05101' },
  ],
});
```

Switching is one attribute. `alpaca-chart/views` (2 KB minified, 0.86 KB gzipped, no dependencies) does it and moves each view's tooltip to `data-tip`, which is what any hover layer reads:

```js
import { setView, bindViews } from 'alpaca-chart/views';
setView(document.querySelector('#map'), 'mayores');
bindViews(document);   // <button data-set-view="mayores"> switches the maps on the page
```

**Switching with CSS alone.** `viewSelector` keys the view rules on an ancestor of the `<svg>` instead of its `data-view`: a string with `{id}`, or from JavaScript a function `(id, index) => selector`. Radio buttons then switch the map with no script at all, before hydration and after a back button restores the form:

```js
plot({ ...spec, views, viewSelector: '#districts:has(input[data-set-view="{id}"]:checked)' });
// or a class the page sets: viewSelector: '.show-{id}'
```

The first view shows when no selector matches. The function form composes a view from two choices: ``viewSelector: (id) => { const [kind, ring] = id.split('-'); return `#gap:has(#k-${kind}:checked):has(#r-${ring}:checked)`; }``.

The colors, legends, labels and lines follow the selector; **tooltips do not**: they are attributes, which CSS cannot change, so a page's own hover layer asks `activeTip(element)` for the text: it climbs to the mark, reads which view the CSS is showing (the selectors are in the map's own `<style>`, tested with `matches()`) and returns that view's tooltip, or `null`. No binding, no attribute changes:

```js
import { activeTip } from 'alpaca-chart/views';
document.addEventListener('pointerover', (e) => { const t = activeTip(e.target); if (t) showCard(t, e); });
```

`currentView(svg)` answers the same with `viewSelector` too. Keeping `bindViews` on the same radios (to move each view's tooltip into `data-tip`) still works. With `viewSelector`, `setView` still swaps tooltips but no longer repaints the map.

**The world.** Countries match by ISO-2 (`"CL"`), ISO-3 or name. `microstates: true` draws as a dot the states too small for an outline at this scale (Singapore, Malta, Bahrain, Hong Kong…; `"all"` draws every one); lines reach them like any country. **Links** stay what they were: a line is a relation, not a route.

In the browser (`render()` or `toHTML()`), maps are interactive: hovering outlines the shape; clicking a region zooms to fit it (click again, double-click, Esc or the reset button to go back); Ctrl/⌘ + scroll zooms around the pointer (plain scroll keeps scrolling the page); pinch zooms on touch screens; drag pans when zoomed; +/− buttons work from the keyboard. Each color class in the legend is a key: hover it to light up its regions, click to pin. With `time`, every region's color transitions into the next period's instead of jumping, and the zoom is kept while the slider plays.

`lint` warns about rows that match no region or country. Sources: Natural Earth 1:110m (public domain) for the world; Biblioteca del Congreso Nacional for Chilean regions (attribution in `src/geo/data/chile-regiones.js`); U.S. Census Bureau cartographic boundaries 1:10m (public domain) via us-atlas 3.0.1 for US states. In the browser, `dist/alpaca-chart-geo.js` adds the geometries; `toHTML()` includes it only when a page has a map.

### `pointmap` (`dotmap`, `tilemap`)

Dots at longitude/latitude over a real basemap in Web Mercator. Fields `lon`/`lat` are found by name (lon, lng, longitude, longitud / lat, latitude, latitud). `size` → circle area (key in the corner, largest labeled); `hue` → category colors with a legend; numeric `value` → sequential ramp (`midpoint` for diverging, `colorScale` for any matplotlib map). Zoom and center fit the points (`zoom`, `center: [lon, lat]` to fix them).

```js
plot({ type: 'pointmap', data: cities, lon: 'lon', lat: 'lat', size: 'population', label: 'city',
  title: 'Santiago concentrates 40% of the population', source: 'INE' });
```

| Option | Meaning |
|---|---|
| `tiles` | `"osm"` (default, OpenStreetMap), `"esri-gray"`, `"esri-dark"`, `"carto-light"` / `"carto-dark"` (free key: carto.com/basemaps/apikey), `"mapbox-light"` / `"mapbox-dark"` (public `pk.` token in `tilesKey`; `sk.` tokens are refused), `{ url, attribution, subdomains, maxZoom, retina }`, or `false` (vector world outline only). |
| `tilesKey` | Key or token for CARTO, Mapbox or Esri. |
| `basemap` | `false` drops the built-in world outline and its "Natural Earth" attribution (the water tint stays). For city-scale maps with `tiles: false`, where the 110 m outline is a coarse grey line. |
| `markAttrs` | `{ "data-group": "field" }`: a `data-*` attribute on each dot, from that field of its row, to restyle or filter dots with CSS. On `<circle>` marks only (up to 1 500 dots). With `tooltip: false` the dense layer also skips its hover index. |
| `denseDots` | Above 1 500 dots (scatter and pointmap) each dot is a zero-length round-capped stroke (`m dx dy h0`, about 10 bytes instead of 45 with two arcs); `false` keeps the two-arc circles. |
| `merge` | Choropleth: `true` writes the regions that are painted alike in every view, and carry nothing of their own (no tooltip in any view, no `href`, not highlighted, dimmed or dashed), as one `<path>` per paint (class `pa-merged`) instead of one each. For maps of thousands of small regions (city blocks, census tracts) drawn with `tooltip: false`: a region then weighs what its coordinates weigh, about 100 bytes less each (5 700 blocks with three views: 970 KB to 260 KB). Those regions have no element of their own: no `data-key`, no hover outline, nothing for a page to look up one by one. Regions with a tooltip or a link keep their own `<path>`, drawn above. Not with `sprite`. |
| `fillClasses` | Choropleth with more than 1 500 regions: the fill goes in one CSS rule per color (class `pfN` on each region, rules in the map's own `<style>`) instead of a `fill` on every path, about 11 bytes less per region. Colors that cannot go in a rule (the no-data pattern) keep their `fill`. `false` keeps a `fill` attribute on each region. |
| `tileStyle` | `"muted"` (default) desaturates and tints the tiles to the theme (a navy night map on `noche`); `"original"` keeps them as they are. |
| `tileOpacity`, `zoom`, `center` | Tile opacity, fixed zoom level and `[lon, lat]` center. |
| `labels`, `labelValues` | How many dots to name (8 largest by default), or a list; `labelValues: false` hides values. |

The attribution is always drawn. Tiles are external images: they show in inline SVG, `render()` and `toHTML()`, **not** when the SVG is used as `<img>`, opened from a PDF converter, or offline; then the vector world outline underneath still gives context. `await embedTiles(svg)` inlines them as data: URIs (not for OSM, whose tile policy forbids bulk downloads; use `esri-gray` or your own server). It only fetches https images from public hosts (no localhost or private IPs, no redirects, at most 2 MB per tile); pass `{ hosts: ['tiles.example.com'] }` to allow only your own servers. For heavy traffic, use a provider with a key or your own tiles: OSM's servers are donated.

## Dashed shapes: estimates, projections, provisional figures

Some numbers are not firm yet. Instead of a new color (which reads as a new category), alpaca-chart keeps the shape's color and changes its texture: a hatched fill (stripes of the color over a light tint of it) and a dashed outline at 3:1 contrast. Lines get a dashed stroke with hollow points. It works in `bar`, `line`, `area`, `donut`/`pie`, `choropleth` and `symbolmap`.

| Option | Meaning |
|---|---|
| `dashed` | A category, series or region name, or a list (`["Texas", "Ohio"]`); a data field whose truthy rows are dashed (`"provisional"`, accepts `true`, `1`, `"sí"`, `"yes"`, `"x"`); `{ field, equals }`; or `true` for everything. |
| `dashedFrom` | On a time axis (`line`, `area`, `bar`): the first x that is projected. The line turns dashed from the last firm point, projected points are hollow, stacked areas are hatched in each series' color and a soft band with `dashedLabel` marks the stretch. |
| `dashedLabel` | What it means: "Projection", "Preliminary", "Estimate". It is the legend entry (hover it to light up only the dashed shapes), the band label and a line in the tooltip. Defaults to "Estimado"/"Estimate"; `lint` suggests setting it. |

Patterns and dashed strokes mark what is not a firm number, so the distinction never depends on color alone.

## Networks and flows

### `network` (`graph`)

Edges in `data` or `edges` (`from`, `to`, optional `value`), optional `nodes` with `id`, `group` and `size`. Node area ∝ weight (weighted degree by default), color by group; edges curve in the color of their source node (`curveness`, default 0.3; `0` = straight), 1 px wide without a value field. The largest nodes are named (ink with a halo, never overlapping each other or a node); every name is in the tooltip. Hovering a node lights up its neighbors and their edges.

`layout` picks the placement (all deterministic, all fitted to the area):

| `layout` | Placement |
|---|---|
| `force` (default) | Force-directed (Barnes–Hut above 150 nodes). |
| `circular` (`circle`) | Around a circle by group, a gap between groups, names rotated outward. |
| `radial` | A tree from `focus` (or the most connected node); each ring is one step further. Links outside the tree are faint. |
| `concentric` | Rings by weight, the largest in the centre, by group within each ring. |
| `clusters` | One sunflower cluster per group, space ∝ √size. |
| `tree` | The radial tree laid flat (left → right on wide areas), S-shaped connectors. |
| `grid` | A grid ordered by group and weight, every node named. |
| `preset` | Positions you already have (MDS, UMAP, t-SNE, Gephi): `nodes` bring `x` and `y` (`nodeX` / `nodeY` for other field names), fitted with one scale for both axes so the cloud is not stretched; y grows downward unless `flipY: true`. Edges are optional: `nodes` alone draws a positioned scatter with sizes, groups and non-overlapping names. |

`labels` (number, list or `true`), `highlight` (a node and its neighbors), `focus` (a node id: it goes to the center, or the root in `radial`/`tree`, and is highlighted with its neighbors, all labeled; in the browser a click does it with a smooth transition, and a second click or Esc returns), `iterations`, `maxRadius`, `curveness`.

A map you already computed (the product space, a knowledge network) usually wants the nodes to carry the meaning and the edges to recede:

| Option | Meaning |
|---|---|
| `filled` / `hollow` | A field of `nodes` (or a list of ids): those nodes stay filled (or go hollow), the rest are rings of the same color with the background inside. A second encoding without a second color, e.g. the groups one institution specializes in, lit on the same map. Filled nodes are named first; hollow ones in a muted ink. |
| `edgeColor` | `"source"` (default), `"neutral"` (the theme's muted ink) or any color, `var(--line, #e0d6c4)` included. `colors["a→b"]` still pins one edge, drawn on top. |
| `edgeOpacity` / `edgeWidth` | One number for every edge, or `[min, max]` scaled by value (opacity linearly, width by the square root). |
| `stretch` | `layout: "preset"` only: x and y are scaled apart to fill the area, for positions already normalized per axis (0–1 MDS). |
| `minRadius` | Smallest node radius in px (default 2.5). |
| `labelWidth` | Widest node name in px before it is cut with "…" (default 150). |
| `edgeTip` | `false` writes no tooltip on the edges (`tooltip: false` also drops them). Hundreds of edges, each with its own text, weigh more than the drawing. An edge's tooltip names its two nodes as their own tooltips do: with `tooltip: { title: "full" }`, by that field of `nodes` (the whole name), else by their label. |
| `href` | A field of `nodes` with a URL: each node is a link. |

### `chord`

`from`, `to`, `value` rows, or `matrix` + `names`. `directed` (default false), `sort`, `ribbonColor: "smaller" | "larger" | "source"`, `labelOrientation: "radial"`. When the chart is narrow, long names move to a legend.

### `flowchart` (`flow`, `diagram`)

`nodes` with `id`, `label`, `type` (`start`, `end`, `process`, `decision`, `data`, `note`), optional `lane` (swimlanes) and `group`; `edges` (or `data`) with `from`, `to` and an optional `label` ("Yes"/"No"). Layered layout with automatic direction (`direction: "TB" | "LR"`), orthogonal connectors with arrows, loops routed around the side. `nodeWidth` sets the box width. When the lanes are too narrow for the words (a phone), each step carries the name of its lane instead: `swimlanes: true` always draws the lanes, `false` never. `lint` warns (`edge-node`) when an edge names a step that is not in `nodes`.

## Grids, flows and numbers

### `heatmap`

`x`, `y` categories and `value`. Sequential ramp by default, diverging when the values cross 0 (`diverging: false` turns that off, `midpoint` sets another center). Values are written in cells when they fit.

| Option | Meaning |
|---|---|
| `colorScale: { colors, breaks }` | Discrete classes instead of a gradient ([color scales](colorscales.md#classes)); the legend becomes a stepped key with the breaks written under it, formatted with `format`. |
| `midClass: "neutral"` | With breaks around 0, the class that contains 0 is drawn in the neutral tint: cells that barely move are not painted. `midClass: { color }` paints it in that color instead, so a skin patch can set it without replacing the theme. With `midClass`, `colorScale.colors` may also list one color per break (one fewer than the classes): the diverging colors without the middle one, e.g. a 6-color diverging palette with 6 breaks. The mid color is inserted at position k = the number of negative breaks (counted from the top with `reverse`). It needs 0 strictly inside the breaks and not a break itself; otherwise the count must match as usual. |
| `missingLabel` | What the tooltip of a cell without a value says (default `"—"`): `"no data"`. |
| `missing` | Cells without a value: `"hatch"` (default: striped, with a "no data" key), `"tint"`, `"plain"` (outline only) or `"gap"` (nothing). |
| `floor` / `ceiling` | Values below / above are drawn as plain empty cells: the value exists (the tooltip shows it) but it is not colored and does not stretch the scale. |
| `emptyRow` | Text written across a row that has no values at all (`"no data"`), instead of a row of empty cells. |
| `xGroup` / `yGroup` | Group consecutive columns / rows: a tinted band with the group name along the axis. A name that does not fit is cut, with the whole name in its tooltip. |
| `groupColors` | `{ [group]: color }`: each colored group gets a 3 px stripe of its color on the edge of its band that faces the grid (a family's hue under its sectors), instead of the alternate tint. |
| `groupStripe` | Where the `groupColors` stripe goes: `"grid"` (default) on the group band, or `"labels"` on the grid edge on the labels side, between the labels and the cells (over the grid with `xLabelPosition: "top"`, left of it for rows). The group band then keeps only the names. |
| `groupLabels` | `false` drops the band of group names (on a phone they read «Indus…», «Co…»). With `groupColors` the stripes stay, on the grid edge next to the labels (as `groupStripe: "labels"`), and each carries its group name in a tooltip. |
| `cornerLabel` | A title in the empty corner where row labels meet column labels: `"born in ↓ / lives in →"`; `"\n"` breaks it into lines. The row-label column widens to fit it (same cap); what does not fit is cut, whole in the tooltip. |
| `xTicks` / `yTicks` | `{ every: N }`: label every Nth column / row (years every 10, say). |
| `rowTip` | Tooltip of each row label, from this field: what belongs to the whole row and need not repeat in every cell. From JS, also a function of the label. |
| `rowHref` / `colHref` | Row / column labels link to the URL in this field (paths and http(s) only). From JS, also a function of the label. |
| `xLabelAngle`, `xLabelPosition` | Column labels turned (`-90` upright, `-45` slanted) when they do not fit side by side, under the grid (default) or over it (`"top"`). The strip grows to fit; a label cut short keeps its full name in the tooltip. |
| `cellGap` | Space between cells in px (default `2`); `0` joins them with square corners; `[x, y]` per axis. |
| `rowLabelWidth` | Cap of the row-label column: px (`200`) or a fraction of the width (`0.45`); default `0.3`. Longer names are cut, whole in the tooltip. |
| `yLabelPosition` | `"above"` writes each row name over its row, across the full width, and drops the row-label column: the cells get the whole width on a phone. |
| `diagonal` | Cells where `x` equals `y` (stayed in the same region) drawn apart: their own color, outside the color scale (so a huge diagonal does not flatten the rest), a legend entry and a tooltip line. `true`, a label, or `{ label, color, opacity }`. A missing value stays "no data". |
| `cellColor` | A field naming each cell's class ("Revised"); those cells take `colors[class]`, outside the scale, with a legend entry and a tooltip line. A value written as a color is used as is. |
| `labelFormat` | Format of the numeral inside the cells only (tooltip and legend keep `format`). A function returning `""` leaves a cell without a numeral. |

```js
plot({ type: 'heatmap', data, x: 'livesIn', y: 'bornIn', value: 'people',
  diagonal: { label: 'Born and lives here', color: '#7A3E9D' },
  xLabelAngle: -90, xLabelPosition: 'top', rowHref: 'url', cellGap: 0 });
```

### `calendar` (`calendarheatmap`)

One value per day: `x` the date and `value` (or `y`) the measure. Repeated days are added up. A day without a row stays empty: it is not a zero. Values that cross 0 get a diverging ramp.

```js
plot({ type: 'calendar', data, x: 'day', value: 'visits' });
```

| Option | Meaning |
|---|---|
| `layout` | `"year"`: one strip per year, a column per week. `"months"`: one block per month (default when narrow or up to 3 months). |
| `aggregate` | How repeated days combine: `"sum"` (default), `"mean"`, `"max"`… |
| `missingLabel` | What a day without a value says ("no data"). |

### `sankey`

`from`, `to`, `value` (also detects `source`/`target`). Color starts at the first stage with more than one node and flows downstream. `highlight` keeps the color of one node and its flows and mutes the rest.

`nodes: [{ id, label, sub, color, column, tip }]` keeps an id apart from its label, so the same place can sit in two stages without merging or making a cycle; `sub` is the second line under the name, `column` fixes the stage. `order: "given"` keeps the order of `nodes`, `stages: ["Region", "Office", "Country"]` heads the columns, `linkColor: "source" | "target"` (or one per stage) colors the flows, and `colors["from→to"]` pins one. Link paths are written with two decimals; `pathPrecision: 1` (or 0) writes fewer.

Many small nodes stack within a few pixels of each other and their names overprint. `relax: true` separates the labels of each column: every node gets its name and second line, each label moves as little as possible to keep 31 px from its neighbors (a number sets another distance; below 28 px labels are one line), and a label that ended up away from its node gets a thin leader line back to it. Without `height`, the chart grows until the labels fit; with `height`, labels that do not fit drop to one line, then squeeze.

The labels of the middle stages go to the right of their node while they fit whole there; otherwise (a phone) they are centred. `midLabels: "side"` or `"center"` forces one. `"center"` centres the labels of the middle stages on their node, with a halo over the flows: each one has the room between the two neighbouring stages, and with `relax` a long name wraps to two lines above its second line (the column takes 13 px more between labels; with a fixed `height` too small for that, names stay on one line). Centred labels have no leader line: they never leave their column.

The first and last columns of labels take at most 22% of the width each. `labelWidth` sets that cap: px (`240`) or a fraction of the width (`0.3`), one number for both sides, `[left, right]` or `{ left, right }`.

### `alluvial` (`alluvium`)

How a composition shifts from one period to the next. One column per period (`x`), split into its `series`; between two neighbouring columns each series is a ribbon that goes from its size in one to its size in the other. A ribbon never switches series: an alluvial does not claim that anyone moved from one category to another (that is a `sankey`, with measured flows), only that the same category grew or shrank. The stacking order is one for every column, so ribbons never cross.

```js
plot({ type: 'alluvial', data, x: 'census', y: 'people', series: 'continent', scale: 'share',
       breaks: [{ before: '1970', label: 'from here, born abroad' }] });
```

| Option | Meaning |
|---|---|
| `scale: "share"` | Every column to 100 % (default: one scale for all). |
| `order` | Stacking order of the series (default: largest mean share first). |
| `breaks: [{ before, label }]` | Cuts the ribbons before a period, with a dashed line and its text: two counts that do not compare are not joined. |
| `orientation: "vertical"` | Periods run downward: the phone layout. `rowStep` sets the px between periods (34). |
| `shareFormat` | A function (0–100 → text) for the shares in labels and tooltips. |
| `nodeWidth`, `nodeGap`, `labelWidth` | Column thickness (8; 6 when narrow), px between series in a column (2), cap of the end labels (30 % of the width). |

A missing value or 0 leaves the series at zero in that column: its ribbon arrives or leaves in a point, nothing is drawn in between.

### `wordcloud` (`words`, `tagcloud`, `nube`)

Words sized by frequency, done carefully: every word horizontal; each word's **area** proportional to its count (font size grows with the square root); a deterministic spiral layout from the most frequent word outwards, with no collisions; one hue that darkens with frequency, or one color per `series` with a legend. If the important words don't fit, the whole cloud shrinks; the words that still don't fit are named in the alt text, never cut off.

```js
plot({ type: 'wordcloud', data, text: 'word', value: 'mentions', title: '“Data” dominates what companies ask for' });
plot({ type: 'wordcloud', text: openAnswers, title: '…', subtitle: 'Mentions in 312 open answers' });  // raw text
```

| Option | Meaning |
|---|---|
| `text` | Field with the words, or the raw text to count (a string or a list of strings). Raw text drops Spanish and English stopwords and numbers. |
| `textField` | A field of free text in each row (open survey answers): words are counted across rows. |
| `value` | Weight of each word (default: 1 per row, summed). |
| `series` | Color by group, with a legend. |
| `top` | Most words to show (default 80). |
| `stopwords`, `minLength` | Extra words to ignore; shortest word kept (default 3). |
| `minFont`, `maxFont` | Font size range. |
| `highlight` | Words to emphasize; the rest are muted. |

A cloud is good at "what comes up most" and bad at "by how much". `lint` suggests a bar chart (`top: 15`) when there are few words, and asks for a `subtitle` that says what was counted.

### `kpi`

`items: [{ label, value, delta, previous, period, good: "up" | "down", trend: [...], target, format }]`. Delta is a fraction (`0.12` → +12%); `good: "down"` for costs. Tiles reflow into balanced rows.

## Tables

### `table` (`tabla`, `datatable`)

For when the reader needs to look up the exact number. Thin rules between rows and nothing else; numbers right-aligned in tabular figures with the same decimals down each column; empty cells as a dash. Each column gets the indicator that explains it.

```js
plot({
  type: 'table',
  title: 'Two of six projects are already over budget',
  data: projects,
  columns: ['project', 'area',
    { field: 'progress', type: 'progress' },
    { field: 'spent', label: 'Spent / budget', type: 'progress', target: 'budget', good: 'down' },
    'status'],
  sortBy: 'progress',
});
```

| Column `type` | Draws | Inferred when |
|---|---|---|
| `bar` | Value + data bar on a shared scale (diverging around 0) | The main numeric column (`value`/`y`, or the first number); `bars: false` turns it off |
| `delta` | ▲ / ▼ + signed change, green or red by `good` (`"down"` for costs) | Field named var, change, delta, growth, yoy, cambio, variación… |
| `heat` | Cell tinted by a sequential scale (diverging when it crosses 0); `colorScale` per column, also by classes: `{ colors, breaks }` | — |
| `sparkline` | Mini line, last point in the accent | The field holds lists of numbers |
| `progress` | Percent + meter; against `target` (field or number) or as 0–1 / 0–100 | Field named progress, avance, completion…, or meta/target/goal with fractions |
| `badge` | Status pill | Values are status words (done, at risk, late, in progress… in es/en/pt/fr/de): good, warning, critical, info colors |
| `check` | ✓ or a dash, with an accessible label | Booleans, or sí/no, yes/no… |
| `date` | Readable date in the chart's language | ISO dates |
| `link` | Underlined link: `http(s)` and `mailto` open in a new tab; a site path (`"/es/…"`, `"./x"`, `"#y"`) links in the same tab; anything else is text. `text: 'field'` shows another field instead of the URL | URLs |
| `rank` | Position under the current sort | `rank: true` |
| `range` | A rail: the row's value as a dot on `min`–`max`, a shaded `band: [lo, hi]`, a `median` notch and a `ref` tick (each a field or a fixed number). The tooltip lists every part; `refLabel` and `bandLabel` name them. `scale: "row"` gives each row its own scale (indicators in different units); the default is one scale for the column. `refs: [{ field \| value, label }]` adds several labelled ticks; `clip: true` cuts the scale to min–max and `domain: [from, to]` (numbers or fields, e.g. p5–p95) to any span, drawing what falls past an end as a chevron; `minLabel`, `maxLabel`, `medianLabel`, `domainLabel` name the parts; `outsideLabel` says how one falls past an end and `halo: false` drops the ring around the dot. A row without `min`/`max` in a column that has them prints only its number. Same drawing as the `rail` type | — |
| `text`, `number` | Text (wraps to 2–3 lines) and plain numbers | Everything else |

| Option | Meaning |
|---|---|
| `columns` | Order and type: field names or `{ field, label, type, format, align, width, good, target, colorScale, total, lines }`. Omit to use every field. `x`/`label` picks the row-name column and `y` a list of value columns. |
| `formatBy` (column) | One format per row, for a table of indicators in different units (percent, count, money): a field whose value is a format (`"percent"`, `{ suffix: " yrs", decimals: 1 }`; decimals inferred among the rows that share it) or, from JS, a function `(value, row) => text`. Works on `number`, `bar`, `heat`, `delta` and `range` (cell, tooltip and card); a `range` column gets `scale: "row"`, and the column has no total. |
| `sortBy`, `sort` | Column and direction (`"desc"` for numbers, `"asc"` for text by default). `sort: "-sales"` works too. Empty cells always go last. |
| `pageSize`, `page` | Up to 15 rows are shown whole; beyond that, pages of 10. `pageSize: false` shows everything. The pager is numbers and arrows only (`11–20 / 248`, `‹ 1 2 3 … 25 ›`). |
| `query` | Keep rows that contain these words, ignoring accents and case. |
| `total` | Totals row: sums numbers, averages percents and progress, leaves changes blank. `{ sales: "mean" }` per column; `totalLabel` renames it. |
| `group` | Rows under a tinted band per value, with a count. |
| `highlight` | Rows whose name matches get a tint and an accent mark; the bars of the other rows are muted. |
| `top` | Keep the first N rows after sorting. |
| `cards` | `"auto"` (default) turns each row into a card when the columns do not fit (phones): name and main value on top, the bar under them, the other columns as label–value lines. `true` always, `false` never. |
| `density`, `striped` | `"compact"` / `"comfortable"` rows; zebra stripes for very wide tables. |
| `missingLabel` | What a missing cell (and its tooltip) prints instead of the dash: `"no data"`. |

In the browser `render()` adds a search box above 20 rows (`search: false` hides it; `true` forces it), click-to-sort headers (natural order, reversed, then the original order), and page buttons; all of them work from the keyboard and announce `aria-sort` and `aria-current`. Resizing re-renders at the new width, so a table becomes cards on a phone and columns again on a desktop.

The language of the few words a table writes (Total, Search, No results) and the number format come from `locale`; without it, the table recognizes the language from its own title, headers and categories.

