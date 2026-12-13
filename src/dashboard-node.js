// alpaca-chart · tableros: el plan (orden, anchos, colores comunes, filtros),
// el marcado y su CSS, la revisión (lint), la página HTML autónoma y el plan
// empacado que va dentro. Vive aparte de src/dashboard.js para que la página
// de dashboard() (src/page-dashboard.js) lleve solo lo que corre en ella:
// montar filtros, KPIs y tablas sobre el marcado que ya trae.
import { hasField, kpiMarkup, mountDashboard, storyWords } from './dashboard.js';
import { STORY_CSS, cardMarkup, insightsMarkup, insightFor, paragraphs, uidOf } from './dashboard-story.js';
import { ensureData, num, uniq, fieldKind, PlotError, toRows, packTable } from './data.js';
import { parseDate } from './format.js';
import { esc } from './svg.js';
import { esEn as T } from './i18n.js';
import { themeFor, colorMap, FONT_CSS } from './theme.js';
import { metaOf, stripMeta, pageMeta, datasetOf } from './meta.js';

let bound = null;
/** index.js registra plot/resolve/lint aquí (evita una importación circular). */
export function _bindDashboard(fns) { bound = fns; }
const core = () => bound;

// ── Plan ────────────────────────────────────────────────────────────────────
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

/** Campo que identifica las entidades coloreadas de un gráfico. */
const colorField = (s) => s.series ?? s.hue ?? (Array.isArray(s.path) ? s.path[0] : null) ?? s.group ?? (['donut', 'pie'].includes(s.type) ? s.label ?? s.x : null) ?? (s.type === 'treemap' ? s.label : null);

/**
 * Plan del dashboard: decide orden, anchos, colores comunes, filtros y KPIs.
 * Es puro (sin DOM): dashboard() y renderDashboard() lo dibujan.
 * Con `sections` es un artículo: cada panel sabe a qué sección va (`section`,
 * -1 los de arriba) y el plan trae el texto (intro, secciones, hallazgos).
 */
