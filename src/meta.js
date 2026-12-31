// Metadatos para quien lee el gráfico como texto (un LLM, un buscador, un
// lector de pantalla). Los buscadores indexan el HTML, no el SVG: por eso el
// SVG no crece por omisión (sólo su aria-label pasa del tipo, "bar", a un
// nombre), y las páginas (toHTML, dashboard) llevan el resumen como texto en
// un <figcaption> y el JSON-LD (schema.org Dataset, datos como CSV) en el <head>.
//
//   meta: true             además, <title> y <metadata> JSON-LD dentro del SVG
//   meta: { rows: 200 }    igual, con hasta 200 filas en el CSV (por omisión 50; 0: sin datos)
//   meta: { title: false } sin <title> (el nombre sigue en aria-label)
//   meta: false            nada (ni aria-label generado ni datos en la página)
import { esc, unesc } from './svg.js';
import { toRows, hasField, humanize } from './data.js';
import { isEn, langOf, say, noun } from './i18n.js';

const META_ROWS = 50;
// Tope del CSV en caracteres: un mapa o una red no deben llevar más texto de
// datos que de dibujo. Se cortan filas enteras.
const META_CHARS = 4000;
const MAX_COLS = 24;
const MAX_CELL = 200;
// Tipos que viven repetidos en celdas de una tabla: nombre y descripción sí,
// filas de datos sólo si se piden (`meta: { rows: n }`).
const CELL_TYPES = new Set(['spark', 'rail']);
// Campos del spec que no nombran columnas.
// Los enlaces (`href`, `rowHref`, `colHref`) no son datos que leer: sus columnas no van.
const LINK_KEYS = ['href', 'rowHref', 'colHref'];
const NOT_FIELDS = new Set([...LINK_KEYS, 'data', 'type', 'title', 'subtitle', 'source', 'ariaLabel', 'locale', 'theme', 'palette', 'palettes', 'font', 'colorScale', 'format', 'xFormat', 'yFormat', 'legend', 'highlight', 'exclude', 'dashed', 'dashedLabel', 'idPrefix', 'geo', 'tiles', 'tilesKey', 'orientation', 'mark', 'stack', 'scale', 'sort', 'meta', 'loading', 'viewSelector']);

// ── Piezas del texto alternativo (<desc>) que comparten los tipos ───────────

/** Cómo se nombra un campo en la descripción: el rótulo dado (`xLabel`, `yLabel`: suele traer la unidad) o su nombre. */
export const fieldName = (label, field, locale) => (typeof label === 'string' && label ? label : noun(humanize(field), locale));

/** Lugar entre `n`, para un tooltip: «2.º de 6». */
export const rankText = (r, n, locale) => (isEn(locale) ? `#${r} of ${n}` : `${r}.º de ${n}`);

const cutList = (list, max, locale) => (list.length > max + 1
  ? say(locale, ['{0} y {1} más', '{0} and {1} more', '{0} e mais {1}', '{0} et {1} de plus', '{0} und {1} weitere'], list.slice(0, max).join(', '), list.length - max)
  : list.join(', '));
export { cutList as listText };

/**
 * « Mayor: Biobío (1.240). Menor: Aysén (39).» de unos pares [nombre, valor]. Los
 * empatados van juntos; con un solo valor, o todos iguales, no hay mayor ni
 * menor. `lowest: false` si falta el menor de verdad (`top` lo dejó fuera).
 */
