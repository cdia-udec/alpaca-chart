// Dashboards en el navegador: lo que corre en la página de dashboard().
// Filtros que vuelven a dibujar cada gráfico, KPIs que se recalculan, la tabla
// de datos de cada tarjeta (pestaña Tabla y descarga CSV) y las descargas.
// El plan (orden, anchos, colores comunes), el marcado y la revisión viven en
// src/dashboard-node.js; los hallazgos y las tarjetas, en src/dashboard-story.js.
import { num, uniq, aggregate, aggregateName, blank, humanize, ordinalOrder, toRows, push } from './data.js';
import { makeFormat, formatNumber, percentScale, statFormat } from './format.js';
import { esc } from './svg.js';
import { aggregateOf, shownSpec, timeValues } from './base.js';
import { render, mergeView, withView } from './runtime.js';
import { esEn as T, langOf } from './i18n.js';
import { csvQuote, chartsOf } from './meta.js';

export const hasField = (r, f) => r !== null && typeof r === 'object' && Object.hasOwn(r, f); // hasOwn: "constructor" o "toString" no son campos

// ── Palabras ───────────────────────────────────────────────────────────────
const W = {
  es: { chart: 'Gráfico', table: 'Tabla', sources: 'Fuentes', source: 'Fuente', note: 'Nota', about: 'Sobre estos datos', data: 'Datos', updated: 'Actualizado', fields: 'campos', rows: 'filas', firstRows: (n, t) => `Primeras ${n} de ${t} filas; el CSV trae todas.`, keyInsights: 'Lo principal', keyInsight: 'Lo principal', auto: 'Calculado a partir de los datos de cada gráfico, sin filtros.', download: 'Descargar', views: 'Vistas del gráfico', sourcesNotes: 'Fuentes y notas', total: 'del total', noData: 'Sin datos para mostrar.', seeChart: 'Ver gráfico', series: 'series', pts: 'pts', noChange: 'sin cambio' },
  en: { chart: 'Chart', table: 'Table', sources: 'Sources', source: 'Source', note: 'Note', about: 'About this data', data: 'Data', updated: 'Updated', fields: 'fields', rows: 'rows', firstRows: (n, t) => `First ${n} of ${t} rows; the CSV has them all.`, keyInsights: 'Key insights', keyInsight: 'Key insight', auto: 'Computed from the data in each chart, without filters.', download: 'Download', views: 'Chart views', sourcesNotes: 'Sources and notes', total: 'of the total', noData: 'No data to show.', seeChart: 'See chart', series: 'series', pts: 'pts', noChange: 'no change' },
  pt: { chart: 'Gráfico', table: 'Tabela', sources: 'Fontes', source: 'Fonte', note: 'Nota', about: 'Sobre estes dados', data: 'Dados', updated: 'Atualizado', fields: 'campos', rows: 'linhas', firstRows: (n, t) => `Primeiras ${n} de ${t} linhas; o CSV traz todas.`, keyInsights: 'O principal', keyInsight: 'O principal', auto: 'Calculado a partir dos dados de cada gráfico, sem filtros.', download: 'Baixar', views: 'Vistas do gráfico', sourcesNotes: 'Fontes e notas', total: 'do total', noData: 'Sem dados para mostrar.', seeChart: 'Ver gráfico', series: 'séries', pts: 'p.p.', noChange: 'sem mudança' },
  fr: { chart: 'Graphique', table: 'Tableau', sources: 'Sources', source: 'Source', note: 'Note', about: 'À propos de ces données', data: 'Données', updated: 'Mis à jour', fields: 'champs', rows: 'lignes', firstRows: (n, t) => `Les ${n} premières lignes sur ${t} ; le CSV les contient toutes.`, keyInsights: 'L’essentiel', keyInsight: 'L’essentiel', auto: 'Calculé à partir des données de chaque graphique, sans filtres.', download: 'Télécharger', views: 'Vues du graphique', sourcesNotes: 'Sources et notes', total: 'du total', noData: 'Aucune donnée à afficher.', seeChart: 'Voir le graphique', series: 'séries', pts: 'pts', noChange: 'inchangé' },
  de: { chart: 'Diagramm', table: 'Tabelle', sources: 'Quellen', source: 'Quelle', note: 'Hinweis', about: 'Über diese Daten', data: 'Daten', updated: 'Aktualisiert', fields: 'Felder', rows: 'Zeilen', firstRows: (n, t) => `Erste ${n} von ${t} Zeilen; die CSV enthält alle.`, keyInsights: 'Das Wichtigste', keyInsight: 'Das Wichtigste', auto: 'Aus den Daten jedes Diagramms berechnet, ohne Filter.', download: 'Herunterladen', views: 'Ansichten des Diagramms', sourcesNotes: 'Quellen und Hinweise', total: 'des Gesamtwerts', noData: 'Keine Daten.', seeChart: 'Zum Diagramm', series: 'Reihen', pts: 'Pp.', noChange: 'unverändert' },
};
export const storyWords = (locale) => W[langOf(locale)];

