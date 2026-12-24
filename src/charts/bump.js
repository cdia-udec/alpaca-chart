// Bump chart: el orden de las cosas a lo largo del tiempo.
//
// El eje y es el puesto (1 arriba), no el valor: lo que se lee es quién pasó a
// quién. Con `ends: "first-last"` sólo se dibujan el primer y el último periodo
// (un slope chart). Los nombres van en ambos extremos —con el puesto a la
// izquierda— y a la derecha un ▲/▼ dice cuántos puestos subió o bajó.
//
// `scale: "value"` pone en el eje y el valor (cuánto subió cada una, no sólo
// quién pasó a quién), con «nombre valor» en ambos extremos. Es lo que hace un
// slope con valores; `scale: "rank"` lo vuelve al puesto.
//
// `top: N` deja las series que estuvieron entre las N primeras en algún periodo
// mostrado; un puesto fuera de las N se dibuja en una fila «más abajo», hueco,
// y el tooltip dice el puesto real. El color sigue a la entidad.
import { tipper } from '../tooltip.js';
import { el, g, text, polyline } from '../svg.js';
import { measure, truncate } from '../text.js';
import { rowName, shortNames, spreadLabels, evenFormat } from '../labels.js';
import { ctx } from '../context.js';
import { makeFormat, parseDate, formatDate, signed } from '../format.js';
import { dateUnit } from '../scale.js';
import { readable, seriesColors, halo } from '../theme.js';
import { ensureData, requireField, uniq, num, numAsc, fieldKind, inferXY, PlotError, highlightSet, seriesField } from '../data.js';
import { createFrame, chartId } from '../frame.js';
import { xLabels, axisDomain, refLinesY, objList } from '../axes.js';
import { esEn as T, say } from '../i18n.js';

