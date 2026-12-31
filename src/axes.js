// Ejes recesivos: líneas finas (1px), sólidas, un tono fuera del fondo.
import { el, g, text, linkWrap } from './svg.js';
import { measure, truncate, wrapBalanced } from './text.js';
import { SIZES } from './frame.js';
import { isColor, halo, ramp, signRamp } from './theme.js';
import { binnedScale } from './colorscales.js';
import { ctx } from './context.js';
import { niceDomain, niceStep, linear, log, logDomain, intStep } from './scale.js';
import { finite, extent } from './stats.js';
import { uniq, num, seriesField, fieldKind, blank } from './data.js';

/**
 * Marcas del eje y que llevan rótulo: todas, salvo que en un trazado bajo se
 * encimen; entonces, desde el 0 (o la primera), las que dejan una línea entre sí.
 */
function labeledTicks(ticks, y, size) {
  const lh = size * ctx.textScale * 1.1, pos = ticks.map(y);
  if (ticks.length < 2 || pos.every((p, i) => !i || Math.abs(p - pos[i - 1]) >= lh)) return new Set(ticks);
  const from = Math.max(0, ticks.indexOf(0)), keep = new Set([ticks[from]]);
  for (const dir of [1, -1]) for (let i = from + dir, last = pos[from]; i >= 0 && i < ticks.length; i += dir) if (Math.abs(pos[i] - last) >= lh) { keep.add(ticks[i]); last = pos[i]; }
  return keep;
}

/** Líneas de grilla horizontales con etiquetas a la izquierda. */
export function gridY(ticks, y, area, theme, fmt, { labels = true, baseline = 0 } = {}) {
  const out = [], shown = labeledTicks(ticks, y, SIZES.axis);
  for (const t of ticks) {
    const py = Math.round(y(t)) + 0.5;
    const isBase = t === baseline;
    out.push(el('line', { x1: area.x, x2: area.x + area.w, y1: py, y2: py, stroke: isBase ? theme.baseline ?? theme.axis : theme.grid, ...gridAttrs(theme, isBase) }));
    if (labels && !ctx.noY && shown.has(t)) out.push(text(area.x - 8, py + 4, fmt(t), { fill: theme.muted, fontSize: SIZES.axis, textAnchor: 'end' }));
  }
  return g({ class: 'pa-axis pa-axis-y' }, out);
}

/** Líneas de grilla verticales con etiquetas abajo. */
export function gridX(ticks, x, area, theme, fmt, { labels = true, baseline = 0, lines = true, labelY } = {}) {
  const out = [];
  const items = ticks.map((t) => ({ pos: Math.round(x(t)) + 0.5, label: fmt(t), t }));
  for (const it of items) {
    if (lines) out.push(el('line', { x1: it.pos, x2: it.pos, y1: area.y, y2: area.y + area.h, stroke: it.t === baseline ? theme.baseline ?? theme.axis : theme.grid, ...gridAttrs(theme, it.t === baseline) }));
  }
  // Un eje de valores siempre rotula su última marca: el primer valor redondo
  // sobre el máximo es lo que dice hasta dónde llega la escala.
  // `labelY`: la línea base de los rótulos (sobre el área, con el eje arriba).
  if (labels) out.push(xLabels(items, area, theme, { keepLast: true, ...(labelY !== undefined ? { y: labelY } : {}) }));
  return g({ class: 'pa-axis pa-axis-x' }, out);
}

/**
 * Etiquetas bajo el eje x, raleadas si chocan (nunca rotadas).
 * Un ítem con `full` (el rótulo sin recortar) y `step` (la distancia entre
 * ítems): si se muestra uno de cada k, el rótulo se recorta a lo que mide el
 * hueco de k pasos y no al de uno.
 */
