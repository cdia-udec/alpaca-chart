// Las dos barras de geometría propia: el embudo (`mark: "funnel"`) y el
// marimekko (`stack: "marimekko"`). Reciben el modelo que ya preparó bar.js.
import { el, g, text, barPath } from '../svg.js';
import { tipper } from '../tooltip.js';
import { measure, truncate, wrapBalanced } from '../text.js';
import { makeFormat, pct } from '../format.js';
import { linear } from '../scale.js';
import { colorMap, textOn, halo } from '../theme.js';
import { highlightSet, colorLiteral } from '../data.js';
import { gridY, catLabels, ticksWidth } from '../axes.js';
import { createFrame, SIZES } from '../frame.js';
import { ctx } from '../context.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName } from '../meta.js';
import { sum } from '../stats.js';

/** ¿La leyenda quedó en una columna, al costado del trazado? */
export const sideLegend = (frame) => frame.legendPosition === 'left' || frame.legendPosition === 'right';

/**
 * Embudo: una barra recta y centrada por etapa (el largo se compara; un
 * trapecio, no), en el orden dado, con el porcentaje de la primera etapa y el
 * de la anterior. Un tinte une cada etapa con la que sigue.
 */
export function funnel(spec, theme, m) {
  const locale = spec.locale || 'es', X = ctx.textScale;
  const rows = m.cats.map((c) => ({ c, v: m.isMissing(c, 0) ? NaN : Math.max(0, m.values.get(c)[0]) }));
  const fmt = makeFormat(spec.format, locale, rows.map((r) => r.v)), P = (v) => (Number.isFinite(v) ? pct(v * 100, locale) : '—');
  const P0 = makeFormat({ type: 'percent', scale: 100 }, locale), short = (v) => (!Number.isFinite(v) ? '—' : makeFormat({ type: 'percent', scale: 100, decimals: v < 0.1 && v > 0 ? 1 : 0 }, locale)(v));
  const hl = highlightSet(spec), TT = tipper(spec, m.data, locale);
  const frame = createFrame(spec, theme, { plot: 440 });
  let area = frame.layout([]);
  const heads = [T(locale, 'del inicio', 'of first'), T(locale, 'del anterior', 'of previous')];
  const showPct = spec.labels !== false && rows.length > 1;
  const colW = showPct ? heads.map((h) => Math.max(measure(h, 11), measure('100%', SIZES.label, 600)) + 14) : [0, 0];
  const LS = 12.5, lh = LS * X * 1.2;
  // Angosto: el nombre va sobre su barra, y las barras se quedan con el ancho.
  const above = area.w < 480;
  const nameW = above ? 0 : Math.min(Math.max(...rows.map((r) => measure(r.c, LS, hl ? 600 : 400))) + 1, area.w * 0.3);
  const names = rows.map((r) => (above ? [r.c] : wrapBalanced(r.c, nameW, LS, 400, 2)));
  const headH = showPct ? 20 * X : 0;
  const step = Math.max((above ? 56 : 50) * X, Math.max(...names.map((n) => n.length)) * lh + 14);
  const top0 = area.y;
  area = frame.fit(top0 + headH + rows.length * step + 4, area);
  // Con un alto dado (`height`, `aspect`), las etapas lo llenan.
  const st = Math.max(18, (area.h - headH - 4) / rows.length), nameH = above ? 19 * X : 0, barH = Math.min((st - nameH) * (above ? 0.86 : 0.72), 64 * X);
  const gapW = above ? 0 : 14, bx = area.x + nameW + gapW, bw = Math.max(40, area.w - nameW - gapW - colW[0] - colW[1] - (showPct ? 6 : 0));
  const max = Math.max(0, ...rows.map((r) => r.v || 0)) || 1, first = rows[0]?.v;
  const width = (v) => (v > 0 ? Math.max(2, (v / max) * bw) : 0);
  const y0 = area.y + headH, yOf = (i) => y0 + i * st + nameH + (above ? 0 : (st - barH) / 2);
  const colX = [area.x + area.w - colW[1], area.x + area.w], body = [];
  if (showPct) heads.forEach((h, k) => body.push(text(colX[k], area.y + 11 * X, h, { fill: theme.muted, fontSize: 11, textAnchor: 'end' })));
  const one = colorLiteral(spec) ?? theme.categorical[0];
  rows.forEach((r, i) => {
    const strong = !hl || hl.has(r.c), w = width(r.v), y = yOf(i), my = y + barH / 2;
    const fill = strong ? spec.colors?.[r.c] ?? one : theme.dim;
    const ofFirst = first ? r.v / first : NaN, ofPrev = i ? (rows[i - 1].v ? r.v / rows[i - 1].v : NaN) : NaN;
    const lab = m.isMissing(r.c, 0) ? spec.missingLabel ?? T(locale, 'sin dato', 'no data') : fmt(r.v);
    const fits = measure(lab, SIZES.label, 600) + 12 < w, ink = strong ? theme.ink : theme.muted;
    // En lana, los que no pasaron de la etapa anterior, con su cifra si cabe.
    const pw = i && Number.isFinite(rows[i - 1].v) ? width(rows[i - 1].v) : 0;
    const lost = i && rows[i - 1].v > r.v ? `−${fmt(rows[i - 1].v - r.v)}` : '';
    const lostLab = lost && spec.labels !== false && measure(lost, SIZES.label) + 16 + (fits ? 0 : 6 + measure(lab, SIZES.label, 600)) < pw - w ? lost : '';
    const parts = [
      el('rect', { x: area.x, y: y0 + i * st, width: area.w, height: st, fill: 'transparent' }),
      ...(above ? [text(bx, y - 6 * X, truncate(r.c, bw, LS), { fill: ink, fontSize: LS, fontWeight: hl && strong ? 600 : 400 })] : names[i].map((l, k) => text(bx - 14, my + 4.5 + (k - (names[i].length - 1) / 2) * lh, l, { fill: ink, fontSize: LS, fontWeight: hl && strong ? 600 : 400, textAnchor: 'end' }))),
      pw > w ? el('rect', { x: bx, y, width: +pw.toFixed(2), height: barH, rx: theme.marks?.barRadius ?? 3, fill: theme.tint2 }) : '',
      w ? el('rect', { x: bx, y, width: +w.toFixed(2), height: barH, rx: Math.min(theme.marks?.barRadius ?? 3, w / 2), fill }) : '',
      lostLab ? text(bx + pw - 8, my + 4.5, lostLab, { fill: theme.lede, fontSize: SIZES.label, textAnchor: 'end' }) : '',
      spec.labels === false ? '' : fits ? text(bx + 8, my + 4.5, lab, { fill: textOn(fill, theme), fontSize: SIZES.label, fontWeight: 600 })
        : text(bx + w + 6, my + 4.5, lab, { fill: ink, fontSize: SIZES.label, fontWeight: 600 }),
    ];
    if (showPct) {
      parts.push(text(colX[0], my + 4.5, short(ofFirst), { fill: ink, fontSize: SIZES.label, fontWeight: strong ? 600 : 400, textAnchor: 'end' }));
      if (i) parts.push(text(colX[1], my + 4.5, short(ofPrev), { fill: strong ? theme.lede : theme.muted, fontSize: SIZES.label, textAnchor: 'end' }));
    }
    body.push(g({ class: 'pa-m', 'data-tip': TT({ [m.x]: r.c }, r.c, lab, i && Number.isFinite(ofFirst) ? T(locale, `${P0(ofFirst)} de ${rows[0].c}`, `${P0(ofFirst)} of ${rows[0].c}`) : '', i > 1 && Number.isFinite(ofPrev) ? T(locale, `${P0(ofPrev)} de ${rows[i - 1].c}`, `${P0(ofPrev)} of ${rows[i - 1].c}`) : '') }, parts));
  });
  const last = rows.findLast((r) => Number.isFinite(r.v));
  return frame.finish(body, { type: 'bar', desc: !last || !Number.isFinite(rows[0].v) ? '' : say(locale, [
    'Embudo de {0 etapa|etapas}: de {1} ({2}) a {3} ({4}), {5} del inicio.', 'Funnel with {0 step|steps}: from {1} ({2}) to {3} ({4}), {5} of the first step.', 'Funil de {0 etapa|etapas}: de {1} ({2}) a {3} ({4}), {5} do início.',
    'Entonnoir, {0 étape|étapes} : de {1} ({2}) à {3} ({4}), {5} du début.', 'Trichter mit {0 Stufe|Stufen}: von {1} ({2}) bis {3} ({4}), {5} der ersten Stufe.',
  ], rows.length, rows[0].c, fmt(rows[0].v), last.c, fmt(last.v), P(last.v / first)) });
}

