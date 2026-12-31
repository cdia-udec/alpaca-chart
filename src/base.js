// alpaca-chart · base: plot(), configure() y pieles, sin ningún tipo de gráfico.
//
//   import { plot } from 'alpaca-chart/types/line';   // base + líneas y áreas
//
// Cada archivo de src/types/ registra sus tipos sobre esta base. Es la entrada
// para un empaquetador sin tree-shaking: una isla del navegador que dibuja
// líneas no carga redes, mapas ni tablas.
import { themeFor, colorMap, deepMerge, isColor, fontSpec, allowFontHosts, familyNames } from './theme.js';
import { withContext } from './context.js';
import { autoLocale, isEn, esEn } from './i18n.js';
import { ensureData, PlotError, fieldKind, fieldsOf, uniq, num, toRows, blank, colorField, entityField, resetKinds, yearRole, yearFormat, inferXY, aggregateName, asColumn, humanize } from './data.js';
import { facet, isFacet } from './facet.js';
import { rampHue } from './axes.js';
import { resolveIds, createFrame } from './frame.js';
import { el, text } from './svg.js';
import { wrap } from './text.js';
import { withMeta } from './meta.js';
import { parseDate, isDateLike } from './format.js';
import { inferType, inferSeries, inferWide, TYPES, normalizeType } from './infer.js';
import { resolveColorScale } from './colorscales.js';
import { applyAspect, fitAspect } from './aspect.js';
import { compactOptions, compactSvg } from './compact.js';
import { expandSkins, mergeSkins, cssVars, plotWithVars, paletteAlternatives, palettesToSkins, collectSkins, skinRules, stampRamps } from './skins.js';

// Los tipos se registran al importarse (src/types/*.js); el núcleo los trae todos.
export const RENDERERS = {};
const MAX_LEVELS = 24;
const MAX_CELLS = 250000; // celdas (x × y) de un mapa de calor; 3 000 filas con ids distintos pedían 9 millones y mataban el proceso

/** Cruces de categorías que crecen como producto (mapa de calor, radar, barras por serie): se rechazan antes de dibujar. */
function guardCells(s) {
  if (!['heatmap', 'radar', 'bar'].includes(s.type) || !Array.isArray(s.data) || s.data.length < 500) return;
  const str = (f) => (typeof f === 'string' ? f : undefined);
  let a, b;
  if (s.type === 'heatmap') {
    const nonNum = fieldsOf(s.data).filter((f) => fieldKind(s.data, f) !== 'number');
    a = str(s.x) ?? nonNum[0]; b = str(s.y) ?? nonNum.find((f) => f !== a);
  } else if (s.type === 'radar') { a = str(s.axis) ?? str(s.x); b = str(s.hue) ?? str(s.series); } else { a = str(s.x); b = str(s.series) ?? str(s.group); }
  if (!a || !b) return;
  const A = new Set(), B = new Set();
  for (const r of s.data) if (r && typeof r === 'object') { A.add(r[a]); B.add(r[b]); }
  if (A.size * B.size > MAX_CELLS) throw new PlotError(esEn(s.locale, `${A.size} × ${B.size} categorías (${a} × ${b}) son ${A.size * B.size} celdas: el máximo es ${MAX_CELLS}.`, `${A.size} × ${B.size} categories (${a} × ${b}) are ${A.size * B.size} cells: the maximum is ${MAX_CELLS}.`), esEn(s.locale, 'Agrupa o filtra los datos (`top`, `exclude`) antes de dibujar.', 'Group or filter the data (`top`, `exclude`) before drawing.'));
}

// Campos que nombran categorías (no medidas): una celda vacía no es una categoría "null".
const CAT_ROLES = ['x', 'y', 'series', 'hue', 'label', 'axis', 'from', 'to', 'group', 'sex', 'age', 'row'];
const KEEP_BLANKS = new Set(['table', 'gantt', 'choropleth', 'symbolmap', 'pointmap', 'flowchart', 'kpi', 'dendrogram', 'network', 'corr', 'hexbin']);
// Puntos y palabras: `x` e `y` son medidas y una `label` vacía es un punto sin rótulo; sólo la serie nombra categorías.
const SERIES_ONLY = new Set(['scatter', 'bubble', 'regplot', 'residplot', 'jointplot', 'pairplot', 'wordcloud']);
// Roles que sólo nombran grupos: un año o un código numérico vacío tampoco es un grupo "null".
const NAME_ROLES = ['series', 'hue', 'group', 'sex', 'axis', 'row', 'from', 'to'];
// Lo mismo con los ejes de una grilla y las partes de un total.
const NAME_ALSO = { heatmap: ['x', 'y'], donut: ['label'], waffle: ['label'], ribbon: ['label'] };
// Tipos con una fila o columna por valor de `x`: ahí un año vacío va en la suya.
const NAME_XY = { dumbbell: ['x'], box: ['x'], violin: ['x'], strip: ['x'], swarm: ['x'], point: ['x'] };

