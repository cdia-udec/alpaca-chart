// alpaca-chart type declarations.

export type ChartType =
  | 'auto' | 'bar' | 'column' | 'count' | 'line' | 'area' | 'scatter' | 'bubble'
  | 'regplot' | 'residplot' | 'jointplot' | 'hist' | 'kde' | 'ecdf'
  | 'box' | 'violin' | 'strip' | 'swarm' | 'point' | 'radar'
  | 'treemap' | 'sunburst' | 'donut' | 'pie' | 'heatmap' | 'sankey' | 'kpi'
  | 'network' | 'chord' | 'pyramid' | 'flowchart' | 'gantt' | 'wordcloud' | 'choropleth' | 'symbolmap' | 'pointmap' | 'table' | 'corr' | 'pairplot'
  | 'spark' | 'bump' | 'waffle' | 'dendrogram' | 'dotplot' | 'rail' | 'ribbon' | 'dumbbell' | 'alluvial' | 'waterfall' | 'ridgeline' | 'hexbin' | 'calendar' | 'subplots'
  | 'lollipop' | 'pareto' | 'funnel' | 'likert' | 'marimekko' | 'forest' | 'streamgraph' | 'icicle'
  // Aliases (seaborn and others)
  | 'barplot' | 'countplot' | 'lineplot' | 'scatterplot' | 'histplot' | 'kdeplot' | 'ecdfplot'
  | 'lmplot' | 'boxplot' | 'violinplot' | 'stripplot' | 'swarmplot' | 'beeswarm' | 'pointplot' | 'spider'
  | 'timeline' | 'roadmap' | 'schedule' | 'cronograma' | 'map' | 'mapa' | 'tabla' | 'datatable'
  | 'correlation' | 'corrplot' | 'clustermap' | 'pairs' | 'splom' | 'scattermatrix'
  | 'sparkline' | 'slope' | 'slopegraph' | 'dot-plot' | 'riel' | 'range-rail';

export type Locale = 'es' | 'en' | 'pt' | 'fr' | 'de' | 'auto';

/** rail / table range: a reference tick. `field` reads the row; `value` is a fixed number; `label` is text or a field of the row. */
export interface RailRef {
  value?: number;
  field?: string;
  label?: string;
  color?: string;
}

/** table: one column. A bare field name infers everything. */
export interface TableColumn {
  field?: string;
  label?: string;
  /** Indicator. Inferred when omitted: bar on the main measure, delta on change fields, sparkline on lists of numbers, progress on 0–1 goals, badge on status words, check on booleans. */
  type?: 'text' | 'number' | 'bar' | 'heat' | 'delta' | 'sparkline' | 'progress' | 'badge' | 'check' | 'date' | 'link' | 'rank' | 'range';
  format?: Format;
  /** range: field or fixed number for each part of the rail. */
  min?: string | number;
  max?: string | number;
  /** range: [lo, hi] of the shaded band (e.g. quartiles). */
  band?: [string | number, string | number];
  bandLabel?: string;
  median?: string | number;
  /** range: reference tick (e.g. the national figure) and its name in the tooltip. */
  ref?: string | number;
  refLabel?: string;
  /** range: several reference ticks, each with its label (text or a field of the row) in the tooltip. */
  refs?: RailRef[];
  /** range: the scale is min–max (the column's, or the row's with scale: "row"); a value past an end is a chevron, a ref an open chevron. */
  clip?: boolean;
  /** range: each row's scale, [from, to] as numbers or fields (e.g. ["p5", "p95"]); past an end, a chevron. */
  domain?: [string | number, string | number];
  /** range: names in the tooltip (text, or a field of the row): the two ends (instead of "Range: a–b"), the median, the domain. */
  minLabel?: string;
  maxLabel?: string;
  medianLabel?: string;
  domainLabel?: string;
  /** range: one scale for the column (default) or one per row. */
  scale?: 'shared' | 'row';
  /** range: false drops the ring around the dot. */
  halo?: boolean;
  /** range: how the tooltip says a value falls past a clipped end. */
  outsideLabel?: string;
  /** number/bar/heat/delta/range: one format per row — a field holding each row's format, or (value, row) => text. Range rails go per row; no total. */
  formatBy?: string | ((value: number, row: Record<string, unknown>) => string);
  align?: 'left' | 'right' | 'center';
  width?: number;
  /** delta/progress: whether up is good (default) or down (costs). */
  good?: 'up' | 'down';
  /** progress: field or number to compare against. */
  target?: string | number;
  /** heat: matplotlib colormap or colors. */
  colorScale?: string | string[] | { name?: string; colors?: string[]; reverse?: boolean; mid?: number };
  /** Totals row for this column. */
  total?: boolean | 'sum' | 'mean' | 'min' | 'max' | 'count';
  /** Text: lines before truncating (default 2, 3 for long text). */
  lines?: number;
  /** link: field with the text shown instead of the URL. A full URL opens in a new tab; a site path ("/es/…", "./x", "#y") in the same tab. */
  text?: string;
  /** badge: { value: "#hex" }. */
  colors?: Record<string, string>;
  sortable?: boolean;
}

export type Row = Record<string, string | number | boolean | Date | unknown[] | null | undefined>;
/**
 * A table, in any of these shapes (all become rows):
 * rows `[{ region: "Biobío", sales: 1240 }]`; columns `{ region: ["Biobío"], sales: [1240] }`;
 * header + rows `[["region", "sales"], ["Biobío", 1240]]` or `{ columns: ["region", "sales"], rows: [["Biobío", 1240]] }`;
 * CSV/TSV text `"region,sales\nBiobío,1240"`.
 */
export type Table = Row[] | Record<string, Array<Row[string]>> | [string[], ...Array<Array<Row[string]>>] | { columns: string[]; rows: Array<Array<Row[string]>> } | string;
/** Margin around the chart: a number, [vertical, horizontal], [top, right, bottom, left] or per side. Default: 8 top and bottom, 0 at the sides. */
export type Padding = number | [number, number] | [number, number, number, number] | { top?: number; right?: number; bottom?: number; left?: number; x?: number; y?: number };

export type Format =
  /** JS only: your own formatter, used for value labels, tooltips and axis ticks. */
  | ((value: number) => string)
  | 'number' | 'compact' | 'percent' | 'currency' | 'integer' | 'year'
  | { type?: 'number' | 'compact' | 'percent' | 'currency' | 'integer' | 'year'; prefix?: string; suffix?: string; /** 0–20. */ decimals?: number; currency?: string; scale?: number };

export interface KpiItem {
  label: string;
  value: number;
  /** Relative change as a fraction (0.12 = +12%). */
  delta?: number;
  previous?: number;
  period?: string;
  good?: 'up' | 'down';
  trend?: number[];
  target?: number;
  format?: Format;
  display?: string;
  note?: string;
}

export interface RefLine {
  /** A number, or "mean" / "median" of that axis. */
  y?: number | string;
  /** Same as `y`. dotplot: also a field whose rows all hold the same value. */
  x?: number | string;
  value?: number;
  label?: string;
  color?: string;
  /** dotplot: false writes the label without the value, on the line and in its tooltip. */
  showValue?: boolean;
  /** dotplot: dash the line: true (3 3) or an SVG dash pattern ("4 2"). */
  dash?: boolean | string;
}
/** scatter: { x, y } rings a point, only one of them draws a line. Elsewhere an event at `x`, or with `to` a range from `x` to `to` (shaded, its label at the start, never truncated). */
export interface Annotation { x?: string | number | Date; y?: string | number; to?: string | number | Date; label?: string; color?: string }
/** line `spans`: a label for the span between two marks (a span average, not a value at any year). "\n" breaks lines. */
export interface Span { from: string | number; to: string | number; label: string }

export interface Theme {
  name: string;
  mode: 'light' | 'dark';
  surface: string; ink: string; lede: string; muted: string;
  grid: string; axis: string; baseline: string; tint: string; tint2: string; dim: string; other: string;
  link: number;
  categorical: string[]; sequential: string[]; diverging: string[];
  status: { good: string; warning: string; critical: string };
  /** stretch / titleStretch: width in % of labels and titles, for fonts with a width axis. */
  font: { family: string; mono: string; import: string; stretch?: number; titleStretch?: number };
  type: { title: number; subtitle: number; label: number; axis: number; legend: number; source: number; titleWeight: number };
  marks: { barRadius: number; barMax: number; barMaxH: number; lineWidth: number; pointRadius: number; gap: number; ring: number; areaOpacity: number; bandOpacity: number; dotOpacity: number };
  axes: { inside: boolean; grid: boolean };
  layout: { padding?: Padding };
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends any[] ? T[K] | string : DeepPartial<T[K]>) : T[K] };
/** Simple theme tokens, mapped onto the full theme. */
export interface ThemeTokens {
  /** Alias of surface. */
  background?: string;
  /** Alias of ink. */
  text?: string;
  /** Color of what `highlight` marks. */
  accent?: string;
  /** Grid color, or { color, dash, width }. */
  grid?: string | { color?: string; dash?: string; width?: number };
  /** Axis color, or { color, width }. */
  axis?: string | { color?: string; width?: number };
  tooltip?: { bg?: string; ink?: string };
  /** Corner radius of bars and tiles. */
  radius?: number;
  barRadius?: number;
  font?: string | { family?: string; mono?: string; import?: string; stretch?: number; titleStretch?: number };
}
/** JSON theme: deep-merged over `extends` (default "papel"). Strings: built-in or registerTheme() names. */
export type ThemeInput = 'papel' | 'noche' | 'light' | 'dark' | 'cantaria' | 'cantaria-noche' | (string & {}) | (Omit<DeepPartial<Theme>, 'grid' | 'axis' | 'font'> & ThemeTokens & { extends?: 'papel' | 'noche' | (string & {}) })

