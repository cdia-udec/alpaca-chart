// Dot plot (Wilkinson): un punto por observación, apilados por tramo.
//
// Como un histograma, pero cada cosa sigue siendo una: se puede señalar con el
// mouse, nombrar (`label`) y destacar (`highlight`: ese punto con un anillo y
// los demás aclarados). `x` numérico se agrupa en tramos de ancho `bin` (o
// `bins` tramos); `x` categórico apila por categoría. `ticks: [[valor, rótulo],
// …]` pone marcas propias en el eje (p. ej. los tramos de ingreso que publica
// la fuente) en vez de las automáticas.
import { tipper } from '../tooltip.js';
import { dotLayer, el, g, text, tip } from '../svg.js';
import { measure } from '../text.js';
import { makeFormat } from '../format.js';
import { colorMap, readable } from '../theme.js';
import { niceDomain, linear } from '../scale.js';
import { extent, MAX_BINS } from '../stats.js';
import { ensureData, requireField, uniq, num, fieldsOf, fieldKind, PlotError, highlightSet, seriesField, ordinalOrder } from '../data.js';
import { createFrame } from '../frame.js';
import { xLabels } from '../axes.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName } from '../meta.js';

export function dotplot(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const x = spec.x ?? spec.value ?? fields.find((f) => fieldKind(data, f) === 'number') ?? fields[0];
  requireField(data, x, 'x');
  const series = seriesField(spec);
  if (series) requireField(data, series, 'series');
  const labelF = typeof spec.label === 'string' ? spec.label : null;
  if (labelF) requireField(data, labelF, 'label');
  const categorical = fieldKind(data, x) === 'category';

  const keys = series ? uniq(data.map((r) => String(r[series]))) : [];
  const cmap = colorMap(keys, theme, spec.colors);
  const colorOf = (r) => (series ? cmap.get(String(r[series])) : spec.colors?.[String(r[labelF])] ?? theme.categorical[0]);
  const hl = highlightSet(spec);
  const isHL = (r) => !!hl && !!labelF && hl.has(String(r[labelF]));
  // Una serie o una categoría destacada: sus puntos quedan como son; los demás se aclaran.
  const lit = (r) => !hl || isHL(r) || (!!series && hl.has(String(r[series]))) || (categorical && hl.has(String(r[x])));

  // Tramos.
  let rows = data.filter((r) => (categorical ? r[x] !== null && r[x] !== undefined && r[x] !== '' : Number.isFinite(num(r[x]))));
  if (!rows.length) throw new PlotError(T(locale, `"${x}" no tiene valores para dibujar.`, `"${x}" has no values to plot.`), T(locale, 'Revisa el nombre del campo.', 'Check the field name.'));
  const vals = categorical ? [] : rows.map((r) => num(r[x]));
  const fmt = makeFormat(spec.format, locale, vals);
  let bins, binOf, center, lo = 0, w = 1, unit = false;
  if (categorical) {
    bins = uniq(rows.map((r) => String(r[x])));
    bins = Array.isArray(spec.order) ? spec.order.map(String) : ordinalOrder(bins) ?? bins;
    rows = rows.filter((r) => bins.includes(String(r[x])));
    const at = new Map(bins.map((b, i) => [b, i]));
    binOf = (r) => at.get(String(r[x])) ?? -1;
  } else {
    // Con un bucle: `Math.min(...vals)` desborda la pila con ~150 mil valores.
    let hi;
    [lo, hi] = extent(vals);
    w = +(spec.bin ?? spec.binWidth) || (hi - lo) / Math.min(MAX_BINS, Math.max(1, Math.round(spec.bins ?? 30))) || 1;
    if ((hi - lo) / w > MAX_BINS) w = (hi - lo) / MAX_BINS; // tope de columnas
    // Enteros: tramos de ancho entero y centrados en ellos (el 5 se dibuja sobre el 5, no en 5,5).
    const auto = !spec.bin && !spec.binWidth && spec.bins === undefined;
    if ((auto || w === 1) && vals.every(Number.isInteger)) { w = Math.ceil(w - 1e-9); unit = w === 1; lo = Math.floor(lo / w) * w - 0.5; }
    else if (lo === hi) lo -= w / 2;
    // Origen redondo: los tramos caen en múltiplos del ancho.
    else lo = Math.floor(lo / w) * w;
    const nb = Math.max(1, Math.floor((hi - lo) / w) + 1);
    bins = Array.from({ length: nb }, (_, i) => i);
    binOf = (r) => Math.min(nb - 1, Math.floor((num(r[x]) - lo) / w + 1e-9));
  }
  center = (i) => (categorical ? i : lo + (i + 0.5) * w);

  // Pilas: en cada tramo, por serie y luego por valor (misma entrada, mismo dibujo).
  const stacks = bins.map(() => []);
  for (const r of rows) stacks[binOf(r)].push(r);
  const kPos = series ? new Map(keys.map((k, i) => [String(k), i])) : null;
  const kOf = (r) => kPos.get(String(r[series])) ?? -1;
  for (const st of stacks) st.sort((a, b) => (series ? kOf(a) - kOf(b) : 0) || (categorical ? 0 : num(a[x]) - num(b[x])) || String(a[labelF] ?? '').localeCompare(String(b[labelF] ?? '')));
  const maxStack = Math.max(...stacks.map((s) => s.length));

  // Líneas de referencia (sólo con x numérico): un valor fijo o un campo de los
  // datos —todas las filas deben decir lo mismo; en facetas, el de cada panel—.
  // Una referencia que no es un punto más: no se apila ni entra a los tramos.
  const refs = categorical ? [] : [].concat(spec.refLines ?? []).filter((r) => r && typeof r === 'object').map((r) => {
    const raw = r.x ?? r.value;
    let v = NaN;
    if (typeof raw === 'string' && data.length && raw in data[0]) {
      const vs = uniq(data.map((d) => num(d[raw])).filter(Number.isFinite));
      if (vs.length === 1) v = vs[0];
    } else v = num(raw);
    return { ...r, v };
  }).filter((r) => Number.isFinite(r.v));
  const refTop = refs.some((r) => r.label) ? 18 : 0;

  // Marco.
  const legend = keys.length > 1 ? keys.map((k) => ({ label: k, color: cmap.get(k), shape: 'circle' })) : [];
  const frame = createFrame(spec, theme, { height: 260 });
  const area = frame.layout(legend);
  const axisH = 26;
  const inner = { x: area.x + 6, y: area.y, w: area.w - 12, h: area.h - axisH };

  // Escala x: con marcas propias, el dominio las incluye.
  const custom = Array.isArray(spec.ticks) ? spec.ticks.map((t) => (Array.isArray(t) ? [num(t[0]), String(t[1] ?? fmt(num(t[0])))] : [num(t), fmt(num(t))])).filter(([v]) => Number.isFinite(v)) : null;
  let xs, binPx;
  if (categorical) {
    binPx = inner.w / bins.length;
    xs = (i) => inner.x + binPx * (i + 0.5);
  } else {
    let d0 = lo, d1 = lo + bins.length * w;
    if (custom) for (const [v] of custom) { d0 = Math.min(d0, v); d1 = Math.max(d1, v); }
    for (const r of refs) { d0 = Math.min(d0, r.v); d1 = Math.max(d1, r.v); }
    const sc = linear(d0, d1, inner.x, inner.x + inner.w);
    xs = (i) => sc(center(i));
    xs.value = sc;
    binPx = Math.abs(sc(lo + w) - sc(lo));
  }
  const maxD = spec.dotSize ?? Math.max(14, Math.min(24, 200 / maxStack)); // pilas bajas, puntos más grandes
  // `dotRadius`: el radio en px, sin el tope del ancho del tramo (con un tramo
  // fino los puntos de tramos vecinos se tocan, pero se leen); con `height`
  // se achica sólo si la pila más alta no cabe.
  const fixedR = Number.isFinite(+spec.dotRadius) && spec.dotRadius !== null && +spec.dotRadius > 0 ? +spec.dotRadius : null;
  const pad = (dd) => (dd > 6 ? 0.75 : 0.25);
  let d = fixedR !== null ? 2 * fixedR + (2 * fixedR + 1.5 > 6 ? 1.5 : 0.5) : Math.max(2, Math.min(binPx, maxD));
  // Una pila que pasa el alto (el pedido, o 440 px) se achica; si los puntos
  // quedarían de menos de 3 px, cada tramo los reparte en varias columnas.
  const H = spec.height !== undefined ? inner.h - refTop : fixedR !== null ? Infinity : 440;
  let across = 1;
  if (maxStack * d > H) {
    const d0 = d;
    d = H / maxStack;
    if (d < 3) for (d = Math.min(d0, binPx / 2); d > 0.3; d *= 0.96) { across = Math.max(1, Math.floor(binPx / d)); if (Math.ceil(maxStack / across) * d <= H) break; }
  }
  const tall = Math.ceil(maxStack / across);
  if (spec.height === undefined) { inner.h = tall * d + 4 + (hl && labelF ? 20 : 0) + refTop; frame.fit(inner.y + inner.h + axisH); }
  const base = inner.y + inner.h;
  const r = Math.max(Math.min(1, d / 2), d / 2 - pad(d));

  const body = [];
  // Eje.
  body.push(el('line', { x1: inner.x - 6, x2: inner.x + inner.w + 6, y1: base + 0.5, y2: base + 0.5, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1, shapeRendering: 'crispEdges' }));
  if (categorical) {
    body.push(xLabels(bins.map((b, i) => ({ pos: xs(i), label: b })), inner, theme, { y: base + 18 }));
  } else if (custom) {
    body.push(xLabels(custom.map(([v, l]) => ({ pos: xs.value(v), label: l })), inner, theme, { y: base + 18 }));
    for (const [v] of custom) body.push(el('line', { x1: xs.value(v), x2: xs.value(v), y1: base, y2: base + 5, stroke: theme.axis, strokeWidth: 1 }));
  } else {
    const nd = niceDomain(lo, lo + bins.length * w, unit && bins.length <= inner.w / 32 ? bins.length : Math.max(4, Math.round(inner.w / 80)));
    // Un eje de enteros no lleva marcas en 2,5.
    if (unit && nd.step < 1) nd.step = 1;
    if (unit) { nd.step = Math.ceil(nd.step); nd.min = Math.ceil(nd.min / nd.step) * nd.step; }
    const tks = [];
    for (let t = nd.min; t <= nd.max + 1e-9; t += nd.step) if (t >= lo - 1e-9 && t <= lo + bins.length * w + 1e-9) tks.push(t);
    const tf = fmt.tick ? fmt.tick(nd.step, tks) : fmt;
    body.push(xLabels(tks.map((t) => ({ pos: xs.value(t), label: tf(t) })), inner, theme, { y: base + 18 }));
  }

  // Puntos: los destacados al final, encima.
  const TT = tipper(spec, null, spec.locale || 'es');
  const marks = [], top = [], dense = rows.length > 1500 ? [] : null;
  stacks.forEach((st, i) => st.forEach((row, k) => {
    const c = colorOf(row);
    const cx = xs(i) + ((k % across) - (across - 1) / 2) * d, cy = base - (Math.floor(k / across) + 0.5) * d;
    const on = isHL(row);
    const lines = [
      labelF ? String(row[labelF]) : (categorical ? String(row[x]) : fmt(num(row[x]))),
      labelF ? `${spec.xLabel ?? x}: ${categorical ? String(row[x]) : fmt(num(row[x]))}` : '',
      series ? `${series}: ${row[series]}` : '',
    ];
    if (dense && !on) { dense.push({ class: 'pa-m', cx, cy, r, fill: c, fillOpacity: !lit(row) ? 0.3 : theme.marks?.dotOpacity ?? 0.9, 'data-tip': TT([row], ...lines) }); return; }
    const dot = el('circle', { cx, cy, r: on ? r + 1 : r, fill: c, fillOpacity: !lit(row) ? 0.3 : theme.marks?.dotOpacity ?? 0.9, stroke: on ? theme.ink : null, strokeWidth: on ? 1.75 : null });
    (on ? top : marks).push(g({ class: 'pa-m', 'data-tip': TT([row], ...lines), 'data-color': c }, [dot]));
    if (on && labelF) {
      const t = String(row[labelF]);
      const tx = Math.min(inner.x + inner.w - measure(t, 12, 600), Math.max(inner.x, cx - measure(t, 12, 600) / 2));
      // El nombre va sobre la pila entera, no encima de los puntos de arriba.
      top.push(text(tx, base - Math.ceil(st.length / across) * d - 6, t, { fill: readable(c, theme), fontSize: 12, fontWeight: 600 }));
    }
  }));
  if (dense) marks.push(dotLayer(dense));
  if (refs.length) {
    // Detrás de los puntos: la línea; encima de todo, el rótulo (sin salirse del área).
    const lines = [], labels = [];
    for (const r of refs) {
      const px = Math.round(xs.value(r.v)) + 0.5;
      const lab = r.label ? (r.showValue === false ? String(r.label) : `${r.label} · ${fmt(r.v)}`) : '';
      // `showValue: false` calla la cifra también en el tooltip (si hay rótulo).
      const tipTxt = r.label && r.showValue === false ? tip(String(r.label)) : tip(r.label ? String(r.label) : '', fmt(r.v));
      // `dash`: true (3 3) o un patrón SVG ('4 2').
      const dash = r.dash === true ? '3 3' : typeof r.dash === 'string' && /^[\d.\s,]+$/.test(r.dash.trim()) && r.dash.trim() ? r.dash.trim() : undefined;
      lines.push(g({ class: 'pa-ref', 'data-tip': tipTxt }, [
        el('line', { x1: px, x2: px, y1: inner.y + (lab ? 16 : 0), y2: base, stroke: r.color || theme.ink, strokeWidth: 1.25, opacity: 0.7, strokeDasharray: dash }),
        el('line', { x1: px, x2: px, y1: inner.y + (lab ? 16 : 0), y2: base, stroke: 'transparent', strokeWidth: 8 }),
      ]));
      if (lab) {
        const w = measure(lab, 11.5, 500);
        const anchor = px - w / 2 < inner.x ? 'start' : px + w / 2 > inner.x + inner.w ? 'end' : 'middle';
        const tx = anchor === 'start' ? Math.max(inner.x, px - 4) : anchor === 'end' ? Math.min(inner.x + inner.w, px + 4) : px;
        labels.push(text(tx, inner.y + 11, lab, { fill: theme.ink, fontSize: 11.5, fontWeight: 500, textAnchor: anchor, 'data-tip': tipTxt }));
      }
    }
    body.push(g({ class: 'pa-refs' }, lines));
    for (const m of marks) body.push(m);
    for (const m of top) body.push(m);
    body.push(g({ class: 'pa-refs' }, labels));
  } else {
    // Un punto por fila: `push(...marks)` desborda la pila con ~150 mil.
    for (const m of marks) body.push(m);
    for (const m of top) body.push(m);
  }

  const big = stacks.reduce((b, s, i) => (s.length > stacks[b].length ? i : b), 0);
  const ints = !categorical && Number.isInteger(w) && Math.abs(lo % 1) === 0.5 && vals.every(Number.isInteger);
  const where = categorical ? bins[big] : unit ? fmt(lo + big + 0.5) : ints ? `${fmt(lo + big * w + 0.5)}–${fmt(lo + (big + 1) * w - 0.5)}` : `${fmt(lo + big * w)}–${fmt(lo + (big + 1) * w)}`;
  const desc = say(locale, [
    'Gráfico de puntos de {0 observación|observaciones} de {1}. La mayor concentración: {2} ({3}).',
    'Dot plot of {0 observation|observations} of {1}. Most in {2} ({3}).',
    'Gráfico de pontos de {0 observação|observações} de {1}. Maior concentração: {2} ({3}).',
    'Diagramme à points, {0 observation|observations} : {1}. Le plus fréquent : {2} ({3}).',
    'Punktdiagramm, {0 Beobachtung|Beobachtungen}: {1}. Am häufigsten: {2} ({3}).',
  ], rows.length, fieldName(spec.xLabel, x, locale), where, stacks[big].length);
  return frame.finish(body, { desc, type: 'dotplot' });
}