/** Filas con null/undefined/'' en un campo de categoría van juntas en "(sin dato)" (como en `facet`). De `path`, sólo el primer nivel: más abajo un vacío corta la rama (hierarchy.js). */
function blankCategories(s) {
  if (KEEP_BLANKS.has(s.type) || s.data == null) return;
  // Flujos: `from`/`to` (o source/target) se infieren por nombre aunque el spec no los diga.
  const flow = s.type === 'sankey' || s.type === 'chord' ? ['from', 'to', 'source', 'target'] : [];
  const roles = SERIES_ONLY.has(s.type) ? ['series', 'hue'] : CAT_ROLES;
  const names = new Set([...roles.filter((k) => NAME_ROLES.includes(k)).map((k) => s[k]), ...(NAME_ALSO[s.type] ?? []).map((k) => s[k]), ...flow]);
  const years = new Set((NAME_XY[s.type] ?? []).map((k) => s[k]));
  const fields = new Set([...roles.map((k) => s[k]), ...flow, ...(Array.isArray(s.path) ? s.path.slice(0, 1) : [])].filter((f) => typeof f === 'string'));
  if (!fields.size) return;
  let rows;
  try { rows = ensureData(s); } catch { return; } // el renderer dará el error con su pista
  if (rampHue(s, rows)) return; // color continuo: sin valor, sin color
  const hit = [...fields].filter((f) => rows.some((r) => blank(r[f])) && rows.some((r) => f in r) && (names.has(f) || fieldKind(rows, f) === 'category' || (years.has(f) && fieldKind(rows, f) === 'year')));
  if (!hit.length) return;
  const label = esEn(s.locale, '(sin dato)', '(no data)');
  s.data = rows.map((r) => (hit.some((f) => blank(r[f])) ? { ...r, ...Object.fromEntries(hit.filter((f) => blank(r[f])).map((f) => [f, label])) } : r));
}

/** Tipos con el tiempo en `x`: sus enteros de 1800 a 2100 son años y una fecha ilegible no se dibuja. */
const TIME_X = new Set(['line', 'area', 'bar', 'column', 'count', 'bump', 'alluvial', 'spark', 'waterfall', 'calendar']);

/** Con un eje de fechas o años, las filas cuya `x` no se puede leer ("N/D") quedan fuera (lint lo avisa). */
function dropUndated(s) {
  if (!TIME_X.has(s.type) || typeof s.x !== 'string' || !Array.isArray(s.data)) return;
  const kind = fieldKind(s.data, s.x);
  if (kind !== 'date' && kind !== 'year') return;
  const ok = (r) => (kind === 'date' ? isDateLike(r[s.x]) : Number.isFinite(num(r[s.x])));
  if (!s.data.every(ok)) s.data = s.data.filter(ok);
}

/** Donde `x` o `y` son medidas, un campo de años se escribe sin separador de miles (el formato no lo adivina por el valor). */
const YEAR_AXES = { scatter: 'xy', bubble: 'xy', regplot: 'xy', jointplot: 'xy', residplot: 'x', hexbin: 'xy', hist: 'x', kde: 'x', ecdf: 'x', ridgeline: 'x' };
function yearAxes(s) {
  for (const k of YEAR_AXES[s.type] ?? '') s[k + 'Format'] ??= yearFormat(s.data, s[k]);
  if (s.type === 'gantt' || s.type === 'dotplot') s.format ??= yearFormat(s.data, s.start ?? s.x);
}

const OPTION_ALIASES = [['textScale', ['fontScale', 'labelScale']], ['colorScale', ['cmap', 'colormap']], ['aggregate', ['estimator']], ['series', ['hue']]];

const NUMERIC = ['rowHeight', 'maxRadius', 'radius', 'midpoint'];
const DOMAINS = ['xDomain', 'yDomain', 'valueDomain'];

