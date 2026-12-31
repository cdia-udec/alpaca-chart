// Regresión al estilo seaborn: regplot / lmplot (puntos + ajuste + banda de
// confianza), residplot (residuos) y jointplot (dispersión con marginales).
import { el, g, text, barPath, dotLayer, polyline, pd } from '../svg.js';
import { tipper } from '../tooltip.js';
import { measure } from '../text.js';
import { makeFormat, formatNumber } from '../format.js';
import { readable, halo, seriesColors } from '../theme.js';
import { liftContrast } from '../rgb.js';

// En oscuro una nube de puntos semitransparentes se funde con el navy aunque
// el color llegue a 3:1: los puntos suben a 4,5:1 (mismo tono).
const liftDark = (colorOf, theme) => (theme.mode === 'dark' ? (k) => liftContrast(colorOf(k), theme.surface, 4.5) : colorOf);
import { ensureData, requireField, num, fieldsOf, fieldKind, uniq, humanize, PlotError, highlightSet } from '../data.js';
import { yAxisMargin, yAxisTop, titlePads, yGrid, yTickLabels, gridX, quietCorner, xBaseline, hueField, axisDomain, tickFmt, axisTitles, inPlot, refLinesX, refLinesY } from '../axes.js';
import { createFrame, chartId } from '../frame.js';
import { polyfit, lowess, histogram, kde as kdeEst, extent } from '../stats.js';
import { esEn as T, isEn, say } from '../i18n.js';
import { fieldName } from '../meta.js';
import { placePointLabels, statRefs, tickBoxes, tickPad, hitsTicks } from '../labels.js';
import { ctx } from '../context.js';

const dec = (v, locale, d = 2) => formatNumber(v, d, locale);

/** Lee puntos (x, y, grupo, nombre) válidos para escalas log si corresponde. */
function readPoints(spec, { needY = true } = {}) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const numeric = fields.filter((f) => ['number', 'year'].includes(fieldKind(data, f)));
  const x = spec.x || numeric[0];
  const y = spec.y || numeric.find((f) => f !== x);
  requireField(data, x, 'x');
  if (needY) requireField(data, y, 'y');
  const hue = hueField(spec);
  if (hue) requireField(data, hue, 'hue');
  const labelF = spec.label ?? null;
  if (labelF) requireField(data, labelF, 'label');
  const xLog = spec.xScale === 'log' || (spec.logx && spec.xScale === undefined);
  const yLog = spec.yScale === 'log';
  const pts = data
    .map((r) => ({ x: num(r[x]), y: num(r[y]), k: hue ? String(r[hue]) : '', name: labelF ? String(r[labelF] ?? '') : '', row: r }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && (!xLog || p.x > 0) && (!yLog || p.y > 0));
  if (!pts.length) {
    const log = xLog || yLog;
    // Una fecha no entra en una regresión: hay dónde dibujarla.
    if (fieldKind(data, x) === 'date') throw isEn(spec.locale)
      ? new PlotError(`\`${x}\` holds dates, and this fit needs a number on x.`, 'Use `type: "scatter"` with `trend: true` (it takes dates on x), or `type: "line"`.')
      : new PlotError(`\`${x}\` son fechas, y este ajuste pide un número en x.`, 'Usa `type: "scatter"` con `trend: true` (acepta fechas en x), o `type: "line"`.');
    throw isEn(spec.locale)
      ? new PlotError(`No row has numeric values in both \`${x}\` and \`${y}\`${log ? ' (> 0 for a log scale)' : ''}.`, `Check that \`x\` and \`y\` are measures with numbers${log ? ', or drop the log scale' : ''}; to compare a measure across categories use \`type: "box"\`.`)
      : new PlotError(`Ninguna fila tiene valores numéricos en \`${x}\` y \`${y}\`${log ? ' (> 0 para escala log)' : ''}.`, `Revisa que \`x\` e \`y\` sean medidas con números${log ? ', o quita la escala log' : ''}; para comparar una medida entre categorías usa \`type: "box"\`.`);
  }
  const keys = hue ? uniq(pts.map((p) => p.k)) : [''];
  // Tooltips (opciones `tooltip`): de un punto, con su fila; de un grupo, con las de su `hue`.
  const TT = tipper(spec, data, spec.locale || 'es');
  const tipRow = (p, ...lines) => TT([p.row], ...lines);
  const tipKey = (k, ...lines) => TT(hue && k ? { [hue]: k } : [], ...lines);
  return { x, y, hx: humanize(x), hy: humanize(y), hue, labelF, pts, keys, xLog, yLog, tipRow, tipKey };
}

/** La banda de confianza de un ajuste como un área cerrada (`L`: puntos → trazo). */
const bandD = (L, band) => L(band.map(([x, , hi]) => [x, hi])) + 'L' + L(band.map(([x, lo]) => [x, lo]).reverse()).slice(1) + 'Z';