export function extremesText(pairs, fmt, locale, { lowest = true, share = null } = {}) {
  const list = pairs.filter(([, v]) => Number.isFinite(v));
  if (!list.length) return '';
  const [min, max] = list.reduce(([a, b], [, v]) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const names = (v) => cutList(list.filter((p) => p[1] === v).map((p) => p[0]), 3, locale);
  if (list.length === 1) return ` ${list[0][0]}: ${fmt(max)}.`;
  if (min === max) return say(locale, [' Todos iguales: {0}.', ' All equal: {0}.', ' Todos iguais: {0}.', ' Tous égaux : {0}.', ' Alle gleich: {0}.'], fmt(max));
  return say(locale, [' Mayor: {0} con {1}.', ' Highest: {0} with {1}.', ' Maior: {0} com {1}.', ' Maximum : {0}, {1}.', ' Höchster Wert: {0} mit {1}.'], names(max), fmt(max) + (share && !/^0\s?%/.test(share(max)) ? ` (${share(max)})` : ''))
    + (lowest ? say(locale, [' Menor: {0} con {1}.', ' Lowest: {0} with {1}.', ' Menor: {0} com {1}.', ' Minimum : {0}, {1}.', ' Niedrigster Wert: {0} mit {1}.'], names(min), fmt(min)) : '');
}

/** « Punteado (Proyección): 2026, 2027.» Lo que el dibujo dice sólo con la trama. */
export const dashedText = (label, names, locale) => (names.length
  ? say(locale, [' Punteado ({0}): {1}.', ' Dashed ({0}): {1}.', ' Tracejado ({0}): {1}.', ' En pointillé ({0}) : {1}.', ' Gestrichelt ({0}): {1}.'], label || '—', cutList(names, 5, locale)) : '');

/** « Referencia: Meta (600).» de las líneas de referencia con un valor en y. */
export function refsText(refs, fmt, locale) {
  const list = refs.filter((r) => r.label && Number.isFinite(+r.y) && r.y !== null && r.y !== '').map((r) => (String(r.label).includes(fmt(+r.y)) ? String(r.label) : `${r.label} (${fmt(+r.y)})`));
  return list.length ? say(locale, [' Referencia: {0}.', ' Reference: {0}.', ' Referência: {0}.', ' Référence : {0}.', ' Referenz: {0}.'], cutList(list, 4, locale)) : '';
}

const descOf = (svg) => unesc((/<desc\b[^>]*>([\s\S]*?)<\/desc>/.exec(String(svg)) || [])[1] || '');
/** La primera oración y el resto (un punto de «U. de Chile» o «St. Louis» no cierra oración). */
const splitHead = (d) => { const m = /^(.*?(?:\p{L}{3}|[\d)%»"\]])\.)(?=\s+[^\p{Ll}]|\s*$)/su.exec(d); return m ? [m[1], d.slice(m[1].length).trim()] : [d, '']; };
/** Hasta `max` caracteres, cortado al final de una oración (o en una palabra, con …). */
function clip(d, max) {
  if (d.length <= max) return d;
  const at = d.lastIndexOf('. ', max - 1);
  return at > max * 0.4 ? d.slice(0, at + 1) : d.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}

// Una grilla de paneles se resume: quien escucha no aguanta treinta descripciones enteras.
const PANELS_MAX = 900;

/**
 * Descripción de una grilla: `panels` son [nombre, svg]. Si todos parten con la
 * misma oración (el tipo y la medida) se dice una vez; los que no caben, por nombre.
 */
export function panelsText(head, panels, locale) {
  const parts = panels.map(([name, svg]) => [name, ...splitHead(descOf(svg))]);
  const same = parts.length > 1 && parts.every((p) => p[1] === parts[0][1] && p[2]);
  let out = head + (same ? ' ' + parts[0][1] : ''), i = 0;
  const each = Math.max(140, Math.floor(PANELS_MAX / parts.length));
  for (; i < parts.length; i++) {
    const [name, first, rest] = parts[i];
    const t = ` ${name}${name ? (/[).]$/.test(name) ? ' ' : ': ') : ''}${clip(same ? rest : `${first} ${rest}`.trim(), each)}`;
    if (i && out.length + t.length > PANELS_MAX) break;
    out += t;
  }
  const left = parts.slice(i).map((p) => p[0]).filter(Boolean);
  return out + (left.length ? say(locale, [' También: {0}.', ' Also: {0}.', ' Também: {0}.', ' Aussi : {0}.', ' Außerdem: {0}.'], cutList(left, 12, locale)) : '');
}

/** Opciones de `meta` normalizadas, o null si está apagado. */
function metaOptions(spec) {
  const m = spec.meta;
  if (!m || spec.bare) return null;
  const o = m && typeof m === 'object' ? m : {};
  const cell = CELL_TYPES.has(spec.type);
  const rows = Number.isFinite(+o.rows) && o.rows !== null && o.rows !== '' && typeof o.rows !== 'boolean' ? Math.max(0, Math.floor(+o.rows)) : cell ? 0 : META_ROWS;
  // <title>: en celdas (spark, rail) no, porque el navegador lo muestra como
  // tooltip nativo; en el resto sí (attach() lo quita al poner el tooltip propio).
  return { rows, title: o.title === undefined ? !cell : o.title !== false };
}

/** Nombre del gráfico: el título, el ariaLabel o la primera oración de la descripción. */
function chartName(spec, desc) {
  const t = spec.title ?? spec.ariaLabel;
  if (t !== undefined && t !== null && t !== '') return String(t);
  const first = splitHead(String(desc || '').trim())[0].replace(/[.!?]$/, '').trim();
  return first.length > 140 ? first.slice(0, 139) + '…' : first || String(spec.type || 'chart');
}

const isScalar = (v) => v === null || v === undefined || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' || v instanceof Date;

/** Valor crudo (sin formato local) de una celda CSV. */
function cell(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    if (Number.isNaN(+v)) return '';
    const iso = v.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
  }
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v);
  // Un esquema que ejecuta (javascript:, data:…) no aporta como dato y lo marcan los escáneres.
  if (/^\s*(javascript|vbscript|data)\s*:/i.test(s)) return '';
  if (s.length > MAX_CELL) s = s.slice(0, MAX_CELL - 1) + '…';
  return csvQuote(s);
}
/** Un texto como celda CSV: entre comillas si lleva coma, comilla, salto o espacios en la orilla. */
export const csvQuote = (s) => (/[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);

/** Los gráficos que dibuja un spec: él mismo o, en `subplots`, sus paneles con lo que heredan. */
export const chartsOf = (spec) => (spec && Array.isArray(spec.plots)
  ? spec.plots.filter((p) => p && typeof p === 'object').flatMap((p) => { const { plots: _p, layout: _l, title: _t, type: _y, _childType: t, ...base } = spec; return chartsOf({ ...base, ...(t ? { type: t } : {}), ...p }); })
  : [spec]);

/** Filas de la tabla principal del spec (data, o items/edges si no hay data). */
function tableOf(spec) {
  let rows;
  try { rows = toRows(spec.data); } catch { rows = null; }
  if (!Array.isArray(rows)) rows = Array.isArray(spec.items) ? spec.items : Array.isArray(spec.edges) ? spec.edges : null;
  return Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) : null;
}

/** Columnas a incluir: las que el spec nombra (x, y, series, value, path…); si no nombra ninguna, todas. */
function columnsOf(spec, rows) {
  const all = [];
  const seen = new Set();
  for (const r of rows.slice(0, 50)) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); all.push(k); }
  const scalarCol = (k) => { const r = rows.find((x) => x[k] !== null && x[k] !== undefined); return !r || isScalar(r[k]); };
  const named = new Set();
  for (const [k, v] of Object.entries(spec)) {
    if (NOT_FIELDS.has(k) || k.startsWith('_')) continue;
    for (const f of [].concat(v)) if (typeof f === 'string') {
      if (seen.has(f)) named.add(f);
      else if (rows.length > 50 && f.length < 80 && hasField(rows, f)) { seen.add(f); all.push(f); named.add(f); }
    }
  }
  const links = new Set(LINK_KEYS.map((k) => spec[k]).filter((v) => typeof v === 'string'));
  const cols = (named.size ? all.filter((k) => named.has(k)) : all).filter((k) => !links.has(k) && scalarCol(k));
  return cols.slice(0, MAX_COLS);
}

