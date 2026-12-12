// Tableros que se leen como un artículo (al estilo de Our World in Data):
// secciones con un titular que dice un hallazgo, un párrafo, y sus gráficos
// en tarjetas con pestañas Gráfico / Tabla / Fuentes.
//
// Aquí vive lo que no depende del DOM: la tabla de datos de cada gráfico,
// su CSV, los hallazgos automáticos (modestos, calculados de los datos, nunca
// inventados) y el marcado de tarjetas, hallazgos y secciones. dashboard.js
// lo usa para dibujar; el navegador solo conecta los botones de descarga.
import { num, uniq, aggregate, humanize, fieldKind } from './data.js';
import { makeFormat, formatNumber, parseDate, formatDate } from './format.js';
import { esc } from './svg.js';
import { langOf } from './i18n.js';

// ── Palabras ───────────────────────────────────────────────────────────────
const W = {
  es: { chart: 'Gráfico', table: 'Tabla', sources: 'Fuentes', source: 'Fuente', note: 'Nota', about: 'Sobre estos datos', data: 'Datos', updated: 'Actualizado', fields: 'campos', rows: 'filas', firstRows: (n, t) => `Primeras ${n} de ${t} filas; el CSV trae todas.`, keyInsights: 'Lo principal', keyInsight: 'Lo principal', auto: 'Calculado a partir de los datos de cada gráfico, sin filtros.', download: 'Descargar', views: 'Vistas del gráfico', sourcesNotes: 'Fuentes y notas', total: 'del total', noData: 'Sin datos para mostrar.', seeChart: 'Ver gráfico', series: 'series', pts: 'pts' },
  en: { chart: 'Chart', table: 'Table', sources: 'Sources', source: 'Source', note: 'Note', about: 'About this data', data: 'Data', updated: 'Updated', fields: 'fields', rows: 'rows', firstRows: (n, t) => `First ${n} of ${t} rows; the CSV has them all.`, keyInsights: 'Key insights', keyInsight: 'Key insight', auto: 'Computed from the data in each chart, without filters.', download: 'Download', views: 'Chart views', sourcesNotes: 'Sources and notes', total: 'of the total', noData: 'No data to show.', seeChart: 'See chart', series: 'series', pts: 'pts' },
  pt: { chart: 'Gráfico', table: 'Tabela', sources: 'Fontes', source: 'Fonte', note: 'Nota', about: 'Sobre estes dados', data: 'Dados', updated: 'Atualizado', fields: 'campos', rows: 'linhas', firstRows: (n, t) => `Primeiras ${n} de ${t} linhas; o CSV traz todas.`, keyInsights: 'O principal', keyInsight: 'O principal', auto: 'Calculado a partir dos dados de cada gráfico, sem filtros.', download: 'Baixar', views: 'Vistas do gráfico', sourcesNotes: 'Fontes e notas', total: 'do total', noData: 'Sem dados para mostrar.', seeChart: 'Ver gráfico', series: 'séries', pts: 'p.p.' },
  fr: { chart: 'Graphique', table: 'Tableau', sources: 'Sources', source: 'Source', note: 'Note', about: 'À propos de ces données', data: 'Données', updated: 'Mis à jour', fields: 'champs', rows: 'lignes', firstRows: (n, t) => `Les ${n} premières lignes sur ${t} ; le CSV les contient toutes.`, keyInsights: 'L’essentiel', keyInsight: 'L’essentiel', auto: 'Calculé à partir des données de chaque graphique, sans filtres.', download: 'Télécharger', views: 'Vues du graphique', sourcesNotes: 'Sources et notes', total: 'du total', noData: 'Aucune donnée à afficher.', seeChart: 'Voir le graphique', series: 'séries', pts: 'pts' },
  de: { chart: 'Diagramm', table: 'Tabelle', sources: 'Quellen', source: 'Quelle', note: 'Hinweis', about: 'Über diese Daten', data: 'Daten', updated: 'Aktualisiert', fields: 'Felder', rows: 'Zeilen', firstRows: (n, t) => `Erste ${n} von ${t} Zeilen; die CSV enthält alle.`, keyInsights: 'Das Wichtigste', keyInsight: 'Das Wichtigste', auto: 'Aus den Daten jedes Diagramms berechnet, ohne Filter.', download: 'Herunterladen', views: 'Ansichten des Diagramms', sourcesNotes: 'Quellen und Hinweise', total: 'des Gesamtwerts', noData: 'Keine Daten.', seeChart: 'Zum Diagramm', series: 'Reihen', pts: 'Pp.' },
};
export const storyWords = (locale) => W[langOf(locale)];