/**
 * Marimekko: el ancho de cada columna es el total de la categoría y el alto de
 * cada parte, su porcentaje; así el área de cada rectángulo es su valor.
 */
export function marimekko(spec, theme, m) {
  const locale = spec.locale || 'es', X = ctx.textScale, K = m.seriesKeys;
  const cols = m.cats.map((c) => { const vs = m.values.get(c).map((v) => Math.max(0, v)); return { c, vs, t: sum(vs) }; }).filter((q) => q.t > 0);
  const grand = sum(cols.map((q) => q.t)) || 1;
  const fmt = makeFormat(spec.format, locale, cols.flatMap((q) => [...q.vs, q.t]));
  const P0 = makeFormat({ type: 'percent', scale: 100, decimals: 0 }, locale), P1 = makeFormat({ type: 'percent', scale: 100 }, locale);
  const hl = highlightSet(spec), hlS = hl && K.some((k) => hl.has(k)), cmap = colorMap(K, theme, spec.colors);
  const dim = (c, k) => !!hl && (hlS ? !hl.has(k) : !hl.has(c));
  const TT = tipper(spec, m.data, locale);
  const frame = createFrame(spec, theme, { plot: 440 });
  const legend = K.map((k) => ({ label: k, color: hlS && !hl.has(k) ? theme.dim : cmap.get(k), shape: 'square' }));
  // Al costado, de arriba a abajo como las partes.
  const area = frame.layout(sideLegend(frame) ? legend.reverse() : legend);
  const ticks = [0, 0.25, 0.5, 0.75, 1], SG = Number.isFinite(+spec.stackGap) && spec.stackGap !== null && +spec.stackGap >= 0 ? +spec.stackGap : 2;
  let leftM = spec.axis === false ? 0 : ticksWidth(ticks, P0) + 10;
  const showLabels = spec.labels !== false, headH = showLabels ? 20 * X : 6;
  const lay = () => { let x = area.x + leftM; const W = area.w - leftM - SG * (cols.length - 1); for (const q of cols) { q.x = x; q.w = (q.t / grand) * W; x += q.w + SG; } };
  lay();
  // El nombre va bajo su columna, en hasta tres líneas; si una sola no puede con el suyo, todos giran.
  const wraps = () => cols.map((q) => { const ls = wrapBalanced(q.c, q.w - 4, 12, 400, 3); return ls.every((l) => measure(l, 12) <= q.w - 2 && !l.endsWith('…')) ? ls : null; });
  let ls = wraps(), turned = null, shift = null;
  // Un nombre más ancho que su columna puede asomarse sobre la vecina si no toca el nombre de al lado.
  if (ls.includes(null)) {
    const full = ls.map((l, i) => l ?? [cols[i].c]), half = full.map((l) => Math.max(...l.map((t) => measure(t, 12))) / 2);
    const at = cols.map((q, i) => Math.max(area.x + half[i], Math.min(area.x + area.w - half[i], q.x + q.w / 2)));
    if (at.every((x, i) => !i || x - half[i] >= at[i - 1] + half[i - 1] + 8)) { ls = full; shift = at; }
  }
  if (ls.includes(null)) {
    const longest = Math.max(...cols.map((q) => measure(q.c, 12)));
    turned = catLabels(cols.map((q) => q.c), Math.min(18 * X, longest), { size: 12 });
    const lean = turned ? Math.max(0, ...cols.map((q) => Math.min(measure(q.c, 12), 140 * X) * Math.SQRT1_2 - (q.x + q.w / 2 - area.x))) : 0;
    if (lean > 0) { leftM += lean; lay(); }
  }
  const lh = Math.round(14.4 * X);
  const botH = 26 * X + (turned ? turned.extra : (Math.max(1, ...ls.map((l) => l?.length ?? 1)) - 1) * lh);
  const inner = { x: area.x + leftM, y: area.y + headH, w: area.w - leftM, h: area.h - headH - botH };
  const yS = linear(0, 1, inner.y + inner.h, inner.y), body = [];
  if (spec.axis !== false) body.push(gridY(ticks, yS, inner, theme, P0));
  // Girados, dos nombres de columnas muy finas se tocarían: el segundo queda en el tooltip de su columna.
  let lastX = -Infinity;
  for (const q of cols) {
    const cx = q.x + q.w / 2, strong = !hl || hlS || hl.has(q.c), parts = [el('rect', { x: q.x, y: inner.y, width: q.w, height: inner.h, fill: 'transparent' })];
    let from = 0;
    const lastI = q.vs.findLastIndex((v) => v > 0);
    q.vs.forEach((v, i) => {
      if (!v) return;
      const share = v / q.t, yb = yS(from) - (from ? SG : 0), yt = yS((from += share)), h = Math.max(0, yb - yt);
      const fill = dim(q.c, K[i]) ? theme.dim : cmap.get(K[i]), lab = P0(share);
      parts.push(g({ class: 'pa-m', 'data-tip': TT({ [m.x]: q.c, [m.series]: K[i] }, q.c, `${K[i]}: ${fmt(v)} (${P1(share)})`, T(locale, `${P1(v / grand)} del total`, `${P1(v / grand)} of the total`)) }, [
        el('path', { d: barPath(q.x, yt, q.w, h, 'up', i === lastI ? theme.marks?.barRadius ?? 3 : 0), fill }),
        showLabels && h >= 17 * X && measure(lab, 11, 600) + 6 < q.w ? text(cx, yt + h / 2 + 4, lab, { fill: textOn(fill, theme), fontSize: 11, fontWeight: 600, textAnchor: 'middle' }) : '',
      ]));
    });
    // Sobre la columna, su total (su ancho): la cifra, o su parte del todo si la cifra no cabe.
    const head = [fmt(q.t), P0(q.t / grand)].find((t) => measure(t, SIZES.label, 600) + 2 <= q.w);
    if (showLabels && head) parts.push(text(cx, inner.y - 7, head, { fill: strong ? theme.ink : theme.muted, fontSize: SIZES.label, fontWeight: strong ? 600 : 400, textAnchor: 'middle' }));
    const fill = hl && strong && !hlS ? theme.ink : theme.lede;
    if (turned) {
      if (cx - lastX >= 17 * X) { parts.push(turnedName(q.c, cx, inner.y + inner.h + 11, fill, X)); lastX = cx; }
    } else (ls[cols.indexOf(q)] || [truncate(q.c, q.w, 12)]).forEach((l, i) => parts.push(text(shift ? shift[cols.indexOf(q)] : cx, inner.y + inner.h + 18 + i * lh, l, { fill, fontSize: 12, textAnchor: 'middle' })));
    body.push(g({ 'data-tip': TT({ [m.x]: q.c }, q.c, `Total: ${fmt(q.t)} (${P1(q.t / grand)})`, ...q.vs.map((v, i) => `${K[i]}: ${P1(v / q.t)}`)) }, parts));
  }
  const by = [...cols].sort((a, b) => b.t - a.t), big = by[0], shares = K.map((_, i) => sum(cols.map((q) => q.vs[i]))), k = shares.indexOf(Math.max(...shares));
  return frame.finish(body, { type: 'bar', desc: !big ? '' : say(locale, [
    'Marimekko de {0}: ancho por total y alto por parte, en {1 categoría|categorías}. Mayor: {2} ({3} del total). {4} es la parte más grande ({5}).',
    'Marimekko of {0}: width by total and height by share, across {1 category|categories}. Largest: {2} ({3} of the total). {4} is the largest part ({5}).',
    'Marimekko de {0}: largura pelo total e altura pela parte, em {1 categoria|categorias}. Maior: {2} ({3} do total). {4} é a maior parte ({5}).',
    'Marimekko : {0}, largeur selon le total et hauteur selon la part, {1 catégorie|catégories}. Maximum : {2} ({3} du total). {4} est la plus grande part ({5}).',
    'Marimekko: {0}, Breite nach Summe und Höhe nach Anteil, {1 Kategorie|Kategorien}. Größte: {2} ({3} der Summe). {4} ist der größte Teil ({5}).',
  ], fieldName(spec.yLabel, m.y === '__value' ? '' : m.y, locale) || T(locale, 'valores', 'values'), cols.length, big.c, P1(big.t / grand), K[k], P1(shares[k] / grand)) });
}

const turnedName = (c, cx, y, fill, X) => {
  const x = +(cx + 3 * X).toFixed(2), t = truncate(c, 140 * X, 12);
  return text(x, y, t, { fill, fontSize: 12, textAnchor: 'end', transform: `rotate(-45 ${x} ${y})` });
};