/** matplotlib colormap name (case-insensitive, `_r` reverses), a list of hex colors, or { name | colors, reverse, mid }. */
/**
 * `breaks` (ascending) turns the scale into discrete classes: `colors` needs breaks.length + 1 entries, or give `name` and it is sampled.
 * Repeated breaks are merged (the empty class between them and its color drop out). `closed`: "left" (default) puts a value equal to a
 * break in the class above (breaks[i−1] ≤ v < breaks[i]); "right" in the class below (breaks[i−1] < v ≤ breaks[i]).
 * `breaks: []` with one color is a single class.
 */
export type ColorScale = string | string[] | { name?: string; colors?: string[]; reverse?: boolean; mid?: number; breaks?: number[]; closed?: 'left' | 'right' };
export type LegendPosition = 'top' | 'bottom' | 'left' | 'right';
/** Named proportions for `aspect`. */
export type AspectPreset = '16:9' | '4:3' | '1:1' | '4:5' | '9:16' | 'reel' | 'story' | 'square' | 'feed' | 'wide';
export type TileProvider = 'osm' | 'esri-gray' | 'esri-dark' | 'carto-light' | 'carto-dark' | 'mapbox-light' | 'mapbox-dark';
export type NetworkLayout = 'force' | 'circular' | 'radial' | 'concentric' | 'clusters' | 'tree' | 'grid' | 'circle' | 'preset';

/** A color set for `skins`: patches only colors. */
export interface Skin {
  /** CSS selector of an ancestor under which this skin applies (every skin but the first). */
  when?: string;
  theme?: ThemeInput;
  palette?: string | string[];
  ramp?: string | string[];
  colorScale?: ColorScale;
  colors?: Record<string, string>;
}

export interface TooltipSpec {
  /** Field for the header. */
  title?: string;
  /** "Field: value" lines from the mark's rows. */
  fields?: Array<string | { field: string; label?: string; format?: Format }>;
  /** Field with pre-written text (may hold line breaks), appended as is. */
  text?: string;
  /** Drop the default lines. */
  replace?: boolean;
  /** Drop only these default lines, by name: "Escala" drops "Escala: 0–40" (the text before the colon, or the whole line). */
  omit?: Array<string | RegExp>;
}
export interface TooltipContext { title: string; lines: string[]; rows: Row[]; row?: Row; match?: Record<string, unknown> }
export interface XBand { from: string | number; to?: string | number; label?: string; color?: string }

/** Geometry projected at build time: SVG path strings in pixels (y down), keyed by id. */
export interface PathsGeo {
  paths: Record<string, string | { d: string; at?: [number, number]; name?: string }>;
  /** Places too small for an outline, drawn as dots. */
  points?: Record<string, [number, number]>;
  /** Display names (a [name, …] array uses the first). */
  names?: Record<string, string | string[]>;
}

/** One pyramid of a multi-view pyramid (e.g. one census): its own rows on the shared frame and value scale. */
export interface PyramidView {
  /** Goes in data-view: lowercase letters, digits, "-" or "_" (default: the index). */
  id?: string;
  label?: string;
  data?: Row[];
  /** An outline shown only in this view (the spec-level one stays on top of every view). */
  compareData?: Row[];
  ageUnknown?: string | string[];
  /** How this view's printed ends are read, when its book uses another convention. */
  ageBounds?: 'inclusive' | 'touching' | 'auto';
  tooltip?: Spec['tooltip'];
  age?: string;
  sex?: string;
  value?: string;
}

/** One reading of a multi-view choropleth: a patch of the spec over the same shapes. */
export interface MapView {
  /** Goes in data-view / data-vtip-<id>: lowercase letters, digits, "-" or "_" (default: the index). */
  id?: string;
  label?: string;
  value?: string;
  data?: Row[];
  format?: Spec['format'];
  colorScale?: Spec['colorScale'];
  scale?: Spec['scale'];
  classes?: number;
  thresholds?: number[];
  midpoint?: number;
  colors?: Record<string, string>;
  legendTitle?: string;
  legend?: boolean;
  tooltip?: Spec['tooltip'];
  missing?: 'hatch' | 'plain' | 'context';
  /** Outlined in this view only. */
  highlight?: string | string[];
  /** This view's outline color and width (default the spec's, or the theme ink at 1.5 px). */
  highlightColor?: string;
  highlightWidth?: number;
  /** This view's lines (replace the spec's). */
  links?: Spec['links'];
  /** This view's points (replace the spec's); false: none in this view. */
  markers?: Spec['markers'] | false;
}

/** Maps: points on top. Dots are lean: border and opacity on the group, one class per color. */
export interface MapMarkers {
  data: Row[];
  lon?: string; lat?: string; label?: string;
  /** Field with a size: area-proportional circles. */
  size?: string;
  /** A color, or a field with one per row (a CSS var with fallback works). */
  color?: string;
  /** Field written as data-key (default key, id, code, else the label). */
  key?: string;
  /** Legend key with this name (in the marker color). */
  legend?: string;
  /** Radius without a size field (default 4.5). */
  radius?: number;
  /** Radius of the largest dot of a size field (default 14). */
  maxRadius?: number;
  /** Radius of the smallest dot of a size field (default 3). */
  minRadius?: number;
  /** false: no text labels next to the dots. */
  labels?: boolean;
  /** Dot border: false for none, or a color (default the background). */
  stroke?: false | string;
  /** Border width in px (default 1.5). */
  strokeWidth?: number;
  /** Fill opacity of every dot (default 0.8 on dots over 6 px, else 1). */
  opacity?: number;
  /** Decimals of cx, cy and r (default `pathPrecision`, else 2). */
  precision?: 0 | 1 | 2 | 3;
  /** Margin in px kept at the map edge for a dot and its label (default 12). */
  inset?: number;
  /** The dot's tooltip, like the chart `tooltip`, over the marker row (title: its label; line: its size). */
  tooltip?: Spec['tooltip'];
  /** Number format of the size in the tooltip (default the map's `format`). */
  format?: Format;
}

/** Maps: a rail of names along one side, outside the land. */
export interface EdgeLabel {
  /** A region key, or a point [x, y] / [lon, lat]. */
  at: string | number | [number, number];
  label: string;
  /** data-key of its <g class="pa-edge"> (default `at` when it is a key). */
  key?: string;
}

/** A line end: a region key (same matching as `key`) or a point [lon, lat] ([x, y] on already-projected geometry). */
export type MapLinkEnd = string | [number, number];
/** Maps: lines between places. A line is a relation, not a route: curved, one color, no arrowheads, width by value. */
export type MapLinks = Array<{ from: MapLinkEnd; to: MapLinkEnd; value?: number }> | {
  data: Row[]; from?: string; to?: string; value?: string; color?: string; curveness?: number;
  /** [min, max] stroke width in px (default [0.75, 6]). */
  width?: [number, number];
  /** "linear" (default): width ∝ value / max; "sqrt": ∝ its square root, so small flows stay visible. */
  widthScale?: 'linear' | 'sqrt';
  opacity?: number; label?: string;
  /** Fields with the name of each end in the line's tooltip (a point end is otherwise named by its coordinates). */
  fromLabel?: string; toLabel?: string;
  /** Number format of the line's tooltip (default the map's `format`). */
  format?: Format;
  /**
   * A dot at each place a line joins (true: radius 2.5). `radius: [min, max]` sizes it by the sum of the lines meeting there
   * (area-proportional with `scale: "sqrt"`, default; or "linear"); `skip`: keys left without a dot; `skipPoints`: point regions too.
   */
  ends?: boolean | { radius?: number | [number, number]; scale?: 'sqrt' | 'linear'; skip?: string | string[]; skipPoints?: boolean };
};