// Frases de los hallazgos automáticos: una por gráfico, con cifras de los datos.
const S = {
  es: {
    rise: (w, a, t0, b, t1, c) => `${w} subió de ${a} en ${t0} a ${b} en ${t1} (${c}).`,
    fall: (w, a, t0, b, t1, c) => `${w} bajó de ${a} en ${t0} a ${b} en ${t1} (${c}).`,
    flat: (w, a, t0, t1) => `${w} se mantuvo en torno a ${a} entre ${t0} y ${t1}.`,
    most: (n) => `, el mayor cambio entre ${n} series`,
    lead: (a, va, share, b, vb) => `${a} encabeza con ${va}${share ? ` (${share} del total)` : ''}${b ? `, por delante de ${b} (${vb})` : ''}.`,
    range: (a, va, b, vb) => `${a} tiene el valor más alto (${va}) y ${b} el más bajo (${vb}).`,
    gap: (r, a, sa, b, sb, d) => `La mayor diferencia está en ${r}: ${a} (${sa}) frente a ${b} (${sb}), ${d}.`,
    when: (p, t) => `En ${p}, ${t}`,
  },
  en: {
    rise: (w, a, t0, b, t1, c) => `${w} rose from ${a} in ${t0} to ${b} in ${t1} (${c}).`,
    fall: (w, a, t0, b, t1, c) => `${w} fell from ${a} in ${t0} to ${b} in ${t1} (${c}).`,
    flat: (w, a, t0, t1) => `${w} held around ${a} between ${t0} and ${t1}.`,
    most: (n) => `, the largest change of ${n} series`,
    lead: (a, va, share, b, vb) => `${a} leads with ${va}${share ? ` (${share} of the total)` : ''}${b ? `, ahead of ${b} (${vb})` : ''}.`,
    range: (a, va, b, vb) => `${a} has the highest value (${va}) and ${b} the lowest (${vb}).`,
    gap: (r, a, sa, b, sb, d) => `The widest gap is in ${r}: ${a} (${sa}) against ${b} (${sb}), ${d}.`,
    when: (p, t) => `In ${p}, ${t}`,
  },
  pt: {
    rise: (w, a, t0, b, t1, c) => `${w} subiu de ${a} em ${t0} para ${b} em ${t1} (${c}).`,
    fall: (w, a, t0, b, t1, c) => `${w} caiu de ${a} em ${t0} para ${b} em ${t1} (${c}).`,
    flat: (w, a, t0, t1) => `${w} ficou em torno de ${a} entre ${t0} e ${t1}.`,
    most: (n) => `, a maior variação entre ${n} séries`,
    lead: (a, va, share, b, vb) => `${a} lidera com ${va}${share ? ` (${share} do total)` : ''}${b ? `, à frente de ${b} (${vb})` : ''}.`,
    range: (a, va, b, vb) => `${a} tem o valor mais alto (${va}) e ${b} o mais baixo (${vb}).`,
    gap: (r, a, sa, b, sb, d) => `A maior diferença está em ${r}: ${a} (${sa}) contra ${b} (${sb}), ${d}.`,
    when: (p, t) => `Em ${p}, ${t}`,
  },
  fr: {
    rise: (w, a, t0, b, t1, c) => `${w} est passé de ${a} en ${t0} à ${b} en ${t1} (${c}).`,
    fall: (w, a, t0, b, t1, c) => `${w} est passé de ${a} en ${t0} à ${b} en ${t1} (${c}).`,
    flat: (w, a, t0, t1) => `${w} est resté autour de ${a} entre ${t0} et ${t1}.`,
    most: (n) => `, la plus forte variation des ${n} séries`,
    lead: (a, va, share, b, vb) => `${a} arrive en tête avec ${va}${share ? ` (${share} du total)` : ''}${b ? `, devant ${b} (${vb})` : ''}.`,
    range: (a, va, b, vb) => `${a} a la valeur la plus élevée (${va}) et ${b} la plus basse (${vb}).`,
    gap: (r, a, sa, b, sb, d) => `L’écart le plus grand est pour ${r} : ${a} (${sa}) contre ${b} (${sb}), ${d}.`,
    when: (p, t) => `En ${p}, ${t}`,
  },
  de: {
    rise: (w, a, t0, b, t1, c) => `${w} stieg von ${a} (${t0}) auf ${b} (${t1}) (${c}).`,
    fall: (w, a, t0, b, t1, c) => `${w} sank von ${a} (${t0}) auf ${b} (${t1}) (${c}).`,
    flat: (w, a, t0, t1) => `${w} blieb zwischen ${t0} und ${t1} bei etwa ${a}.`,
    most: (n) => `, die größte Veränderung von ${n} Reihen`,
    lead: (a, va, share, b, vb) => `${a} liegt mit ${va}${share ? ` (${share} des Gesamtwerts)` : ''} vorn${b ? `, vor ${b} (${vb})` : ''}.`,
    range: (a, va, b, vb) => `${a} hat den höchsten Wert (${va}), ${b} den niedrigsten (${vb}).`,
    gap: (r, a, sa, b, sb, d) => `Der größte Abstand besteht bei ${r}: ${a} (${sa}) gegenüber ${b} (${sb}), ${d}.`,
    when: (p, t) => `${p}: ${t}`,
  },
};

