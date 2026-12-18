// Radar (araña): perfil de una o más series en varios ejes comparables.
// Formato largo { eje, valor, serie } o ancho (una fila por serie + `axes`).
import { el, g, text, polyline } from '../svg.js';
import { tipper } from '../tooltip.js';
import { measure, wrap } from '../text.js';
import { makeFormat, pct } from '../format.js';
import { niceDomain, niceStep, linear } from '../scale.js';
import { halo, seriesColors } from '../theme.js';
import { ensureData, requireField, uniq, num, fieldsOf, fieldKind, humanize, aggregate, PlotError, highlightSet, push, seriesField } from '../data.js';
import { createFrame } from '../frame.js';
import { bar } from './bar.js';
import { esEn as T, isEn } from '../i18n.js';

export function radar(spec, theme) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const kinds = Object.fromEntries(fields.map((f) => [f, fieldKind(data, f)]));
  const locale = spec.locale || 'es';
  const en = isEn(locale);
  let series = seriesField(spec);
  let axes, seriesKeys;
  const values = new Map(); // serie → Map(eje → valor)

  const wideAxes = Array.isArray(spec.axes) && spec.axes.length > 0;
  let axisF, valueF;
  if (wideAxes) {
    // Formato ancho: cada fila es una serie; las columnas `axes` son los ejes.
    axes = spec.axes.map(String);
    axes.forEach((a) => requireField(data, a, 'axes'));
    const labelF = spec.label ?? series ?? fields.find((f) => kinds[f] === 'category' && !axes.includes(f));
    if (labelF) requireField(data, labelF, 'label');
    seriesKeys = data.map((r, i) => (labelF ? String(r[labelF]) : `${T(locale, 'Serie', 'Series')} ${i + 1}`));
    data.forEach((r, i) => values.set(seriesKeys[i], new Map(axes.map((a) => [a, num(r[a])]))));
    series = labelF;
  } else {
    axisF = spec.axis ?? spec.x ?? fields.find((f) => kinds[f] === 'category' && f !== series);
    valueF = spec.value ?? spec.y ?? fields.find((f) => kinds[f] === 'number' && f !== series);
    requireField(data, axisF, 'axis (x)');
    requireField(data, valueF, 'value (y)');
    if (series) requireField(data, series, 'series');
    axes = uniq(data.map((r) => String(r[axisF])));
    seriesKeys = series ? uniq(data.map((r) => String(r[series]))) : [humanize(valueF)];
    const acc = new Map();
    for (const r of data) {
      const s = series ? String(r[series]) : seriesKeys[0];
      const k = s + '\u0000' + String(r[axisF]);
      push(acc, k, num(r[valueF]));
    }
    for (const s of seriesKeys) values.set(s, new Map(axes.map((a) => [a, aggregate(acc.get(s + '\u0000' + a) || [], spec.aggregate || 'mean')])));
  }
  const n = axes.length;
  // Con un solo eje no hay perfil que dibujar (quedaba una raya vacía): van barras, una por serie.
  if (n < 2) {
    const { axes: _a, axis: _x, value: _v, label: _l, normalize: _n, grid: _g, hue: _h, color: _c, ...rest } = spec;
    if (wideAxes) {
      const sK = series ?? T(locale, 'serie', 'series'), vK = axes[0];
      return bar({ ...rest, type: 'bar', data: seriesKeys.map((s) => ({ [sK]: s, [vK]: values.get(s).get(vK) })), x: sK, y: vK, series: undefined }, theme);
    }
    // Largo: las mismas filas (los tooltips conservan sus campos), una barra por serie.
    return series ? bar({ ...rest, type: 'bar', x: series, y: valueF, series: undefined }, theme) : bar({ ...rest, type: 'bar', x: axisF, y: valueF }, theme);
  }
  const raw = [...values.values()].flatMap((m) => [...m.values()]).filter(Number.isFinite);
  if (!raw.length) {
    const vf = Array.isArray(spec.axes) && spec.axes.length ? axes.join('`, `') : (spec.value ?? spec.y ?? 'value');
    throw en
      ? new PlotError(`No numeric values in \`${vf}\`.`, 'A radar needs a number per axis and series (empty, null and non-finite values are skipped).')
      : new PlotError(`No hay valores numéricos en \`${vf}\`.`, 'El radar necesita un número por eje y serie (se omiten vacíos, nulos y valores no finitos).');
  }
  const fmt = makeFormat(spec.format, locale, raw);
  const TT = tipper(spec, data, locale);
  const tip = (s, ...lines) => TT(series ? { [series]: s } : [], s, ...lines);

  // Normalización por eje (cada eje a 0–1 según su máximo).
  const axisMax = new Map(axes.map((a) => [a, Math.max(...seriesKeys.map((s) => values.get(s).get(a)).filter(Number.isFinite), 0)]));
  const norm = !!spec.normalize;
  const val = (s, a) => { const v = values.get(s).get(a); return norm ? v / (axisMax.get(a) || 1) : v; };
  const vals = seriesKeys.flatMap((s) => axes.map((a) => val(s, a))).filter(Number.isFinite);
  let dom;
  if (spec.domain || spec.valueDomain || spec.yDomain) { const d = spec.domain || spec.valueDomain || spec.yDomain; dom = { min: d[0], max: d[1], step: niceStep(d[1] - d[0], 5) }; }
  else if (norm) dom = { min: 0, max: 1, step: 0.25 };
  else dom = niceDomain(Math.min(0, ...vals), Math.max(...vals), 4);
  const rings = linear(dom.min, dom.max, 0, 1).ticks(dom.step).filter((t) => t > dom.min + 1e-9 && t <= dom.max + 1e-9);
  if (!rings.length || Math.abs(rings[rings.length - 1] - dom.max) > 1e-9) rings.push(dom.max);
  const ringFmt = norm ? (v) => pct(v * 100, locale) : fmt.tick(dom.step);

  // Colores y foco
  const hl = highlightSet(spec);
  const focus = (s) => !hl || hl.has(s);
  const { colorOf } = seriesColors({ spec, theme, keys: seriesKeys, hl });
  const legend = seriesKeys.length > 1 ? seriesKeys.map((s) => ({ label: s, color: colorOf(s), shape: 'square' })) : [];

  const frame = createFrame(spec, theme, { height: (spec.width || 720) < 560 ? Math.round((spec.width || 720) * 0.95 + 170) : 460 });
  let area = frame.layout(legend);

  // Etiquetas de eje: los laterales se envuelven más angostos (hasta 3 líneas
  // en pantallas chicas); los de arriba y abajo van centrados y usan el ancho.
  const ls = (theme.type?.label ?? 12) + 0.5;
  const lh = ls * 1.25;
  const narrow = area.w < 480;
  const sideW = Math.min(130, Math.max(narrow ? 56 : 60, area.w * (narrow ? 0.17 : 0.2)));
  const ang0 = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const labelLines = axes.map((a, i) => wrap(a, Math.abs(Math.cos(ang0(i))) > 0.25 ? sideW : Math.min(area.w * 0.45, 180), ls, 500, narrow ? 3 : 2));
  const labWs = labelLines.map((ls2) => Math.max(...ls2.map((l) => measure(l, ls, 500))));
  const labHs = labelLines.map((l) => l.length * lh);
  const labH = Math.max(...labHs);
  const gapL = 10;
  // El mayor radio con el que cada etiqueta cabe en el ancho (según su ángulo y anclaje).
  let Rw = Infinity;
  axes.forEach((_, i) => {
    const c = Math.cos(ang0(i)), w = labWs[i];
    const ext = Math.abs(c) > 0.25 ? w : w / 2; // ancla start/end o middle
    const room = area.w / 2 - ext - 2;
    Rw = Math.min(Rw, Math.abs(c) > 1e-6 ? room / Math.abs(c) - gapL : room > 0 ? Infinity : 0);
  });
  // Alto: arriba y abajo pueden llevar etiquetas de varias líneas.
  const vExt = (sign) => Math.max(0, ...axes.map((_, i) => { const sn = Math.sin(ang0(i)); return sn * sign > 0.25 ? labHs[i] : sn * sign > -0.25 ? labHs[i] / 2 : 0; }));
  const padT = vExt(-1) + gapL, padB = vExt(1) + gapL;
  let R = Math.min(Rw, (area.h - padT - padB) / 2);
  if (spec.height === undefined) R = Math.max(60, Math.min(Rw, spec.maxRadius ?? 210));
  area = frame.fit(area.y + padT + 2 * R + padB + 4, area);
  R = Math.max(40, R);
  const cx = area.x + area.w / 2;
  const cy = area.y + padT + R + 2;
  const ang = (i) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const rOf = (v) => Math.max(0, ((v - dom.min) / (dom.max - dom.min || 1)) * R);
  const pt = (i, r) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];
  const shape = spec.grid === 'circle' ? 'circle' : 'polygon';
  const ringPath = (r) => (shape === 'circle' ? null : polyline(axes.map((_, i) => pt(i, r))) + 'Z');

  const body = [];
  // Rejilla: anillos y radios, recesivos.
  rings.forEach((t, k) => {
    const r = rOf(t);
    const outer = k === rings.length - 1;
    const attrs = { fill: 'none', stroke: outer ? theme.axis : theme.grid, strokeWidth: 1 };
    body.push(shape === 'circle' ? el('circle', { cx, cy, r, ...attrs }) : el('path', { d: ringPath(r), ...attrs, strokeLinejoin: 'round' }));
  });
  axes.forEach((_, i) => { const [x, y] = pt(i, R); body.push(el('line', { x1: cx, y1: cy, x2: x, y2: y, stroke: theme.grid, strokeWidth: 1 })); });

  // Series: el foco se dibuja al final (encima).
  const order = [...seriesKeys].sort((a, b) => (focus(a) ? 1 : 0) - (focus(b) ? 1 : 0));
  const op = theme.marks?.bandOpacity ?? 0.16;
  const lw = theme.marks?.lineWidth ?? 2;
  for (const s of order) {
    const c = colorOf(s);
    const verts = axes.map((a, i) => { const v = val(s, a); return Number.isFinite(v) ? pt(i, rOf(v)) : [cx, cy]; });
    const d = polyline(verts) + 'Z';
    const top = axes.map((a) => [a, values.get(s).get(a)]).filter(([, v]) => Number.isFinite(v)).sort((p, q) => (norm ? q[1] / (axisMax.get(q[0]) || 1) - p[1] / (axisMax.get(p[0]) || 1) : q[1] - p[1]));
    const parts = [el('path', { d, fill: c, fillOpacity: focus(s) ? op : op * 0.5, stroke: c, strokeWidth: focus(s) ? lw : 1.25, strokeLinejoin: 'round' })];
    if (focus(s)) verts.forEach(([x, y], i) => {
      const v = values.get(s).get(axes[i]);
      parts.push(el('circle', { cx: x, cy: y, r: (theme.marks?.pointRadius ?? 4) - 0.5, fill: c, stroke: theme.surface, strokeWidth: theme.marks?.ring ?? 2, 'data-tip': tip(s, `${axes[i]}: ${Number.isFinite(v) ? fmt(v) : '—'}`) }));
    });
    body.push(g({ class: 'pa-m', 'data-series': s, 'data-tip': tip(s, ...top.slice(0, 6).map(([a, v]) => `${a}: ${fmt(v)}`)) }, parts));
  }

  // Valores de los anillos sobre el primer radio (arriba), con halo.
  rings.forEach((t) => {
    const r = rOf(t);
    // El del anillo exterior iría pegado al nombre del primer eje: va bajo la línea.
    const outer = t === rings[rings.length - 1];
    body.push(text(cx + 4, outer ? cy - r + 12 : cy - r - 3, ringFmt(t), { fill: theme.muted, fontSize: (theme.type?.axis ?? 11.5) - 1, ...halo(theme) }));
  });

  // Etiquetas de eje fuera del círculo, ancladas según el ángulo.
  axes.forEach((a, i) => {
    const t = ang(i);
    const cos = Math.cos(t), sin = Math.sin(t);
    const [x, y] = pt(i, R + gapL);
    const anchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
    const lines = labelLines[i];
    const total = lines.length * lh;
    const y0 = sin < -0.25 ? y - total + ls * 0.85 : sin > 0.25 ? y + ls * 0.85 : y - total / 2 + ls * 0.85;
    lines.forEach((l, k) => body.push(text(x, y0 + k * lh, l, { fill: theme.ink, fontSize: ls, fontWeight: 500, textAnchor: anchor })));
  });

  // Descripción: fortaleza de cada serie.
  const parts = seriesKeys.slice(0, 5).map((s) => {
    const best = axes.map((a) => [a, val(s, a)]).filter(([, v]) => Number.isFinite(v)).sort((p, q) => q[1] - p[1]);
    if (!best.length) return '';
    const b = best[0], w = best[best.length - 1];
    return T(locale, `${s}: más alto en ${b[0]}, más bajo en ${w[0]}.`, `${s}: strongest on ${b[0]}, weakest on ${w[0]}.`);
  });
  const warn = seriesKeys.length > 4 ? T(locale, ' Más de 4 series se superponen; considera highlight.', ' More than 4 series overlap; consider highlight.') : '';
  const desc = T(locale, `Gráfico de radar con ${n} ejes y ${seriesKeys.length} series${norm ? ' (cada eje normalizado a su máximo)' : ''}. `, `Radar chart with ${n} axes and ${seriesKeys.length} series${norm ? ' (each axis normalized to its maximum)' : ''}. `) + parts.join(' ') + warn;
  return frame.finish(body, { desc, type: 'radar' });
}