export interface Spec {
  type?: ChartType;
  data?: Table | Record<string, number>;
  title?: string;
  /** Accessible name (the `aria-label`) without drawing a title; default `title`, else a name generated from the description (the chart type with `meta: false`). */
  ariaLabel?: string;
  /**
   * What the SVG says to LLMs, crawlers and screen readers, before its CSS and geometry: <title>, <desc> and a <metadata>
   * with schema.org Dataset JSON-LD holding the data as CSV (raw values, only the fields the chart uses). Off by default inside the SVG
   * (toHTML and dashboards put it in the page); `true` for up to 50 rows, `{ rows }` changes the cap (0: no data), `{ title: false }` drops <title>, `false` turns it all off.
   */
  meta?: boolean | { rows?: number; title?: boolean };
  /** false: leave max-width:100% and height:auto out of the root <svg> inline style, so page CSS sizes it without !important. */
  inlineSize?: boolean;
  /**
   * Base of the SVG's internal ids (aria description, clip paths, gradients, hatch patterns, markers; maps: clip, no-data pattern):
   * each becomes "<idPrefix>-<kind>". Without it, ids carry a hash of what the chart draws (colors left out, so skins keep them),
   * so two charts that draw differently never share one. Set it when one chart appears twice on a page.
   */
  idPrefix?: string;
  subtitle?: string;
  source?: string;
  x?: string;
  y?: string | string[];
  series?: string;
  color?: string;
  /** Value field. rail: the row value drawn as the dot (a field, or a number). */
  value?: string | number;
  label?: string;
  group?: string;
  path?: string[];
  /** Bubble size field. network: node weight (field of `nodes`). dendrogram: each leaf's weight (bar + figure; joins add up). */
  size?: string;
  /** dendrogram (rows input): a second line under each leaf name; "\n" in the value splits it into several lines (rows grow to fit). */
  sub?: string;
  /** dendrogram with `sub` and `size`: "label" (default) fits `sub` into the names column; "full" runs it under the size column too (bar and count move to the name line). */
  subWidth?: 'label' | 'full';
  from?: string;
  to?: string;
  items?: KpiItem[];
  format?: Format;
  /** x values when x is a measure (scatter, regplot, hist). line on dates: "year" writes only the year. dendrogram (horizontal): the height-axis ticks, like `tickFormat`. */
  xFormat?: Format;
  /** dendrogram: format of the height-axis ticks, apart from `format` (tooltips). Default: `format`. */
  tickFormat?: Format;
  /** Axis ticks of the value axis (line, area, bar), apart from `format` (labels, tooltips). Default: `format`. */
  yFormat?: Format;
  /** "center": area only, stacked around a central axis (streamgraph). */
  /** bar only: "diverging" (Likert answers around zero, named in `order`) and "marimekko" (width by total, height by share). */
  stack?: boolean | 'percent' | 'center' | 'diverging' | 'marimekko';
  /** bar (vertical): field(s) drawn as a line with points over the bars, on the same axis. */
  line?: string | string[];
  /** bar: sorted bars plus the cumulative share on one 0–100% axis; a number (80) also draws that reference. */
  pareto?: boolean | number;
  /** bar: field with the target of each bar, drawn as a tick across it. */
  target?: string;
  /** Stacked bar/column: px between stacked segments (default 2; 0 joins them). */
  stackGap?: number;
  /** bar: bars diverge from this value instead of 0 (`baseline: 100` for an index with Chile = 100). Axis, labels, tooltips and refLines stay in the original scale; a line marks the base. Ignored when stacked. */
  baseline?: number;
  /** bar with `baseline`: the name on the base line ("Chile" → "Chile · 100"); false drops the line. */
  baselineLabel?: string | false;
  horizontal?: boolean;
  sort?: 'desc' | 'asc' | 'none' | 'alpha' | 'start' | 'gap' | 'median';
  top?: number;
  highlight?: string | string[];
  /** Written in place of the marks when `data` has no rows ("No region passes 2,000"), instead of failing. */
  empty?: string;
  /** line/area with facet: the other panels' lines in gray behind each one (default true with one line per panel). */
  context?: boolean;
  /** treemap: gather tiles too small for their name into one "+5" tile (default true). */
  foldSmall?: boolean;
  /** Dashed shapes (hatched fill + dashed outline): names, a data field, { field, equals } or true. */
  dashed?: string | string[] | boolean | { field: string; equals?: unknown };
  /** line/area/bar on a time axis: dashed from this x on (a projection). */
  dashedFrom?: string | number;
  /** Meaning of the dashed shapes: legend, band label and tooltip. */
  dashedLabel?: string | false;
  /** Elsewhere a list names what to label; donut: where the names go. */
  labels?: boolean | 'auto' | number | string[] | 'outside' | 'inside' | 'legend';
  labelsFor?: Record<string, string>;
  refLines?: RefLine[] | RefLine;
  annotations?: Annotation[];
  index?: boolean;
  curve?: 'linear' | 'smooth' | 'step';
  /** line: false draws each value as a loose mark at its true x, with no line between them (a line reads as interpolation: irregular censuses). No end labels by default; a `dashed` series is hollow. */
  /** scatter: a field; the points are joined in its order (true: in data order). line: false draws loose marks. */
  connect?: boolean | string;
  /** scatter: two cuts (default: the medians) and names [top left, top right, bottom left, bottom right]. */
  quadrants?: boolean | { x?: number; y?: number; labels?: string[] };
  /** point: forest plot (squares sized by `size`, intervals, a no-effect line, figures at the right). */
  forest?: boolean;
  /** bar: "lollipop" (stem and dot) or "funnel" (centered bars with conversion rates). line with `connect: false`: a dot (default) or a column of fixed width from zero ("column" implies `connect: false`; no log scale). Series that share an x stand side by side around it. */
  mark?: 'dot' | 'column' | 'lollipop' | 'funnel';
  /** line with `mark: "column"`: column width in px (default 18, 14 under 420 px); narrowed only when neighbours would touch. */
  barWidth?: number;
  /** line: a label per span between consecutive marks, under the x axis with a bracket from mark to mark. true / "rate": average change per x unit ("a year" on years and dates); "change": the whole difference; "growth": compound average annual growth, (b / a)^(1 / years) − 1, "+1,8 % al año" (exact dates as x); or your own spans. At most 2 rows of labels on a phone, 3 otherwise; one that fits nowhere keeps its bracket and tooltip. Computed on the first non-dashed series in focus. */
  spans?: boolean | 'rate' | 'change' | 'growth' | Span[];
  zero?: boolean;
  /** box: overlay observations. line: markers on every point, or only on the series named (list or { series: true }). */
  points?: boolean | string[] | Record<string, boolean>;
  /** line: stroke width per series, in px. Legend and end labels are unchanged. */
  lineWidths?: Record<string, number>;
  /** treemap: "wrap" writes long names on as many lines as the tile's height allows, with the share under them whenever it fits at some size; then the name alone; then truncated with "…". */
  tileLabels?: 'auto' | 'wrap';
  /** treemap: a title band on each group: true (first level) or depths (1 = first). Added to the group's area. */
  groupTitles?: boolean | 'auto' | number[];
  /** treemap with `focus`: the share each tile prints — of the group (default), of the whole, or both. When it does not fit, a shorter one: "both" falls back to the group share, "total" to the bare figure. */
  shareOf?: 'group' | 'total' | 'both';
  xScale?: 'linear' | 'log';
  yScale?: 'linear' | 'log';
  trend?: boolean;
  xLabel?: string;
  /** What each mark says on hover beyond its value: fields of its rows, pre-written text, or (JS) a function. true keeps the defaults (dendrogram: also a card on every join). */
  tooltip?: boolean | string | Array<string | { field: string; label?: string; format?: Format }> | TooltipSpec | ((d: TooltipContext) => string | string[] | { title?: string; lines?: string[] } | null | false);
  /** line/area: false writes a tooltip column per x instead of the browser crosshair. */
  crosshair?: boolean;
  /** line/area/bar: an interval already computed, drawn as is. rail: [lo, hi] fields (or numbers) of the shaded band. */
  band?: { lower: string; upper: string; label?: string } | [string | number, string | number];
  /** bar: tooltip text for a missing value (never drawn as 0). heatmap: tooltip text of a cell without a value (default "—"). table: what a missing cell and its tooltip print instead of "—". */
  missingLabel?: string;
  /** bar: text written at the base of a missing bar. */
  missingMark?: string;
  /** bar (columns), line, area: shaded ranges of the x axis. */
  xBands?: XBand | XBand[];
  /** treemap tiles, horizontal bar names, scatter dots, choropleth regions, network nodes (field of `nodes`): field with the URL to link to (paths and http(s) only). */
  href?: string;
  /** scatter/bubble: rows where this field is truthy are hollow dots. network: a field of `nodes` or a list of node ids drawn hollow. */
  /** scatter/pointmap: above 1 500 points, dots are round-capped zero-length strokes (~10 bytes each); false keeps the two-arc circles. */
  denseDots?: boolean;
  /** choropleth: above 1 500 regions the fill is one CSS rule per color (class `pfN`) instead of a `fill` on each path; false keeps the attribute. */
  fillClasses?: boolean;
  /** choropleth: regions painted alike in every view and with nothing of their own (no tooltip, link, highlight or hatch) are written as one `<path>` per paint. They have no element of their own (no `data-key`). */
  merge?: boolean;
  hollow?: string | string[];
  /** scatter/bubble: rows where this field is falsy are hollow dots. network: a field of `nodes` or a list of ids that stay filled; the rest are hollow. */
  filled?: string | string[];
  /** sankey: a heading over each column. */
  stages?: string[];
  /** sankey: separate crowded node labels (true = 31 px between centers, or a number of px), with leader lines to moved ones; grows the height when it is not set. */
  relax?: boolean | number;
  /** sankey: labels of the middle stages beside the node ("side", default) or centred on it across the room between the neighbouring stages, wrapped to two lines ("center": the narrow composition). */
  /** flowchart: lanes as columns; by default a narrow chart writes the lane in each step. */
  swimlanes?: boolean;
  midLabels?: 'side' | 'center';
  /** sankey: flows take the source's or the target's color, or one per stage. */
  linkColor?: 'source' | 'target' | Array<'source' | 'target'>;
  /** facet: a field written under each panel name; every panel reserves room for it. */
  panelNote?: string | ((key: string, rows: Row[]) => string);
  /** facet: each panel name in a colour — true: its series colour; { panel: color }; or (panel, rows) => color. Hex colours are darkened if needed to stay readable. */
  panelColor?: boolean | Record<string, string> | ((key: string, rows: Row[]) => string | null | undefined);
  yLabel?: string;
  aggregate?: 'sum' | 'mean' | 'median' | 'max' | 'min' | 'count' | 'last' | 'first';
  /** Entity → color. Any color may be "var(--name, #fallback)": the page decides it, the fallback is used to compute. */
  colors?: Record<string, string>;
  /** Several color sets in one SVG, chosen by page CSS. The first is the default; the rest need `when` (a CSS selector of an ancestor). */
  skins?: Skin[] | null;
  /**
   * A light SVG for tiny chrome-less marks repeated in an HTML page that already says what they are (rail, spark):
   * no <style>, aria-hidden, no <title>/<desc>, no empty groups, background or data-pa-*, no inline max-width.
   * A var() colour is written once (style="fill:var(--x, #fb)"). With skins, colours that change between skins
   * live in content-named variables on `.pa-skins`; `{ skinCSS: false }` leaves their rules to skinCSS(specs), once per page.
   */
  bare?: boolean | { skinCSS?: boolean };
  /**
   * For HTML pages with many inline charts (no runtime): the same drawing in fewer bytes. Skin colors as classes
   * f<N>/s<N>, a leaner root (no xmlns, inherit font-family, runtime data-pa-*, inline size style), tooltips as a line
   * table on the root (`data-tips`) with indices per mark (`data-t`, read with tipOf() from alpaca-chart/views),
   * inheritable attributes hoisted to their <g>. Rules in the SVG's <style>, or once per page from
   * baseCSS({ compact: true }) with `baseCSS: false`. An object turns parts off. Not for standalone SVG files.
   */
  compact?: boolean | { skins?: boolean; root?: boolean; tips?: boolean; hoist?: boolean };
  /** choropleth: false leaves out each region's data-key, for a map no page script reads. */
  regionKeys?: boolean;
  /** false: the <style> of the SVG leaves out the rules every chart repeats; the page writes them once from baseCSS(). Skins, views and the accessible name stay. */
  baseCSS?: boolean;
  /** wordcloud: extra words to ignore when counting raw text. */
  stopwords?: string[];
  /** wordcloud: smallest font size (default 11). */
  minFont?: number;
  /** wordcloud: largest font size (default from the panel size). */
  maxFont?: number;
  theme?: ThemeInput;
  /** A palette family ("cdia"; minimal 5-color "arcilla", "nordico", "tinta": categorical + matching ramps, light and dark), a palette name ("okabe-ito", "tab10", "Set2"…, or any colormap, sampled) or a list of colors. */
  palette?: PaletteFamily | (string & {}) | string[];
  /** Alternative palettes in one SVG (names, or true for every family). The first (or `palette`) is the default; `data-palette="name"` on an ancestor switches. */
  palettes?: Array<PaletteFamily | (string & {})> | boolean | string | null;
  ramp?: string | string[];
  hue?: string;
  /** subplots: different charts in one SVG. Each panel inherits data, fields and look from the outer spec. */
  plots?: Array<Spec & { span?: number; rowSpan?: number }>;
  /** subplots: relative column widths / row heights. */
  widths?: number[];
  heights?: number[];
  /** subplots: panel letters: true | "a" → a), "A" → A), "(a)" → (a). */
  letters?: boolean | 'a' | 'A' | '(a)' | '(A)';
  facet?: string;
  col?: string;
  /** facet: shared y scale; "span" = same span, own floor, same plot size in px. */
  sharey?: boolean | 'row' | 'col' | 'span';
  sharex?: boolean | 'row' | 'col';
  panelHeight?: number;
  time?: string;
  timeValue?: string | number;
  compare?: 'previous' | 'first' | string | number | false;
  compareData?: Row[];
  colorBy?: 'group' | 'change' | 'label';
  change?: boolean;
  playInterval?: number;
  xRange?: [string | number, string | number];
  /** Two dates (or years) on a time axis. */
  xDomain?: [number | string | Date, number | string | Date];
  yDomain?: [number, number];
  ci?: boolean | number;
  errorbar?: 'ci' | 'sd' | 'se' | 'pi' | 'none' | false;
  estimator?: 'mean' | 'median' | 'sum' | 'count';
  focus?: string | string[];
  font?: string | { family: string; import?: string };
  textScale?: number;
  fontScale?: number;
  labelScale?: number;
  depth?: number;
  half?: boolean;
  bins?: number;
  binWidth?: number;
  stat?: 'count' | 'percent' | 'density' | 'probability';
  kde?: boolean;
  multiple?: 'layer' | 'stack' | 'dodge' | 'fill';
  /** kde/line: fill the area. ridgeline: "median" (default without `hue`) shades each row by its median; true, one color; false, outline only. */
  fill?: boolean | 'median';
  /** ridgeline: share of the tallest ridge that may cover the row above (0–0.85, default 0.6). */
  overlap?: number;
  /** hexbin: cell shape. */
  shape?: 'hex' | 'square';
  /** waterfall: name of the opening bar when `start` is a number. */
  startLabel?: string;
  /** regplot: degree of the polynomial. Categories or series: their order. sankey: "given" keeps the nodes as they come. */
  order?: number | string[] | 'given';
  lowess?: boolean;
  logx?: boolean;
  /** regplot with `lowess`: share of the points used in each local fit (default 2/3). */
  frac?: number;
  /** regplot: false draws only the fit. */
  scatter?: boolean;
  /** regplot: false carries the fit to the ends of the axis. */
  truncate?: boolean;
  /** hist: outlines instead of bars. */
  element?: 'bars' | 'step';
  /** pointmap: false hides the values next to the names. */
  labelValues?: boolean;
  /** wordcloud: shortest word counted from raw text (default 3). */
  minLength?: number;
  annotate?: boolean;
  /** jointplot: center plot. pairplot: "reg" adds a fit line to every scatter panel. */
  kind?: 'scatter' | 'reg';
  /** corr/pairplot: numeric fields to relate (default: all numeric; pairplot: first 6). */
  vars?: string[];
  /** corr: "pearson" (default) or "spearman". */
  method?: 'pearson' | 'spearman';
  /** corr: "lower" (default) or "full" (default with `cluster`). */
  triangle?: 'lower' | 'full' | boolean;
  /** corr: hierarchical clustering order + dendrogram (clustermap). */
  cluster?: boolean;
  dendrogram?: boolean;
  /** corr: grey out cells with p ≥ alpha. */
  alpha?: number;
  cellSize?: number;
  /** pairplot: diagonal panels ("kde" by default with hue). */
  diag?: 'hist' | 'kde';
  /** pairplot: above the diagonal. */
  upper?: 'corr' | 'scatter' | false;
  corner?: boolean;
  panelSize?: number;
  marginal?: 'hist' | 'kde';
  inner?: 'box' | 'quartiles' | 'points' | 'stick' | 'none';
  split?: boolean;
  axis?: string;
  axes?: string[];
  normalize?: boolean;
  /** Legend on/off or position (default top; left/right fall back to bottom under 520px). */
  legend?: boolean | LegendPosition | { position?: LegendPosition };
  legendTitle?: string;
  /** Drop legend entries (series, first level, group); colors stay fixed and the entries stay in the legend, faded. */
  exclude?: string | string[];
  /** Continuous color scale. Aliases: cmap, colormap. */
  colorScale?: ColorScale;
  cmap?: ColorScale;
  colormap?: ColorScale;
  locale?: Locale;
  /**
   * Fixed proportion of the whole SVG (title, legend and source included):
   * "16:9" (960×540), "4:3" (800×600), "1:1" (720×720), "4:5" (640×800),
   * "9:16" / "reel" / "story" (540×960), any "W:H", or width / height as a number.
   * `width` or `height` alone scales it; both together win over `aspect`.
   * Ignored by table, kpi, spark and rail.
   */
  aspect?: AspectPreset | `${number}:${number}` | number;
  width?: number;
  height?: number;
  padding?: Padding;
  fontFamily?: string;
  fontImport?: boolean;
  /** false drops the background rectangle (the page shows through); with `bare`, true draws it. */
  background?: boolean;
  maxSlices?: number;
  centerValue?: string;
  centerLabel?: string;
  midpoint?: number;
  diverging?: boolean;
  /** choropleth/symbolmap: "chile" (default), "usa", "world", a registered name, your own GeoJSON (FeatureCollection, Feature, Feature[] or geometry) or TopoJSON. In the browser, render() also accepts a URL. */
  geo?: 'chile' | 'usa' | 'world' | string | object | object[] | PathsGeo;
  /** TopoJSON: object to draw (default: the first). */
  geoObject?: string;
  key?: string;
  /** Feature property matched against `key` (auto-detected when omitted). */
  featureKey?: string;
  /** Feature property with the display name. */
  nameKey?: string;
  projection?: 'mercator' | 'equalEarth' | 'albersUsa' | 'equirectangular' | 'conic' | 'identity' | 'planar' | { type: string; parallels?: [number, number]; rotate?: number; center?: [number, number] };
  /** Zoom to regions, a [lonMin, latMin, lonMax, latMax] box, or "markers". */
  fitTo?: 'mainland' | 'markers' | string | string[] | [number, number, number, number];
  /** Maps: lines between places (region keys or [lon, lat]); width ∝ value, one color, no arrowheads. */
  links?: MapLinks;
  /** Maps with `fitTo`: margin around what is framed. A fraction of the framed extent on each side (default 0.06; 0 = flush) or pixels ("12px"). */
  fitPadding?: number | `${number}px`;
  /** Maps with `highlight`: "dim" (default) outlines it and draws the rest at half opacity; "outline" only outlines it. */
  highlightMode?: 'dim' | 'outline';
  /** Maps: outline color of highlighted regions (default the theme ink; CSS var with fallback, skins and views welcome). Other charts: color of the one highlighted series or category (default the theme accent, Cantaria magenta #DC008D). */
  highlightColor?: string;
  /** Browser, `geo` as a URL: what shows while the map downloads. Default the library's loader; "spinner", a status text, or false. */
  loading?: boolean | 'spinner' | string;
  /** Maps: outline width of highlighted regions, in px (default 1.5). */
  highlightWidth?: number;
  /** Maps: turn the projected map clockwise (labels stay upright). -90 puts north on the left. */
  rotate?: 90 | -90 | 180 | 270;
  /** Maps: "landscape" lays a tall territory on its side (north left); "portrait" stands a wide one up. bar: "horizontal" | "vertical". dendrogram: root left ("horizontal", default) or on top ("vertical"). */
  orientation?: 'landscape' | 'portrait' | 'horizontal' | 'vertical';
  markers?: Array<{ lon: number; lat: number; label?: string; value?: number; color?: string }> | MapMarkers;
  /** Maps: draw only these regions (codes or names); with `sprite`, framed in the whole file's coordinates. */
  only?: string | string[];
  /** Wide maps: a rail of names along one side, outside the land; hidden ones (collision, past `max`) stay in the SVG with display="none". */
  edgeLabels?: EdgeLabel[] | { data: Row[]; at?: string; label?: string; key?: string; side?: 'bottom' | 'top' | 'right' | 'left'; max?: number; ticks?: boolean };
  layers?: Array<{ geo: object | string; label?: string; stroke?: string; width?: number; fill?: string; dash?: boolean | string; opacity?: number; below?: boolean; object?: string }>;
  borderColor?: string;
  borderWidth?: number;
  pointRadius?: number;
  /**
   * choropleth: several readings of one geometry in one SVG. pyramid: several pyramids (one per census) on one frame and value scale,
   * each in its own `.pv<i>` group; the spec-level `compareData` outline stays on top. Switch with `data-view` on the root
   * (alpaca-chart/views) or `viewSelector`.
   */
  views?: MapView[] | PyramidView[];
  /**
   * choropleth or pyramid with `views`: CSS-only switching from outside the SVG. The selector of an ANCESTOR of the <svg> under which a view shows,
   * with "{id}" (e.g. "#block:has(input[value={id}]:checked)"), or a function (id, index) => selector. The rules then follow it instead
   * of `data-view`; the first view shows when none matches. Tooltips (attributes) still need setView/bindViews to swap.
   */
  viewSelector?: string | ((id: string, index: number) => string);
  /** Maps: decimals of the compact relative paths, in px (default 1); `null` writes absolute paths, as before. sankey: decimals of the link paths (default 2). */
  pathPrecision?: 0 | 1 | 2 | 3 | null;
  /** Maps: on-screen simplification tolerance in px (Douglas–Peucker); 0.3–1 is invisible. */
  simplify?: number;
  /** choropleth: path of an outlines file from mapSprite(spec); regions become <use href="file#id">. */
  sprite?: string;
  /** choropleth with `sprite`: regions with no data, tooltip or link are drawn by one <use href="file#all"> instead of one each (they lose data-key and class). Ignored with `only`, omitted areas, highlightMode "dim" or dashed regions. */
  spriteBase?: boolean;
  /** World maps: draw states too small for an outline (Singapore, Malta…) as dots; true = with data, "all" = every one. */
  microstates?: boolean | 'all';
  /** network: node rows (id, group, size). flowchart: steps (id, label, type, lane). */
  nodes?: Row[];
  /** flowchart/network: connections (from, to, label). Same as `data`. */
  edges?: Row[];
  /** network layout; sunburst: "icicle" (levels as columns); in subplots a mosaic: ["AAB", "CCB"]. */
  layout?: NetworkLayout | 'sunburst' | 'icicle' | 'year' | 'months' | string | string[];
  /** network: edge curvature, 0 straight (default 0.3). */
  curveness?: number;
  nodeId?: string;
  nodeLabel?: string;
  /** network layout "preset": fields of `nodes` with each node's position (default "x", "y"). */
  nodeX?: string;
  nodeY?: string;
  /** network "preset" and maps with projection "identity": y grows upward instead of downward. */
  flipY?: boolean;
  /** Largest node / circle radius in px. */
  maxRadius?: number;
  /** network: smallest node radius in px (default 2.5). */
  minRadius?: number;
  /**
   * network: widest node label in px before truncating (default 150). dendrogram: widest names column in px (default 30% of the width; 120 px vertical).
   * sankey: cap of each end label column, px (> 1) or fraction of the width (≤ 1); one for both sides, [left, right] or { left, right } (default 0.22).
   */
  labelWidth?: number | [number, number] | { left?: number; right?: number };
  /** dendrogram (horizontal): width of the tree in px; the names take the rest. The height axis shows as many ticks (up to 4) as fit. */
  treeWidth?: number;
  /** network: false writes no tooltip on edges (also off with `tooltip: false`). */
  edgeTip?: boolean;
  /** network layout "preset": scale x and y separately to fill the area (positions normalized per axis). */
  stretch?: boolean;
  /** network: "source" (default), "neutral" (muted ink) or one color for every edge. */
  edgeColor?: 'source' | 'neutral' | (string & {});
  /** network: one opacity for every edge, or [min, max] by value. */
  edgeOpacity?: number | [number, number];
  /** network: one width in px for every edge, or [min, max] by √value. */
  edgeWidth?: number | [number, number];
  /** network: force-layout iterations. */
  iterations?: number;
  /** chord: square flow matrix with `names`. */
  matrix?: number[][];
  names?: string[];
  directed?: boolean;
  ribbonColor?: 'source' | 'smaller' | 'larger';
  labelOrientation?: 'horizontal' | 'radial';
  direction?: 'TB' | 'LR';
  /** pyramid */
  age?: string;
  sex?: string;
  /** pyramid: age axis in years; each bar as tall as its bracket and as long as its value per year of age (with `percent`, % of the population per year of age). Irregular brackets and other censuses then compare. */
  perYear?: boolean;
  /** pyramid with `perYear`: top of the age axis (default 100 or the highest bracket end); an open bracket is drawn hatched up to it. */
  ageMax?: number;
  /** pyramid: fields with each bracket's first and last age (inclusive; empty `ageTo` = open), instead of reading the labels. */
  ageFrom?: string;
  /** pyramid: field with each bracket's printed end, read by `ageBounds` (default: last age included). */
  ageTo?: string;
  /** pyramid: field with each bracket's exclusive end (the next bracket's start); wins over `ageTo` where filled. */
  ageEnd?: string;
  /** pyramid: how a printed end (label or `ageTo`) is read: "inclusive" (default, "0-4" covers up to 5), "touching" (the next bracket's start: "de 7 a 15", "de 15 a 25") or "auto" (inclusive unless it would overlap the next bracket). */
  ageBounds?: 'inclusive' | 'touching' | 'auto';
  /** pyramid with `views` or `perYear`: "fit" (default) scales to every bar; "mark" lets brackets under one year exceed the common scale, cut at the edge with a tip and their value. Bars beyond a fixed `xDomain` are always marked. */
  overflow?: 'fit' | 'mark';
  /** pyramid: labels that mean unknown age, besides the recognized ones ("ignorada", "sin dato", "unknown"…); written apart, never spread. */
  ageUnknown?: string | string[];
  /** pyramid: legend name of the `compareData` outline. */
  compareLabel?: string;
  percent?: boolean;
  /** pointmap: tile basemap with lat/lon dots. */
  lat?: string;
  lon?: string;
  tiles?: TileProvider | { url: string; attribution?: string; subdomains?: string; maxZoom?: number; retina?: boolean } | false;
  /** pointmap: false drops the built-in world outline and its "Natural Earth" attribution (the water tint stays). */
  basemap?: boolean;
  /** pointmap: data-* attributes per dot from a field of its row ({ 'data-group': 'field' }); <circle> marks only (≤ 1 500 dots). */
  markAttrs?: Record<string, string>;
  /** Public token / API key for the tile provider (a secret Mapbox "sk." token is rejected). */
  tilesKey?: string;
  tileStyle?: 'muted' | 'original';
  tileOpacity?: number;
  zoom?: number;
  /** [lon, lat] */
  center?: [number, number];
  /** choropleth */
  /** choropleth: 'hatch' (default) | 'plain'. heatmap: 'hatch' (default) | 'plain' | 'tint' | 'gap'. */
  /** Regions/cells without data. choropleth "context": flat tint, no tooltip, no "no data" key. */
  missing?: 'hatch' | 'plain' | 'context' | 'tint' | 'gap';
  thresholds?: number[];
  classes?: number;
  scale?: 'quantile' | 'equal' | 'continuous' | 'categorical' | 'share' | 'value' | 'rank' | number[] | string;
  values?: boolean;
  tall?: boolean;
  /** Seaborn-style options */
  orient?: 'v' | 'h';
  valueDomain?: [number, number];
  bandwidth?: number;
  /** alluvial: column thickness in px. */
  nodeWidth?: number;
  /** alluvial: px between two series in a column. */
  nodeGap?: number;
  /** alluvial, vertical: px from one period to the next. */
  rowStep?: number;
  /** alluvial: writes the shares of labels and tooltips (percent 0–100 → text). */
  shareFormat?: (percent: number) => string;
  /** subplots, inside a panel: columns and rows it takes. */
  span?: number;
  rowSpan?: number;
  bwAdjust?: number;
  /** kde/violin: density past the data, in bandwidths. dendrogram: height to cut at (colored groups). */
  cut?: number;
  jitter?: number | boolean;
  dodge?: boolean;
  hueOrder?: string[];
  /** point: the line between categories (off by default in horizontal rows of one series with no natural order). */
  join?: boolean;
  showMeans?: boolean;
  cumulative?: boolean;
  rug?: boolean;
  complementary?: boolean;
  /** Point radius in px. swarm: a starting value that shrinks to fit the band, unless `fixedRadius`. */
  radius?: number;
  /** swarm: keep `radius`. Horizontal without `rowHeight`/`height` the rows grow to fit; otherwise the dots that do not fit press against the band edge and overlap. */
  fixedRadius?: boolean;
  /** box/violin/strip/swarm/point: a guide line along each category behind the marks; "dashed" = 2 3. */
  rowLine?: boolean | 'dashed';
  endLabels?: boolean;
  /** treemap/sunburst */
  showValues?: boolean;
  hole?: number;
  thickness?: number;
  cellHeight?: number;
  /** heatmap: values below `floor` / above `ceiling` are plain empty cells (value kept in the tooltip) and leave the color scale. */
  floor?: number;
  ceiling?: number;
  /**
   * heatmap + binned breaks around 0: the class containing 0 takes the neutral tint ("neutral") or the color given ({ color }).
   * `colorScale.colors` may then have one color per break (the diverging colors without the middle one): the mid color is
   * inserted at position k = number of negative breaks (from the top with `reverse`). 0 must lie strictly inside the breaks.
   */
  midClass?: 'neutral' | { color: string };
  /** heatmap: a title in the empty corner where row and column labels meet ("born in ↓ / lives in →"); "\n" breaks lines. */
  cornerLabel?: string;
  /** heatmap with xGroup / yGroup: a color per group name, drawn as a 3 px stripe on the band edge facing the grid (see `groupStripe`). */
  groupColors?: Record<string, string>;
  /** heatmap with `groupColors`: stripe on the group band ("grid", default) or on the grid edge next to the column / row labels ("labels"; over the grid with `xLabelPosition: "top"`). */
  groupStripe?: 'grid' | 'labels';
  /** heatmap with xGroup / yGroup: false drops the band of group names; `groupColors` stripes stay next to the labels, with the name in their tooltip. */
  groupLabels?: boolean;
  /** heatmap: cap of the row-label column, px (> 1) or fraction of the width (≤ 1). Default 0.3. */
  rowLabelWidth?: number;
  /** heatmap: text written across a row that has no values. */
  emptyRow?: string;
  /** heatmap: row / column labels link to the URL in this field (paths and http(s) only), or a function of the label. */
  rowHref?: string | ((label: string) => string | undefined);
  /** heatmap: tooltip of each row label: a field (first row of that label that has it) or, from JS, a function of the label. */
  rowTip?: string | ((label: string) => string | undefined);
  colHref?: string | ((label: string) => string | undefined);
  /** heatmap: rotate the column labels (-90 upright, -45 slanted); the label strip grows to fit. */
  xLabelAngle?: number;
  /** heatmap: column labels under the grid (default) or over it. Horizontal box/violin/strip/swarm/point: the value axis under the rows (default) or "top". */
  xLabelPosition?: 'top' | 'bottom';
  /** Horizontal box/violin/strip/swarm/point: row names left of the axis (default) or above each row (a phone); in strip/swarm the name sits right above its highest dot. heatmap: "above" writes each row name over its row. */
  yLabelPosition?: 'left' | 'above';
  /** strip/swarm: dot style once on a <g class="pa-dots"> (skin variable included), dots with cx/cy (1 decimal), r and tooltip only; hover ring styled by the page (`.pa-dots .pa-m:hover`). */
  leanDots?: boolean;
  /** strip/swarm/box/violin/point with a value domain: values outside sit on its edge; the edge tick says ≤ / ≥ when some value lies beyond ("always": on both edges regardless). */
  clamp?: boolean | 'always';
  /** heatmap: px between cells (default 2); 0 joins them; [x, y] per axis. */
  cellGap?: number | [number, number];
  /** heatmap: cells where x = y drawn apart (own color, outside the scale, legend entry, tooltip line). */
  diagonal?: boolean | string | { label?: string; color?: string; opacity?: number };
  /** heatmap: field naming each cell's class; those cells take `colors[class]`, outside the scale, with a legend entry. */
  cellColor?: string;
  /** heatmap: format of the numeral inside each cell (a function may return '' to leave it blank). */
  labelFormat?: Format;
  /** Group consecutive categories along the axis (bar: either names the category groups). Nothing is reordered. */
  xGroup?: string;
  yGroup?: string;
  /** heatmap/bar/strip: every Nth category. line: "data" puts a tick at every x that holds a value. */
  xTicks?: { every?: number } | 'data';
  yTicks?: { every?: number };
  facetOrder?: string[];
  /** row × col grid: order of the rows. */
  rowOrder?: string[];
  /** gantt */
  task?: string;
  /** gantt: start field. waterfall: opening balance (a number). */
  start?: string | number;
  end?: string;
  duration?: string;
  progress?: string;
  dependsOn?: string;
  milestone?: string;
  today?: string | number | boolean;
  groupHeaders?: boolean | 'compact';
  /** gantt: row height in px. Horizontal box/violin/strip/swarm/point: px per category row (default 46), the exact row pitch; sets the height when `height` is not given. */
  rowHeight?: number;
  /** gantt: phases drawn collapsed into a summary row; true for all. Click toggles in the browser. */
  collapsed?: boolean | string | string[];
  collapsible?: boolean;
  /** gantt: highlight the zero-slack chain along dependsOn. */
  critical?: boolean;
  criticalColor?: string;
  /** gantt: shade weekends on day plans of up to 120 days (default true). */
  weekends?: boolean;
  todayColor?: string;
  /** Browser time controls, off by default: true (buttons or slider), "buttons" or "slider". */
  slider?: boolean | 'buttons' | 'slider';
  play?: boolean;
  /** wordcloud: words field, or raw text to count. */
  text?: string | string[];
  textField?: string;
  /** facet/kpi: panels or tiles per row. table: the columns. */
  columns?: number | Array<string | TableColumn>;
  /** table: column to sort by (field or label). */
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  /** table: rows per page (default: all up to 15, then 10). false shows every row. */
  pageSize?: number | false;
  page?: number;
  /** table: keep rows containing these words (accent- and case-insensitive). */
  query?: string;
  /** table: browser search box (default: on above 20 rows). */
  search?: boolean;
  /** table: totals row. */
  /** waterfall: a field that marks totals, a list of names, or false (no final total). table: totals row. */
  total?: boolean | 'sum' | 'mean' | 'min' | 'max' | (string & {}) | string[] | Record<string, string | boolean>;
  totalLabel?: string;
  /** table: "#" column with the position. bump: a field that already holds the rank. */
  rank?: boolean | string;
  /** bump: "first-last" draws only the first and last period (slope chart). */
  ends?: 'all' | 'first-last';
  /** dendrogram: scipy-style linkage matrix (n − 1 rows [a, b, height, count]); pair with `labels`. */
  linkage?: number[][];
  /** dendrogram: names of the groups made by `cut`, in leaf order. */
  clusters?: string[];
  /** dendrogram (rows input): field with each row's parent id. */
  parent?: string;
  /** dendrogram (rows input): field with the joining height (default "height"). */
  heightField?: string;
  /** dotplot: bin width in units of x. */
  bin?: number;
  /** dotplot: your own axis ticks, [value, label] pairs. */
  ticks?: Array<number | [number, string]>;
  /** dotplot: largest dot diameter in px. */
  dotSize?: number;
  /** dumbbell: the last series minus the first at the end of each row, signed; a string also heads that column. */
  diff?: boolean | string;
  /** With `col`: a grid of panels, one row per value (every type but ribbon). ribbon: the field naming the row each part belongs to (default "row"). */
  row?: string;
  /** ribbon: the rows in order: `label` on the left (linking to `href`), `note` after the row total. */
  rows?: Array<{ id: string | number; label?: string; note?: string; href?: string }>;
  /** ribbon: a dashed line with its text before a row (an event between two counts). */
  breaks?: Array<{ before: string | number; label?: string }>;
  /** ribbon: px between rows. */
  rowGap?: number;
  /** ribbon: px of slot between two parts (default 1.5). */
  gap?: number;
  /** ribbon: a field whose text (lines split by \n) is added to each part's tooltip. */
  detail?: string;
  /** ribbon: the figure under a part's name when the row is tall enough: its value (default) or its share of the row. */
  partValue?: 'value' | 'share';
  /** ribbon: false drops the row names on the left. */
  rowLabels?: boolean;
  /** ribbon: color of the names written inside the parts (default: the surface color). */
  labelColor?: string;
  /** spark: false hides the end dot. */
  dot?: boolean;
  /** rail: low and high ends (a field of the row, or a number). */
  min?: string | number;
  max?: string | number;
  /** rail: the median notch. */
  median?: string | number | boolean;
  /** rail: one reference tick (same as a one-entry `refs`), named by `refLabel`. */
  ref?: string | number;
  /** rail: reference ticks, each with its own label in the tooltip. */
  refs?: Array<RailRef | number | string>;
  /** rail: tooltip names (text, or a field of the row). minLabel/maxLabel list both ends instead of "Range: a–b". */
  valueLabel?: string;
  minLabel?: string;
  maxLabel?: string;
  bandLabel?: string;
  medianLabel?: string;
  refLabel?: string;
  /** rail: with `domain`, a tooltip line naming the scale. */
  domainLabel?: string;
  /** rail: the scale as [from, to] numbers or fields (e.g. ["p5", "p95"]); past an end, a chevron. */
  domain?: [string | number, string | number];
  /** rail: the scale is [min, max]; a value past an end is a chevron, not a stretched scale. kde/ridgeline: [min, max] cuts the density there. */
  clip?: boolean | [number, number];
  /** rail: a row with no min/max (and no domain) prints its figure (default) or nothing — never a lone dot. */
  fallback?: 'value' | 'none';
  /** rail: thickness of the min–max line in px. */
  railWidth?: number;
  /** rail: false drops the background-coloured ring around the dot and the value chevron. */
  halo?: boolean;
  /** rail: how the tooltip says a value falls past a clipped end (default "fuera de la escala" / "beyond the scale"); text or a field of the row. */
  outsideLabel?: string;
  /** spark: end dot radius. rail: the dot radius (default 4.5 at 18 px tall). dotplot: dot radius in px, not capped by the bin's pixel width (shrinks only to fit an explicit `height`). */
  dotRadius?: number;
  /** waffle: what one square is worth. */
  unit?: number;
  /** waffle: most squares before a round `unit` kicks in (default 400). */
  maxSquares?: number;
  /** waffle: each square its own mark (a <rect>) with its own row's tooltip (only while a square is one unit). */
  perSquare?: boolean;
  /** waffle: corner radius of each square in px (0 = square). */
  cellRadius?: number;
  /** dendrogram (rows input): field with each row's id (default "id"). */
  id?: string;
  /** spark: line width in px. */
  lineWidth?: number;
  /** table: one card per row. "auto" (default) when the columns do not fit. */
  cards?: boolean | 'auto';
  density?: 'compact' | 'normal' | 'comfortable';
  striped?: boolean;
  /** table: false disables the automatic data bar. */
  bars?: boolean;
  sortable?: boolean;
  [key: string]: unknown;
}