/** CSV con encabezado, cortado en `max` filas y META_CHARS caracteres. */
function csvOf(rows, cols, max) {
  const lines = [cols.map(cell).join(',')];
  let size = lines[0].length;
  let n = 0;
  for (const r of rows) {
    if (n >= max) break;
    const line = cols.map((k) => cell(r[k])).join(',');
    if (size + line.length + 1 > META_CHARS) break;
    lines.push(line);
    size += line.length + 1;
    n++;
  }
  return { text: lines.join('\n'), n };
}

/**
 * El objeto JSON-LD (schema.org Dataset) de un gráfico. `name` y
 * `description` vienen del gráfico; `variableMeasured`, las columnas
 * numéricas; `distribution`, los datos como CSV (valores crudos, sin formato
 * local) con `contentSize` diciendo cuántas filas hay y cuántas van.
 */
export function datasetOf(spec, { name, description, rows: maxRows = META_ROWS, cols: only } = {}) {
  const ld = { '@context': 'https://schema.org', '@type': 'Dataset', name, description: description || undefined };
  if (Array.isArray(spec.plots)) {
    // Subplots: un CSV por tabla distinta, con las columnas que usan sus paneles.
    const by = new Map();
    for (const c of chartsOf(spec)) {
      const rows = tableOf(c);
      if (!rows || !rows.length) continue;
      const key = c.data ?? c.items ?? c.edges;
      if (!by.has(key)) by.set(key, { rows, cols: new Set() });
      for (const f of columnsOf(c, rows)) by.get(key).cols.add(f);
    }
    const parts = [...by.values()].map(({ rows, cols }) => datasetOf({ data: rows }, { rows: maxRows, cols: [...cols] }));
    if (!parts.length) return ld;
    const vars = [...new Set(parts.flatMap((p) => p.variableMeasured || []))];
    if (vars.length) ld.variableMeasured = vars;
    const dist = parts.map((p) => p.distribution).filter(Boolean);
    if (dist.length) ld.distribution = dist.length === 1 ? dist[0] : dist;
    else ld.size = parts.map((p) => p.size).filter(Boolean).join(', ');
    return ld;
  }
  const rows = tableOf(spec);
  if (!rows || !rows.length) return ld;
  const cols = only ?? columnsOf(spec, rows);
  if (!cols.length) return ld;
  const numeric = cols.filter((k) => { const r = rows.find((x) => x[k] !== null && x[k] !== undefined && x[k] !== ''); return r && typeof r[k] === 'number'; });
  if (numeric.length) ld.variableMeasured = numeric;
  if (maxRows > 0) {
    const { text, n } = csvOf(rows, cols, maxRows);
    ld.distribution = {
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentSize: n < rows.length ? `${rows.length} rows; the first ${n} are included` : `${rows.length} rows`,
      text,
    };
  } else {
    ld.size = `${rows.length} rows`;
  }
  return ld;
}