export function xLabels(items, area, theme, { y, size = SIZES.axis, color, keepLast = false, every: everyMin = 1, step, steps } = {}) {
  if (ctx.noX) return '';
  const ly = (y ?? area.y + area.h + 18) + (ctx.textScale - 1) * 10;
  const widths = items.map((it) => measure(it.label, size));
  // `every`: raleo pedido (xTicks: { every }); se ralea más sólo si chocan.
  let every = Math.max(1, Math.floor(everyMin) || 1);
  // Puede sobresalir del área hasta el margen disponible (0 en paneles).
  const ov = Math.min(20, Math.max(0, area.x));
  // A la derecha, hasta el borde del gráfico (no hasta el margen izquierdo).
  const ovR = Number.isFinite(ctx.frameRight) ? Math.min(20, Math.max(0, ctx.frameRight - area.x - area.w)) : ov;
  // Dónde queda de verdad cada rótulo: en los bordes se ancla al inicio o al
  // final y deja de estar centrado en su marca.
  const place = (pos, w) => {
    let anchor = 'middle', px = pos;
    const half = w / 2;
    if (px - half < area.x - ov) { anchor = 'start'; px = Math.max(px - 4, area.x - ov); }
    if (px + half > area.x + area.w + ovR) { anchor = 'end'; px = Math.min(px + 4, area.x + area.w + ovR); }
    return { anchor, px };
  };
  const span = (i, w) => {
    const { anchor, px } = place(items[i].pos, w);
    const x0 = anchor === 'start' ? px : anchor === 'end' ? px - w : px - w / 2;
    return [x0, x0 + w];
  };
  const fits = (k) => {
    let last = -Infinity;
    for (let i = 0; i < items.length; i += k) {
      const left = items[i].pos - widths[i] / 2;
      if (left < last + 10) return false;
      last = items[i].pos + widths[i] / 2;
    }
    // Con los bordes anclados: el primero y el último pueden correrse hacia adentro.
    const shown = [];
    for (let i = 0; i < items.length; i += k) shown.push(i);
    if (shown.length > 1) {
      const [a, b] = [shown[0], shown[1]], [c, d] = [shown[shown.length - 2], shown[shown.length - 1]];
      if (span(b, widths[b])[0] < span(a, widths[a])[1] + 4) return false;
      if (span(d, widths[d])[0] < span(c, widths[c])[1] + 4) return false;
    }
    return true;
  };
  // `steps`: raleos permitidos (meses: 1, 2, 3, 4, 6, 12…), para que un eje de
  // fechas muestre enero y julio, no enero, septiembre y mayo.
  const next = (k) => (steps ? steps.find((v) => v > k) ?? k + 1 : k + 1);
  while (every < items.length && !fits(every)) every = next(every);
  // Eje de valores: un raleo que deje la última marca sin rótulo se cambia por
  // el más fino que la incluya (cada k que divide n − 1).
  const n = items.length;
  if (keepLast && n > 2 && every > 1 && (n - 1) % every !== 0) {
    let k = every;
    while (k < n - 1 && ((n - 1) % k !== 0 || !fits(k))) k++;
    every = k;
  }
  // Uno de cada `every`: el rótulo recortado vuelve a su largo, hasta el hueco.
  const room = step && every > 1 ? every * step - 4 : 0;
  const labels = items.map((it, i) => (room && !(i % every) && it.full !== undefined && it.full !== it.label ? truncate(it.full, Math.max(room, widths[i]), size) : it.label));
  if (room) {
    // Si un rótulo alargado choca con su vecino (en un borde anclado), los dos
    // vuelven al recorte de siempre, que ya se sabe que cabe.
    const lw = labels.map((l, i) => (l === items[i].label ? widths[i] : measure(l, size)));
    for (let i = every; i < items.length; i += every) {
      const p = i - every;
      if (span(i, lw[i])[0] < span(p, lw[p])[1] + 4) { labels[i] = items[i].label; labels[p] = items[p].label; lw[i] = widths[i]; lw[p] = widths[p]; }
    }
  }
  const out = [];
  items.forEach((it, i) => {
    if (i % every) return;
    const label = labels[i];
    const { anchor, px } = place(it.pos, label === it.label ? widths[i] : measure(label, size));
    // `href`: el rótulo enlaza (sólo rutas y http(s); sin href queda igual).
    out.push(linkWrap(it.href, text(px, ly, label, { fill: color || theme.muted, fontSize: size, textAnchor: anchor })));
  });
  return g({}, out);
}

/**
 * Rótulos de categorías nominales: se leen todos, porque entre dos categorías
 * no hay nada que deducir. Si no caben en una línea, van en dos a cuatro; si
 * ni una palabra cabe, girados 45° (90° con muchas). Sólo se ralean cuando ni
 * verticales caben. Lo cortado va entero en el tooltip.
 *
 * `step`: px entre categorías; `every`: raleo pedido (xTicks.every); `top`: el
 * eje va arriba. null si caben en una línea (usa xLabels). Si no, { extra: alto
 * sobre el de una línea, reach(first): px que sobresalen del lado del giro con
 * la primera categoría a `first` px del borde, draw(pos, y, theme, opts) }.
 */
