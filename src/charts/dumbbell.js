// Dumbbell (pesas): dos o más valores de una misma fila, unidos por una línea.
//
// Una fila por categoría (`x`), un punto por serie (`series`) sobre un eje de
// valores horizontal, y una línea del menor al mayor: se lee a la vez el nivel
// de cada fila y la distancia entre sus series (hombres y mujeres, antes y
// después). Cada punta lleva su cifra —la menor a la izquierda, la mayor a la
// derecha— y `diff` escribe al final la diferencia entre la última serie y la
// primera, con signo.
//
// Las filas van en el orden de los datos (los años siguen siendo años);
// `sort: "desc" | "asc"` ordena por el mayor valor de la fila y `"gap"` por
// la distancia entre sus puntas. Una fila sin ningún valor dice `missingLabel`
// («sin dato»), nunca cero; con un solo valor va su punto sin línea.
import { tipper } from '../tooltip.js';
import { el, g, text } from '../svg.js';
import { measure, wrapBalanced } from '../text.js';
import { rowName, rowFor, statRefs } from '../labels.js';
import { makeFormat, signed } from '../format.js';
import { seriesColors, readable, halo } from '../theme.js';
import { niceDomain, linear } from '../scale.js';
import { ensureData, requireField, uniq, num, inferXY, PlotError, highlightSet, push, seriesField } from '../data.js';
import { createFrame } from '../frame.js';
import { xLabels, refLinesX } from '../axes.js';
import { esEn as T, say } from '../i18n.js';
import { listText } from '../meta.js';
import { extent } from '../stats.js';

const F = Number.isFinite;

