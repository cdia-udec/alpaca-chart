// Densidad en dos medidas: el plano se parte en celdas (hexágonos o cuadrados) y
// el color dice cuántos puntos caen en cada una, o el resumen de un tercer campo.
// Para cuando una dispersión es una mancha: el costo no depende de cuántas filas
// se dibujan, sólo de cuántas celdas quedan ocupadas.
import { tipper } from '../tooltip.js';
import { el, g, r1 } from '../svg.js';
import { makeFormat, formatNumber, shareFmt } from '../format.js';
import { ensureData, requireField, fieldsOf, fieldKind, num, humanize, highlightSet, aggregate, push, PlotError } from '../data.js';
import { yGrid, gridX, yTickLabels, yAxisMargin, titlePads, xBaseline, axisTitles, axisDomain, tickFmt, colorAxis, refLinesX, refLinesY, inPlot } from '../axes.js';
import { binnedScale } from '../colorscales.js';
import { linear, log } from '../scale.js';
import { extent, median } from '../stats.js';
import { createFrame } from '../frame.js';
import { placePointLabels, statRefs } from '../labels.js';
import { esEn as T, isEn, say } from '../i18n.js';
import { aspectTicks } from '../aspect.js';

/** Nombre corto de cada resumen, para la leyenda y el tooltip. */
export const howName = (how, locale) => ({
  sum: T(locale, 'suma', 'sum'), mean: T(locale, 'promedio', 'mean'), avg: T(locale, 'promedio', 'mean'), median: T(locale, 'mediana', 'median'),
  max: T(locale, 'máximo', 'max'), min: T(locale, 'mínimo', 'min'), first: T(locale, 'primero', 'first'), last: T(locale, 'último', 'last'),
}[how] ?? how);

/** Resume una lista de valores (la mediana, exacta). */
export const reduceBy = (vs, how) => (how === 'median' ? median(vs) : aggregate(vs, how));