/**
 * JSON seguro dentro de XML y de HTML (en un <metadata> o un <script>): sin
 * `<`, `>` ni `&` literales, así que ningún dato cierra la etiqueta (`</script>`,
 * `]]>`, `-->`) ni se vuelve una entidad. Sigue siendo JSON válido.
 */
export function safeJSON(o) {
  return JSON.stringify(o)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
    .replace(/[\uFFFE\uFFFF]/g, '');
}

const ROOT = /^<svg\b[^>]*>/;

/**
 * Agrega <title> y <metadata> a un SVG terminado (sólo la raíz): el título
 * primero, después el <desc> que ya trae y el JSON-LD. Con un gráfico sin
 * título, el aria-label (que era el tipo, "bar") pasa a ser el nombre generado.
 */
export function withMeta(svg, spec) {
  if (typeof svg !== 'string') return svg;
  const root = ROOT.exec(svg);
  if (root && !spec.type) spec = { ...spec, type: (/ data-pa-type="([^"]*)"/.exec(root[0]) || [])[1] };
  if (spec.meta === false || spec.bare || !root || / aria-hidden="true"/.test(root[0])) return svg;
  const o = metaOptions(spec);
  const dm = /^<desc\b[^>]*>([\s\S]*?)<\/desc>/.exec(svg.slice(root[0].length));
  const desc = dm ? unesc(dm[1]) : '';
  const name = chartName(spec, desc);
  let head = root[0];
  const untitled = (spec.title === undefined || spec.title === null || spec.title === '') && (spec.ariaLabel === undefined || spec.ariaLabel === null || spec.ariaLabel === '');
  if (untitled) head = head.replace(/ aria-label="[^"]*"/, () => ` aria-label="${esc(name)}"`); // con función: «US$'000» lleva un patrón de reemplazo
  // Idioma de lo que lee un lector de pantalla: el que usó el dibujo, también si lo resolvió `locale: "auto"`.
  const lang = (/ data-pa-lang="([a-z]{2})"/.exec(head) || [])[1] ?? spec.locale;
  if (lang) head = head.replace('<svg', `<svg lang="${langOf(lang)}"`);
  if (!o) return head + svg.slice(root[0].length);
  // Sin `description`: el <desc> de al lado ya la dice (readMeta() la repone).
  const ld = datasetOf(spec, { name, rows: o.rows });
  const title = o.title ? `<title>${esc(name)}</title>` : '';
  const metadata = `<metadata class="pa-meta" data-type="application/ld+json">${safeJSON(ld)}</metadata>`;
  const rest = svg.slice(root[0].length);
  return dm
    ? head + title + dm[0] + metadata + rest.slice(dm[0].length)
    : head + title + metadata + rest;
}


