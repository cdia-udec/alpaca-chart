// Colocación de rótulos compartida: columnas sin choques (líneas, donas, mapas,
// flujos) y nombres junto a puntos (dispersión, regresión).
import { el, g, text, hitsAny } from './svg.js';
import { measure, truncate, wrapBalanced } from './text.js';
import { halo, readable, textOn } from './theme.js';
import { ctx } from './context.js';
import { num, blank } from './data.js';
import { objList, isInside } from './axes.js';
import { finite, mean, median, extent } from './stats.js';
import { makeFormat, smartDecimals } from './format.js';
import { esEn as T } from './i18n.js';

/**
 * Separa rótulos en 1D, en su lugar: `items` ordenados por `y` (lo deseado),
 * al menos `gap` entre vecinos. Empuja hacia abajo; si se pasan de `bottom`,
 * hacia arriba; y si no caben, se quedan desde `top`.
 */
export function dodge1D(items, gap, top, bottom) {
  const n = items.length;
  for (let i = 0; i < n; i++) items[i].y = Math.max(items[i].y, i ? items[i - 1].y + gap : top);
  for (let i = n - 1; i >= 0; i--) {
    const lim = i === n - 1 ? bottom : items[i + 1].y - gap;
    if (items[i].y > lim) items[i].y = lim;
  }
  for (let i = 0; i < n; i++) if (items[i].y < top + i * gap) items[i].y = top + i * gap;
  return items;
}

/**
 * Posiciones de rótulos en una columna: lo más cerca de `want` (ascendente) con
 * al menos `gap` entre vecinos, dentro de [top, bottom]. Con z_i = y_i − i·gap la
 * condición es z no decreciente: regresión isotónica (pool adjacent violators),
 * que minimiza la suma de desplazamientos al cuadrado, y luego el tope común.
 */
export function spreadLabels(want, gap, top, bottom) {
  const n = want.length;
  const blocks = [];
  for (let i = 0; i < n; i++) {
    let b = { s: want[i] - i * gap, c: 1 };
    while (blocks.length && blocks[blocks.length - 1].s / blocks[blocks.length - 1].c > b.s / b.c) {
      const p = blocks.pop();
      b = { s: p.s + b.s, c: p.c + b.c };
    }
    blocks.push(b);
  }
  const z = [];
  for (const b of blocks) for (let k = 0; k < b.c; k++) z.push(b.s / b.c);
  const lo = top, hi = bottom - (n - 1) * gap;
  return z.map((v, i) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v))) + i * gap);
}

/** Marcas chicas a lo largo de una línea de puntos { x, y }, cada ~6 px. */
export function along(ps) {
  const out = [];
  for (let i = 1; i < ps.length; i++) {
    const [a, b] = [ps[i - 1], ps[i]], n = Math.min(200, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6));
    for (let j = 1; j < n; j++) out.push({ x: a.x + ((b.x - a.x) * j) / n, y: a.y + ((b.y - a.y) * j) / n, r: 1.5 });
  }
  return out;
}

/** ¿Cuántas marcas { x, y, r } toca una caja [x0, y0, x1, y1]? Índice por celdas: con miles de puntos no se recorren todos. */
export function markIndex(marks, cell = 48) {
  const grid = new Map();
  const c = (v) => Math.floor(v / cell);
  const each = (x0, y0, x1, y1, fn) => { for (let i = c(x0); i <= c(x1); i++) for (let j = c(y0); j <= c(y1); j++) fn(i + ',' + j); };
  for (const m of marks) each(m.x - m.r, m.y - m.r, m.x + m.r, m.y + m.r, (k) => { const b = grid.get(k); if (b) b.push(m); else grid.set(k, [m]); });
  return ([x0, y0, x1, y1], own) => {
    const seen = new Set();
    each(x0, y0, x1, y1, (k) => {
      for (const m of grid.get(k) || []) if (m !== own && Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(y0 - m.y, 0, m.y - y1)) < m.r) seen.add(m);
    });
    return seen.size;
  };
}