/** Tabla ancha (`y: ["revenue", "costs"]`): las series se leen «Revenue», «Costs»; las opciones que nombran una valen también con el campo. */
function wideNames(s) {
  if (!Array.isArray(s.y) || s.y.length < 2 || !['line', 'area', 'bar'].includes(s.type)) return;
  const nm = new Map(s.y.map((f) => [String(f), s.labelsFor?.[f] || humanize(f)])), one = (v) => (typeof v === 'string' ? nm.get(v) ?? v : v);
  for (const k of ['highlight', 'dashed', 'order', 'points', 'markers']) if (typeof s[k] === 'string' || Array.isArray(s[k])) s[k] = Array.isArray(s[k]) ? s[k].map(one) : one(s[k]);
  for (const k of ['colors', 'lineWidths', 'points']) if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) s[k] = Object.fromEntries(Object.entries(s[k]).map(([a, b]) => [one(a), b]));
}

/** Un dominio a medias (`[0, null]`) dejaba el gráfico en blanco: son dos números o dos fechas, o se dice qué falta. */
function checkDomain(k, s) {
  const d = s[k];
  if (Array.isArray(d) && d.length === 2 && d.every((v) => !blank(v) && (Number.isFinite(num(v)) || isDateLike(v)))) {
    s[k] = d.map((v) => (typeof v === 'string' && !isDateLike(v) ? num(v) : v)); // "8.000" vale 8000
    return;
  }
  throw new PlotError(esEn(s.locale, `\`${k}\` necesita sus dos extremos, [mín, máx]: llegó ${JSON.stringify(d)}.`, `\`${k}\` needs both ends, [min, max]: got ${JSON.stringify(d)}.`), esEn(s.locale, `Escribe \`${k}: [0, 100]\` con los valores que quieras, o quítalo: el eje se ajusta solo a los datos.`, `Write \`${k}: [0, 100]\` with your own values, or remove it: the axis fits the data by itself.`));
}

