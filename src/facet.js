// Small multiples (seaborn: col / col_wrap, y row × col): un panel por valor de
// `facet`, o una grilla `row` × `col`, con escalas, categorías y colores
// compartidos y una sola leyenda. Es la alternativa correcta a 8 líneas
// enredadas o a un doble eje.
import { el, g, text } from './svg.js';
import { createFrame } from './frame.js';
import { colorMap, scaleMap, themeFor, readable } from './theme.js';
import { ensureData, requireField, uniq, fieldKind, num, blank, entityField, PlotError, ordinalOrder } from './data.js';
import { niceDomain } from './scale.js';
import { objList, rampHue } from './axes.js';
import { truncate } from './text.js';
import { withContext, ctx } from './context.js';
import { esEn as T, say } from './i18n.js';
import { fieldName, panelsText } from './meta.js';
import { sharedUnit, dateNames } from './format.js';

const LINE_LIKE = new Set(['line', 'area', 'kde', 'ecdf', 'point', 'regplot', 'residplot']);
// Se leen bien en paneles angostos (165 px): con más de seis paneles, más columnas.
const SLIM = new Set(['line', 'area', 'scatter', 'bubble', 'hist', 'kde', 'ecdf', 'regplot', 'donut', 'pie']);
const LINE_TITLES = new Set(['line', 'area']); // sólo titulan sus ejes si el spec lo pide
const MAX_PANELS = 100;

/** `row` nombra una faceta en todos los tipos salvo la cinta, donde es su campo de filas. */
export const rowFacet = (spec) => (spec.type !== 'ribbon' && typeof spec.row === 'string' ? spec.row : undefined);
export const isFacet = (spec) => !!(spec.facet || spec.col || rowFacet(spec));

/** Alto de un SVG ya dibujado. */
export const heightOf = (svg, or = 0) => +((/^<svg\b[^>]*?\sheight="([\d.]+)"/.exec(svg) || [])[1]) || or;

/**
 * Un SVG terminado como panel de otro, en (x, y): sin el estilo responsivo de
 * su raíz y sin las reglas de interacción que el SVG de afuera ya trae. `i`: el
 * número del panel, para que el navegador sepa a cuál le toca un clic.
 */
export const nest = (svg, x, y, i) => svg
  .replace(/^<svg /, `<svg x="${x.toFixed(1)}" y="${y.toFixed(1)}" ${i === undefined ? '' : `data-pa-panel="${i}" `}`)
  .replace(/^(<svg\b[^>]*?) style="[^"]*"/, '$1'); // sólo el de la raíz (con `bare` la raíz no lo trae y el primero sería de una marca)

/** Dominio común de varios paneles, en números redondos; si redondear deja más de un cuarto vacío, con pasos más finos. */
export function snugDomain([a, b], count) {
  const d = niceDomain(a, b, count);
  if (b - a >= 0.75 * (d.max - d.min)) return [d.min, d.max];
  const e = niceDomain(a, b, 10);
  return [e.min, e.max];
}