export interface Issue { code: string; message: string; fix?: string }
export interface LintReport { ok: boolean; type: ChartType; errors: Issue[]; warnings: Issue[]; suggestions: Issue[] }
export interface SafeResult extends Omit<LintReport, 'ok'> { ok: boolean; svg: string | null; description: string }

export declare class PlotError extends Error { hint?: string }

/** Draws and returns an SVG string. Throws PlotError with a fix hint when the spec cannot be drawn. */
export declare function plot(spec: Spec): string;
/**
 * The skin rules of `bare` specs, to write once in the page when each SVG is drawn with `bare: { skinCSS: false }`:
 * ".pa-skins{--pa-k:#a}html.x .pa-skins{--pa-k:#b}". Empty when only page var() colours change between skins.
 */
export declare function skinCSS(specs: Spec | Spec[]): string;
/** The rules every chart carries in its <style>, to write once in the page's stylesheet when charts are drawn with `baseCSS: false`. `accent`: the colour of the keyboard-focus outline (any CSS colour or var(); default currentColor). */
export declare function baseCSS(options?: { accent?: string; compact?: boolean }): string;
/** Never throws: returns the SVG plus errors, warnings and design suggestions. */
export declare function safePlot(spec: Spec): SafeResult;
/** Reviews a spec and suggests improvements without drawing. */
export declare function lint(spec: Spec): LintReport;
/** Text description of the chart (also in the SVG <desc>). */
export declare function describe(spec: Spec): string;
/** Browser: draws into an element with tooltips, responsive width, time sliders and drill-down. */
export interface ChartHandle {
  readonly svg: SVGSVGElement | null;
  readonly spec: Spec;
  /** What the reader changed since it was drawn: { timeValue, sortBy, focus, exclude… }. */
  readonly view: Partial<Spec>;
  update(spec: Spec): ChartHandle;
  destroy(): void;
  /** Only while a map is loaded from a URL. */
  ready?: Promise<ChartHandle>;
}
export declare function render(target: string | Element, spec: Spec, opts?: { controls?: boolean }): ChartHandle;
/** Self-contained HTML page with one or more interactive charts. */
export interface LoaderOptions {
  /** "alpaca" (default): the icon with light running over its facets. "cantaria": the beetle beating its wings, in the text color. "spinner": six triangles in the text color. */
  kind?: 'alpaca' | 'cantaria' | 'spinner';
  /** Side in px (default 96, or 16 for the spinner). */
  size?: number;
  /** Status line under the icon . Without it, "Cargando…" / "Loading…" goes to screen readers only. */
  label?: string;
  locale?: string;
  /** Tint of the spinner, the beetle's body and the status line. */
  color?: string;
}
/** The library's loader as HTML (a `<div role="status">`), for any wait. */
export declare function loader(opts?: LoaderOptions): string;
/** Just the loader's SVG. */
export declare function loaderSVG(opts?: Pick<LoaderOptions, 'kind' | 'size'>): string;
/** Google Fonts stylesheet for Archivo and Chivo Mono, the typefaces of the Cantaria style. */
export declare const FONT_CSS: string;
export declare function toHTML(specs: Spec | Spec[], opts?: { title?: string; lang?: string; columns?: number }): string;
/** Adds tooltips to a container that already holds an alpaca-chart SVG. */
export declare function attach(root: Element): void;
export declare function resolve(spec: Spec): Spec;