export function planDashboard(spec = {}) {
  if (!core()) throw new PlotError('alpaca-chart no está inicializado.');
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
    try { s = core().resolve(s0); } catch (e) { s = { ...s0, _error: e.message }; }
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
  const theme = themeFor(core().resolveDefaults ? core().resolveDefaults({ ...base }) : { ...base });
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

// ── Revisión (lint) ────────────────────────────────────────────────────────
export function lintDashboard(spec = {}) {
  spec = tidy(spec && typeof spec === 'object' ? spec : {});
  const locale = spec.locale || 'es';
  const L = (es, en) => T(locale, es, en);
  const errors = [], warnings = [], suggestions = [];
  const charts = allCharts(spec);
  const story = spec.sections.length > 0;
  const nKpis = (spec.kpis || []).length + spec.sections.reduce((a, s) => a + s.kpis.length, 0);
  if (!charts.length && !nKpis) errors.push({ code: 'dash-empty', message: L('El dashboard no tiene gráficos ni KPIs.', 'The dashboard has no charts or KPIs.'), fix: L('Agrega `charts: [spec, …]` y/o `kpis: [{ label, value }]`.', 'Add `charts: [spec, …]` and/or `kpis: [{ label, value }]`.') });
  // En un artículo, el largo lo da el texto: se revisa cada sección, no el total.
  if (story) spec.sections.forEach((s, k) => {
    const tag = `${L('Sección', 'Section')} ${k + 1}: `;
    const head = String(s.title ?? s.headline ?? '').trim();
    if (!head) suggestions.push({ code: 'dash-section-title', section: k, message: tag + L('no tiene titular.', 'has no headline.'), fix: L('Agrega `title` con el hallazgo de la sección, como una oración ("Ñuble crece más rápido que el resto").', 'Add a `title` that states the section\'s finding as a sentence ("Ñuble is growing faster than the rest").') });
    else if (head.split(/\s+/).length < 4) suggestions.push({ code: 'dash-section-label', section: k, message: tag + L(`«${head}» parece una etiqueta.`, `"${head}" reads like a label.`), fix: L('Un titular que dice lo que muestran los datos se lee mejor: una oración con el hallazgo.', 'A headline that says what the data shows reads better: a sentence with the finding.') });
    if (s.charts.length > 4) suggestions.push({ code: 'dash-section-charts', section: k, message: tag + L(`${s.charts.length} gráficos en una sección.`, `${s.charts.length} charts in one section.`), fix: L('Deja 1–3 por sección; reparte el resto en otra.', 'Keep 1–3 per section; move the rest to another one.') });
    if (!s.charts.length && !s.kpis.length && !s.text && !s.lede) warnings.push({ code: 'dash-section-empty', section: k, message: tag + L('está vacía.', 'is empty.'), fix: L('Agrega `text`, `charts` o `kpis`.', 'Add `text`, `charts` or `kpis`.') });
  });
  if (story) { /* sin tope de gráficos para el total */ } else if (charts.length > 9) suggestions.push({ code: 'dash-many-charts', message: L(`${charts.length} gráficos: un dashboard que lo muestra todo no destaca nada.`, `${charts.length} charts: a dashboard that shows everything highlights nothing.`), fix: L('Quédate con 4–6 que respondan una pregunta; el resto, en otra página.', 'Keep the 4–6 that answer one question; move the rest to another page.') });
  else if (charts.length > 6) suggestions.push({ code: 'dash-charts', message: L(`${charts.length} gráficos: sobre 6 cuesta leer el dashboard de un vistazo.`, `${charts.length} charts: beyond 6 the dashboard is hard to read at a glance.`), fix: L('Prioriza o agrupa en pestañas/páginas.', 'Prioritize, or split into pages.') });
  const nk = Math.max((spec.kpis || []).length, ...spec.sections.map((s) => s.kpis.length));
  if (nk > 5) suggestions.push({ code: 'dash-many-kpis', message: L(`${nk} KPIs: sobre 5 ninguno destaca.`, `${nk} KPIs: beyond 5 none stands out.`), fix: L('Deja los 3–5 que mueven decisiones.', 'Keep the 3–5 that drive decisions.') });
  let types = [];
  try { types = charts.map((c) => (core() ? core().resolve({ ...c, ...(c.data === undefined && spec.data ? { data: spec.data } : {}) }).type : c.type)); } catch { types = charts.map((c) => c.type); }
  const pies = types.filter((t) => t === 'donut' || t === 'pie').length;
  if (pies > 1) suggestions.push({ code: 'dash-pies', message: L(`${pies} donas o tortas: compararlas entre sí es difícil.`, `${pies} donuts or pies: comparing them with each other is hard.`), fix: L('Usa una sola, o barras apiladas al 100% (`stack: "percent"`).', 'Keep one, or use 100% stacked bars (`stack: "percent"`).') });
  const themes = new Set(charts.map((c) => (typeof c.theme === 'string' ? c.theme : c.theme ? 'custom' : null)).filter(Boolean));
  if (themes.size > 1) warnings.push({ code: 'dash-themes', message: L('Los gráficos usan temas distintos.', 'Charts use different themes.'), fix: L('Fija `theme` en el dashboard y quítalo de los gráficos.', 'Set `theme` on the dashboard and remove it from the charts.') });
  for (const f of [].concat(spec.filters || [])) {
    const field = typeof f === 'string' ? f : f.field;
    const has = [spec.data, ...charts.map((c) => c.data)].some((d) => Array.isArray(d) && d.some((r) => hasField(r, field)));
    if (!has) warnings.push({ code: 'dash-filter-field', message: L(`El filtro "${field}" no existe en los datos de ningún gráfico.`, `The filter "${field}" is not in any chart's data.`), fix: L('Usa un campo de `data`.', 'Use a field of `data`.') });
  }
  // Revisión de cada gráfico, con su número y título.
  charts.forEach((c, i) => {
    const own = Object.fromEntries(Object.entries(c).filter(([k]) => !CARD_KEYS.includes(k)));
    const r = core() ? core().lint({ locale, ...own, ...(c.data === undefined && spec.data ? { data: spec.data } : {}), source: c.source ?? spec.source ?? 'dashboard' }) : null;
    if (!r) return;
    const tag = `${L('Gráfico', 'Chart')} ${i + 1}${c.title ? ` («${String(c.title).slice(0, 40)}»)` : ''}: `;
    for (const [list, out] of [[r.errors, errors], [r.warnings, warnings], [r.suggestions, suggestions]]) for (const it of list) if (it.code !== 'title') out.push({ ...it, chart: i, message: tag + it.message });
  });
  return { ok: errors.length === 0, errors, warnings, suggestions };
}

/**
 * Plan para incrustar en la página: los datos compartidos van una sola vez
 * (los gráficos que los usan solo lo marcan) y como encabezado + filas.
 */
export function packPlan(plan) {
  const shared = plan.data;
  return {
    ...plan,
    data: packTable(shared),
    panels: plan.panels.map((p) => {
      if (shared && p.spec.data === shared) { const { data: _d, ...spec } = p.spec; return { ...p, spec, sharedData: true }; }
      return Array.isArray(p.spec.data) ? { ...p, spec: { ...p.spec, data: packTable(p.spec.data) } } : p;
    }),
  };
}

// ── Servidor: página HTML autónoma ─────────────────────────────────────────
/**
 * Página HTML de un archivo con el dashboard: gráficos ya dibujados (se ven
 * sin JavaScript, sirven para PDF) y, si está la biblioteca para el
 * navegador, tooltips y filtros.
 */
export function dashboard(spec) {
  const plan = planDashboard(spec);
  const svgs = {}, lds = [];
  for (const p of plan.panels) if (!p.error) {
    try {
      const svg = core().plot({ ...p.spec, width: p.solo ? 800 : p.span >= 12 ? 1200 : p.span >= 8 ? 800 : p.span >= 6 ? 600 : 400 });
      // El JSON-LD de cada gráfico va al <head>; las filas compartidas, una sola vez.
      const ld = metaOf(svg, p.spec);
      if (ld && p.spec.data === plan.data) { delete ld.distribution; delete ld['@context']; }
      lds.push(ld);
      svgs[p.id] = stripMeta(svg);
    } catch (e) { p.error = e.message.split('\n')[0]; }
  }
  const shared = Array.isArray(plan.data) && plan.data.length ? datasetOf({ data: plan.data }, { name: plan.title || 'Dashboard', description: plan.subtitle }) : null;
  const head = pageMeta(lds, { title: plan.title || undefined, description: plan.subtitle || undefined, fallback: 'Dashboard', extra: shared ? [shared] : [] });
  // Solo los módulos de los tipos de gráfico del tablero (no la biblioteca entera).
  const live = plan.panels.filter((p) => !p.error).map((p) => p.spec);
  let bundle = core().pageScript ? core().pageScript(live, { dashboard: true }) : null;
  if (!bundle && core().bundleSource) {
    const lib = core().bundleSource();
    const needsGeo = plan.panels.some((p) => ['choropleth', 'symbolmap', 'pointmap'].includes(p.spec.type) && typeof p.spec.geo !== 'object');
    bundle = lib && (needsGeo ? lib + '\n' + (core().bundleSource('alpaca-chart-geo.js') || '') : lib);
  }
  const json = JSON.stringify(packPlan(plan)).replace(/</g, '\\u003c');
  const lang = String(plan.locale).slice(0, 2);
  const fonts = [...new Set([plan.theme.fontImport, FONT_CSS].filter(Boolean))];
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${head}
${fonts.map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join('\n')}
<style>:root{color-scheme:${plan.theme.mode === 'dark' ? 'dark' : 'light'}}body{margin:0;background:${plan.theme.surface}}${DASH_CSS}</style>
</head><body>
${dashboardMarkup(plan, svgs)}
${bundle ? `<script>${bundle.replace(/<\/(script)/gi, '<\\/$1')}</script>
<script type="application/json" id="pa-dash-plan">${json}</script>
<script>alpacaChart.mountDashboard(document.querySelector('.pa-dash'),JSON.parse(document.getElementById('pa-dash-plan').textContent));</script>` : ''}
</body></html>`;
}

/** Nunca lanza: { ok, html, plan, errors, warnings, suggestions } (para agentes). */
export function safeDashboard(spec) {
  let rep;
  try { rep = lintDashboard(spec || {}); }
  catch (e) { return { ok: false, html: null, plan: null, errors: [{ code: 'render', message: String(e.message).split('\n')[0], fix: e.hint || 'Revisa que `charts` sea una lista de specs y `kpis` una lista de objetos.' }], warnings: [], suggestions: [] }; }
  if (!rep.ok) return { ...rep, html: null, plan: null };
  try { const html = dashboard(spec); return { ...rep, ok: true, html, plan: planDashboard(spec) }; }
  catch (e) { return { ...rep, ok: false, html: null, plan: null, errors: [...rep.errors, { code: 'render', message: e.message.split('\n')[0], fix: e.hint || 'Revisa `charts`, `kpis` y `data` del dashboard.' }] }; }
}