/** Normaliza el spec: tipo inferido, sinónimos de opciones y datos como filas. */
export function resolve(spec = {}) {
  if (!spec || typeof spec !== 'object') throw new PlotError('El spec debe ser un objeto.', 'plot({ data: [...], x: "campo", y: "campo" })');
  const s = withDefaults(spec);
  // `height` / `width` null, 0 o no numéricos valen como no dados (los tipos preguntan por undefined).
  for (const k of ['width', 'height']) if (k in s) { if (+s[k] > 0) s[k] = +s[k]; else delete s[k]; }
  // Medidas en px y centros de escala: "42" vale 42; lo que no es un número, como no dado.
  for (const k of NUMERIC) if (k in s && !Number.isFinite(s[k])) { const v = s[k] === null || typeof s[k] === 'object' ? NaN : num(s[k]); if (Number.isFinite(v)) s[k] = v; else delete s[k]; }
  for (const k of DOMAINS) if (s[k] != null) checkDomain(k, s);
  // refLines / annotations: un objeto suelto vale como lista de uno.
  for (const k of ['refLines', 'annotations']) if (s[k] != null && !Array.isArray(s[k]) && typeof s[k] === 'object') s[k] = [s[k]];
  if (Array.isArray(s.refLines)) s.refLines = s.refLines.map((r) => (typeof r?.y === 'string' && Number.isFinite(num(r.y)) ? { ...r, y: num(r.y) } : r));
  // Sinónimos de opciones: se resuelven aquí y cada renderer lee el nombre canónico.
  for (const [k, alts] of OPTION_ALIASES) if (s[k] === undefined) { const a = alts.find((n) => s[n] !== undefined); if (a) s[k] = s[a]; }
  if (typeof s.aggregate === 'string') s.aggregate = aggregateName(s.aggregate, s.locale);
  if (!s.series && colorField(s)) s.series = s.color;
  // Una red o un diagrama con sus conexiones en `edges`: valen como `data`.
  if (s.data === undefined && Array.isArray(s.edges)) s.data = s.edges;
  let type = s.type && s.type !== 'auto' ? String(s.type).trim().toLowerCase() : null;
  if (type) {
    const [t, extra] = normalizeType(type, s);
    type = t;
    for (const [k, v] of Object.entries(extra)) if (s[k] === undefined) s[k] = v;
  }
  // `plots` manda: otro `type` al lado es el de los paneles que no dicen el suyo.
  if (Array.isArray(s.plots) && type !== 'subplots') { if (type) s._childType = type; type = 'subplots'; }
  if (s.locale === 'auto') s.locale = autoLocale(s, Array.isArray(s.data) ? s.data : []);
  // "0,5%" ya viene en puntos: con format "percent" no se multiplica por 100.
  for (const [k, f] of [['format', s.y ?? s.value], ['yFormat', s.y], ['xFormat', s.x]]) {
    const o = typeof s[k] === 'string' ? { type: s[k] } : s[k];
    if (o?.type === 'percent' && o.scale === undefined && Array.isArray(s.data) && [].concat(f ?? (k === 'format' ? Object.keys(s.data[0] ?? {}) : [])).some((c) => s.data.some((r) => typeof r?.[c] === 'string' && /\d\s*%\s*$/.test(r[c])))) s[k] = { ...o, scale: 1 };
  }
  // Filas ya leídas por columna (decimales, orden de día y mes): todo lo que sigue ve lo mismo.
  if (Array.isArray(s.data) && s.data.some((r) => r && typeof r === 'object')) s.data = ensureData(s);
  if (typeof s.x === 'string' && Array.isArray(s.data)) {
    const as = (v) => asColumn(s.data, s.x, v);
    for (const k of ['annotations', 'refLines', 'xBands', 'spans']) if (Array.isArray(s[k])) s[k] = s[k].map((o) => (o && typeof o === 'object' ? { ...o, ...Object.fromEntries(['x', 'from', 'to'].filter((q) => q in o).map((q) => [q, as(o[q])])) } : o));
    if (Array.isArray(s.xDomain)) s.xDomain = s.xDomain.map(as);
    if (s.dashedFrom != null) s.dashedFrom = as(s.dashedFrom);
    for (const k of ['highlight', 'exclude']) if (Array.isArray(s[k])) s[k] = s[k].map(as); else if (typeof s[k] === 'string' || s[k] instanceof Date) s[k] = as(s[k]);
  }
  yearRole(s.time, s.facet ?? s.col, TIME_X.has(type) ? s.x : null);
  if (!type) {
    const data = s.items || (!s.data && (Array.isArray(s.linkage) || typeof s.text === 'string' || Array.isArray(s.text))) ? [] : ensureData(s);
    type = inferType(s, data);
    if (type === 'bar') { s.x ??= s.label; s.y ??= s.value; }
  }
  // Sin campos dados, una categoría sin usar que vuelve única cada fila es la serie; en una tabla ancha, cada medida lo es.
  if (['line', 'area', 'bar', 'column'].includes(type) && Array.isArray(s.data) && s.data.length && !s.y && !s.series && !s.time && !s.facet && !s.col && !s.label && !s.value) {
    const { x, y } = inferXY(s, s.data), series = s.x ? undefined : inferSeries(s.data, x, y);
    if (series) Object.assign(s, { x, y, series });
    else { const wide = inferWide(s.data, x); if (wide) Object.assign(s, { x, y: wide }); }
  }
  if (!Object.hasOwn(RENDERERS, type)) {
    // Un tipo que existe pero no se importó (entrada liviana): se dice cuál importar.
    if (TYPES.includes(type)) {
      const where = ['choropleth', 'symbolmap', 'pointmap'].includes(type) ? 'alpaca-chart/maps' : type === 'table' ? 'alpaca-chart/table' : 'alpaca-chart/core';
      throw new PlotError(esEn(s.locale, `El tipo "${type}" no está cargado en esta entrada.`, `Type "${type}" is not loaded in this entry.`), esEn(s.locale, `Importa '${where}' (o 'alpaca-chart', que trae todo).`, `Import '${where}' (or 'alpaca-chart', which has everything).`));
    }
    throw new PlotError(esEn(s.locale, `Tipo de gráfico "${s.type}" no soportado.`, `Chart type "${s.type}" is not supported.`), esEn(s.locale, `Usa uno de: ${TYPES.join(', ')} o "auto".`, `Use one of: ${TYPES.join(', ')} or "auto".`));
  }
  s.type = type;
  if (type === 'subplots') return s; // cada panel se resuelve solo
  wideNames(s);
  guardCells(s);
  blankCategories(s);
  dropUndated(s);
  if (Array.isArray(s.data)) yearAxes(s);
  // Una jerarquía de miles de niveles agota la pila o la memoria; nadie lee más de unos pocos.
  if (Array.isArray(s.path) && s.path.length > MAX_LEVELS) throw new PlotError(esEn(s.locale, `\`path\` tiene ${s.path.length} niveles: el máximo es ${MAX_LEVELS}.`, `\`path\` has ${s.path.length} levels: the maximum is ${MAX_LEVELS}.`), esEn(s.locale, 'Deja los niveles que se leen (2–4) o agrupa los datos antes.', 'Keep the levels people can read (2–4) or group the data first.'));
  // Idioma: las tablas sin `locale` lo reconocen del texto del spec, como `locale: "auto"`.
  if (s.locale === undefined && type === 'table') {
    s.locale = autoLocale(s, Array.isArray(s.data) ? s.data : []);
  }
  // Colormap divergente (RdBu, coolwarm…): centrada en 0 si los datos lo cruzan; si no, en el medio.
  const cs = resolveColorScale(s.colorScale);
  if (cs && cs.kind === 'diverging' && s.midpoint === undefined && s.diverging === undefined) {
    const vf = typeof s.colorScale === 'object' && s.colorScale.mid !== undefined ? null : s.value;
    if (typeof s.colorScale === 'object' && s.colorScale?.mid !== undefined) s.midpoint = +s.colorScale.mid;
    else if (vf && Array.isArray(s.data) && s.data.length && typeof s.data[0] === 'object') {
      const vs = s.data.map((r) => num(r[vf])).filter(Number.isFinite);
      if (vs.length) { let lo = Infinity, hi = -Infinity; for (const v of vs) { if (v < lo) lo = v; if (v > hi) hi = v; } s.midpoint = lo < 0 && hi > 0 ? 0 : (lo + hi) / 2; s._autoMid = true; }
    } else { s.diverging = true; s._autoMid = true; }
  }
  return s;
}

