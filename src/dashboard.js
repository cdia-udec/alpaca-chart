// Dashboards con buenas prácticas por defecto.
//
//   import { dashboard } from 'alpaca-chart';
//   const html = dashboard({
//     title: 'Ventas del sur, 2025', source: 'ERP comercial', locale: 'es',
//     data: ventas,                                   // filas compartidas (opcional)
//     kpis: [{ label: 'Ventas', field: 'monto', agg: 'sum', format: 'compact' }, …],
//     charts: [{ type: 'line', x: 'mes', y: 'monto', series: 'region', title: '…' }, …],
//     filters: ['region', 'canal'],
//   });
//
// Lo que se decide aquí para que cualquier dashboard empiece bien:
// · Lectura en Z: KPIs arriba (a lo más 5), luego el gráfico principal ancho
//   (la serie de tiempo, si hay una), luego el detalle.
// · Grilla de 12 columnas con filas completas (sin huecos): el ancho de cada
//   panel sale de su tipo (series y flujos anchos; donas y rankings angostos).
// · Mismo color para la misma entidad en todos los gráficos.
// · Un solo tema, idioma y fuente tipográfica; la fuente de datos va una vez,
//   al pie (salvo la de un gráfico que diga otra cosa).
// · Filtros como botones (o lista si hay muchos valores) que afectan a todos
//   los gráficos que tienen ese campo y a los KPIs calculados.
// · En teléfonos, una columna en el orden de lectura.
import { themeFor, colorMap } from './theme.js';
import { ensureData, num, uniq, fieldKind, aggregate, PlotError, toRows, push } from './data.js';
import { makeFormat, formatNumber, parseDate } from './format.js';
import { esc } from './svg.js';
import { render } from './runtime.js';
import { esEn as T } from './i18n.js';
import { STORY_CSS, cardMarkup, insightsMarkup, insightFor, tableMarkup, csvOf, paragraphs, uidOf, storyWords } from './dashboard-story.js';

let core = null;
/** index.js registra plot/resolve/lint aquí (evita una importación circular). */
export function _bindDashboard(fns) { core = fns; }
export const _core = () => core;

/** Spec tolerante: charts/kpis/filters siempre listas de objetos (los nulos y valores sueltos se descartan). */
export function tidy(spec) {
  const list = (v) => (v == null || v === false ? [] : [].concat(v)).filter((x) => x != null);
  // Datos en columnas, encabezado + filas o CSV → filas (los compartidos y los de cada gráfico).
  const rows = (o) => (o.data === undefined ? o : { ...o, data: toRows(o.data) });
  const charts = (v) => list(v).filter((c) => c && typeof c === 'object' && !Array.isArray(c)).map(rows);
  // Secciones (modo artículo): titular, texto, KPIs y gráficos propios.
  const sections = list(spec.sections).filter((s) => s && typeof s === 'object' && !Array.isArray(s)).map((s) => ({ ...s, charts: charts(s.charts), kpis: list(s.kpis).filter((k) => k && typeof k === 'object') }));
  return { ...rows(spec), charts: charts(spec.charts), sections, kpis: list(spec.kpis), filters: list(spec.filters).filter((f) => typeof f === 'string' || (typeof f === 'object' && typeof f.field === 'string')) };
}
/** Todos los gráficos de un spec ya ordenado por tidy(): los de arriba y los de cada sección. */
export const allCharts = (spec) => [...(spec.charts || []), ...(spec.sections || []).flatMap((s) => s.charts || [])];
// Claves que son del tablero, no del gráfico: plot() no las recibe.
export const CARD_KEYS = ['about', 'tabs', 'primary', 'size', 'span'];
export const hasField = (r, f) => r !== null && typeof r === 'object' && Object.hasOwn(r, f); // hasOwn: "constructor" o "toString" no son campos


// Ancho (de 12) según el tipo: lo que se lee de izquierda a derecha, ancho.
const WIDE = new Set(['line', 'area', 'gantt', 'heatmap', 'sankey', 'flowchart', 'network', 'jointplot']);
const NARROW = new Set(['donut', 'pie', 'radar', 'kpi', 'hist', 'kde', 'ecdf', 'count']);
const AUTO_HEIGHT = new Set(['kpi', 'gantt', 'flowchart', 'table']);

function spanFor(s) {
  if (s.size === 'full' || s.span === 12) return 12;
  if (Number.isFinite(+s.span)) return Math.max(3, Math.min(12, Math.round(+s.span)));
  if (s.size === 'large') return 8;
  if (s.size === 'medium') return 6;
  if (s.size === 'small') return 4;
  if (s.facet) return 12;
  if (s.type === 'flowchart' || s.type === 'sankey') return 12;
  if (WIDE.has(s.type)) return 8;
  if (s.type === 'choropleth' || s.type === 'symbolmap') return s.geo === 'chile' || s.geo === undefined ? 4 : 6;
  if (NARROW.has(s.type)) return 4;
  if (s.type === 'bar') {
    try {
      const d = ensureData(s);
      const n = s.x && d.length ? uniq(d.map((r) => String(r[s.x]))).length : d.length;
      return n <= 6 && !s.series ? 4 : 6;
    } catch { return 6; }
  }
  return 6;
}