/**
 * Nombres junto a sus puntos ({ x, y, name }): dentro de su burbuja si caben
 * (`fill(p)`: el color de la marca), o a la derecha, a la izquierda, arriba o
 * abajo, donde no tape otra marca (`marks`) ni otro rótulo (`avoid`: cajas ya
 * ocupadas). El que no tiene un lugar así se omite: junto a otro punto
 * nombraría la cosa equivocada. `must(p)`: los pedidos por nombre van igual,
 * en el lugar menos malo. `lines`: trazos que tampoco se tapan, como marcas { x, y, r } en px (`along`). `skip(p)` descarta puntos (fuera del área).
 */
export function placePointLabels(pts, { xS, yS, radius, inner, theme, skip, marks = pts, lines = [], fill, must, avoid = [], weight = 500 }) {
  if (!pts.length) return [];
  const placed = [...avoid], out = [], at = new Map();
  for (const p of marks) at.set(p, { x: xS(p.x), y: yS(p.y), r: radius(p) });
  const hits = markIndex([...at.values(), ...lines].filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y)));
  for (const p of pts) {
    if (!p.name || (skip && skip(p))) continue;
    const w = measure(p.name, 12, weight), own = at.get(p);
    const r = radius(p), x = xS(p.x), y = yS(p.y), X = ctx.textScale;
    const cands = [[x + r + 4, y + 4, 'start'], [x - r - 4, y + 4, 'end'], [x, y - r - 5, 'middle'], [x, y + r + 13 * X, 'middle']];
    // Sobre o bajo el punto, corrido lo justo para no salirse del área.
    for (const c of cands) if (c[2] === 'middle' && r > 0) c[0] = Math.max(inner.x + w / 2, Math.min(inner.x + inner.w - w / 2, x));
    const inside = fill && r >= 9 * X && w + 6 <= 2 * Math.sqrt(r * r - 36 * X * X);
    if (inside) cands.unshift([x, y + 4, 'middle', true]);
    let best = null;
    for (const [lx, ly, anchor, within] of cands) {
      const x0 = anchor === 'start' ? lx : anchor === 'end' ? lx - w : lx - w / 2;
      const box = [x0, ly - 10 * X, x0 + w, ly + 3];
      if (x0 < inner.x || x0 + w > inner.x + inner.w + 1 || box[1] < inner.y - 12 || box[3] > inner.y + inner.h + 2 || hitsAny(box, placed)) continue;
      const n = hits(box, own);
      if (!best || n < best.n) best = { n, box, lx, ly, anchor, within };
      if (!n) break;
    }
    if (!best || (best.n && !(must && must(p)))) continue;
    placed.push(best.box);
    out.push(text(best.lx, best.ly, p.name, { fill: best.within ? textOn(fill(p), theme) : theme.ink, fontSize: 12, fontWeight: weight, textAnchor: best.anchor, ...(best.within ? {} : halo(theme)) }));
  }
  return out;
}

/**
 * El nombre de una fila, centrado en `y`: en dos líneas si no cabe en `maxW` y
 * la fila da el alto (`rowH`); lo que aun así se recorta va entero en el tooltip.
 */
export function rowName(x, y, name, maxW, { size = 12, weight = 400, rowH = Infinity, ...attrs } = {}) {
  const lh = Math.round(size * 1.18 * ctx.textScale);
  const lines = (measure(name, size, weight) > maxW && rowH >= 2 * lh ? wrapBalanced(name, maxW, size, weight, 2) : [name]).map((l) => truncate(l, maxW, size, weight));
  const nodes = lines.map((l, i) => text(x, y + size * 0.36 + (i - (lines.length - 1) / 2) * lh, l, { fontSize: size, fontWeight: weight === 400 ? null : weight, ...attrs })).join('');
  return lines.some((l) => l.endsWith('…')) && !String(name).endsWith('…') ? g({ 'data-tip': name }, nodes) : nodes;
}
/**
 * Nombres recortados a `max` px que se siguen distinguiendo: si dos quedan
 * iguales («Servicio de Salud nú…»), esos se cortan al medio y conservan el
 * final («Servicio de…úmero 12»). Devuelve Map nombre → recorte.
 */