// ── Tabla de datos de un gráfico ───────────────────────────────────────────
// Campos que identifican filas (dimensiones) y los que se miden.
const DIMS = ['x', 'series', 'hue', 'label', 'key', 'row', 'axis', 'task', 'group', 'age', 'sex', 'from', 'to', 'text', 'facet', 'col'];
const MEASURES = ['y', 'value', 'size', 'start', 'end', 'progress'];
// Tipos que agregan filas repetidas (suman por categoría), como el gráfico.
const AGG_TYPES = new Set(['bar', 'line', 'area', 'donut', 'pie', 'treemap', 'sunburst', 'choropleth', 'symbolmap', 'heatmap', 'dumbbell', 'bump', 'slope', 'waffle', 'radar', 'pyramid', 'alluvial', 'ribbon', 'sankey', 'chord', 'count', 'countplot']);
// Tipos que ya son una tabla o no tienen filas que mostrar.
export const NO_TABLE = new Set(['table', 'kpi', 'flowchart', 'spark', 'rail', 'wordcloud']);
export const AGGS = new Set(['sum', 'mean', 'avg', 'median', 'min', 'max', 'count', 'first', 'last']);
const MAX_ROWS = 400;

/**
 * Las tablas de un gráfico: una o, en `subplots`, una por panel; los paneles que
 * miden cosas distintas sobre las mismas filas (mismas dimensiones) van juntos.
 */
export function tablesOf(spec) {
  const out = [];
  for (const c of chartsOf(spec)) {
    const t = tableOf(c);
    if (!t) continue;
    const dims = t.columns.filter((k) => !k.numeric).map((k) => k.field).join('\u0001');
    const twin = out.find((o) => o.data === c.data && o.dims === dims && o.rows.length === t.rows.length && dims && t.rows.every((r, i) => t.columns.every((k) => k.numeric || r[k.field] === o.rows[i][k.field])));
    if (!twin) { out.push({ ...t, data: c.data, dims, spec: c, title: c.title ?? null, specs: new Map(t.columns.map((k) => [k.field, c])) }); continue; }
    const add = t.columns.filter((k) => !twin.specs.has(k.field));
    twin.columns = [...twin.columns, ...add];
    for (const k of add) twin.specs.set(k.field, c);
    twin.rows = twin.rows.map((r, i) => ({ ...t.rows[i], ...r }));
    twin.title = null;
  }
  return out;
}