export function hexbin(spec, theme) {
  const data = ensureData(spec);
  const locale = spec.locale || 'es', en = isEn(locale);
  const fields = fieldsOf(data);
  const sample = data.length > 400 ? data.slice(0, 400) : data;
  const numeric = spec.x && spec.y ? [] : fields.filter((f) => ['number', 'year'].includes(fieldKind(sample, f)) && f !== spec.value);
  const x = spec.x ?? numeric.find((f) => f !== spec.y), y = spec.y ?? numeric.find((f) => f !== x);
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  const how = spec.aggregate === 'count' ? 'count' : spec.value !== undefined ? spec.aggregate ?? 'mean' : 'count';
  const value = how === 'count' ? null : spec.value;
  if (value) requireField(data, value, 'value');
  const xLog = spec.xScale === 'log', yLog = spec.yScale === 'log';

  // Arreglos con tipo, sin un objeto por punto: 100 mil filas en unas decenas de ms.
  const N = data.length, X = new Float64Array(N), Y = new Float64Array(N), V = value ? new Float64Array(N) : null;
  const inX = Array.isArray(spec.xDomain) ? spec.xDomain : [-Infinity, Infinity], inY = Array.isArray(spec.yDomain) ? spec.yDomain : [-Infinity, Infinity];
  let m = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const r of data) {
    const a = num(r[x]), b = num(r[y]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || (xLog && a <= 0) || (yLog && b <= 0) || a < inX[0] || a > inX[1] || b < inY[0] || b > inY[1]) continue;
    if (V) { const v = num(r[value]); if (!Number.isFinite(v)) continue; V[m] = v; }
    X[m] = a; Y[m] = b; m++;
    if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b;
  }
  if (!m) {
    const which = [x, y, value].find((f) => f && !data.some((r) => Number.isFinite(num(r[f])))) ?? x ?? 'x';
    const note = xLog || yLog ? T(locale, ' (en escala log solo cuentan valores > 0)', ' (on a log scale only values > 0 count)') : '';
    throw new PlotError(T(locale, `No hay puntos para agrupar: revisa \`${which}\`${note}.`, `No points to bin: check \`${which}\`${note}.`),
      T(locale, `Usa campos numéricos en x e y. Campos: ${fields.join(', ')}.`, `Use numeric fields for x and y. Fields: ${fields.join(', ')}.`));
  }

  // Muestra para los formatos (decimales, años): los extremos y algunos del medio.
  const some = (A, a, b) => { const o = [a, b]; for (let i = 0; i < m; i += Math.max(1, Math.floor(m / 60))) o.push(A[i]); return o; };
  const fx = makeFormat(spec.xFormat, locale, some(X, x0, x1)), fy = makeFormat(spec.yFormat, locale, some(Y, y0, y1));
  const fn = (v) => formatNumber(v, 0, locale);

  // La leyenda depende de los conteos y los conteos del tamaño del trazado: se
  // mide con una rampa de muestra, que ocupa lo mismo que la definitiva.
  const title = spec.legendTitle ?? (value ? `${humanize(value)} (${howName(how, locale)})` : T(locale, 'Puntos por celda', 'Points per cell'));
  const cs = binnedScale(spec);
  const probe = cs ? { type: 'steps', colors: cs.colors, labels: [], title } : { type: 'ramp', stops: theme.sequential.slice(1), min: '', max: '', title };
  const frame0 = createFrame(spec, theme, { plot: 460 }), area = frame0.layout([probe]);

  const dx = axisDomain([x0, x1], { type: xLog ? 'log' : undefined, domain: spec.xDomain, nice: 'tight', count: Math.max(3, Math.round(area.w / 110)) });
  const dy = axisDomain([y0, y1], { type: yLog ? 'log' : undefined, domain: spec.yDomain, nice: 'tight', count: aspectTicks(spec, Math.max(3, Math.round(area.h / 70))) });
  const xtf = tickFmt(fx, dx), ytf = tickFmt(fy, dy);
  // Las celdas llenan el plano: las marcas del eje y van por fuera.
  const left = yAxisMargin(dy.ticks, ytf, theme, false);
  if (spec._domains) { spec._domains.x = [dx.min, dx.max]; spec._domains.y = [dy.min, dy.max]; spec._domains.xBand = titlePads(spec, theme)[1]; }
  const [padT, padB] = titlePads(spec, theme, false);
  const top = area.y + padT;
  const inner = { x: area.x + left, y: top, w: area.w - left - 2, h: Math.max(40, area.y + area.h - top - padB) };
  const titles = { x: spec.xLabel ?? humanize(x), y: spec.yLabel ?? humanize(y) };
  frame0.plotArea(inner, titles);

  // Celdas en píxeles: hexágonos regulares sea cual sea la escala de cada eje.
  const square = spec.shape === 'square';
  const asked = spec._bins ?? spec.bins;
  const auto = Math.max(8, Math.min(48, Math.round(2.1 * Math.cbrt(m)), Math.floor(inner.w / 9)));
  const nx = asked > 0 ? Math.max(2, Math.min(200, Math.round(asked), Math.max(2, Math.floor(inner.w / 2)))) : auto;
  const W = inner.w / (nx + 0.5), R = W / Math.sqrt(3), DY = square ? W : R * 1.5;
  const pad = square ? W / 2 : R;
  const xS = (xLog ? log : linear)(dx.min, dx.max, inner.x + W / 2, inner.x + inner.w - W / 2);
  const yS = (yLog ? log : linear)(dy.min, dy.max, inner.y + inner.h - pad, inner.y + pad);
  const cols = nx + 3, rows = Math.ceil(inner.h / DY) + 3;
  const cnt = new Uint32Array(cols * rows);
  const acc = value && !['median', 'first', 'last'].includes(how) ? new Float64Array(cols * rows).fill(how === 'max' ? -Infinity : how === 'min' ? Infinity : 0) : null;
  const lists = value && !acc ? new Map() : null;
  const ox = inner.x + W / 2, oy = inner.y + pad;
  const L10 = Math.LOG10E, kx = xLog ? (xS(dx.max) - xS(dx.min)) / Math.log10(dx.max / dx.min) : (xS(dx.max) - xS(dx.min)) / (dx.max - dx.min || 1);
  const ky = yLog ? (yS(dy.max) - yS(dy.min)) / Math.log10(dy.max / dy.min) : (yS(dy.max) - yS(dy.min)) / (dy.max - dy.min || 1);
  const bx = xS(dx.min), by = yS(dy.min), lx = Math.log(dx.min), ly = Math.log(dy.min);
  for (let i = 0; i < m; i++) {
    const px = (bx + (xLog ? (Math.log(X[i]) - lx) * L10 : X[i] - dx.min) * kx - ox) / W;
    const py = (by + (yLog ? (Math.log(Y[i]) - ly) * L10 : Y[i] - dy.min) * ky - oy) / DY;
    let c, r = Math.round(py);
    if (square) c = Math.round(px);
    else {
      // El centro más cercano: el de su fila, o el de la fila vecina si cae en la punta.
      const odd = r & 1;
      c = Math.round(px - odd / 2);
      const ey = py - r;
      if (Math.abs(ey) * 3 > 1) {
        const ex = px - odd / 2 - c;
        const r2 = r + (ey < 0 ? -1 : 1), c2 = Math.round(px - (r2 & 1) / 2);
        const fx2 = px - (r2 & 1) / 2 - c2, fy2 = py - r2;
        // Distancias en unidades de W: una fila mide √3/2.
        if (ex * ex + 0.75 * ey * ey > fx2 * fx2 + 0.75 * fy2 * fy2) { r = r2; c = c2; }
      }
    }
    const k = (r + 1) * cols + c + 1;
    cnt[k]++;
    if (acc) { const v = V[i]; if (how === 'max') { if (v > acc[k]) acc[k] = v; } else if (how === 'min') { if (v < acc[k]) acc[k] = v; } else acc[k] += v; } else if (lists) push(lists, k, V[i]);
  }
  const cells = [];
  for (let k = 0; k < cnt.length; k++) {
    if (!cnt[k]) continue;
    const v = !value ? cnt[k] : lists ? reduceBy(lists.get(k), how) : how === 'mean' || how === 'avg' ? acc[k] / cnt[k] : acc[k];
    cells.push({ r: Math.floor(k / cols) - 1, c: (k % cols) - 1, n: cnt[k], v });
  }

  const vs = cells.map((c) => c.v);
  const vDom = spec._vDomain ?? extent(vs);
  if (spec._domains) spec._domains.v = extent(vs);
  const fv = value ? makeFormat(spec.format, locale, vs) : fn;
  // Conteos: casi todas las celdas tienen pocos puntos y unas pocas, muchos. La
  // rampa se curva para que la celda típica quede cerca del primer tercio.
  const typical = (median(vs) - vDom[0]) / (vDom[1] - vDom[0] || 1);
  const gamma = spec._gamma ?? (value || !(typical > 0) ? (value ? 1 : 0.5) : Math.max(0.35, Math.min(1, Math.log(0.35) / Math.log(Math.min(0.99, typical)))));
  if (spec._domains) spec._domains.share = { _bins: nx, _gamma: gamma };
  const { color, legend: key } = colorAxis(spec, theme, vDom, { fmt: value ? fv : (v) => (Number.isInteger(v) ? fn(v) : ''), title, gamma, auto: !!value });
  const frame = createFrame(spec, theme, { plot: 460 });
  frame.layout(key.length ? key : [{ ...probe, min: fv(vDom[0]), stops: [color(vDom[0]), color(vDom[0])] }]);

  const TT = tipper(spec, null, locale);
  const share = shareFmt(locale), hx = humanize(x), hy = humanize(y);
  const gap = W > 9 ? 1 : W > 5 ? 0.5 : 0;
  const rr = R - gap / Math.sqrt(3), ww = (W - gap) / 2, sq = W - gap;
  const hex = `l${r1(ww)},${r1(rr / 2)}v${r1(rr)}l${r1(-ww)},${r1(rr / 2)}l${r1(-ww)},${r1(-rr / 2)}v${r1(-rr)}z`;
  const near = (S, p, f, d) => { const a = S.invert(p - W / 2), b = S.invert(p + W / 2); return `${f(+Math.min(a, b).toPrecision(d))} – ${f(+Math.max(a, b).toPrecision(d))}`; };
  const marks = cells.map((c) => {
    const cx = ox + (c.c + (square ? 0 : (c.r & 1) / 2)) * W, cy = oy + c.r * DY;
    const t = TT([], value ? fv(c.v) : `${fn(c.n)} ${c.n === 1 ? T(locale, 'punto', 'point') : T(locale, 'puntos', 'points')} (${share(c.n, m)})`,
      `${hx}: ${near(xS, cx, fx, 3)}`, `${hy}: ${near(yS, cy, fy, 3)}`, value ? `n = ${fn(c.n)}` : '');
    return square
      ? el('rect', { class: 'pa-m', x: r1(cx - sq / 2), y: r1(cy - sq / 2), width: r1(sq), height: r1(sq), rx: gap ? 1.5 : 0, fill: color(c.v), 'data-tip': t })
      : el('path', { class: 'pa-m', d: `M${r1(cx)},${r1(cy - rr)}${hex}`, fill: color(c.v), 'data-tip': t });
  });

  const refs = statRefs(spec.refLines, { x: X.subarray(0, m), y: Y.subarray(0, m) }, locale);
  const body = [yGrid(dy.ticks, yS, inner, theme, { baseline: NaN }), gridX(dx.ticks, xS, inner, theme, xtf, { baseline: NaN }), ...marks, xBaseline(inner, theme),
    yTickLabels(dy.ticks, yS, inner, theme, ytf, { inside: false })];
  axisTitles(body, theme, area, inner, titles);
  body.push(refLinesX(refs, xS, inner, theme, fx), refLinesY(refs, yS, inner, theme, fy));

  // `label` + `highlight`: esas filas se marcan sobre las celdas, con su nombre.
  const hl = highlightSet(spec);
  if (hl && typeof spec.label === 'string') {
    requireField(data, spec.label, 'label');
    const pts = data.filter((r) => hl.has(String(r[spec.label]))).slice(0, 40)
      .map((r) => ({ r, name: String(r[spec.label]), x: num(r[x]), y: num(r[y]) }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && (!xLog || p.x > 0) && (!yLog || p.y > 0) && inPlot(xS(p.x), yS(p.y), inner));
    for (const p of pts) body.push(el('circle', { class: 'pa-m', cx: xS(p.x), cy: yS(p.y), r: 5, fill: spec.colors?.[p.name] ?? spec.highlightColor ?? theme.accent ?? theme.ink, stroke: theme.surface, strokeWidth: 2, 'data-tip': TT([p.r], p.name, `${hx}: ${fx(p.x)}`, `${hy}: ${fy(p.y)}`) }));
    body.push(...placePointLabels(pts, { xS, yS, radius: () => 6, inner, theme }));
  }

  const top1 = cells.reduce((a, c) => (c.v > a.v ? c : a), cells[0]);
  const at = `${hx} ≈ ${fx(+xS.invert(ox + (top1.c + (square ? 0 : (top1.r & 1) / 2)) * W).toPrecision(2))}, ${hy} ≈ ${fy(+yS.invert(oy + top1.r * DY).toPrecision(2))}`;
  const desc = say(locale, [
    'Densidad de {0 punto|puntos}: {1} según {2}, en {3 celda|celdas}.{4} Máximo cerca de {5} ({6}).',
    'Density of {0 point|points}: {1} vs {2}, in {3 cell|cells}.{4} Highest near {5} ({6}).',
    'Densidade de {0 ponto|pontos}: {1} por {2}, em {3 célula|células}.{4} Máximo perto de {5} ({6}).',
    'Densité de {0 point|points} : {1} selon {2}, {3 cellule|cellules}.{4} Maximum près de {5} ({6}).',
    'Dichte von {0 Punkt|Punkten}: {1} nach {2}, {3 Zelle|Zellen}.{4} Maximum bei {5} ({6}).',
  ], m, hy, hx, cells.length, value ? say(locale, [' Color: {0}.', ' Color: {0}.', ' Cor: {0}.', ' Couleur : {0}.', ' Farbe: {0}.'], title) : '', at, fv(top1.v));
  return frame.finish(g({}, body), { desc, type: 'hexbin' });
}