/** Filas completas de 12: si el siguiente no cabe, los de la fila se estiran. */
export function packRows(spans) {
  const rows = [];
  let row = [];
  const close = () => {
    if (!row.length) return;
    let left = 12 - row.reduce((a, r) => a + r.span, 0);
    for (let k = 0; left > 0; k = (k + 1) % row.length) { row[k].span++; left--; }
    rows.push(row);
    row = [];
  };
  spans.forEach((span, i) => {
    const used = row.reduce((a, r) => a + r.span, 0);
    if (used + span > 12) close();
    row.push({ i, span });
  });
  close();
  return rows;
}

/**
 * Filas balanceadas: el principal solo (o con un compañero angosto) y el
 * resto en filas de 2 o 3, siempre completas: 2 → 6+6 (8+4 si uno es ancho),
 * 3 → 4+4+4, 4 → 2+2, 5 → 3+2, 7 → 3+2+2…
 */
export function balancedRows(spans, hasPrimary) {
  const rows = [];
  let idx = spans.map((_, i) => i);
  if (hasPrimary && idx.length) {
    const p = idx.shift();
    if (spans[p] >= 8 || !idx.length) rows.push([{ i: p, span: 12 }]);
    else { const q = idx.shift(); rows.push([{ i: p, span: 8 }, { i: q, span: 4 }]); }
  }
  const n = idx.length;
  const sizes = n === 1 ? [1] : n === 2 ? [2] : n === 4 ? [2, 2] : [];
  if (!sizes.length) { let m = n; while (m > 0) { if (m === 4) { sizes.push(2, 2); m = 0; } else if (m === 2) { sizes.push(2); m = 0; } else if (m === 1) { sizes.push(1); m = 0; } else { sizes.push(3); m -= 3; } } }
  for (const k of sizes) {
    const row = idx.splice(0, k);
    if (k === 1) rows.push([{ i: row[0], span: 12 }]);
    else if (k === 2) {
      const [a, b] = row;
      const wideA = spans[a] >= 8, wideB = spans[b] >= 8;
      rows.push(wideA && !wideB ? [{ i: a, span: 8 }, { i: b, span: 4 }] : wideB && !wideA ? [{ i: a, span: 4 }, { i: b, span: 8 }] : [{ i: a, span: 6 }, { i: b, span: 6 }]);
    } else rows.push(row.map((i) => ({ i, span: 4 })));
  }
  return rows;
}

/** Valores de un KPI calculado: { field, agg } sobre las filas. */
export function computeKpi(def, rows) {
  if (def.value !== undefined) return num(def.value);
  const v = rawKpi(def, rows);
  return Number.isFinite(v) && def.scale ? v * def.scale : v;
}
function rawKpi(def, rows) {
  const agg = def.agg ?? def.aggregate ?? (def.field ? 'sum' : 'count');
  if (agg === 'count') return rows.length;
  if (agg === 'distinct') return uniq(rows.map((r) => r[def.field])).length;
  const vals = rows.map((r) => num(r[def.field])).filter(Number.isFinite);
  if (agg === 'ratio' && def.over) { const a = vals.reduce((x, y) => x + y, 0); const b = rows.map((r) => num(r[def.over])).filter(Number.isFinite).reduce((x, y) => x + y, 0); return b ? a / b : NaN; }
  return vals.length ? aggregate(vals, agg) : NaN;
}

/** Campo que identifica las entidades coloreadas de un gráfico. */
const colorField = (s) => s.series ?? s.hue ?? (Array.isArray(s.path) ? s.path[0] : null) ?? s.group ?? (['donut', 'pie'].includes(s.type) ? s.label ?? s.x : null) ?? (s.type === 'treemap' ? s.label : null);

/**
 * Plan del dashboard: decide orden, anchos, colores comunes, filtros y KPIs.
 * Es puro (sin DOM): dashboard() y renderDashboard() lo dibujan.
 * Con `sections` es un artículo: cada panel sabe a qué sección va (`section`,
 * -1 los de arriba) y el plan trae el texto (intro, secciones, hallazgos).
 */