/** Columnas y filas de los datos que muestra un gráfico (agregadas como él si hay repetidas). */
export function tableOf(spec) {
  if (spec && Array.isArray(spec.data) && spec.data.length && (spec.time || spec.exclude)) spec = shownSpec(spec);
  const data = Array.isArray(spec && spec.data) ? spec.data.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) : null;
  if (!data || !data.length || NO_TABLE.has(spec.type)) return null;
  const has = (f) => typeof f === 'string' && data.some((r) => Object.hasOwn(r, f));
  const dims = [], meas = [];
  const add = (list, f) => { if (has(f) && !dims.includes(f) && !meas.includes(f)) list.push(f); };
  for (const f of [].concat(spec.path ?? [])) add(dims, f);
  for (const k of DIMS) add(dims, spec[k]);
  for (const k of MEASURES) for (const f of [].concat(spec[k] ?? [])) add(meas, f);
  if (!dims.length && !meas.length) return null;
  // Una medida de texto (fechas de inicio y fin, etiquetas) no se suma: pasa a dimensión.
  for (const f of [...meas]) if (!data.some((r) => Number.isFinite(num(r[f])))) { meas.splice(meas.indexOf(f), 1); dims.push(f); }
  const count = !meas.length && (spec.type === 'count' || spec.type === 'countplot' || AGG_TYPES.has(spec.type));
  let rows;
  const dup = dims.length && new Set(data.map((r) => dims.map((d) => String(r[d])).join('\u0001'))).size < data.length;
  if (AGG_TYPES.has(spec.type) && dims.length && (dup || count)) {
    const how = AGGS.has(aggregateOf(spec)) ? aggregateOf(spec) : 'sum';
    const groups = new Map();
    for (const r of data) {
      const k = dims.map((d) => String(r[d])).join('\u0001');
      if (!groups.has(k)) groups.set(k, { r, list: [] });
      groups.get(k).list.push(r);
    }
    rows = [...groups.values()].map(({ r, list }) => {
      const o = {};
      for (const d of dims) o[d] = r[d];
      if (count) o.__n = list.length;
      for (const m of meas) o[m] = how === 'median' ? median(list.map((x) => num(x[m]))) : aggregate(list.map((x) => num(x[m])), how);
      return o;
    });
  } else rows = data.map((r) => { const o = {}; for (const f of [...dims, ...meas]) o[f] = r[f]; return o; });
  const fields = [...dims, ...(count ? ['__n'] : []), ...meas];
  const label = (f) => (f === '__n' ? 'n' : spec.labels && spec.labels[f] ? String(spec.labels[f]) : humanize(f));
  const numeric = (f) => f === '__n' || meas.includes(f);
  return { columns: fields.map((f) => ({ field: f, label: label(f), numeric: numeric(f) })), rows };
}
const median = (vs) => { const v = vs.filter(Number.isFinite).sort((a, b) => a - b); if (!v.length) return NaN; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };

/** Formato de una columna numérica: el del gráfico para su medida; cifras completas para el resto. */
function cellFormat(spec, col, rows, locale) {
  const vals = rows.map((r) => num(r[col.field])).filter(Number.isFinite);
  const f = spec.format;
  const own = [].concat(spec.y ?? [], spec.value ?? []).includes(col.field);
  // En una tabla se buscan valores exactos: "21K" se escribe completo.
  if (own && f && f !== 'compact' && !(typeof f === 'object' && f.type === 'compact')) return makeFormat(f, locale, vals);
  const dec = vals.every(Number.isInteger) ? 0 : Math.max(...vals.map((v) => Math.abs(v))) >= 100 ? 1 : 2;
  return (v) => formatNumber(v, dec, locale, true);
}

/** HTML de la pestaña Tabla. */
export function tableMarkup(spec, locale) {
  const w = storyWords(locale);
  const list = tablesOf(spec).filter((t) => t.rows.length);
  if (!list.length) return `<p class="pa-tnote">${esc(w.noData)}</p>`;
  return list.map((t) => {
    const fmts = t.columns.map((c) => (c.numeric ? cellFormat(t.specs.get(c.field), c, t.rows, locale) : null));
    const shown = t.rows.slice(0, MAX_ROWS);
    const head = t.columns.map((c) => `<th scope="col"${c.numeric ? ' class="n"' : ''}>${esc(c.label)}</th>`).join('');
    const body = shown.map((r) => `<tr>${t.columns.map((c, i) => {
      const v = r[c.field];
      if (c.numeric) { const n = num(v); return `<td class="n">${Number.isFinite(n) ? esc(fmts[i](n)) : ''}</td>`; }
      return i === 0 ? `<th scope="row">${esc(v ?? '')}</th>` : `<td>${esc(v ?? '')}</td>`;
    }).join('')}</tr>`).join('');
    const more = t.rows.length > shown.length ? `<p class="pa-tnote">${esc(w.firstRows(shown.length, t.rows.length))}</p>` : '';
    return `<table>${list.length > 1 && t.title ? `<caption>${esc(t.title)}</caption>` : ''}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${more}`;
  }).join('');
}