export function shortNames(names, max, size = 12, weight = 400) {
  const cut = new Map(names.map((n) => [n, truncate(n, max, size, weight)]));
  const times = new Map();
  for (const s of cut.values()) times.set(s, (times.get(s) || 0) + 1);
  for (const [n, s] of cut) {
    if (times.get(s) < 2 || s === n) continue;
    const cs = [...n];
    let tail = '';
    while (cs.length && measure(cs[cs.length - 1] + tail, size, weight) <= max * 0.45) tail = cs.pop() + tail;
    cut.set(n, truncate(n, max - measure(tail, size, weight), size, weight) + tail.trimStart());
  }
  return cut;
}
/** Alto de fila que necesitan unos nombres: el pedido, o el de dos líneas si alguno no cabe en `maxW`. */
export const rowFor = (names, maxW, rowH, size = 12, weight = 400) => (names.some((n) => measure(n, size, weight) > maxW) ? Math.max(rowH, 2 * Math.round(size * 1.18 * ctx.textScale) + 6) : rowH);

/**
 * Formateador para una columna o una grilla de cifras: los mismos decimales en
 * todas («0,50 · 1,12», no «0,5 · 1,12»), los que piden la mayor y el rango.
 */
export function evenFormat(format, locale, values) {
  const f = makeFormat(format, locale, values);
  const o = typeof format === 'string' ? { type: format } : format || {};
  const vs = finite(values);
  if (!vs.length || typeof format === 'function' || o.decimals !== undefined || !/^(number|percent)$/.test(f.type)) return f;
  const top = Math.max(...extent(vs).map(Math.abs));
  const k = f.type === 'percent' ? o.scale ?? (top > 1.5 ? 1 : 100) : 1;
  const [lo, hi] = extent(vs), span = (hi - lo) * k;
  let d = Math.min(smartDecimals(top * k), 6);
  if (span > 0) d = Math.min(6, Math.max(Math.min(d, 2), Math.ceil(-Math.log10(span) + 0.3)));
  // Un decimal que nadie usa sobra.
  while (d > 0 && vs.every((v) => { const q = v * k * 10 ** (d - 1); return Math.abs(q - Math.round(q)) < 1e-6; })) d--;
  return makeFormat({ ...o, type: f.type, decimals: d }, locale, values);
}

// ── Marcas del eje y por dentro ────────────────────────────────────────────

/** Cajas de las marcas del eje y escritas dentro del trazado: { w, y0, y1 }. */
export function tickBoxes(ticks, yS, tf, theme) {
  if (ctx.noY) return []; // un panel interior no las escribe
  const size = theme.type?.axis ?? 12, X = ctx.textScale;
  return ticks.map((t) => { const base = Math.round(yS(t)) + 0.5 - 5 * Math.max(1, X * 0.8); return { w: measure(tf(t), size), y0: base - size * 0.75 * X, y1: base + 1 }; });
}
/** ¿Toca una marca que empieza en `x` y va de `y0` a `y1` alguna de esas cajas, con el área desde `left`? */
export const hitsTicks = (boxes, left, x, y0, y1) => boxes.some((b) => x < left + b.w + 1 && y1 > b.y0 && y0 < b.y1);

/** Lo que se corre el comienzo de un trazado para partir pasadas esas marcas (0 si el eje va por fuera). */
export const tickPad = (boxes, theme) => (isInside(theme) && boxes.length ? Math.max(...boxes.map((b) => b.w)) + 6 : 0);

// ── Líneas de referencia y anotaciones ─────────────────────────────────────

/** `refLines: [{ x: "mean" }]`: "mean" y "median" (promedio, mediana) se calculan de los datos de ese eje. */
export function statRefs(refs, { x, y }, locale) {
  const of = (v, vs) => {
    const k = /^(mean|avg|promedio|media|average)$/i.test(v) ? 'mean' : /^(median|mediana)$/i.test(v) ? 'median' : null;
    return k && vs ? { v: k === 'mean' ? mean(finite(vs)) : median(vs), label: k === 'mean' ? T(locale, 'Promedio', 'Mean') : T(locale, 'Mediana', 'Median') } : null;
  };
  return objList(refs).map((r) => {
    const o = { ...r };
    for (const [k, vs] of [['x', x], ['y', y]]) if (typeof r[k] === 'string') { const s = of(r[k], vs); o[k] = s ? s.v : num(r[k]); o.label ??= s?.label; }
    return o;
  });
}