export function dumbbell(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const inf = inferXY(spec, data);
  const x = spec.x ?? inf.x;
  const y = (Array.isArray(spec.y) ? spec.y[0] : spec.y) ?? spec.value ?? inf.y;
  const series = seriesField(spec);
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  if (!series) throw new PlotError(T(locale, 'Un dumbbell necesita `series`: los dos (o más) valores que se unen en cada fila.', 'A dumbbell needs `series`: the two (or more) values joined in each row.'), 'series: "sex"');
  requireField(data, series, 'series');

  // Valores por (fila, serie). Una fila repetida se suma (como `bar`).
  const keys = uniq(data.map((r) => String(r[series])));
  let cats = uniq(data.map((r) => String(r[x])));
  const val = new Map();
  for (const r of data) {
    const v = num(r[y]);
    if (!F(v)) continue;
    const k = String(r[x]) + '\u0000' + String(r[series]);
    val.set(k, (val.get(k) ?? 0) + v);
  }
  const V = (c, s) => val.get(c + '\u0000' + s);
  const valsOf = (c) => keys.map((s) => V(c, s)).filter(F);
  // Lo de cada fila, una vez (no dentro del comparador del orden).
  const rowsBy = new Map();
  for (const r of data) push(rowsBy, String(r[x]), r);
  const ext = new Map(cats.map((c) => { const vs = valsOf(c); const [lo, hi] = vs.length ? extent(vs) : [NaN, -Infinity]; return [c, { hi, gap: vs.length > 1 ? hi - lo : -Infinity }]; }));
  const hiOf = (c) => ext.get(c).hi;
  const gapOf = (c) => ext.get(c).gap;
  // Desempate por el orden de los datos: misma entrada, mismo dibujo.
  const pos = new Map(cats.map((c, i) => [c, i]));
  if (spec.sort === 'desc') cats = [...cats].sort((a, b) => hiOf(b) - hiOf(a) || pos.get(a) - pos.get(b));
  else if (spec.sort === 'asc') cats = [...cats].sort((a, b) => !Number.isFinite(hiOf(a)) - !Number.isFinite(hiOf(b)) || hiOf(a) - hiOf(b) || pos.get(a) - pos.get(b));
  else if (spec.sort === 'gap') cats = [...cats].sort((a, b) => gapOf(b) - gapOf(a) || pos.get(a) - pos.get(b));
  else if (spec.sort === 'alpha') cats = [...cats].sort((a, b) => a.localeCompare(b, locale));

  const all = [...val.values()];
  if (!all.length) throw new PlotError(T(locale, `"${y}" no tiene valores para dibujar.`, `"${y}" has no values to plot.`), T(locale, 'Revisa el nombre del campo.', 'Check the field name.'));
  const fmt = makeFormat(spec.format, locale, all);
  const { cmap } = seriesColors({ spec, theme, keys, thin: true });
  const hl = highlightSet(spec);
  const on = (c) => !hl || hl.has(c);
  const missing = spec.missingLabel ?? T(locale, 'sin dato', 'no data');

  // La diferencia: la última serie menos la primera, con signo.
  const first = keys[0], last = keys[keys.length - 1];
  const diffOn = !!spec.diff && keys.length > 1;
  const diffOf = (c) => { const a = V(c, first), b = V(c, last); return F(a) && F(b) ? b - a : null; };
  const sgn = signed(fmt);
  const diffHead = typeof spec.diff === 'string' ? spec.diff : null;

  // Marco.
  const legend = keys.length > 1 ? keys.map((k) => ({ label: k, color: cmap.get(k), shape: 'circle' })) : [];
  const frame = createFrame(spec, theme, { height: 120 + cats.length * 30 });
  const narrow = frame.width < 520;
  const area = frame.layout(legend);
  const fs = narrow ? 11.5 : 12;
  const vfs = narrow ? 11 : 11.5;
  const showLabels = spec.labels !== false;
  // La columna de nombres cede más ancho sólo si en dos líneas alguno se cortaría.
  const base = area.w * (narrow ? 0.26 : 0.24), cuts = cats.some((c) => wrapBalanced(c, base, fs, 500, 2).some((l) => l.endsWith('…')));
  const catW = Math.min(cuts ? area.w * 0.36 : base, cats.reduce((w, c) => Math.max(w, measure(c, fs, 500)), 0)) + 12;
  const labW = showLabels ? all.reduce((w, v) => Math.max(w, measure(fmt(v), vfs, 600)), 0) + 8 : 4;
  //: el encabezado va en su propia línea, sobre las filas: no ensancha la columna
  const diffW = diffOn ? Math.max(0, ...cats.map((c) => (diffOf(c) === null ? 0 : measure(sgn(diffOf(c)), vfs, 600)))) + 14 : 0;
  const r = Number.isFinite(+spec.dotRadius) && +spec.dotRadius > 0 ? +spec.dotRadius : narrow ? 5 : 6;
  const head = diffHead ? 16 : 0;
  const axisH = 24;
  const inner = { x: area.x + catW + labW + r, y: area.y + head + 4, w: 0, h: 0 };
  inner.w = Math.max(40, area.w - catW - 2 * labW - 2 * r - diffW);
  const rowH = spec.height === undefined ? rowFor(cats, catW - 12, narrow ? 28 : 30, fs, 500) : Math.max(2 * r + 4, (area.h - head - 4 - axisH) / Math.max(1, cats.length));
  inner.h = rowH * cats.length;
  frame.fit(inner.y + inner.h + axisH);
  if (spec._measure) return frame.outline();

  // Escala: `xDomain`, o la de los datos (con cero si `zero: true`).
  const refs = statRefs(spec.refLines, { x: all }, locale).map((q) => ({ ...q, x: q.x ?? q.value }));
  let [d0, d1] = extent(all.concat(refs.map((q) => q.x).filter(F)));
  if (spec.zero === true) { d0 = Math.min(0, d0); d1 = Math.max(0, d1); }
  const fixed = Array.isArray(spec.xDomain) && spec.xDomain.length === 2 && spec.xDomain.every((v) => F(num(v))) ? spec.xDomain.map(num) : null;
  const nd = niceDomain(fixed ? fixed[0] : d0, fixed ? fixed[1] : d1, Math.max(4, Math.round(inner.w / (narrow ? 45 : 80))));
  const lo = fixed ? fixed[0] : nd.min, hi = fixed ? fixed[1] : nd.max;
  const sx = linear(lo, hi, inner.x, inner.x + inner.w);
  const px = (v) => sx(Math.max(lo, Math.min(hi, v)));

  const body = [];
  // Rejilla y eje.
  //: con un dominio fijo las marcas caen en múltiplos del paso dentro de él
  const tks = sx.ticks(nd.step);
  //: las marcas: `xFormat` si viene; si `format` es una función (pensada para
  //: las cifras), las marcas llevan sólo los decimales que piden ellas
  const tf = spec.xFormat !== undefined && spec.xFormat !== null ? makeFormat(spec.xFormat, locale, tks)
    : typeof spec.format === 'function' ? makeFormat(undefined, locale, tks)
    : fmt.tick ? fmt.tick(nd.step, tks) : fmt;
  for (const t of tks) {
    const gx = Math.round(sx(t)) + 0.5;
    body.push(el('line', { x1: gx, x2: gx, y1: inner.y - 2, y2: inner.y + inner.h, stroke: theme.grid, strokeWidth: 1, shapeRendering: 'crispEdges' }));
  }
  body.push(xLabels(tks.map((t) => ({ pos: sx(t), label: tf(t) })), inner, theme, { y: inner.y + inner.h + 16 }));
  if (diffHead) body.push(text(area.x + area.w, area.y + 11, diffHead, { fill: theme.muted, fontSize: 10.5, fontWeight: 500, textAnchor: 'end' }));

  // Detrás de las filas: la línea no tacha una cifra.
  if (refs.length) body.push(refLinesX(refs, sx, inner, theme, fmt, { avoid: cats.flatMap((c, i) => valsOf(c).map((v) => [px(v) - 2 * r, inner.y + rowH * i + 4, px(v) + 2 * r, inner.y + rowH * (i + 1) - 4])), placed: [] }));

  // Filas.
  const TT = tipper(spec, data, locale);
  const lineW = Math.max(2, Math.round(r * 0.6));
  cats.forEach((c, i) => {
    const cy = inner.y + rowH * (i + 0.5);
    const lit = on(c);
    const ink = lit ? theme.ink : theme.muted;
    const parts = [];
    const pts = keys.map((s) => ({ s, v: V(c, s) })).filter((p) => F(p.v));
    const rowsOfC = rowsBy.get(c) || [];
    const summary = [
      ...pts.map((p) => `${p.s}: ${fmt(p.v)}`),
      diffOn && diffOf(c) !== null ? `${diffHead ?? T(locale, 'Diferencia', 'Difference')}: ${sgn(diffOf(c))}` : '',
    ];
    // La fila entera es una marca (su resumen); cada punto, la suya encima.
    parts.push(el('rect', { x: area.x, y: cy - rowH / 2, width: area.w, height: rowH, fill: 'transparent', class: 'pa-db-hit', 'data-tip': pts.length ? TT(rowsOfC, c, ...summary) : TT(rowsOfC, c, missing) }));
    parts.push(rowName(area.x + catW - 10, cy, c, catW - 12, { size: fs, weight: 500, rowH, fill: ink, textAnchor: 'end' }));
    if (!pts.length) {
      parts.push(text(inner.x, cy + vfs * 0.36, missing, { fill: theme.muted, fontSize: vfs, fontStyle: 'italic' }));
      body.push(g({ class: 'pa-db-row', 'data-key': c }, parts));
      return;
    }
    const vs = pts.map((p) => p.v);
    const [vMin, vMax] = extent(vs);
    if (pts.length > 1) {
      parts.push(el('line', { x1: px(vMin), x2: px(vMax), y1: cy, y2: cy, stroke: lit ? theme.axis : theme.grid, strokeWidth: lineW, strokeLinecap: 'round' }));
    }
    for (const p of pts) {
      const col = lit ? cmap.get(p.s) : theme.dim;
      const t = TT(rowsOfC.filter((d) => String(d[series]) === p.s), `${c} · ${p.s}`, fmt(p.v));
      parts.push(g({ class: 'pa-m', 'data-tip': t, 'data-color': cmap.get(p.s) }, [
        el('circle', { cx: px(p.v), cy, r: r + 3, fill: 'transparent' }),
        el('circle', { cx: px(p.v), cy, r, fill: col, stroke: theme.surface, strokeWidth: 1.5 }),
      ]));
    }
    if (showLabels) {
      const lowP = pts.find((p) => p.v === vMin), highP = pts.findLast((p) => p.v === vMax);
      const lab = (p, x0, anchor) => text(x0, cy + vfs * 0.36, fmt(p.v), { fill: lit ? readable(cmap.get(p.s), theme) : theme.muted, fontSize: vfs, fontWeight: 600, textAnchor: anchor, ...(refs.length ? halo(theme) : {}) });
      if (pts.length > 1 && vMin !== vMax) parts.push(lab(lowP, px(vMin) - r - 5, 'end'));
      parts.push(lab(highP, px(vMax) + r + 5, 'start'));
    }
    if (diffOn && diffOf(c) !== null) {
      parts.push(text(area.x + area.w, cy + vfs * 0.36, sgn(diffOf(c)), { fill: lit ? theme.ink : theme.muted, fontSize: vfs, fontWeight: 600, textAnchor: 'end' }));
    }
    body.push(g({ class: 'pa-db-row', 'data-key': c }, parts));
  });

  // Descripción.
  const withGap = cats.filter((c) => valsOf(c).length > 1);
  const big = [...withGap].sort((a, b) => gapOf(b) - gapOf(a) || pos.get(a) - pos.get(b))[0];
  const what = say(locale, ['Gráfico de pesas de {0 fila|filas}: compara {1}.', 'Dumbbell chart of {0 row|rows} comparing {1}.', 'Gráfico de halteres de {0 linha|linhas}: compara {1}.', 'Graphique en haltères, {0 ligne|lignes} : compare {1}.', 'Hantel-Diagramm mit {0 Zeile|Zeilen}: vergleicht {1}.'], cats.length, listText(keys, 6, locale));
  // La brecha con sus dos extremos: «6,2» sola no dice cuál es mayor.
  const ends = big ? ` (${keys.filter((k) => F(V(big, k))).slice(0, 6).map((k) => `${k} ${fmt(V(big, k))}`).join(', ')})` : '';
  const desc = what + (big ? say(locale, [' Mayor distancia: {0}, {1}{2}.', ' Widest gap: {0}, {1}{2}.', ' Maior distância: {0}, {1}{2}.', ' Plus grand écart : {0}, {1}{2}.', ' Größter Abstand: {0}, {1}{2}.'], big, fmt(gapOf(big)), ends) : '');
  return frame.finish(body, { desc, type: 'dumbbell' });
}
