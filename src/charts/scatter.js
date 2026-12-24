// Dispersión y burbujas: relación entre dos variables numéricas, con tamaño
// opcional (área proporcional), escalas log y línea de tendencia.
import { tipper } from '../tooltip.js';
import { el, g, text, dotLayer, polyline } from '../svg.js';
import { measure, wrapBalanced } from '../text.js';
import { makeFormat, formatNumber, formatDate, parseDate } from '../format.js';
import { linear, log, dateUnit, timeTicks } from '../scale.js';
import { seriesColors, halo } from '../theme.js';
import { ensureData, requireField, uniq, num, fieldsOf, fieldKind, humanize, PlotError, highlightSet, seriesField, xValue, push, blank } from '../data.js';
import { gridX, refLinesY, refLinesX, yAxisMargin, titlePads, yGrid, yTickLabels, quietCorner, isInside, xBaseline, axisTitles, axisDomain, tickFmt, inPlot, colorAxis, rampHue, objList } from '../axes.js';
import { createFrame, chartId } from '../frame.js';
import { extent, sum, median, pearson } from '../stats.js';
import { ctx } from '../context.js';
import { placePointLabels, annotate, statRefs, tickBoxes, hitsTicks, along } from '../labels.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName, listText } from '../meta.js';
import { aspectTicks } from '../aspect.js';

/** Muestra pareja de ~n filas (inferir tipos de campo sin recorrer 50 mil filas). */
const sampleRows = (data, n = 200) => (data.length <= n ? data : Array.from({ length: n }, (_, i) => data[Math.floor((i * (data.length - 1)) / (n - 1))]));