export function planDashboard(spec = {}) {
  if (!core) throw new PlotError('alpaca-chart no está inicializado.');
  if (!spec || typeof spec !== 'object') throw new PlotError('El dashboard debe ser un objeto.', 'dashboard({ title, kpis, charts: [...] })');
  spec = tidy(spec);
  const locale = spec.locale || 'es';
  const shared = spec.data ? ensureData(spec) : null;
  const story = spec.sections.length > 0;
  const base = {};
  for (const k of ['locale', 'theme', 'font', 'palette', 'palettes', 'ramp', 'textScale']) if (spec[k] !== undefined) base[k] = spec[k];
  // Gráficos: heredan datos, idioma y tema; el tipo se resuelve para decidir su ancho.
  // `group`: -1 los de arriba, k los de la sección k (en el orden del texto).
  const groups = [spec.charts, ...spec.sections.map((s) => s.charts)];
  let n = 0;
  const all = groups.map((list, gi) => list.map((c) => {
    const s0 = { ...base, ...c, ...(c.data === undefined && shared ? { data: shared } : {}) };
    if (spec.theme !== undefined && c.theme === undefined) s0.theme = spec.theme;
    let s;
    try { s = core.resolve(s0); } catch (e) { s = { ...s0, _error: e.message }; }
    return { i: n++, group: gi - 1, spec: s, primary: !!c.primary, raw: c };
  }));
  let charts = all[0];
  // El principal (sólo entre los de arriba): el marcado, o la primera serie de tiempo; va primero.
  let primary = charts.find((c) => c.primary) || charts.find((c) => ['line', 'area'].includes(c.spec.type));
  if (spec.layout === 'grid') primary = null;
  if (primary && spec.order !== 'given') charts = [primary, ...charts.filter((c) => c !== primary)];
  const every = [...charts, ...all.slice(1).flat()];
  // Las claves (valores de texto y nombres de series anchas) que un gráfico puede pintar;
  // null si no se pueden saber (sin data en filas).
  const keysOf = (cs) => {
    if (!Array.isArray(cs.data)) return null;
    const out = new Set([].concat(cs.y ?? []).filter((v) => typeof v === 'string'));
    for (const r of cs.data) if (r && typeof r === 'object') for (const v of Object.values(r)) if (typeof v === 'string' || typeof v === 'number') out.add(String(v));
    return out;
  };
  // Colores comunes: misma entidad, mismo color en todos los gráficos (de todas las secciones).
  const theme = themeFor(core.resolveDefaults ? core.resolveDefaults({ ...base }) : { ...base });
  // Por campo: cada dimensión (región, canal…) parte del primer color de la
  // paleta, así cinco colores alcanzan para cinco regiones aunque haya canales.
  const byField = new Map();
  for (const c of every) {
    const f = colorField(c.spec);
    if (!f || !Array.isArray(c.spec.data)) continue;
    if (!byField.has(f)) byField.set(f, new Map());
    const tot = byField.get(f);
    const vf = c.spec.value ?? (typeof c.spec.y === 'string' ? c.spec.y : null);
    for (const r of c.spec.data) { const k = r[f]; if (k === undefined || k === null) continue; tot.set(String(k), (tot.get(String(k)) || 0) + (vf && Number.isFinite(num(r[vf])) ? Math.abs(num(r[vf])) : 1)); }
  }
  const colors = {};
  for (const tot of byField.values()) {
    const keys = [...tot.keys()].sort((a, b) => tot.get(b) - tot.get(a));
    for (const [k, col] of colorMap(keys, theme, spec.colors || {})) if (!(k in colors)) colors[k] = col;
  }
  Object.assign(colors, spec.colors || {});
  // Fuente común: una vez al pie; se quita de los gráficos que la repiten.
  const source = spec.source;
  // Tarjetas con pestañas Gráfico / Tabla / Fuentes: en el modo artículo, o con `tabs: true`.
  const tabs = spec.tabs ?? story;
  const cards = story || spec.tabs === true || spec.cards === true;
  // Anchos y filas, por grupo.
  const layout = spec.layout || 'auto';
  const rowsOf = (list, top) => {
    const explicit = list.some((c) => c.raw.span !== undefined || c.raw.size !== undefined);
    if (top && (explicit || layout === 'grid' || layout === 'executive')) {
      return packRows(list.map((c, k) => {
        if (layout === 'grid') return list.length % 3 === 0 && list.length > 4 ? 4 : 6;
        let sp = spanFor(c.spec);
        if (k === 0 && c === primary) sp = Math.max(sp, layout === 'executive' || WIDE.has(c.spec.type) ? 12 : 8);
        if (layout === 'executive' && k > 0) sp = 6;
        return sp;
      }));
    }
    if (!top && explicit) return packRows(list.map((c) => spanFor(c.spec)));
    // En una sección, el orden es el del texto: el primero va ancho si es ancho (o principal).
    const spans = list.map((c) => spanFor(c.spec));
    return balancedRows(spans, top ? !!primary : spans[0] >= 8 || !!(list[0] && list[0].primary));
  };
  const panels = [];
  let r = 0;
  [charts, ...all.slice(1)].forEach((list, gi) => rowsOf(list, gi === 0).forEach((row) => {
    row.forEach(({ i, span }) => {
      const c = list[i];
      // Un solo destacado va en el acento del tema (plot() lo pinta): el color
      // compartido no lo tapa, salvo que el dashboard lo haya fijado a mano.
      const hl = c.spec.highlight == null ? [] : [].concat(c.spec.highlight);
      const spot = hl.length === 1 && !(spec.colors && spec.colors[hl[0]]) ? String(hl[0]) : null;
      // Sólo los colores de entidades que este gráfico muestra: un color fijado para otra
      // dimensión no le quita tonos de la paleta a sus propias series.
      const present = keysOf(c.spec);
      const common = Object.fromEntries(Object.entries(colors).filter(([k]) => k !== spot && (!present || present.has(k))));
      const s = { ...c.spec, colors: { ...common, ...(c.spec.colors || {}) } };
      if (source && s.source === source) delete s.source;
      // Alto común por fila (los que se dimensionan solos, se respetan).
      if (s.height === undefined && !AUTO_HEIGHT.has(s.type)) s.height = span >= 12 ? (story ? 420 : 380) : row.length >= 3 ? 340 : 360;
      // En tarjetas, el titular, la bajada y la fuente van en HTML (se ajustan al ancho
      // y se leen como texto); el SVG queda con el gráfico.
      let head = null;
      if (cards) {
        head = { title: s.title ?? null, subtitle: s.subtitle ?? null, source: s.source ?? null, note: s.note ?? null, about: c.raw.about ?? null };
        if (s.title && !s.ariaLabel) s.ariaLabel = String(s.title);
        delete s.title; delete s.subtitle; delete s.source; delete s.note;
      }
      const panelTabs = cards && tabs !== false && c.raw.tabs !== false && s.type !== 'table'; // una tabla ya es su propia tabla
      for (const k of CARD_KEYS) delete s[k];
      // En un artículo, un gráfico angosto que va solo en su fila no se estira a todo el ancho.
      const solo = story && row.length === 1 && spanFor(c.spec) < 8 && !c.raw.span && !c.raw.size;
      panels.push({ id: `p${c.i}`, row: r, span, section: c.group, ...(solo ? { solo: true } : {}), spec: s, error: c.spec._error || null, ...(cards ? { head, tabs: panelTabs } : {}) });
    });
    r++;
  }));
  // KPIs: fijos ({ value }) o calculados ({ field, agg }) sobre los datos compartidos.
  const kpiList = (list) => (list || []).map((k) => (typeof k === 'object' ? { ...k } : { label: String(k) }));
  const kpis = kpiList(spec.kpis);
  // Filtros: campos presentes en los datos; botones con ≤ 6 valores.
  const filters = [].concat(spec.filters || []).map((f) => {
    const o = typeof f === 'string' ? { field: f } : { ...f };
    const pool = [...(shared || []), ...panels.flatMap((p) => (Array.isArray(p.spec.data) && p.spec.data !== shared ? p.spec.data : []))];
    const vals = uniq(pool.filter((row) => hasField(row, o.field)).map((row) => row[o.field]).filter((v) => v !== undefined && v !== null && v !== ''));
    const kind = pool.length ? fieldKind(pool, o.field) : 'category';
    vals.sort((a, b) => (kind === 'date' ? parseDate(a) - parseDate(b) : kind === 'year' || kind === 'number' ? num(a) - num(b) : 0));
    return { field: o.field, label: o.label ?? o.field.charAt(0).toUpperCase() + o.field.slice(1), values: vals.map(String), control: o.control ?? (vals.length <= 6 ? 'buttons' : 'select'), value: o.value ?? o.default ?? null, all: o.all ?? T(locale, 'Todos', 'All') };
  }).filter((f) => f.values.length > 1);
  // Texto del artículo.
  const intro = paragraphs(spec.intro);
  const sections = spec.sections.map((s, k) => ({
    id: s.id != null ? String(s.id).replace(/[^\w-]/g, '-') : `s${k + 1}`,
    title: s.title ?? s.headline ?? '', text: paragraphs(s.text ?? s.lede), insight: s.insight ?? null, note: s.note ?? null, kpis: kpiList(s.kpis),
  }));
  // Lo principal: el del autor (`insights: [...]`), o calculado de los datos cuando
  // se pide (`insights: true`) o cuando el artículo no trae texto propio.
  const authored = Array.isArray(spec.insights) ? spec.insights.filter((x) => x != null && x !== '').map((x) => ({ text: String(typeof x === 'object' ? x.text ?? '' : x) })).filter((x) => x.text) : null;
  const noText = !intro.length && !sections.some((s) => s.text.length || s.insight);
  const auto = !authored && (spec.insights === true || (story && spec.insights === undefined && noText));
  let insights = authored || [];
  if (auto) {
    // Una por gráfico, a lo más 4, y sin repetir la entidad de la que hablan.
    const said = new Set();
    for (const p of panels) {
      if (insights.length >= 4) break;
      if (p.error) continue;
      const it = insightFor(p.spec, locale);
      if (!it || (it.key != null && said.has(String(it.key)))) continue;
      if (it.key != null) said.add(String(it.key));
      insights.push({ text: it.text, panel: p.id });
    }
    if (!cards) insights = insights.map(({ text }) => ({ text }));
  }
  const uid = uidOf(JSON.stringify([spec.title ?? '', spec.subtitle ?? '', panels.length, sections.map((s) => s.title)]));
  return {
    title: spec.title ?? '', subtitle: spec.subtitle ?? '', source, updated: spec.updated ?? null, note: spec.note ?? null,
    locale, base, theme: { mode: theme.mode, surface: theme.surface, ink: theme.ink, lede: theme.lede, muted: theme.muted, grid: theme.grid, axis: theme.axis, tint: theme.tint, accent: theme.categorical[0], good: theme.status.good, bad: theme.status.critical, font: theme.font?.family, fontImport: theme.font?.import },
    kpis, data: shared, panels, filters, colors,
    ...(story || cards || insights.length ? { story, cards, uid, intro, sections, insights, insightsAuto: auto && insights.length > 0 } : {}),
  };
}