/** CSV del gráfico, con todas las filas (varias tablas, una bajo otra, con su nombre). */
export function csvOf(spec) {
  const list = tablesOf(spec);
  // Un texto que Excel leería como fórmula va con un apóstrofo; un número negativo, no.
  const q = (v) => { const s = v === null || v === undefined ? '' : String(v); return csvQuote(/^[=+\-@\t\r]/.test(s) && !Number.isFinite(+s) ? `'${s}` : s); };
  return list.map((t) => [...(list.length > 1 && t.title ? [q(t.title)] : []), t.columns.map((c) => q(c.label)).join(','), ...t.rows.map((r) => t.columns.map((c) => q(r[c.field])).join(','))].join('\n')).join('\n\n');
}

/** Valores de un KPI calculado: { field, agg } sobre las filas. */
export function computeKpi(def, rows) {
  if (def.value !== undefined) return num(def.value);
  const v = rawKpi(def, rows);
  return Number.isFinite(v) && def.scale ? v * def.scale : v;
}
function rawKpi(def, rows) {
  const how = def.agg ?? def.aggregate ?? (def.field ? 'sum' : 'count');
  let agg = how;
  if (how !== 'distinct' && how !== 'ratio') try { agg = aggregateName(how); } catch { return NaN; } // desconocido: «—» y un aviso de lint, nunca otra cifra
  if (agg === 'count') return rows.length;
  if (agg === 'distinct') return uniq(rows.map((r) => r[def.field]).filter((v) => !blank(v))).length;
  const vals = rows.map((r) => num(r[def.field])).filter(Number.isFinite);
  if (agg === 'ratio') {
    if (!def.over) return NaN;
    const a = vals.reduce((x, y) => x + y, 0);
    const b = rows.map((r) => num(r[def.over])).filter(Number.isFinite).reduce((x, y) => x + y, 0);
    return b ? a / b : NaN;
  }
  return vals.length ? aggregate(vals, agg) : NaN;
}

/** La medida de un KPI (o de un gráfico de una sola medida): su campo, o el conteo de filas. */
export const measureKey = (k) => (typeof k.field === 'string' ? k.field : k.value === undefined ? '#' : undefined);

