// Colocación de rótulos compartida: columnas sin choques (líneas, donas, mapas,
// flujos) y nombres junto a puntos (dispersión, regresión).
import { text, hitsAny } from './svg.js';
import { measure } from './text.js';
import { halo } from './theme.js';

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

/**
 * Nombres junto a sus puntos ({ x, y, name }): a la derecha, o a la izquierda
 * si se salen del área; el que choca con uno ya puesto se omite.
 * `radius(p)` es el radio del punto; `skip(p)` descarta puntos (fuera del área).
 */
export function placePointLabels(pts, { xS, yS, radius, inner, theme, skip }) {
  const placed = [];
  const out = [];
  for (const p of pts) {
    if (!p.name || (skip && skip(p))) continue;
    const w = measure(p.name, 12, 500);
    const r = radius(p);
    let lx = xS(p.x) + r + 4, anchor = 'start';
    const ly = yS(p.y) + 4;
    if (lx + w > inner.x + inner.w) { lx = xS(p.x) - r - 4; anchor = 'end'; }
    const box = anchor === 'start' ? [lx, ly - 11, lx + w, ly + 3] : [lx - w, ly - 11, lx, ly + 3];
    if (hitsAny(box, placed)) continue;
    placed.push(box);
    out.push(text(lx, ly, p.name, { fill: theme.ink, fontSize: 12, fontWeight: 500, textAnchor: anchor, ...halo(theme) }));
  }
  return out;
}
