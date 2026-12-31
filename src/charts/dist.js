// Distribuciones al estilo seaborn: histograma (histplot), densidad (kdeplot)
// y distribución acumulada (ecdfplot). Ejes recesivos, marcas finas y color
// por grupo (`hue`) en orden fijo.
import { el, g, text, barPath, hitsAny, polyline, pd } from '../svg.js';
import { statRefs, tickBoxes, tickPad } from '../labels.js';
import { measure } from '../text.js';
import { makeFormat, formatNumber } from '../format.js';
import { halo, readable, seriesColors } from '../theme.js';
import { ensureData, requireField, fieldsOf, fieldKind, humanize, PlotError, highlightSet } from '../data.js';
import { yAxisMargin, titlePads, yGrid, yTickLabels, gridX, ticksWidth, xBaseline, hueField, groupValues, axisDomain, tickFmt, axisTitles, refLinesX, refLinesY } from '../axes.js';
import { createFrame, chartId } from '../frame.js';
import { histogram as binValues, kde as kdeEst, scottBandwidth, ecdf as ecdfEst, quantile, median, extent, sortedNums, naturalBounds } from '../stats.js';
import { esEn as T, isEn, say } from '../i18n.js';
import { fieldName, listText } from '../meta.js';
import { tipper } from '../tooltip.js';
import { aspectTicks } from '../aspect.js';

// Las utilidades de ejes compartidas viven en axes.js; se reexportan por compatibilidad.
export { hueField, groupValues, axisDomain, tickFmt, axisTitles };

/** Prólogo común de hist, kde y ecdf: datos, campo medido, hue, idioma y escala log. */
function prologue(spec, horizontal = false) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const field = spec.x ?? spec.y ?? fields.find((f) => fieldKind(data, f) === 'number');
  requireField(data, field, horizontal ? 'y' : 'x');
  const hue = hueField(spec);
  if (hue) requireField(data, hue, 'hue');
  const en = isEn(spec.locale);
  const locale = spec.locale || 'es';
  const isLog = (horizontal ? spec.yScale : spec.xScale) === 'log';
  // `tip(clave, título, ...líneas)`: tooltip con las filas del grupo `clave` ('' = todas o ninguna).
  const TT = tipper(spec, data, locale);
  const tip = (key, ...lines) => TT(hue && key ? { [hue]: key } : [], ...lines);
  return { data, field, hue, en, locale, isLog, tip };
}

/** Grupos con sus valores; en log, sólo los > 0 (un grupo puede quedar vacío). */
const logGroups = (data, field, hue, isLog) => groupValues(data, field, hue).map((gr) => ({ ...gr, values: isLog ? gr.values.filter((v) => v > 0) : gr.values }));

/** Error con pista cuando el campo no tiene ningún número graficable. */
function noNumbers(field, en, isLog) {
  const logNote = isLog ? (en ? ' (on a log scale only values > 0 count)' : ' (en escala log solo cuentan valores > 0)') : '';
  return en
    ? new PlotError(`No numeric values in \`${field}\`${logNote}.`, `\`${field}\` must hold numbers (empty, null and text values are skipped), or pick another field with x: "field".`)
    : new PlotError(`No hay valores numéricos en \`${field}\`${logNote}.`, `\`${field}\` debe tener números (se omiten vacíos, nulos y textos), o elige otro campo con x: "campo".`);
}

/** Escala log10 → valor, para bins en espacio logarítmico. */
const logScale = (isLog) => (isLog ? { f: (v) => Math.log10(v), inv: (t) => 10 ** t } : { f: (v) => v, inv: (t) => t });


function rangeLabel(a, b, fx) {
  return `${fx(a)} – ${fx(b)}`;
}

/** ¿Los valores se muestran en %? Entonces una proporción no pasa de 100%. */
const isPercent = (spec) => { const f = spec.xFormat ?? spec.format; return f === 'percent' || f?.type === 'percent'; };

// ── histplot ───────────────────────────────────────────────────────────────

/**
 * Histograma. Opciones: x (o y para horizontal), hue, bins, binWidth,
 * stat ('count' | 'percent' | 'density' | 'probability'), kde, multiple
 * ('layer' | 'stack' | 'dodge' | 'fill'), element ('bars' | 'step'),
 * cumulative, commonNorm (true), xScale 'log', xDomain, yDomain.
 */