/** KPIs en HTML: etiqueta, cifra, variación con flecha y texto, tendencia. */
export function kpiMarkup(plan, rows, list = plan.kpis, rowsFor = null) {
  if (!list || !list.length) return '';
  const { locale } = plan;
  const cells = list.map((k) => {
    // `compare: { field, current, previous }`: el valor del periodo actual y su variación frente al anterior.
    const cmp = k.compare && k.value === undefined ? k.compare : null;
    // El filtro del mismo campo que compara no lo vacía: "Envíos de junio" sigue siendo junio.
    const inPeriod = (p) => ((cmp && rowsFor ? rowsFor(cmp.field) : rows) || []).filter((r) => String(r[cmp.field]) === String(p));
    const v = cmp ? computeKpi(k, inPeriod(cmp.current)) : computeKpi(k, rows || []);
    // `deltaFormat: "points"`: una tasa cambia en puntos (0,23 → 0,234 = +0,4 pts), no en %.
    const points = k.deltaFormat === 'points';
    if (cmp && k.delta === undefined && !blank(cmp.previous)) { const pv = computeKpi(k, inPeriod(cmp.previous)); k = { ...k, delta: !Number.isFinite(pv) ? undefined : k.deltaFormat != null && k.deltaFormat !== 'percent' ? v - pv : pv ? (v - pv) / Math.abs(pv) : undefined, period: k.period ?? `vs ${cmp.previous}` }; }
    // `trendBy: "mes"`: minigráfico calculado (mismo agregado por periodo).
    if (k.trendBy && !k.trend && rows && rows.length) {
      const by = new Map();
      // Si la tendencia va por el mismo campo que la comparación (año contra año), usa todos los periodos.
      for (const r of cmp && cmp.field !== k.trendBy ? inPeriod(cmp.current) : rows) { const key = r[k.trendBy]; push(by, key, r); }
      // Periodos numéricos (1…12) se ordenan como números; el resto, como texto (fechas ISO).
      const allNum = [...by.keys()].every((x) => Number.isFinite(num(x)));
      const ks = (!allNum && ordinalOrder([...by.keys()])) || [...by.keys()].sort((x, y) => (allNum ? num(x) - num(y) : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0));
      let tr = ks.map((x) => computeKpi(k, by.get(x)));
      // `cumulative: true`: el acumulado (el total del periodo entero se ve crecer).
      if (k.cumulative) { let acc = 0; tr = tr.map((x) => (acc += Number.isFinite(x) ? x : 0)); }
      k = { ...k, trend: tr };
    }
    // La tendencia lleva el color de su medida, el mismo de sus gráficos.
    const hue = plan.measureColors?.[measureKey(k)] ?? 'var(--d-accent)';
    // Fracción o puntos: lo dicen todos los valores del campo, no esta cifra sola. Una razón es siempre fracción.
    const field = k.value === undefined && k.field ? (plan.data || rows || []).map((r) => num(r[k.field])).filter(Number.isFinite).map((x) => x * (k.scale || 1)) : [];
    const scaleOf = (k.agg ?? k.aggregate) === 'ratio' ? [1] : field.length ? field : [v];
    const fmt = statFormat(k.format, locale, k.format === 'percent' || k.format?.type === 'percent' ? scaleOf : [v]);
    const shown = k.display ?? (Number.isFinite(v) ? fmt(v) : '—');
    let d = '';
    const given = !blank(k.delta), prev = num(k.previous), abs = k.deltaFormat != null && k.deltaFormat !== 'percent';
    let delta = given ? num(k.delta) : abs ? v - prev : prev ? (v - prev) / Math.abs(prev) : NaN;
    // deltaFormat distinto de "percent": la variación es absoluta (+46 escaños, +2,7 puntos),
    // en el formato del KPI ("number") o en el que se indique.
    const absolute = abs && !points;
    if (Number.isFinite(delta)) {
      if (!absolute && !points && given && !cmp && (Math.abs(delta) > 1.5 || /%\s*$/.test(String(k.delta)))) delta /= 100;
      // Puntos: en la escala de la cifra (una fracción se lleva a puntos porcentuales).
      const ptsScale = points && Number.isFinite(v) ? percentScale(scaleOf) : 1;
      // Una variación que se redondea a 0 se dice "sin cambio" (sin flecha verde engañosa).
      const flat = points ? Math.abs(delta * ptsScale) < 0.05 : absolute ? delta === 0 : Math.abs(delta) < (Math.abs(delta) < 0.1 ? 0.0005 : 0.005), up = delta > 0 && !flat, good = flat ? null : up === ((k.good ?? 'up') === 'up');
      const c = good === null ? 'var(--d-lede)' : good ? 'var(--d-good)' : 'var(--d-bad)';
      const dfmt = absolute ? makeFormat(k.deltaFormat === 'number' ? k.format : k.deltaFormat, locale, [Math.abs(delta)]) : null;
      const dstr = points ? `${formatNumber(Math.abs(delta) * ptsScale, 1, locale, true)} ${storyWords(locale).pts}` : absolute ? dfmt(Math.abs(delta)) : `${formatNumber(Math.abs(delta) * 100, Math.abs(delta) < 0.1 ? 1 : 0, locale, true)}%`;
      const pill = flat ? `<span class="pa-pill" style="--c:${c}">${esc(storyWords(locale).noChange)}</span>` : `<span class="pa-pill" style="--c:${c}">${up ? '▲' : '▼'} ${up ? '+' : '−'}${dstr}</span>`;
      d = `<p class="d">${pill}${k.period ? `<small>${esc(k.period)}</small>` : ''}</p>`;
    } else if (k.period || k.note) d = `<p class="d"><small>${esc(k.period ?? k.note)}</small></p>`;
    let spark = '';
    if (Array.isArray(k.trend) && k.trend.length > 1) {
      const ts = k.trend.map(num).filter(Number.isFinite);
      let mn = Math.min(...ts), mx = Math.max(...ts);
      // Casi plana (menos de 2% de su nivel): se dibuja al centro, sin agrandar el ruido.
      const mid = (mn + mx) / 2, flatish = mx - mn <= Math.abs(mid) * 0.02;
      if (flatish) { const h = Math.max(Math.abs(mid) * 0.04, 1e-9); mn = mid - h; mx = mid + h; }
      const pts = ts.map((y, i) => `${((i / Math.max(1, ts.length - 1)) * 100).toFixed(2)},${(26 - ((y - mn) / (mx - mn || 1)) * 24).toFixed(2)}`).join(' ');
      spark = ts.length < 2 ? '' : `<svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"${flatish ? ' class="flat"' : ''}><polygon points="0,28 ${pts} 100,28" fill="${esc(hue)}" opacity="${flatish ? '.05' : '.1'}"/><polyline points="${pts}" fill="none" stroke="${esc(hue)}" stroke-width="1.75" vector-effect="non-scaling-stroke" stroke-linejoin="round"${flatish ? ' stroke-dasharray="3 3"' : ''}/></svg>`;
    }
    return `<div class="pa-kpi"><p class="l">${esc(k.label ?? '')}</p><p class="v">${esc(shown)}</p>${d}${spark}</div>`;
  });
  return `<section class="pa-kpis" data-n="${cells.length}" style="--n:${cells.length}" aria-label="${T(locale, 'Indicadores', 'Key figures')}">${cells.join('')}</section>`;
}