/**
 * Anotaciones sobre un trazado de dos medidas: { x, y, label } es una nota
 * junto a ese punto; sólo `x` (o sólo `y`), una línea que lo cruza; con `to`,
 * un tramo sombreado. `at(q, "x" | "y")` da el valor en su eje; `avoid` son
 * puntos [x, y] que el rótulo no debe tapar y `placed`, cajas ya ocupadas.
 * Devuelve { back, front }: detrás y encima de las marcas.
 */
export function annotate(list, { xS, yS, at = num, inner, theme, avoid = [], placed = [] }) {
  const back = [], front = [];
  const R = inner.x + inner.w, B = inner.y + inner.h;
  const label = (a, cands) => {
    if (!a.label) return;
    const w = measure(a.label, 11.5, 500);
    let best = null;
    for (const [lx, ly, anchor] of cands) {
      const x0 = Math.max(inner.x, Math.min(R - w, anchor === 'end' ? lx - w : anchor === 'middle' ? lx - w / 2 : lx));
      const box = [x0 - 2, ly - 11, x0 + w + 2, ly + 3];
      if (box[1] < inner.y - 6 || box[3] > B + 2) continue;
      let n = hitsAny(box, placed) ? 100 : 0;
      for (const [qx, qy] of avoid) if (qx >= box[0] - 3 && qx <= box[2] + 3 && qy >= box[1] - 3 && qy <= box[3] + 3) n++;
      if (!best || n < best.n) best = { n, box, x0, ly };
      if (!n) break;
    }
    if (!best) return;
    placed.push(best.box);
    front.push(text(best.x0, best.ly, a.label, { fill: a.color ? readable(a.color, theme) : theme.lede, fontSize: 11.5, fontWeight: 500, ...halo(theme) }));
  };
  for (const a of objList(list)) {
    const vx = a.x === undefined ? NaN : xS(at(a.x, 'x')), vy = a.y === undefined ? NaN : yS(at(a.y, 'y'));
    const hasX = Number.isFinite(vx), hasY = Number.isFinite(vy);
    const stroke = a.color || theme.muted;
    if (hasX && hasY) {
      if (vx < inner.x - 1 || vx > R + 1 || vy < inner.y - 1 || vy > B + 1) continue;
      const d = 18;
      front.push(el('circle', { cx: vx, cy: vy, r: 9, fill: 'none', stroke, strokeWidth: 1.25, 'pointer-events': 'none' }));
      label(a, [[vx + 13, vy + 4, 'start'], [vx - 13, vy + 4, 'end'], [vx, vy - 14, 'middle'], [vx, vy + 22, 'middle'], [vx + d, vy - d, 'start'], [vx - d, vy - d, 'end'], [vx + d, vy + d + 6, 'start'], [vx - d, vy + d + 6, 'end']]);
    } else if (hasX || hasY) {
      const v0 = hasX ? vx : vy, lo = hasX ? inner.x : inner.y, hi = hasX ? R : B;
      const ve = blank(a.to) ? v0 : (hasX ? xS : yS)(at(a.to, hasX ? 'x' : 'y'));
      const p0 = Math.max(lo, Math.min(v0, ve)), p1 = Math.min(hi, Math.max(v0, ve));
      if (!(p1 >= p0)) continue;
      if (!blank(a.to)) back.push(el('rect', { class: 'pa-xband', ...(hasX ? { x: p0, y: inner.y, width: p1 - p0, height: inner.h } : { x: inner.x, y: p0, width: inner.w, height: p1 - p0 }), fill: a.color || theme.tint, opacity: a.color ? 0.18 : 0.7 }));
      else { const p = Math.round(p0) + 0.5; back.push(el('line', { ...(hasX ? { x1: p, x2: p, y1: inner.y, y2: B } : { x1: inner.x, x2: R, y1: p, y2: p }), stroke, strokeWidth: 1, opacity: 0.8 })); }
      label(a, hasX ? [0, 1, 2, 3, 4].flatMap((k) => [[p0 + 5, inner.y + 6 + k * 14, 'start'], [p0 - 5, inner.y + 6 + k * 14, 'end']]) : [[R - 4, p0 - 5, 'end'], [R - 4, p0 + 14, 'end'], [inner.x + inner.w / 2, p0 - 5, 'middle'], [inner.x + 44, p0 - 5, 'start']]);
    }
  }
  return { back: back.length ? g({ class: 'pa-annot' }, back) : '', front: front.length ? g({ class: 'pa-annot' }, front) : '' };
}