export function scatter(spec, theme) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const sample = sampleRows(data);
  const kinds = new Map();
  const kindOf = (f) => { if (!kinds.has(f)) kinds.set(f, fieldKind(sample, f)); return kinds.get(f); };
  const numeric = spec.x && spec.y ? [] : fields.filter((f) => kindOf(f) === 'number' || kindOf(f) === 'year');
  const x = spec.x || numeric[0];
  const y = spec.y || numeric.find((f) => f !== x);
  const size = spec.size;
  const hueF = seriesField(spec);
  const labelF = spec.label ?? fields.find((f) => kindOf(f) === 'category' && f !== hueF);
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  if (size) requireField(data, size, 'size');
  if (hueF) requireField(data, hueF, 'series');
  // `connect: "año"`: los puntos unidos en el orden de ese campo (una trayectoria); `true`, en el de los datos.
  const linkF = typeof spec.connect === 'string' ? spec.connect : null;
  const linked = !!linkF || spec.connect === true;
  if (linkF) requireField(data, linkF, 'connect');
  // Un `hue` que es una medida va en una rampa, no en series.
  const hueNum = rampHue({ ...spec, type: 'scatter' }, data, hueF && kindOf(hueF));
  const series = hueNum ? null : hueF;
  const locale = spec.locale || 'es';
  // El eje x puede ser de fechas (en milisegundos).
  const xDate = kindOf(x) === 'date';
  const xOf = (v) => (xDate ? (typeof v === 'number' && Math.abs(v) > 1e5 ? v : typeof v === 'number' ? Date.UTC(v, 0, 1) : parseDate(v)) : num(v));
  const xLog = spec.xScale === 'log' && !xDate, yLog = spec.yScale === 'log';

  // En escala log, los valores ≤ 0 no tienen posición: se omiten.
  const pts = data
    .map((r) => ({ r, x: xOf(r[x]), y: num(r[y]), s: size ? num(r[size]) : 1, k: series ? String(r[series]) : '', name: labelF ? String(r[labelF] ?? '') : '' }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && (!xLog || p.x > 0) && (!yLog || p.y > 0));
  if (!pts.length) {
    const which = !data.some((r) => Number.isFinite(xOf(r[x]))) ? x : y;
    // Una categoría o una fecha en y: hay un tipo para eso.
    const alt = kindOf(which) === 'category' ? T(locale, ` Para comparar una medida entre categorías: type: "strip", x: "${which}", y: "${which === x ? y : x}".`, ` To compare a measure across categories: type: "strip", x: "${which}", y: "${which === x ? y : x}".`) : which === y && kindOf(y) === 'date' ? T(locale, ' Las fechas van en x.', ' Dates go on x.') : '';
    const logNote = xLog || yLog ? T(locale, ' (en escala log solo cuentan valores > 0)', ' (on a log scale only values > 0 count)') : '';
    throw new PlotError(
      T(locale, `No hay puntos para graficar: \`${which}\` no tiene valores numéricos${logNote}.`, `No points to plot: \`${which}\` has no numeric values${logNote}.`),
      T(locale, `Usa campos numéricos en x e y, p. ej. x: "pib", y: "esperanza_vida". Campos: ${fields.join(', ')}.${alt}`, `Use numeric fields for x and y, e.g. x: "gdp", y: "life_expectancy". Fields: ${fields.join(', ')}.${alt}`)
    );
  }
  const keys = series ? uniq(pts.map((p) => p.k)) : [''];
  const hl = highlightSet(spec);
  const focus = (p) => !hl || hl.has(p.name) || hl.has(p.k);
  // El foco es por punto (nombre o serie): los colores de serie van sin atenuar.
  const { cmap, colorOf: seriesColor } = seriesColors({ spec, theme, keys, single: !series, thin: true });
  // Un punto nombrado en `colors` (p. ej. el destacado, en el acento) lleva ese color.
  const colorOf = (p) => (!focus(p) ? theme.dim : hueNum ? hueColor(num(p.r[hueF])) : (p.name && spec.colors?.[p.name]) || seriesColor(p.k));

  const xUnit = xDate ? dateUnit(pts.map((p) => p.x)) : null;
  const fx = xDate ? (v) => formatDate(v, xUnit, locale) : makeFormat(spec.xFormat, locale, pts.map((p) => p.x));
  const fy = makeFormat(spec.yFormat ?? spec.format, locale, pts.map((p) => p.y));
  const fs = size ? makeFormat(spec.sizeFormat, locale, pts.map((p) => p.s)) : null;
  const hs = size ? humanize(size) : '';
  const hueVs = hueNum ? pts.map((p) => num(p.r[hueF])).filter(Number.isFinite) : [];
  const fh = hueNum ? (kindOf(hueF) === 'year' ? (v) => String(Math.round(v)) : makeFormat(undefined, locale, hueVs)) : null;
  const hueAxis = hueNum ? colorAxis(spec, theme, spec._vDomain ?? extent(hueVs), { fmt: fh, title: spec.legendTitle ?? humanize(hueF), auto: true }) : null;
  // 24 pasos bastan al ojo, y miles de puntos se escriben como 24 trazos.
  const [h0, h1] = hueNum ? spec._vDomain ?? extent(hueVs) : [0, 1];
  const hueColor = (v) => (Number.isFinite(v) ? hueAxis.color(pts.length > 400 ? h0 + (Math.round(((v - h0) / (h1 - h0)) * 24) / 24) * (h1 - h0) : v) : theme.dim);
  if (hueNum && spec._domains) spec._domains.v = extent(hueVs);

  // Una trayectoria lleva su nombre en la punta: con pocas, la leyenda sobra.
  const endNames = linked && spec.labels !== false && keys.length <= 6;
  const legend = hueNum ? hueAxis.legend : series && keys.length > 1 && !(endNames && !spec.legend) ? keys.map((k) => ({ label: k, color: cmap.get(k) })) : [];
  const frame = createFrame(spec, theme, { plot: 460 });
  const area = frame.layout(legend);

  // Referencias y cuadrantes entran al dominio: una meta fuera de los datos también se ve.
  const refs = statRefs(xDate ? objList(spec.refLines).map((r) => { const t = typeof r.x === 'string' || r.x instanceof Date ? parseDate(r.x) : NaN; return Number.isFinite(t) ? { ...r, x: t } : r; }) : spec.refLines, { x: pts.map((p) => p.x), y: pts.map((p) => p.y) }, locale);
  const quad = quadrantsOf(spec.quadrants, pts, xOf);
  const withRefs = (k, isLog) => pts.map((p) => p[k]).concat([...refs.map((r) => r[k]), quad?.[k]].filter((v) => Number.isFinite(v) && (!isLog || v > 0)));
  const nx = Math.max(3, Math.round(area.w / 110));
  let dx, xtf;
  if (xDate) {
    const d = Array.isArray(spec.xDomain) ? spec.xDomain.map(xOf) : extent(withRefs('x'));
    const [a, b] = d[1] > d[0] ? d : [d[0] - 864e5, d[0] + 864e5];
    const tt = timeTicks(a, b, nx + 2, locale), names = new Map(tt.ticks.map((t) => [t.value, t.label]));
    dx = { min: a, max: b, ticks: [...names.keys()], step: null, isLog: false };
    xtf = (t) => names.get(t);
  } else {
    dx = axisDomain(withRefs('x', xLog), { type: xLog ? 'log' : undefined, domain: spec.xDomain, nice: 'snug', count: nx });
    xtf = tickFmt(fx, dx);
  }
  const dy = axisDomain(withRefs('y', yLog), { type: yLog ? 'log' : undefined, domain: spec.yDomain, nice: 'snug', count: aspectTicks(spec, Math.max(3, Math.round(area.h / 78))) });
  if (spec._domains) { spec._domains.x = [dx.min, dx.max]; spec._domains.y = [dy.min, dy.max]; spec._domains.xBand = titlePads(spec, theme)[1]; }
  const yTicks = dy.ticks;
  const ytf = tickFmt(fy, dy);
  const leftM = yAxisMargin(yTicks, ytf, theme);
  const [padT, padB] = titlePads(spec, theme);
  const top = area.y + padT;
  const inner = { x: area.x + leftM, y: top, w: area.w - leftM - 8, h: area.y + area.h - top - padB };
  const titles = { x: spec.xLabel ?? humanize(x), y: spec.yLabel ?? humanize(y) };
  frame.plotArea(inner, titles);
  // Un panel de un facet mide con el máximo de todos: la misma cifra, la misma área.
  const [maxS, crowd] = spec._sMax ?? [extent(pts.map((p) => p.s))[1], pts.length];
  if (size && spec._domains) spec._domains.share = { _sMax: [maxS, crowd] };
  const rMax = spec.maxRadius ?? Math.min(30, Math.max(12, Math.sqrt((inner.w * inner.h) / Math.max(1, crowd)) / 3));
  // Las burbujas no se salen del área: margen interno del radio máximo.
  const bp = size ? rMax + 2 : 6;
  let yS = (yLog ? log : linear)(dy.min, dy.max, inner.y + inner.h - bp, inner.y + bp);
  const rOf = (p) => (size ? Math.max(2.5, Math.sqrt(Math.max(0, p.s || 0) / (maxS || 1)) * rMax) : spec.radius ?? (linked ? 4 : pts.length > 2000 ? 2 : pts.length > 300 ? 3 : 5));
  // Eje y por dentro: si un punto pegado a la izquierda choca con una etiqueta
  // de marca, el rango x arranca pasado la etiqueta más ancha.
  let xPad = 0;
  if (isInside(theme, undefined) && (!spec.xDomain || spec._xShared)) {
    const boxes = tickBoxes(yTicks, yS, ytf, theme);
    const xS0 = (xLog ? log : linear)(dx.min, dx.max, inner.x + bp, inner.x + inner.w - bp);
    const wMax = Math.max(0, ...boxes.map((b) => b.w));
    for (const p of pts) {
      const r = rOf(p), px = xS0(p.x);
      if (px - r > inner.x + wMax + 1) continue;
      const py = yS(p.y);
      if (hitsTicks(boxes, inner.x, px - r, py - r, py + r)) { xPad = Math.min(Math.max(0, wMax + 6 - bp + r), inner.w * 0.2); if (xPad >= inner.w * 0.2) break; }
    }
  }
  if (spec._xPad > xPad) xPad = Math.min(spec._xPad, inner.w * 0.2);
  if (spec._domains) spec._domains.xPad = xPad;
  if (spec._measure) return frame.outline();
  const xS = (xLog ? log : linear)(dx.min, dx.max, inner.x + bp + xPad, inner.x + inner.w - bp);
  // Zonas ocupadas por las marcas: centro y contorno (una burbuja grande tapa más que su centro).
  const occOf = () => {
    const o = [];
    for (const p of pts) {
      const cx = xS(p.x), cy = yS(p.y), r = rOf(p);
      o.push([cx, cy]);
      if (r > 6) for (let a = 0; a < 8; a++) o.push([cx + r * Math.cos(a * Math.PI / 4), cy + r * Math.sin(a * Math.PI / 4)]);
    }
    return o;
  };
  // Clave de tamaños: si ninguna esquina queda libre, se abre una franja arriba del
  // área (a la derecha del título del eje y) en vez de tapar datos.
  let key = null;
  if (size && spec.sizeKey !== false && maxS > 0) {
    const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)); const m = v / e; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e; };
    const v1 = nice(maxS);
    const vals = [v1, nice(v1 / 4), nice(v1 / 16)].filter((v, i, a) => a.indexOf(v) === i && Math.sqrt(v / maxS) * rMax >= 4);
    if (vals.length >= 2) {
      const radii = vals.map((v) => Math.sqrt(v / maxS) * rMax);
      const R = radii[0];
      const labs = vals.map((v) => fs(v));
      const lw = Math.max(measure(hs, 10.5) - 2 * R - 8, ...labs.map((l) => measure(l, 10.5)));
      // Título y rótulos crecen con textScale: su lugar también.
      const X = ctx.textScale;
      key = { radii, R, labs, kw: 2 * R + 8 + lw, kh: Math.max(2 * R, (vals.length - 1) * 11 * X + 4) + 2 + 14 * X };
      const qc = quietCorner(occOf(), inner, key.kw, key.kh);
      if (!qc.n) { key.left = qc.anchor === 'end' ? qc.x - key.kw : qc.x; key.top = qc.y - key.kh + 3; } else {
        const dyb = key.kh + 6;
        if (inner.h - dyb < 90) key = null; // en un trazado bajo la franja se comería los datos: el tamaño queda en el tooltip
        else {
          inner.y += dyb; inner.h -= dyb;
          yS = (yLog ? log : linear)(dy.min, dy.max, inner.y + inner.h - bp, inner.y + bp);
          key.band = true;
        }
      }
    }
  }

  const body = [];
  body.push(yGrid(yTicks, yS, inner, theme, { baseline: NaN }));
  body.push(gridX(dx.ticks, xS, inner, theme, xtf, { baseline: NaN }));
  body.push(xBaseline(inner, theme));
  // Cajas ya escritas (marcas del eje y, cuadrantes, notas, metas): cada rótulo que sigue las esquiva.
  const placed = tickBoxes(yTicks, yS, ytf, theme).map((b) => [inner.x, b.y0, inner.x + b.w, b.y1]);
  if (quad) body.push(drawQuadrants(quad, xS, yS, inner, theme, placed));
  const note = annotate(spec.annotations, { xS, yS, at: (q, k) => (k === 'x' ? xOf(q) : num(q)), inner, theme, placed, ...(spec.annotations ? { avoid: occOf() } : {}) });
  body.push(note.back);
  // Títulos de ejes: horizontales, nunca rotados (`xLabel`/`yLabel: false` los quita).
  axisTitles(body, theme, area, inner, titles);

  // Tendencia lineal (mínimos cuadrados)
  if (spec.trend) {
    const tx = pts.map((p) => (xLog ? Math.log10(p.x) : p.x)), ty = pts.map((p) => (yLog ? Math.log10(p.y) : p.y));
    const n = tx.length, mx = sum(tx) / n, my = sum(ty) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (tx[i] - mx) * (ty[i] - my); sxx += (tx[i] - mx) ** 2; syy += (ty[i] - my) ** 2; }
    const b = sxy / (sxx || 1), a = my - b * mx;
    const r2v = sxx && syy ? (sxy * sxy) / (sxx * syy) : 0;
    const lx0 = xLog ? Math.log10(dx.min) : dx.min, lx1 = xLog ? Math.log10(dx.max) : dx.max;
    const P = (lx) => [xS(xLog ? 10 ** lx : lx), yS(yLog ? 10 ** (a + b * lx) : a + b * lx)];
    const [ax, ay] = P(lx0), [bx, by] = P(lx1);
    // id único por gráfico: varios SVG en una página no comparten el recorte.
    const clipId = chartId(spec, 'clip-trend');
    body.push(el('clipPath', { id: clipId }, el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h })));
    body.push(el('line', { x1: ax, y1: ay, x2: bx, y2: by, stroke: theme.ink, strokeWidth: 1.5, opacity: 0.55, clipPath: `url(#${clipId})` }));
    const r2s = `R² = ${formatNumber(r2v, 2, locale)}`;
    const occ = pts.map((p) => [xS(p.x), yS(p.y)]);
    for (let i = 0; i <= 24; i++) occ.push([ax + ((bx - ax) * i) / 24, ay + ((by - ay) * i) / 24]);
    // La clave de tamaños ya tiene su esquina: pesa como muchos puntos.
    if (key && !key.band) for (let i = 0; i < 400; i++) occ.push([key.left + (key.kw * (i % 8)) / 7, key.top + (key.kh * (i % 5)) / 4]);
    const qc = quietCorner(occ, inner, measure(r2s, 11.5) + 4, 16);
    const r2w = measure(r2s, 11.5) + 4, r2x0 = qc.anchor === 'end' ? qc.x - r2w : qc.x;
    placed.push([r2x0, qc.y - 12, r2x0 + r2w, qc.y + 3]);
    body.push(text(qc.x, qc.y, r2s, { fill: theme.lede, fontSize: 11.5, textAnchor: qc.anchor, stroke: theme.surface, strokeWidth: 3, paintOrder: 'stroke' }));
  }
  const refAvoid = refs.length ? { avoid: occOf(), placed } : {};
  body.push(refLinesY(refs, yS, inner, theme, fy, refAvoid));
  body.push(refLinesX(refs, xS, inner, theme, fx, refAvoid));

  // Burbujas grandes debajo, chicas arriba; anillo del color de fondo.
  // Muchos puntos: las series se entremezclan (la última no tapa a las otras),
  // sin anillo y más transparentes cuantos más son, para que se vea la densidad.
  const many = !size && pts.length > 400;
  const seen = new Map(), total = new Map();
  if (many) { for (const p of pts) total.set(p.k, (total.get(p.k) || 0) + 1); for (const p of pts) { const i = seen.get(p.k) || 0; seen.set(p.k, i + 1); p.t = (i + 0.5) / total.get(p.k); } }
  const alpha = many ? Math.max(0.35, 0.9 - 0.4 * Math.log10(pts.length / 400)) : 0.9;
  const sorted = [...pts].sort((a, b) => (focus(a) - focus(b)) || (many ? a.t - b.t : (b.s || 0) - (a.s || 0)));
  const hx = humanize(x), hy = humanize(y);
  const vis = (p) => inPlot(xS(p.x), yS(p.y), inner);
  const TT = tipper(spec, null, locale);
  const circles = sorted.filter(vis).map((p) => {
    // Con miles de puntos, dotLayer escribe sólo los textos que su índice guarda.
    const t = () => {
      const lines = [p.name || '', `${hx}: ${fx(p.x)}`, `${hy}: ${fy(p.y)}`];
      if (size) lines.push(`${hs}: ${Number.isFinite(p.s) ? fs(p.s) : '—'}`);
      if (series) lines.splice(1, 0, p.k);
      if (hueNum) lines.push(`${humanize(hueF)}: ${Number.isFinite(num(p.r[hueF])) ? fh(num(p.r[hueF])) : '—'}`);
      return TT([p.r], ...lines);
    };
    // `hollow: "campo"` (o `filled`): un punto hueco es el mismo color en el borde,
    // con el fondo adentro — una segunda codificación sin un segundo color.
    const hollow = spec.hollow ? !!p.r[spec.hollow] : spec.filled ? !p.r[spec.filled] : false;
    if (hollow) return { class: 'pa-m', cx: xS(p.x), cy: yS(p.y), r: Math.max(2, rOf(p) - 0.75), fill: theme.surface, fillOpacity: 1, stroke: colorOf(p), strokeWidth: 1.5, 'data-tip': t, 'data-href': spec.href ? p.r[spec.href] : undefined };
    return { class: 'pa-m', cx: xS(p.x), cy: yS(p.y), r: rOf(p), fill: colorOf(p), fillOpacity: size ? 0.78 : hl && focus(p) ? 0.9 : alpha, stroke: many ? 'none' : theme.surface, strokeWidth: size ? 1.5 : 2, ...(many && pts.length > 1500 ? { z: Math.floor(p.t * 12) } : {}), 'data-tip': t, 'data-href': spec.href ? p.r[spec.href] : undefined };
  });
  const paths = linked ? linkPaths(pts, linkF ?? spec.label, linkF ? kindOf(linkF) : 'category', locale) : [];
  // Con un dominio fijo, la línea se corta donde se cortan los puntos.
  const linkClip = paths.length && !pts.every(vis) ? chartId(spec, 'clip-link') : null;
  if (linkClip) body.push(el('clipPath', { id: linkClip }, el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h })));
  for (const [k, ps] of paths) body.push(el('path', { class: 'pa-link', clipPath: linkClip ? `url(#${linkClip})` : undefined, d: polyline(ps.map((p) => [xS(p.x), yS(p.y)])), fill: 'none', stroke: !hl || ps.some(focus) ? seriesColor(k) : theme.dim, strokeWidth: theme.marks?.lineWidth ?? 2, strokeLinejoin: 'round', strokeLinecap: 'round', opacity: 0.75 }));
  body.push(dotLayer(circles, { caps: spec.denseDots === false ? false : undefined, maxTips: spec._maxTips }));

  // Clave de tamaños (burbujas): 2–3 círculos de referencia anidados en una esquina libre.
  if (key) {
    const { radii, R, labs, kw, kh } = key;
    const [left, y0] = key.band ? [inner.x + inner.w - kw, inner.y - kh - 4] : [key.left, key.top];
    placed.push([left - 2, y0, left + kw + 2, y0 + kh]); // los nombres de los puntos la esquivan
    const X = ctx.textScale, cx = left + R, cy0 = y0 + 1 + 14 * X + 2 * R;
    const parts = [text(left, y0 + 10 * X, hs, { fill: theme.muted, fontSize: 10.5, fontWeight: 500 })];
    let prevY = -Infinity;
    radii.forEach((r, i) => {
      const top = cy0 - 2 * r;
      const ly = Math.max(top, prevY + 11 * X); // rótulos separados aunque los círculos se acerquen
      prevY = ly;
      parts.push(el('circle', { cx, cy: cy0 - r, r, fill: 'none', stroke: theme.muted, strokeWidth: 1, opacity: 0.8 }));
      parts.push(el('path', { d: `M${cx.toFixed(1)},${top.toFixed(1)}H${(cx + R + 1).toFixed(1)}L${(cx + R + 4).toFixed(1)},${ly.toFixed(1)}`, fill: 'none', stroke: theme.muted, strokeWidth: 0.75, opacity: 0.6 }));
      parts.push(text(cx + R + 6, ly + 3.5 * X, labs[i], { fill: theme.muted, fontSize: 10.5 }));
    });
    body.push(g({ class: 'pa-sizekey' }, parts));
  }

  body.push(yTickLabels(yTicks, yS, inner, theme, ytf));

  // Trayectorias: dónde empieza y dónde termina cada una (y los hitos intermedios que quepan).
  // Ni sobre las líneas de los cuadrantes y las metas.
  const R = inner.x + inner.w, B = inner.y + inner.h;
  const cross = [...refs, ...(quad ? [{ x: quad.x }, { y: quad.y }] : [])].flatMap((r) => (Number.isFinite(r.y) ? along([{ x: inner.x, y: yS(r.y) }, { x: R, y: yS(r.y) }]) : Number.isFinite(r.x) ? along([{ x: xS(r.x), y: inner.y }, { x: xS(r.x), y: B }]) : []));
  const labelBox = { xS, yS, radius: rOf, inner, theme, skip: (p) => !vis(p), marks: pts, lines: cross, avoid: placed };
  if (endNames) {
    // En píxeles: los puntos y, cada pocos, la línea que los une (el nombre va del lado libre).
    const px = new Map(pts.map((p) => [p, { x: xS(p.x), y: yS(p.y), r: rOf(p) }]));
    const first = [], last = [], mid = [];
    for (const [k, ps] of paths) {
      if (hl && !ps.some(focus)) continue;
      const n = ps.length - 1;
      const put = (to, p, name) => { if (vis(p)) to.push(Object.assign(px.get(p), { name })); };
      put(last, ps[n], [k, ps[n].at].filter(Boolean).join(' · '));
      if (n) put(first, ps[0], ps[0].at);
      if (paths.length === 1) for (const p of ps.slice(1, n)) put(mid, p, p.at);
    }
    const ends = new Set([...last, ...first]);
    const line = paths.flatMap(([, ps]) => along(ps.map((p) => px.get(p))));
    body.push(...placePointLabels([...ends, ...mid], { ...labelBox, xS: (v) => v, yS: (v) => v, radius: (m) => m.r, skip: null, marks: [...px.values(), ...line], must: (m) => ends.has(m) }));
  } else if (labelF && spec.labels !== false) {
    let chosen;
    if (Array.isArray(spec.labels)) chosen = pts.filter((p) => spec.labels.map(String).includes(p.name));
    else {
      // Sin `label`, sólo si el campo de texto nombra a cada punto y son pocos: «Norte», «Norte», «Sur» no dice nada.
      const names = spec.label || (pts.length <= 40 && new Set(pts.map((p) => p.name)).size >= pts.length * 0.95);
      const n = typeof spec.labels === 'number' ? spec.labels : hl || !names ? 0 : Math.min(6, pts.length);
      chosen = [...pts].sort((a, b) => (size ? (b.s || 0) - (a.s || 0) : b.y - a.y)).slice(0, n);
      if (hl) chosen = chosen.concat(pts.filter((p) => hl.has(p.name)));
    }
    const asked = Array.isArray(spec.labels) || hl;
    body.push(...placePointLabels(chosen, { ...labelBox, fill: size ? colorOf : null, must: (p) => asked && (hl ? hl.has(p.name) : true) }));
  }
  body.push(note.front);

  // Lo que se lee en una dispersión: si la nube sube o baja, y cuán apretada (r en la escala dibujada; con pocos puntos no dice nada).
  const lg = (on) => (v) => (on ? Math.log10(v) : v), vx = pts.map((p) => lg(xLog)(p.x)), vy = pts.map((p) => lg(yLog)(p.y));
  const r = pts.length >= 5 ? pearson(vx, vy) : NaN, flat = !(extent(vx)[0] < extent(vx)[1] && extent(vy)[0] < extent(vy)[1]);
  const desc = say(locale, ['Gráfico de dispersión de {0} según {1}, con {2 punto|puntos}{3}.', 'Scatter plot of {0} vs {1} with {2 point|points}{3}.', 'Gráfico de dispersão de {0} por {1}, com {2 ponto|pontos}{3}.', 'Nuage de points : {0} selon {1}, {2 point|points}{3}.', 'Streudiagramm: {0} nach {1}, {2 Punkt|Punkte}{3}.'],
    fieldName(spec.yLabel, y, locale), fieldName(spec.xLabel, x, locale), pts.length, series && keys.length > 1 ? `: ${listText(keys, 8, locale)}` : '')
    + (Number.isFinite(r) && !flat ? say(locale, [' Correlación {0} (r = {1}).', ' {0} correlation (r = {1}).', ' Correlação {0} (r = {1}).', ' Corrélation {0} (r = {1}).', ' {0} Korrelation (r = {1}).'],
      say(locale, Math.abs(r) < 0.1 ? ['casi nula', 'Almost no', 'quase nula', 'presque nulle', 'Fast keine'] : r > 0 ? ['positiva', 'Positive', 'positiva', 'positive', 'Positive'] : ['negativa', 'Negative', 'negativa', 'négative', 'Negative']), formatNumber(r, 2, locale)) : '');
  return frame.finish(g({}, body), { desc, type: size ? 'bubble' : 'scatter' });
}

