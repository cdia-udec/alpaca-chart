// Gráficos categóricos al estilo seaborn: caja (box), violín (violin),
// puntos con dispersión (strip), enjambre (swarm) y estimación con
// intervalo (point). Categorías en un eje, valores numéricos en el otro;
// `hue` (alias de `series`) separa grupos por color.
import { el, g, text, dotLayer, polyline, r1 } from '../svg.js';
import { measure, truncate, wrapBalanced } from '../text.js';
import { makeFormat, formatNumber, parseDate } from '../format.js';
import { niceDomain, niceStep, linear, log, logDomain, band } from '../scale.js';
import { colorMap, readable, seriesColors } from '../theme.js';
import { ensureData, requireField, uniq, num, fieldsOf, fieldKind, humanize, PlotError, highlightSet, push, seriesField, ordinalOrder, yearFormat, howName } from '../data.js';
import { axisDomain, tickFmt, gridX, xLabels, yAxisMargin, yAxisTop, yGrid, yTickLabels, refLinesY, refLinesX, groupRuns, groupBandX, groupBandY, groupBandWidth, GROUP_BAND } from '../axes.js';
import { createFrame, chartId } from '../frame.js';
import { ctx } from '../context.js';
import { tipper } from '../tooltip.js';
import { tickBoxes, tickPad, statRefs, rowName, evenFormat } from '../labels.js';
import { fiveNumber, kde, scottBandwidth, estimate, mean, median, finite, extent, sum, naturalBounds } from '../stats.js';
import { esEn as T, isEn, say, noun } from '../i18n.js';
import { extremesText } from '../meta.js';


/** Pseudoaleatorio determinista en [0,1) a partir de un entero. */
function rand(i) {
  let x = (i + 1) * 2654435761;
  x ^= x >>> 16; x = Math.imul(x, 2246822507); x ^= x >>> 13; x = Math.imul(x, 3266489909); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// ── Preparación común ──────────────────────────────────────────────────────

/** Nombres de categoría en su orden: números, años y fechas de menor a mayor; meses, tramos de edad…; el resto, como vienen. */
function naturalOrder(cats, kind) {
  if (kind === 'number' || kind === 'year' || kind === 'date') {
    const f = kind === 'date' ? parseDate : num, at = (c) => { const v = +f(c); return Number.isFinite(v) ? v : Infinity; };
    return [...cats].sort((a, b) => at(a) - at(b) || 0);
  }
  return ordinalOrder(cats) ?? cats;
}

/**
 * `marks`: cada valor es una marca, así que en escala log los ≤ 0 (que no tienen
 * lugar en el eje) quedan fuera, como en hist y kde. Con `clamp` van al borde.
 */
function prepare(spec, { marks = false } = {}) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const kinds = Object.fromEntries(fields.map((f) => [f, fieldKind(data, f)]));
  const isNum = (f) => kinds[f] === 'number';
  const hue = seriesField(spec);
  let cat, val, swapped = false;
  const { x, y } = spec;
  if (x && y) {
    if ((isNum(x) && !isNum(y)) || (kinds[x] === 'year' && kinds[y] === 'category')) { cat = y; val = x; swapped = true; }
    else { cat = x; val = y; }
  } else if (y && !x) { val = y; cat = isNum(y) ? null : null; }
  else if (x && !y) { if (isNum(x)) { val = x; swapped = true; } else { cat = x; val = fields.find((f) => isNum(f) && f !== hue); } }
  else {
    val = fields.find((f) => isNum(f) && f !== hue);
    cat = fields.find((f) => !isNum(f) && f !== hue && f !== val) ?? null;
  }
  requireField(data, val, 'y (valor)');
  if (cat) requireField(data, cat, 'x (categoría)');
  if (hue) requireField(data, hue, 'hue');
  const catOf = (r) => (cat ? String(r[cat] ?? '') : '');
  const cats = Array.isArray(spec.order) ? spec.order.map(String) : naturalOrder(uniq(data.map(catOf)), kinds[cat]);
  const hues = hue ? (Array.isArray(spec.hueOrder) ? spec.hueOrder.map(String) : uniq(data.map((r) => String(r[hue])))) : [''];
  const positive = marks && !spec.clamp && [spec.yScale, spec.xScale, spec.valueScale, spec.scale].includes('log') && data.some((r) => num(r[val]) > 0);
  const groups = new Map();
  const groupRows = new Map();
  for (const r of data) {
    const v = num(r[val]);
    if (!Number.isFinite(v) || (positive && v <= 0)) continue;
    const k = catOf(r) + '\u0000' + (hue ? String(r[hue]) : '');
    push(groups, k, v);
    push(groupRows, k, r);
  }
  const get = (c, h) => groups.get(c + '\u0000' + h) || [];
  // Las filas detrás de cada valor, en el mismo orden (para el tooltip de cada punto).
  const rowsOf = (c, h) => groupRows.get(c + '\u0000' + h) || [];
  // Sólo lo que se dibuja: con `order`, una categoría que no está en la lista no cuenta ni estira el eje.
  const all = cats.flatMap((c) => hues.flatMap((h) => get(c, h)));
  // Sin un solo número no hay eje de valores que dibujar.
  if (!all.length) {
    const en = isEn(spec.locale);
    throw en
      ? new PlotError(`No numeric values in \`${val}\`.`, `\`${val}\` must hold numbers (empty, null and non-finite values are skipped). To count rows per category, use \`type: "countplot"\`.`)
      : new PlotError(`No hay valores numéricos en \`${val}\`.`, `\`${val}\` debe tener números (se omiten vacíos, nulos y valores no finitos). Para contar filas por categoría usa \`type: "countplot"\`.`);
  }
  const inTime = ['number', 'year', 'date'].includes(kinds[cat]);
  return { data, cat, val, hue, cats, hues, get, rowsOf, all, swapped, inTime };
}

/**
 * Ejes, escalas, colores y leyenda compartidos por los cinco gráficos.
 * `extent` = [min, max] de los valores a mostrar (incluye bigotes, IC, etc.).
 * `endW`: px a la derecha para los nombres de las series (en vertical); `named`:
 * si todas van nombradas ahí, la leyenda sobra.
 */