export function hist(spec, theme) {
  const horizontal = !spec.x && !!spec.y;
  const { data, field, hue, en, locale, isLog, tip } = prologue(spec, horizontal);
  const tr = logScale(isLog);
  // Sin valores > 0 en log, un grupo queda vacío: fuera (leyenda fantasma y 0/0 al normalizar).
  const groups = logGroups(data, field, hue, isLog).filter((gr) => gr.values.length);
  const all = groups.flatMap((gr) => gr.values);
  if (!all.length) throw noNumbers(field, en, isLog);
  const N = all.length;
  const stat = spec.stat || 'count';
  const multiple = groups.length > 1 ? spec.multiple || 'layer' : 'layer';
  const commonNorm = spec.commonNorm ?? spec.common_norm ?? true;

  // Bins compartidos (en espacio log si corresponde).
  const dom = spec[horizontal ? 'yDomain' : 'xDomain'];
  const tAll = all.map(tr.f);
  // Un panel de un facet usa los tramos de todos: sus cuentas se comparan.
  const edges0 = spec._bins ?? binValues(tAll, { bins: spec.bins, binWidth: spec.binWidth && !isLog ? spec.binWidth : undefined, domain: dom ? dom.map(tr.f) : undefined });
  if (spec._domains) spec._domains.share = { _bins: edges0 };
  const bins = edges0.map((b) => ({ t0: b.x0, t1: b.x1, x0: tr.inv(b.x0), x1: tr.inv(b.x1) }));
  const step = bins.length ? bins[0].t1 - bins[0].t0 : 1;
  const start = bins[0].t0;
  // Barras de un entero (4 va de 3,5 a 4,5): el tramo se nombra por su valor.
  const unit = !isLog && step === 1 && Math.abs(start % 1) === 0.5 && all.every(Number.isInteger);
  const binName = (b, f) => (unit ? f(b.x0 + 0.5) : rangeLabel(b.x0, b.x1, f));
  const counts = groups.map((gr) => {
    const c = new Array(bins.length).fill(0);
    for (const v of gr.values) {
      let i = Math.floor((tr.f(v) - start) / step + 1e-9);
      if (i === bins.length && tr.f(v) <= bins[i - 1].t1 + 1e-9 * step) i--; // sólo el borde derecho: lo de más allá de `xDomain` no se cuenta
      if (i >= 0 && i < bins.length) c[i]++;
    }
    return c;
  });
  // Estadístico
  const norm = (gi) => (commonNorm ? N : groups[gi].values.length);
  let H = counts.map((c, gi) => c.map((n) => {
    if (stat === 'percent') return (n / norm(gi)) * 100;
    if (stat === 'probability' || stat === 'proportion') return n / norm(gi);
    if (stat === 'density') return n / (norm(gi) * step);
    return n;
  }));
  // Acumulado: lo que queda a la izquierda de `xDomain` ya está sumado en la primera barra.
  const before = (gi) => { const n = groups[gi].values.reduce((a, v) => a + (tr.f(v) < start - 1e-9 * step ? 1 : 0), 0); return stat === 'count' ? n : (n / norm(gi)) * (stat === 'percent' ? 100 : 1); };
  if (spec.cumulative) H = H.map((h, gi) => { let acc = before(gi); return h.map((v) => (acc += stat === 'density' ? v * step : v)); });

  // Apilado / relleno
  const K = groups.length;
  const base = H.map((h) => h.map(() => 0));
  if (multiple === 'stack' || multiple === 'fill') {
    for (let i = 0; i < bins.length; i++) {
      let acc = 0;
      const tot = H.reduce((a, h) => a + h[i], 0) || 1;
      for (let gi = 0; gi < K; gi++) {
        const v = multiple === 'fill' ? H[gi][i] / tot : H[gi][i];
        base[gi][i] = acc;
        acc += v;
        H[gi][i] = acc;
      }
    }
  }
  const tops = H.flat();
  const statLabel = {
    count: T(locale, 'Frecuencia', 'Count'), percent: T(locale, 'Porcentaje', 'Percent'), density: T(locale, 'Densidad', 'Density'),
    probability: T(locale, 'Proporción', 'Probability'), proportion: T(locale, 'Proporción', 'Proportion'),
  }[stat] || stat;
  const fy = multiple === 'fill' ? makeFormat({ type: 'percent', scale: 100 }, locale) : stat === 'percent' ? makeFormat({ type: 'percent', scale: 1 }, locale) : makeFormat(spec.yFormat ?? (stat === 'count' ? 'integer' : undefined), locale, tops);
  const fx = makeFormat(spec.xFormat ?? spec.format, locale, all);

  // KDE superpuesta (en la escala del estadístico)
  // Un grupo sin variación no tiene curva: la barra ya lo dice.
  const varied = (gr) => gr.values.some((v) => v !== gr.values[0]);
  const bounds = isLog || unit ? undefined : naturalBounds(...extent(all), isPercent(spec));
  const kdes = spec.kde && multiple !== 'fill' && !spec.cumulative && groups.some(varied)
    ? groups.map((gr, gi) => {
        const share = gr.values.length / norm(gi);
        const scale = stat === 'count' ? gr.values.length * step : stat === 'percent' ? share * step * 100 : stat === 'density' ? share : share * step;
        return kdeEst(gr.values.map(tr.f), { bounds, adjust: spec.bwAdjust ?? 1, extent: [bins[0].t0, bins[bins.length - 1].t1], gridSize: 140 }).map(([t, d]) => [t, varied(gr) ? d * scale : 0]);
      })
    : null;
  if (kdes && multiple === 'stack') {
    for (let i = 0; i < kdes[0].length; i++) { let acc = 0; for (const k of kdes) { acc += k[i][1]; k[i][1] = acc; } }
  }
  const kdeMax = kdes ? extent(kdes.flatMap((k) => k.map((p) => p[1])))[1] : 0;

  const single = K === 1;
  // `highlight` atenúa los demás grupos (antes el histograma lo ignoraba).
  const sc = seriesColors({ spec, theme, keys: groups.map((gr) => gr.key), hl: highlightSet(spec) });
  const colorOf = (gi) => sc.colorOf(groups[gi].key);
  const legend = !single ? groups.map((gr, gi) => ({ label: gr.key, color: colorOf(gi), shape: 'square' })) : [];

  const frame = createFrame(spec, theme, { plot: 440 });
  const area = frame.layout(legend);
  const body = [];
  const M = theme.marks || {};
  const vMax = Math.max(extent(tops)[1], kdeMax);
  const valueOverride = horizontal ? spec.xDomain : spec.yDomain;
  const vAx = axisDomain([0, vMax], { domain: multiple === 'fill' ? [0, 1] : valueOverride, count: aspectTicks(spec, Math.max(3, Math.round((horizontal ? area.w / 110 : area.h / 64)))), zero: true, integer: stat === 'count' && multiple !== 'fill' });
  // Una referencia (meta, promedio) fuera de los datos también se ve.
  const refs = statRefs(spec.refLines, horizontal ? { y: all } : { x: all }, locale);
  const rv = refs.map((r) => (horizontal ? r.y : r.x)).filter((v) => Number.isFinite(v) && (!isLog || v > 0));
  const binDom = dom ? [dom[0], dom[1]] : [Math.min(bins[0].x0, ...rv), Math.max(bins[bins.length - 1].x1, ...rv)];
  // Un rótulo por barra si cada barra es un entero y caben todos.
  const binTickN = (n, room) => (unit && bins.length <= room ? bins.length : n);
  const clipId = chartId(spec, 'clip-h');
  const writeDomains = (bin, val) => { if (spec._domains && typeof spec._domains === 'object') { spec._domains[horizontal ? 'y' : 'x'] = bin; spec._domains[horizontal ? 'x' : 'y'] = val; spec._domains.xBand = titlePads(spec, theme)[1]; } };

  if (!horizontal) {
    const ticksF = tickFmt(fy, vAx);
    const leftM = yAxisMargin(vAx.ticks, ticksF, theme, false);
    const [top, padB] = titlePads(spec, theme, false);
    const inner = { x: area.x + leftM, y: area.y + top, w: area.w - leftM - 4, h: area.h - top - padB };
    const titles = { x: spec.xLabel ?? humanize(field), y: spec.yLabel ?? (multiple === 'fill' ? T(locale, 'Proporción', 'Share') : statLabel) };
    frame.plotArea(inner, titles);
    const yS = vAx.scale(inner.y + inner.h, inner.y);
    const bAx = axisDomain(binDom, { type: isLog ? 'log' : undefined, domain: binDom, count: binTickN(Math.max(3, Math.round(inner.w / 90)), inner.w / 32) });
    const xS = bAx.scale(inner.x, inner.x + inner.w);
    writeDomains([bAx.min, bAx.max], [vAx.min, vAx.max]);
    if (spec._measure) return frame.outline();
    body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y - 2, width: inner.w, height: inner.h + 2 })));
    body.push(yGrid(vAx.ticks, yS, inner, theme));
    body.push(g({ clipPath: `url(#${clipId})` }, drawBins({ binName, bins, H, base, K, multiple, element: spec.element ?? (multiple === 'layer' && K > 1 ? 'step' : undefined), xS, yS, theme, M, colorOf, single, inner, groups, fy, fx, stat, horizontal: false, statLabel, tip, locale })));
    if (kdes) kdes.forEach((k, gi) => body.push(el('path', { d: polyline(k.map(([t, d]) => [xS(tr.inv(t)), yS(d)])), fill: 'none', stroke: single ? theme.ink : colorOf(gi), strokeWidth: M.lineWidth ?? 2, strokeLinejoin: 'round', strokeLinecap: 'round', opacity: single ? 0.8 : 1, clipPath: `url(#${clipId})` })));
    body.push(el('line', { x1: inner.x, x2: inner.x + inner.w, y1: Math.round(yS(0)) + 0.5, y2: Math.round(yS(0)) + 0.5, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    if (refs.length) {
      const o = { avoid: bins.map((b, i) => [xS(b.x0), yS(Math.max(...H.map((h) => h[i]))), xS(b.x1), inner.y + inner.h]), placed: [] };
      body.push(refLinesX(refs, xS, inner, theme, fx, o), refLinesY(refs, yS, inner, theme, fy, o));
    }
    body.push(gridX(bAx.ticks, xS, inner, theme, tickFmt(fx, bAx), { lines: false }));
    body.push(yTickLabels(vAx.ticks, yS, inner, theme, ticksF, { inside: false }));
    axisTitles(body, theme, area, inner, titles);
  } else {
    const binTicks = axisDomain(binDom, { type: isLog ? 'log' : undefined, domain: binDom, count: binTickN(Math.max(3, Math.round(area.h / 60)), area.h / 24) });
    const bf = tickFmt(fx, binTicks);
    const leftM = ticksWidth(binTicks.ticks, bf, theme.type?.axis) + 10;
    const top = spec.yLabel !== false ? 22 : 6;
    const inner = { x: area.x + leftM, y: area.y + top, w: area.w - leftM - 8, h: area.h - top - 44 };
    const yS = binTicks.scale(inner.y + inner.h, inner.y);
    const xS = vAx.scale(inner.x, inner.x + inner.w);
    writeDomains([binTicks.min, binTicks.max], [vAx.min, vAx.max]);
    if (spec._measure) return frame.outline();
    body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y, width: inner.w + 2, height: inner.h })));
    body.push(gridX(vAx.ticks, xS, inner, theme, tickFmt(fy, vAx), { lines: true }));
    body.push(drawBins({ binName, bins, H, base, K, multiple, element: spec.element ?? (multiple === 'layer' && K > 1 ? 'step' : undefined), xS, yS, theme, M, colorOf, single, inner, groups, fy, fx, stat, horizontal: true, statLabel, tip, locale }));
    if (kdes) kdes.forEach((k, gi) => body.push(el('path', { d: polyline(k.map(([t, d]) => [xS(d), yS(tr.inv(t))])), fill: 'none', stroke: single ? theme.ink : colorOf(gi), strokeWidth: M.lineWidth ?? 2, strokeLinejoin: 'round', opacity: single ? 0.8 : 1, clipPath: `url(#${clipId})` })));
    body.push(el('line', { x1: Math.round(xS(0)) + 0.5, x2: Math.round(xS(0)) + 0.5, y1: inner.y, y2: inner.y + inner.h, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    if (refs.length) {
      const o = { avoid: bins.map((b, i) => [inner.x, yS(b.x1), xS(Math.max(...H.map((h) => h[i]))), yS(b.x0)]), placed: [] };
      body.push(refLinesY(refs, yS, inner, theme, fx, o), refLinesX(refs, xS, inner, theme, fy, o));
    }
    body.push(g({ class: 'pa-axis' }, binTicks.ticks.map((t) => text(inner.x - 8, yS(t) + 4, bf(t), { fill: theme.muted, fontSize: theme.type?.axis ?? 11.5, textAnchor: 'end' }))));
    axisTitles(body, theme, area, inner, { y: spec.yLabel === false ? null : spec.yLabel ?? humanize(field), x: spec.xLabel ?? statLabel });
  }

  const sorted = sortedNums(all);
  const allCounts = bins.map((_, i) => counts.reduce((a, c) => a + c[i], 0));
  const mi = allCounts.indexOf(Math.max(...allCounts));
  const top = binName(bins[mi], fx);
  const what = fieldName(spec.xLabel, field, locale);
  const desc = say(locale, [
    'Histograma de {0} con {1 observación|observaciones}{2}. Mediana {3}; el {4} más frecuente es {5}.',
    'Histogram of {0} with {1 observation|observations}{2}. Median {3}; the most frequent {4} is {5}.',
    'Histograma de {0} com {1 observação|observações}{2}. Mediana {3}; {4} mais frequente: {5}.',
    'Histogramme : {0}, {1 observation|observations}{2}. Médiane {3} ; {4} : {5}.',
    'Histogramm: {0}, {1 Beobachtung|Beobachtungen}{2}. Median {3}; {4}: {5}.',
  ], what, N, K > 1 ? say(locale, [' en {0} grupos', ' in {0} groups', ' em {0} grupos', ', {0} groupes', ', {0} Gruppen'], K) : '', fx(quantile(sorted, 0.5)),
    say(locale, unit ? ['valor', 'value', 'valor', 'valeur la plus fréquente', 'häufigster Wert'] : ['rango', 'range', 'intervalo', 'intervalle le plus fréquent', 'häufigster Bereich']), top);
  return frame.finish(body, { desc, type: 'hist' });
}

function drawBins({ binName, bins, H, base, K, multiple, element, xS, yS, theme, M, colorOf, single, inner, groups, fy, fx, stat, horizontal, statLabel, tip, locale }) {
  const out = [];
  const layered = multiple === 'layer' && K > 1;
  const op = layered ? 0.55 : 1;
  if (element === 'step') {
    // Escalones: contorno + lavado de color.
    for (let gi = 0; gi < K; gi++) {
      const c = colorOf(gi);
      const pts = [];
      bins.forEach((b, i) => {
        if (!horizontal) { pts.push([xS(b.x0), yS(H[gi][i])], [xS(b.x1), yS(H[gi][i])]); }
        else { pts.push([xS(H[gi][i]), yS(b.x0)], [xS(H[gi][i]), yS(b.x1)]); }
      });
      const line = polyline(pts);
      const baseline = bins.map((b, i) => (!horizontal ? [[xS(b.x1), yS(base[gi][i])], [xS(b.x0), yS(base[gi][i])]] : [[xS(base[gi][i]), yS(b.x1)], [xS(base[gi][i]), yS(b.x0)]])).reverse().flat();
      const area = line + 'L' + polyline(baseline).slice(1) + 'Z';
      out.push(g({ class: 'pa-m', 'data-tip': tip(groups[gi].key, groups[gi].key || statLabel, `n = ${formatNumber(groups[gi].values.length, 0, locale)}`) }, [
        // Muchos grupos superpuestos: casi sin lavado (los contornos se leen; nueve rellenos no).
        el('path', { d: area, fill: c, fillOpacity: K > 4 ? 0.035 : (M.areaOpacity ?? 0.12) * 1.3 }),
        el('path', { d: line, fill: 'none', stroke: c, strokeWidth: M.lineWidth ?? 2, strokeLinejoin: 'round' }),
      ]));
    }
    // Con pocos grupos, cada tramo da la cifra de todos.
    if (K > 1 && K <= 4) bins.forEach((b, i) => {
      const t = tip('', binName(b, fx), ...groups.map((gr, gi) => `${gr.key ? gr.key + ': ' : ''}${fy(H[gi][i])}`));
      const [p0, p1] = horizontal ? [yS(b.x1), yS(b.x0)] : [xS(b.x0), xS(b.x1)];
      out.push(g({ class: 'pa-m', 'data-tip': t }, [el('rect', horizontal
        ? { x: inner.x, y: p0, width: inner.w, height: Math.max(0, p1 - p0), fill: 'transparent' }
        : { x: p0, y: inner.y, width: Math.max(0, p1 - p0), height: inner.h, fill: 'transparent' })]));
    });
    return g({}, out);
  }
  bins.forEach((b, i) => {
    const p0 = !horizontal ? xS(b.x0) : yS(b.x1);
    const p1 = !horizontal ? xS(b.x1) : yS(b.x0);
    const full = p1 - p0;
    const gap = full > 8 ? (M.gap ?? 2) : full > 3 ? 1 : 0;
    const groupTip = tip('', binName(b, fx), ...groups.map((gr, gi) => {
      const v = multiple === 'stack' || multiple === 'fill' ? H[gi][i] - base[gi][i] : H[gi][i];
      return `${gr.key ? gr.key + ': ' : ''}${fy(v)}`;
    }));
    const parts = [];
    for (let gi = 0; gi < K; gi++) {
      let a0 = p0 + gap / 2, a1 = p1 - gap / 2;
      if (multiple === 'dodge' && K > 1) { const w = (a1 - a0) / K; a0 = a0 + gi * w; a1 = a0 + w - (w > 4 ? 1 : 0); }
      const v1 = H[gi][i], v0 = base[gi][i];
      if (!(v1 - v0 > 0) && multiple !== 'layer') continue;
      if (!(v1 > 0)) continue;
      const isTop = multiple !== 'stack' && multiple !== 'fill' ? true : gi === K - 1 || H.slice(gi + 1).every((h, k) => !(h[i] - base[gi + 1 + k][i] > 0));
      const radius = Math.min(M.barRadius ?? 4, 2.5);
      let d;
      if (!horizontal) {
        const ya = yS(v1), yb = yS(v0) - (v0 > 0 ? 1 : 0);
        d = barPath(a0, ya, Math.max(0, a1 - a0), Math.max(0, yb - ya), 'up', isTop ? radius : 0);
      } else {
        const xa = xS(v0) + (v0 > 0 ? 1 : 0), xb = xS(v1);
        d = barPath(xa, a0, Math.max(0, xb - xa), Math.max(0, a1 - a0), 'right', isTop ? radius : 0);
      }
      if (d) parts.push(el('path', { d, fill: colorOf(gi), fillOpacity: op }));
    }
    const hit = !horizontal
      ? el('rect', { x: p0, y: inner.y, width: Math.max(0, full), height: inner.h, fill: 'transparent' })
      : el('rect', { x: inner.x, y: p0, width: inner.w, height: Math.max(0, full), fill: 'transparent' });
    out.push(g({ class: 'pa-m', 'data-tip': groupTip }, [hit, ...parts]));
  });
  return g({}, out);
}

// ── kdeplot ────────────────────────────────────────────────────────────────

/**
 * Densidad por kernel. Opciones: x, hue, fill (true), multiple ('layer' |
 * 'stack' | 'fill'), bwAdjust, cut (3), clip [a,b], cumulative, commonNorm,
 * rug, labels ('auto' rotula el pico de cada grupo), xScale 'log', xDomain, yDomain.
 */
export function kde(spec, theme) {
  const { data, field, hue, en, locale, isLog, tip } = prologue(spec);
  const tr = logScale(isLog);
  const groups0 = logGroups(data, field, hue, isLog);
  if (!groups0.some((gr) => gr.values.length)) throw noNumbers(field, en, isLog);
  const groups = groups0.filter((gr) => gr.values.length > 1);
  // Todos iguales: una campana ahí sería inventada (no hay ancho que estimar).
  const varied = groups.map((gr) => gr.values.some((v) => v !== gr.values[0]));
  if (!varied.includes(true)) return emptyChart(spec, theme, T(locale, 'Hace falta más de un valor distinto para estimar la densidad.', 'A density needs more than one distinct value.'));
  const all = groups.flatMap((gr) => gr.values);
  const N = all.length;
  const K = groups.length;
  const multiple = K > 1 ? spec.multiple || 'layer' : 'layer';
  // Acumulada: cada grupo llega a 100% (salvo que se pida normalización común).
  const commonNorm = spec.commonNorm ?? spec.common_norm ?? (!spec.cumulative || multiple !== 'layer');
  const cut = spec.cut ?? 3;
  const adjust = spec.bwAdjust ?? spec.bw_adjust ?? 1;
  // Grilla común
  const bws = groups.map((gr) => scottBandwidth(gr.values.map(tr.f)) * adjust);
  // El grupo sin variación toma el ancho de los demás.
  varied.forEach((ok, i) => { if (!ok) bws[i] = median(bws.filter((_, j) => varied[j])); });
  // Un `clip` propio manda sobre los límites naturales.
  const bounds = isLog || spec.clip ? undefined : naturalBounds(...extent(all), isPercent(spec));
  const ext = groups.map((gr) => extent(gr.values.map(tr.f)));
  let lo = Math.min(...ext.map((e, i) => e[0] - cut * bws[i]));
  let hi = Math.max(...ext.map((e, i) => e[1] + cut * bws[i]));
  if (bounds) { lo = Math.max(lo, bounds[0]); hi = Math.min(hi, bounds[1]); }
  const refs = statRefs(spec.refLines, { x: all }, locale);
  if (!spec.xDomain) for (const r of refs) if (Number.isFinite(tr.f(r.x))) { lo = Math.min(lo, tr.f(r.x)); hi = Math.max(hi, tr.f(r.x)); }
  if (spec.clip) { lo = Math.max(lo, tr.f(spec.clip[0])); hi = Math.min(hi, tr.f(spec.clip[1])); }
  if (spec.xDomain) { lo = tr.f(spec.xDomain[0]); hi = tr.f(spec.xDomain[1]); }
  const G = 200;
  let curves = groups.map((gr, i) => {
    const share = commonNorm ? gr.values.length / N : 1;
    return kdeEst(gr.values.map(tr.f), { bandwidth: bws[i], extent: [lo, hi], gridSize: G, bounds }).map(([t, d]) => [t, d * share]);
  });
  if (spec.cumulative) {
    // Con `xDomain`, la masa que queda a la izquierda del eje también cuenta.
    const area = (c) => c.reduce((a, [t, d], i) => (i ? a + ((d + c[i - 1][1]) / 2) * (t - c[i - 1][0]) : 0), 0);
    const before = (gr, i) => { const from = ext[i][0] - 5 * bws[i]; return spec.xDomain && from < lo ? area(kdeEst(gr.values.map(tr.f), { bandwidth: bws[i], extent: [from, lo], gridSize: G, bounds })) * (commonNorm ? gr.values.length / N : 1) : 0; };
    curves = curves.map((c, k) => { let acc = before(groups[k], k); return c.map(([t, d], i) => { if (i) acc += ((d + c[i - 1][1]) / 2) * (t - c[i - 1][0]); return [t, acc]; }); });
  }
  const base = curves.map((c) => c.map(() => 0));
  if (multiple === 'stack' || multiple === 'fill') {
    for (let i = 0; i < G; i++) {
      let acc = 0;
      const tot = curves.reduce((a, c) => a + c[i][1], 0) || 1;
      for (let k = 0; k < K; k++) {
        const v = multiple === 'fill' ? curves[k][i][1] / tot : curves[k][i][1];
        base[k][i] = acc; acc += v; curves[k][i] = [curves[k][i][0], acc];
      }
    }
  }
  const yMax = extent(curves.flatMap((c) => c.map((p) => p[1])))[1];
  const hl = highlightSet(spec);
  const sc = seriesColors({ spec, theme, keys: groups.map((gr) => gr.key), hl, thin: true });
  const colorOf = (k) => sc.colorOf(groups[k].key);
  const legend = K > 1 ? groups.map((gr, k) => ({ label: gr.key, color: colorOf(k), shape: spec.fill === false ? 'line' : 'square' })) : [];

  let frame = createFrame(spec, theme, { plot: 440 });
  let area = frame.layout(legend);
  const M = theme.marks || {};
  const fx = makeFormat(spec.xFormat ?? spec.format, locale, all);
  const fy = multiple === 'fill' || spec.cumulative ? makeFormat({ type: 'percent', scale: 100 }, locale) : makeFormat(spec.yFormat, locale, [yMax]);
  const vAx = axisDomain([0, yMax], { domain: multiple === 'fill' ? [0, 1] : spec.yDomain, zero: true, count: aspectTicks(spec, Math.max(3, Math.round(area.h / 70))) });
  const ticksF = tickFmt(fy, vAx);
  const rugH = spec.rug ? 10 : 0;
  // Con relleno al 100% el área cubre todo: etiquetas del eje y por fuera.
  const insideY = multiple === 'fill' ? false : undefined;
  const [top, padB] = titlePads(spec, theme, insideY);
  const leftM = yAxisMargin(vAx.ticks, ticksF, theme, insideY);
  let inner, yS;
  const place = () => { inner = { x: area.x + leftM, y: area.y + top, w: area.w - leftM - 4, h: area.h - top - padB - rugH }; yS = vAx.scale(inner.y + inner.h, inner.y); };
  place();
  const xDomVals = [tr.inv(lo), tr.inv(hi)];
  const xAx = axisDomain(xDomVals, { type: isLog ? 'log' : undefined, domain: xDomVals, count: Math.max(3, Math.round(inner.w / 90)) });
  const xS = xAx.scale(inner.x, inner.x + inner.w);
  const P = ([t, d]) => pd`${xS(tr.inv(t))},${yS(d)}`;
  if (spec._domains && typeof spec._domains === 'object') { spec._domains.x = [xAx.min, xAx.max]; spec._domains.y = [vAx.min, vAx.max]; spec._domains.xBand = padB + rugH; }
  const titles = { x: spec.xLabel ?? humanize(field), y: spec.yLabel ?? (spec.cumulative ? T(locale, 'Proporción acumulada', 'Cumulative share') : multiple === 'fill' ? T(locale, 'Proporción', 'Share') : T(locale, 'Densidad', 'Density')) };
  frame.plotArea(inner, titles);
  if (spec._measure) return frame.outline();

  // El nombre de cada grupo junto a su curva, en su color; si todos caben, la leyenda sobra.
  // Más de 5 grupos (los del sexto en adelante comparten el gris): sólo la leyenda,
  // salvo los destacados con `highlight`.
  const nameable = K > 1 && (K <= 5 || hl) && multiple === 'layer' && !spec.cumulative && spec.labels !== false;
  const namesOf = () => peakNames(groups.map((gr, k) => ({ key: gr.key, skip: !!hl && !hl.has(gr.key), color: colorOf(k), pts: curves[k].map(([t, d]) => [xS(tr.inv(t)), yS(d)]) })), inner, area, theme);
  let names = nameable ? namesOf() : [];
  if (names.length === K && spec.legend === undefined) { frame = createFrame(spec, theme, { plot: 440 }); area = frame.layout([]); place(); names = namesOf(); }

  const body = [];
  body.push(yGrid(vAx.ticks, yS, inner, theme));
  const stacked = multiple === 'stack' || multiple === 'fill';
  const order = stacked ? [...groups.keys()].reverse() : [...groups.keys()].sort((a, b) => (hl ? (hl.has(groups[a].key) ? 1 : 0) - (hl.has(groups[b].key) ? 1 : 0) : 0));
  // Con un `yDomain` más bajo que el pico, la curva se corta en el borde.
  const clipId = vAx.max < yMax ? chartId(spec, 'clip-kde') : null, clipPath = clipId ? `url(#${clipId})` : undefined;
  if (clipId) body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h })));
  for (const k of order) {
    const c = curves[k];
    const color = colorOf(k);
    const top = 'M' + c.map(P).join('L');
    const parts = [];
    if (spec.fill !== false || stacked) {
      const bottom = base[k].map((b, i) => [c[i][0], b]).reverse().map(P).join('L');
      parts.push(el('path', { d: top + 'L' + bottom + 'Z', fill: color, fillOpacity: stacked ? 0.85 : (M.areaOpacity ?? 0.12) * 1.5, stroke: stacked ? theme.surface : 'none', strokeWidth: stacked ? 1.5 : 0 }));
    }
    if (!stacked) parts.push(el('path', { d: top, fill: 'none', stroke: color, strokeWidth: M.lineWidth ?? 2, strokeLinejoin: 'round', strokeLinecap: 'round' }));
    const vs = sortedNums(groups[k].values);
    body.push(g({ class: 'pa-m', clipPath, 'data-tip': tip(groups[k].key, groups[k].key || humanize(field), `n = ${formatNumber(vs.length, 0, locale)}`, `${T(locale, 'Mediana', 'Median')}: ${fx(quantile(vs, 0.5))}`, `P25–P75: ${fx(quantile(vs, 0.25))} – ${fx(quantile(vs, 0.75))}`) }, parts));
  }
  body.push(el('line', { x1: inner.x, x2: inner.x + inner.w, y1: Math.round(yS(0)) + 0.5, y2: Math.round(yS(0)) + 0.5, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
  if (spec.rug) {
    const ry = inner.y + inner.h + 3;
    groups.forEach((gr, k) => {
      const d = gr.values.slice(0, 2000).map((v) => xS(v)).filter((px) => px >= inner.x && px <= inner.x + inner.w).map((px) => `M${px.toFixed(1)},${ry}v${rugH - 3}`).join('');
      if (d) body.push(el('path', { d, stroke: colorOf(k), strokeWidth: 1, opacity: 0.45 }));
    });
  }
  if (names.length) body.push(g({ class: 'pa-peaks' }, names));
  if (refs.length) body.push(refLinesX(refs, xS, inner, theme, fx, { avoid: curves.flatMap((c) => c.map(([t, d]) => [xS(tr.inv(t)), yS(d)])), placed: [] }));
  body.push(gridX(xAx.ticks, xS, { ...inner, h: inner.h + rugH }, theme, tickFmt(fx, xAx), { lines: false }));
  // Los valores de densidad no dicen nada al lector: se ocultan salvo que se pidan.
  const showY = spec.yTicks ?? (spec.cumulative || multiple === 'fill');
  if (showY) body.push(yTickLabels(vAx.ticks, yS, inner, theme, ticksF, { inside: insideY }));
  axisTitles(body, theme, area, { ...inner, h: inner.h + rugH }, titles);

  const what = fieldName(spec.xLabel, field, locale);
  const meds = listText(groups.map((gr) => `${gr.key ? gr.key + ' ' : ''}${fx(median(gr.values))}`), 8, locale);
  const desc = say(locale, [
    'Gráfico de densidad de {0} ({1 observación|observaciones}). Mediana: {2}.',
    'Density plot of {0} ({1 observation|observations}). Median: {2}.',
    'Gráfico de densidade de {0} ({1 observação|observações}). Mediana: {2}.',
    'Densité : {0} ({1 observation|observations}). Médiane : {2}.',
    'Dichtediagramm: {0} ({1 Beobachtung|Beobachtungen}). Median: {2}.',
  ], what, N, meds);
  return frame.finish(body, { desc, type: 'kde' });
}

/**
 * Un rótulo por curva: sobre su pico o, si ahí tapa otra curva u otro rótulo,
 * a un costado, bajando por ella. La que no tiene un lugar limpio no se rotula.
 */
function peakNames(curves, inner, area, theme) {
  const placed = [], out = [];
  curves.forEach((c, k) => {
    if (c.skip || !c.pts.length) return;
    const w = measure(c.key, 12, 600), P = c.pts;
    let pi = 0;
    for (let i = 1; i < P.length; i++) if (P[i][1] < P[pi][1]) pi = i;
    const [px, py] = P[pi], base = inner.y + inner.h;
    const cands = [[px - w / 2, py - 8]];
    for (const f of [0.85, 0.7, 0.55, 0.4, 0.25]) {
      const y = base - (base - py) * f;
      let l = pi, r = pi;
      while (l > 0 && P[l][1] < y) l--;
      while (r < P.length - 1 && P[r][1] < y) r++;
      cands.push([P[r][0] + 8, y + 4], [P[l][0] - 8 - w, y + 4]);
    }
    for (const [x, y] of cands) {
      const box = [x, y - 11, x + w, y + 3];
      if (box[0] < inner.x || box[2] > inner.x + inner.w || box[1] < area.y + 14 || hitsAny(box, placed)) continue;
      if (curves.some((o, j) => o.pts.some(([qx, qy], i) => {
        if (j === k && y === py - 8) return false;
        // Entre dos puntos de la curva también: en una ladera saltan más que el alto del rótulo.
        // Al costado, ninguna otra curva cerca: no se sabría de cuál es el nombre.
        const near = y === py - 8 || j === k ? 2 : 14;
        const q = o.pts[i + 1] ?? [qx, qy];
        return Math.max(qx, q[0]) >= box[0] - near && Math.min(qx, q[0]) <= box[2] + near && Math.max(qy, q[1]) >= box[1] - 1 && Math.min(qy, q[1]) <= box[3] + 1;
      }))) continue;
      placed.push(box);
      out.push(text(x, y, c.key, { fill: readable(c.color, theme), fontSize: 12, fontWeight: 600, ...halo(theme) }));
      break;
    }
  });
  return out;
}

// ── ecdfplot ───────────────────────────────────────────────────────────────

/** Distribución acumulada empírica. Opciones: x, hue, complementary, xScale 'log', xDomain. */
export function ecdf(spec, theme) {
  const { data, field, hue, en, locale, isLog, tip } = prologue(spec);
  const groups = logGroups(data, field, hue, isLog).filter((gr) => gr.values.length);
  if (!groups.length) throw noNumbers(field, en, isLog);
  const all = groups.flatMap((gr) => gr.values);
  const K = groups.length;
  const hl = highlightSet(spec);
  // Con un solo grupo, `colors` también vale (antes el ecdf lo ignoraba).
  const sc = seriesColors({ spec, theme, keys: groups.map((gr) => gr.key), hl, thin: true });
  const colorOf = (k) => sc.colorOf(groups[k].key);
  const legend = K > 1 ? groups.map((gr, k) => ({ label: gr.key, color: colorOf(k), shape: 'line' })) : [];
  const frame = createFrame(spec, theme, { plot: 440 });
  const area = frame.layout(legend);
  const M = theme.marks || {};
  const fx = makeFormat(spec.xFormat ?? spec.format, locale, all);
  const fy = makeFormat({ type: 'percent', scale: 100 }, locale);
  const vAx = axisDomain([0, 1], { domain: [0, 1], count: 4 });
  const ticksF = (v) => fy(v);
  const [top, padB] = titlePads(spec, theme);
  const inner = { x: area.x + yAxisMargin(vAx.ticks, ticksF, theme), y: area.y + top, w: 0, h: area.h - top - padB };
  inner.w = area.x + area.w - inner.x - 4;
  const titles = { x: spec.xLabel ?? humanize(field), y: spec.yLabel ?? (spec.complementary ? T(locale, 'Proporción sobre el valor', 'Share above') : T(locale, 'Proporción acumulada', 'Cumulative share')) };
  frame.plotArea(inner, titles);
  const yS = vAx.scale(inner.y + inner.h, inner.y);
  const refs = statRefs(spec.refLines, { x: all }, locale);
  const xAx = axisDomain(all.concat(refs.map((r) => r.x).filter((v) => Number.isFinite(v) && (!isLog || v > 0))), { type: isLog ? 'log' : undefined, domain: spec.xDomain, count: Math.max(3, Math.round(inner.w / 90)) });
  // Las curvas parten pasadas las marcas del eje y (van por dentro).
  const xS = xAx.scale(inner.x + tickPad(tickBoxes(vAx.ticks, yS, ticksF, theme), theme), inner.x + inner.w);
  if (spec._domains && typeof spec._domains === 'object') { spec._domains.x = [xAx.min, xAx.max]; spec._domains.y = [0, 1]; spec._domains.xBand = padB; }
  if (spec._measure) return frame.outline();
  const body = [yGrid(vAx.ticks, yS, inner, theme)];
  // Mediana como referencia discreta.
  const py50 = Math.round(yS(0.5)) + 0.5;
  body.push(el('line', { x1: inner.x, x2: inner.x + inner.w, y1: py50, y2: py50, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
  const order = [...groups.keys()].sort((a, b) => (hl ? (hl.has(groups[a].key) ? 1 : 0) - (hl.has(groups[b].key) ? 1 : 0) : 0));
  for (const k of order) {
    const all01 = ecdfEst(groups[k].values);
    // Con `xDomain`, la curva entra y sale del eje a la altura que tiene ahí.
    const pts = all01.filter(([x]) => x >= xAx.min && x <= xAx.max);
    const pIn = all01.reduce((p, [x, q]) => (x < xAx.min ? q : p), 0), pOut = pts.length ? pts[pts.length - 1][1] : pIn;
    const comp = !!spec.complementary;
    const Y = (p) => (comp ? 1 - p : p);
    // Escalones a menos de `px` píxeles se funden en uno (50 mil valores → ~1 por columna).
    // Trazo relativo (h/v) sobre décimas de píxel ya redondeadas: el error no se acumula
    // y cada escalón cuesta ~10 bytes en vez de ~30.
    const q10 = (v) => Math.round(v * 10);
    const stepPath = (px) => {
      let cx = q10(xS(pIn || !pts.length ? xAx.min : pts[0][0])), cy = q10(yS(Y(pIn)));
      let d = `M${cx / 10},${cy / 10}`;
      const go = (nx, ny) => { if (nx !== cx) d += `h${(nx - cx) / 10}`; if (ny !== cy) d += `v${(ny - cy) / 10}`; cx = nx; cy = ny; };
      let prev = pIn, colX = NaN, colP0 = 0, colP1 = 0;
      const flush = () => { if (Number.isFinite(colX)) { go(q10(colX), q10(yS(Y(colP0)))); go(cx, q10(yS(Y(colP1)))); } };
      for (const [x, p] of pts) {
        const fx0 = xS(Math.min(xAx.max, Math.max(xAx.min, x)));
        if (Number.isFinite(colX) && Math.abs(fx0 - colX) < px) colP1 = p;
        else { flush(); colX = fx0; colP0 = prev; colP1 = p; }
        prev = p;
      }
      flush();
      go(q10(xS(xAx.max)), cy); go(cx, q10(yS(Y(pOut))));
      return d;
    };
    const d = stepPath(0.5);
    // El área de contacto (trazo de 12 px) no necesita el detalle del trazo visible.
    const dHit = pts.length > 400 ? stepPath(3) : d;
    const vs = sortedNums(groups[k].values);
    body.push(g({ class: 'pa-m', 'data-tip': tip(groups[k].key, groups[k].key || humanize(field), `P25: ${fx(quantile(vs, 0.25))}`, `${T(locale, 'Mediana', 'Median')}: ${fx(quantile(vs, 0.5))}`, `P75: ${fx(quantile(vs, 0.75))}`, `P90: ${fx(quantile(vs, 0.9))}`) }, [
      el('path', { d: dHit, fill: 'none', stroke: 'transparent', strokeWidth: 12 }),
      el('path', { d, fill: 'none', stroke: colorOf(k), strokeWidth: hl && hl.has(groups[k].key) ? (M.lineWidth ?? 2) + 0.75 : M.lineWidth ?? 2, strokeLinejoin: 'round' }),
    ]));
  }
  if (refs.length) {
    const o = { avoid: groups.flatMap((gr) => { const e = ecdfEst(gr.values), st = Math.ceil(e.length / 300); return e.filter((_, i) => !(i % st)).map(([x, p]) => [xS(x), yS(spec.complementary ? 1 - p : p)]); }), placed: [] };
    body.push(refLinesX(refs, xS, inner, theme, fx, o), refLinesY(refs, yS, inner, theme, fy, o));
  }
  body.push(text(inner.x + inner.w, py50 - 5, T(locale, 'Mediana', 'Median'), { fill: theme.muted, fontSize: theme.type?.axis ?? 11.5, textAnchor: 'end', ...halo(theme) }));
  body.push(xBaseline(inner, theme));
  body.push(gridX(xAx.ticks, xS, inner, theme, tickFmt(fx, xAx), { lines: false }));
  body.push(yTickLabels(vAx.ticks, yS, inner, theme, ticksF));
  axisTitles(body, theme, area, inner, titles);
  const what = fieldName(spec.xLabel, field, locale);
  const meds = listText(groups.map((gr) => `${gr.key ? gr.key + ' ' : ''}${fx(median(gr.values))}`), 8, locale);
  const desc = say(locale, [
    'Distribución acumulada empírica de {0}. Mediana: {1}.',
    'Empirical cumulative distribution of {0}. Median: {1}.',
    'Distribuição acumulada empírica de {0}. Mediana: {1}.',
    'Distribution cumulée empirique : {0}. Médiane : {1}.',
    'Empirische Verteilungsfunktion: {0}. Median: {1}.',
  ], what, meds);
  return frame.finish(body, { desc, type: 'ecdf' });
}

/** Gráfico sin nada que dibujar: el motivo, centrado en el área (con título y fuente si los hay). */
function emptyChart(spec, theme, msg = T(spec.locale, 'No hay valores numéricos para graficar.', 'No numeric values to plot.')) {
  const frame = createFrame(spec, theme, { height: 200 });
  const area = frame.layout([]);
  return frame.finish([text(area.x + area.w / 2, area.y + area.h / 2 + 4, msg, { fill: theme.lede, fontSize: 13, textAnchor: 'middle' })], { desc: T(spec.locale, 'Gráfico vacío.', 'Empty chart.'), type: 'empty' });
}