export function bump(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const TT = tipper(spec, data, locale);
  const inf = inferXY(spec, data);
  const x = spec.x ?? inf.x;
  const series = seriesField(spec);
  const rankF = spec.rank ?? null;
  const y = (Array.isArray(spec.y) ? spec.y[0] : spec.y) ?? spec.value ?? (rankF ? null : inf.y);
  requireField(data, x, 'x');
  if (!series) throw new PlotError(T(locale, 'Un bump chart necesita `series`: lo que se ordena.', 'A bump chart needs `series`: what is being ranked.'), 'series: "country"');
  requireField(data, series, 'series');
  if (rankF) requireField(data, rankF, 'rank'); else requireField(data, y, 'y');

  // Periodos en orden.
  const kind = fieldKind(data, x);
  let periods = uniq(data.map((r) => String(r[x])));
  if (kind === 'date') periods.sort((a, b) => parseDate(a) - parseDate(b));
  else if (kind === 'year' || kind === 'number') periods.sort(numAsc);
  if (spec.ends === 'first-last' && periods.length > 2) periods = [periods[0], periods[periods.length - 1]];

  // Una fecha se escribe como en los demás gráficos («ene 2024»), no como viene en los datos.
  const unit = kind === 'date' ? dateUnit(periods.map((p) => parseDate(p))) : null;
  const nameOf = unit ? new Map(periods.map((p) => [p, formatDate(parseDate(p), unit, locale)])) : null;
  const when = (p) => nameOf?.get(p) ?? p;

  // Valor y puesto por (serie, periodo).
  const shown = new Set(periods);
  const val = new Map();
  const given = new Map();
  for (const r of data) {
    const p = String(r[x]);
    if (!shown.has(p)) continue;
    const k = String(r[series]) + '\u0000' + p;
    // Un dato que falta no es un cero: ni puesto ni punto en ese periodo.
    if (y && Number.isFinite(num(r[y]))) val.set(k, (val.get(k) ?? 0) + num(r[y]));
    if (rankF && Number.isFinite(num(r[rankF]))) given.set(k, num(r[rankF]));
  }
  if (!val.size && !given.size) throw new PlotError(T(locale, `\`${rankF ?? y}\` no tiene ningún valor.`, `\`${rankF ?? y}\` has no values.`), T(locale, 'Usa un campo con números.', 'Use a field with numbers.'));
  const all = uniq(data.map((r) => String(r[series])));
  const rank = new Map();
  for (const p of periods) {
    if (rankF) {
      for (const s of all) { const v = given.get(s + '\u0000' + p); if (Number.isFinite(v)) rank.set(s + '\u0000' + p, v); }
    } else {
      // Desempate por nombre: misma entrada, mismo dibujo.
      const here = all.map((s) => [s, val.get(s + '\u0000' + p)]).filter(([, v]) => v !== undefined).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      here.forEach(([s], i) => rank.set(s + '\u0000' + p, i + 1));
    }
  }
  const R = (s, p) => rank.get(s + '\u0000' + p);
  const byValue = !!y && (spec.scale ? spec.scale === 'value' : spec.ends === 'first-last' && !rankF);
  // Con el valor en el eje no hay fila «bajo N» que avise: se dejan todas las que se pueden rotular.
  const N = Math.floor(+spec.top) >= 1 ? Math.floor(+spec.top) : Math.min(all.length, byValue ? 40 : 12);
  const keep = all.filter((s) => periods.some((p) => R(s, p) <= N));
  const lastP = periods[periods.length - 1], firstP = periods[0];
  // Orden de color: por puesto final (quien termina arriba toma el primer color).
  const byEnd = [...keep].sort((a, b) => (R(a, lastP) ?? Infinity) - (R(b, lastP) ?? Infinity) || (a < b ? -1 : 1));
  const hl = highlightSet(spec);
  const { cmap, colorOf } = seriesColors({ spec, theme, keys: byEnd, hl, single: false, thin: true });
  const rows = Math.min(N, Math.max(...keep.flatMap((s) => periods.map((p) => R(s, p) ?? 0)))) + (keep.some((s) => periods.some((p) => R(s, p) > N)) ? 1 : 0);
  const fmt = y ? makeFormat(spec.format, locale, [...val.values()]) : null;

  if (byValue) return valueSlope({ spec, theme, locale, x, y, series, periods, when, val, keys: byEnd, hl, colorOf, cmap, TT });

  // Marco y medidas.
  const fs = 12;
  const frame = createFrame(spec, theme, { height: 120 + rows * 30 });
  const narrow = frame.width < 520;
  const area = frame.layout([]);
  const leftLab = (s) => `${R(s, firstP) ?? '–'}. ${s}`;
  const moved = (s) => { const a = R(s, firstP), b = R(s, lastP); return Number.isFinite(a) && Number.isFinite(b) ? a - b : null; };
  const mark = (s) => { const m = moved(s); return m === null ? '' : m > 0 ? `▲${m}` : m < 0 ? `▼${-m}` : '='; };
  const rightLab = (s) => (narrow || periods.length === 1 ? `${R(s, lastP) ?? '–'}. ${s}` : s);
  // Las destacadas que terminan bajo las N: sin nombre, el foco del gráfico quedaría anónimo.
  const outs = hl ? byEnd.filter((s) => hl.has(s) && R(s, lastP) > N) : [];
  const outLab = outs.map((s) => `${R(s, lastP)}. ${s}`).join(' · ');
  const below = T(locale, `bajo ${N}`, `below ${N}`);
  const maxW = Math.min(area.w * (narrow ? 0.45 : 0.28), Math.max(measure(outLab, fs), ...keep.map((s) => measure(rightLab(s), fs) + measure(' ▲00', fs))));
  const leftW = narrow ? Math.max(rows > N ? measure(below, 11) : 0, ...keep.map((s) => measure(String(R(s, firstP) ?? '–'), fs, 600))) + 10 : Math.min(area.w * 0.28, Math.max(...keep.map((s) => measure(leftLab(s), fs)))) + 12;
  const inner = { x: area.x + leftW, y: area.y + 4, w: Math.max(40, area.w - leftW - maxW - 12), h: 0 };
  // Alto dado (height o aspect): las filas reparten todo el alto; antes sobraba una fila vacía al pie.
  // Sin alto dado, pocas filas en un lienzo ancho se separan más: a 30 px los cruces quedan aplastados.
  const rowH = spec.height === undefined ? Math.max(30, Math.min(56, (inner.w * 0.42) / Math.max(1, rows - 1))) : Math.max(14, (area.h - 46) / Math.max(1, rows - 1));
  inner.h = rowH * (rows - 1);
  frame.fit(inner.y + inner.h + 34);
  if (spec._measure) return frame.outline();
  const px = (i) => inner.x + (periods.length === 1 ? inner.w / 2 : (i / (periods.length - 1)) * inner.w);
  const py = (r) => inner.y + (Math.min(r, N + 1) - 1) * rowH;

  const short = shortNames(byEnd.map(rightLab), maxW - measure(' ▲00', fs), fs);
  const xL = px(0), xR = px(periods.length - 1); // un solo periodo: ambos rótulos junto a su punto

  const body = [], loose = [];
  // Periodos al pie.
  body.push(xLabels(periods.map((p, i) => ({ pos: px(i), label: when(p) })), inner, theme, { y: inner.y + inner.h + 22 }));

  // Las atenuadas primero, para que las destacadas queden encima.
  const order = hl ? [...byEnd.filter((s) => !hl.has(s)), ...byEnd.filter((s) => hl.has(s))] : [...byEnd].reverse();
  for (const s of order) {
    const c = colorOf(s);
    const pts = periods.map((p, i) => [i, R(s, p)]).filter(([, r]) => Number.isFinite(r));
    if (!pts.length) continue;
    const d = polyline(pts.map(([i, r]) => [px(i), py(r)]));
    const parts = [el('path', { d, fill: 'none', stroke: c, strokeWidth: theme.marks?.lineWidth ?? 2.25, strokeLinejoin: 'round', strokeLinecap: 'round' })];
    for (const [i, r] of pts) {
      const out = r > N;
      const v = y ? val.get(s + '\u0000' + periods[i]) : null;
      parts.push(g({ class: 'pa-m', 'data-tip': TT({ [series]: s, [x]: periods[i] }, s, `${when(periods[i])}: #${r}` + (v !== null && v !== undefined ? ` (${fmt(v)})` : '')) }, [
        el('circle', { cx: px(i), cy: py(r), r: 9, fill: 'transparent' }),
        el('circle', { cx: px(i), cy: py(r), r: out ? 3 : 4, fill: out ? theme.surface : c, stroke: c, strokeWidth: out ? 1.5 : 0 }),
      ]));
    }
    const ink = hl && !hl.has(s) ? theme.muted : readable(cmap.get(s), theme);
    // Extremos: nombre a la izquierda (o sólo el puesto, en angosto) y a la derecha.
    const r0 = R(s, firstP), r1 = R(s, lastP);
    if (Number.isFinite(r0) && r0 <= N && periods.length > 1) {
      parts.push(narrow ? text(xL - 10, py(r0) + 4, String(r0), { fill: ink, fontSize: fs, textAnchor: 'end', fontWeight: 600 }) : rowName(xL - 10, py(r0), leftLab(s), leftW - 12, { size: fs, rowH, fill: ink, textAnchor: 'end' }));
    }
    if (Number.isFinite(r1) && r1 <= N) {
      const lab = short.get(rightLab(s));
      parts.push(text(xR + 10, py(r1) + 4, lab, { fill: ink, fontSize: fs }));
      const m = mark(s);
      if (m && periods.length > 1) parts.push(text(xR + 14 + measure(lab, fs), py(r1) + 4, m, { fill: theme.muted, fontSize: fs - 1.5 }));
    } else if (s === outs[0]) parts.push(text(xR + 10, py(r1) + 4, truncate(outLab, maxW, fs), { fill: ink, fontSize: fs }));
    else if (!Number.isFinite(r1) && narrow) loose.push(endName(s, pts[pts.length - 1], px, py, ink, fs, theme));
    body.push(g({ class: 'pa-bump-s', 'data-color': cmap.get(s) }, parts));
  }
  if (rows > N) {
    body.push(text(xL - 10, py(N + 1) + 4, below, { fill: theme.muted, fontSize: 11, textAnchor: 'end' }));
  }

  body.push(...loose);

  // Descripción
  const up = keep.filter((s) => moved(s) > 0).sort((a, b) => moved(b) - moved(a))[0];
  const top1 = byEnd[0];
  const desc = say(locale, ['Puesto de {0 serie|series} de {1} a {2}. Primero en {2}: {3}.', 'Rank of {0 series|series} from {1} to {2}. First in {2}: {3}.', 'Posição de {0 série|séries} de {1} a {2}. Primeiro em {2}: {3}.', 'Rang de {0 série|séries}, de {1} à {2}. Premier en {2} : {3}.', 'Rang von {0 Reihe|Reihen}, {1} bis {2}. Erster {2}: {3}.'], keep.length, when(firstP), when(lastP), top1)
    + (up ? say(locale, [' Mayor subida: {0}, {1 puesto|puestos}.', ' Largest rise: {0}, {1 place|places}.', ' Maior subida: {0}, {1 posição|posições}.', ' Plus forte progression : {0}, {1 place|places}.', ' Größter Aufstieg: {0}, {1 Platz|Plätze}.'], up, moved(up)) : '');
  return frame.finish(body, { desc, type: 'bump' });
}