/** Ajuste de un grupo: devuelve { line: [[x,y]], band: [[x,lo,hi]] | null, r2, n }. */
function fitGroup(gp, spec, { xLog, xMin, xMax, steps = 90 }) {
  const fx = (v) => (spec.logx ? Math.log10(v) : v);
  const xs = gp.map((p) => fx(p.x)), ys = gp.map((p) => p.y);
  const [gLo, gHi] = extent(gp.map((p) => p.x));
  const lo = spec.truncate === false ? xMin : gLo;
  const hi = spec.truncate === false ? xMax : gHi;
  const grid = Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    return xLog ? 10 ** (Math.log10(lo) + (Math.log10(hi) - Math.log10(lo)) * t) : lo + (hi - lo) * t;
  });
  if (spec.lowess) {
    const lw = lowess(xs, ys, { frac: spec.frac ?? 2 / 3, anchorsOnly: true });
    const pts = lw.map(([t, v]) => [spec.logx ? 10 ** t : t, v]);
    return { line: pts, band: null, r2: null, n: gp.length };
  }
  // Con tan pocas x distintas no hay ajuste que dibujar: sólo los puntos.
  if (new Set(xs).size <= (spec.order ?? 1) || gp.length <= (spec.order ?? 1) + 1) return { line: [], band: null, r2: null, n: gp.length };
  const fit = polyfit(xs, ys, { order: spec.order ?? 1, level: typeof spec.ci === 'number' ? (spec.ci > 1 ? spec.ci / 100 : spec.ci) : 0.95 });
  const line = grid.map((v) => [v, fit.predict(fx(v))]);
  const band = spec.ci === false || spec.ci === null || gp.length < (spec.order ?? 1) + 3 ? null : grid.map((v) => [v, ...fit.band(fx(v))]);
  return { line, band, r2: fit.r2, n: fit.n, fit };
}

// ── regplot / lmplot ───────────────────────────────────────────────────────

/**
 * Dispersión con recta (o polinomio / LOWESS) ajustada y banda de confianza.
 * Opciones: x, y, hue, ci (95 | false), order, lowess, logx, truncate (true),
 * scatter (true), annotate, label + labels, xScale/yScale 'log', xDomain, yDomain.
 */