/**
 * El JSON-LD de un gráfico para la página que lo contiene: el del SVG si lo
 * trae (`meta: true`), o armado del spec y del <desc> del SVG. null con `meta: false`.
 */
export function metaOf(svg, spec) {
  if (!spec || spec.meta === false) return null;
  const inSvg = readMeta(svg);
  if (inSvg) return inSvg;
  const d = /<desc\b[^>]*>([\s\S]*?)<\/desc>/.exec(String(svg));
  const description = d ? unesc(d[1]) : '';
  const rows = spec.meta && typeof spec.meta === 'object' && Number.isFinite(+spec.meta.rows) ? Math.max(0, Math.floor(+spec.meta.rows)) : META_ROWS;
  return datasetOf(spec, { name: chartName(spec, description), description, rows });
}

/** Lee el JSON-LD de un SVG (para páginas y pruebas). */
export function readMeta(svg) {
  const m = /<metadata class="pa-meta"[^>]*>([\s\S]*?)<\/metadata>/.exec(String(svg));
  if (!m) return null;
  const ld = JSON.parse(m[1]);
  const d = /<desc\b[^>]*>([\s\S]*?)<\/desc>/.exec(String(svg));
  if (d && d[1] && !ld.description) {
    // `description` va después de `name`, como en el objeto que arma datasetOf().
    const { '@context': c, '@type': t, name, ...rest } = ld;
    return { '@context': c, '@type': t, name, description: unesc(d[1]), ...rest };
  }
  return ld;
}

/** Quita el <metadata> de un SVG (la página ya lo lleva en su <head>). */
export const stripMeta = (svg) => String(svg).replace(/<metadata class="pa-meta"[^>]*>[\s\S]*?<\/metadata>/, '');

/**
 * El <head> de una página (toHTML, dashboard): <title> (el dado o el nombre
 * del primer gráfico), <meta name="description"> (las descripciones, hasta
 * ~300 caracteres) y un JSON-LD con los Dataset de sus gráficos (uno, o
 * varios en `@graph`). `lds`: lo que readMeta() leyó de cada SVG (null se salta).
 */
export function pageMeta(lds, { title, description, fallback = 'Charts', extra = [] } = {}) {
  const list = [...extra, ...lds].filter(Boolean);
  const name = title ?? list.find((d) => d.name)?.name ?? fallback;
  let about = description ?? list.map((d) => d.description).filter(Boolean).join(' ');
  if (about.length > 300) about = about.slice(0, 299).replace(/\s+\S*$/, '') + '…';
  const strip = ({ '@context': _c, ...d }) => d;
  const ld = list.length === 1 ? list[0] : list.length ? { '@context': 'https://schema.org', '@graph': list.map(strip) } : null;
  return `<title>${esc(name)}</title>`
    + (about ? `\n<meta name="description" content="${esc(about)}">` : '')
    + (ld ? `\n<script type="application/ld+json">${safeJSON(ld)}</script>` : '');
}