/** El nombre de una serie que se corta antes del último periodo, junto a su último punto ([i, v]). */
const endName = (s, [i, v], px, py, fill, fontSize, theme) => text(px(i) + 9, py(v) + 4, s, { fill, fontSize, fontWeight: 500, ...halo(theme) });

/** El valor en el eje y: una línea por serie, con «nombre valor» en ambos extremos, separados si chocan. */
function valueSlope({ spec, theme, locale, x, y, series, periods, when, val, keys, hl, colorOf, cmap, TT }) {
  const V = (s, p) => val.get(s + '\u0000' + p);
  const X = ctx.textScale, fs = 12, lh = Math.round(16 * X);
  const firstP = periods[0], lastP = periods[periods.length - 1];
  const isLog = spec.yScale === 'log' && keys.every((s) => periods.every((p) => !(V(s, p) <= 0)));
  const vals = keys.flatMap((s) => periods.map((p) => V(s, p))).filter(Number.isFinite);
  const fmt = evenFormat(spec.format, locale, vals);
  const frame = createFrame(spec, theme, { plot: Math.max(440, Math.min(760, keys.length * lh * 1.4 + 40)) });
  const narrow = frame.width < 520;
  const area = frame.layout([]);
  const refs = objList(spec.refLines);
  const span = [...vals, ...refs.map((r) => num(r.y)).filter((v) => Number.isFinite(v) && (!isLog || v > 0))];
  // Todas en el mismo valor: al centro, no pegadas al piso.
  const flat = !isLog && span.length && span.every((v) => v === span[0]) ? [span[0] - 1, span[0] + 1] : undefined;
  const ax = axisDomain(span, { type: isLog ? 'log' : undefined, domain: spec.yDomain ?? flat, nice: false });
  // Muchas series: el SVG crece lo justo para que sus rótulos no se pisen.
  const lack = (keys.length - 1) * lh - (area.h - 32);
  if (lack > 0 && spec.height === undefined && !spec.aspect) { frame.setHeight(frame.height + lack); area.h += lack; }
  if (spec._domains) spec._domains.y = [ax.min, ax.max];
  if (spec._measure) return frame.outline();

  const valW = (p) => Math.max(0, ...keys.map((s) => (Number.isFinite(V(s, p)) ? measure(fmt(V(s, p)), fs, 700) : 0)));
  const nameW = Math.min(area.w * (narrow ? 0.3 : 0.24), Math.max(...keys.map((s) => measure(s, fs, 500)))) + 1;
  const short = shortNames(keys, nameW, fs, 500);
  // En un teléfono, a la izquierda sólo la cifra: el nombre va una vez, a la derecha.
  // Los 1,04 son los del corrimiento de la cifra respecto del nombre (abajo).
  const multi = periods.length > 1, rightW = valW(lastP) + nameW * 1.04 + 18;
  const leftW = multi ? valW(firstP) + 12 + (narrow ? 0 : nameW + 6) : 10;
  const inner = { x: area.x + leftW, y: area.y + 10, w: Math.max(40, area.w - leftW - rightW), h: area.h - 10 - 34 };
  const px = (i) => inner.x + (periods.length === 1 ? inner.w / 2 : (i / (periods.length - 1)) * inner.w);
  const yS = ax.scale(inner.y + inner.h, inner.y);
  const xL = px(0), xR = px(periods.length - 1);
  const body = [], loose = [];
  periods.forEach((p, i) => { const gx = Math.round(px(i)) + 0.5; body.push(el('line', { x1: gx, x2: gx, y1: inner.y - 6, y2: inner.y + inner.h + 6, stroke: i && i < periods.length - 1 ? theme.grid : theme.axis, strokeWidth: 1 })); });
  body.push(xLabels(periods.map((p, i) => ({ pos: px(i), label: when(p) })), inner, theme, { y: inner.y + inner.h + 24 }));

  // Con `yDomain`, lo que queda fuera no se sale del trazado: la línea se recorta y su rótulo va pegado al borde.
  const clip = spec.yDomain ? chartId(spec, 'clip') : null, out = (v) => !!clip && (v < ax.min || v > ax.max), edge = (v) => yS(Math.max(ax.min, Math.min(ax.max, v)));

  // Rótulos de un extremo: a la altura de su punto, o lo más cerca que deja el vecino.
  const place = (p) => {
    const list = keys.filter((s) => Number.isFinite(V(s, p))).sort((a, b) => V(b, p) - V(a, p) || (a < b ? -1 : 1));
    const gap = Math.min(lh, (inner.h + 12) / Math.max(1, list.length - 1));
    const ys = spreadLabels(list.map((s) => edge(V(s, p))), gap, inner.y - 4, inner.y + inner.h + 4);
    return new Map(list.map((s, i) => [s, ys[i]]));
  };
  const at0 = multi ? place(firstP) : new Map(), at1 = place(lastP);
  const order = hl ? [...keys.filter((s) => !hl.has(s)), ...keys.filter((s) => hl.has(s))] : [...keys].reverse();
  for (const s of order) {
    const c = colorOf(s), lit = !hl || hl.has(s);
    const ink = lit ? readable(cmap.get(s), theme) : theme.muted;
    const pts = periods.map((p, i) => [i, V(s, p)]).filter(([, v]) => Number.isFinite(v));
    if (!pts.length) continue;
    const parts = [el('path', { d: polyline(pts.map(([i, v]) => [px(i), yS(v)])), fill: 'none', stroke: c, strokeWidth: (theme.marks?.lineWidth ?? 2.25) + (hl && lit ? 0.75 : 0), strokeLinejoin: 'round', strokeLinecap: 'round', 'clip-path': clip ? `url(#${clip})` : null })];
    for (const [i, v] of pts) {
      if (out(v)) continue;
      const prev = pts.find(([j]) => j === 0);
      const d = i && prev ? v - prev[1] : null;
      parts.push(g({ class: 'pa-m', 'data-tip': TT({ [series]: s, [x]: periods[i] }, s, `${when(periods[i])}: ${fmt(v)}`, d === null ? '' : `${T(locale, 'Cambio', 'Change')}: ${signed(fmt)(d)}`) }, [
        el('circle', { cx: px(i), cy: yS(v), r: 9, fill: 'transparent' }),
        el('circle', { cx: px(i), cy: yS(v), r: 4.5, fill: c, stroke: theme.surface, strokeWidth: 1.5 }),
      ]));
    }
    const side = (p, ly, left) => {
      const v = V(s, p), y0 = edge(v), vt = fmt(v);
      const e = left ? xL - 12 : xR + 12;
      if (Math.abs(ly - y0) > 2) parts.push(el('path', { d: `M${(left ? e + 6 : e - 6).toFixed(1)},${y0.toFixed(1)}L${(left ? e + 1 : e - 1).toFixed(1)},${ly.toFixed(1)}`, stroke: c, strokeWidth: 1, opacity: 0.7, fill: 'none' }));
      const bold = { fill: ink, fontSize: fs, fontWeight: lit ? 700 : 500 }, plain = { fill: ink, fontSize: fs, fontWeight: lit ? 500 : 400 };
      const name = short.get(s);
      if (left) {
        parts.push(text(e, ly + 4, vt, { ...bold, textAnchor: 'end' }));
        if (!narrow) parts.push(text(e - valW(p) - 6, ly + 4, name, { ...plain, textAnchor: 'end' }));
      } else parts.push(text(e, ly + 4, name, plain), text(e + measure(name, fs, 500) * 1.04 + 6, ly + 4, vt, bold));
    };
    if (at0.has(s)) side(firstP, at0.get(s), true);
    if (at1.has(s)) side(lastP, at1.get(s), false);
    else if (narrow) loose.push(endName(s, pts[pts.length - 1], px, yS, ink, fs, theme));
    body.push(g({ class: 'pa-bump-s', 'data-color': cmap.get(s) }, parts));
  }

  if (refs.length) body.push(refLinesY(refs, yS, inner, theme, fmt, { avoid: keys.flatMap((s) => periods.map((p, i) => [px(i), yS(V(s, p))])).filter(([, v]) => Number.isFinite(v)) }));
  body.push(...loose);

  const moves = keys.map((s) => [s, V(s, lastP) - V(s, firstP)]).filter(([, d]) => Number.isFinite(d)).sort((a, b) => b[1] - a[1]);
  const up = moves[0], down = moves[moves.length - 1], sg = signed(fmt);
  // Cada extremo se nombra por lo que hizo; si todas suben (o todas bajan), el otro es el que menos cambió.
  const mv = (m, forms) => say(locale, forms, `${m[0]} (${sg(m[1])})`);
  const RISE = [' Mayor alza: {0}.', ' Largest rise: {0}.', ' Maior alta: {0}.', ' Plus forte hausse : {0}.', ' Größter Anstieg: {0}.'], FALL = [' Mayor baja: {0}.', ' Largest fall: {0}.', ' Maior queda: {0}.', ' Plus forte baisse : {0}.', ' Größter Rückgang: {0}.'];
  const LEAST = [' Menor cambio: {0}.', ' Smallest change: {0}.', ' Menor mudança: {0}.', ' Plus petit changement : {0}.', ' Kleinste Änderung: {0}.'];
  const told = !up ? '' : moves.length === 1 ? mv(up, up[1] >= 0 ? RISE : FALL) : down[1] >= 0 ? mv(up, RISE) + mv(down, LEAST) : up[1] <= 0 ? mv(down, FALL) + mv(up, LEAST) : mv(up, RISE) + mv(down, FALL);
  const desc = say(locale, ['Valor de {0 serie|series} de {1} a {2}.', 'Value of {0 series|series} from {1} to {2}.', 'Valor de {0 série|séries} de {1} a {2}.', 'Valeur de {0 série|séries}, de {1} à {2}.', 'Wert von {0 Reihe|Reihen}, {1} bis {2}.'], keys.length, when(firstP), when(lastP)) + told;
  return frame.finish(body, { desc, type: 'bump', defs: clip ? el('clipPath', { id: clip }, el('rect', { x: inner.x - 8, y: inner.y - 2, width: inner.w + 16, height: inner.h + 4 })) : '' });
}