export declare const schema: Record<string, unknown>;
/** Library-wide defaults (font, textScale, locale, theme, palette…). The spec always wins. `configure(null)` resets. */
/** Defaults for every chart. `fontHosts` adds hosts allowed for `font.import` (Google Fonts, Bunny, Typekit and cdnfonts always are). */
export declare function configure(options?: (Partial<Spec> & { fontHosts?: string | string[] }) | null): Partial<Spec>;
/** Add a chart type (the light entries 'alpaca-chart/maps', 'alpaca-chart/table' and 'alpaca-chart/types/*' use it). */
export declare function registerRenderer(type: string, render: (spec: Spec, theme: Theme) => string): void;
export type DashboardChart = Spec & { primary?: boolean; size?: 'full' | 'large' | 'medium' | 'small'; span?: number; /** Sources tab: a longer note on the data. */ about?: string; /** false: this card without tabs. */ tabs?: boolean };
export interface DashboardSpec {
  title?: string; subtitle?: string; source?: string; updated?: string; note?: string;
  locale?: Locale; theme?: Spec['theme']; font?: Spec['font']; palette?: string | string[]; palettes?: Spec['palettes'];
  data?: Table;
  kpis?: Array<{ label: string; value?: number; delta?: number; deltaFormat?: "percent" | "number" | Format; note?: string; period?: string; previous?: number; display?: string; trend?: number[]; good?: 'up' | 'down'; format?: Format;
    field?: string; agg?: 'sum' | 'mean' | 'median' | 'min' | 'max' | 'count' | 'distinct' | 'ratio'; over?: string; scale?: number;
    compare?: { field: string; current: string | number; previous: string | number }; trendBy?: string }>;
  /** Optional when there are `kpis`. */
  charts?: Array<DashboardChart>;
  /** Story mode: opening paragraph(s) under the title. */
  intro?: string | string[];
  /** Story mode: each section is a headline with the finding, a short text, a callout, its KPIs and its charts (as cards with Chart / Table / Sources tabs). */
  sections?: Array<{ title?: string; text?: string | string[]; insight?: string; kpis?: DashboardSpec['kpis']; charts?: DashboardChart[]; note?: string; id?: string }>;
  /** Key insights: your sentences, `true` to compute modest findings from the data, `false` for none. */
  insights?: boolean | string[];
  /** Chart cards with Chart / Table / Sources tabs and downloads (default: on in story mode). */
  tabs?: boolean;
  filters?: Array<string | { field: string; label?: string; control?: 'buttons' | 'select'; value?: string }>;
  layout?: 'auto' | 'executive' | 'grid';
  colors?: Record<string, string>;
  /** "given" keeps the charts in the order written (otherwise the main time series goes first). */
  order?: 'given';
  ramp?: string | string[];
  textScale?: number;
}
/** Self-contained HTML dashboard with best-practice layout, shared colors, KPIs and filters. */
export declare function dashboard(spec: DashboardSpec): string;
/** Never throws: { ok, html, plan, errors, warnings, suggestions }. */
export declare function safeDashboard(spec: DashboardSpec): { ok: boolean; html: string | null; plan: object | null; errors: Issue[]; warnings: Issue[]; suggestions: Issue[] };
export declare function lintDashboard(spec: DashboardSpec): { ok: boolean; errors: Issue[]; warnings: Issue[]; suggestions: Issue[] };
export declare function planDashboard(spec: DashboardSpec): object;
/** Browser: draws a dashboard into an element. */
/** Browser: wires the filters and charts of a dashboard already in the DOM. */
export declare function mountDashboard(root: Element, plan: object): { plan: object; update(): void; destroy(): void };
/** Any accepted table shape (columns, header + rows, CSV) → rows. */
export declare function toRows(data: Table): Row[];
/** Rows → [header, ...rows]: field names written once. Rows with different fields come back as is. */
export declare function packTable(rows: Row[]): Table;
export declare function packRows(spans: number[]): Array<Array<{ i: number; span: number }>>;
export declare function balancedRows(spans: number[], hasPrimary?: boolean): Array<Array<{ i: number; span: number }>>;
export declare function renderDashboard(target: string | Element, spec: DashboardSpec): { update(): void; destroy(): void };
export declare const dashboardSchema: Record<string, unknown>;
/** Raw text → [{ text, value }] word counts without stopwords. */
export declare function countWords(text: string | string[], opts?: { minLength?: number; stopwords?: string[] }): { text: string; value: number }[];
export declare function getGeo(geo: string | object, objectName?: string): object;
export declare function registeredGeo(): string[];
export declare function registerGeo(name: string, geo: object, aliases?: string[]): object;
/** Any GeoJSON / TopoJSON shape → FeatureCollection. */
export declare function toFeatureCollection(geo: object | object[], objectName?: string): object;
/** The outlines file for `sprite`: an SVG with one <path id> per region, projected but not framed (longer side 1000). Takes the same spec as the map (geo, projection, pathPrecision, simplify). */
export declare function mapSprite(spec: Spec): string;
/** Browser: downloads (once per URL) a GeoJSON or TopoJSON. */
export declare function loadGeo(url: string): Promise<object>;
export declare const palettes: Record<string, string[]>;
/** Built-in palette families. */
export type PaletteFamily = 'alpaca' | 'cantaria' | 'cdia' | 'arcilla' | 'nordico' | 'tinta' | 'fiesta' | 'tierra' | 'bosque' | 'joya' | 'pastel' | 'costa' | 'ocaso' | 'cobre' | 'hielo';
/** A palette family: validated categorical colors for light and dark surfaces, plus matching ramps. */
export interface PaletteFamilyDef { label: { es: string; en: string }; minChroma?: number; colors: string[]; dark: string[]; sequential: string[]; sequentialDark: string[]; diverging: string[]; divergingDark: string[] }
export declare const paletteFamilies: Record<PaletteFamily, PaletteFamilyDef> & Record<string, PaletteFamilyDef>;
/** The colors of a family for a mode, or null if `name` is not a family. */
export declare function familyColors(name: string, mode?: 'light' | 'dark'): { categorical: string[]; sequential: string[]; diverging: string[] } | null;
export declare const ramps: Record<string, string[]>;
export declare function themeFor(spec: Spec): Theme;
export declare function timeValues(spec: Spec): (string | number)[];
export declare function validatePalette(colors: string[], opts?: { mode?: 'light' | 'dark'; surface?: string; pairs?: 'adjacent' | 'all'; locale?: string; minChroma?: number }): { ok: boolean; checks: { name: string; status: 'pass' | 'warn' | 'fail'; detail: string }[] };
export declare function bundleSource(file?: string): string | null;
/** `compact: true`: a small schema (about 2k tokens) with the options agents use most; the rest still work. */
export declare function toolDefinition(opts?: { name?: string; flavor?: 'anthropic' | 'openai'; kind?: 'chart' | 'dashboard'; compact?: boolean }): Record<string, unknown>;
export declare const themes: Record<'papel' | 'noche' | 'light' | 'dark' | 'alpaca' | 'alpaca-noche' | 'cantaria' | 'cantaria-noche', Theme> & Record<string, Theme>;
export declare function getTheme(t?: Spec['theme']): Theme;
/** Registers a named theme (merged over `extends`, default papel); use it as theme: "name" or configure({ theme: "name" }). */
export declare function registerTheme(name: string, theme: ThemeInput): Theme;
/** Resolves a color scale to its stops, or null when the name is unknown. */
export declare function resolveColorScale(v: ColorScale): { name: string; stops: string[]; kind: 'sequential' | 'diverging' | 'cyclic' | 'qualitative' } | null;
/** Available colormap and palette names by kind. */
export declare function colorScaleNames(): { sequential: string[]; diverging: string[]; cyclic: string[]; qualitative: string[] };
/** Color at t ∈ [0, 1] along `stops` (OKLab). */
export declare function interpolateColor(stops: string[], t: number): string;
export declare const COLORMAPS: Record<string, string>;
export declare const QUALITATIVE: Record<string, string>;
export declare const TYPES: ChartType[];
export declare function squarify<T extends { value: number }>(items: T[], x: number, y: number, w: number, h: number): (T & { x: number; y: number; w: number; h: number })[];
export declare function makeFormat(fmt?: Format, locale?: string, values?: number[]): ((v: number) => string) & { type: string };
/** Most likely language of some texts ('es' | 'en' | 'pt' | 'fr' | 'de'), or null. */
export declare function detectLocale(texts: string | string[]): 'es' | 'en' | 'pt' | 'fr' | 'de' | null;
export declare function formatNumber(v: number, decimals?: number, locale?: string, trim?: boolean): string;
export declare function formatCompact(v: number, locale?: string, decimals?: number): string;

export default plot;