// ── Tabla de datos de un gráfico ───────────────────────────────────────────
// Campos que identifican filas (dimensiones) y los que se miden.
const DIMS = ['x', 'series', 'hue', 'label', 'key', 'row', 'axis', 'task', 'group', 'age', 'sex', 'from', 'to', 'text'];
const MEASURES = ['y', 'value', 'size', 'start', 'end', 'progress'];
// Tipos que agregan filas repetidas (suman por categoría), como el gráfico.
const AGG_TYPES = new Set(['bar', 'line', 'area', 'donut', 'pie', 'treemap', 'sunburst', 'choropleth', 'symbolmap', 'heatmap', 'dumbbell', 'bump', 'slope', 'waffle', 'radar', 'pyramid', 'alluvial', 'ribbon', 'sankey', 'chord', 'count', 'countplot']);
// Tipos que ya son una tabla o no tienen filas que mostrar.
export const NO_TABLE = new Set(['table', 'kpi', 'flowchart', 'spark', 'rail', 'wordcloud']);
const AGGS = new Set(['sum', 'mean', 'avg', 'median', 'min', 'max', 'count', 'first', 'last']);
const MAX_ROWS = 400;

/** Columnas y filas de los datos que muestra un gráfico (agregadas como él si hay repetidas). */
export function tableOf(spec) {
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
    const how = AGGS.has(spec.aggregate) ? spec.aggregate : 'sum';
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
  const t = tableOf(spec);
  const w = storyWords(locale);
  if (!t || !t.rows.length) return `<p class="pa-tnote">${esc(w.noData)}</p>`;
  const fmts = t.columns.map((c) => (c.numeric ? cellFormat(spec, c, t.rows, locale) : null));
  const shown = t.rows.slice(0, MAX_ROWS);
  const head = t.columns.map((c) => `<th scope="col"${c.numeric ? ' class="n"' : ''}>${esc(c.label)}</th>`).join('');
  const body = shown.map((r) => `<tr>${t.columns.map((c, i) => {
    const v = r[c.field];
    if (c.numeric) { const n = num(v); return `<td class="n">${Number.isFinite(n) ? esc(fmts[i](n)) : ''}</td>`; }
    return i === 0 ? `<th scope="row">${esc(v ?? '')}</th>` : `<td>${esc(v ?? '')}</td>`;
  }).join('')}</tr>`).join('');
  const more = t.rows.length > shown.length ? `<p class="pa-tnote">${esc(w.firstRows(shown.length, t.rows.length))}</p>` : '';
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${more}`;
}

/** CSV de la tabla del gráfico (todas las filas). */
export function csvOf(spec) {
  const t = tableOf(spec);
  if (!t) return '';
  const q = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) && !Number.isFinite(+s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [t.columns.map((c) => q(c.label)).join(','), ...t.rows.map((r) => t.columns.map((c) => q(r[c.field])).join(','))].join('\n');
}

// ── Hallazgos automáticos ──────────────────────────────────────────────────
const isRate = (f) => f === 'percent' || (f && typeof f === 'object' && (f.type === 'percent' || /%/.test(String(f.suffix ?? ''))));
const TIME = new Set(['line', 'area']);
const PARTS = new Set(['donut', 'pie', 'treemap', 'sunburst', 'waffle']);
const RANK = new Set(['bar', 'count', 'countplot', 'donut', 'pie', 'treemap', 'sunburst', 'waffle', 'symbolmap']);

/** Etiqueta legible de un periodo ("2024-03" → "mar 2024"). */
function periodLabel(v, locale) {
  if (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v.trim())) { const t = parseDate(v); if (Number.isFinite(t)) return formatDate(t, 'month', locale); }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) { const t = parseDate(v); if (Number.isFinite(t)) return formatDate(t, 'day', locale); }
  return String(v);
}
const name = (spec, f) => (spec.labels && spec.labels[f] ? String(spec.labels[f]) : humanize(f));
const sumBy = (rows, key, val, how) => {
  const m = new Map();
  for (const r of rows) { const k = r[key]; if (k === undefined || k === null || k === '') continue; const v = num(r[val]); if (!Number.isFinite(v)) continue; if (!m.has(String(k))) m.set(String(k), []); m.get(String(k)).push(v); }
  return [...m].map(([k, vs]) => [k, aggregate(vs, how)]);
};

/**
 * Un hallazgo (una frase) a partir de los datos de un gráfico, o null.
 * Sólo describe lo que está en los datos: un cambio entre el primer y el último
 * periodo, quién encabeza (y su parte del total, cuando sumar tiene sentido),
 * los extremos de un mapa o la mayor distancia de un dumbbell.
 */
export function insightOf(spec, locale = 'es') {
  const r = insightFor(spec, locale);
  return r ? r.text : null;
}
/** Como insightOf, con la entidad de la que habla (`key`) para no repetirla entre gráficos. */
export function insightFor(spec, locale = 'es') {
  try { const r = insight(spec, locale); return r && typeof r === 'object' ? r : r ? { text: r, key: null } : null; } catch { return null; }
}
function insight(spec, locale) {
  const data = Array.isArray(spec.data) ? spec.data.filter((r) => r && typeof r === 'object') : null;
  if (!data || data.length < 2 || spec.facet) return null;
  const s = S[langOf(locale)], w = storyWords(locale);
  const how = AGGS.has(spec.aggregate) ? (spec.aggregate === 'avg' ? 'mean' : spec.aggregate) : 'sum';
  const additive = how === 'sum' && !isRate(spec.format);
  const fmtOf = (vals) => { const f = makeFormat(spec.format, locale, vals); return (v) => f(v); };
  const ser = spec.series ?? spec.hue;
  // Series de tiempo: el cambio más grande entre el primer y el último periodo.
  if (TIME.has(spec.type) && typeof spec.x === 'string') {
    const ys = [].concat(spec.y ?? []).filter((f) => typeof f === 'string');
    if (!ys.length) return null;
    const kind = fieldKind(data, spec.x);
    if (!['date', 'year', 'number'].includes(kind)) return null;
    const order = (v) => (kind === 'date' ? parseDate(v) : num(v));
    const groups = new Map(); // serie → periodo → valores
    for (const r of data) for (const y of ys) {
      const g = ys.length > 1 ? y : ser ? r[ser] : y;
      if (g === undefined || g === null || g === '') continue;
      const v = num(r[y]); if (!Number.isFinite(v)) continue;
      const key = String(g);
      if (!groups.has(key)) groups.set(key, new Map());
      const by = groups.get(key), xk = r[spec.x];
      if (!by.has(xk)) by.set(xk, []);
      by.get(xk).push(v);
    }
    const lines = [...groups].map(([g, by]) => {
      const pts = [...by].map(([x, vs]) => [x, aggregate(vs, how)]).sort((a, b) => order(a[0]) - order(b[0]));
      const [x0, a] = pts[0], [x1, b] = pts[pts.length - 1];
      const rel = isRate(spec.format) || a <= 0 ? null : (b - a) / Math.abs(a);
      return { g, x0, x1, a, b, rel, n: pts.length };
    }).filter((l) => l.n > 1 && Number.isFinite(l.a) && Number.isFinite(l.b));
    if (!lines.length) return null;
    const size = (l) => (l.rel !== null ? Math.abs(l.rel) : Math.abs(l.b - l.a) / (Math.abs(l.a) || 1));
    const top = lines.reduce((m, l) => (size(l) > size(m) ? l : m));
    const f = fmtOf(lines.flatMap((l) => [l.a, l.b]));
    let chg;
    if (isRate(spec.format)) {
      const pct = spec.format === 'percent' || (spec.format && spec.format.type === 'percent');
      const scale = pct && Math.max(...lines.map((l) => Math.abs(l.b))) <= 1.5 ? 100 : 1;
      const d = (top.b - top.a) * scale;
      chg = `${d >= 0 ? '+' : '−'}${formatNumber(Math.abs(d), 1, locale)} ${w.pts}`;
    } else if (top.rel !== null) chg = `${top.rel >= 0 ? '+' : '−'}${formatNumber(Math.abs(top.rel) * 100, Math.abs(top.rel) < 0.1 ? 1 : 0, locale, true)}%`;
    else chg = `${top.b - top.a >= 0 ? '+' : '−'}${f(Math.abs(top.b - top.a))}`;
    const who = lines.length > 1 || ser ? top.g : name(spec, ys[0]);
    const t0 = periodLabel(top.x0, locale), t1 = periodLabel(top.x1, locale);
    if (size(top) < 0.005) return { text: s.flat(who, f(top.a), t0, t1), key: who };
    const base = (top.b >= top.a ? s.rise : s.fall)(who, f(top.a), t0, f(top.b), t1, chg);
    return { text: lines.length > 2 ? base.replace(/\.$/, `${s.most(lines.length)}.`) : base, key: who };
  }
  // Dumbbell: la fila con la mayor distancia entre la primera y la última serie.
  if (spec.type === 'dumbbell' && typeof spec.x === 'string' && typeof spec.y === 'string' && ser) {
    const sers = uniq(data.map((r) => r[ser]).filter((v) => v != null && v !== ''));
    if (sers.length < 2) return null;
    const first = String(sers[0]), last = String(sers[sers.length - 1]);
    const by = new Map();
    for (const r of data) { const v = num(r[spec.y]); if (!Number.isFinite(v)) continue; const k = String(r[spec.x]); if (!by.has(k)) by.set(k, {}); by.get(k)[String(r[ser])] = v; }
    const gaps = [...by].filter(([, o]) => Number.isFinite(o[first]) && Number.isFinite(o[last])).map(([k, o]) => ({ k, a: o[first], b: o[last], d: o[last] - o[first] }));
    if (gaps.length < 2) return null;
    const top = gaps.reduce((m, g) => (Math.abs(g.d) > Math.abs(m.d) ? g : m));
    const f = fmtOf(gaps.flatMap((g) => [g.a, g.b]));
    let d;
    if (isRate(spec.format)) { const pct = spec.format === 'percent' || (spec.format && spec.format.type === 'percent'); const sc = pct && Math.max(...gaps.map((g) => Math.abs(g.b))) <= 1.5 ? 100 : 1; d = `${top.d >= 0 ? '+' : '−'}${formatNumber(Math.abs(top.d * sc), 1, locale)} ${w.pts}`; }
    else d = `${top.d >= 0 ? '+' : '−'}${f(Math.abs(top.d))}`;
    return { text: s.gap(top.k, f(top.a), first, f(top.b), last, d), key: top.k };
  }
  // Mapas de valores: el más alto y el más bajo.
  if (spec.type === 'choropleth' && typeof spec.key === 'string' && typeof spec.value === 'string') {
    const pairs = sumBy(data, spec.key, spec.value, spec.aggregate ? how : 'mean').filter(([, v]) => Number.isFinite(v));
    if (pairs.length < 3) return null;
    pairs.sort((a, b) => b[1] - a[1]);
    const f = fmtOf(pairs.map((p) => p[1]));
    const [hi, lo] = [pairs[0], pairs[pairs.length - 1]];
    return { text: s.range(hi[0], f(hi[1]), lo[0], f(lo[1])), key: hi[0] };
  }
  // Rankings y partes de un todo: quién encabeza.
  if (RANK.has(spec.type)) {
    const cat = spec.type === 'treemap' || spec.type === 'sunburst' ? [].concat(spec.path ?? spec.label ?? [])[0] : spec.type === 'symbolmap' ? spec.key : PARTS.has(spec.type) ? spec.label ?? spec.series ?? spec.x : spec.orientation === 'horizontal' && spec.y && !Number.isFinite(num(data[0][spec.y])) ? spec.y : spec.x;
    const val = PARTS.has(spec.type) || spec.type === 'symbolmap' ? spec.value ?? spec.y : spec.orientation === 'horizontal' && cat === spec.y ? spec.x : spec.y ?? spec.value;
    if (typeof cat !== 'string') return null;
    // Series que son periodos (años, meses): se habla del último, no de la suma de todos.
    let rows = data, when = null;
    const sk = typeof ser === 'string' && ser !== cat ? fieldKind(data, ser) : null;
    if (sk === 'year' || sk === 'date') {
      const ps = uniq(data.map((r) => r[ser]).filter((v) => v != null && v !== '')).sort((a, b) => (sk === 'date' ? parseDate(a) - parseDate(b) : num(a) - num(b)));
      when = ps[ps.length - 1];
      rows = data.filter((r) => String(r[ser]) === String(when));
    }
    let pairs;
    if (typeof val === 'string') pairs = sumBy(rows, cat, val, how);
    else if (val === undefined && (spec.type === 'count' || spec.type === 'countplot' || spec.type === 'bar')) { const m = new Map(); for (const r of rows) { const k = r[cat]; if (k == null || k === '') continue; m.set(String(k), (m.get(String(k)) || 0) + 1); } pairs = [...m]; }
    else return null;
    pairs = pairs.filter(([, v]) => Number.isFinite(v));
    if (pairs.length < 2) return null;
    // Una categoría de tiempo (años) no "encabeza": eso es una serie.
    if (fieldKind(data, cat) === 'year' || fieldKind(data, cat) === 'date') return null;
    pairs.sort((a, b) => b[1] - a[1]);
    const f = fmtOf(pairs.map((p) => p[1]));
    const total = pairs.reduce((a, p) => a + p[1], 0);
    const canShare = (additive || val === undefined) && pairs.every(([, v]) => v >= 0) && total > 0;
    const share = canShare ? `${formatNumber((pairs[0][1] / total) * 100, pairs[0][1] / total < 0.1 ? 1 : 0, locale, true)}%` : null;
    if (pairs[0][1] === pairs[1][1]) return null; // empate: no hay quien encabece
    const text = s.lead(pairs[0][0], f(pairs[0][1]), share, pairs[1][0], f(pairs[1][1]));
    return { text: when == null ? text : s.when(periodLabel(when, locale), text), key: pairs[0][0] };
  }
  return null;
}

// ── Marcado ────────────────────────────────────────────────────────────────
/** Párrafos de un texto: lista, o separados por una línea en blanco. */
export const paragraphs = (t) => (t == null || t === false ? [] : [].concat(t).flatMap((x) => String(x).split(/\n\s*\n/)).map((x) => x.trim()).filter(Boolean));

/** Identificador corto y estable para los nombres de las pestañas de un tablero. */
export function uidOf(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'd' + (h >>> 0).toString(36);
}

/**
 * Tarjeta de un gráfico: titular, bajada, el gráfico y, abajo, las pestañas
 * Gráfico / Tabla / Fuentes (radios + CSS: funcionan sin JavaScript), la
 * fuente y los botones de descarga (aparecen cuando el navegador los conecta).
 */
export function cardMarkup(p, plan, svg) {
  const { locale } = plan;
  const w = storyWords(locale);
  const h = p.head || {};
  const id = `${plan.uid}-${p.id}`;
  const title = h.title ? `<h3 id="${id}-h">${esc(h.title)}</h3>` : '';
  const sub = h.subtitle ? `<p class="pa-csub">${esc(h.subtitle)}</p>` : '';
  const label = h.title ? ` aria-labelledby="${id}-h"` : ` aria-label="${esc(p.spec.type)}"`;
  const fig = p.error ? `<p class="pa-err">${esc(p.error)}</p>` : `<figure class="pa" data-panel="${p.id}">${svg || ''}</figure>`;
  const src = h.source ?? plan.source;
  // Al pie, sólo la fuente propia del gráfico (la común va una vez, al final); la pestaña Fuentes trae siempre la suya.
  const own = h.source;
  const srcLine = own || h.note ? `<p class="pa-csrc">${own ? `${esc(w.source)}: ${esc(own)}` : ''}${own && h.note ? ' · ' : ''}${h.note ? esc(h.note) : ''}</p>` : '';
  if (!p.tabs) return `<article class="pa-card" id="${id}"${label}><header>${title}${sub}</header><div class="pa-cviews">${fig}</div>${srcLine ? `<footer class="pa-cfoot pa-cfoot-plain">${srcLine}</footer>` : ''}</article>`;
  const hasTable = !p.error && tableOf(p.spec) !== null;
  const tabs = [['c', w.chart], ...(hasTable ? [['t', w.table]] : []), ['s', w.sources]];
  const radios = tabs.map(([k], i) => `<input type="radio" class="pa-vr pa-vr-${k}" name="${id}-v" id="${id}-${k}"${i === 0 ? ' checked' : ''}>`).join('');
  const labels = tabs.map(([k, l]) => `<label for="${id}-${k}" data-t="${k}">${esc(l)}</label>`).join('');
  const meta = [];
  if (src) meta.push([w.source, esc(src)]);
  if (h.note) meta.push([w.note, esc(h.note)]);
  if (h.about) meta.push([w.about, paragraphs(h.about).map((x) => esc(x)).join('<br>')]);
  const t = hasTable ? tableOf(p.spec) : null;
  if (t) meta.push([w.data, `${formatNumber(t.rows.length, 0, locale)} ${esc(w.rows)} · ${esc(t.columns.map((c) => c.label).join(', '))}`]);
  if (plan.updated) meta.push([w.updated, esc(plan.updated)]);
  const sources = `<dl>${meta.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const dl = p.error ? '' : `<span class="pa-dl" hidden><span>${esc(w.download)}</span><button type="button" data-dl="svg">SVG</button>${hasTable ? '<button type="button" data-dl="csv">CSV</button>' : ''}</span>`;
  return `<article class="pa-card" id="${id}"${label}><header>${title}${sub}</header>${radios}<div class="pa-cviews">${fig.replace('<figure class="pa"', '<figure class="pa pa-v-chart"')}${hasTable ? `<div class="pa-v-table" data-table="${p.id}" tabindex="0" role="region" aria-label="${esc(w.table)}">${tableMarkup(p.spec, locale)}</div>` : ''}<div class="pa-v-src">${sources}</div></div><footer class="pa-cfoot"><nav class="pa-tabs" aria-label="${esc(w.views)}">${labels}</nav>${dl}${srcLine}</footer></article>`;
}

/** Recuadro "Lo principal": hallazgos del autor o calculados, con enlace al gráfico. */
export function insightsMarkup(plan) {
  if (!plan.insights || !plan.insights.length) return '';
  const w = storyWords(plan.locale);
  const items = plan.insights.map((it) => `<li>${esc(it.text)}${it.panel ? ` <a href="#${plan.uid}-${it.panel}" aria-label="${esc(w.seeChart)}">→</a>` : ''}</li>`).join('');
  return `<aside class="pa-ins" aria-labelledby="${plan.uid}-ins"><h2 id="${plan.uid}-ins">${esc(w.keyInsights)}</h2><ul>${items}</ul>${plan.insightsAuto ? `<p class="pa-ins-note">${esc(w.auto)}</p>` : ''}</aside>`;
}

// ── CSS ────────────────────────────────────────────────────────────────────
// Tarjetas (también en el tablero clásico con `tabs: true`) y el modo artículo.
export const STORY_CSS = `
.pa-card{min-width:0}
.pa-card>header h3{font-size:17px;line-height:1.3;font-weight:600;letter-spacing:-.01em;margin:0 0 4px;max-width:46ch;text-wrap:balance}
.pa-card>header .pa-csub{font-size:13.5px;line-height:1.4;color:var(--d-lede);margin:0 0 10px;max-width:70ch}
.pa-card figure{margin:0}
.pa-cviews{position:relative;min-width:0}
.pa-vr{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}
.pa-v-table,.pa-v-src{display:none}
.pa-vr-t:checked~.pa-cviews>.pa-v-chart,.pa-vr-s:checked~.pa-cviews>.pa-v-chart{visibility:hidden;position:absolute;top:0;left:0;right:0;height:0;overflow:hidden}
.pa-vr-t:checked~.pa-cviews>.pa-v-table,.pa-vr-s:checked~.pa-cviews>.pa-v-src{display:block}
.pa-v-table{max-height:440px;overflow:auto;border-top:1px solid var(--d-ink)}
.pa-v-table:focus-visible{outline:2px solid var(--d-accent);outline-offset:2px}
.pa-v-table table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}
.pa-v-table th,.pa-v-table td{padding:6px 12px 6px 0;text-align:left;border-bottom:1px solid var(--d-grid);white-space:nowrap}
.pa-v-table thead th{position:sticky;top:0;background:var(--d-surface);font-weight:600;color:var(--d-lede);font-size:12px}
.pa-v-table tbody th{font-weight:500}
.pa-v-table .n{text-align:right;padding:6px 0 6px 16px}
.pa-tnote{font-size:12.5px;color:var(--d-muted);margin:8px 0}
.pa-v-src{border-top:1px solid var(--d-ink);padding-top:4px}
.pa-v-src dl{margin:0;font-size:14px;line-height:1.5}
.pa-v-src dt{font-size:12px;color:var(--d-muted);margin-top:12px}
.pa-v-src dd{margin:2px 0 0;max-width:70ch}
.pa-cfoot{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;margin-top:8px;border-top:1px solid var(--d-grid);font-size:12.5px}
.pa-cfoot-plain{border-top:0;margin-top:2px}
.pa-tabs{display:flex;gap:2px}
.pa-tabs label{cursor:pointer;padding:7px 10px 6px;color:var(--d-muted);box-shadow:inset 0 2px 0 transparent;user-select:none}
.pa-tabs label:first-child{padding-left:0}
.pa-tabs label:hover{color:var(--d-ink)}
.pa-vr-c:checked~.pa-cfoot label[data-t=c],.pa-vr-t:checked~.pa-cfoot label[data-t=t],.pa-vr-s:checked~.pa-cfoot label[data-t=s]{color:var(--d-ink);font-weight:600;box-shadow:inset 0 2px 0 var(--d-ink)}
.pa-vr-c:focus-visible~.pa-cfoot label[data-t=c],.pa-vr-t:focus-visible~.pa-cfoot label[data-t=t],.pa-vr-s:focus-visible~.pa-cfoot label[data-t=s]{outline:2px solid var(--d-accent);outline-offset:-2px}
.pa-dl{display:inline-flex;align-items:center;gap:2px;color:var(--d-muted)}
.pa-dl[hidden]{display:none}
.pa-dl>span{margin-right:4px}
.pa-dl button{font:inherit;font-size:12px;color:var(--d-lede);background:none;border:1px solid var(--d-grid);border-radius:3px;padding:2px 7px;cursor:pointer}
.pa-dl button:hover{color:var(--d-ink);border-color:var(--d-axis)}
.pa-dl button:focus-visible{outline:2px solid var(--d-accent);outline-offset:1px}
.pa-csrc{flex:1 1 100%;margin:2px 0 0;color:var(--d-muted);font-size:12px;line-height:1.45}
.pa-cfoot:not(.pa-cfoot-plain) .pa-csrc{order:3}
.pa-ins{margin:28px 0 8px;padding:18px 22px 16px;background:var(--d-tint);border-top:2px solid var(--d-ink);max-width:80ch}
.pa-ins h2{font-family:'Geist Mono',ui-monospace,monospace;font-size:11.5px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--d-lede);margin:0 0 10px}
.pa-ins ul{margin:0;padding:0;list-style:none;display:grid;gap:8px}
.pa-ins li{font-size:16px;line-height:1.5;padding-left:18px;position:relative}
.pa-ins li::before{content:'';position:absolute;left:0;top:.62em;width:7px;height:7px;background:var(--d-ink)}
.pa-ins li a{color:var(--d-lede);text-decoration:none;margin-left:2px}
.pa-ins li a:hover{color:var(--d-ink)}
.pa-ins-note{font-size:12px;color:var(--d-muted);margin:12px 0 0}
.pa-story{max-width:1200px}
.pa-story header.pa-sh{padding:8px 0 24px;border-bottom:1px solid var(--d-ink)}
.pa-story h1{font-size:clamp(30px,4.4vw,54px);line-height:1.04;letter-spacing:-.035em;font-weight:600;margin:0;max-width:24ch;text-wrap:balance}
.pa-story .pa-dek{font-size:clamp(17px,1.6vw,20px);line-height:1.45;color:var(--d-lede);margin:16px 0 0;max-width:60ch}
.pa-story .pa-byline{font-size:13px;color:var(--d-muted);margin:18px 0 0}
.pa-prose{max-width:68ch}
.pa-prose p{font-size:17.5px;line-height:1.62;margin:0 0 .9em}
.pa-intro{margin-top:28px}
.pa-story .pa-dfilters{margin-top:28px;border-top:1px solid var(--d-grid)}
.pa-story .pa-dfilter button{border:1px solid var(--d-grid);border-radius:999px;padding:4px 12px;box-shadow:none}
.pa-story .pa-dfilter button[aria-pressed=true]{background:var(--d-ink);color:var(--d-surface);border-color:var(--d-ink);box-shadow:none;font-weight:500}
.pa-sec{margin-top:clamp(56px,8vw,96px)}
.pa-sec>.pa-kick{font-family:'Geist Mono',ui-monospace,monospace;font-size:11.5px;letter-spacing:.08em;color:var(--d-muted);margin:0 0 10px;padding-top:14px;border-top:1px solid var(--d-ink);max-width:68ch}
.pa-sec>h2{font-size:clamp(24px,2.7vw,34px);line-height:1.14;letter-spacing:-.025em;font-weight:600;margin:0 0 16px;max-width:34ch;text-wrap:balance}
.pa-callout{max-width:68ch;margin:8px 0 20px;padding:12px 18px;border-left:3px solid var(--d-ink);background:var(--d-tint)}
.pa-callout b{display:block;font-family:'Geist Mono',ui-monospace,monospace;font-size:11px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--d-lede);margin-bottom:4px}
.pa-callout p{margin:0;font-size:16.5px;line-height:1.5}
.pa-story .pa-kpis{margin-top:12px;border-top:1px solid var(--d-grid)}
.pa-story .pa-grid{gap:44px var(--g);margin-top:20px}
.pa-story .pa-panel{border-top:0;padding-top:0;margin-top:0}
.pa-story .pa-panel.pa-solo{max-width:800px}
.pa-story .pa-card>header h3{font-size:19px}
.pa-story .pa-card{padding-top:16px;border-top:1px solid var(--d-grid)}
.pa-story .pa-dfoot{margin-top:clamp(56px,8vw,96px);display:block}
.pa-story .pa-dfoot h2{font-size:15px;font-weight:600;color:var(--d-ink);margin:0 0 8px}
.pa-story .pa-dfoot ul{margin:0 0 12px;padding-left:18px;max-width:90ch;line-height:1.55}
@media (max-width:700px){.pa-prose p{font-size:16.5px}.pa-ins{padding:16px}.pa-ins li{font-size:15.5px}.pa-story .pa-grid{gap:36px}.pa-cfoot{gap:2px 10px}}
@media print{.pa-vr,.pa-tabs,.pa-dl,.pa-v-table,.pa-v-src{display:none!important}.pa-cviews>.pa-v-chart{visibility:visible!important;position:static!important;height:auto!important}.pa-card,.pa-ins,.pa-callout{break-inside:avoid}.pa-sec>h2{break-after:avoid}.pa-story .pa-dfilters{display:none}}
`;