/**
 * Dibuja un gráfico y devuelve un SVG (texto). Funciona en Node y navegador.
 * Lanza PlotError con una pista de corrección si el spec no se puede dibujar.
 */
export function plot(spec) {
  // <title> y <metadata> (src/meta.js) sólo en el SVG de afuera: las pieles,
  // las variables CSS y las paletas alternativas vuelven a llamar a plot().
  if (depth > 0) return plotInner(spec);
  resetKinds();
  depth++;
  let out, typed = null;
  try { out = stampRamps(plotInner(spec, (s) => { typed = s; })); } finally { depth--; }
  if (!spec || typeof spec !== 'object') return out;
  const full = { ...DEFAULTS, ...spec };
  if (!(full.meta === false || full.bare)) {
    // Por omisión sólo cambia el aria-label; <title> y JSON-LD con `meta: true`.
    out = withMeta(out, { ...full, type: typed?.type ?? full.type });
  }
  // `compact`: el mismo dibujo en menos bytes (src/compact.js).
  const co = compactOptions(full.compact);
  return co ? compactSvg(out, co, { inlineCSS: full.baseCSS !== false }) : out;
}
let depth = 0;

function plotInner(spec, seen) {
  // Colores `var(--x, respaldo)`: los decide la página; se calcula con el respaldo.
  // Van antes que las pieles: cada pasada dibuja todas las pieles con colores
  // literales, y una elección de contraste distinta entre pieles es sólo un color.
  if (spec && typeof spec === 'object') {
    // Antes de withDefaults: ahí `colors` sólo deja pasar colores literales.
    const full = { ...DEFAULTS, ...spec };
    // `bare` con pieles: cada piel se dibuja aparte, con sus variables, para
    // que un `var(--x)` de la página quede como tal en todas (src/skins.js).
    if (full.bare && Array.isArray(full.skins) && full.skins.length) {
      const [specs, whens] = expandSkins(full);
      return mergeSkins(specs.map(plot), whens, { bare: true, style: !(typeof full.bare === 'object' && full.bare.skinCSS === false) });
    }
    const vars = cssVars(full);
    if (vars.size) return plotWithVars(full, vars, plot, !!full.bare);
  }
  // Paletas alternativas: se vuelven pieles (una por paleta, bajo [data-palette]).
  const alts = spec && typeof spec === 'object' ? paletteAlternatives({ ...DEFAULTS, ...spec }, familyNames()) : null;
  if (alts && alts.length > 1) {
    const { palettes: _p, ...rest } = spec;
    return plot({ ...rest, palettes: null, palette: alts[0], skins: palettesToSkins({ ...DEFAULTS, ...spec }, alts) });
  }
  const skins = spec && (spec.skins !== undefined ? spec.skins : DEFAULTS.skins);
  if (Array.isArray(skins) && skins.length) {
    const [specs, whens] = expandSkins({ ...spec, skins });
    return mergeSkins(specs.map(plot), whens);
  }
  let s = resolve(spec);
  // `aspect`: ancho y alto del formato (16:9, reel…) antes de dibujar.
  s = applyAspect(s);
  if (seen) seen(s);
  s = applyTime(s);
  s = applyExclude(s);
  const theme = themeFor(s);
  s = spotlight(s, theme);
  if (typeof s.empty === 'string' && s.empty && Array.isArray(s.data) && !s.data.length) return emptyChart(s, theme);
  const textScale = Math.max(0.5, Math.min(4, +(s.textScale ?? 1) || 1));
  const out = withContext({ textScale, locale: s.locale }, () => {
    // Cada dibujo (y cada panel) resuelve sus ids internos por su contenido.
    if (isFacet(s) && s.type !== 'subplots') return resolveIds(facet(s, theme, (p) => resolveIds(RENDERERS[s.type](p, themeFor(p)))));
    return resolveIds(RENDERERS[s.type](s, theme));
  });
  // Con `aspect`, la proporción es exacta aunque el contenido no haya cabido.
  const fitted = s._aspect ? fitAspect(out, s._aspect.width, s._aspect.height) : out;
  return s.inlineSize === false ? dropInlineSize(fitted) : fitted;
}

