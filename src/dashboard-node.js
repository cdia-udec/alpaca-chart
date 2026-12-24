// alpaca-chart · tableros: el plan (orden, anchos, colores comunes, filtros),
// el marcado y su CSS, la revisión (lint), la página HTML autónoma y el plan
// empacado que va dentro. Vive aparte de src/dashboard.js para que la página
// de dashboard() (src/page-dashboard.js) lleve solo lo que corre en ella:
// montar filtros, KPIs y tablas sobre el marcado que ya trae.
import { isFacet } from './facet.js';
import { filterSpec, hasField, kpiMarkup, measureKey, mountDashboard, rowsOf, storyWords } from './dashboard.js';
import { STORY_CSS, cardMarkup, insightsMarkup, insightFor, paragraphs, uidOf, periodLabel } from './dashboard-story.js';
import { ensureData, num, uniq, fieldKind, humanize, aggregate, push, PlotError, toRows, packTable, entityField, isRateName, isPctName, aggregateName, blank, dayOf } from './data.js';
import { parseDate, makeFormat, formatNumber } from './format.js';
import { esc } from './svg.js';
import { esEn as T } from './i18n.js';
import { themeFor, colorMap, FONT_CSS } from './theme.js';
import { metaOf, stripMeta, pageMeta, datasetOf, chartsOf } from './meta.js';
import { isGeoUrl } from './geo/registry.js';
import { loader } from './loader.js';

let bound = null;
/** index.js registra plot/resolve/lint aquí (evita una importación circular). */
export function _bindDashboard(fns) { bound = fns; }
const core = () => bound;

// ── Plan ────────────────────────────────────────────────────────────────────
/** Spec tolerante: charts/kpis/filters siempre listas de objetos (los nulos y valores sueltos se descartan). */
export function tidy(spec) {
  // Lo global de configure() vale también para la página, no sólo para sus gráficos.
  const base = core()?.configure?.() ?? {};
  for (const k of ['locale', 'theme', 'font', 'palette', 'palettes', 'ramp', 'textScale']) if (spec[k] === undefined && base[k] !== undefined) spec = { ...spec, [k]: base[k] };
  const list = (v) => (v == null || v === false ? [] : [].concat(v)).filter((x) => x != null);
  // Datos en columnas, encabezado + filas o CSV → filas (los compartidos y los de cada gráfico).
  const rows = (o) => (o.data === undefined ? o : { ...o, data: toRows(o.data) });
  const kpis = (v) => list(v).map((k) => (k && typeof k === 'object' && k.compare && typeof k.compare === 'object' ? { ...k, compare: { ...k.compare, current: dayOf(k.compare.current), previous: dayOf(k.compare.previous) } } : k));
  const charts = (v) => list(v).filter((c) => c && typeof c === 'object' && !Array.isArray(c)).map(rows);
  // Secciones (modo artículo): titular, texto, KPIs y gráficos propios.
  const sections = list(spec.sections).filter((s) => s && typeof s === 'object' && !Array.isArray(s)).map((s) => ({ ...s, charts: charts(s.charts), kpis: kpis(s.kpis).filter((k) => k && typeof k === 'object') }));
  return autoFill({ ...rows(spec), charts: charts(spec.charts), sections, kpis: kpis(spec.kpis), filters: list(spec.filters).filter((f) => typeof f === 'string' || (typeof f === 'object' && typeof f.field === 'string')) });
}
// ── Tablero automático ──────────────────────────────────────────────────────
// Con sólo `data` (y un título), el tablero se arma solo: los KPIs, la serie de
// tiempo principal, los desgloses y los filtros salen de los tipos de campo.
// `time`, `measures` y `dimensions` (opcionales) fijan los roles; `kpis`,
// `charts` y `filters` explícitos mandan sobre lo calculado. Cada gráfico lleva
// por titular un hallazgo calculado de los datos (nunca el nombre de un campo).
const ID_NAME = /(^id$|_id$|^id_|^cod|code$|^rut$|zip|^lat|^lon|^lng|latitude|longitude)/i;
const TIME_NAME = /^(year|years|a[ñn]o|anio|fecha|date|day|d[ií]a|mes|month|periodo|period|trimestre|quarter|semana|week)$/i;
const pick = (v) => (v == null ? null : [].concat(v).filter((x) => typeof x === 'string'));

// Nombres de campo en español sin tildes → con tildes (región, población…).
const ES_WORDS = { region: 'región', regiones: 'regiones', ano: 'año', anio: 'año', anos: 'años', periodo: 'período', linea: 'línea', codigo: 'código', categoria: 'categoría', categorias: 'categorías', pais: 'país', numero: 'número', genero: 'género', credito: 'crédito', economico: 'económico', economica: 'económica', publico: 'público', publica: 'pública', telefono: 'teléfono', metodo: 'método', indice: 'índice', pagina: 'página', unico: 'único', medico: 'médico', matricula: 'matrícula', transito: 'tránsito', energia: 'energía', dia: 'día', dias: 'días', area: 'área', tecnico: 'técnico', ingles: 'inglés', tamano: 'tamaño', compania: 'compañía', campana: 'campaña', sesion: 'sesión', estadistica: 'estadística' };
/** Nombre legible de un campo, en el idioma del tablero. */
export function fieldLabel(f, locale = 'es') {
  // Monedas al final y entre paréntesis ("exports_usd" → "Exports (USD)").
  let cur = '';
  const h = humanize(f).replace(/\bpct\b/gi, '%').replace(/\s*\b(usd|clp|eur|mxn|brl|ars|cop|pen|uf)\b/gi, (_, c) => { cur = ` (${c.toUpperCase()})`; return ''; }).trim();
  if (/^en/i.test(String(locale))) return h + cur;
  const out = h.split(' ').map((w) => {
    const low = w.toLowerCase();
    let r = (Object.hasOwn(ES_WORDS, low) ? ES_WORDS[low] : null) ?? low.replace(/cion$/, 'ción').replace(/sion$/, 'sión');
    return w === low ? r : r.charAt(0).toUpperCase() + r.slice(1);
  }).join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1) + cur;
}

/** Roles de los campos: tiempo, medidas y dimensiones (las pistas del autor mandan). */
export function fieldRoles(rows, hints = {}) {
  const fields = [];
  for (const r of rows.slice(0, 200)) for (const k of Object.keys(r)) if (!fields.includes(k)) fields.push(k);
  const kind = Object.fromEntries(fields.map((f) => [f, fieldKind(rows, f)]));
  const values = (f) => rows.map((r) => r[f]).filter((v) => v !== undefined && v !== null && v !== '');
  const count = (f) => uniq(values(f)).length;
  const time = typeof hints.time === 'string' ? hints.time
    : hints.time === false ? null
    : fields.find((f) => kind[f] === 'date' || kind[f] === 'year') ?? fields.find((f) => kind[f] === 'number' && TIME_NAME.test(f) && count(f) > 2) ?? null;
  const measures = pick(hints.measures) ?? fields.filter((f) => f !== time && kind[f] === 'number' && !ID_NAME.test(f)).slice(0, 4);
  const dimensions = pick(hints.dimensions) ?? fields
    .filter((f) => f !== time && !measures.includes(f) && kind[f] === 'category' && !ID_NAME.test(f))
    .map((f) => [f, count(f)]).filter(([, n]) => n >= 2 && n <= 60)
    .sort((a, b) => a[1] - b[1]).map(([f]) => f).slice(0, 4);
  const aggOf = (f) => (isRateName(f) ? 'mean' : 'sum');
  // Una tasa entre 0 y 1 (o un % de 0 a 100 con nombre de porcentaje) se escribe en %.
  const isPct = (f) => {
    if (!isPctName(f)) return false;
    const ns = values(f).map(num).filter(Number.isFinite);
    if (!ns.length || Math.min(...ns) < 0) return false;
    const mx = Math.max(...ns);
    return mx <= 1 || (mx <= 100 && /(pct|percent|porcentaje|%|tasa)/i.test(f));
  };
  return { time, timeKind: time ? kind[time] : null, measures, dimensions, aggOf, count, isPct };
}

