// `aspect`: el SVG entero (título, leyenda y fuente incluidos) con una
// proporción fija, para una lámina (16:9, 4:3), un post (1:1, 4:5) o una
// historia / reel (9:16). El ancho por defecto depende del formato y el alto
// sale de la proporción; el área de trazado llena lo que queda.
//
// Los formatos verticales (4:5, 9:16) se leen en un teléfono: texto más
// grande, leyenda arriba y barras horizontales cuando hay muchas categorías.
//
// Si el gráfico no pudo respetar el alto (un contenido que no cabe), el SVG
// se encuadra igual en la proporción pedida: el dibujo queda centrado, a
// escala, con fondo alrededor (nunca se deforma ni se corta).

/** Nombres de formato → proporción ancho / alto. */
export const ASPECTS = {
  '16:9': 16 / 9, wide: 16 / 9, slide: 16 / 9, widescreen: 16 / 9,
  '4:3': 4 / 3, standard: 4 / 3,
  '1:1': 1, square: 1, cuadrado: 1,
  '4:5': 4 / 5, feed: 4 / 5, post: 4 / 5, portrait: 4 / 5,
  '9:16': 9 / 16, reel: 9 / 16, story: 9 / 16, stories: 9 / 16, historia: 9 / 16, vertical: 9 / 16,
};

/** Tipos que se miden por su contenido (filas, celdas, miniaturas): ignoran `aspect`. */
export const NO_ASPECT = new Set(['table', 'kpi', 'spark', 'rail']);

/** Proporción ancho / alto de `aspect` (nombre, "W:H", "WxH", "W/H" o número), o null. */
export function parseAspect(v) {
  if (v === undefined || v === null || v === false || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? clampRatio(v) : null;
  const s = String(v).trim().toLowerCase();
  if (ASPECTS[s]) return ASPECTS[s];
  const m = /^(\d+(?:\.\d+)?)\s*[:x×/]\s*(\d+(?:\.\d+)?)$/.exec(s);
  if (m && +m[1] > 0 && +m[2] > 0) return clampRatio(+m[1] / +m[2]);
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? clampRatio(n) : null;
}

// Una proporción de 1000:1 no es un gráfico: se acota a 1:4 – 4:1.
const clampRatio = (r) => Math.max(0.25, Math.min(4, r));

/** Ancho por defecto de cada formato: 16:9 → 960, 4:3 → 800, 1:1 → 720, 4:5 → 640, 9:16 → 540. */
export function aspectWidth(r) {
  return r >= 1.6 ? 960 : r >= 1.2 ? 800 : r >= 0.9 ? 720 : r >= 0.7 ? 640 : 540;
}

/** Formato vertical (post 4:5, reel 9:16): se lee en un teléfono. */
export const isVertical = (r) => r < 0.9;

/**
 * Fija `width` y `height` del spec según `aspect` y deja `_aspect` con el
 * tamaño pedido (para encuadrar después). Con `width` y `height` a la vez,
 * mandan ellos y `aspect` se ignora (lint avisa).
 */
export function applyAspect(s) {
  const r = parseAspect(s.aspect);
  if (!r || NO_ASPECT.has(s.type)) return s;
  const hasW = +s.width > 0, hasH = +s.height > 0;
  if (hasW && hasH) return s;
  const W = Math.round(hasW ? +s.width : hasH ? +s.height * r : aspectWidth(r));
  const H = Math.round(hasH ? +s.height : W / r);
  const vertical = isVertical(r);
  const out = { ...s, width: W, height: H, _aspect: { ratio: r, width: W, height: H, vertical } };
  // Teléfono: texto más grande (si nadie fijó `textScale`) y la leyenda arriba
  // (una columna lateral le roba el ancho que no hay).
  if (vertical) {
    if (s.textScale === undefined && s.fontScale === undefined && s.labelScale === undefined) out.textScale = r < 0.7 ? 1.3 : 1.2;
    // El aluvial tiene su versión para teléfono: el tiempo hacia abajo.
    if (s.type === 'alluvial' && s.orientation === undefined) out.orientation = 'vertical';
    const lp = typeof s.legend === 'string' ? s.legend : s.legend && typeof s.legend === 'object' ? s.legend.position : s.legendPosition;
    if (/^(left|right|izquierda|derecha)$/i.test(String(lp || ''))) {
      out.legend = typeof s.legend === 'object' && s.legend ? { ...s.legend, position: 'top' } : 'top';
      if (s.legendPosition !== undefined) out.legendPosition = 'top';
    }
  }
  return out;
}

/**
 * Encuadra un SVG terminado en W × H exactos. Si el dibujo salió más alto o
 * más bajo que lo pedido, el viewBox se agranda alrededor (centrado) y el
 * fondo lo cubre: la proporción es exacta y nada queda fuera.
 */
export function fitAspect(svg, W, H) {
  if (typeof svg !== 'string') return svg;
  const head = /^<svg\b[^>]*>/.exec(svg);
  if (!head) return svg;
  const vb = /\sviewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(head[0]);
  if (!vb) return svg;
  const w = +vb[3], h = +vb[4];
  if (Math.abs(w - W) < 0.5 && Math.abs(h - H) < 0.5) return svg;
  // Escala que cabe en W × H y caja nueva (en unidades del dibujo) centrada.
  // Una diferencia de redondeo (un par de px) se completa abajo, sin escalar.
  const nudge = Math.abs(w - W) < 2 && Math.abs(h - H) < 2;
  const k = nudge ? 1 : Math.min(W / w, H / h);
  const bw = W / k, bh = H / k;
  const bx = nudge ? 0 : -(bw - w) / 2, by = nudge ? 0 : -(bh - h) / 2;
  const f = (v) => +v.toFixed(2);
  const root = head[0]
    .replace(/\sviewBox="[^"]*"/, ` viewBox="${f(bx)} ${f(by)} ${f(bw)} ${f(bh)}"`)
    .replace(/\swidth="[\d.]+"/, ` width="${W}"`)
    .replace(/\sheight="[\d.]+"/, ` height="${H}"`);
  let rest = svg.slice(head[0].length);
  // El rectángulo de fondo cubre la caja nueva.
  rest = rest.replace(new RegExp(`<rect width="${vb[3]}" height="${vb[4]}" fill="`), `<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(bh)}" fill="`);
  return root + rest;
}

/**
 * Marcas de eje con `aspect`: un formato alto no pide 12 marcas en el eje y
 * (se leen de lejos o en un teléfono); como mucho 6, o 7 en uno ancho.
 */
export const aspectTicks = (spec, n) => (spec && spec._aspect ? Math.max(3, Math.min(n, spec._aspect.vertical ? 6 : 7)) : n);