/** Cero filas con `empty: "…"`: título, línea base y una frase que dice qué pasó, en vez de un error. */
function emptyChart(s, theme) {
  return withContext({ textScale: 1, locale: s.locale }, () => {
    const frame = createFrame({ ...s, height: s.height ?? 280 }, theme);
    const area = frame.layout([]);
    const lines = wrap(s.empty, Math.min(area.w * 0.8, 380), 15, 500, 3);
    const y0 = area.y + area.h / 2 - (lines.length - 1) * 10;
    return resolveIds(frame.finish([
      el('line', { x1: area.x, x2: area.x + area.w, y1: area.y + area.h - 1, y2: area.y + area.h - 1, stroke: theme.axis, strokeWidth: 1.5 }),
      ...lines.map((l, i) => text(area.x + area.w / 2, y0 + i * 20, l, { fill: theme.lede, fontSize: 15, fontWeight: 500, textAnchor: 'middle' })),
    ], { desc: s.empty, type: s.type }));
  });
}

// Tipos donde `highlight` no es un color de serie: en el coroplético es un anillo
// (`highlightColor`), en tablas y KPI no hay series que teñir.
const NO_SPOT = new Set(['subplots', 'choropleth', 'table', 'kpi', 'heatmap', 'corr', 'clustermap']);

/**
 * El destacado de la marca: cuando `highlight` nombra una sola cosa, esa
 * cosa va en el acento del tema (magenta en Cantaria) y el resto se atenúa.
 * Entra por `colors`, así lo respetan marcas, leyendas y etiquetas de todos
 * los tipos. Un color fijado en `colors` manda; `highlightColor` lo cambia.
 */
function spotlight(s, theme) {
  if (s.highlight == null || NO_SPOT.has(s.type)) return s;
  const keys = [].concat(s.highlight);
  if (keys.length !== 1 || keys[0] == null) return s;
  const accent = s.highlightColor !== undefined ? s.highlightColor : theme.accent;
  if (!accent || !isColor(accent)) return s;
  const k = String(keys[0]);
  if (s.colors && s.colors[k]) return s;
  // `colors: "#hex"` (un solo color) sigue siendo el de lo demás.
  if (typeof s.colors === 'string') return { ...s, color: s.color ?? s.colors, colors: { [k]: accent } };
  return { ...s, colors: { ...(s.colors || {}), [k]: accent } };
}

/**
 * `inlineSize: false`: sin `max-width:100%;height:auto` en el style de la raíz,
 * para que el CSS de la página mande en el tamaño sin !important (el SVG
 * conserva width, height y viewBox).
 */
function dropInlineSize(svg) {
  return svg.replace(/^(<svg\b[^>]*?)\sstyle="([^"]*)"/, (m, head, st) => {
    const rest = st.split(';').filter((d) => d.trim() && !/^\s*(max-width|height)\s*:/.test(d)).join(';');
    return rest ? `${head} style="${rest}"` : head;
  });
}

/**
 * Las reglas de las pieles de unos gráficos `bare`, para escribirlas una vez
 * en la página (con `bare: { skinCSS: false }` cada SVG no las lleva):
 *
 *   const css = skinCSS(specs);   // ".pa-skins{--pa-k:#6e86c8}html.x .pa-skins{--pa-k:#0b3f8c}"
 *
 * Dibuja cada spec (en modo `bare`) y junta las variables: cada una va una
 * vez. Vacío si ningún color literal cambia entre pieles (los `var(--x)` de
 * la página no necesitan reglas).
 */
export { baseCSS } from './frame.js';

export function skinCSS(specs) {
  const list = collectSkins(() => {
    for (const s of [].concat(specs ?? [])) {
      if (!s || typeof s !== 'object') continue;
      plot({ ...s, bare: { ...(s.bare && typeof s.bare === 'object' ? s.bare : {}), skinCSS: false } });
    }
  });
  return skinRules(list);
}