// ── Marcado (HTML) ─────────────────────────────────────────────────────────
export const DASH_CSS = `
.pa-dash{--g:24px;max-width:1440px;margin:0 auto;padding:clamp(16px,3vw,40px);color:var(--d-ink);background:var(--d-surface);font-family:var(--d-font);font-variant-numeric:lining-nums tabular-nums}
.pa-dash *{box-sizing:border-box}
.pa-dash header.pa-dh{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px 32px;padding-bottom:16px;border-bottom:1px solid var(--d-ink)}
.pa-dash h1{font-size:clamp(26px,3.2vw,40px);line-height:1.08;letter-spacing:-.03em;font-weight:600;margin:0}
.pa-dash .pa-dsub{color:var(--d-lede);font-size:15px;margin:6px 0 0;max-width:70ch}
.pa-dash .pa-dmeta{font-size:12.5px;color:var(--d-muted);text-align:right}
.pa-dfilters{display:flex;flex-wrap:wrap;gap:8px 28px;align-items:center;padding:10px 0;border-bottom:1px solid var(--d-grid);position:sticky;top:0;z-index:5;background:var(--d-surface)}
.pa-dfilter{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px}
.pa-dfilter>span{color:var(--d-muted);margin-right:4px}
.pa-dfilter button{font:inherit;font-size:13px;color:var(--d-muted);background:none;border:0;padding:5px 6px;cursor:pointer;border-radius:0;box-shadow:inset 0 -1px 0 transparent}
.pa-dfilter button:hover{color:var(--d-ink)}
.pa-dfilter button[aria-pressed=true]{color:var(--d-ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--d-accent)}
.pa-dfilter select{font:inherit;font-size:13px;color:var(--d-ink);background:transparent;border:0;border-bottom:1px solid var(--d-axis);padding:4px 2px}
.pa-dfilter button:focus-visible,.pa-dfilter select:focus-visible{outline:2px solid var(--d-accent);outline-offset:2px}
.pa-kpis{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));border-bottom:1px solid var(--d-grid)}
.pa-kpi{padding:18px 20px 18px 0;min-width:0}
.pa-kpi+.pa-kpi{padding-left:20px;border-left:1px solid var(--d-grid)}
.pa-kpi .l{font-size:13px;color:var(--d-lede);margin:0}
.pa-kpi .v{font-size:clamp(26px,2.6vw,36px);font-weight:600;letter-spacing:-.02em;line-height:1.15;margin:4px 0 2px;white-space:nowrap}
.pa-kpi .d{font-size:12.5px;font-weight:600}
.pa-kpi .d small{font-weight:400;color:var(--d-muted);margin-left:6px}
.pa-kpi svg{display:block;width:100%;height:28px;margin-top:6px;overflow:visible}
.pa-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:0 var(--g)}
.pa-panel{grid-column:span var(--s);min-width:0;padding-top:20px;margin-top:4px;border-top:1px solid var(--d-grid)}
.pa-panel figure{margin:0}
.pa-panel figure svg{width:100%;height:auto;display:block}
.pa-panel .pa-err{font-size:13px;color:var(--d-bad);padding:12px 0}
.pa-dfoot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 24px;font-size:12.5px;color:var(--d-muted);margin-top:24px;padding-top:12px;border-top:1px solid var(--d-ink)}
@media (max-width:1000px){.pa-panel{grid-column:span max(6,var(--s))}}
@media (max-width:1000px){.pa-kpis[data-n='4'],.pa-kpis[data-n='5']{grid-template-columns:repeat(2,minmax(0,1fr))}.pa-kpis[data-n='4'] .pa-kpi:nth-child(n+3),.pa-kpis[data-n='5'] .pa-kpi:nth-child(n+3){border-top:1px solid var(--d-grid)}.pa-kpis[data-n='4'] .pa-kpi:nth-child(2n+1),.pa-kpis[data-n='5'] .pa-kpi:nth-child(2n+1){padding-left:0;border-left:0}}
@media (max-width:700px){.pa-grid{grid-template-columns:minmax(0,1fr)}.pa-panel{grid-column:auto}.pa-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.pa-kpi,.pa-kpi+.pa-kpi{padding:14px 12px 14px 0;border-left:0}.pa-kpi:nth-child(2n){padding-left:12px;border-left:1px solid var(--d-grid)}.pa-kpi:nth-child(n+3){border-top:1px solid var(--d-grid)}.pa-kpi .v{font-size:26px}}
@media print{.pa-dfilters{position:static}.pa-panel{break-inside:avoid}}
${STORY_CSS}`;