export function regplot(spec, theme) {
  const P = readPoints(spec);
  const { pts, keys, xLog, yLog } = P;
  const locale = spec.locale || 'es';
  const K = keys.length;
  const hl = highlightSet(spec);
  const focusKey = (k) => !hl || hl.has(k);
  const colorOf = liftDark(seriesColors({ spec, theme, keys, hl, thin: true }).colorOf, theme);
  const legend = K > 1 ? keys.map((k) => ({ label: k, color: colorOf(k) })) : [];
  const frame = createFrame(spec, theme, { plot: 460 });
  const area = frame.layout(legend);
  const M = theme.marks || {};

  // Una referencia fuera de los datos también se ve.
  const refs = statRefs(spec.refLines, { x: pts.map((p) => p.x), y: pts.map((p) => p.y) }, locale);
  const refsOf = (k, isLog) => refs.map((r) => r[k]).filter((v) => Number.isFinite(v) && (!isLog || v > 0));
  const xAx0 = axisDomain(pts.map((p) => p.x).concat(refsOf('x', xLog)), { type: xLog ? 'log' : undefined, domain: spec.xDomain, nice: 'tight', count: Math.max(3, Math.round(area.w / 110)) });
  const fits = keys.map((k) => fitGroup(pts.filter((p) => p.k === k), spec, { xLog, xMin: xAx0.min, xMax: xAx0.max }));
  const yVals = pts.map((p) => p.y).concat(refsOf('y', yLog), fits.flatMap((f) => f.line.map((q) => q[1])));
  const fx = makeFormat(spec.xFormat, locale, pts.map((p) => p.x));
  const fy = makeFormat(spec.yFormat ?? spec.format, locale, pts.map((p) => p.y));
  const yAx = axisDomain(yVals.filter((v) => !yLog || v > 0), { type: yLog ? 'log' : undefined, domain: spec.yDomain, nice: 'tight', count: Math.max(3, Math.round(area.h / 78)) });
  const yt = tickFmt(fy, yAx);
  const leftM = yAxisMargin(yAx.ticks, yt, theme);

  // Etiquetas al final de cada recta cuando hay grupos.
  const endLabels = K > 1 && spec.labels !== false && spec.endLabels !== false;
  const endText = (k, f) => (spec.annotate && f.r2 !== null ? `${k} · R² ${dec(f.r2, locale)}` : k);
  const endW = endLabels ? Math.max(...keys.map((k, i) => measure(endText(k, fits[i]), 12, 600))) + 12 : 0;
  const [top, padB] = titlePads(spec, theme);
  const r = spec.radius ?? (pts.length > 400 ? 2.5 : pts.length > 120 ? 3.25 : M.pointRadius ?? 4);
  const inner = { x: area.x + leftM, y: area.y + top, w: area.w - leftM - endW - 4, h: area.h - top - padB };
  const titles = { x: spec.xLabel ?? P.hx, y: spec.yLabel ?? P.hy };
  frame.plotArea(inner, titles);
  const pad = r + 2;
  const yS = yAx.scale(inner.y + inner.h - pad, inner.y + pad);
  let xS = xAx0.scale(inner.x + pad, inner.x + inner.w - pad);
  // Un punto (o la recta) sobre una marca del eje y: el trazado parte pasada esa columna.
  const boxes = tickBoxes(yAx.ticks, yS, yt, theme);
  if (pts.some((p) => hitsTicks(boxes, inner.x, xS(p.x) - r, yS(p.y) - r, yS(p.y) + r)) || fits.some((f) => f.line.some(([a, b]) => hitsTicks(boxes, inner.x, xS(a), yS(b) - 2, yS(b) + 2)))) xS = xAx0.scale(inner.x + Math.max(pad, tickPad(boxes, theme) + r), inner.x + inner.w - pad);
  if (spec._domains && typeof spec._domains === 'object') { spec._domains.x = [xAx0.min, xAx0.max]; spec._domains.y = [yAx.min, yAx.max]; spec._domains.xBand = padB; }
  if (spec._measure) return frame.outline();
  const clipId = chartId(spec, 'clip-reg');

  const body = [];
  body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h })));
  body.push(yGrid(yAx.ticks, yS, inner, theme, { baseline: NaN }));
  body.push(xBaseline(inner, theme));

  const L = (arr) => polyline(arr.map(([a, b]) => [xS(a), yS(Math.max(yLog ? 1e-12 : -Infinity, b))]));
  // Bandas primero, luego puntos, luego rectas encima.
  keys.forEach((k, i) => {
    const f = fits[i];
    if (!f.band || !focusKey(k)) return;
    body.push(el('path', { d: bandD(L, f.band), fill: colorOf(k), fillOpacity: M.bandOpacity ?? 0.16, clipPath: `url(#${clipId})` }));
  });
  if (spec.scatter !== false) {
    const order = [...pts].sort((a, b) => (focusKey(a.k) ? 1 : 0) - (focusKey(b.k) ? 1 : 0));
    const dots = order.filter((p) => inPlot(xS(p.x), yS(p.y), inner)).map((p) => ({
      class: 'pa-m', cx: xS(p.x), cy: yS(p.y), r, fill: colorOf(p.k), fillOpacity: K === 1 ? (M.dotOpacity ?? (theme.mode === 'dark' ? 0.95 : 0.85)) * 0.75 : M.dotOpacity ?? (theme.mode === 'dark' ? 0.95 : 0.85),
      stroke: pts.length > 400 ? 'none' : theme.surface, strokeWidth: 1.25,
      'data-tip': () => P.tipRow(p, p.name || p.k || '', `${P.hx}: ${fx(p.x)}`, `${P.hy}: ${fy(p.y)}`, p.name && p.k ? p.k : ''),
    }));
    body.push(g({ class: 'pa-points' }, dotLayer(dots, { maxTips: spec._maxTips })));
  }
  const ends = [];
  keys.forEach((k, i) => {
    const f = fits[i];
    if (!f.line.length) return;
    const c = K === 1 && spec.scatter !== false ? theme.ink : colorOf(k);
    const stats = f.r2 !== null ? `R² = ${dec(f.r2, locale)} · n = ${formatNumber(f.n, 0, locale)}` : `n = ${formatNumber(f.n, 0, locale)}`;
    // Una recta son dos puntos; las curvas (y las escalas log), la grilla entera.
    const straight = !spec.lowess && !spec.logx && !xLog && !yLog && (spec.order ?? 1) === 1;
    const d = L(straight ? [f.line[0], f.line[f.line.length - 1]] : f.line);
    body.push(g({ class: 'pa-m', 'data-tip': P.tipKey(k, k || T(spec.locale, 'Ajuste', 'Fit'), spec.lowess ? 'LOWESS' : (spec.order ?? 1) > 1 ? T(spec.locale, `Polinomio (orden ${spec.order})`, `Polynomial (order ${spec.order})`) : T(spec.locale, 'Ajuste lineal', 'Linear fit'), stats) }, [
      el('path', { d, fill: 'none', stroke: 'transparent', strokeWidth: 12, clipPath: `url(#${clipId})` }),
      el('path', { d, fill: 'none', stroke: c, strokeWidth: focusKey(k) ? (M.lineWidth ?? 2) + 0.25 : 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', opacity: K === 1 ? 0.9 : 1, clipPath: `url(#${clipId})` }),
    ]));
    const last = f.line[f.line.length - 1];
    if (endLabels && focusKey(k)) ends.push({ k, y: yS(last[1]), y0: yS(last[1]), x: xS(last[0]) + 8, t: endText(k, f) });
  });
  // Etiquetas finales: separación mínima de 14 px, con línea guía si se mueven.
  ends.sort((a, b) => a.y - b.y);
  for (let it = 0; it < 30; it++) for (let i = 1; i < ends.length; i++) { const d = ends[i].y - ends[i - 1].y; if (d < 14) { const s = (14 - d) / 2; ends[i].y += s; ends[i - 1].y -= s; } }
  for (const e of ends) {
    const lx = inner.x + inner.w + 6;
    if (Math.abs(e.y - e.y0) > 2 || e.x < lx - 10) body.push(el('path', { d: `M${(e.x - 6).toFixed(1)},${e.y0.toFixed(1)}L${(lx - 2).toFixed(1)},${e.y.toFixed(1)}`, stroke: colorOf(e.k), strokeOpacity: 0.55, strokeWidth: 1, strokeDasharray: '1.5 3', fill: 'none' })); // punteada: guía al rótulo, no la recta extendida
    body.push(text(lx, e.y + 4, e.t, { fill: readable(colorOf(e.k), theme), fontSize: 12, fontWeight: 600 }));
  }
  if (refs.length) {
    const o = { avoid: pts.map((p) => [xS(p.x), yS(p.y)]), placed: [] };
    body.push(refLinesY(refs, yS, inner, theme, fy, o), refLinesX(refs, xS, inner, theme, fx, o));
  }
  // Rótulos de puntos seleccionados.
  body.push(pointLabels(pts, spec, xS, yS, r, inner, theme, P));
  // Resumen discreto (un solo grupo).
  if (spec.annotate && K === 1 && fits[0].r2 !== null) {
    const s = `R² = ${dec(fits[0].r2, locale)} · n = ${formatNumber(fits[0].n, 0, locale)}`;
    // Va a la esquina con menos puntos y lejos de la recta.
    const occ = pts.map((p) => [xS(p.x), yS(p.y)]);
    if (fits[0].band) for (const b of fits[0].band) occ.push([xS(b[0]), yS((b[1] + b[2]) / 2)], [xS(b[0]), yS(b[1])], [xS(b[0]), yS(b[2])]);
    const qc = quietCorner(occ, inner, measure(s, 12) + 4, 16);
    body.push(text(qc.x, qc.y, s, { fill: theme.lede, fontSize: 12, textAnchor: qc.anchor, ...halo(theme) }));
  }
  body.push(gridX(xAx0.ticks, xS, inner, theme, tickFmt(fx, xAx0), { lines: false }));
  body.push(yTickLabels(yAx.ticks, yS, inner, theme, yt));
  axisTitles(body, theme, area, inner, titles);

  const desc = describeFits(keys, fits, P, locale, spec);
  return frame.finish(body, { desc, type: 'regplot' });
}

function describeFits(keys, fits, P, locale, spec) {
  const W = (...f) => say(locale, f);
  const parts = keys.map((k, i) => {
    const f = fits[i], pre = k ? k + ': ' : '';
    if (!f.line.length) return pre + W('faltan puntos para un ajuste', 'too few points for a fit', 'faltam pontos para um ajuste', 'trop peu de points pour un ajustement', 'zu wenige Punkte für eine Anpassung');
    const first = f.line[0][1], last = f.line[f.line.length - 1][1];
    // Una curva puede dar la vuelta: se mira su recorrido, no sólo las puntas.
    const [lo, hi] = extent(f.line.map((q) => q[1])), top = hi - Math.max(first, last) > 0.1 * (hi - lo), dip = Math.min(first, last) - lo > 0.1 * (hi - lo);
    const flat = hi - lo <= 1e-9 * Math.max(Math.abs(lo), Math.abs(hi), 1);
    return pre + (!flat && top && !dip ? W('el ajuste sube y luego baja', 'the fit rises, then falls', 'o ajuste sobe e depois desce', 'l’ajustement monte puis descend', 'die Anpassung steigt und fällt dann')
      : !flat && dip && !top ? W('el ajuste baja y luego sube', 'the fit falls, then rises', 'o ajuste desce e depois sobe', 'l’ajustement descend puis monte', 'die Anpassung fällt und steigt dann')
      : flat ? W('el ajuste se mantiene plano', 'the fit stays flat', 'o ajuste fica estável', 'l’ajustement reste plat', 'die Anpassung bleibt flach')
      : last > first ? W('el ajuste sube', 'the fit rises', 'o ajuste sobe', 'l’ajustement monte', 'die Anpassung steigt') : W('el ajuste baja', 'the fit falls', 'o ajuste desce', 'l’ajustement descend', 'die Anpassung fällt')) + (f.r2 !== null ? `, R² ${dec(f.r2, locale)}` : '');
  }).join('; ');
  const kind = spec.lowess ? 'LOWESS' : (spec.order ?? 1) > 1 ? W('polinomial', 'polynomial', 'polinomial', 'polynomial', 'polynomial') : W('lineal', 'linear', 'linear', 'linéaire', 'linear');
  return say(locale, [
    'Gráfico de regresión de {0} según {1}, con {2 punto|puntos} y ajuste {3}. {4}.', 'Regression plot of {0} vs {1} with {2 point|points} and a {3} fit. {4}.', 'Gráfico de regressão de {0} por {1}, com {2 ponto|pontos} e ajuste {3}. {4}.',
    'Régression : {0} selon {1}, {2 point|points}, ajustement {3}. {4}.', 'Regression: {0} nach {1}, {2 Punkt|Punkte}, Anpassung {3}. {4}.',
  ], fieldName(spec.yLabel, P.y, locale), fieldName(spec.xLabel, P.x, locale), P.pts.length, kind, parts.replace(/^./u, (c) => (keys[0] ? c : c.toUpperCase())));
}

function pointLabels(pts, spec, xS, yS, r, inner, theme, P) {
  if (!P.labelF || spec.labels === false || spec.labels === undefined) return '';
  let chosen;
  if (Array.isArray(spec.labels)) chosen = pts.filter((p) => spec.labels.map(String).includes(p.name));
  else if (typeof spec.labels === 'number') chosen = [...pts].sort((a, b) => b.y - a.y).slice(0, spec.labels);
  else return '';
  return g({ class: 'pa-labels' }, placePointLabels(chosen, { xS, yS, radius: () => r, inner, theme, marks: pts, must: () => Array.isArray(spec.labels) }));
}

/** Si un punto cae sobre una marca del eje y, la escala x parte pasada esa columna. */
function pastTicks(pts, xAx, xS, yS, yOf, r, yAx, yt, inner, theme) {
  const boxes = tickBoxes(yAx.ticks, yS, yt, theme);
  return pts.some((p) => hitsTicks(boxes, inner.x, xS(p.x) - r, yS(yOf(p)) - r, yS(yOf(p)) + r))
    ? xAx.scale(inner.x + Math.max(r + 2, tickPad(boxes, theme) + r), inner.x + inner.w - r - 2) : xS;
}

// ── residplot ──────────────────────────────────────────────────────────────

/** Residuos de la regresión versus x, con línea en cero y suavizado opcional (lowess: true). */
export function residplot(spec, theme) {
  const P = readPoints(spec);
  const locale = spec.locale || 'es';
  const fxv = (v) => (spec.logx ? Math.log10(v) : v);
  const fit = polyfit(P.pts.map((p) => fxv(p.x)), P.pts.map((p) => p.y), { order: spec.order ?? 1 });
  const res = P.pts.map((p) => ({ ...p, r: p.y - fit.predict(fxv(p.x)) }));
  const frame = createFrame(spec, theme, { plot: 360 });
  const colorOf = liftDark(seriesColors({ spec, theme, keys: P.keys, hl: highlightSet(spec), thin: true }).colorOf, theme);
  const area = frame.layout(P.keys.length > 1 ? P.keys.map((k) => ({ label: k, color: colorOf(k) })) : []);
  const M = theme.marks || {};
  const fx = makeFormat(spec.xFormat, locale, res.map((p) => p.x));
  const fy = makeFormat(spec.yFormat ?? spec.format, locale, res.map((p) => p.r));
  const clipId = chartId(spec, 'clip-res');
  const lim = extent(res.map((p) => Math.abs(p.r)))[1] || 1;
  const yAx = axisDomain([-lim, lim], { domain: spec.yDomain, count: Math.max(3, Math.round(area.h / 60)) });
  const yt = tickFmt(fy, yAx);
  const [top, padB] = titlePads(spec, theme);
  const inner = { x: area.x + yAxisMargin(yAx.ticks, yt, theme), y: area.y + top, w: 0, h: area.h - top - padB };
  inner.w = area.x + area.w - inner.x - 4;
  const titles = { x: spec.xLabel ?? P.hx, y: spec.yLabel ?? T(spec.locale, 'Residuo', 'Residual') };
  frame.plotArea(inner, titles);
  const r = res.length > 300 ? 2.5 : M.pointRadius ?? 4;
  const xAx = axisDomain(res.map((p) => p.x), { type: P.xLog ? 'log' : undefined, domain: spec.xDomain, nice: 'tight', count: Math.max(3, Math.round(inner.w / 90)) });
  const yS = yAx.scale(inner.y + inner.h, inner.y);
  const xS = pastTicks(res, xAx, xAx.scale(inner.x + r + 2, inner.x + inner.w - r - 2), yS, (p) => p.r, r, yAx, yt, inner, theme);
  if (spec._domains && typeof spec._domains === 'object') { spec._domains.x = [xAx.min, xAx.max]; spec._domains.y = [yAx.min, yAx.max]; spec._domains.xBand = padB; }
  if (spec._measure) return frame.outline();
  const body = [yGrid(yAx.ticks, yS, inner, theme, { baseline: NaN })];
  const y0 = Math.round(yS(0)) + 0.5;
  body.push(el('line', { x1: inner.x, x2: inner.x + inner.w, y1: y0, y2: y0, stroke: theme.ink, strokeWidth: 1.25, opacity: 0.6 }));
  body.push(g({}, dotLayer(res.filter((p) => inPlot(xS(p.x), yS(p.r), inner)).map((p) => ({ class: 'pa-m', cx: xS(p.x), cy: yS(p.r), r, fill: colorOf(p.k), fillOpacity: (M.dotOpacity ?? (theme.mode === 'dark' ? 0.95 : 0.85)) * 0.8, stroke: theme.surface, strokeWidth: 1.25, 'data-tip': () => P.tipRow(p, p.name || p.k, `${P.hx}: ${fx(p.x)}`, `${T(spec.locale, 'Residuo', 'Residual')}: ${fy(p.r)}`) })))));
  if (spec.lowess) {
    const lw = lowess(res.map((p) => p.x), res.map((p) => p.r), { anchorsOnly: true });
    body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h })));
    body.push(el('path', { clipPath: `url(#${clipId})`, d: polyline(lw.map(([a, b]) => [xS(a), yS(b)])), fill: 'none', stroke: P.keys.length > 1 ? theme.ink : theme.categorical[1], strokeWidth: M.lineWidth ?? 2 }));
  }
  body.push(gridX(xAx.ticks, xS, inner, theme, tickFmt(fx, xAx), { lines: false }));
  body.push(yTickLabels(yAx.ticks, yS, inner, theme, yt));
  axisTitles(body, theme, area, inner, titles);
  const sdv = Math.sqrt(res.reduce((a, p) => a + p.r * p.r, 0) / Math.max(1, res.length - (spec.order ?? 1) - 1));
  const desc = say(locale, [
    'Residuos de {0} sobre {1} ({2 punto|puntos}). Error estándar residual {3}.',
    'Residuals of {0} on {1} ({2 point|points}). Residual standard error {3}.',
    'Resíduos de {0} sobre {1} ({2 ponto|pontos}). Erro padrão residual {3}.',
    'Résidus : {0} selon {1} ({2 point|points}). Erreur type résiduelle {3}.',
    'Residuen: {0} auf {1} ({2 Punkt|Punkte}). Residualer Standardfehler {3}.',
  ], fieldName(null, P.y, locale), fieldName(spec.xLabel, P.x, locale), res.length, fy(sdv));
  return frame.finish(body, { desc, type: 'residplot' });
}

