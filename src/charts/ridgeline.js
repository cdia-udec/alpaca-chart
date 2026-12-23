// Crestas: la distribución de una medida en muchos grupos, una densidad por fila
// sobre un eje x común. Todas usan el mismo suavizado y la misma escala de alto:
// una cresta más alta es una distribución más concentrada, no más datos.
import { tipper } from '../tooltip.js';
import { el, g, text, polyline } from '../svg.js';
import { measure, truncate, wrapBalanced } from '../text.js';
import { makeFormat, formatNumber, parseDate, formatDate } from '../format.js';
import { dateUnit } from '../scale.js';
import { seriesColors, ramp, isColor, contrast } from '../theme.js';
import { ensureData, fieldsOf, fieldKind, requireField, uniq, num, blank, humanize, highlightSet, seriesField, colorLiteral, ordinalOrder, PlotError } from '../data.js';
import { gridX, axisDomain, tickFmt, refLinesX, objList } from '../axes.js';
import { createFrame } from '../frame.js';
import { kde, scottBandwidth, quantile, sortedNums, extent, median, naturalBounds } from '../stats.js';
import { ctx } from '../context.js';
import { esEn as T, isEn, say } from '../i18n.js';
import { fieldName } from '../meta.js';

const GRID = 180;

export function ridgeline(spec, theme) {
  const data = ensureData(spec);
  const locale = spec.locale || 'es', en = isEn(locale);
  const fields = fieldsOf(data);
  const kindOf = (f) => (fields.includes(f) ? fieldKind(data, f) : 'empty');
  const isNum = (f) => kindOf(f) === 'number';
  const hue = seriesField(spec);
  let y = spec.y ?? (spec.x !== undefined && !isNum(spec.x) ? spec.x : fields.find((f) => f !== spec.x && f !== hue && !isNum(f)));
  let x = spec.x !== undefined && spec.x !== y ? spec.x : fields.find((f) => f !== y && isNum(f));
  // `x` categoría e `y` medida (como en box): se dan vuelta solos.
  if (isNum(y) && fields.includes(x) && !isNum(x) && kindOf(x) !== 'year') [x, y] = [y, x];
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  if (hue) requireField(data, hue, 'hue');

  const isLog = spec.xScale === 'log';
  const f = isLog ? Math.log10 : (v) => v, inv = isLog ? (t) => 10 ** t : (t) => t;
  const nameOf = (r) => (blank(r[y]) ? T(locale, '(sin dato)', '(no data)') : String(r[y]));
  const groups = new Map(); // grupo → hue → valores (en la escala del eje)
  const hues = hue ? uniq(data.map((r) => String(r[hue]))) : [''];
  for (const r of data) {
    const v = num(r[x]);
    if (!Number.isFinite(v) || (isLog && v <= 0)) continue;
    const k = nameOf(r), h = hue ? String(r[hue]) : '';
    let m = groups.get(k);
    if (!m) groups.set(k, (m = new Map()));
    let l = m.get(h);
    if (!l) m.set(h, (l = []));
    l.push(f(v));
  }
  if (!groups.size) {
    throw new PlotError(T(locale, `No hay valores numéricos en \`${x}\`${isLog ? ' (en escala log solo cuentan valores > 0)' : ''}.`, `No numeric values in \`${x}\`${isLog ? ' (on a log scale only values > 0 count)' : ''}.`),
      T(locale, 'Usa x: la medida e y: el grupo, con varias filas por grupo.', 'Use x: the measure and y: the group, with several rows per group.'));
  }

  // Orden de las filas.
  const allOf = new Map([...groups].map(([k, m]) => [k, sortedNums([...m.values()].flat())]));
  const med = new Map([...allOf].map(([k, v]) => [k, quantile(v, 0.5)]));
  let cats = [...groups.keys()];
  const kind = kindOf(y);
  if (kind === 'year' || kind === 'number') cats.sort((a, b) => num(a) - num(b));
  else if (kind === 'date') cats.sort((a, b) => parseDate(a) - parseDate(b));
  else cats = ordinalOrder(cats) ?? cats;
  if (spec.sort === 'median' || spec.sort === 'asc') cats.sort((a, b) => med.get(a) - med.get(b));
  else if (spec.sort === 'desc') cats.sort((a, b) => med.get(b) - med.get(a));
  else if (spec.sort === 'alpha') cats.sort((a, b) => a.localeCompare(b, locale));
  const order = Array.isArray(spec.order) ? spec.order.map(String) : spec._order;
  if (order) { const at = (c) => { const i = order.indexOf(c); return i < 0 ? Infinity : i; }; cats = [...cats].sort((a, b) => at(a) - at(b) || 0); }
  // Un panel de un facet: las filas de todos, aunque aquí falte alguna.
  if (spec._order) cats = [...spec._order];
  const n = cats.length;

  // Un solo ancho de banda para todas: la mediana de los de cada densidad (con
  // 3 o más valores distintos). Anchos propios harían ver más lisa a la fila con menos datos.
  const curvesIn = [];
  for (const k of cats) for (const [h, vs] of groups.get(k) || []) curvesIn.push({ k, h, vs, ok: vs.length >= 3 });
  const [dmin, dmax] = extent([...allOf.values()].flatMap((v) => [v[0], v[v.length - 1]]));
  let bw = spec._bw;
  if (!bw) {
    const own = curvesIn.filter((c) => c.ok && c.vs.some((v) => v !== c.vs[0])).map((c) => scottBandwidth(c.vs));
    bw = (+spec.bandwidth > 0 ? +spec.bandwidth : own.length ? median(own) : (dmax - dmin) / 12 || Math.abs(dmin) * 0.05 || 1) * (+spec.bwAdjust > 0 ? +spec.bwAdjust : 1);
  }
  // Sin valores negativos, la densidad no inventa una cola bajo el 0 (ni una proporción sobre 100%).
  const isPct = [spec.xFormat ?? spec.format].some((q) => q === 'percent' || q?.type === 'percent');
  const bounds = isLog || Array.isArray(spec.clip) ? undefined : naturalBounds(dmin, dmax, isPct);
  const cut = spec.cut ?? 2.5;
  let lo = dmin - cut * bw, hi = dmax + cut * bw;
  if (bounds) { lo = Math.max(lo, bounds[0]); hi = Math.min(hi, bounds[1]); }
  if (Array.isArray(spec.clip)) { lo = Math.max(lo, f(spec.clip[0])); hi = Math.min(hi, f(spec.clip[1])); }
  if (Array.isArray(spec.xDomain)) { lo = f(spec.xDomain[0]); hi = f(spec.xDomain[1]); }
  for (const c of curvesIn) c.d = c.ok ? kde(c.vs, { bandwidth: bw, extent: [lo, hi], gridSize: GRID, bounds }) : null;
  const peakOf = (c) => (c.d ? c.d.reduce((m, p) => Math.max(m, p[1]), 0) : 0);
  // En un facet, la escala de alto es la del panel más concentrado (llega por `yDomain`).
  const dTop = Math.max(spec._order && Array.isArray(spec.yDomain) ? spec.yDomain[1] : 0, ...curvesIn.map(peakOf));

  const hl = highlightSet(spec);
  const K = hues.length;
  const sc = seriesColors({ spec, theme, keys: hues, single: !hue });
  const on = (k, h) => !hl || hl.has(k) || (hue && hl.has(h));
  // El tono de cada fila sigue su mediana (la rampa del tema): el color repite el
  // eje x y ordena la vista. `fill: true` o un `color` fijo dan un solo color.
  const medR = spec._medR ?? extent([...med.values()]);
  const medT = (k) => (medR[1] > medR[0] ? Math.max(0, Math.min(1, (med.get(k) - medR[0]) / (medR[1] - medR[0]))) : 0.5);
  const byMedian = !hue && !hl && (spec.fill === 'median' || ((spec.fill === undefined || spec.fill === null) && !colorLiteral(spec) && n > 2));
  const colorOf = (k, h) => (!on(k, h) ? theme.dim : !hue && isColor(spec.colors?.[k]) ? spec.colors[k] : byMedian ? ramp(theme.sequential.slice(2), medT(k)) : sc.colorOf(h));
  const legend = hue && K > 1 ? hues.map((h) => ({ label: h, color: hl && hl.has(h) === false && hues.some((q) => hl.has(q)) ? theme.dim : sc.cmap.get(h), shape: 'square' })) : [];

  // Alto: el paso entre filas; la cresta más alta mide paso / (1 − overlap).
  const ov = Math.max(0, Math.min(0.85, Number.isFinite(+spec.overlap) && spec.overlap !== null ? +spec.overlap : K > 1 ? 0.4 : 0.6));
  const AX = theme.type?.axis ?? 11.5, NS = AX + 0.5;
  const step0 = spec.rowHeight > 0 ? +spec.rowHeight : Math.max(26 * ctx.textScale, Math.min(64, 440 / n));
  const relTop = (k, i, step) => Math.max(0, ...curvesIn.filter((c) => c.k === k).map((c) => (peakOf(c) / (dTop || 1)) * (step / (1 - ov)))) - (i + 1) * step;
  // Lo que las primeras filas suben por sobre la suya.
  const rise = (step) => (spec._order ? step / (1 - ov) - step + 4 : Math.max(4, ...cats.map((k, i) => relTop(k, i, step) + 4)));
  const title = spec.xLabel === false ? null : spec.xLabel ?? humanize(x);
  const axH = 26 * ctx.textScale + (title ? 20 * ctx.textScale : 0);
  const frame = createFrame(spec, theme, { height: Math.round(rise(step0) + n * step0 + axH) });
  let area = frame.layout(legend);
  area = frame.fit(area.y + rise(step0) + n * step0 + axH, area);
  // Con un alto dado, el paso que lo llena (rise crece con el paso).
  const room = area.h - axH;
  const step = Math.max(4, room / (n + rise(100) / 100));
  const H = step / (1 - ov);
  const unit = kind === 'date' ? dateUnit(cats.map(parseDate).filter(Number.isFinite)) : null;
  const shown = (k) => (unit && Number.isFinite(parseDate(k)) ? formatDate(parseDate(k), unit, locale) : k);
  const nameW = Math.min(Math.max(...cats.map((k) => measure(shown(k), NS, 500))), area.w * 0.3);
  const vals = [...allOf.values()].flatMap((v) => [inv(v[0]), inv(quantile(v, 0.5)), inv(v[v.length - 1])]);
  const fx = makeFormat(spec.xFormat ?? spec.format, locale, vals);
  const x0 = area.x + nameW + 12;
  const inner = { x: x0, y: area.y, w: area.x + area.w - x0 - 6, h: room };
  frame.plotArea(inner, { x: title });
  const dom = [inv(lo), inv(hi)];
  const ax = axisDomain(dom, { type: isLog ? 'log' : undefined, domain: dom, count: Math.max(3, Math.round(inner.w / 95)) });
  if (spec._domains) { spec._domains.x = dom; if (spec._order) spec._domains.y = [0, dTop]; spec._domains.share = { _order: cats, _bw: bw, _medR: medR }; }
  const xS = ax.scale(inner.x, inner.x + inner.w), tS = (t) => inner.x + ((t - lo) / (hi - lo || 1)) * inner.w;
  const baseY = (i) => inner.y + inner.h - (n - 1 - i) * step;

  const body = [gridX(ax.ticks, xS, inner, theme, tickFmt(fx, ax), { baseline: NaN })];
  const TT = tipper(spec, data, locale);
  const lineH = NS * 1.18 * ctx.textScale;
  const every = Math.max(1, Math.ceil((NS * ctx.textScale) / step));
  const withMedian = spec.median !== false && K === 1;
  const filled = spec.fill !== false;
  const M = theme.marks || {};
  const loose = []; // los valores sueltos, sobre las crestas vecinas
  cats.forEach((k, i) => {
    const by = baseY(i), rowY = Math.round(by) + 0.5;
    const strong = !hl || hl.has(k) || (hue && hues.some((h) => hl.has(h)));
    if (i % every === 0) {
      const lab = shown(k);
      const ls = measure(lab, NS, 500) > nameW + 0.5 && step >= 2 * lineH ? wrapBalanced(lab, nameW + 0.5, NS, 500, 2) : [truncate(lab, nameW + 0.5, NS, 500)];
      const names = ls.map((l, q) => text(x0 - 10, by - 3 - (ls.length - 1 - q) * lineH, l, { fill: strong ? theme.ink : theme.muted, fontSize: NS, fontWeight: hl && strong ? 600 : 500, textAnchor: 'end' }));
      body.push(ls.join(' ') === lab ? names.join('') : g({ 'data-tip': lab }, names));
    }
    // Los atenuados debajo; el destacado encima.
    const mine = curvesIn.filter((c) => c.k === k).sort((a, b) => on(k, a.h) - on(k, b.h));
    for (const c of mine) {
      const color = colorOf(k, c.h);
      const s = sortedNums(c.vs), q = (p) => fx(inv(quantile(s, p)));
      const tipTxt = TT({ [y]: k, ...(hue ? { [hue]: c.h } : {}) }, hue ? `${shown(k)} · ${c.h}` : shown(k), `${T(locale, 'Mediana', 'Median')}: ${q(0.5)}`,
        s.length >= 4 ? T(locale, `Mitad central: ${q(0.25)} – ${q(0.75)}`, `Middle half: ${q(0.25)} – ${q(0.75)}`) : '', `n = ${formatNumber(s.length, 0, locale)}`);
      const parts = [];
      if (!c.d) {
        // Uno o dos valores no son una distribución: se marcan donde están.
        for (const v of s) if (v >= lo && v <= hi) parts.push(el('circle', { cx: tS(v), cy: by - 4, r: 3.5, fill: color, stroke: theme.surface, strokeWidth: 1 }));
        loose.push(g({ class: 'pa-m', 'data-tip': tipTxt }, parts));
        continue;
      }
      // Sólo donde hay densidad: las colas en cero no tapan nada.
      const peak = peakOf(c);
      let i0 = c.d.findIndex((p) => p[1] > peak * 0.004), i1 = c.d.findLastIndex((p) => p[1] > peak * 0.004);
      i0 = Math.max(0, i0 - 1); i1 = Math.min(GRID - 1, i1 + 1);
      const py = (d) => by - (d / (dTop || 1)) * H;
      const line = polyline(c.d.slice(i0, i1 + 1).map(([t, d]) => [tS(t), py(d)]), 1);
      const closed = `${line}V${by.toFixed(1)}H${tS(c.d[i0][0]).toFixed(1)}Z`;
      // El borde del color del fondo separa cada cresta de la que tapa.
      if (filled) parts.push(el('path', { d: closed, fill: color, fillOpacity: K > 1 ? 0.62 : 0.95 }));
      else parts.push(el('path', { d: closed, fill: theme.surface, fillOpacity: K > 1 ? 0 : 0.85 }));
      parts.push(el('path', { d: line, fill: 'none', stroke: filled ? theme.surface : color, strokeWidth: filled ? 1.5 : M.lineWidth ?? 2, strokeLinejoin: 'round' }));
      if (withMedian) {
        const m = quantile(s, 0.5);
        const j = Math.max(0, Math.min(GRID - 2, Math.floor(((m - lo) / (hi - lo)) * (GRID - 1))));
        if (m >= lo && m <= hi) parts.push(el('line', { x1: tS(m), x2: tS(m), y1: by, y2: py(c.d[j][1]) + 1, stroke: filled ? (contrast(theme.surface, color) >= 2 ? theme.surface : theme.ink) : color, strokeWidth: 1.5 }));
      }
      body.push(g({ class: 'pa-m', 'data-tip': tipTxt }, parts));
    }
    body.push(el('line', { x1: inner.x, x2: inner.x + inner.w, y1: rowY, y2: rowY, stroke: theme.axis, strokeWidth: 1, shapeRendering: 'crispEdges' }));
  });
  body.push(...loose, refLinesX(objList(spec.refLines), xS, inner, theme, fx));
  if (title && !ctx.noX) body.push(text(inner.x + inner.w, inner.y + inner.h + 22 + 16 * ctx.textScale, title, { fill: theme.lede, fontSize: NS, fontWeight: 500, textAnchor: 'end' }));

  const by = [...med].sort((a, b) => b[1] - a[1]);
  const [hiK, hiV] = by[0], [loK, loV] = by[by.length - 1];
  const top = `${shown(hiK)} (${fx(inv(hiV))})`, low = `${shown(loK)} (${fx(inv(loV))})`;
  const desc = say(locale, [
    'Gráfico de crestas: distribución de {0} en {1 grupo|grupos} de {2}. {1|Mediana|Mediana más alta}: {3}{4}.',
    'Ridgeline plot: the distribution of {0} in {1 group|groups} of {2}. {1|Median|Highest median}: {3}{4}.',
    'Gráfico de cristas: distribuição de {0} em {1 grupo|grupos} de {2}. {1|Mediana|Mediana mais alta}: {3}{4}.',
    'Graphique en crêtes : distribution de {0}, {1 groupe|groupes} de {2}. {1|Médiane|Médiane la plus haute} : {3}{4}.',
    'Ridgeline-Diagramm: Verteilung von {0} in {1 Gruppe|Gruppen} von {2}. {1|Median|Höchster Median}: {3}{4}.',
  ], fieldName(spec.xLabel, x, locale), groups.size, fieldName(null, y, locale), top,
    groups.size > 1 ? say(locale, ['; más baja: {0}', '; lowest: {0}', '; mais baixa: {0}', ' ; la plus basse : {0}', '; niedrigster: {0}'], low) : '');
  return frame.finish(body, { desc, type: 'ridgeline' });
}