const cssVars = (t) => `--d-surface:${t.surface};--d-ink:${t.ink};--d-lede:${t.lede};--d-muted:${t.muted};--d-grid:${t.grid};--d-axis:${t.axis};--d-tint:${t.tint};--d-accent:${t.accent};--d-good:${t.good};--d-bad:${t.bad};--d-font:${(t.font || 'system-ui').replace(/"/g, "'")}`;

/** KPIs en HTML: etiqueta, cifra, variación con flecha y texto, tendencia. */
export function kpiMarkup(plan, rows, list = plan.kpis) {
  if (!list || !list.length) return '';
  const { locale } = plan;
  const cells = list.map((k) => {
    // `compare: { field, current, previous }`: el valor del periodo actual y su variación frente al anterior.
    const cmp = k.compare && k.value === undefined ? k.compare : null;
    const inPeriod = (p) => (rows || []).filter((r) => String(r[cmp.field]) === String(p));
    const v = cmp ? computeKpi(k, inPeriod(cmp.current)) : computeKpi(k, rows || []);
    if (cmp && k.delta === undefined) { const pv = computeKpi(k, inPeriod(cmp.previous)); k = { ...k, delta: Number.isFinite(pv) && pv ? (v - pv) / Math.abs(pv) : undefined, period: k.period ?? `vs ${cmp.previous}` }; }
    // `trendBy: "mes"`: minigráfico calculado (mismo agregado por periodo).
    if (k.trendBy && !k.trend && rows && rows.length) {
      const by = new Map();
      for (const r of cmp ? inPeriod(cmp.current) : rows) { const key = r[k.trendBy]; push(by, key, r); }
      // Periodos numéricos (1…12) se ordenan como números; el resto, como texto (fechas ISO).
      const allNum = [...by.keys()].every((x) => Number.isFinite(num(x)));
      const ks = [...by.keys()].sort((x, y) => (allNum ? num(x) - num(y) : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0));
      k = { ...k, trend: ks.map((x) => computeKpi(k, by.get(x))) };
    }
    const fmt = makeFormat(k.format, locale, [v]);
    const shown = k.display ?? (Number.isFinite(v) ? fmt(v) : '—');
    let d = '';
    let delta = k.delta !== undefined ? num(k.delta) : k.previous !== undefined && num(k.previous) ? (v - num(k.previous)) / Math.abs(num(k.previous)) : NaN;
    // deltaFormat distinto de "percent": la variación es absoluta (+46 escaños, +2,7 puntos),
    // en el formato del KPI ("number") o en el que se indique.
    const absolute = k.delta !== undefined && k.deltaFormat != null && k.deltaFormat !== 'percent';
    if (Number.isFinite(delta)) {
      if (!absolute && Math.abs(delta) > 1.5 && k.delta !== undefined && !cmp) delta /= 100;
      // Una variación que se redondea a 0% se muestra como estable (sin flecha verde engañosa).
      const flat = absolute ? delta === 0 : Math.abs(delta) < (Math.abs(delta) < 0.1 ? 0.0005 : 0.005), up = delta > 0 && !flat, good = flat ? null : up === ((k.good ?? 'up') === 'up');
      const c = good === null ? 'var(--d-lede)' : good ? 'var(--d-good)' : 'var(--d-bad)';
      const dfmt = absolute ? makeFormat(k.deltaFormat === 'number' ? k.format : k.deltaFormat, locale, [Math.abs(delta)]) : null;
      const dstr = absolute ? dfmt(Math.abs(delta)) : `${formatNumber(Math.abs(delta) * 100, Math.abs(delta) < 0.1 ? 1 : 0, locale, true)}%`;
      d = `<p class="d" style="color:${c};margin:0">${flat ? '■' : up ? '▲' : '▼'} ${up ? '+' : flat ? '' : '−'}${dstr}${k.period ? `<small>${esc(k.period)}</small>` : ''}</p>`;
    } else if (k.period || k.note) d = `<p class="d" style="margin:0"><small style="margin:0">${esc(k.period ?? k.note)}</small></p>`;
    let spark = '';
    if (Array.isArray(k.trend) && k.trend.length > 1) {
      const ts = k.trend.map(num), mn = Math.min(...ts), mx = Math.max(...ts);
      const pts = ts.map((y, i) => `${((i / (ts.length - 1)) * 100).toFixed(2)},${(26 - ((y - mn) / (mx - mn || 1)) * 24).toFixed(2)}`).join(' ');
      spark = `<svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--d-accent)" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
    }
    return `<div class="pa-kpi"><p class="l">${esc(k.label ?? '')}</p><p class="v">${esc(shown)}</p>${d}${spark}</div>`;
  });
  return `<section class="pa-kpis" data-n="${cells.length}" style="--n:${cells.length}" aria-label="${T(locale, 'Indicadores', 'Key figures')}">${cells.join('')}</section>`;
}

/** HTML del dashboard. `svgs` (opcional) trae los gráficos ya dibujados (servidor). */
export function dashboardMarkup(plan, svgs = {}) {
  const { locale } = plan;
  const filters = plan.filters.map((f, i) => {
    const opts = f.control === 'buttons'
      ? [`<button type="button" data-f="${i}" data-v="" aria-pressed="${f.value === null}">${esc(f.all)}</button>`, ...f.values.map((v) => `<button type="button" data-f="${i}" data-v="${esc(v)}" aria-pressed="${String(f.value) === v}">${esc(v)}</button>`)].join('')
      : `<select data-f="${i}" aria-label="${esc(f.label)}"><option value="">${esc(f.all)}</option>${f.values.map((v) => `<option${String(f.value) === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
    return `<div class="pa-dfilter" role="group" aria-label="${esc(f.label)}"><span>${esc(f.label)}</span>${opts}</div>`;
  }).join('');
  const nav = filters ? `<nav class="pa-dfilters" aria-label="${T(locale, 'Filtros', 'Filters')}">${filters}</nav>` : '';
  const panelHtml = (p) => `<section class="pa-panel${p.solo ? ' pa-solo' : ''}" style="--s:${p.span}" aria-label="${esc((p.head && p.head.title) || p.spec.title || p.spec.ariaLabel || p.spec.type)}">${plan.cards ? cardMarkup(p, plan, svgs[p.id]) : p.error ? `<p class="pa-err">${esc(p.error)}</p>` : `<figure class="pa" data-panel="${p.id}">${svgs[p.id] || ''}</figure>`}</section>`;
  const grid = (ps) => (ps.length ? `<div class="pa-grid">${ps.map(panelHtml).join('')}</div>` : '');
  const slot = (key, kpis) => (kpis && kpis.length ? `<div class="pa-kslot" data-k="${key}">${kpiMarkup(plan, plan.data, kpis)}</div>` : '');
  const nCharts = `${plan.panels.length} ${T(locale, plan.panels.length === 1 ? 'gráfico' : 'gráficos', plan.panels.length === 1 ? 'chart' : 'charts')}`;
  if (!plan.story) {
    const meta = [plan.updated ? `${T(locale, 'Actualizado', 'Updated')}: ${esc(plan.updated)}` : '', nCharts].filter(Boolean).join(' · ');
    return `<div class="pa-dash${plan.cards ? ' pa-dcards' : ''}" style="${cssVars(plan.theme)}">
<header class="pa-dh"><div>${plan.title ? `<h1>${esc(plan.title)}</h1>` : ''}${plan.subtitle ? `<p class="pa-dsub">${esc(plan.subtitle)}</p>` : ''}</div><div class="pa-dmeta">${meta}</div></header>
${nav}
<div class="pa-kslot" data-k="top">${kpiMarkup(plan, plan.data)}</div>
${plan.insights && plan.insights.length ? insightsMarkup(plan) : ''}
<div class="pa-grid">${plan.panels.map(panelHtml).join('')}</div>
<footer class="pa-dfoot"><span>${plan.source ? `${T(locale, 'Fuente', 'Source')}: ${esc(plan.source)}` : ''}${plan.note ? ` · ${esc(plan.note)}` : ''}</span><span>alpaca-chart</span></footer>
</div>`;
  }
  // Artículo: titular, bajada, firma; intro; lo principal; filtros; secciones.
  const w = storyWords(locale);
  const byline = [plan.updated ? `${esc(w.updated)}: ${esc(plan.updated)}` : '', plan.source ? `${esc(w.source)}: ${esc(plan.source)}` : ''].filter(Boolean).join(' · ');
  const prose = (ps, cls = '') => (ps.length ? `<div class="pa-prose${cls}">${ps.map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : '');
  const top = plan.panels.filter((p) => p.section === -1);
  const secs = plan.sections.map((s, k) => {
    const ps = plan.panels.filter((p) => p.section === k);
    const hid = `${plan.uid}-${s.id}`;
    return `<section class="pa-sec" id="${hid}"${s.title ? ` aria-labelledby="${hid}-h"` : ''}>
<p class="pa-kick" aria-hidden="true">${String(k + 1).padStart(2, '0')}</p>${s.title ? `<h2 id="${hid}-h">${esc(s.title)}</h2>` : ''}
${prose(s.text)}${s.insight ? `<aside class="pa-callout"><b>${esc(w.keyInsight)}</b><p>${esc(s.insight)}</p></aside>` : ''}
${slot(`s${k}`, s.kpis)}
${grid(ps)}${s.note ? `<p class="pa-tnote">${esc(s.note)}</p>` : ''}
</section>`;
  }).join('\n');
  // Fuentes y notas: la del tablero y las de cada gráfico que dice otra cosa, una vez cada una.
  const srcs = [...new Set([plan.source, ...plan.panels.map((p) => p.head && p.head.source)].filter(Boolean).map(String))];
  const notes = [...new Set([plan.note, ...plan.panels.map((p) => p.head && p.head.note)].filter(Boolean).map(String))];
  const foot = srcs.length || notes.length
    ? `<h2>${esc(w.sourcesNotes)}</h2><ul>${srcs.map((x) => `<li>${esc(w.source)}: ${esc(x)}</li>`).join('')}${notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
    : '';
  return `<div class="pa-dash pa-story pa-dcards" style="${cssVars(plan.theme)}">
<header class="pa-sh">${plan.title ? `<h1>${esc(plan.title)}</h1>` : ''}${plan.subtitle ? `<p class="pa-dek">${esc(plan.subtitle)}</p>` : ''}${byline ? `<p class="pa-byline">${byline}</p>` : ''}</header>
${prose(plan.intro, ' pa-intro')}
${insightsMarkup(plan)}
${nav}
${slot('top', plan.kpis)}
${grid(top)}
${secs}
<footer class="pa-dfoot">${foot}<p class="pa-tnote">${nCharts} · alpaca-chart</p></footer>
</div>`;
}

/** Aplica los filtros activos a un panel (datos, o el periodo si es su campo `time`). */
export function filterSpec(spec, plan, active, locale) {
  let s = spec;
  const tags = [];
  plan.filters.forEach((f, i) => {
    const v = active[i];
    if (v === null || v === undefined || v === '') return;
    if (s.time === f.field) { s = { ...s, timeValue: v }; return; }
    if (Array.isArray(s.data) && s.data.some((r) => hasField(r, f.field))) { s = { ...s, data: s.data.filter((r) => hasField(r, f.field) && String(r[f.field]) === String(v)) }; tags.push(`${f.label}: ${v}`); }
  });
  if (tags.length) s = { ...s, subtitle: [s.subtitle, tags.join(' · ')].filter(Boolean).join(' · ') };
  return s;
}

// ── Navegador: interacción (filtros) ───────────────────────────────────────
/** Conecta filtros y gráficos de un dashboard ya en el DOM (lo hace dashboard() en su página). */
export function mountDashboard(root, plan) {
  plan = unpackPlan(plan);
  const handles = {};
  const active = plan.filters.map((f) => f.value);
  const draw = () => {
    for (const p of plan.panels) {
      if (p.error) continue;
      const fig = root.querySelector(`[data-panel="${p.id}"]`);
      if (!fig) continue;
      const s = filterSpec(p.spec, plan, active, plan.locale);
      // La pestaña Tabla muestra lo mismo que el gráfico filtrado.
      const tab = root.querySelector(`[data-table="${p.id}"]`);
      const on = active.some((v) => v != null && v !== '');
      if (tab && (on || tab.dataset.filtered)) { tab.innerHTML = tableMarkup(s, plan.locale); tab.dataset.filtered = on ? '1' : ''; }
      try {
        if (handles[p.id]) handles[p.id] = handles[p.id].update(s);
        else handles[p.id] = render(fig, s);
      } catch (e) { fig.innerHTML = `<p class="pa-err">${esc(e.message)}</p>`; }
    }
    // KPIs calculados: se recalculan con los filtros (los de arriba y los de cada sección).
    const lists = { top: plan.kpis, ...Object.fromEntries((plan.sections || []).map((s, k) => [`s${k}`, s.kpis])) };
    if (plan.data && Object.values(lists).some((l) => l && l.some((k) => k.value === undefined))) {
      const rows = plan.data.filter((r) => plan.filters.every((f, i) => active[i] === null || active[i] === '' || !hasField(r, f.field) || String(r[f.field]) === String(active[i])));
      root.querySelectorAll('.pa-kslot').forEach((slot) => {
        const list = lists[slot.dataset.k || 'top'];
        if (list && list.some((k) => k.value === undefined)) slot.innerHTML = kpiMarkup(plan, rows, list);
      });
    }
  };
  const specOf = (id) => { const p = plan.panels.find((x) => x.id === id); return p ? filterSpec(p.spec, plan, active, plan.locale) : null; };
  root.querySelectorAll('.pa-dfilter button').forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.f;
    active[i] = b.dataset.v || null;
    root.querySelectorAll(`.pa-dfilter button[data-f="${i}"]`).forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    draw();
  }));
  root.querySelectorAll('.pa-dfilter select').forEach((sel) => sel.addEventListener('change', () => { active[+sel.dataset.f] = sel.value || null; draw(); }));
  // Descargas de cada tarjeta: el SVG como se ve y el CSV de su tabla (con los filtros).
  root.querySelectorAll('.pa-card').forEach((card) => {
    const fig = card.querySelector('[data-panel]');
    const dl = card.querySelector('.pa-dl');
    if (!fig || !dl) return;
    dl.hidden = false;
    const name = (card.querySelector('h3')?.textContent || fig.dataset.panel).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'chart';
    dl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const svg = fig.querySelector('svg');
      const text = b.dataset.dl === 'svg' ? (svg ? svg.outerHTML : '') : csvOf(specOf(fig.dataset.panel) || {});
      if (!text) return;
      const url = URL.createObjectURL(new Blob([b.dataset.dl === 'csv' ? '\ufeff' + text : text], { type: b.dataset.dl === 'svg' ? 'image/svg+xml' : 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `${name}.${b.dataset.dl}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }));
  });
  draw();
  return { plan, update: draw, destroy() { Object.values(handles).forEach((h) => h && h.destroy && h.destroy()); } };
}