/** Aplica los filtros activos a un panel (datos, o el periodo si es su campo `time`). */
export function filterSpec(spec, plan, active, locale) {
  let s = spec;
  const tags = [];
  plan.filters.forEach((f, i) => {
    const v = active[i];
    if (v === null || v === undefined || v === '') return;
    if (s.time === f.field) { s = { ...s, timeValue: v }; return; }
    const has = (d) => Array.isArray(d) && d.some((r) => hasField(r, f.field));
    const keep = (d) => d.filter((r) => hasField(r, f.field) && String(r[f.field]) === String(v));
    // En subplots, también los paneles con datos propios.
    const inner = Array.isArray(s.plots) && s.plots.some((p) => p && has(p.data));
    if (!has(s.data) && !inner) return;
    s = { ...s, ...(has(s.data) ? { data: keep(s.data) } : {}), ...(inner ? { plots: s.plots.map((p) => (p && has(p.data) ? { ...p, data: keep(p.data) } : p)) } : {}) };
    tags.push(`${f.label}: ${v}`);
  });
  if (tags.length) s = { ...s, subtitle: [s.subtitle, tags.join(' · ')].filter(Boolean).join(' · ') };
  return s;
}

/** Las filas compartidas que pasan los filtros activos (`skip`: el campo que no filtra). */
export const rowsOf = (plan, active, skip) => (plan.data || []).filter((r) => plan.filters.every((f, i) => f.field === skip || active[i] == null || active[i] === '' || !hasField(r, f.field) || String(r[f.field]) === String(active[i])));