export function catLabels(names, step, { size = SIZES.axis, every = 1, top = false } = {}) {
  if (ctx.noX || !names.length || !(step > 0)) return null;
  const X = ctx.textScale, lh = Math.round(size * X * 1.2), slot = step * every;
  const on = names.map(String).map((n, i) => (i % every ? null : n));
  const wide = on.map((n) => (n === null ? 0 : measure(n, size)));
  if (Math.max(...wide) <= slot - 10) return null;
  const room = Math.min(slot - 8, slot * 0.9 - 2); // la última de una banda tiene 0,45 pasos hasta el borde
  const wordsFit = on.every((n) => n === null || n.split(/\s+/).every((w) => measure(w, size) <= room));
  if (wordsFit) {
    const lines = on.map((n) => (n === null ? [] : wrapBalanced(n, room, size, 400, 4)));
    const cut = lines.map((l) => l.length === 4 && l[3].endsWith('…'));
    if (slot >= 56 || !cut.includes(true)) {
      const n = Math.max(...lines.map((l) => l.length));
      return { extra: (n - 1) * lh, reach: () => 0, draw: (pos, y, theme, { color, href } = {}) => g({ class: 'pa-xlabels' }, lines.map((ls, i) => {
        const y0 = y + (X - 1) * 10 - (top ? (ls.length - 1) * lh : 0);
        const node = ls.map((l, k) => text(pos(i), y0 + k * lh, l, { fill: color || theme.muted, fontSize: size, textAnchor: 'middle' })).join('');
        return linkWrap(href?.(i), cut[i] ? g({ 'data-tip': on[i] }, node) : node);
      })) };
    }
  }
  const angle = slot >= size * X * 1.45 ? 45 : 90;
  const thin = angle === 45 ? 1 : Math.max(1, Math.ceil((size * X * 1.1) / slot));
  const rad = (angle * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const labs = on.map((n, i) => (n === null || (i / every) % thin ? null : truncate(n, 140 * X, size)));
  const ws = labs.map((l) => (l === null ? 0 : measure(l, size)));
  return {
    extra: Math.ceil(Math.max(...ws) * sin + size * X * (cos - 0.4)),
    reach: (first) => Math.max(0, ...ws.map((w, i) => w * cos - first - (top ? names.length - 1 - i : i) * step)),
    draw: (pos, y, theme, { color, href } = {}) => g({ class: 'pa-xlabels' }, labs.map((l, i) => {
      if (l === null) return '';
      const px = +(pos(i) + 0.35 * size * X * sin).toFixed(2), py = +(y - (top ? 0 : 0.55 * size * X) + (angle === 90 && !top ? 2 : 0)).toFixed(2);
      const node = text(px, py, l, { fill: color || theme.muted, fontSize: size, textAnchor: top ? 'start' : 'end', transform: `rotate(${-angle} ${px} ${py})` });
      return linkWrap(href?.(i), l === on[i] ? node : g({ 'data-tip': on[i] }, node));
    })),
  };
}

// Raleos de un eje de fechas: múltiplos que caen en el calendario.
const MONTH_STEPS = [1, 2, 3, 4, 6, 12, 24, 36, 60, 120, 240, 300, 600, 1200];
const YEAR_STEPS = [1, 2, 5, 10, 20, 25, 50, 100];

/**
 * Cada cuántas marcas se puede ralear un eje de fechas cuyas marcas van cada
 * `every` `unit` (meses o años), para que lo que queda caiga en el calendario.
 */
export function calendarSteps(unit, every = 1) {
  const base = unit === 'month' ? MONTH_STEPS : unit === 'year' ? YEAR_STEPS : null;
  if (!base) return undefined;
  const ks = base.filter((v) => v % every === 0).map((v) => v / every);
  return ks.length ? ks : undefined;
}

export const ticksWidth = (ticks, fmt, size = SIZES.axis) => Math.max(0, ...ticks.map((t) => measure(fmt(t), size)));

// ── Eje y "interior": la etiqueta va sobre su línea de grilla, dentro del
// área de trazado. Ahorra el margen izquierdo.
// Uso: margen = yAxisMargin(...); dibuja yGrid(...) antes de las marcas y
// yTickLabels(...) después, para que queden legibles sobre los datos.

export const isInside = (theme, inside) => inside ?? theme.axes?.inside ?? true;

/** Margen izquierdo que necesita el eje y (0 si las etiquetas van dentro). */
export function yAxisMargin(ticks, fmt, theme, inside) {
  return isInside(theme, inside) || ctx.noY ? 0 : ticksWidth(ticks, fmt, theme.type?.axis ?? SIZES.axis) + 10;
}
/** Espacio superior para la etiqueta de la marca más alta. */
export const yAxisTop = (theme, inside) => (isInside(theme, inside) ? 14 * ctx.textScale : 6);

export function yGrid(ticks, y, area, theme, { baseline = 0 } = {}) {
  return g({ class: 'pa-grid' }, ticks.map((t) => {
    const py = Math.round(y(t)) + 0.5;
    return el('line', { x1: area.x, x2: area.x + area.w, y1: py, y2: py, stroke: t === baseline ? theme.baseline ?? theme.axis : theme.grid, ...gridAttrs(theme, t === baseline) });
  }));
}

export function yTickLabels(ticks, y, area, theme, fmt, { inside, unit } = {}) {
  if (ctx.noY) return '';
  const size = theme.type?.axis ?? SIZES.axis;
  const ins = isInside(theme, inside), shown = labeledTicks(ticks, y, size);
  return g({ class: 'pa-axis pa-axis-y' }, ticks.filter((t) => shown.has(t)).map((t, i) => {
    const py = Math.round(y(t)) + 0.5;
    const label = fmt(t) + (unit && i === shown.size - 1 ? ' ' + unit : '');
    return ins
      ? text(area.x, py - 5 * Math.max(1, ctx.textScale * 0.8), label, { fill: theme.muted, fontSize: size, ...halo(theme) })
      : text(area.x - 8, py + 4, label, { fill: theme.muted, fontSize: size, textAnchor: 'end' });
  }));
}

/** Lista de objetos: refLines/annotations pueden llegar como texto, número, null o un solo objeto. */
export const objList = (v) => [].concat(v ?? []).filter((r) => r && typeof r === 'object');

/** Cuánto tapa una caja [x0, y0, x1, y1]: `avoid` son puntos [x, y] o cajas [x0, y0, x1, y1, peso = 1]. */
const covers = (avoid, x0, y0, x1, y1) => {
  let n = 0;
  for (const q of avoid) {
    if (q.length < 4) { if (q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1) n++; } else if (q[0] < x1 && q[2] > x0 && q[1] < y1 && q[3] > y0) n += q[4] ?? 1;
  }
  return n;
};
const refLabel = (r, v, fmt) => (r.showValue === false && r.label ? String(r.label) : r.label ? `${r.label} · ${fmt(v)}` : fmt(v));
const refLine = (r, theme, at) => el('line', { ...at, stroke: r.color || theme.ink, strokeWidth: 1.25, opacity: 0.7 });

/**
 * Líneas de referencia: metas, promedios, umbrales. Sólidas, nunca punteadas.
 * `avoid`: lo que el rótulo no debe tapar (puntos o cajas, ver `covers`);
 * `placed`: cajas de rótulos ya puestos (se le agregan los de esta llamada).
 */
export function refLinesY(refs = [], y, area, theme, fmt, { avoid, placed = [] } = {}) {
  const out = [], todo = [];
  for (const r of objList(refs)) {
    if (r.y == null) continue;
    const py = Math.round(y(r.y)) + 0.5;
    if (!Number.isFinite(py)) continue; // y no numérico ("abc"): no se dibuja
    if (py < area.y - 1 || py > area.y + area.h + 1) continue;
    out.push(refLine(r, theme, { x1: area.x, x2: area.x + area.w, y1: py, y2: py }));
    todo.push({ r, py });
  }
  for (const { r, py } of todo) {
    const lab = refLabel(r, r.y, fmt);
    const w = measure(lab, 11.5, 500);
    // Rótulo sobre la línea, a la derecha; si ahí tapa marcas u otro rótulo,
    // debajo o a la izquierda (pasado el eje y interior).
    const R = area.x + area.w, Lx = area.x + 40;
    // Arriba y abajo de la línea, de derecha a izquierda en pasos de ~1/10 del ancho.
    const cands = [];
    const dx = Math.max(24, (R - w - 8 - Lx) / 10);
    for (let bx = R - w - 8; bx >= Lx - 0.5; bx -= dx) cands.push([bx, py - 17], [bx, py + 2]);
    if (!cands.length) cands.push([R - w - 8, py - 17], [R - w - 8, py + 2]);
    for (let i = cands.length - 1; i >= 0; i--) { const [bx, by] = cands[i]; if (by < area.y - 4 || by + 15 > area.y + area.h + 4 || bx < area.x) cands.splice(i, 1); }
    let best = cands[0] || [R - w - 8, py - 17], bestN = Infinity;
    if (avoid?.length || todo.length > 1 || placed.length) for (const c of cands) {
      // Con aire: un punto pegado al rótulo también estorba.
      let n = avoid?.length ? covers(avoid, c[0] - 9, c[1] - 5, c[0] + w + 17, c[1] + 20) : 0;
      n += 1000 * covers(placed, c[0] - 2, c[1], c[0] + w + 10, c[1] + 15);
      for (const o of todo) if (o.py !== py && o.py > c[1] && o.py < c[1] + 15) n += 2;
      if (n < bestN) { bestN = n; best = c; }
      if (!n) break;
    }
    placed.push([best[0], best[1], best[0] + w + 8, best[1] + 15]);
    out.push(el('rect', { x: best[0], y: best[1], width: w + 8, height: 15, rx: 3, fill: theme.surface, opacity: 0.9 }));
    const atRight = best[0] === R - w - 8;
    out.push(text(atRight ? R - 4 : best[0] + 4, best[1] + 11, lab, { fill: theme.ink, fontSize: 11.5, fontWeight: 500, textAnchor: atRight ? 'end' : undefined }));
  }
  return g({ class: 'pa-refs' }, out);
}

/** Como refLinesY, en vertical: rótulo arriba, a la derecha de la línea; si choca o se sale, a la izquierda o más abajo. */
export function refLinesX(refs = [], x, area, theme, fmt, { avoid, placed = [] } = {}) {
  const out = [], todo = [];
  for (const r of objList(refs)) {
    if (r.x === undefined || r.y !== undefined) continue;
    const px = Math.round(x(r.x)) + 0.5;
    if (!Number.isFinite(px) || px < area.x - 1 || px > area.x + area.w + 1) continue;
    out.push(refLine(r, theme, { x1: px, x2: px, y1: area.y, y2: area.y + area.h }));
    todo.push({ r, px });
  }
  for (const { r, px } of todo) {
    const lab = refLabel(r, r.x, fmt);
    const w = measure(lab, 11.5, 500);
    const sides = [px + 1, px - w - 9].filter((bx) => bx >= area.x - 1 && bx + w + 8 <= area.x + area.w + 1);
    if (!sides.length) sides.push(Math.max(area.x, Math.min(px + 1, area.x + area.w - w - 8)));
    let best = [sides[0], area.y], bestN = Infinity;
    for (let by = area.y; bestN && by + 15 <= area.y + Math.max(15, area.h - 15); by += 17) for (const bx of sides) {
      let n = avoid?.length ? covers(avoid, bx - 2, by - 2, bx + w + 10, by + 17) : 0;
      n += 1000 * covers(placed, bx, by, bx + w + 8, by + 15);
      for (const o of todo) if (o.px !== px && o.px > bx && o.px < bx + w + 8) n += 2;
      if (n < bestN) { bestN = n; best = [bx, by]; }
      if (!n) break;
    }
    placed.push([best[0], best[1], best[0] + w + 8, best[1] + 15]);
    out.push(el('rect', { x: best[0], y: best[1], width: w + 8, height: 15, rx: 3, fill: theme.surface, opacity: 0.9 }));
    out.push(text(best[0] + 4, best[1] + 11, lab, { fill: theme.ink, fontSize: 11.5, fontWeight: 500 }));
  }
  return g({ class: 'pa-refs' }, out);
}

/**
 * Rótulos sobre el trazado, cada uno sobre su `x`, en tantas filas como hagan
 * falta para que no choquen. Pone `tx` (centro, sin salirse de [x0, x1]) y
 * `row` en cada ítem ({ x, w }) y devuelve cuántas filas son.
 */
export function stripRows(items, x0, x1, gap = 10) {
  const ends = [];
  for (const it of [...items].sort((a, b) => a.x - b.x)) {
    it.tx = Math.max(x0 + it.w / 2, Math.min(it.x, x1 - it.w / 2));
    let row = ends.findIndex((e) => it.tx - it.w / 2 >= e + gap);
    if (row < 0) row = ends.length;
    ends[row] = it.tx + it.w / 2;
    it.row = row;
  }
  return ends.length;
}

/**
 * Esquina más despejada para una nota (R², n…): cuenta los puntos (y la recta
 * de ajuste, si se pasa muestreada) que caen bajo cada esquina candidata.
 * Devuelve { x, y, anchor } listo para un <text>.
 */
export function quietCorner(points, inner, w, h = 14, pad = 8) {
  const m = 10;
  const cands = [
    { k: 'tr', x0: inner.x + inner.w - pad - w, y0: inner.y + 2, tx: inner.x + inner.w - pad, ty: inner.y + 2 + h - 3, anchor: 'end' },
    { k: 'br', x0: inner.x + inner.w - pad - w, y0: inner.y + inner.h - h - 4, tx: inner.x + inner.w - pad, ty: inner.y + inner.h - 7, anchor: 'end' },
    // A la izquierda se deja libre la columna de etiquetas interiores del eje y.
    { k: 'tl', x0: inner.x + pad + 34, y0: inner.y + 2, tx: inner.x + pad + 34, ty: inner.y + 2 + h - 3, anchor: 'start' },
    { k: 'bl', x0: inner.x + pad + 34, y0: inner.y + inner.h - h - 4, tx: inner.x + pad + 34, ty: inner.y + inner.h - 7, anchor: 'start' },
  ];
  let best = cands[0], bestN = Infinity;
  for (const c of cands) {
    let n = 0;
    for (const [px, py] of points) if (px >= c.x0 - m && px <= c.x0 + w + m && py >= c.y0 - m && py <= c.y0 + h + m) n++;
    if (n < bestN) { bestN = n; best = c; }
  }
  return { x: best.tx, y: best.ty, anchor: best.anchor, n: bestN };
}

/** Línea base inferior del área `inner` (eje x de un gráfico con ejes propios). */
export const xBaseline = (inner, theme) => el('line', { x1: inner.x, x2: inner.x + inner.w, y1: inner.y + inner.h + 0.5, y2: inner.y + inner.h + 0.5, stroke: theme.baseline ?? theme.axis, strokeWidth: baseWidth(theme) });

/** Grosor de la línea base del tema (theme.axis { width }). */
export const baseWidth = (theme) => (Number.isFinite(+theme.axisStyle?.width) ? +theme.axisStyle.width : 1);

/** Trazo de grilla y base según el tema (theme.grid { dash, width }, theme.axis { width }). */
function gridAttrs(theme, base = false) {
  const st = base ? theme.axisStyle : theme.gridStyle;
  const w = st && Number.isFinite(+st.width) ? +st.width : 1;
  const dash = !base && st && st.dash && /^[\d.\s,]+$/.test(String(st.dash)) ? String(st.dash) : null;
  return { strokeWidth: w, strokeDasharray: dash, shapeRendering: dash ? null : 'crispEdges' };
}

// ── Eje de categorías con grupos (xGroup / yGroup) ──────────────────────────
// Categorías consecutivas que comparten grupo llevan una banda junto al eje con
// el nombre del grupo, en tinte alterno, y una línea fina entre grupos. No se
// reordena nada: un grupo partido en dos tramos son dos bandas.

/** Tramos [{ group, from, to }] de categorías consecutivas con el mismo grupo. */
export function groupRuns(cats, data, catField, groupField) {
  const of = new Map();
  for (const r of data) {
    const c = String(r[catField]);
    if (!of.has(c)) of.set(c, r[groupField] === null || r[groupField] === undefined ? '' : String(r[groupField]));
  }
  const runs = [];
  cats.forEach((c, i) => {
    const name = of.get(String(c)) ?? '';
    const last = runs[runs.length - 1];
    if (last && last.group === name) last.to = i;
    else runs.push({ group: name, from: i, to: i });
  });
  return runs;
}

/** Alto (o ancho mínimo) de la banda de grupos. */
export const GROUP_BAND = 22;

/** Ancho de la banda vertical de grupos (yGroup). */
export function groupBandWidth(runs, maxW, size = 11.5) {
  return Math.min(maxW, Math.max(GROUP_BAND, ...runs.map((r) => measure(r.group, size, 500) + 16)));
}

/**
 * Banda de grupos bajo un eje horizontal. `pos(i)` → [x0, x1] de la categoría i;
 * `y` es el borde superior de la banda; la línea entre grupos sube hasta `top`.
 */
export function groupBandX(runs, pos, y, theme, top, size = 11.5, colors, stripe = true) {
  const out = [];
  runs.forEach((r, k) => {
    const a = pos(r.from)[0], b = pos(r.to)[1];
    // `colors[grupo]`: una franja de su color en el borde que mira a la grilla, en vez del tinte alterno.
    // `stripe: false`: la franja va en otra parte (heatmap `groupStripe: 'labels'`); la banda queda sin tinte.
    const c = colors && isColor(colors[r.group]) ? colors[r.group] : null;
    if (c) { if (stripe) out.push(el('rect', { x: a, y, width: Math.max(0, b - a), height: 3, fill: c })); }
    else if (k % 2 === 0) out.push(el('rect', { x: a, y, width: Math.max(0, b - a), height: GROUP_BAND - 4, rx: 3, fill: theme.tint }));
    if (k > 0) out.push(el('line', { x1: a - 1, x2: a - 1, y1: top, y2: y + GROUP_BAND - 4, stroke: theme.axis, strokeWidth: 1, shapeRendering: 'crispEdges' }));
    if (r.group && b - a >= 24) {
      const t = truncate(r.group, b - a - 6, size, 500);
      const node = text((a + b) / 2, y + 13 + (c && stripe ? 2 : 0) + (ctx.textScale - 1) * 4, t, { fill: theme.lede, fontSize: size, fontWeight: 500, textAnchor: 'middle' });
      // Un nombre recortado se lee entero en el tooltip.
      out.push(t === r.group ? node : g({ 'data-tip': r.group }, node));
    } else if (r.group) out.push(el('rect', { x: a, y, width: Math.max(0, b - a), height: GROUP_BAND - 4, fill: 'transparent', 'data-tip': r.group }));
  });
  return g({ class: 'pa-groups pa-groups-x' }, out);
}

/**
 * Banda de grupos a la izquierda de un eje vertical. `pos(i)` → [y0, y1];
 * `x`, `w` = posición y ancho de la banda; la línea entre grupos llega a `right`.
 */
export function groupBandY(runs, pos, x, w, theme, right, size = 11.5, colors, stripe = true) {
  const out = [];
  runs.forEach((r, k) => {
    const a = pos(r.from)[0], b = pos(r.to)[1];
    const c = colors && isColor(colors[r.group]) ? colors[r.group] : null;
    if (c) { if (stripe) out.push(el('rect', { x, y: a, width: 3, height: Math.max(0, b - a), fill: c })); }
    else if (k % 2 === 0) out.push(el('rect', { x, y: a, width: Math.max(0, w - 6), height: Math.max(0, b - a), rx: 3, fill: theme.tint }));
    if (k > 0) out.push(el('line', { x1: x, x2: right, y1: a - 1, y2: a - 1, stroke: theme.axis, strokeWidth: 1, shapeRendering: 'crispEdges' }));
    if (r.group && b - a >= 12) {
      const t = truncate(r.group, w - 14, size, 500);
      const node = text(x + 6, (a + b) / 2 + 4, t, { fill: theme.lede, fontSize: size, fontWeight: 500 });
      out.push(t === r.group ? node : g({ 'data-tip': r.group }, node));
    } else if (r.group) out.push(el('rect', { x, y: a, width: Math.max(0, w - 6), height: Math.max(0, b - a), fill: 'transparent', 'data-tip': r.group }));
  });
  return g({ class: 'pa-groups pa-groups-y' }, out);
}

// ── Ejes numéricos de las gráficas estadísticas (dist, regplot, corr, scatter) ──

/** Campo de grupo: `hue` (seaborn), `series` o `color` (si no es un hex). */
export function hueField(spec) {
  return seriesField(spec) || null;
}

/** Agrupa valores numéricos de `field` por grupo. Devuelve [{ key, values }]. */
export function groupValues(data, field, hue) {
  const keys = hue ? uniq(data.map((r) => String(r[hue]))) : [''];
  const m = new Map(keys.map((k) => [k, []]));
  for (const r of data) {
    const v = num(r[field]);
    if (!Number.isFinite(v)) continue;
    m.get(hue ? String(r[hue]) : '').push(v);
  }
  return keys.map((k) => ({ key: k, values: m.get(k) })).filter((gr) => gr.values.length);
}

/**
 * Dominio de un eje numérico (lineal o log), con override `[min, max]`.
 * Devuelve { min, max, step, isLog, ticks, scale(r0, r1) }.
 */
export function axisDomain(values, { domain, type, count = 5, zero = false, nice = true, integer = false, minTicks = 3 } = {}) {
  const fin = finite(values);
  if (type === 'log') {
    const pos = fin.filter((v) => v > 0);
    const [a, b] = extent(pos);
    let d = domain ? { min: domain[0], max: domain[1] } : logDomain(a, b);
    // En proporciones: el 1-2-5 de cada lado puede dejar un tercio del eje sin datos.
    const used = b > a ? Math.log(b / a) / Math.log(d.max / d.min) : 1;
    if (!domain && b > a && (nice === 'tight' || (nice === 'snug' && used < 0.75))) { const p = (b / a) ** 0.04; d = { min: a / p, max: b * p }; }
    const ticks = log(d.min, d.max, 0, 1).ticks();
    return { min: d.min, max: d.max, step: null, isLog: true, ticks, scale: (r0, r1) => log(d.min, d.max, r0, r1) };
  }
  let [lo, hi] = fin.length ? extent(fin) : [0, 1];
  if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  let d;
  if (domain) {
    const step = niceStep(domain[1] - domain[0], count);
    d = { min: domain[0], max: domain[1], step };
  } else if (nice === 'tight') {
    // Ajustado a los datos (+4%): aprovecha el espacio en dispersión y regresión.
    const span = hi - lo || Math.abs(hi) || 1;
    const a = zero && lo >= 0 ? Math.max(0, lo - span * 0.04) : lo - span * 0.04;
    d = { min: a, max: hi + span * 0.04, step: niceStep(span * 1.08, count) };
  } else if (!nice) {
    d = { min: lo, max: hi === lo ? lo + 1 : hi, step: niceStep((hi === lo ? 1 : hi - lo), count) };
  } else if (nice === 'snug' && hi > lo) {
    // Si redondear deja más de un cuarto del eje vacío, un paso más fino (hasta el
    // doble de marcas): el dominio sigue partiendo y terminando en una marca.
    const used = (q) => (hi - lo) / (q.max - q.min);
    d = niceDomain(lo, hi, count, { integer });
    for (let c = count + 1; used(d) < 0.75 && c <= 2 * count; c++) {
      const q = niceDomain(lo, hi, c, { integer }), m = q.step / 10 ** Math.floor(Math.log10(q.step));
      if (Math.abs(m - 2.5) > 1e-9 && (q.max - q.min) / q.step <= 2 * count + 1 && used(q) > used(d)) d = q;
    }
  } else d = niceDomain(lo, hi, count, { integer });
  const tidy = (step) => {
    // Sin pasos de 2,5: con decimales redondeados se leen mal (2,5 → "3").
    const mag = 10 ** Math.floor(Math.log10(step));
    if (Math.abs(step / mag - 2.5) < 1e-9) step = 2 * mag;
    return integer ? intStep(step) : step; // conteos: paso entero (nunca marcas en 0,5)
  };
  const at = linear(d.min, d.max, 0, 1).ticks;
  d.step = tidy(d.step);
  let ticks = at(d.step);
  // Con una o dos marcas no se lee una escala: paso más fino hasta tener `minTicks`.
  for (let c = count + 1; count >= minTicks && ticks.length < minTicks && c <= count + 6; c++) {
    const step = tidy(niceStep(d.max - d.min, c));
    if (step < d.step) { d.step = step; ticks = at(step); }
  }
  return { min: d.min, max: d.max, step: d.step, isLog: false, ticks, scale: (r0, r1) => linear(d.min, d.max, r0, r1) };
}

/** Marcas log: el formato de los datos, o cada marca con sus decimales si así dos dirían lo mismo o una diría 0 (como en line.js). */
const logTickFmt = (fmt, ticks) => {
  const labs = ticks.map(fmt);
  return new Set(labs).size === labs.length && !ticks.some((t, i) => t && !/[1-9]/.test(labs[i])) ? fmt : (v) => fmt.tick(v, v)(v);
};

/** Formateador de marcas para un eje (lineal o log). */
export const tickFmt = (fmt, ax) => (ax.isLog ? logTickFmt(fmt, ax.ticks) : fmt.tick(ax.step, ax.ticks));

/**
 * Eje de color de una magnitud en celdas (hexbin, calendario): { color(v), legend }.
 * Clases si `colorScale` trae cortes; divergente con `midpoint`/`diverging`, o sola
 * si los valores cruzan el 0 (`auto`) y nadie pidió otra rampa; si no, secuencial.
 * `gamma` < 1 reparte los tonos cuando casi todo es bajo: la leyenda sigue siendo
 * lineal en los valores, lo que se curva es el degradado.
 */
export function colorAxis(spec, theme, [vmin, vmax], { fmt, title, gamma = 1, auto = false }) {
  const bins = binnedScale(spec);
  if (bins) return { color: bins.color, legend: [{ type: 'steps', colors: bins.colors, labels: bins.breaks.map((b) => fmt(b)), title }] };
  const crosses = auto && vmin < 0 && vmax > 0 && spec.diverging !== false && spec.ramp === undefined && spec.colorScale === undefined;
  const mid = spec.midpoint ?? (spec.diverging || crosses ? 0 : undefined);
  const dev = mid !== undefined ? Math.max(vmax - mid, mid - vmin) : 0;
  const [lo, hi] = mid !== undefined ? [mid - dev, mid + dev] : [vmin, vmax];
  const stops = mid !== undefined ? signRamp(theme) : theme.sequential.slice(1);
  const k = mid !== undefined ? 1 : gamma;
  const at = (t) => ramp(stops, k === 1 ? t : t ** k);
  // Un solo valor no hace una escala: tono medio y sin leyenda.
  if (!(hi > lo)) return { color: () => ramp(stops, mid !== undefined ? 0.5 : 0.6), legend: [] };
  return {
    color: (v) => at(Math.max(0, Math.min(1, (v - lo) / (hi - lo)))),
    legend: [{ type: 'ramp', stops: k === 1 ? stops : Array.from({ length: 17 }, (_, i) => at(i / 16)), min: fmt(lo), max: fmt(hi), domain: [lo, hi], format: fmt, title }],
  };
}

/**
 * ¿El `hue` de una dispersión es una medida? Con más valores que colores, un
 * número (o un año) no nombra series: va en una rampa. `kind`, si ya se sabe.
 */
export function rampHue(spec, data, kind) {
  const f = seriesField(spec);
  if (!f || !/^(scatter|bubble)$/.test(spec.type) || typeof spec.connect === 'string' || spec.connect === true || Object.keys(spec.colors ?? {}).length) return false;
  if (!/^(number|year)$/.test(kind ?? fieldKind(data.slice(0, 400), f))) return false;
  const seen = new Set();
  for (const r of data) { if (!blank(r[f])) seen.add(String(r[f])); if (seen.size > 8) return true; }
  return false;
}

/** ¿Cae el punto (cx, cy) dentro del área de trazado (con 1 px de holgura)? Con xDomain/yDomain, lo de fuera no se dibuja. */
export const inPlot = (cx, cy, inner) => cx >= inner.x - 1 && cx <= inner.x + inner.w + 1 && cy >= inner.y - 1 && cy <= inner.y + inner.h + 1;

/** Alto que piden los títulos de los ejes sobre y bajo el trazado (18 px cada uno; un título '' o false no lo pide) con sus marcas. */
const titled = (v) => v !== '' && v !== false;
export const titlePads = (spec, theme, inside) => [(titled(spec.yLabel) ? 18 * Math.max(1, ctx.textScale) : 0) + yAxisTop(theme, inside), titled(spec.xLabel) ? 44 : 26];

/** Títulos de eje horizontales: y arriba a la izquierda, x abajo a la derecha. */
export function axisTitles(body, theme, area, inner, { x, y }) {
  const size = theme.type?.axis ?? 11.5;
  if (y && !ctx.noY) body.push(text(area.x, area.y + 10, y, { fill: theme.lede, fontSize: size + 0.5, fontWeight: 500 }));
  if (x && !ctx.noX) body.push(text(inner.x + inner.w, inner.y + inner.h + 22 + 16 * ctx.textScale, x, { fill: theme.lede, fontSize: size + 0.5, fontWeight: 500, textAnchor: 'end' }));
}