/** Inverso de packPlan (un plan sin empacar pasa igual). */
export function unpackPlan(plan) {
  if (!plan || !plan.panels) return plan;
  const data = plan.data == null ? plan.data : toRows(plan.data);
  if (data === plan.data && !plan.panels.some((p) => p.sharedData || (p.spec && Array.isArray(p.spec.data) && Array.isArray(p.spec.data[0])))) return plan;
  return {
    ...plan,
    data,
    panels: plan.panels.map((p) => {
      if (p.sharedData) { const { sharedData: _s, ...rest } = p; return { ...rest, spec: { ...p.spec, data } }; }
      return p.spec && p.spec.data !== undefined ? { ...p, spec: { ...p.spec, data: toRows(p.spec.data) } } : p;
    }),
  };
}

/** Navegador: dibuja un dashboard dentro de un elemento. */
export function renderDashboard(target, spec) {
  const host = typeof target === 'string' ? document.querySelector(target) : target;
  if (!host) throw new PlotError('No encontré el elemento destino.', 'renderDashboard("#tablero", spec)');
  if (typeof document !== 'undefined' && !document.getElementById('pa-dash-css')) {
    const st = document.createElement('style'); st.id = 'pa-dash-css'; st.textContent = DASH_CSS; document.head.appendChild(st);
  }
  const plan = planDashboard(spec);
  host.innerHTML = dashboardMarkup(plan);
  return mountDashboard(host.firstElementChild, plan);
}