/** Los puntos de cada serie en el orden de un campo: [[serie, puntos]], con `at`, lo que dice ese campo en cada uno. */
function linkPaths(pts, f, kind, locale) {
  const by = new Map();
  for (const p of pts) { p.o = xValue(p.r[f], kind); push(by, p.k, p); }
  const cat = kind === 'category';
  const unit = kind === 'date' ? dateUnit(pts.map((p) => p.o)) : null;
  for (const p of pts) p.at = unit ? formatDate(p.o, unit, locale) : String(p.r[f] ?? '');
  // Categorías: el orden de los datos.
  return [...by].map(([k, ps]) => [k, cat ? ps : ps.filter((p) => Number.isFinite(p.o)).sort((a, b) => a.o - b.o)]).filter(([, ps]) => ps.length);
}

/** `quadrants: { x, y, labels }`: los cortes (la mediana si no vienen) y los cuatro nombres; true, sólo los cortes. */
function quadrantsOf(q, pts, xOf) {
  if (!q) return null;
  const o = typeof q === 'object' ? q : {};
  const cut = (k) => { const v = (k === 'x' ? xOf : num)(o[k]); return Number.isFinite(v) ? v : median(pts.map((p) => p[k])); };
  return { x: cut('x'), y: cut('y'), labels: Array.isArray(o.labels) ? o.labels : [] };
}