// ── Navegador: interacción (filtros) ───────────────────────────────────────
/** Conecta filtros y gráficos de un dashboard ya en el DOM (lo hace dashboard() en su página). */
export function mountDashboard(root, plan) {
  plan = unpackPlan(plan);
  const handles = {};
  const active = plan.filters.map((f) => f.value);
  // Cada panel con su figura y su pestaña Tabla: se buscan una vez, no en cada filtro.
  const slots = plan.panels.filter((p) => !p.error).map((p) => [p, root.querySelector(`[data-panel="${p.id}"]`), root.querySelector(`[data-table="${p.id}"]`)]).filter(([, fig]) => fig);
  const kslots = [...root.querySelectorAll('.pa-kslot')];
  const lists = { top: plan.kpis, ...Object.fromEntries((plan.sections || []).map((s, k) => [`s${k}`, s.kpis])) };
  const liveKpis = plan.data && Object.values(lists).some((l) => l && l.some((k) => k.value === undefined));
  // Hasta 700 px las tarjetas van una bajo otra: cada gráfico toma su alto
  // natural en vez del común de su fila (la leyenda de una dona cabe entera).
  const stacked = typeof matchMedia !== 'undefined' ? matchMedia('(max-width:700px)') : null;
  // Lo que el lector cambió en cada gráfico (periodo, orden, foco…) sobrevive a un filtro.
  const views = {}, drawn = {};
  const paint = (p, fig, s) => {
    const h = handles[p.id];
    handles[p.id] = h ? h.update(s) : render(fig, s);
  };
  const draw = () => {
    const on = active.some((v) => v != null && v !== '');
    for (const [p, fig, tab] of slots) {
      const f = filterSpec(p.spec, plan, active, plan.locale);
      // En una tarjeta, los filtros que le tocan van en su encabezado, no en el alto del trazado.
      const head = plan.cards && fig.closest('.pa-card')?.querySelector('.pa-chead');
      if (head && f !== p.spec) {
        let tag = head.querySelector('.pa-ftag');
        if (!tag) { tag = document.createElement('p'); tag.className = 'pa-csub pa-ftag'; head.appendChild(tag); }
        tag.textContent = f.subtitle ?? '';
        delete f.subtitle;
      } else head?.querySelector('.pa-ftag')?.remove();
      const s = p.rowHeight && stacked?.matches ? { ...f, height: undefined } : f;
      const last = drawn[p.id];
      if (last && last.f === p.spec && f === p.spec && last.s.height === s.height) continue; // ningún filtro le toca
      drawn[p.id] = { f, s };
      // La pestaña Tabla muestra lo mismo que el gráfico filtrado.
      if (tab && (on || tab.dataset.filtered)) { tab.innerHTML = tableMarkup(f, plan.locale); tab.dataset.filtered = on ? '1' : ''; }
      if (f !== p.spec && Array.isArray(f.data) && !f.data.length && !f.plots) { handles[p.id]?.destroy(); delete handles[p.id]; fig.innerHTML = `<p class="pa-tnote">${esc(storyWords(plan.locale).noData)}</p>`; continue; }
      const v = (views[p.id] = mergeView(views[p.id] || {}, handles[p.id]?.view || {}));
      if (last) {
        // El filtro del periodo manda sobre el botón del gráfico; con otras filas se vuelve a la primera página.
        if (f.timeValue !== last.f.timeValue) delete v.timeValue;
        if (f.data !== last.f.data) { delete v.page; v.plots?.forEach((q) => { delete q.page; }); }
      }
      const w = withView(s, v);
      if (v.timeValue !== undefined && !timeValues(w).some((x) => String(x) === String(v.timeValue))) delete w.timeValue;
      try { paint(p, fig, w); } catch {
        // Puede que la vista del lector no exista en las filas filtradas: se dibuja sin ella.
        try { views[p.id] = {}; paint(p, fig, s); } catch (e) { handles[p.id]?.destroy(); delete handles[p.id]; fig.innerHTML = `<p class="pa-err">${esc(e.message)}</p>`; }
      }
    }
    // KPIs calculados: se recalculan con los filtros (los de arriba y los de cada sección).
    if (liveKpis) {
      const rowsFor = (skip) => rowsOf(plan, active, skip);
      const rows = rowsFor();
      kslots.forEach((slot) => {
        const list = lists[slot.dataset.k || 'top'];
        if (list && list.some((k) => k.value === undefined)) slot.innerHTML = kpiMarkup(plan, rows, list, rowsFor);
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
  stacked?.addEventListener?.('change', draw);
  draw();
  return { plan, update: draw, destroy() { stacked?.removeEventListener?.('change', draw); Object.values(handles).forEach((h) => h && h.destroy && h.destroy()); } };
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