// ── Configuración global ──────────────────────────────────────────────────
const DEFAULTS = {};

/**
 * Valores por defecto para TODOS los gráficos (el spec siempre gana):
 *   configure({ font: 'Poppins', textScale: 1.5, locale: 'en', theme: 'noche', palette: 'okabe-ito' })
 * `font` acepta un nombre de Google Fonts, una pila CSS o { family, import }.
 * `textScale` multiplica todos los textos (1.5, 2…) y el layout se recalcula.
 * configure() sin argumentos devuelve la configuración actual; configure(null) la borra.
 */
export function configure(options) {
  if (options === null) { for (const k of Object.keys(DEFAULTS)) delete DEFAULTS[k]; return {}; }
  if (options) {
    const { fontHosts, ...rest } = options;
    if (fontHosts) allowFontHosts(fontHosts);
    for (const k of Object.keys(rest)) if (k !== '__proto__') DEFAULTS[k] = rest[k];
  }
  return { ...DEFAULTS };
}

function withDefaults(spec) {
  const s = { ...DEFAULTS, ...spec };
  for (const k in DEFAULTS) if (s[k] === undefined) s[k] = DEFAULTS[k]; // `theme: undefined` (props sin valor) no borra el de configure()
  // Datos en columnas, encabezado + filas o CSV → filas (una vez por objeto).
  if (s.data !== undefined) s.data = toRows(s.data);
  // Colores fijados por entidad: solo colores CSS válidos (viajan a atributos y al tooltip).
  if (s.colors && typeof s.colors === 'object') s.colors = Object.fromEntries(Object.entries(s.colors).filter(([, c]) => isColor(c)));
  // Tema global + tema del spec: el del spec se fusiona en profundidad sobre el global.
  if (DEFAULTS.theme && spec.theme && typeof spec.theme === 'object' && spec.theme.extends === undefined) {
    s.theme = typeof DEFAULTS.theme === 'string' ? { ...spec.theme, extends: DEFAULTS.theme } : deepMerge(DEFAULTS.theme, spec.theme);
  }
  // `font`: atajo de theme.font (familia + URL para cargarla).
  const f = fontSpec(s.font);
  if (f) {
    const base = s.theme && typeof s.theme === 'object' ? s.theme : { extends: s.theme || undefined };
    s.theme = { ...base, font: { ...(base.font || {}), ...f } };
  }
  return s;
}

const TIME_AXIS = new Set(['line', 'area', 'ecdf']);

/** Valores ordenados del campo `time` (para sliders y animación). */
export function timeValues(spec) {
  const s = spec.type ? spec : resolve(spec);
  if (!s.time) return [];
  // Subplots: los periodos de todos los paneles que tienen el campo.
  const data = s.type === 'subplots' ? [s, ...s.plots].flatMap((p) => (p && p.data !== undefined ? toRows(p.data) : [])).filter((r) => r && s.time in r) : ensureData(s);
  const k = fieldKind(data, s.time);
  const vals = uniq(data.map((r) => r[s.time]).filter((v) => v !== null && v !== undefined && v !== ''));
  return vals.sort((a, b) => (k === 'date' ? parseDate(a) - parseDate(b) : k === 'year' || k === 'number' ? num(a) - num(b) : 0));
}

/**
 * `time`: en gráficos que no tienen el tiempo en el eje x,
 * muestra un solo periodo (`timeValue`, por defecto el último). El periodo se
 * agrega a la bajada; en el navegador, render() suma un slider con "play".
 */
function applyTime(s) {
  if (!s.time || s.type === 'subplots' || TIME_AXIS.has(s.type) || s.x === s.time) return s;
  const vals = timeValues(s);
  if (!vals.length) return s;
  const as = (v) => asColumn(s.data, s.time, v);
  const cur = s.timeValue != null ? as(s.timeValue) : vals[vals.length - 1];
  const all = ensureData(s);
  const data = all.filter((r) => String(r[s.time]) === String(cur));
  const label = String(cur);
  // Periodo de comparación para variaciones (treemap y otros): el anterior, o el primero con compare: "first".
  const idx = vals.findIndex((v) => String(v) === String(cur));
  const pv = s.compare === 'first' ? vals[0] : s.compare !== undefined && s.compare !== 'previous' && s.compare !== false ? as(s.compare) : vals[idx - 1];
  const _prev = s.compare !== false && pv !== undefined && String(pv) !== String(cur) ? { data: all.filter((r) => String(r[s.time]) === String(pv)), label: String(pv) } : undefined;
  return { ...s, data, colors: stableColors(s, all), subtitle: s.subtitle ? `${s.subtitle} · ${label}` : label, _prev };
}