/** Completa un spec sin gráficos: KPIs, principal, desgloses, filtros y hallazgos. */
export function autoFill(spec) {
  const rows = Array.isArray(spec.data) ? spec.data : null;
  const empty = !spec.charts.length && !spec.sections.length;
  if (!rows || rows.length < 2 || !empty || spec.auto === false) return spec;
  const locale = spec.locale || 'es';
  const en = /^en/i.test(String(locale));
  const L = (es, e) => (en ? e : es);
  const { time, timeKind, measures, dimensions, aggOf, count, isPct } = fieldRoles(rows, spec);
  if (!measures.length && !dimensions.length) return spec;
  const label = (f) => fieldLabel(f, locale);
  // En los titulares, el nombre sin la unidad entre paréntesis ("Exports", no "Exports (USD)").
  const name = (f) => label(f).replace(/\s*\([^)]*\)$/, '');
  const lower = (f) => { const s = name(f); return /^[A-ZÁÉÍÓÚÑ]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); };
  const how = (f) => aggOf(f);
  const fmtOf = (f, vals) => makeFormat(isPct(f) ? 'percent' : undefined, locale, vals);
  const pct = (x) => `${formatNumber(x * 100, Math.abs(x) < 0.1 ? 1 : 0, locale, true)}%`;
  const pts = (x) => `${formatNumber(Math.abs(x), 1, locale, true)} ${L('pts', 'pts')}`;
  const order = (v) => (timeKind === 'date' ? parseDate(v) : num(v));
  const periods = time ? uniq(rows.map((r) => r[time]).filter((v) => v !== undefined && v !== null && v !== '')).sort((a, b) => order(a) - order(b)) : [];
  const per = (v) => periodLabel(v, locale);
  // Con años, los desgloses hablan del último (sumar años no dice nada); con meses o días, del periodo entero.
  const lastYear = timeKind === 'year' && periods.length > 1 ? periods[periods.length - 1] : null;
  const recent = lastYear != null ? rows.filter((r) => String(r[time]) === String(lastYear)) : rows;
  const span = periods.length > 1 ? (lastYear != null ? per(lastYear) : `${per(periods[0])}–${per(periods[periods.length - 1])}`) : '';
  const sub = (s) => (span ? `${s}, ${span}` : s);
  // Agregado de una medida por los valores de un campo.
  const groupBy = (f, m, src = rows) => {
    const g = new Map();
    for (const r of src) { const k = r[f]; const v = num(r[m]); if (k === undefined || k === null || k === '' || !Number.isFinite(v)) continue; push(g, String(k), v); }
    return [...g].map(([k, vs]) => [k, aggregate(vs, how(m))]);
  };
  const keys = new Set(); // entidades de las que ya habla un titular
  const used = new Set(); // medida × dimensión ya mostradas
  // Titulares con el hallazgo.
  const trendTitle = (m) => {
    const byP = new Map(groupBy(time, m));
    const a = byP.get(String(periods[0])), b = byP.get(String(periods[periods.length - 1]));
    const t0 = per(periods[0]), t1 = per(periods[periods.length - 1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return name(m);
    if (isPct(m)) {
      const sc = Math.max(Math.abs(a), Math.abs(b)) <= 1 ? 100 : 1, d = (b - a) * sc;
      if (Math.abs(d) < 0.05) return L(`${name(m)} sin cambios entre ${t0} y ${t1}`, `${name(m)} flat from ${t0} to ${t1}`);
      return d > 0 ? L(`Alza de ${pts(d)} en ${lower(m)} entre ${t0} y ${t1}`, `${name(m)} up ${pts(d)} from ${t0} to ${t1}`) : L(`Caída de ${pts(d)} en ${lower(m)} entre ${t0} y ${t1}`, `${name(m)} down ${pts(d)} from ${t0} to ${t1}`);
    }
    if (a <= 0) return L(`${name(m)} entre ${t0} y ${t1}`, `${name(m)} from ${t0} to ${t1}`);
    const rel = (b - a) / Math.abs(a);
    if (Math.abs(rel) < 0.005) return L(`${name(m)} sin cambios entre ${t0} y ${t1}`, `${name(m)} flat from ${t0} to ${t1}`);
    return rel > 0 ? L(`Alza de ${pct(rel)} en ${lower(m)} entre ${t0} y ${t1}`, `${name(m)} up ${pct(rel)} from ${t0} to ${t1}`) : L(`Caída de ${pct(-rel)} en ${lower(m)} entre ${t0} y ${t1}`, `${name(m)} down ${pct(-rel)} from ${t0} to ${t1}`);
  };
  let leader = null; // a quién nombra el último titular de ranking (se destaca en su gráfico)
  const rankTitle = (m, d, share) => {
    const pairs = groupBy(d, m, recent).filter(([, v]) => Number.isFinite(v)).sort((x, y) => y[1] - x[1]);
    const fallback = L(`${name(m)} por ${lower(d)}`, `${name(m)} by ${lower(d)}`);
    leader = null;
    if (pairs.length < 2 || pairs[0][1] === pairs[1][1]) return fallback;
    const [top, v] = pairs[0];
    keys.add(top);
    leader = top;
    const total = pairs.reduce((s, p) => s + p[1], 0);
    if (how(m) === 'sum' && !isPct(m) && pairs.every((p) => p[1] >= 0) && total > 0) {
      const sh = pct(v / total);
      return share ? L(`${top} concentra ${sh} de ${lower(m)}`, `${top} accounts for ${sh} of ${lower(m)}`) : L(`${top} lidera en ${lower(m)} con ${sh} del total`, `${top} leads ${lower(m)} with ${sh} of the total`);
    }
    const f = fmtOf(m, pairs.map((p) => p[1]));
    return L(`${top} encabeza en ${lower(m)}, con ${f(v)}`, `${top} has the highest ${lower(m)}, at ${f(v)}`);
  };
  const fmt = (m) => (isPct(m) ? { format: 'percent' } : {});
  const agg = (m) => (how(m) === 'mean' ? { aggregate: 'mean' } : {});
  // Meses (o fechas de día 1) en menos de tres años: un rótulo por mes, no por trimestre.
  const monthly = timeKind === 'date' && periods.length <= 36 && periods.every((p) => /^\d{4}-\d{2}(-01)?$/.test(String(p).trim()));
  const charts = [];
  const m0 = measures[0], m1 = measures[1];
  // Series de pocas entidades en el principal: la dimensión más corta (≤ 5 valores).
  const serDim = dimensions.find((d) => count(d) <= 5) ?? null;
  const bar = (m, d) => {
    used.add(`${m}|${d}`);
    const title = rankTitle(m, d);
    return { type: 'bar', ...(recent !== rows ? { data: recent } : {}), x: d, y: m, ...agg(m), ...fmt(m), sort: 'desc', ...(count(d) > 10 ? { top: 10 } : {}), ...(leader ? { highlight: leader } : {}), title, subtitle: sub(L(`${label(m)} por ${lower(d)}`, `${label(m)} by ${lower(d)}`)) };
  };
  if (time && m0) {
    if (serDim) used.add(`${m0}|${serDim}`);
    charts.push({ type: 'line', x: time, y: m0, ...(serDim ? { series: serDim } : {}), ...agg(m0), ...fmt(m0), ...(monthly ? { xTicks: 'data' } : {}), primary: true, title: trendTitle(m0), subtitle: serDim ? L(`${label(m0)} por ${lower(serDim)}`, `${label(m0)} by ${lower(serDim)}`) : label(m0) });
  }
  if (m0) {
    // La medida principal por cada dimensión que el principal no muestra ya.
    for (const d of dimensions.filter((x) => !used.has(`${m0}|${x}`)).slice(0, 2)) charts.push(bar(m0, d));
    // La segunda medida por una dimensión (la primera que no colorea el principal).
    const d1 = dimensions.find((d) => d !== serDim) ?? dimensions[0];
    if (m1 && d1 && !used.has(`${m1}|${d1}`)) charts.push(bar(m1, d1));
    // La parte del total por la dimensión del principal (otra vista, no otra vez lo mismo).
    if (serDim && time && how(m0) === 'sum' && !isPct(m0)) charts.push({ type: 'donut', ...(recent !== rows ? { data: recent } : {}), label: serDim, value: m0, title: rankTitle(m0, serDim, true), subtitle: sub(L(`Parte de ${lower(m0)} por ${lower(serDim)}`, `Share of ${lower(m0)} by ${lower(serDim)}`)) });
    // Muchas entidades en el tiempo: el puesto de las 5 primeras en cada periodo.
    const many = time && periods.length >= 3 && periods.length <= 40 && dimensions.find((d) => d !== serDim && count(d) >= 6 && count(d) <= 30);
    if (many && how(m0) === 'sum' && charts.length < 4) {
      const ranks = (p) => groupBy(many, m0, rows.filter((r) => String(r[time]) === String(p))).sort((x, y) => y[1] - x[1]).map(([k]) => k);
      const first = ranks(periods[0]), lastR = ranks(periods[periods.length - 1]);
      const top = lastR[0], r0 = first.indexOf(top) + 1, t0 = per(periods[0]);
      const title = !top ? L(`Ranking de ${lower(many)}`, `${label(many)} ranking`) : r0 === 1 ? L(`${top} lidera desde ${t0}`, `${top} has led since ${t0}`) : r0 > 1 ? L(`${top} pasó del puesto ${r0} al primero desde ${t0}`, `${top} rose from #${r0} to #1 since ${t0}`) : L(`${top} encabeza en ${per(periods[periods.length - 1])}`, `${top} leads in ${per(periods[periods.length - 1])}`);
      if (top) keys.add(top);
      const five = new Set(lastR.slice(0, 5));
      charts.push({ type: 'bump', data: rows.filter((r) => five.has(String(r[many]))), x: time, y: m0, series: many, ...(top ? { highlight: top } : {}), title, subtitle: L(`Puesto por ${lower(m0)}: las 5 primeras de ${per(periods[periods.length - 1])}`, `Rank by ${lower(m0)}: the top 5 in ${per(periods[periods.length - 1])}`) });
    }
    if (!time && m1 && rows.length >= 8) charts.push({ type: 'scatter', x: m0, y: m1, ...(serDim ? { hue: serDim } : {}), title: L(`${label(m0)} y ${lower(m1)}`, `${label(m0)} and ${lower(m1)}`), subtitle: L('Cada punto es una fila', 'Each dot is one row') });
  } else for (const d of dimensions.slice(0, 3)) charts.push({ type: 'bar', x: d, title: L(`Registros por ${lower(d)}`, `Records by ${lower(d)}`) });
  // KPIs: las medidas (el último periodo frente al anterior, con su tendencia), o el total de filas.
  let kpis = spec.kpis;
  if (!kpis.length) {
    const [prev, last] = periods.length >= 2 ? periods.slice(-2) : [null, null];
    kpis = measures.slice(0, 4).map((f) => {
      const vals = rows.map((r) => num(r[f])).filter(Number.isFinite);
      const big = vals.length && Math.max(...vals.map(Math.abs)) * (how(f) === 'sum' ? vals.length / Math.max(1, periods.length || 1) : 1) >= 1e6;
      return {
        label: last != null ? `${label(f)} · ${per(last)}` : label(f), field: f, agg: how(f),
        format: isPct(f) ? 'percent' : big ? 'compact' : 'number',
        ...(isPct(f) ? { deltaFormat: 'points' } : {}),
        ...(last != null ? { compare: { field: time, current: last, previous: prev }, trendBy: time, period: `vs ${per(prev)}` } : {}),
      };
    });
    // Una sola medida: el total del periodo entero (o cuántas entidades hay), no un conteo de filas.
    if (kpis.length === 1 && last != null && how(measures[0]) === 'sum') kpis.push({ label: `${label(measures[0])} · ${per(periods[0])}–${per(last)}`, field: measures[0], agg: 'sum', format: kpis[0].format === 'percent' ? 'percent' : 'compact', trendBy: time, cumulative: true, note: L(`Acumulado de ${periods.length} periodos`, `Running total over ${periods.length} periods`) });
    else if (kpis.length < 2 && dimensions[0]) kpis.push({ label: L(`Valores de ${lower(dimensions[0])}`, `Distinct ${lower(dimensions[0])}`), field: dimensions[0], agg: 'distinct', format: 'number' });
    else if (kpis.length < 2) kpis.push({ label: L('Registros', 'Records'), agg: 'count', format: 'number' });
  }
  const filters = spec.filters.length ? spec.filters : dimensions.filter((d) => count(d) <= 8 && d !== serDim).slice(0, 2).map((d) => ({ field: d, label: label(d) }));
  return { ...spec, kpis, charts: charts.slice(0, 5), filters, insights: spec.insights ?? true, _auto: { time, measures, dimensions }, _titleKeys: [...keys] };
}

const STOCK = { papel: 'papel', light: 'papel', alpaca: 'papel', noche: 'noche', dark: 'noche', 'alpaca-noche': 'noche' };
const CARD = { papel: '#FFFFFF', noche: '#0F3366' };
const GROUND = { papel: '#F4F8F7', noche: '#082959' };

/** Todos los gráficos de un spec ya ordenado por tidy(): los de arriba y los de cada sección. */
export const allCharts = (spec) => [...(spec.charts || []), ...(spec.sections || []).flatMap((s) => s.charts || [])];
// Claves que son del tablero, no del gráfico: plot() no las recibe.
export const CARD_KEYS = ['about', 'tabs', 'primary', 'size', 'span'];


// Ancho (de 12) según el tipo: lo que se lee de izquierda a derecha, ancho.
const WIDE = new Set(['line', 'area', 'heatmap', 'sankey', 'flowchart', 'network', 'jointplot']);
const NARROW = new Set(['donut', 'pie', 'radar', 'kpi', 'hist', 'kde', 'ecdf', 'count']);
const AUTO_HEIGHT = new Set(['kpi', 'gantt', 'calendar', 'flowchart', 'table', 'subplots']);

function spanFor(s) {
  if (s.size === 'full' || s.span === 12) return 12;
  if (Number.isFinite(+s.span)) return Math.max(3, Math.min(12, Math.round(+s.span)));
  if (s.size === 'large') return 8;
  if (s.size === 'medium') return 6;
  if (s.size === 'small') return 4;
  if (isFacet(s) || s.type === 'subplots') return 12;
  // Una Gantt o un calendario miden lo que piden sus filas: junto a otro gráfico dejarían un hueco debajo.
  if (['flowchart', 'sankey', 'gantt', 'calendar'].includes(s.type)) return 12;
  if (WIDE.has(s.type)) return 8;
  if (s.type === 'choropleth' || s.type === 'symbolmap') return s.geo === 'chile' || s.geo === undefined ? 4 : 6;
  if (NARROW.has(s.type)) return 4;
  // Una tabla y un árbol de dos niveles necesitan el ancho completo.
  if (s.type === 'table') return 12;
  if ((s.type === 'treemap' || s.type === 'sunburst') && Array.isArray(s.path) && s.path.length > 1) return 12;
  if (s.type === 'bar') {
    try {
      const d = ensureData(s);
      const n = s.x && d.length ? uniq(d.map((r) => String(r[s.x]))).length : d.length;
      return n <= 6 && !s.series ? 4 : n > 10 ? 8 : 6;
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
 * `round[i]`: una dona que, si quedara sola, va al lado del principal (8+4):
 * a todo el ancho deja media tarjeta vacía.
 */
export function balancedRows(spans, hasPrimary, round = []) {
  const rows = [];
  let idx = spans.map((_, i) => i);
  if (hasPrimary && idx.length) {
    const p = idx.shift();
    if (spans[p] >= 8 || !idx.length) rows.push([{ i: p, span: 12 }]);
    else { const q = idx.shift(); rows.push([{ i: p, span: 8 }, { i: q, span: 4 }]); }
  }
  // Lo que pide todo el ancho (tablas, flujos, árboles) va solo en su fila; lo de
  // entre medio, en pares (un trío al final si sobran tres; tres angostos, juntos).
  const runs = [];
  let run = [];
  for (const i of idx) { if (spans[i] >= 12) { if (run.length) runs.push(run); runs.push([i]); run = []; } else run.push(i); }
  if (run.length) runs.push(run);
  const groups = [];
  for (const r of runs) {
    const n = r.length;
    const sizes = n <= 2 ? [n] : n === 3 ? (r.every((i) => spans[i] <= 6) ? [3] : [2, 1]) : [];
    if (!sizes.length) { let m = n; while (m > 0) { if (m === 3) { sizes.push(3); m = 0; } else { sizes.push(Math.min(2, m)); m -= 2; } } }
    for (const k of sizes) groups.push(r.splice(0, k));
  }
  for (const row of groups) {
    const k = row.length;
    if (k === 1 && round[row[0]] && hasPrimary && rows[0].length === 1 && rows[0][0].span === 12) rows[0] = [{ ...rows[0][0], span: 8 }, { i: row[0], span: 4 }];
    else if (k === 1) rows.push([{ i: row[0], span: 12 }]);
    else if (k === 2) {
      const [a, b] = row;
      // 8 + 4 sólo junto a uno angosto (dona, pocas barras); si no, mitad y mitad.
      const wideA = spans[a] >= 8 && spans[b] <= 4, wideB = spans[b] >= 8 && spans[a] <= 4;
      rows.push(wideA && !wideB ? [{ i: a, span: 8 }, { i: b, span: 4 }] : wideB && !wideA ? [{ i: a, span: 4 }, { i: b, span: 8 }] : [{ i: a, span: 6 }, { i: b, span: 6 }]);
    } else rows.push(row.map((i) => ({ i, span: 4 })));
  }
  return rows;
}

/**
 * Anchos entre 700 y 1000 px, donde un tercio de página no se lee: la fila se
 * vuelve a armar completa, en mitades (con el principal, 7 + 5); si es impar,
 * el más ancho de los extremos toma la fila entera.
 */
export function mediumSpans(row, spans, main = -1) {
  const n = row.length;
  if (n === 1) return [12];
  if (n === 2) return row.map(({ i }) => (main < 0 || !row.some((c) => c.i === main) ? 6 : i === main ? 7 : 5));
  const full = n % 2 ? (spans[row[0].i] >= spans[row[n - 1].i] ? 0 : n - 1) : -1;
  return row.map((_, k) => (k === full ? 12 : 6));
}

const isRound = (s) => s.type === 'donut' || s.type === 'pie';

// Gráficos de una sola tinta cuando no hay campo de color: esa tinta es la de su medida.
const DIST = new Set(['hist', 'kde', 'ecdf', 'dotplot']);
const ONE_INK = new Set(['bar', 'count', 'countplot', 'line', 'area', 'box', 'violin', 'strip', 'swarm', 'point', 'scatter', 'regplot', 'residplot', ...DIST]);
/** La medida de un gráfico sin campo de color ("#": cuenta filas), o null. */
function measureOf(s) {
  if (!ONE_INK.has(s.type) || entityField(s) || [s.color, s.skins, s.palettes].some((v) => v != null) || !Array.isArray(s.data)) return null;
  const f = [].concat((DIST.has(s.type) ? s.x ?? s.y : s.y ?? s.value) ?? []);
  if (f.length > 1) return null;
  if (!f.length) return '#';
  const isNum = (k) => k !== undefined && s.data.some((r) => r && Number.isFinite(num(r[k])));
  return isNum(f[0]) ? f[0] : isNum(s.x) ? s.x : '#';
}

/**
 * ¿El gráfico va con su propia tinta, sin los colores comunes de las entidades?
 * Las respuestas en escala y las crestas (rampa), y uno de una sola tinta cuando
 * sólo algunas de sus categorías tienen color: medio pintado, las demás parecerían
 * la entidad que lleva ese color.
 */
function ownInk(s, colors) {
  if (s.stack === 'diverging') return true;
  if (s.type === 'ridgeline') return !entityField(s);
  if (measureOf(s) === null || DIST.has(s.type)) return false;
  const cat = [s.x, s.y].find((k) => typeof k === 'string' && s.data.some((r) => r && r[k] != null && r[k] !== '' && !Number.isFinite(num(r[k]))));
  if (!cat) return false;
  const keys = uniq(s.data.map((r) => r?.[cat]).filter((v) => v != null && v !== '').map(String));
  return keys.some((k) => Object.hasOwn(colors, k)) && !keys.every((k) => Object.hasOwn(colors, k));
}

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
  // Tarjetas sobre el fondo de la página: con los temas de fábrica, cada gráfico
  // se dibuja sobre la tarjeta (blanca, o un azul más claro de noche) y la página
  // queda en el fondo Alpaca. Un tema propio se respeta tal cual (tarjeta = fondo).
  const stock = spec.theme === undefined ? 'papel' : typeof spec.theme === 'string' ? STOCK[spec.theme] : null;
  if (stock) base.theme = { extends: stock, surface: CARD[stock] };
  // Gráficos: heredan datos, idioma y tema; el tipo se resuelve para decidir su ancho.
  // `group`: -1 los de arriba, k los de la sección k (en el orden del texto).
  const groups = [spec.charts, ...spec.sections.map((s) => s.charts)];
  let n = 0;
  const all = groups.map((list, gi) => list.map((c) => {
    const s0 = { ...base, ...c, ...(c.data === undefined && shared ? { data: shared } : {}) };
    if (spec.theme !== undefined && c.theme === undefined && !stock) s0.theme = spec.theme;
    let s;
    try {
      s = core().resolve(s0);
      // Subplots: cada panel dice su tipo (la pestaña Tabla y los colores lo miran).
      if (Array.isArray(s.plots)) s.plots = s.plots.map((p) => (p && typeof p === 'object' ? { ...p, type: core().resolve(chartsOf({ ...s, plots: [p] })[0]).type } : p));
    } catch (e) { s = { ...s0, _error: e.message }; }
    return { i: n++, group: gi - 1, spec: s, primary: !!c.primary, raw: c };
  }));
  let charts = all[0];
  // El principal (sólo entre los de arriba): el marcado, o la primera serie de tiempo; va primero.
  let primary = charts.find((c) => c.primary) || charts.find((c) => ['line', 'area'].includes(c.spec.type));
  if (spec.layout === 'grid') primary = null;
  if (primary && spec.order !== 'given') charts = [primary, ...charts.filter((c) => c !== primary)];
  const every = [...charts, ...all.slice(1).flat()];
  // Los valores distintos de unas filas, una vez por data (casi siempre es la misma en todo el tablero).
  const seen = new Map();
  const valuesOf = (data) => {
    if (seen.has(data)) return seen.get(data);
    const out = new Set();
    for (const r of data) if (r && typeof r === 'object') for (const v of Object.values(r)) if (typeof v === 'string' || typeof v === 'number') out.add(v);
    seen.set(data, new Set([...out].map(String)));
    return seen.get(data);
  };
  // Las claves (valores de texto y nombres de series anchas) que un gráfico puede pintar;
  // null si no se pueden saber (sin data en filas).
  const keysOf = (cs) => {
    if (!chartsOf(cs).every((c) => Array.isArray(c.data))) return null;
    const out = new Set(chartsOf(cs).flatMap((c) => c.y ?? []).filter((v) => typeof v === 'string'));
    // En un árbol sólo el primer nivel lleva color propio: el resto lo hereda de su rama.
    const tree = cs.type === 'treemap' || cs.type === 'sunburst' ? entityField(cs) : null;
    if (tree) return new Set(cs.data.map((r) => String(r?.[tree])));
    for (const data of new Set(chartsOf(cs).map((c) => c.data))) for (const v of valuesOf(data)) out.add(v);
    return out;
  };
  // Colores comunes: misma entidad, mismo color en todos los gráficos (de todas las secciones).
  const theme = themeFor(core().resolveDefaults ? core().resolveDefaults({ ...base }) : { ...base });
  // Por campo: cada dimensión (región, canal…) parte del primer color de la
  // paleta, así cinco colores alcanzan para cinco regiones aunque haya canales.
  const byField = new Map();
  const leaves = every.flatMap((c) => chartsOf(c.spec));
  for (const c of leaves) {
    const f = c.stack === 'diverging' ? null : entityField(c); // una escala de respuestas lleva su rampa, no colores de entidad
    if (!f || !Array.isArray(c.data)) continue;
    if (!byField.has(f)) byField.set(f, new Map());
    const tot = byField.get(f);
    const vf = c.value ?? (typeof c.y === 'string' ? c.y : null);
    for (const r of c.data) { const k = r[f]; if (k === undefined || k === null) continue; tot.set(String(k), (tot.get(String(k)) || 0) + (vf && Number.isFinite(num(r[vf])) ? Math.abs(num(r[vf])) : 1)); }
  }
  const colors = {};
  for (const tot of byField.values()) {
    const keys = [...tot.keys()].sort((a, b) => tot.get(b) - tot.get(a));
    for (const [k, col] of colorMap(keys, theme, spec.colors || {})) if (!(k in colors)) colors[k] = col;
  }
  Object.assign(colors, spec.colors || {});
  // Una medida, un color: en sus gráficos sin campo de color y en la tendencia de
  // su KPI. La primera lleva el de la marca; las demás, tonos que no usa ninguna entidad.
  const measures = uniq([...leaves.map(measureOf), ...[...spec.kpis, ...spec.sections.flatMap((s) => s.kpis)].filter((k) => k.trendBy || k.trend).map(measureKey)].filter((m) => m != null));
  const busy = new Set(Object.values(colors)), later = theme.categorical.slice(1);
  const tones = [theme.categorical[0], ...later.filter((c) => !busy.has(c)), ...later.filter((c) => busy.has(c))];
  const measureColors = Object.fromEntries(measures.map((m, i) => [m, spec.colors?.[m] ?? tones[i % tones.length]]));
  const inked = (s) => { const m = measureOf(s); return m === null ? undefined : measureColors[m]; };
  // Fuente común: una vez al pie; se quita de los gráficos que la repiten.
  const source = spec.source;
  // Tarjetas con pestañas Gráfico / Tabla / Fuentes: en el modo artículo, o con `tabs: true`.
  // Una sola plantilla: cada gráfico es una tarjeta con su titular en HTML y las
  // vistas Gráfico / Tabla / Fuentes (`tabs: false` las apaga; `cards: false`
  // vuelve al gráfico suelto de versiones anteriores).
  const tabs = spec.tabs ?? true;
  const cards = spec.cards !== false;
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
    return balancedRows(spans, top ? !!primary : spans[0] >= 8 || !!(list[0] && list[0].primary), list.map((c, k) => isRound(c.spec) && (k === 1 || (top && spec.order !== 'given'))));
  };
  const panels = [];
  let r = 0;
  [charts, ...all.slice(1)].forEach((list, gi) => rowsOf(list, gi === 0).forEach((row) => {
    const medium = mediumSpans(row, list.map((c) => spanFor(c.spec)), gi === 0 && primary ? list.indexOf(primary) : -1);
    row.forEach(({ i, span }, at) => {
      const c = list[i];
      // Un solo destacado va en el acento del tema (plot() lo pinta): el color
      // compartido no lo tapa, salvo que el dashboard lo haya fijado a mano.
      const hl = c.spec.highlight == null ? [] : [].concat(c.spec.highlight);
      const spot = hl.length === 1 && !(spec.colors && spec.colors[hl[0]]) ? String(hl[0]) : null;
      // Sólo los colores de entidades que este gráfico muestra: un color fijado para otra
      // dimensión no le quita tonos de la paleta a sus propias series.
      const present = keysOf(c.spec);
      const own = ownInk(c.spec, colors);
      const common = Object.fromEntries(Object.entries(own ? spec.colors || {} : colors).filter(([k]) => k !== spot && (!present || present.has(k))));
      const s = { ...c.spec, colors: { ...common, ...(c.spec.colors || {}) }, _pinned: { ...(spec.colors || {}), ...(c.spec.colors || {}) } };
      if (Array.isArray(s.plots)) s.plots = s.plots.map((p, k) => { const color = inked(chartsOf({ ...c.spec, plots: [c.spec.plots[k]] })[0] ?? {}); return color ? { ...p, color } : p; });
      else { const color = inked(s); if (color) s.color = color; }
      if (source && s.source === source) delete s.source;
      // Alto común por fila (los que se dimensionan solos, se respetan).
      // Con el título dentro del SVG (`cards: false`), la fila suma lo que mide: no le quita alto al trazado.
      const headed = !cards && row.some(({ i: j }) => list[j].spec.title || list[j].spec.subtitle) ? 64 : 0;
      const rowHeight = s.height === undefined && !AUTO_HEIGHT.has(s.type) && !isFacet(s);
      if (rowHeight) s.height = headed + (span >= 12 ? (story ? 460 : 430) : row.length >= 3 ? 370 : 400);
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
      // Una dona sola en su fila (y, en un artículo, cualquier gráfico angosto) no se estira a todo el ancho.
      const solo = (story || isRound(s)) && row.length === 1 && spanFor(c.spec) < 8 && !c.raw.span && !c.raw.size;
      panels.push({ id: `p${c.i}`, row: r, span, medium: medium[at], section: c.group, ...(solo ? { solo: true } : {}), ...(rowHeight ? { rowHeight } : {}), spec: s, error: c.spec._error || null, ...(cards ? { head, tabs: panelTabs } : {}) });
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
    return { field: o.field, label: o.label ?? fieldLabel(o.field, locale), values: vals.map(String), control: o.control ?? (vals.length <= 6 ? 'buttons' : 'select'), value: o.value ?? o.default ?? null, all: o.all ?? T(locale, 'Todos', 'All') };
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
    // En un tablero automático los titulares ya dicen quién encabeza: no se repite.
    const said = new Set((spec._titleKeys || []).map(String));
    for (const p of panels) {
      if (insights.length >= 4) break;
      if (p.error) continue;
      const it = insightFor(p.spec, locale);
      if (!it || (it.key != null && said.has(String(it.key)))) continue;
      if (it.key != null) said.add(String(it.key));
      insights.push({ text: it.text, panel: p.id });
    }
    if (!cards) insights = insights.map(({ text }) => ({ text }));
    if (spec._auto && insights.length < 2) insights = [];
  }
  const uid = uidOf(JSON.stringify([spec.title ?? '', spec.subtitle ?? '', panels.length, sections.map((s) => s.title)]));
  return {
    title: spec.title ?? '', subtitle: spec.subtitle ?? '', source, updated: spec.updated ?? null, note: spec.note ?? null, kicker: spec.kicker ?? null, auto: spec._auto ?? null,
    locale, base, theme: { mode: theme.mode, surface: theme.surface, ground: stock ? GROUND[stock] : theme.surface, stock: !!stock, ink: theme.ink, lede: theme.lede, muted: theme.muted, grid: theme.grid, axis: theme.axis, tint: theme.tint, accent: theme.categorical[0], good: theme.status.good, bad: theme.status.critical, font: theme.font?.family, fontImport: theme.font?.import },
    kpis, data: shared, panels, filters, colors, measureColors,
    ...(story || cards || insights.length ? { story, cards, uid, intro, sections, insights, insightsAuto: auto && insights.length > 0 } : {}),
  };
}

// ── Marcado (HTML) ─────────────────────────────────────────────────────────
// Una sola plantilla, la misma para un tablero y para un artículo:
//   banda azul (antetítulo, titular con el hallazgo, bajada, fuente)
//   → KPIs en tarjetas que montan la banda → intro → lo principal → filtros
//   → tarjetas en filas de 12 → secciones numeradas → pie con fuentes.
// Escala de espacios 4·8·12·16·24·32·48; radios de 14 px; Geist y Geist Mono.
export const DASH_CSS = `
.pa-dash{--g:16px;--r:14px;--lift:0px;color:var(--d-ink);background:var(--d-ground);font-family:var(--d-font);font-variant-numeric:lining-nums tabular-nums;-webkit-font-smoothing:antialiased;min-height:100%}
.pa-dash.pa-lift{--lift:56px}
.pa-dash *{box-sizing:border-box}
.pa-wrap{max-width:1280px;margin:0 auto;padding-left:clamp(16px,3vw,40px);padding-right:clamp(16px,3vw,40px)}
.pa-hero{position:relative;overflow:hidden;background:var(--d-band);color:var(--d-band-ink)}
.pa-hero .pa-wrap{position:relative;padding-top:clamp(28px,4vw,48px);padding-bottom:calc(clamp(28px,3.4vw,40px) + var(--lift))}
.pa-facets{position:absolute;right:0;top:0;height:100%;width:min(52%,640px);color:var(--d-band-ink);pointer-events:none}
.pa-eyebrow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:0 0 16px;font:500 11.5px/16px 'Geist Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--d-band-lede)}
.pa-eyebrow svg{width:14px;height:14px;flex:none}
.pa-eyebrow span+span::before{content:'';display:inline-block;width:3px;height:3px;border-radius:50%;background:currentColor;margin:0 14px 2px 0;opacity:.7;vertical-align:middle}
.pa-dash h1{font-size:clamp(28px,3.8vw,48px);line-height:1.06;letter-spacing:-.035em;font-weight:600;margin:0;max-width:26ch;text-wrap:balance}
.pa-dsub{color:var(--d-band-lede);font-size:clamp(15px,1.4vw,18px);line-height:1.45;margin:14px 0 0;max-width:64ch}
.pa-byline{color:var(--d-band-lede);font-size:12.5px;line-height:1.45;margin:16px 0 0;max-width:90ch;opacity:.9}
.pa-body{padding-bottom:48px}
.pa-kslot[data-k=top]{position:relative;margin-top:calc(-1 * var(--lift))}
.pa-kpis{display:grid;grid-template-columns:repeat(var(--n,4),minmax(0,1fr));gap:var(--g);margin:0}
.pa-kpi{min-width:0;padding:16px 18px 14px;background:var(--d-card);border:1px solid var(--d-line);border-radius:var(--r);box-shadow:var(--d-shadow);display:flex;flex-direction:column}
.pa-kpi .l{font-size:13px;line-height:1.3;color:var(--d-lede);margin:0}
.pa-kpi .v{font-size:clamp(26px,2.5vw,34px);font-weight:600;letter-spacing:-.03em;line-height:1.1;margin:8px 0 6px;white-space:nowrap}
.pa-kpi .d{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:12.5px;margin:0}
.pa-kpi .d small{color:var(--d-muted);font-size:12px}
.pa-pill{display:inline-flex;align-items:center;gap:3px;font-weight:600;padding:2px 8px;border-radius:999px;color:var(--c);background:color-mix(in srgb,var(--c) 12%,transparent)}
.pa-kpi svg{display:block;width:100%;height:30px;margin-top:auto;padding-top:10px;overflow:visible}
.pa-dash .pa-dfilters{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:center;padding:12px 0;margin-top:24px;position:sticky;top:0;z-index:5;background:var(--d-ground);border-bottom:1px solid var(--d-line)}
.pa-dfilter{display:flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:13px}
.pa-dfilter>span{font:500 11px/16px 'Geist Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--d-muted);margin-right:6px}
.pa-dfilter button{font:inherit;font-size:13px;color:var(--d-lede);background:var(--d-card);border:1px solid var(--d-line);border-radius:999px;padding:4px 12px;cursor:pointer}
.pa-dfilter button:hover{color:var(--d-ink);border-color:var(--d-axis)}
.pa-dfilter button[aria-pressed=true]{color:var(--d-ground);background:var(--d-ink);border-color:var(--d-ink);font-weight:500}
.pa-dfilter select{font:inherit;font-size:13px;color:var(--d-ink);background:var(--d-card);border:1px solid var(--d-line);border-radius:999px;padding:5px 12px}
.pa-dfilter button:focus-visible,.pa-dfilter select:focus-visible{outline:2px solid var(--d-accent);outline-offset:2px}
.pa-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:var(--g);margin-top:var(--g)}
.pa-panel{grid-column:span var(--s);min-width:0;display:flex}
.pa-panel>*{flex:1 1 auto;min-width:0}
.pa-panel figure{margin:0}
.pa-panel figure svg{width:100%;height:auto;display:block}
.pa-panel .pa-err{font-size:13px;color:var(--d-bad);padding:12px 0}
.pa-dfoot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:16px 32px;font-size:12.5px;line-height:1.5;color:var(--d-muted);margin-top:48px;padding-top:16px;border-top:1px solid var(--d-line)}
.pa-dfoot h2{font:500 11px/16px 'Geist Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--d-lede);margin:0 0 6px}
.pa-dfoot ul{margin:0;padding:0;list-style:none;max-width:90ch}
.pa-made{display:inline-flex;align-items:center;gap:6px;margin:0;white-space:nowrap}
.pa-made svg{width:12px;height:12px}
@media (max-width:1000px){.pa-panel{grid-column:span var(--m,var(--s))}.pa-kpis[data-n='4'],.pa-kpis[data-n='5']{grid-template-columns:repeat(2,minmax(0,1fr))}.pa-kpis[data-n='5'] .pa-kpi:first-child{grid-column:1/-1}}
@media (max-width:700px){.pa-dash.pa-lift{--lift:40px}.pa-grid{grid-template-columns:minmax(0,1fr)}.pa-panel{grid-column:auto}.pa-kpis,.pa-kpis[data-n]{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.pa-kpis[data-n='1'] .pa-kpi,.pa-kpis[data-n='3'] .pa-kpi:first-child,.pa-kpis[data-n='5'] .pa-kpi:first-child{grid-column:1/-1}.pa-kpi{padding:12px 14px}.pa-kpi .v{font-size:24px}.pa-facets{width:90%;opacity:.6}.pa-eyebrow span+span::before{display:none}.pa-dash .pa-dfilters{position:static}}
@media print{.pa-dash{background:#fff}.pa-hero{-webkit-print-color-adjust:exact;print-color-adjust:exact}.pa-dash .pa-dfilters{display:none}.pa-panel,.pa-kpi{break-inside:avoid}.pa-kpi,.pa-card{box-shadow:none}}
${STORY_CSS}`;

const cssVars = (t) => {
  const dark = t.mode === 'dark';
  const band = !t.stock ? t.ink : dark ? '#041A3D' : t.ink;
  const bandInk = !t.stock ? t.surface : dark ? t.ink : t.ground;
  const vars = {
    ground: t.ground || t.surface, card: t.surface, ink: t.ink, lede: t.lede, muted: t.muted, grid: t.grid, axis: t.axis, tint: dark ? t.ground || t.tint : t.tint,
    accent: t.accent, good: t.good, bad: t.bad, line: t.grid, band, 'band-ink': bandInk,
    'band-lede': `color-mix(in srgb,${bandInk} 74%,${band})`,
    shadow: dark ? '0 12px 28px -20px rgba(0,0,0,.7)' : '0 1px 2px rgba(8,41,89,.05),0 12px 28px -20px rgba(8,41,89,.4)',
    font: (t.font || 'system-ui').replace(/"/g, "'"),
  };
  return Object.entries(vars).map(([k, v]) => `--d-${k}:${v}`).join(';') + `;--d-surface:${t.surface}`;
};

// La marca: facetas planas (bajo poligonal de Alpaca), sin contornos ni degradados.
const MARK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1 15 13H8z" fill="currentColor"/><path d="M8 1v12H1z" fill="currentColor" opacity=".55"/><path d="M1 13h14l-7 2z" fill="currentColor" opacity=".3"/></svg>';
const FACETS = '<svg class="pa-facets" viewBox="0 0 640 320" preserveAspectRatio="xMaxYMin slice" aria-hidden="true">'
  + [['640,0 470,0 600,120', .07], ['470,0 600,120 380,150', .045], ['600,120 640,0 640,210', .1], ['380,150 600,120 520,320', .06], ['600,120 640,210 520,320', .035], ['640,210 640,320 520,320', .08], ['470,0 380,150 300,0', .03], ['380,150 520,320 330,320', .025]]
    .map(([pts, o]) => `<polygon points="${pts}" fill="currentColor" opacity="${o}"/>`).join('') + '</svg>';

/** HTML del dashboard. `svgs` (opcional) trae los gráficos ya dibujados (servidor). */
export function dashboardMarkup(plan, svgs = {}) {
  const { locale } = plan;
  const w = storyWords(locale);
  const on = plan.filters.map((f) => f.value);
  const filters = plan.filters.map((f, i) => {
    const opts = f.control === 'buttons'
      ? [`<button type="button" data-f="${i}" data-v="" aria-pressed="${f.value === null}">${esc(f.all)}</button>`, ...f.values.map((v) => `<button type="button" data-f="${i}" data-v="${esc(v)}" aria-pressed="${String(f.value) === v}">${esc(v)}</button>`)].join('')
      : `<select data-f="${i}" aria-label="${esc(f.label)}"><option value="">${esc(f.all)}</option>${f.values.map((v) => `<option value="${esc(v)}"${String(f.value) === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
    return `<div class="pa-dfilter" role="group" aria-label="${esc(f.label)}"><span>${esc(f.label)}</span>${opts}</div>`;
  }).join('');
  const nav = filters ? `<nav class="pa-dfilters" aria-label="${T(locale, 'Filtros', 'Filters')}">${filters}</nav>` : '';
  const panelHtml = (p) => `<section class="pa-panel${p.solo ? ' pa-solo' : ''}" style="--s:${p.span}${p.medium && p.medium !== p.span ? `;--m:${p.medium}` : ''}" aria-label="${esc((p.head && p.head.title) || p.spec.title || p.spec.ariaLabel || p.spec.type)}">${plan.cards ? cardMarkup(p, plan, svgs[p.id]) : p.error ? `<p class="pa-err">${esc(p.error)}</p>` : `<figure class="pa" data-panel="${p.id}">${svgs[p.id] || ''}</figure>`}</section>`;
  const grid = (ps) => (ps.length ? `<div class="pa-grid">${ps.map(panelHtml).join('')}</div>` : '');
  const slot = (key, kpis) => (kpis && kpis.length ? `<div class="pa-kslot" data-k="${key}">${kpiMarkup(plan, plan.data && rowsOf(plan, on), kpis, (skip) => rowsOf(plan, on, skip))}</div>` : '');
  const prose = (ps, cls = '') => (ps && ps.length ? `<div class="pa-prose${cls}">${ps.map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : '');
  const nCharts = `${plan.panels.length} ${T(locale, plan.panels.length === 1 ? 'gráfico' : 'gráficos', plan.panels.length === 1 ? 'chart' : 'charts')}`;
  const story = !!plan.story;
  const kicker = plan.kicker ?? (story ? T(locale, 'Informe', 'Report') : T(locale, 'Tablero', 'Dashboard'));
  const eyebrow = [kicker, plan.updated ? `${w.updated} ${plan.updated}` : '', nCharts].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
  const top = plan.panels.filter((p) => !(p.section >= 0));
  const secs = (plan.sections || []).map((s, k) => {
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
    ? `<div><h2>${esc(w.sourcesNotes)}</h2><ul>${srcs.map((x) => `<li>${esc(w.source)}: ${esc(x)}</li>`).join('')}${notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    : '<div></div>';
  const hasKpis = plan.kpis && plan.kpis.length;
  return `<div class="pa-dash${story ? ' pa-story' : ''}${plan.cards ? ' pa-dcards' : ''}${hasKpis ? ' pa-lift' : ''}" style="${cssVars(plan.theme)}">
<header class="pa-hero">${FACETS}<div class="pa-wrap"><p class="pa-eyebrow">${MARK}${eyebrow}</p>${plan.title ? `<h1>${esc(plan.title)}</h1>` : ''}${plan.subtitle ? `<p class="pa-dsub">${esc(plan.subtitle)}</p>` : ''}${plan.source ? `<p class="pa-byline">${esc(w.source)}: ${esc(plan.source)}</p>` : ''}</div></header>
<div class="pa-wrap pa-body">
${hasKpis ? slot('top', plan.kpis) : '<div class="pa-kslot" data-k="top"></div>'}
${prose(plan.intro, ' pa-intro')}
${plan.insights && plan.insights.length ? insightsMarkup(plan) : ''}
${nav}
${grid(top)}
${secs}
<footer class="pa-dfoot">${foot}<p class="pa-made">${MARK}alpaca-chart</p></footer>
</div>
</div>`;
}

/** Navegador: dibuja un dashboard dentro de un elemento. */
export function renderDashboard(target, spec) {
  const host = typeof target === 'string' ? document.querySelector(target) : target;
  if (!host) throw new PlotError(T(spec?.locale, 'No encontré el elemento destino.', 'Target element not found.'), 'renderDashboard("#tablero", spec)');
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
  // KPIs calculados: lo que dejaría la tarjeta en «—» o con otra cifra.
  const kRows = Array.isArray(spec.data) ? ensureData(spec) : null;
  for (const k of [...(spec.kpis || []), ...spec.sections.flatMap((s) => s.kpis)]) {
    if (!k || typeof k !== 'object' || k.value !== undefined || k.display !== undefined) continue;
    const tag = `KPI${k.label ? ` «${String(k.label).slice(0, 40)}»` : ''}: `, agg = k.agg ?? k.aggregate;
    const warnK = (code, message, fix) => warnings.push({ code, message: tag + message, fix });
    if (agg !== undefined && agg !== 'distinct' && agg !== 'ratio') try { aggregateName(agg, locale); } catch (e) { warnK('kpi-agg', L(`\`agg: "${agg}"\` no es un resumen conocido.`, `\`agg: "${agg}"\` is not a known summary.`), e.hint); }
    if (agg === 'ratio' && !k.over) warnK('kpi-ratio', L('`agg: "ratio"` necesita `over`, el campo que divide.', '`agg: "ratio"` needs `over`, the field to divide by.'), 'over: "…"');
    if (kRows) for (const f of [k.field, k.over, k.compare?.field, k.trendBy]) if (typeof f === 'string' && !kRows.some((r) => hasField(r, f))) warnK('kpi-field', L(`el campo "${f}" no existe en los datos.`, `the field "${f}" is not in the data.`), L('Usa un campo de `data`.', 'Use a field of `data`.'));
    if (k.compare && (blank(k.compare.current) || blank(k.compare.previous))) warnK('kpi-compare', L('`compare` necesita `field`, `current` y `previous`.', '`compare` needs `field`, `current` and `previous`.'), 'compare: { field: "year", current: 2025, previous: 2024 }');
  }
  for (const f of [].concat(spec.filters || [])) {
    const field = typeof f === 'string' ? f : f.field;
    const has = [spec.data, ...charts.map((c) => c.data)].some((d) => Array.isArray(d) && d.some((r) => hasField(r, field)));
    if (!has) warnings.push({ code: 'dash-filter-field', message: L(`El filtro "${field}" no existe en los datos de ningún gráfico.`, `The filter "${field}" is not in any chart's data.`), fix: L('Usa un campo de `data`.', 'Use a field of `data`.') });
    else if (typeof f === 'object' && !blank(f.value) && ![spec.data, ...charts.map((c) => c.data)].some((d) => Array.isArray(d) && d.some((r) => String(r?.[field]) === String(f.value)))) warnings.push({ code: 'dash-filter-value', message: L(`El filtro "${field}" parte en "${f.value}", que no está en los datos: el tablero sale vacío.`, `The filter "${field}" starts at "${f.value}", which is not in the data: the dashboard comes out empty.`), fix: L('Usa un valor de ese campo, o quita `value`.', 'Use a value of that field, or drop `value`.') });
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
    panels: plan.panels.map((q) => {
      const p = q.spec && !q.error ? { ...q, spec: core().portable(q.spec) } : q;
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
export const dashboard = (spec) => pageOf(planDashboard(spec));

function pageOf(plan) {
  const svgs = {}, lds = [];
  const canLoad = !!core().bundleSource?.();
  for (const p of plan.panels) if (!p.error) {
    // Un mapa por URL se descarga en el navegador: hasta entonces, el loader.
    if (canLoad && isGeoUrl(p.spec.geo)) { svgs[p.id] = loader({ locale: plan.locale }); continue; }
    try {
      const seen = filterSpec(p.spec, plan, plan.filters.map((f) => f.value), plan.locale);
      const svg = core().plot({ ...seen, subtitle: plan.cards ? p.spec.subtitle : seen.subtitle, width: p.solo ? 800 : p.span >= 12 ? 1200 : p.span >= 8 ? 800 : p.span >= 6 ? 600 : 400 });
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
<style>:root{color-scheme:${plan.theme.mode === 'dark' ? 'dark' : 'light'}}body{margin:0;background:${plan.theme.ground || plan.theme.surface}}${DASH_CSS}</style>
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
  // Errores de un gráfico: el resto del tablero se dibuja igual y ese panel dice qué le falta.
  if (rep.errors.some((e) => e.chart === undefined)) return { ...rep, html: null, plan: null };
  try {
    const plan = planDashboard(spec), html = pageOf(plan);
    // Un gráfico que no se pudo dibujar deja su aviso en la página, y aquí el error.
    const told = new Set(rep.errors.map((e) => e.chart));
    const failed = plan.panels.filter((p) => p.error && !told.has(+p.id.slice(1))).map((p) => {
      const i = +p.id.slice(1), t = p.head?.title ?? p.spec.title;
      return { code: 'render', chart: i, message: `${T(plan.locale, 'Gráfico', 'Chart')} ${i + 1}${t ? ` («${String(t).slice(0, 40)}»)` : ''}: ${String(p.error).split('\n')[0]}`, fix: T(plan.locale, 'Prueba ese gráfico solo con safePlot(spec) y corrige sus campos.', 'Try that chart alone with safePlot(spec) and fix its fields.') };
    });
    return { ...rep, ok: rep.ok && !failed.length, errors: [...rep.errors, ...failed], html, plan };
  }
  catch (e) { return { ...rep, ok: false, html: null, plan: null, errors: [...rep.errors, { code: 'render', message: e.message.split('\n')[0], fix: e.hint || 'Revisa `charts`, `kpis` y `data` del dashboard.' }] }; }
}