/** Un SVG sin sus últimos `px` de alto (la franja del eje x que un panel interior no rotula). */
export const crop = (svg, px) => (px > 0 ? svg.replace(/^<svg\b[^>]*>/, (tag) => tag.replace(/(\sviewBox="[-\d.]+ [-\d.]+ [\d.]+ )([\d.]+)"/, (_, a, h) => `${a}${+(h - px).toFixed(2)}"`).replace(/(\sheight=")([\d.]+)"/, (_, a, h) => `${a}${+(h - px).toFixed(2)}"`)) : svg);

/** Tema de un panel: el mismo, con el título de un panel (no el de un gráfico). */
export const panelTheme = (theme) => ({ ...theme, type: { ...(theme.type || {}), title: Math.min(13.5, theme.type?.title ?? 13.5), titleWeight: 600 } });

export function facet(spec, theme, renderOne) {
  const data = ensureData(spec);
  const L = (es, en) => T(spec.locale, es, en);
  const f = spec.facet ?? spec.col;
  const rf = rowFacet(spec);
  if (f) requireField(data, f, 'facet');
  if (rf) requireField(data, rf, 'row');
  // Filas sin valor en el campo no son un panel "null"/"undefined": van juntas en "(sin dato)".
  const noData = L('(sin dato)', '(no data)');
  const valueOf = (r, k) => (blank(r[k]) ? noData : String(r[k]));
  const keysOf = (k, order) => {
    if (!k) return [null];
    let ks = uniq(data.map((r) => valueOf(r, k)));
    const kind = fieldKind(data, k);
    if (kind === 'year' || kind === 'number') ks.sort((a, b) => (a === noData ? 1 : b === noData ? -1 : num(a) - num(b)));
    if (Array.isArray(order)) { const o = order.map(String); ks = [...o.filter((v) => ks.includes(v)), ...ks.filter((v) => !o.includes(v))]; }
    return ks;
  };
  const colKeys = keysOf(f, spec.facetOrder), rowKeys = keysOf(rf, spec.rowOrder);
  if (colKeys.length * rowKeys.length > MAX_PANELS) {
    throw new PlotError(L(`${colKeys.length * rowKeys.length} paneles: el máximo es ${MAX_PANELS}.`, `${colKeys.length * rowKeys.length} panels: the maximum is ${MAX_PANELS}.`), L('Filtra los datos, o divide por un campo con menos valores.', 'Filter the data, or split by a field with fewer values.'));
  }

  // Colores globales: la misma serie (o parte de una dona) tiene el mismo color en todos los paneles.
  // Un treemap de un nivel va de un solo tono (sus teselas llevan el nombre): ni colores ni leyenda.
  const plain = spec.type === 'treemap' && !spec.group && spec.colorBy !== 'label' && [].concat(spec.path ?? []).length < 2;
  const sf = plain ? undefined : entityField(spec);
  const colors = { ...(spec.colors || {}) };
  let legend = null, nSeries = 0;
  // Una medida como color no son series: la rampa común sale de la primera pasada.
  if (sf && data.length && !rampHue(spec, data) && Object.prototype.hasOwnProperty.call(data[0], sf)) {
    let sk = uniq(data.map((r) => String(r[sf])));
    const likert = spec.stack === 'diverging';
    if (likert) sk = Array.isArray(spec.order) ? spec.order.map(String).filter((k) => sk.includes(k)) : ordinalOrder(sk) ?? sk;
    nSeries = sk.length;
    const cm = likert ? scaleMap(sk, theme, spec) : colorMap(sk, theme, spec.colors);
    for (const k of sk) colors[k] = cm.get(k);
    legend = sk.length > 1 ? sk.map((k) => ({ label: k, color: cm.get(k), shape: LINE_LIKE.has(spec.type) ? 'line' : 'square' })) : [];
  }

  const gap = spec.panelGap ?? 18;
  const fullW = createFrame({ ...spec, height: 200 }, theme).layout([]).w;
  const fitW = (w) => Math.max(1, Math.floor((fullW + gap) / (w + gap)));
  // Grilla de dos campos: una columna por valor de `col`. Si no caben (menos
  // de 120 px por panel, un teléfono), los paneles van en fila corrida con los dos nombres.
  const cross = !!rf && colKeys.length <= fitW(120);
  const cells = [];
  for (const rk of rowKeys) for (const ck of colKeys) {
    const rows = data.filter((r) => (!f || valueOf(r, f) === ck) && (!rf || valueOf(r, rf) === rk));
    if (rows.length || cross) cells.push({ rk, ck, data: rows, title: [rk, ck].filter((v) => v !== null).join(' · ') });
  }
  const n = cells.length;

  const multiSeries = nSeries > 1;
  const base = {
    ...spec, facet: undefined, col: undefined, row: spec.type === 'ribbon' ? spec.row : undefined, title: undefined, subtitle: undefined, source: undefined, height: undefined,
    padding: 0, aspect: undefined, _aspect: undefined, colors, legend: false, theme: panelTheme(theme), palette: undefined, ariaLabel: undefined, _domains: undefined, _measure: undefined, _headerMin: undefined, _inset: undefined, _panel: true, _pinned: spec._pinned ?? spec.colors ?? {}, _sizeKey: spec.legend !== false, baseCSS: false, fontImport: false, _noTable: multiSeries,
    _maxTips: Math.ceil(20000 / n), // el índice de tooltips se reparte entre los paneles
    // En un waffle `columns` son cuadros por fila; con facetas, paneles.
    ...(spec.type === 'waffle' ? { columns: undefined } : {}),
    // Con varias series por panel manda la leyenda; un punto no repite el nombre de su panel.
    labels: spec.panelLabels ?? ((multiSeries && LINE_LIKE.has(spec.type)) || (/^(scatter|bubble)$/.test(spec.type) && !spec.label) ? false : spec.labels),
  };

  // Primera pasada con TODOS los datos: lo que los paneles tienen que compartir
  // (categorías y su orden, orientación, escala de color) y la leyenda que un
  // gráfico solo habría dibujado (la barra de color de un mapa de calor).
  // Columnas: las pedidas se respetan hasta paneles de 150 px; las automáticas,
  // hasta 220 (o 200 si así caben todos en una fila, sin dejar un hueco).
  const asked = (typeof spec.columns === 'number' ? spec.columns : undefined) ?? spec.colWrap ?? spec.col_wrap;
  const fit = asked !== undefined ? fitW(150) : fitW(220);
  let cols = cross ? colKeys.length : Math.max(1, Math.min(n, asked ?? Infinity, fit));
  if (!cross && asked === undefined && n > cols) {
    if (n % cols && n <= fitW(200)) cols = n;
    else {
      // Las columnas que dejan menos huecos; a igual número, las más. Con más de doce paneles, las más aunque quede media fila libre.
      const holes = (c) => c * Math.ceil(n / c) - n;
      const last = Math.min(n, SLIM.has(spec.type) && (n > 6 || (cols === 1 && n > 3)) ? fitW(165) : cols);
      // En un teléfono, cuatro paneles o más de los que se leen angostos van de a dos: una sola columna no deja compararlos.
      for (let c = Math.max(2, cols - 1), best = Infinity; c <= last; c++) if (holes(c) <= best || (n > 12 && holes(c) <= c / 2)) { best = holes(c); cols = c; }
    }
  }
  const guessW = Math.floor((fullW - gap * (cols - 1)) / cols);
  // Mide un panel sin dibujarlo: lo que el tipo cuenta de sí (`_domains`) y su alto.
  const measureOne = (over) => { const d = {}; try { d.height = heightOf(renderOne({ ...base, ...over, _domains: d, _measure: true })); } catch { d.failed = true; /* se dirá al dibujarlo */ } return d; };
  const probe = (rows) => measureOne({ data: rows, width: guessW, _minWidth: Math.min(240, guessW) });
  let whole = probe(data);
  if (whole.v || whole.vals) {
    const ds = cells.map((c) => probe(c.data));
    // Un mapa: los cortes por cuantiles salen de los valores de todos los paneles, y «sin dato» si falta en alguno.
    if (whole.vals) { base._vAll = ds.flatMap((d) => d.vals || []); base._gap = ds.some((d) => d.gap); }
    // Una escala de color para todos: del menor al mayor valor de cualquier panel.
    const vs = ds.map((d) => d.v).filter((v) => v && Number.isFinite(v[0]));
    if (vs.length) base._vDomain = [Math.min(...vs.map((v) => v[0])), Math.max(...vs.map((v) => v[1]))];
    if (vs.length || base._gap) whole = probe(data);
  }
  const shareY = spec.sharey ?? spec.shareY ?? true;
  const shareX = spec.sharex ?? spec.shareX ?? true;
  const share = { ...(whole.share || {}) };
  if (!shareX) { delete share._cats; delete share.order; delete share._xs; delete share._bins; }
  Object.assign(base, Object.fromEntries(Object.entries(share).filter(([k]) => base[k] === undefined)));
  // Una línea o una meta sobre barras: la leyenda dice cuál es cuál (el total de un pareto es de cada panel).
  const over = spec.line || spec.pareto || spec.target ? (whole.legend || []).filter((it) => !legend || it.shape === 'line').map((it) => ({ ...it, label: String(it.label).replace(/ \(100% = .*$/, '') })) : [];
  if (!legend) legend = (whole.legend || []).filter((it) => it && it.type);
  legend = [...legend, ...over];
  // Líneas de una serie en la misma escala: detrás de cada panel van las de los
  // demás, en lana, para comparar sin saltar (`context: false` las quita).
  const ghosts = /^(line|area)$/.test(spec.type) && spec.context !== false && !multiSeries && !cross && n > 1 && n <= 16 && (spec.sharey ?? spec.shareY ?? true) === true && spec.connect !== false && spec.mark !== 'column';
  if (ghosts && spec.legend !== false && !legend.length) legend.push({ label: L('Los demás paneles', 'The other panels'), color: theme.dim, shape: 'line' });
  // Los títulos de los ejes son los mismos en todos los paneles: se dicen una
  // vez, sobre y bajo la grilla, y ningún trazado les cede alto.
  const titles = whole.titles || (LINE_TITLES.has(spec.type) ? { x: spec.xLabel, y: spec.yLabel } : {});
  if (titles.x || titles.y) { base.xLabel = ''; base.yLabel = ''; whole = probe(data); }

  const frame = createFrame({ ...spec, height: 200, type: spec.type }, theme, { width: 720 });
  const area = frame.layout(legend);

  // Con `aspect` o `height` el alto total está dado: las columnas que dejan
  // paneles más cerca de 3:2 (y menos huecos) y el alto que lo llena.
  const total = spec._aspect?.height ?? (+spec.height > 0 ? +spec.height : 0);
  const X = ctx.textScale;
  const colHead = cross && f ? Math.round(22 * X) : 0, rowHead = cross ? Math.round(24 * X) : 0;
  const titleY = titles.y ? Math.round(20 * X) : 0, titleX = titles.x ? Math.round(18 * X) : 0;
  const top = area.y + titleY + colHead;
  const availH = total ? total - top - titleX - frame.chrome : 0;
  if (total && !cross && !(asked !== undefined && asked <= fit)) {
    let best = Infinity;
    // Cuenta el trazado: el panel menos su nombre, el eje y sus títulos.
    const deco = Math.round(76 * X);
    for (let c = 1; c <= Math.min(n, fitW(150)); c++) {
      const r = Math.ceil(n / c);
      const w = (area.w - gap * (c - 1)) / c, h = Math.max(1, (availH - gap * (r - 1)) / r - deco);
      const score = (h < 60 ? 2 : 0) + Math.abs(Math.log(w / h / 1.5)) + (2 * (r * c - n)) / c;
      if (score < best) { best = score; cols = c; }
    }
  }
  const pw = (area.w - gap * (cols - 1)) / cols;
  const rows = Math.ceil(n / cols);
  base.width = Math.floor(pw);
  base._minWidth = Math.min(240, Math.floor(pw));

  // `panelNote`: una línea bajo el nombre del panel (un campo o una función).
  const notes = cells.map((c) => {
    const note = typeof spec.panelNote === 'function' ? spec.panelNote(c.title, c.data) : spec.panelNote ? c.data.map((r) => r[spec.panelNote]).find((v) => !blank(v)) : undefined;
    return note !== undefined && note !== null ? String(note) : undefined;
  });
  const nameOf = dateNames(cells.map((c) => c.title), spec.locale); // un panel por mes: «ene 2024»
  const titleOf = (c) => (cross ? undefined : nameOf(c.title));

  // Encabezados parejos: una nota (o un nombre que salta de línea) no le quita
  // alto al trazado de su panel. Todos los paneles llevan el encabezado más
  // alto: mismos píxeles por unidad en todos y ningún panel encima del de abajo.
  const themeP = themeFor(base);
  const topOf = (title, subtitle) => createFrame({ ...base, height: 200, title, subtitle }, themeP).top;
  const tallest = () => Math.max(...cells.map((c, i) => topOf(titleOf(c), notes[i])));
  const headTop = tallest();
  base._headerMin = headTop;
  base._minHeight = 40;
  // El alto por defecto es el del trazado: el nombre del panel se suma.
  const perRow = (h) => Math.max(100, Math.floor((h - gap * (rows - 1) - rowHead * rows) / rows));
  let ph = spec.panelHeight !== undefined ? spec.panelHeight + (headTop - Math.min(...cells.map((c) => topOf(titleOf(c), undefined))))
    : total ? perRow(availH) : Math.round(Math.min(340, Math.max(180, pw * 0.72)) + headTop);
  ph = Math.ceil(ph);
  // Un tipo que se mide por su contenido (barras horizontales, mapas de calor) pide su alto: el del panel más alto.
  if (whole.fits && !total && spec.panelHeight === undefined) {
    const hs = cells.filter((c) => c.data.length).map((c) => measureOne({ data: c.data, title: titleOf(c) }).height || 0);
    ph = Math.ceil(Math.max(120, ...hs));
  }
  base.height = ph;

  // Escalas compartidas: una pasada para conocer el dominio de cada panel.
  // `true`: una para todos; "row" / "col": una por fila o por columna; false: cada uno la suya.
  const groupOf = (mode, i) => (mode === 'row' ? Math.floor(i / cols) : mode === 'col' ? i % cols : 0);
  const yDom = cells.map(() => spec.yDomain), xDom = cells.map(() => spec.xDomain);
  // Un tipo sin ejes que compartir (dona, radar, árbol) no necesita la pasada.
  const hasAxes = whole.failed || whole.x || whole.y;
  if (hasAxes) {
    const ds = cells.map((c, i) => (c.data.length ? measureOne({ data: c.data, title: titleOf(c), subtitle: notes[i] }) : {}));
    if (ds.some((d) => d.share?._neg)) base._neg = true; // cifras bajo una barra negativa: su lugar, en todos los paneles
    // Una sola forma de escribir las cifras: ni «5.000» en un panel y «15 mil» en otro.
    const sameNumbers = (axis, keys) => {
      const tops = ds.filter((d) => d[axis]).map((d) => Math.max(Math.abs(d[axis][0]), Math.abs(d[axis][1]))).filter((v) => v > 0);
      const [key, fmt] = keys.map((k) => [k, spec[k]]).find(([, v]) => v !== undefined) ?? [keys[keys.length - 1], {}];
      const type = typeof fmt === 'string' ? fmt : fmt?.type;
      if (tops.length < 2 || typeof fmt === 'function' || !(type === undefined || /^(number|compact|currency)$/.test(type))) return;
      const peak = Math.max(...tops);
      base[key] = { ...(typeof fmt === 'string' ? { type } : fmt), ...(peak > 1e5 ? { _peak: peak } : {}), _unit: sharedUnit(tops, spec.locale, type === 'compact') };
    };
    if (/^(line|area|bar|box|violin|strip|swarm|point|scatter|bubble|regplot)$/.test(spec.type) && !spec.index) sameNumbers('y', ['yFormat', 'format']);
    if (/^(scatter|bubble|regplot)$/.test(spec.type)) sameNumbers('x', ['xFormat']);
    const merge = (axis, mode, out, nice) => {
      const by = new Map();
      ds.forEach((d, i) => { if (d[axis]) { const k = groupOf(mode, i), v = by.get(k); by.set(k, v ? [Math.min(v[0], d[axis][0]), Math.max(v[1], d[axis][1])] : d[axis]); } });
      ds.forEach((_, i) => { const v = by.get(groupOf(mode, i)); if (v) out[i] = nice ? nice(v) : v; });
    };
    if (shareY === 'span' && !spec.yDomain && spec.yScale !== 'log' && ds.some((d) => d.y)) {
      // Mismo largo en todos, cada uno con su piso: una pendiente dice el mismo
      // cambio en cada panel aunque los niveles no se parezcan. Un panel sin
      // valores (todo nulo) no cuenta ni se rellena: queda vacío.
      const step = niceDomain(0, Math.max(...ds.filter((d) => d.y).map((d) => d.y[1] - d.y[0])) || 1, 4).step;
      const lo = ds.map((d) => (d.y ? Math.floor(d.y[0] / step) * step : null));
      const span = Math.max(...ds.map((d, j) => (d.y ? Math.ceil(d.y[1] / step) * step - lo[j] : 0)));
      lo.forEach((l, i) => { yDom[i] = l === null ? undefined : [l, l + span]; });
    } else if (shareY && !spec.yDomain) merge('y', shareY, yDom, spec.yScale === 'log' ? null : (d) => snugDomain(d, 4));
    if (shareX && !spec.xDomain) merge('x', shareX, xDom);
  }

  const panelOf = (c, i) => ({ ...(ghosts ? { _ghosts: cells.filter((o) => o !== c && o.data.length).map((o) => o.data) } : {}), data: c.data, title: titleOf(c), subtitle: notes[i], yDomain: yDom[i], xDomain: xDom[i] });

  // Los rótulos de un eje compartido van sólo afuera: el y (o los nombres de
  // las filas) en la primera columna, el x en el último panel de cada columna.
  const outerY = shareY === true || shareY === 'row', outerX = (shareX === true || shareX === 'col') && !spec.horizontal && !share.horizontal;
  const sameRows = shareX === true && !!(share.horizontal || share._ys);
  const context = (i) => ({ noY: outerY && i % cols > 0, noX: outerX && i + cols < n, noCats: sameRows && i % cols > 0 });
  // Los trazados, del mismo tamaño y alineados: cada panel cede lo que falte
  // hasta el que más reserva por lado (`_inset`). El ancho que piden las marcas
  // del eje y se paga una vez, en la primera columna.
  const widths = Array(cols).fill(Math.floor(pw)), insets = cells.map(() => [0, 0, 0, 0]), xPads = cells.map(() => 0);
  const sizeOf = (i) => ({ width: widths[i % cols], _minWidth: Math.min(240, widths[i % cols]) });
  const xShared = xDom.some(Boolean);
  let gaps = [];
  if (hasAxes || sameRows) {
    let drawn = [], first = [], rest = [];
    const most = (list, fn) => Math.max(0, ...list.map(fn));
    for (let pass = 0; pass < 6; pass++) {
      const ds = cells.map((c, i) => (c.data.length ? withContext(context(i), () => measureOne({ ...panelOf(c, i), ...sizeOf(i), _xShared: xShared })) : {}));
      gaps = ds.map((d) => d.gaps);
      drawn = cells.map((c, i) => i).filter((i) => gaps[i]);
      first = drawn.filter((i) => i % cols === 0); rest = drawn.filter((i) => i % cols);
      if (!drawn.length) break;
      drawn.forEach((i) => { xPads[i] = most(i % cols ? rest : first, (j) => ds[j].xPad || 0); });
      const G = rest.length && first.length ? Math.max(0, Math.round(most(first, (i) => gaps[i][3]) + xPads[first[0]] - most(rest, (i) => gaps[i][3]) - xPads[rest[0]])) : 0;
      const w = Math.floor((area.w - gap * (cols - 1) - G) / cols);
      if (w < 60 || Math.abs(widths[0] - w - G) < 1) break;
      widths.fill(w); widths[0] = w + G;
      if (!sameRows) break; // sólo el tope de los nombres de fila depende del ancho
    }
    if (drawn.length) { for (const s of [0, 1, 2]) evenOut(gaps, insets, s, drawn); evenOut(gaps, insets, 3, first); evenOut(gaps, insets, 3, rest); }
    // Un nombre de panel que en la columna más angosta pide otra línea la suma al alto.
    Object.assign(base, sizeOf(cols - 1));
    const grew = tallest() - headTop;
    if (grew > 0) { base._headerMin = headTop + grew; if (!total) base.height = ph += grew; }
  }

  // `panelColor`: el nombre de cada panel en el color de su serie (true), en
  // el de un objeto { panel: color } o en el que diga una función (panel, filas).
  const pc = spec.panelColor;
  const titleColors = cells.map((cell) => {
    if (!pc) return undefined;
    const k = cell.title;
    let c;
    if (typeof pc === 'function') c = pc(k, cell.data);
    else if (typeof pc === 'object') c = pc[k];
    else if (pc === true || typeof pc === 'string') {
      const own = sf ? uniq(cell.data.map((r) => String(r[sf]))) : [];
      c = colors[k] ?? (own.length === 1 ? colors[own[0]] : undefined) ?? (typeof pc === 'string' ? pc : undefined);
    }
    if (typeof c !== 'string' || !c) return undefined;
    return /^#[0-9a-f]{3,8}$/i.test(c) ? readable(c, theme) : c;
  });

  const errors = [];
  const draw = (c, i) => {
    if (!c.data.length) return emptyPanel({ ...base, ...sizeOf(i) }, ph, noData);
    // Anotaciones con `panel` van sólo a ese panel; sin `panel`, a todos.
    const ann = objList(spec.annotations).filter((a) => a.panel === undefined || String(a.panel) === c.title || String(a.panel) === c.ck);
    // `idPrefix`, uno por panel (si no, los paneles repetirían ids).
    const own = blank(base.idPrefix) ? {} : { idPrefix: `${base.idPrefix}-${i}` };
    try {
      return withContext(context(i), () => renderOne({ ...base, ...own, ...panelOf(c, i), ...sizeOf(i), _inset: insets[i], annotations: ann, ...(titleColors[i] ? { _titleColor: titleColors[i] } : {}), ...(xShared ? { _xShared: true, _xPad: xPads[i] } : {}) }));
    } catch (e) {
      errors.push(e);
      return emptyPanel({ ...base, ...sizeOf(i), title: titleOf(c) }, ph, noData);
    }
  };
  const svgs = cells.map(draw);
  // Si ningún panel se pudo dibujar, el error es del spec: se dice (antes salía una grilla vacía).
  if (errors.length && errors.length === cells.filter((c) => c.data.length).length) throw errors[0];
  // Cada fila mide lo que su panel más alto: un panel que creció (un trazado
  // que no cabía) empuja la fila de abajo en vez de montarse encima.
  // La franja de los rótulos del eje x que una fila interior no escribe se recorta.
  const inner = cells.map((c, i) => i).filter((i) => i + cols < n && gaps[i]);
  const spare = inner.length ? Math.min(...inner.map((i) => insets[i][2])) : 0;
  const strip = !outerX ? 0 : (whole.xBand ? Math.max(0, Math.round((whole.xBand - 10) * X)) : whole.x || share._cats || share.order ? Math.round(16 * X) : 0) + spare;
  if (strip) svgs.forEach((s, i) => { if ((Math.floor(i / cols) + 2) * cols <= n) svgs[i] = crop(s, strip); });
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...svgs.slice(r * cols, (r + 1) * cols).map((s) => heightOf(s, ph))));
  const rowY = rowH.map((_, r) => top + rowHead + rowH.slice(0, r).reduce((a, h) => a + h + gap + rowHead, 0));
  const needH = rowY[rows - 1] + rowH[rows - 1] + titleX + frame.chrome;
  // Con `aspect` o `height`, el alto pedido (lo que sobre de redondear queda abajo).
  frame.setHeight(total && needH <= total ? total : needH);
  const px = (c) => area.x + widths.slice(0, c).reduce((a, w) => a + w + gap, 0);
  const heads = [];
  const axisStyle = { fill: theme.lede, fontSize: theme.type?.axis ?? 12, fontWeight: 500 };
  if (titles.y) heads.push(text(area.x, area.y + 11 * X, truncate(titles.y, area.w, axisStyle.fontSize, 500), axisStyle));
  if (titles.x) heads.push(text(area.x + area.w, rowY[rows - 1] + rowH[rows - 1] + 12 * X, truncate(titles.x, area.w, axisStyle.fontSize, 500), { ...axisStyle, textAnchor: 'end' }));
  if (cross) {
    const T0 = themeP.type?.title ?? 13.5;
    if (f) colKeys.forEach((k, c) => heads.push(text(px(c), area.y + titleY + 13 * X, truncate(k, widths[c], T0, 500), { fill: theme.lede, fontSize: T0, fontWeight: 500 })));
    rowKeys.forEach((k, r) => {
      const y = rowY[r] - rowHead;
      heads.push(el('line', { x1: area.x, x2: area.x + area.w, y1: y + 0.5, y2: y + 0.5, stroke: theme.grid, strokeWidth: 1 }));
      heads.push(text(area.x, y + 17 * X, truncate(k, area.w, T0, 600), { fill: theme.ink, fontSize: T0, fontWeight: 600 }));
    });
  }
  const body = svgs.map((svg, i) => nest(svg, px(i % cols), rowY[Math.floor(i / cols)]));
  const desc = panelsText(say(spec.locale, ['Paneles por {0} ({1}).', 'Small multiples by {0} ({1}).', 'Painéis por {0} ({1}).', 'Panneaux par {0} ({1}).', 'Einzelgrafiken nach {0} ({1}).'], [rf, f].filter(Boolean).map((k) => fieldName(null, k, spec.locale)).join(' × '), n), cells.map((c, i) => [c.title, svgs[i]]), spec.locale);
  return frame.finish(g({ class: 'pa-facets' }, [...heads, ...body]), { desc, type: 'facet' });
}

/** Un panel sin nada que dibujar: su nombre y «sin dato». */
export function emptyPanel(spec, h, label) {
  const theme = themeFor(spec);
  const frame = createFrame({ ...spec, height: h }, theme);
  const a = frame.layout([]);
  return frame.finish(text(a.x + a.w / 2, a.y + a.h / 2, label, { fill: theme.muted, fontSize: 12, textAnchor: 'middle' }), { desc: label, type: 'empty' });
}

/**
 * Iguala el lado `s` (0 arriba, 1 derecha, 2 abajo, 3 izquierda) de los paneles
 * de `list`: cada uno suma a su `_inset` lo que le falta para el que más reserva.
 */
export function evenOut(gaps, insets, s, list) {
  const m = Math.max(0, ...list.map((i) => gaps[i][s]));
  for (const i of list) insets[i][s] += m - gaps[i][s];
}