/** El spec con las filas que el gráfico dibuja: su periodo (`time`) y sin lo excluido. */
export const shownSpec = (s) => applyExclude(applyTime(s));

/** Resumen de las filas repetidas cuando el spec no lo dice: media en mapas, radar y con intervalo; suma en el resto. */
export const aggregateOf = (s) => s.aggregate ?? (['choropleth', 'symbolmap', 'radar'].includes(s.type) || (['bar', 'line', 'area'].includes(s.type) && ((s.errorbar && s.errorbar !== 'none') || s.ci === true || typeof s.ci === 'number' || (s.band && s.band.lower && s.band.upper))) ? 'mean' : 'sum');

/**
 * `exclude: ["Maule"]` (o shift + clic en la leyenda): quita esas entradas y
 * recalcula ejes, participaciones y layout con lo que queda. Los colores no
 * se mueven y las entradas excluidas siguen en la leyenda, apagadas.
 */
function applyExclude(s) {
  const ex = s.exclude == null || s.exclude === false ? [] : [].concat(s.exclude).map(String);
  if (!ex.length || s.type === 'subplots') return s;
  // Tabla ancha: y: ["ingresos", "costos"] → se excluyen columnas.
  if (Array.isArray(s.y) && !s.series) {
    // Por el nombre del campo o por el que se lee en la leyenda («costs» o «Costs»).
    const name = (k) => s.labelsFor?.[k] || humanize(k), gone = (k) => ex.includes(String(k)) || ex.includes(name(k));
    const keep = s.y.filter((k) => !gone(k));
    if (!keep.length || keep.length === s.y.length) return s;
    const cmap = colorMap(s.y.map(name), themeFor(s), s.colors);
    return { ...s, y: keep, colors: { ...Object.fromEntries(cmap), ...(s.colors || {}) }, _excluded: s.y.filter(gone).map(name) };
  }
  const f = entityField(s);
  // Sin serie, estos tipos excluyen por su eje de nombres (pasos, grupos, días); no hay leyenda que apagar.
  const axis = { waterfall: s.x, ridgeline: s.y, calendar: s.x, bar: s.x, dumbbell: s.x, choropleth: s.key, symbolmap: s.key }[s.type];
  if ((!f && !axis) || s.items) return s;
  const all = ensureData(s);
  if (typeof axis === 'string' && !(f && all.some((r) => ex.includes(String(r[f]))))) {
    const keep = all.filter((r) => !ex.includes(String(r[axis])));
    return keep.length && keep.length < all.length ? { ...s, data: keep } : s;
  }
  if (!f) return s;
  if (!all.length || !(f in all[0])) return s;
  const keep = all.filter((r) => !ex.includes(String(r[f])));
  if (!keep.length || keep.length === all.length) return s;
  const present = new Set(all.map((r) => String(r[f])));
  return { ...s, data: keep, colors: { ...stableColors(s, all), ...(s.colors || {}) }, _excluded: ex.filter((v) => present.has(v)), _alone: present.size - ex.filter((v) => present.has(v)).length === 1 ? String(keep[0][f]) : null };
}

/**
 * Colores fijos por entidad a lo largo de TODOS los periodos: al mover el
 * slider, "Minería" sigue siendo índigo aunque cambie su tamaño o su orden.
 */
function stableColors(s, all) {
  // En flujos (sankey), el nodo de origen.
  const idf = entityField(s) ?? s.from;
  if (!idf || !all.length || !(idf in all[0])) return s.colors;
  const vf = s.value ?? (typeof s.y === 'string' ? s.y : null);
  const tot = new Map();
  for (const r of all) {
    const k = String(r[idf]);
    tot.set(k, (tot.get(k) || 0) + (vf && Number.isFinite(num(r[vf])) ? Math.abs(num(r[vf])) : 1));
  }
  const keys = [...tot.keys()].sort((a, b) => tot.get(b) - tot.get(a));
  const cmap = colorMap(keys, themeFor(s), s.colors);
  return { ...Object.fromEntries(cmap), ...(s.colors || {}) };
}


/** Suma un tipo de gráfico (lo usan 'alpaca-chart/maps' y 'alpaca-chart/table'). */
export function registerRenderer(type, fn) {
  RENDERERS[type] = fn;
}

export { withDefaults };
export { registerTheme, themeFor, themes, palettes, ramps, paletteFamilies, familyColors } from './theme.js';
export { makeFormat, formatNumber, formatCompact } from './format.js';
export { PlotError } from './data.js';
export { TYPES };
export default plot;