/** Los cortes y el nombre de cada cuadrante en su esquina: arriba izquierda, arriba derecha, abajo izquierda, abajo derecha. Sus cajas se suman a `placed`. */
function drawQuadrants({ x, y, labels }, xS, yS, inner, theme, placed) {
  const px = Math.round(xS(x)) + 0.5, py = Math.round(yS(y)) + 0.5;
  const R = inner.x + inner.w, B = inner.y + inner.h, X = ctx.textScale;
  const out = [
    px >= inner.x && px <= R ? el('line', { x1: px, x2: px, y1: inner.y, y2: B, stroke: theme.muted, strokeWidth: 1, opacity: 0.8 }) : '',
    py >= inner.y && py <= B ? el('line', { x1: inner.x, x2: R, y1: py, y2: py, stroke: theme.muted, strokeWidth: 1, opacity: 0.8 }) : '',
  ];
  labels.slice(0, 4).forEach((l, i) => {
    if (blank(l)) return;
    const right = i % 2, low = i > 1;
    // A la izquierda, pasado el lugar de las marcas del eje y.
    const lx = right ? R - 6 : inner.x + 40, room = right ? R - px - 12 : px - lx - 6;
    const lines = wrapBalanced(l, Math.max(40, room), 12, 600, 3);
    lines.forEach((t, j) => {
      const ly = low ? B - 8 - (lines.length - 1 - j) * 15 * X : inner.y + 12 * X + j * 15 * X, w = measure(t, 12, 600);
      placed.push([right ? lx - w : lx, ly - 10 * X, right ? lx : lx + w, ly + 3]);
      out.push(text(lx, ly, t, { fill: theme.muted, fontSize: 12, fontWeight: 600, textAnchor: right ? 'end' : 'start', ...halo(theme) }));
    });
  });
  return g({ class: 'pa-quadrants' }, out);
}