// ── jointplot ──────────────────────────────────────────────────────────────

/**
 * Dispersión central con distribuciones marginales arriba (x) y a la derecha (y).
 * Opciones: x, y, hue, kind ('scatter' | 'reg'), marginal ('hist' | 'kde'),
 * bins, ci, order, xScale/yScale 'log', xDomain, yDomain, label + labels.
 */
export function jointplot(spec, theme) {
  const P = readPoints(spec);
  const { pts, keys, xLog, yLog } = P;
  const locale = spec.locale || 'es';
  const K = keys.length;
  const colorOf = liftDark(seriesColors({ spec, theme, keys, hl: highlightSet(spec), thin: true }).colorOf, theme);
  const legend = K > 1 ? keys.map((k) => ({ label: k, color: colorOf(k) })) : [];
  const frame = createFrame(spec, theme, { plot: 540 });
  const area = frame.layout(legend);
  const M = theme.marks || {};
  const fx = makeFormat(spec.xFormat, locale, pts.map((p) => p.x));
  const fy = makeFormat(spec.yFormat ?? spec.format, locale, pts.map((p) => p.y));
  const xAx = axisDomain(pts.map((p) => p.x), { type: xLog ? 'log' : undefined, domain: spec.xDomain, nice: 'tight', count: Math.max(3, Math.round(area.w / 120)) });
  const yAx = axisDomain(pts.map((p) => p.y), { type: yLog ? 'log' : undefined, domain: spec.yDomain, nice: 'tight', count: Math.max(3, Math.round(area.h / 80)) });
  const yt = tickFmt(fy, yAx);
  const mH = Math.max(44, Math.min(90, area.h * 0.17));
  const gap = 6;
  const leftM = yAxisMargin(yAx.ticks, yt, theme);
  const topGap = gap + yAxisTop(theme);
  // El título del eje y va sobre la dispersión, no sobre la distribución de arriba.
  const yTitle = spec.yLabel === false || ctx.noY ? null : spec.yLabel ?? P.hy;
  const titleH = spec.yLabel === false ? 0 : Math.round(16 * ctx.textScale);
  const inner = { x: area.x + leftM, y: area.y + 4 + mH + topGap + titleH, w: 0, h: 0 };
  inner.w = area.x + area.w - inner.x - mH - gap;
  inner.h = area.y + area.h - 44 - inner.y;
  const r = spec.radius ?? (pts.length > 400 ? 2.5 : pts.length > 120 ? 3.25 : M.pointRadius ?? 4);
  let xS = xAx.scale(inner.x + r + 2, inner.x + inner.w - r - 2);
  const yS = yAx.scale(inner.y + inner.h - r - 2, inner.y + r + 2);
  xS = pastTicks(pts, xAx, xS, yS, (p) => p.y, r, yAx, yt, inner, theme);
  if (spec._domains && typeof spec._domains === 'object') { spec._domains.x = [xAx.min, xAx.max]; spec._domains.y = [yAx.min, yAx.max]; spec._domains.xBand = 44; }
  if (spec._measure) return frame.outline();
  const body = [yGrid(yAx.ticks, yS, inner, theme, { baseline: NaN })];
  body.push(xBaseline(inner, theme));

  // Marginales: comparten bins / grilla en el espacio de la escala.
  const tx = (v) => (xLog ? Math.log10(v) : v), ty = (v) => (yLog ? Math.log10(v) : v);
  const ix = (t) => (xLog ? 10 ** t : t), iy = (t) => (yLog ? 10 ** t : t);
  const marginal = spec.marginal || 'hist';
  const groups = keys.map((k) => pts.filter((p) => p.k === k));
  const topBox = { x: inner.x, y: inner.y - topGap - titleH - mH, w: inner.w, h: mH };
  const rightBox = { x: inner.x + inner.w + gap, y: inner.y, w: mH, h: inner.h };
  const op = K > 1 ? 0.55 : 0.85;
  if (marginal === 'kde') {
    // Densidad de cada grupo en el espacio de la escala, pesada por su tamaño.
    const dens = (t, sel, ax) => groups.map((gp) => (gp.length > 1 ? kdeEst(gp.map((p) => t(sel(p))), { extent: [t(ax.min), t(ax.max)], gridSize: 120 }).map(([u, d]) => [u, (d * gp.length) / pts.length]) : []));
    const kx = dens(tx, (p) => p.x, xAx), ky = dens(ty, (p) => p.y, yAx);
    const mx = Math.max(...kx.flat().map((p) => p[1]), 1e-12), my = Math.max(...ky.flat().map((p) => p[1]), 1e-12);
    // Cada curva: el área hasta la base de su caja (`foot`) y el trazo encima.
    const curve = (c, i, at, foot) => {
      if (!c.length) return;
      const pth = polyline(c.map(at));
      body.push(el('path', { d: `${pth}L${foot(c[c.length - 1][0])}L${foot(c[0][0])}Z`, fill: colorOf(keys[i]), fillOpacity: (M.areaOpacity ?? 0.12) * 1.5 }));
      body.push(el('path', { d: pth, fill: 'none', stroke: colorOf(keys[i]), strokeWidth: 1.75 }));
    };
    kx.forEach((c, i) => curve(c, i, ([t, d]) => [xS(ix(t)), topBox.y + topBox.h - (d / mx) * topBox.h], (t) => pd`${xS(ix(t))},${topBox.y + topBox.h}`));
    ky.forEach((c, i) => curve(c, i, ([t, d]) => [rightBox.x + (d / my) * rightBox.w, yS(iy(t))], (t) => `${rightBox.x},${yS(iy(t)).toFixed(2)}`));
  } else {
    // Bins exactos dentro del dominio del eje (cantidad según Freedman–Diaconis).
    const nb = (vs) => spec.bins ?? Math.max(8, Math.min(30, histogram(vs).length));
    const vx = pts.map((p) => tx(p.x)), vy = pts.map((p) => ty(p.y));
    const bx = histogram(vx, { bins: nb(vx), domain: [tx(xAx.min), tx(xAx.max)] });
    const by = histogram(vy, { bins: nb(vy), domain: [ty(yAx.min), ty(yAx.max)] });
    const countIn = (gp, bins, f, sel) => bins.map((b, i) => gp.filter((p) => { const t = f(sel(p)); return t >= b.x0 && (t < b.x1 || (i === bins.length - 1 && t <= b.x1)); }).length);
    const cx = groups.map((gp) => countIn(gp, bx, tx, (p) => p.x));
    const cy = groups.map((gp) => countIn(gp, by, ty, (p) => p.y));
    const mx = Math.max(...cx.flat(), 1), my = Math.max(...cy.flat(), 1);
    groups.forEach((gp, gi) => {
      const c = colorOf(keys[gi]);
      bx.forEach((b, i) => {
        const a0 = xS(ix(b.x0)) + 1, a1 = xS(ix(b.x1)) - 1;
        const h = (cx[gi][i] / mx) * topBox.h;
        if (h <= 0 || a1 <= a0) return;
        body.push(el('path', { class: 'pa-m', d: barPath(a0, topBox.y + topBox.h - h, a1 - a0, h, 'up', 2), fill: c, fillOpacity: op, 'data-tip': P.tipKey(keys[gi], `${fx(ix(b.x0))} – ${fx(ix(b.x1))}`, `${keys[gi] ? keys[gi] + ': ' : ''}${cx[gi][i]}`) }));
      });
      by.forEach((b, i) => {
        const a0 = yS(iy(b.x1)) + 1, a1 = yS(iy(b.x0)) - 1;
        const w = (cy[gi][i] / my) * rightBox.w;
        if (w <= 0 || a1 <= a0) return;
        body.push(el('path', { class: 'pa-m', d: barPath(rightBox.x, a0, w, a1 - a0, 'right', 2), fill: c, fillOpacity: op, 'data-tip': P.tipKey(keys[gi], `${fy(iy(b.x0))} – ${fy(iy(b.x1))}`, `${keys[gi] ? keys[gi] + ': ' : ''}${cy[gi][i]}`) }));
      });
    });
  }
  body.push(el('line', { x1: topBox.x, x2: topBox.x + topBox.w, y1: topBox.y + topBox.h + 0.5, y2: topBox.y + topBox.h + 0.5, stroke: theme.baseline ?? theme.axis }));
  body.push(el('line', { x1: rightBox.x - 0.5, x2: rightBox.x - 0.5, y1: rightBox.y, y2: rightBox.y + rightBox.h, stroke: theme.baseline ?? theme.axis }));

  // Ajuste opcional (kind: 'reg').
  if (spec.kind === 'reg') {
    const clipId = chartId(spec, 'clip-joint'), clipPath = `url(#${clipId})`;
    body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h })));
    keys.forEach((k, i) => {
      const f = fitGroup(groups[i], spec, { xLog, xMin: xAx.min, xMax: xAx.max });
      const L = (arr) => polyline(arr.map(([a, b]) => [xS(a), yS(Math.max(yLog ? 1e-12 : -Infinity, b))]));
      if (f.band) body.push(el('path', { d: bandD(L, f.band), fill: colorOf(k), fillOpacity: M.bandOpacity ?? 0.16, clipPath }));
      body.push(el('path', { clipPath, d: L(f.line), fill: 'none', stroke: K === 1 ? theme.ink : colorOf(k), strokeWidth: M.lineWidth ?? 2, opacity: 0.9 }));
    });
  }
  body.push(g({}, dotLayer(pts.filter((p) => inPlot(xS(p.x), yS(p.y), inner)).map((p) => ({ class: 'pa-m', cx: xS(p.x), cy: yS(p.y), r, fill: colorOf(p.k), fillOpacity: M.dotOpacity ?? (theme.mode === 'dark' ? 0.95 : 0.85), stroke: pts.length > 400 ? 'none' : theme.surface, strokeWidth: 1.25, 'data-tip': () => P.tipRow(p, p.name || p.k, `${P.hx}: ${fx(p.x)}`, `${P.hy}: ${fy(p.y)}`, p.name && p.k ? p.k : '') })))));
  const refs = statRefs(spec.refLines, { x: pts.map((p) => p.x), y: pts.map((p) => p.y) }, locale);
  if (refs.length) { const o = { avoid: pts.map((p) => [xS(p.x), yS(p.y)]), placed: [] }; body.push(refLinesY(refs, yS, inner, theme, fy, o), refLinesX(refs, xS, inner, theme, fx, o)); }
  body.push(pointLabels(pts, spec, xS, yS, r, inner, theme, P));
  body.push(gridX(xAx.ticks, xS, inner, theme, tickFmt(fx, xAx), { lines: false }));
  body.push(yTickLabels(yAx.ticks, yS, inner, theme, yt));
  axisTitles(body, theme, { ...area, y: inner.y - yAxisTop(theme) - titleH - 2 }, inner, { x: ctx.noX ? null : spec.xLabel ?? P.hx, y: yTitle });
  const fit = polyfit(pts.map((p) => (spec.logx ? tx(p.x) : p.x)), pts.map((p) => p.y), { order: spec.order ?? 1 });
  const desc = say(locale, [
    'Gráfico conjunto de {0} según {1}, con distribuciones marginales ({2 punto|puntos}, R² {3}).',
    'Joint plot of {0} vs {1} with marginal distributions ({2 point|points}, R² {3}).',
    'Gráfico conjunto de {0} por {1}, com distribuições marginais ({2 ponto|pontos}, R² {3}).',
    'Graphique joint : {0} selon {1}, avec distributions marginales ({2 point|points}, R² {3}).',
    'Gemeinsames Diagramm: {0} nach {1}, mit Randverteilungen ({2 Punkt|Punkte}, R² {3}).',
  ], fieldName(spec.yLabel, P.y, locale), fieldName(spec.xLabel, P.x, locale), pts.length, dec(fit.r2, locale));
  return frame.finish(body, { desc, type: 'jointplot' });
}