function setup(spec, theme, m, extent, { type, zero = false, dodge = true, rowStep, tight = false, endW = 0, named = false } = {}) {
  const locale = spec.locale || 'es';
  const vertical = !(spec.horizontal ?? (spec.orient === 'h' ? true : spec.orient === 'v' ? false : undefined) ?? autoHorizontal(spec, m));
  const valueScale = (vertical ? spec.yScale : spec.xScale ?? (m.swapped ? undefined : spec.yScale)) ?? spec.valueScale ?? spec.scale;
  // Dominio del eje de valores: `yDomain` manda siempre (también en horizontal, para facetas).
  const dom = spec.yDomain ?? (vertical ? undefined : spec.xDomain) ?? spec.valueDomain;
  // `clamp` (con un dominio): lo que cae fuera se dibuja en el borde, y la
  // marca del borde lo dice (≤ / ≥). Un cero en log, con clamp, va al borde.
  const clamp = !!spec.clamp && Array.isArray(dom) && dom.length === 2 && dom.every(Number.isFinite) && dom[0] < dom[1];
  if (spec._domains) spec._domains.share = { horizontal: !vertical, order: m.cats };
  const isLog = valueScale === 'log' && (extent[0] > 0 || (clamp && dom[0] > 0));
  const fmt = makeFormat(spec.format ?? yearFormat(m.data, m.val), locale, m.all);
  const multiHue = m.hues.length > 1;
  const { cmap } = seriesColors({ spec, theme, keys: m.hues, thin: type === 'strip' || type === 'swarm' || type === 'point' });
  const hl = highlightSet(spec);
  const colorOf = (c, h) => {
    if (hl && !hl.has(c) && !hl.has(h)) return theme.dim;
    if (multiHue) return cmap.get(h);
    if (spec.colors && spec.colors[c]) return spec.colors[c];
    return theme.categorical[0];
  };
  const legend = multiHue && !(named && vertical && spec.legend === undefined) ? m.hues.map((h) => ({ label: h, color: hl && !hl.has(h) ? theme.dim : cmap.get(h), shape: type === 'point' ? 'line' : 'square' })) : [];

  const frame = createFrame(spec, theme, { plot: 440 });
  let area = frame.layout(legend);
  let lo = extent[0], hi = extent[1];
  if (zero && !isLog) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  const axisSize = theme.type?.axis ?? 11.5;
  const yTitle = vertical ? spec.yLabel ?? humanize(m.val) : spec.yLabel;
  const xTitle = vertical ? spec.xLabel : spec.xLabel ?? humanize(m.val);
  const body = { pre: [], marks: [], post: [] };
  let valS, nd, ticks, tickFmt, inner, catS, step, placeLabels = null, catX0 = 0;
  // Grupos del eje de categorías (xGroup / yGroup, cualquiera de los dos).
  const groupF = m.cat ? spec.xGroup ?? spec.yGroup : null;
  if (groupF) requireField(m.data, groupF, spec.xGroup ? 'xGroup' : 'yGroup');
  const runs = groupF ? groupRuns(m.cats, m.data, m.cat, groupF) : null;
  const tickEvery = Math.max(1, Math.floor((spec.xTicks ?? spec.yTicks)?.every ?? 1));

  if (vertical) {
    const top = yAxisTop(theme) + (yTitle ? 18 : 0);
    // Nombres largos bajo el eje: en dos líneas antes que recortados (si así caben).
    const ls = axisSize + 0.5;
    const stepA = m.cat ? (area.w - 40 - endW) / Math.max(1, m.cats.length) : 0;
    const wrap2 = !!m.cat && !runs && tickEvery === 1 && stepA >= 56 && m.cats.some((c) => measure(c, ls) > stepA - 6);
    const lineH = Math.round(ls * ctx.textScale * 1.2);
    const bottom = (m.cat ? 24 : 6) + (wrap2 ? lineH : 0) + (xTitle ? 18 : 0) + (runs ? GROUP_BAND : 0);
    const h0 = area.h - top - bottom;
    if (isLog) { nd = dom ? { min: dom[0], max: dom[1] } : logDomain(lo, hi); ticks = log(nd.min, nd.max, 0, 1).ticks(); tickFmt = fmt; }
    else { const cnt = Math.max(4, Math.round(h0 / 56)); nd = dom ? { min: dom[0], max: dom[1], step: niceStep(dom[1] - dom[0], cnt) } : niceDomain(lo, hi, cnt); ticks = linear(nd.min, nd.max, 0, 1).ticks(nd.step).filter((t) => t >= nd.min - 1e-9 && t <= nd.max + 1e-9); tickFmt = fmt.tick(nd.step); }
    if (clamp) tickFmt = clampTicks(tickFmt, nd, m.all, spec.clamp === 'always');
    const leftM = yAxisMargin(ticks, tickFmt, theme);
    inner = { x: area.x + leftM, y: area.y + top, w: area.w - leftM, h: h0 };
    frame.plotArea(inner, { x: xTitle, y: yTitle });
    valS = (isLog ? log : linear)(nd.min, nd.max, inner.y + inner.h, inner.y);
    if (clamp) valS = clampScale(valS, nd);
    catS = band(m.cats, inner.x, inner.x + inner.w - endW, { inner: 0.28, outer: 0.12 });
    // El eje y va por dentro: si la primera categoría caería sobre sus marcas, las bandas parten pasada esa columna.
    const tb = tickBoxes(ticks, valS, tickFmt, theme);
    const edge = type === 'point' ? catS.center(m.cats[0]) - 14 : catS(m.cats[0]);
    if (tb.length && edge < inner.x + Math.max(...tb.map((b) => b.w)) + 2) catX0 += tickPad(tb, theme);
    if (catX0) catS = band(m.cats, inner.x + catX0, inner.x + inner.w - endW, { inner: 0.28, outer: 0.12 });
    body.pre.push(yGrid(ticks, valS, inner, theme, { baseline: zero ? 0 : NaN }));
    body.post.push(yTickLabels(ticks, valS, inner, theme, tickFmt));
    if (yTitle && !ctx.noY) body.post.push(text(area.x, area.y + 10, yTitle, { fill: theme.lede, fontSize: axisSize, fontWeight: 500 }));
    if (m.cat) {
      if (wrap2) {
        const mw = Math.max(40, catS.step - 6);
        body.post.push(g({ class: 'pa-axis pa-axis-x' }, m.cats.flatMap((c) => wrapBalanced(c, mw, ls, 400, 2).map((ln, i) => text(catS.center(c), inner.y + inner.h + 18 + (ctx.textScale - 1) * 10 + i * lineH, ln, { fill: theme.lede, fontSize: ls, textAnchor: 'middle' })))));
      } else {
        const items = m.cats.map((c) => ({ pos: catS.center(c), label: truncate(c, Math.max(40, catS.step - 6), axisSize + 0.5) }));
        body.post.push(xLabels(items, inner, theme, { y: inner.y + inner.h + 18, size: axisSize + 0.5, color: theme.lede, every: tickEvery }));
      }
      if (runs) body.post.push(groupBandX(runs, (i) => [catS.center(m.cats[i]) - catS.step / 2 + 1, catS.center(m.cats[i]) + catS.step / 2 - 1], inner.y + inner.h + 24 + (xTitle ? 18 : 0), theme, inner.y));
    }
    body.pre.push(el('line', { x1: inner.x, x2: inner.x + inner.w, y1: inner.y + inner.h + 0.5, y2: inner.y + inner.h + 0.5, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    if (spec._domains) spec._domains.xBand = bottom;
    if (xTitle && !ctx.noX) body.post.push(text(inner.x + inner.w, inner.y + inner.h + 22 + (wrap2 ? lineH : 0) + 18 * ctx.textScale, xTitle, { fill: theme.lede, fontSize: axisSize, fontWeight: 500, textAnchor: 'end' }));
  } else {
    // `yLabelPosition: 'above'`: el nombre de cada fila va sobre ella (el eje
    // se queda con todo el ancho, para un teléfono).
    // Con `aspect` vertical (reel, 4:5), nombres largos también van arriba.
    const longNames = !!m.cat && Math.max(...m.cats.map((c) => measure(c, axisSize + 0.5))) > area.w * 0.3;
    const above = (spec.yLabelPosition === 'above' || (spec.yLabelPosition === undefined && !!spec._aspect?.vertical && longNames)) && !!m.cat;
    // strip/swarm (`tight`): cada fila es una franja de `rowHeight` con el
    // nombre arriba y los puntos debajo; el nombre se pega a sus puntos.
    const tightAbove = above && tight;
    const labelW = m.cat && !above && !ctx.noCats ? Math.min(Math.max(...m.cats.map((c) => measure(c, axisSize + 0.5))), area.w * (area.w < 500 ? 0.42 : 0.32)) + 12 : 0;
    step = rowStep ?? rowHeightOf(spec) ?? (multiHue && dodge ? Math.max(30, 22 * m.hues.length + 12) : 46);
    // Con `rowHeight` (o el paso que pide un enjambre de radio fijo), el paso
    // entre filas es exactamente ese: el alto suma el relleno de la banda.
    const exact = rowStep !== undefined || rowHeightOf(spec) !== undefined;
    const span = !exact ? m.cats.length * step : tightAbove ? m.cats.length * step : (m.cats.length - (above ? 0.42 : 0.28) + 0.16) * step + (above ? 14 : 0);
    area = frame.fit(area.y + span + 30 + (xTitle ? 20 : 0), area);
    const gW = runs ? groupBandWidth(runs, area.w * 0.22) : 0;
    // `xLabelPosition: "top"`: el eje de valores (marcas y título) sobre las
    // filas; el alto total no cambia, la banda de 30 px pasa de abajo a arriba.
    const xTop = spec.xLabelPosition === 'top';
    const xtH = xTitle ? 20 : 0;
    // A la derecha, la mitad de la última marca del eje (va centrada en el borde).
    const rM = Math.max(10, measure(String(fmt(hi)), axisSize) / 2 + 2);
    inner = xTop
      ? { x: area.x + gW + labelW, y: area.y + 26 + xtH, w: area.w - gW - labelW - rM, h: area.h - 30 - xtH }
      : { x: area.x + gW + labelW, y: area.y + 4, w: area.w - gW - labelW - rM, h: area.h - 30 - xtH };
    if (above && !tightAbove) { inner.y += 14; inner.h -= 14; }
    if (isLog) { nd = dom ? { min: dom[0], max: dom[1] } : logDomain(lo, hi); ticks = log(nd.min, nd.max, 0, 1).ticks(); tickFmt = fmt; }
    else { const cnt = Math.max(4, Math.round(inner.w / 100)); nd = dom ? { min: dom[0], max: dom[1], step: niceStep(dom[1] - dom[0], cnt) } : niceDomain(lo, hi, cnt); ticks = linear(nd.min, nd.max, 0, 1).ticks(nd.step).filter((t) => t >= nd.min - 1e-9 && t <= nd.max + 1e-9); tickFmt = fmt.tick(nd.step); }
    frame.plotArea(inner, { x: xTitle, y: yTitle });
    valS = (isLog ? log : linear)(nd.min, nd.max, inner.x, inner.x + inner.w);
    if (clamp) { valS = clampScale(valS, nd); tickFmt = clampTicks(tickFmt, nd, m.all, spec.clamp === 'always'); }
    const lineH = (axisSize + 0.5) * ctx.textScale + 4;
    catS = tightAbove ? rowBands(m.cats, inner.y, inner.h, lineH) : band(m.cats, inner.y, inner.y + inner.h, { inner: above ? 0.42 : 0.28, outer: 0.08 });
    body.pre.push(gridX(ticks, valS, inner, theme, tickFmt, { baseline: zero ? 0 : NaN, ...(xTop ? { labelY: inner.y - 8 - (ctx.textScale - 1) * 20 } : {}) }));
    const rowSpan = (c) => (tightAbove ? [catS.top(c) + 1, catS.top(c) + catS.step - 1] : [catS.center(c) - catS.step / 2 + 1, catS.center(c) + catS.step / 2 - 1]);
    if (runs) body.pre.push(groupBandY(runs, (i) => rowSpan(m.cats[i]), area.x, gW, theme, inner.x + inner.w));
    const label = (c, y, attrs) => text(attrs ? inner.x - 10 : inner.x, y, truncate(c, attrs ? labelW - 12 : inner.w, axisSize + 0.5), { fill: !hl || hl.has(c) ? theme.ink : theme.muted, fontSize: axisSize + 0.5, ...attrs });
    if (m.cat && tightAbove) {
      // El nombre va justo sobre el punto más alto de su fila (lo ubica cada
      // gráfico con `placeLabels`), sin subir más allá de la franja.
      const at = body.post.length;
      placeLabels = (topOf) => {
        const out = [];
        for (const [ci, c] of m.cats.entries()) {
          if (ci % tickEvery) continue;
          const dotTop = topOf.get(c) ?? catS.center(c) - 4;
          out.push(label(c, Math.max(catS.top(c) + (axisSize + 0.5) * ctx.textScale, dotTop - 4)));
        }
        body.post.splice(at, 0, ...out);
      };
    } else if (m.cat && (above || !ctx.noCats)) for (const [ci, c] of m.cats.entries()) {
      if (ci % tickEvery) continue;
      if (above) body.post.push(label(c, catS(c) - 4));
      else {
        // Un nombre que no cabe va en dos líneas si la fila da el alto; si no, recortado.
        const ls = axisSize + 0.5, lw = labelW - 14;
        const lines = measure(c, ls) <= labelW - 12 ? [c] : catS.step >= 2 * lineH + 2 ? wrapBalanced(c, lw, ls, 400, 2) : [truncate(c, lw, ls)];
        const fill = !hl || hl.has(c) ? theme.ink : theme.muted;
        lines.forEach((ln, i) => body.post.push(text(inner.x - 10, catS.center(c) + 4.5 + (i - (lines.length - 1) / 2) * lineH, ln, { fill, fontSize: ls, textAnchor: 'end' })));
      }
    }
    if (xTitle) body.post.push(text(inner.x + inner.w, xTop ? area.y + axisSize : inner.y + inner.h + 22 + 18 * ctx.textScale, xTitle, { fill: theme.lede, fontSize: axisSize, fontWeight: 500, textAnchor: 'end' }));
  }

  if (spec._domains && typeof spec._domains === 'object') spec._domains.y = [nd.min, nd.max];
  // Líneas de referencia en el eje de valores (metas, umbrales).
  const refs = [].concat(spec.refLines ?? []).filter((r) => r && typeof r === 'object').map((r) => ({ ...r, y: r.value ?? r.y ?? r.x }));
  // Se dibujan al final (una función en `post`): el rótulo esquiva las marcas
  // que el gráfico anote en `occ` (puntos [x, y] de strip/swarm).
  const occ = [];
  if (refs.length) body.post.push(() => (vertical ? refLinesY(refs, valS, inner, theme, fmt, { avoid: occ }) : refLinesX(refs.map((r) => ({ ...r, x: r.y, y: undefined })), valS, inner, theme, fmt)));

  // `rowLine`: una guía por categoría, de punta a punta del eje de valores,
  // detrás de las marcas (true: continua; "dashed": 2 3).
  if (spec.rowLine && m.cat) {
    const dash = spec.rowLine === 'dashed' ? '2 3' : null;
    const lines = m.cats.map((c) => {
      const p = Math.round(catS.center(c)) + 0.5;
      return vertical
        ? el('line', { x1: p, x2: p, y1: inner.y, y2: inner.y + inner.h, stroke: theme.grid, strokeWidth: 1, strokeDasharray: dash })
        : el('line', { x1: inner.x, x2: inner.x + inner.w, y1: p, y2: p, stroke: theme.grid, strokeWidth: 1, strokeDasharray: dash });
    });
    body.pre.push(g({ class: 'pa-rowlines' }, lines));
  }

  // Posición en el eje de categorías: centro de cada grupo (con "dodge" por hue).
  const k = multiHue && dodge ? m.hues.length : 1;
  const slot = catS.bandwidth / k;
  const center = (c, hi2) => catS(c) + (k > 1 ? slot * (hi2 + 0.5) : catS.bandwidth / 2);
  const P = (cpos, v) => (vertical ? [cpos, valS(v)] : [valS(v), cpos]);
  // Sin `placeLabels` pedido por el gráfico, los nombres van a la altura por defecto.
  // `tip(c, h, título, ...líneas)`: el tooltip de un grupo, con sus filas (opciones `tooltip`).
  const TT = tipper(spec, m.data, locale);
  const tip = (c, h, ...lines) => TT(m.rowsOf(c, h), ...lines);
  // Un dominio más angosto que los datos, sin `clamp`: lo de fuera se corta en el borde del trazado, no invade nombres ni título.
  const cut = dom && !clamp && (extent[0] < nd.min || extent[1] > nd.max) ? chartId(spec, 'clip-cat') : null;
  const s = { cut, catX0, frame, vertical, valS, catS, slot, center, P, fmt, colorOf, body, inner, locale, hl, multiHue, step, placeLabels, tip, TT, occ };
  return s;
}

/**
 * `clamp`: la escala lleva lo de fuera al borde del dominio, y la marca del
 * borde dice «≤» o «≥» cuando algún valor quedó más allá.
 */
function clampScale(sc, nd) {
  const s = (v) => sc(Math.min(nd.max, Math.max(nd.min, v)));
  return Object.assign(s, sc);
}
function clampTicks(tf, nd, all, always = false) {
  // `clamp: "always"`: los bordes llevan ≤ / ≥ aunque ningún valor los pase.
  const below = always || all.some((v) => v < nd.min), over = always || all.some((v) => v > nd.max);
  const at = (t, b) => Math.abs(t - b) <= Math.abs(b) * 1e-9 + 1e-12;
  return (t) => (below && at(t, nd.min) ? `≤ ${tf(t)}` : over && at(t, nd.max) ? `≥ ${tf(t)}` : tf(t));
}

/** `rowHeight`: px por fila en horizontal (un número positivo), o undefined. */
function rowHeightOf(spec) {
  const h = +spec.rowHeight;
  return spec.rowHeight != null && Number.isFinite(h) && h > 0 ? h : undefined;
}

/**
 * Filas de alto fijo para `yLabelPosition: "above"` en strip/swarm: la franja
 * de cada fila lleva una línea de texto arriba y la banda de puntos debajo.
 * Misma forma que `band()` (s(c) = inicio de la banda, center, bandwidth,
 * step) más `top(c)`, el borde superior de la fila.
 */
function rowBands(cats, y0, h, lineH) {
  const n = Math.max(1, cats.length);
  const step = h / n;
  const bw = Math.max(1, step - lineH - 2);
  const idx = new Map(cats.map((d, i) => [d, i]));
  const top = (c) => y0 + (idx.get(c) ?? 0) * step;
  const s = (c) => top(c) + lineH;
  s.bandwidth = bw;
  s.step = step;
  s.domain = cats;
  s.center = (c) => s(c) + bw / 2;
  s.top = top;
  return s;
}

function autoHorizontal(spec, m) {
  if (m.swapped) return true;
  if (!m.cat) return false;
  const w = (spec.width || 720) - 48;
  const slot = w / Math.max(1, m.cats.length);
  const longest = Math.max(...m.cats.map((c) => measure(c, 12)));
  // El tiempo y los números corren hacia la derecha mientras quepan.
  if (m.inTime && slot >= 20 * m.hues.length && longest <= slot - 6) return false;
  return m.cats.length > 10 || longest > slot - 10;
}

const clipped = ({ cut, inner: r, body }) => (cut ? [el('clipPath', { id: cut }, el('rect', { x: r.x, y: r.y, width: r.w, height: r.h })), g({ clipPath: `url(#${cut})` }, body.marks)] : body.marks);
const finish = (s, desc, type, css = '') => s.frame.finish([...s.body.pre, ...clipped(s), ...s.body.post].map((x) => (typeof x === 'function' ? x() : x)), { desc, type, css });

/** Segmento (línea) en coordenadas de categoría/valor. */
function seg(s, cpos0, v0, cpos1, v1, attrs) {
  const [x1, y1] = s.P(cpos0, v0), [x2, y2] = s.P(cpos1, v1);
  return el('line', { x1, y1, x2, y2, ...attrs });
}

/** Rectángulo entre dos valores, centrado en cpos con ancho w (eje de categorías). */
function rectBetween(s, cpos, w, v0, v1, attrs) {
  const a = s.valS(v0), b = s.valS(v1);
  return s.vertical
    ? el('rect', { x: cpos - w / 2, y: Math.min(a, b), width: w, height: Math.max(0.5, Math.abs(a - b)), ...attrs })
    : el('rect', { x: Math.min(a, b), y: cpos - w / 2, width: Math.max(0.5, Math.abs(a - b)), height: w, ...attrs });
}

function strips(s, theme, vals, cpos, width, color, seed, r) {
  return vals.map((v, i) => {
    const off = (rand(seed * 7919 + i) - 0.5) * width;
    const [x, y] = s.P(cpos + off, v);
    return el('circle', { cx: x, cy: y, r, fill: color, fillOpacity: 0.55, stroke: 'none' });
  });
}

const fmtTipLabel = (c, h) => [c, h].filter(Boolean).join(' · ');
const nOf = (n, locale) => `n = ${formatNumber(n, 0, locale)}`;


/**
 * `leanDots: true` (strip, swarm): el estilo de los puntos va una vez en su
 * grupo —`<g class="pa-dots" fill fill-opacity stroke stroke-width>`— y cada
 * punto lleva sólo `cx`, `cy` (a un decimal), `r` y su tooltip. Con pieles,
 * la variable del color también va una vez, en el grupo. Sin `stroke` en el
 * punto, una regla de la página lo pinta al pasar el mouse
 * (`.pa-dots .pa-m:hover { stroke: … }`). Puntos seguidos del mismo estilo
 * comparten grupo (el orden de dibujo no cambia). Con más de 1.500 puntos en
 * el gráfico (`total`) manda la capa densa de siempre, en todas sus categorías.
 */
function dotMarks(dots, spec, total) {
  if (total > 1500) return dotLayer(dots, { threshold: 0, maxTips: Math.ceil(dots.length * Math.min(1, (spec._maxTips ?? 20000) / total)) });
  if (!spec.leanDots) return dotLayer(dots);
  const out = [];
  let run = null, key = null;
  const flush = () => {
    if (!run) return;
    const a = run[0];
    out.push(g({ class: 'pa-dots', fill: a.fill, fillOpacity: a.fillOpacity, stroke: a.stroke, strokeWidth: a.strokeWidth },
      run.map((d) => el('circle', { class: d.class, cx: r1(d.cx), cy: r1(d.cy), r: d.r, 'data-tip': d['data-tip'] }))));
    run = null;
  };
  for (const d of dots) {
    const k = [d.fill, d.fillOpacity, d.stroke, d.strokeWidth].join('|');
    if (k !== key) { flush(); run = []; key = k; }
    run.push(d);
  }
  flush();
  return out.join('');
}

/** El trazo al pasar el mouse sobre un punto `leanDots`: el color del texto de la página. */
const LEAN_CSS = '.pa-dots .pa-m:hover{stroke:currentColor;stroke-width:1.5px}';

// ── Caja ───────────────────────────────────────────────────────────────────

export function box(spec, theme) {
  const m = prepare(spec, { marks: true });
  const stats = new Map();
  const ext = [];
  for (const c of m.cats) for (const h of m.hues) {
    const vs = m.get(c, h);
    if (!vs.length) continue;
    const f = fiveNumber(vs);
    stats.set(c + '\u0000' + h, f);
    ext.push(f.min, f.max);
  }
  const s = setup(spec, theme, m, extent(ext), { type: 'box' });
  if (spec._measure) return s.frame.outline();
  const lw = theme.marks?.lineWidth ?? 2;
  m.cats.forEach((c) => m.hues.forEach((h, hi2) => {
    const f = stats.get(c + '\u0000' + h);
    if (!f) return;
    const color = s.colorOf(c, h);
    const cpos = s.center(c, hi2);
    const w = Math.min(s.slot * 0.72, 64);
    const parts = [];
    parts.push(seg(s, cpos, f.whiskerLo, cpos, f.q1, { stroke: color, strokeWidth: 1.5, strokeLinecap: 'round' }));
    parts.push(seg(s, cpos, f.q3, cpos, f.whiskerHi, { stroke: color, strokeWidth: 1.5, strokeLinecap: 'round' }));
    for (const v of [f.whiskerLo, f.whiskerHi]) parts.push(seg(s, cpos - w * 0.22, v, cpos + w * 0.22, v, { stroke: color, strokeWidth: 1.5, strokeLinecap: 'round' }));
    parts.push(rectBetween(s, cpos, w, f.q1, f.q3, { rx: 3, fill: color, fillOpacity: 0.16, stroke: color, strokeWidth: 1.5 }));
    if (spec.points) parts.push(...strips(s, theme, m.get(c, h), cpos, w * 0.6, color, hi2 * 131 + m.cats.indexOf(c), 2.4));
    parts.push(seg(s, cpos - w / 2 + 0.75, f.median, cpos + w / 2 - 0.75, f.median, { stroke: color, strokeWidth: Math.max(2.5, lw), strokeLinecap: 'butt' }));
    if (spec.showMeans || spec.mean) { const [x, y] = s.P(cpos, f.mean); parts.push(el('path', { d: `M${x},${y - 4}L${x + 4},${y}L${x},${y + 4}L${x - 4},${y}Z`, fill: theme.surface, stroke: color, strokeWidth: 1.5 })); }
    if (!spec.points) for (const v of f.outliers) { const [x, y] = s.P(cpos, v); parts.push(el('circle', { cx: x, cy: y, r: 2.75, fill: 'none', stroke: color, strokeWidth: 1.25 })); }
    s.body.marks.push(g({ class: 'pa-m', 'data-tip': s.tip(c, h, fmtTipLabel(c, h), nOf(f.n, s.locale), `${T(s.locale, 'Mediana', 'Median')}: ${s.fmt(f.median)}`, `Q1–Q3: ${s.fmt(f.q1)} – ${s.fmt(f.q3)}`, `${T(s.locale, 'Bigotes', 'Whiskers')}: ${s.fmt(f.whiskerLo)} – ${s.fmt(f.whiskerHi)}`, f.outliers.length ? `${T(s.locale, 'Atípicos', 'Outliers')}: ${f.outliers.length}` : '') }, parts));
  }));
  return finish(s, describeGroups(m, (vs) => median(vs), s.fmt, s.locale, say(s.locale, ['Diagrama de caja', 'Box plot', 'Diagrama de caixa', 'Boîtes à moustaches', 'Boxplot']), say(s.locale, MEDIAN)), 'box');
}

// ── Violín ─────────────────────────────────────────────────────────────────

export function violin(spec, theme) {
  const m = prepare(spec, { marks: true });
  const split = spec.split && m.hues.length === 2;
  const cut = spec.cut ?? 0;
  const dens = new Map();
  const ext = [];
  // En escala log, la densidad se estima sobre log10(v) para que la forma sea fiel.
  const logV = (spec.yScale ?? spec.xScale ?? spec.valueScale ?? spec.scale) === 'log' && m.all.every((v) => v > 0);
  const tf = logV ? Math.log10 : (v) => v, inv = logV ? (v) => 10 ** v : (v) => v;
  // La densidad no pasa de los límites de la medida (0; 100% en una proporción).
  const bounds = logV ? [-Infinity, Infinity] : naturalBounds(...extent(m.all), spec.format === 'percent' || spec.format?.type === 'percent');
  for (const c of m.cats) for (const h of m.hues) {
    const vs = m.get(c, h);
    if (!vs.length) continue;
    // Uno o dos valores (o todos iguales) no tienen densidad: se dibujan como marcas.
    const [vLo, vHi] = extent(vs);
    if (vs.length < 3 || vLo === vHi) {
      dens.set(c + '\u0000' + h, { single: true, vs: uniq(vs), f: fiveNumber(vs), n: vs.length, max: 0 });
      ext.push(vLo, vHi);
      continue;
    }
    const tv = vs.map(tf);
    const bw = (spec.bandwidth ?? scottBandwidth(tv)) * (spec.bwAdjust ?? 1);
    const [mn, mx] = extent(tv);
    const from = Math.max(bounds[0], mn - cut * bw), to = Math.min(bounds[1], mx + cut * bw);
    const d = kde(tv, { bandwidth: bw, extent: [from, to], gridSize: 96, bounds }).map(([v, dd]) => [inv(v), dd]);
    dens.set(c + '\u0000' + h, { d, f: fiveNumber(vs), n: vs.length, max: Math.max(...d.map((p) => p[1])) });
    ext.push(inv(from), inv(to));
  }
  const s = setup(spec, theme, m, extent(ext), { type: 'violin', dodge: !split });
  if (spec._measure) return s.frame.outline();
  const scaleMode = ['width', 'count', 'area'].includes(spec.scale) ? spec.scale : spec.densityNorm ?? 'width';
  const gMax = Math.max(...[...dens.values()].filter((x) => !x.single).map((x) => x.max), 0);
  const nMax = Math.max(...[...dens.values()].filter((x) => !x.single).map((x) => x.n), 1);
  const inner = spec.inner ?? 'box';
  const op = Math.min(0.5, (theme.marks?.bandOpacity ?? 0.16) * 2.2);
  m.cats.forEach((c) => m.hues.forEach((h, hi2) => {
    const D = dens.get(c + '\u0000' + h);
    if (!D) return;
    const color = s.colorOf(c, h);
    const cpos = split ? s.catS.center(c) : s.center(c, hi2);
    const half = (split ? s.catS.bandwidth : s.slot) * 0.46;
    const norm = scaleMode === 'width' ? D.max : scaleMode === 'count' ? gMax * (nMax / D.n) : gMax;
    const wOf = (d) => (d / (norm || 1)) * half;
    const side = split ? (hi2 === 0 ? -1 : 1) : 0;
    if (D.single) {
      // Sin forma que estimar: una raya a lo ancho del violín y un punto en cada valor.
      const w = Math.min(half, 18);
      const parts = D.vs.flatMap((v) => {
        const [x, y] = s.P(cpos, v);
        return [
          seg(s, cpos - (side === 1 ? 0 : w), v, cpos + (side === -1 ? 0 : w), v, { stroke: color, strokeWidth: 2, strokeLinecap: 'round' }),
          el('circle', { cx: x, cy: y, r: 3.5, fill: color, stroke: theme.surface, strokeWidth: 1.5 }),
        ];
      });
      s.body.marks.push(g({ class: 'pa-m', 'data-tip': s.tip(c, h, fmtTipLabel(c, h), nOf(D.n, s.locale), D.vs.length > 1 ? `${T(s.locale, 'Valores', 'Values')}: ${D.vs.map(s.fmt).join('; ')}` : `${T(s.locale, 'Valor', 'Value')}: ${s.fmt(D.vs[0])}`) }, parts));
      return;
    }
    const right = D.d.map(([v, d]) => s.P(cpos + (side === -1 ? 0 : wOf(d)), v));
    const left = D.d.map(([v, d]) => s.P(cpos - (side === 1 ? 0 : wOf(d)), v)).reverse();
    const pts = side === -1 ? [...D.d.map(([v]) => s.P(cpos, v)), ...left] : side === 1 ? [...right, ...D.d.map(([v]) => s.P(cpos, v)).reverse()] : [...right, ...left];
    const path = polyline(pts) + 'Z';
    const parts = [el('path', { d: path, fill: color, fillOpacity: op, stroke: color, strokeWidth: 1.25, strokeLinejoin: 'round' })];
    const f = D.f;
    const ic = cpos + (side === 0 ? 0 : side * Math.min(half * 0.22, 7));
    if (inner === 'box') {
      parts.push(seg(s, ic, f.whiskerLo, ic, f.whiskerHi, { stroke: theme.ink, strokeWidth: 1.25, strokeOpacity: 0.7 }));
      parts.push(rectBetween(s, ic, 5, f.q1, f.q3, { rx: 2, fill: theme.ink, fillOpacity: 0.85 }));
      const [x, y] = s.P(ic, f.median);
      parts.push(el('circle', { cx: x, cy: y, r: 2.6, fill: theme.surface }));
    } else if (inner === 'quartiles') {
      for (const [q, wq] of [[f.q1, 1], [f.median, 2], [f.q3, 1]]) {
        const dq = D.d.reduce((a, p) => (Math.abs(p[0] - q) < Math.abs(a[0] - q) ? p : a))[1];
        const w = wOf(dq);
        parts.push(seg(s, cpos - (side === 1 ? 0 : w), q, cpos + (side === -1 ? 0 : w), q, { stroke: color, strokeWidth: wq + 0.25 }));
      }
    } else if (inner === 'points' || inner === 'stick') {
      for (const v of m.get(c, h)) parts.push(seg(s, cpos - 3, v, cpos + 3, v, { stroke: theme.ink, strokeOpacity: 0.55, strokeWidth: 1 }));
    }
    s.body.marks.push(g({ class: 'pa-m', 'data-tip': s.tip(c, h, fmtTipLabel(c, h), nOf(D.n, s.locale), `${T(s.locale, 'Mediana', 'Median')}: ${s.fmt(f.median)}`, `Q1–Q3: ${s.fmt(f.q1)} – ${s.fmt(f.q3)}`, `${T(s.locale, 'Rango', 'Range')}: ${s.fmt(f.min)} – ${s.fmt(f.max)}`) }, parts));
  }));
  return finish(s, describeGroups(m, (vs) => median(vs), s.fmt, s.locale, say(s.locale, ['Gráfico de violín', 'Violin plot', 'Gráfico de violino', 'Diagramme en violon', 'Violinplot']), say(s.locale, MEDIAN)), 'violin');
}

// ── Puntos con dispersión (strip) ──────────────────────────────────────────

export function strip(spec, theme) {
  const m = prepare(spec, { marks: true });
  const s = setup(spec, theme, m, extent(m.all), { type: 'strip', dodge: spec.dodge ?? true, tight: true });
  if (spec._measure) return s.frame.outline();
  const tops = new Map();
  const n = m.all.length;
  const r = spec.radius ?? (n > 600 ? 2 : n > 200 ? 2.75 : (theme.marks?.pointRadius ?? 4) - 0.5);
  const jitter = spec.jitter ?? 0.6;
  const { TT } = s;
  m.cats.forEach((c, ci) => m.hues.forEach((h, hi2) => {
    const vs = m.get(c, h);
    const rows = m.rowsOf(c, h);
    if (!vs.length) return;
    const color = s.colorOf(c, h);
    const cpos = s.center(c, hi2);
    const w = s.slot * (jitter === true ? 0.6 : jitter || 0);
    const parts = vs.map((v, i) => {
      const [x, y] = s.P(cpos + (rand(ci * 7919 + hi2 * 104729 + i) - 0.5) * w, v);
      if (s.placeLabels) tops.set(c, Math.min(tops.get(c) ?? Infinity, y - r));
      s.occ.push([x, y]);
      return { class: 'pa-m', cx: x, cy: y, r, fill: color, fillOpacity: theme.marks?.dotOpacity ?? 0.85, stroke: theme.surface, strokeWidth: n > 300 ? 0.75 : 1.25, 'data-tip': TT([rows[i]], fmtTipLabel(c, h), s.fmt(v)) };
    });
    parts.splice(0, parts.length, dotMarks(parts, spec, m.all.length));
    if (spec.mean || spec.showMeans) {
      const mu = mean(vs);
      parts.push(seg(s, cpos - Math.min(s.slot * 0.42, 34), mu, cpos + Math.min(s.slot * 0.42, 34), mu, { stroke: theme.ink, strokeWidth: 2.5, strokeLinecap: 'round' }));
    }
    s.body.marks.push(g({}, parts));
  }));
  if (s.placeLabels) s.placeLabels(tops);
  return finish(s, describeGroups(m, mean, s.fmt, s.locale, say(s.locale, ['Gráfico de puntos por categoría', 'Strip plot', 'Gráfico de pontos por categoria', 'Points par catégorie', 'Punkte je Kategorie']), say(s.locale, ['promedio', 'mean', 'média', 'moyenne', 'Mittelwert'])), 'strip', spec.leanDots ? LEAN_CSS : '');
}

// ── Enjambre (swarm / beeswarm) ────────────────────────────────────────────

/**
 * Coloca puntos sin traslape: cada punto busca el desplazamiento lateral más
 * chico que no choque con los ya ubicados. Devuelve offsets en px.
 */
export function beeswarm(positions, r, lim = Infinity) {
  const order = positions.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]);
  const placed = [];
  const out = new Array(positions.length).fill(0);
  const d = 2 * r + 0.4;
  let from = 0;
  for (const [p, i] of order) {
    while (from < placed.length && p - placed[from].p >= d) from++;
    const near = placed.slice(from); // los que alcanzan a tocarlo
    const cands = [0];
    for (const q of near) {
      const dx = Math.sqrt(Math.max(0, d * d - (q.p - p) ** 2));
      cands.push(q.o + dx, q.o - dx);
    }
    cands.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
    let best = 0, ok = false;
    for (const o of cands) {
      if (Math.abs(o) > lim) break;
      if (near.every((q) => (q.p - p) ** 2 + (q.o - o) ** 2 >= d * d - 1e-6)) { best = o; ok = true; break; }
    }
    if (!ok && lim !== Infinity) { out[i] = i % 2 ? lim : -lim; out.over = true; continue; }
    placed.push({ p, o: best });
    out[i] = best;
  }
  return out;
}

export function swarm(spec, theme) {
  const m = prepare(spec, { marks: true });
  const dodge = spec.dodge ?? false;
  let s = setup(spec, theme, m, extent(m.all), { type: 'swarm', dodge, tight: true });
  const groupsOf = (c) => (s.multiHue && dodge ? m.hues.map((h, hi2) => [[h], hi2]) : [[m.hues, 0]]);
  // Radio automático: se achica hasta que el enjambre más ancho quepa.
  // `fixedRadius`: el radio no cambia; en horizontal, sin `rowHeight` ni
  // `height`, la fila crece hasta que quepa; si no puede, los puntos se
  // apretan contra el borde de su banda (y se tocan).
  const fixed = !!spec.fixedRadius;
  let r = spec.radius ?? (theme.marks?.pointRadius ?? 4);
  const { TT } = s;
  const layouts = () => m.cats.map((c) => groupsOf(c).map(([hs, hi2]) => {
    const items = hs.flatMap((h) => { const rows = m.rowsOf(c, h); return m.get(c, h).map((v, i) => ({ v, h, row: rows[i] })); });
    const offs = beeswarm(items.map((it) => s.valS(it.v)), r, fixed ? Infinity : roomOf() / 2 - r);
    return { c, hi2, items, offs, width: offs.over ? Infinity : offs.reduce((w, o) => Math.max(w, Math.abs(o)), 0) * 2 + 2 * r };
  }));
  function densityCloud() {
    const bin = Math.max(4, 3 * r), out = m.cats.map((c) => groupsOf(c).map(([hs, hi2]) => ({ c, hi2, width: 0, items: hs.flatMap((h) => { const rows = m.rowsOf(c, h); return m.get(c, h).map((v, i) => ({ v, h, row: rows[i] })); }) })));
    let most = 1;
    for (const grp of out.flat()) {
      const n = grp.n = new Map();
      for (const it of grp.items) { const b = it.b = Math.round(s.valS(it.v) / bin); n.set(b, (n.get(b) || 0) + 1); }
      for (const q of n.values()) most = Math.max(most, q);
    }
    for (const grp of out.flat()) grp.offs = grp.items.map((it, i) => (rand(i) - 0.5) * Math.max(0, roomOf() - 2 * r) * (grp.n.get(it.b) / most));
    return out;
  }
  const roomOf = () => (spec.dodge ? s.slot : s.catS.bandwidth) * 0.98;
  if (spec._measure && !fixed) return s.frame.outline();
  let room = roomOf();
  // Miles de puntos: antes de ubicarlos uno a uno, se achica el radio hasta que
  // el tramo más lleno quepa (dos filas trenzadas de puntos por diámetro de alto).
  const sorted = fixed ? [] : m.cats.flatMap((c) => groupsOf(c).map(([hs]) => Float64Array.from(hs.flatMap((h) => m.get(c, h)), s.valS).sort()));
  const crowd = (d) => Math.max(0, ...sorted.map((p) => { let most = 0; for (let i = 0, j = 0; i < p.length; i++) { while (p[i] - p[j] >= d) j++; most = Math.max(most, i - j + 1); } return most; }));
  const tooMany = () => crowd(2 * r + 0.4) > 2.4 * (room / (2 * r)) + 3;
  if (!fixed) while (r > 1.4 && tooMany()) r *= 0.85;
  const cloud = !fixed && tooMany();
  let L = cloud ? densityCloud() : layouts();
  const widest = () => L.flat().reduce((w, x) => Math.max(w, x.width), -Infinity);
  if (!fixed && !cloud) {
    for (let it = 0; it < 12 && widest() > room && r > 1.4; it++) { r *= 0.85; L = layouts(); }
  } else if (!s.vertical && spec.height === undefined && spec.rowHeight == null) {
    // La banda es afín al paso de fila: dos pasadas bastan (la segunda corrige el redondeo).
    for (let it = 0; it < 3 && widest() > room + 1e-6; it++) {
      const k = dodge && s.multiHue ? m.hues.length : 1;
      const need = (widest() * k) / 0.98;
      const band = s.catS.bandwidth;
      const step = s.step + (need - band) * (s.step / Math.max(1e-9, s.placeLabels ? s.step : band)) + 0.5;
      s = setup(spec, theme, m, extent(m.all), { type: 'swarm', dodge, tight: true, rowStep: Math.ceil(step) });
      L = layouts();
      room = roomOf();
    }
  }
  // Ni con el radio mínimo cabe: el ancho de la nube en cada altura sigue a su
  // densidad, en vez de amontonar el sobrante en los bordes de la banda.
  if (!fixed && L.flat().some((x) => x.width > room)) L = densityCloud();
  const tops = new Map();
  for (const grp of L.flat()) {
    const cpos = spec.dodge ? s.center(grp.c, grp.hi2) : s.catS.center(grp.c);
    const lim = Math.max(0, room / 2 - r);
    const parts = grp.items.map((it, i) => {
      const o = Math.max(-lim, Math.min(lim, grp.offs[i]));
      const [x, y] = s.vertical ? [cpos + o, s.valS(it.v)] : [s.valS(it.v), cpos + o];
      if (s.placeLabels) tops.set(grp.c, Math.min(tops.get(grp.c) ?? Infinity, y - r));
      s.occ.push([x, y]);
      const color = s.colorOf(grp.c, it.h);
      return { class: 'pa-m', cx: x, cy: y, r, fill: color, fillOpacity: theme.marks?.dotOpacity ?? 0.85, stroke: theme.surface, strokeWidth: r > 2.5 ? 1 : 0.5, 'data-tip': TT([it.row], fmtTipLabel(grp.c, it.h), s.fmt(it.v)) };
    });
    parts.splice(0, parts.length, dotMarks(parts, spec, m.all.length));
    s.body.marks.push(g({}, parts));
  }
  if (s.placeLabels) s.placeLabels(tops);
  return finish(s, describeGroups(m, median, s.fmt, s.locale, say(s.locale, ['Gráfico de enjambre', 'Swarm plot', 'Gráfico de enxame', 'Points en essaim', 'Schwarmdiagramm']), say(s.locale, MEDIAN)), 'swarm', spec.leanDots ? LEAN_CSS : '');
}

// ── Estimación con intervalo (point) ───────────────────────────────────────

export function point(spec, theme) {
  const m = prepare(spec);
  const est = spec.aggregate ?? 'mean';
  // `band: { lower, upper }`: el intervalo ya viene en los datos (un metaanálisis, un modelo publicado).
  const given = spec.band && typeof spec.band === 'object' && spec.band.lower && spec.band.upper ? spec.band : null;
  if (given) for (const k of ['lower', 'upper']) requireField(m.data, given[k], `band.${k}`);
  const eb = given ? 'band' : spec.errorbar === undefined ? (est === 'sum' || spec.ci === false ? null : 'ci') : spec.errorbar === 'none' || (est === 'sum' && spec.errorbar === 'ci') ? null : spec.errorbar;
  const level = spec.level ?? (typeof spec.ci === 'number' ? (spec.ci > 1 ? spec.ci / 100 : spec.ci) : 0.95);
  const res = new Map();
  const ext = [];
  for (const c of m.cats) for (const h of m.hues) {
    const n = finite(m.get(c, h)).length;
    if (!n) continue;
    const r = { ...estimate(m.get(c, h), { estimator: est, errorbar: eb, level, locale: spec.locale }), n };
    if (given) for (const [k, f] of [['lo', given.lower], ['hi', given.upper]]) { const vs = m.rowsOf(c, h).map((q) => num(q[f])).filter(Number.isFinite); if (vs.length) r[k] = mean(vs); }
    res.set(c + '\u0000' + h, r);
    ext.push(r.value, r.lo ?? r.value, r.hi ?? r.value);
  }
  // En log, un intervalo que baja de cero llega al borde: no obliga a volver a la escala lineal.
  const floor = [spec.yScale, spec.xScale, spec.valueScale, spec.scale].includes('log') && [...res.values()].every((r) => r.value > 0) ? Math.min(...ext.filter((v) => v > 0)) : -Infinity;
  if (spec.forest) return forest(spec, theme, m, res, { eb, intervalName: given?.label ?? T(spec.locale, 'Intervalo', 'Interval') });
  const multi = m.hues.length > 1;
  const showEnd = multi && (spec.labels ?? true) && m.hues.length <= 4;
  // Reserva espacio a la derecha para las etiquetas al final.
  const nameW = Math.max(...m.hues.map((h) => measure(h, 12, 600)));
  const endW = showEnd ? Math.min(140, nameW) + 16 : 0;
  // Sólo se nombra al final la serie que llega al final; la que termina antes queda en la leyenda.
  const lastC = m.cats[m.cats.length - 1], reaches = (h) => res.has(lastC + '\u0000' + h);
  const s = setup(spec, theme, m, extent(ext.map((v) => Math.max(v, floor))), { type: 'point', dodge: false, zero: est === 'sum', endW, named: showEnd && nameW <= 124 && m.hues.every(reaches) });
  if (spec._measure) return s.frame.outline();
  const vertical = s.vertical;
  const edge = floor < 0 ? 0 : s.valS.invert(vertical ? s.inner.y + s.inner.h : s.inner.x);
  const estW = howName(est, s.locale), cap = (t) => t.replace(/^./u, (c) => c.toUpperCase());
  // Con muchas series, más separación (6 px entre vecinas) para que las barras de error no se apilen.
  const nH = m.hues.length;
  const dodgeW = multi && (spec.dodge ?? true) ? Math.min(s.catS.bandwidth * (nH > 5 ? 0.7 : 0.36), Math.max(26, 6 * (nH - 1))) : 0;
  const cposOf = (c, hi2) => s.catS.center(c) + (multi ? (hi2 - (m.hues.length - 1) / 2) * (dodgeW / Math.max(1, m.hues.length - 1)) : 0);
  const lw = theme.marks?.lineWidth ?? 2;
  const ends = [];
  // Filas de nombres sin orden y una sola serie: la línea en zigzag no dice nada.
  const join = spec.join ?? (vertical || multi || m.inTime || !!ordinalOrder(m.cats));
  m.hues.forEach((h, hi2) => {
    const color = s.colorOf(null, h); // la línea; el punto, el de su categoría
    const pts = m.cats.map((c) => [c, res.get(c + '\u0000' + h)]).filter(([, r]) => r);
    const parts = [];
    if (join && pts.length > 1) {
      const d = polyline(pts.map(([c, r]) => s.P(cposOf(c, hi2), r.value)));
      parts.push(el('path', { d, fill: 'none', stroke: color, strokeWidth: lw, strokeLinejoin: 'round', strokeLinecap: 'round', strokeOpacity: 0.9 }));
    }
    for (const [c, r] of pts) {
      const cp = cposOf(c, hi2), color = s.colorOf(c, h);
      const bits = [];
      if (r.lo !== null) bits.push(seg(s, cp, r.lo > 0 || floor < 0 ? r.lo : edge, cp, r.hi, { stroke: color, strokeWidth: 2, strokeLinecap: 'round' }));
      const [x, y] = s.P(cp, r.value);
      bits.push(el('circle', { cx: x, cy: y, r: (theme.marks?.pointRadius ?? 4) + 0.5, fill: color, stroke: theme.surface, strokeWidth: theme.marks?.ring ?? 2 }));
      parts.push(g({ class: 'pa-m', 'data-tip': s.tip(c, h, fmtTipLabel(c, h), `${cap(estW)}: ${s.fmt(r.value)}`, r.lo !== null ? `${r.label}: ${s.fmt(r.lo)} – ${s.fmt(r.hi)}` : '', nOf(r.n, s.locale)) }, bits));
    }
    if (showEnd && vertical && reaches(h)) {
      const [c, r] = pts[pts.length - 1];
      const [x, y] = s.P(cposOf(c, hi2), r.value);
      ends.push({ x: s.catS.center(c) + dodgeW / 2 + 12, y, y0: y, xd: x, label: h, color: s.colorOf(c, h) });
    }
    s.body.marks.push(g({ 'data-series': h }, parts));
  });
  if (ends.length) {
    ends.sort((a, b) => a.y - b.y);
    for (let it = 0; it < 30; it++) for (let i = 1; i < ends.length; i++) { const d = ends[i].y - ends[i - 1].y; if (d < 15) { const sh = (15 - d) / 2; ends[i].y += sh; ends[i - 1].y -= sh; } }
    for (const e of ends) {
      if (Math.abs(e.y - e.y0) > 3 || e.x - e.xd > 14) s.body.post.push(el('path', { d: `M${(e.xd + 7).toFixed(1)},${e.y0.toFixed(1)}L${(e.x - 8).toFixed(1)},${e.y0.toFixed(1)}L${(e.x - 3).toFixed(1)},${e.y.toFixed(1)}`, fill: 'none', stroke: theme.muted, strokeWidth: 1, strokeOpacity: 0.7 }));
      s.body.post.push(text(e.x, e.y + 4, truncate(e.label, endW - 12, 12, 500), { fill: readable(e.color, theme), fontSize: 12, fontWeight: 600 }));
    }
  }
  return finish(s, describeGroups(m, (vs) => estimate(vs, { estimator: est, errorbar: null }).value, s.fmt, s.locale, say(s.locale, ['Gráfico de estimación con intervalo', 'Point plot', 'Estimativas com intervalo', 'Estimations avec intervalle', 'Schätzungen mit Intervall']), estW), 'point');
}

/**
 * `forest: true`: un estimado por fila con su intervalo, contra una referencia
 * de «sin efecto» (0, o 1 en escala log), y la cifra escrita a la derecha.
 * `size` (el peso de cada estudio) da el tamaño del cuadrado.
 */
function forest(spec, theme, m, res, { eb, intervalName }) {
  const locale = spec.locale || 'es';
  const X = ctx.textScale, fs = 12;
  const at = (c, h) => res.get(c + '\u0000' + h);
  const vals = [...res.values()].flatMap((r) => [r.value, r.lo ?? r.value, r.hi ?? r.value]);
  const isLog = (spec.xScale ?? spec.valueScale) === 'log' && vals.every((v) => v > 0);
  const fmt = evenFormat(spec.format, locale, vals);
  const hl = highlightSet(spec);
  const { colorOf } = seriesColors({ spec, theme, keys: m.hues, single: m.hues.length <= 1, thin: true });
  const K = m.hues.length;
  const legend = K > 1 ? m.hues.map((h) => ({ label: h, color: colorOf(h) })) : [];
  const weight = (c, h) => (spec.size ? sum(m.rowsOf(c, h).map((r) => num(r[spec.size])).filter((v) => v > 0)) : NaN);
  if (spec.size) requireField(m.data, spec.size, 'size');
  const wMax = Math.max(0, ...m.cats.flatMap((c) => m.hues.map((h) => weight(c, h) || 0)));

  const sep = vals.some((v) => v < 0) ? T(locale, ' a ', ' to ') : '–';
  const full = (r) => (eb && r.lo !== null ? `${fmt(r.value)} (${fmt(r.lo)}${sep}${fmt(r.hi)})` : fmt(r.value));
  const natural = rowHeightOf(spec) ?? Math.round((K > 1 ? 22 * K + 8 : 30) * X);
  const frame = createFrame(spec, theme, { plot: m.cats.length * natural + 48 });
  const area = frame.layout(legend);
  const labW = m.cat ? Math.min(area.w * (area.w < 500 ? 0.34 : 0.32), Math.max(...m.cats.map((c) => measure(c, fs)))) + 14 : 0;
  const colW = (f) => Math.max(...[...res.values()].map((r) => measure(f(r), fs, 500))) + 14;
  // En un teléfono la columna de cifras deja sólo el estimado; el intervalo va en el tooltip.
  const short = spec.labels !== false && area.w - labW - colW(full) < 120;
  const show = short ? (r) => fmt(r.value) : full;
  const txtW = spec.labels === false ? 8 : colW(show);
  const rowH = spec.height === undefined ? natural : Math.max(16, (area.h - 48) / m.cats.length);
  const inner = { x: area.x + labW, y: area.y + 4, w: area.w - labW - txtW, h: rowH * m.cats.length };
  frame.fit(inner.y + inner.h + 44);
  const refs = spec.refLines === undefined ? [] : statRefs(spec.refLines, { x: [...res.values()].map((r) => r.value) }, locale);
  const none = isLog ? 1 : 0;
  const seen = vals.concat(spec.refLines === undefined ? [none] : refs.map((r) => r.x).filter((v) => Number.isFinite(v) && (!isLog || v > 0)));
  // En log, ajustado a los datos: una década entera dejaría los intervalos en un rincón.
  const tight = () => { const [a, b] = extent(seen), k = (b / a) ** 0.05; return [a / k, b * k]; };
  const ax = axisDomain(seen, { type: isLog ? 'log' : undefined, domain: spec.xDomain ?? (isLog ? tight() : undefined), nice: 'tight', count: Math.max(3, Math.round(inner.w / 80)) });
  if (spec._domains) { spec._domains.share = { horizontal: true, order: m.cats }; spec._domains.x = [ax.min, ax.max]; spec._domains.fits = true; }
  if (spec._measure) return frame.outline();
  const xS = ax.scale(inner.x + 6, inner.x + inner.w - 6);
  const x0 = inner.x, x1 = inner.x + inner.w;
  const TT = tipper(spec, m.data, locale);
  const body = [gridX(ax.ticks, xS, inner, theme, tickFmt(ax.isLog ? fmt : makeFormat(spec.format, locale, vals), ax), {})];
  if (spec.refLines === undefined && none >= ax.min && none <= ax.max) { const p = Math.round(xS(none)) + 0.5; body.push(el('line', { class: 'pa-ref', x1: p, x2: p, y1: inner.y, y2: inner.y + inner.h, stroke: theme.muted, strokeWidth: 1.25 })); }
  m.cats.forEach((c, i) => {
    const mid = inner.y + rowH * (i + 0.5), lit = !hl || hl.has(c);
    if (m.cat) body.push(rowName(inner.x - 10, mid, c, labW - 14, { size: fs, rowH, fill: lit ? theme.ink : theme.muted, textAnchor: 'end' }));
    m.hues.forEach((h, j) => {
      const r = at(c, h);
      if (!r) return;
      const cy = mid + (j - (K - 1) / 2) * Math.min(22 * X, (rowH - 4) / K);
      const on = lit || (hl && hl.has(h));
      const color = !on ? theme.dim : K <= 1 ? spec.colors?.[c] ?? colorOf(h) : colorOf(h);
      const w = weight(c, h), side = wMax > 0 ? 5 + 10 * Math.sqrt((w || 0) / wMax) : 9;
      const parts = [el('rect', { x: x0, y: cy - 10, width: inner.w, height: 20, fill: 'transparent' })];
      if (eb && r.lo !== r.hi) {
        const a = Math.max(x0, xS(r.lo)), b = Math.min(x1, xS(r.hi));
        if (b > a) parts.push(el('line', { x1: a, x2: b, y1: cy, y2: cy, stroke: color, strokeWidth: 1.75 }));
        // Un intervalo que sigue más allá del eje termina en una flecha.
        if (xS(r.lo) < x0 - 0.5) parts.push(el('path', { d: `M${x0 + 5},${cy - 4}L${x0},${cy}L${x0 + 5},${cy + 4}`, fill: 'none', stroke: color, strokeWidth: 1.75 }));
        if (xS(r.hi) > x1 + 0.5) parts.push(el('path', { d: `M${x1 - 5},${cy - 4}L${x1},${cy}L${x1 - 5},${cy + 4}`, fill: 'none', stroke: color, strokeWidth: 1.75 }));
      }
      const px = xS(r.value);
      if (px >= x0 - 1 && px <= x1 + 1) parts.push(el('rect', { x: px - side / 2, y: cy - side / 2, width: side, height: side, fill: color, stroke: theme.surface, strokeWidth: 1 }));
      body.push(g({ class: 'pa-m', 'data-tip': TT(m.rowsOf(c, h), fmtTipLabel(c, h), `${humanize(m.val)}: ${fmt(r.value)}`, eb && r.lo !== null ? `${r.label || intervalName}: ${fmt(r.lo)}${sep}${fmt(r.hi)}` : '', spec.size && Number.isFinite(w) ? `${humanize(spec.size)}: ${makeFormat(undefined, locale, [w])(w)}` : '') }, parts));
      if (spec.labels !== false) body.push(text(area.x + area.w, cy + 4, show(r), { fill: on ? theme.ink : theme.muted, fontSize: fs, fontWeight: 500, textAnchor: 'end' }));
    });
  });
  if (refs.length) body.push(refLinesX(refs, xS, inner, theme, fmt));
  const title = spec.xLabel ?? humanize(m.val);
  if (title) body.push(text(x1, inner.y + inner.h + 22 + 16 * X, title, { fill: theme.lede, fontSize: theme.type?.axis ?? 11.5, fontWeight: 500, textAnchor: 'end' }));
  // Cuántos intervalos no tocan la referencia: eso es lo que se lee.
  const clear = [...res.values()].filter((r) => r.lo !== null && r.hi !== null && (r.lo > none || r.hi < none)).length;
  const desc = say(locale, [
    'Estimaciones con su intervalo en {0 fila|filas}; {1 excluye|excluyen} el {2}.', 'Estimates with intervals in {0 row|rows}; {1 excludes|exclude} {2}.', 'Estimativas com intervalo em {0 linha|linhas}; {1 exclui|excluem} o {2}.',
    'Estimations avec intervalle, {0 ligne|lignes} ; {1 exclut|excluent} {2}.', 'Schätzungen mit Intervall in {0 Zeile|Zeilen}; {1 schließt|schließen} {2} aus.',
  ], res.size, clear, none)
    + extremesText([...res.entries()].map(([k, r]) => [k.split('\u0000').filter(Boolean).join(' · '), r.value]), fmt, locale);
  return frame.finish(body, { desc, type: 'point' });
}

// ── Descripción ────────────────────────────────────────────────────────────

const MEDIAN = ['mediana', 'median', 'mediana', 'médiane', 'Median'];

function describeGroups(m, stat, fmt, locale, kind, statName) {
  const rows = [];
  for (const c of m.cats) for (const h of m.hues) {
    const vs = m.get(c, h);
    if (vs.length) rows.push([fmtTipLabel(c, h) || humanize(m.val), stat(vs), vs.length]);
  }
  if (!rows.length) return kind + '.';
  rows.sort((a, b) => b[1] - a[1]);
  const hi = rows[0], lo = rows[rows.length - 1], args = [kind, noun(humanize(m.val), locale) || T(locale, 'valor', 'value'), rows.length, m.all.length];
  const head = say(locale, ['{0} de {1} en {2 grupo|grupos} ({3 observación|observaciones}).', '{0} of {1} across {2 group|groups} ({3 observation|observations}).', '{0} de {1} em {2 grupo|grupos} ({3 observação|observações}).', '{0} : {1}, {2 groupe|groupes} ({3 observation|observations}).', '{0}: {1}, {2 Gruppe|Gruppen} ({3 Beobachtung|Beobachtungen}).'], ...args);
  if (rows.length === 1) return `${head} ${statName.replace(/^./u, (c) => c.toUpperCase())}: ${fmt(hi[1])}.`;
  return head + say(locale, [' Mayor {0}: {1} ({2}). Menor: {3} ({4}).', ' Highest {0}: {1} ({2}). Lowest: {3} ({4}).', ' Maior {0}: {1} ({2}). Menor: {3} ({4}).', ' Maximum ({0}) : {1} ({2}). Minimum : {3} ({4}).', ' Höchster Wert ({0}): {1} ({2}). Niedrigster: {3} ({4}).'], statName, hi[0], fmt(hi[1]), lo[0], fmt(lo[1]));
}
