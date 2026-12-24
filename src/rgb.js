// Lectura de colores, sin dependencias (la usan theme, colorscales y palette).

/**
 * [r, g, b] de un color hex (#abc, #aabbcc, #aabbccdd) o rgb()/rgba(). Todo
 * cálculo de color pasa por aquí: un `rgb(…)` que llega como hex roto da negro,
 * y un texto negro sobre una barra oscura es un rótulo que no se lee.
 */
const RGB_FN = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i;
export const NAMED = {
  black: '#000000', white: '#ffffff', gray: '#808080', grey: '#808080', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9', darkgrey: '#a9a9a9', silver: '#c0c0c0',
  red: '#ff0000', darkred: '#8b0000', crimson: '#dc143c', tomato: '#ff6347', salmon: '#fa8072', pink: '#ffc0cb', maroon: '#800000',
  orange: '#ffa500', darkorange: '#ff8c00', gold: '#ffd700', yellow: '#ffff00', khaki: '#f0e68c', beige: '#f5f5dc', ivory: '#fffff0', wheat: '#f5deb3', brown: '#a52a2a',
  green: '#008000', darkgreen: '#006400', lime: '#00ff00', limegreen: '#32cd32', olive: '#808000', seagreen: '#2e8b57', forestgreen: '#228b22', teal: '#008080',
  cyan: '#00ffff', aqua: '#00ffff', turquoise: '#40e0d0', lightblue: '#add8e6', skyblue: '#87ceeb', steelblue: '#4682b4', blue: '#0000ff', darkblue: '#00008b', navy: '#000080', royalblue: '#4169e1', cornflowerblue: '#6495ed', dodgerblue: '#1e90ff',
  purple: '#800080', indigo: '#4b0082', violet: '#ee82ee', magenta: '#ff00ff', fuchsia: '#ff00ff', orchid: '#da70d6', lavender: '#e6e6fa', plum: '#dda0dd',
};
const HSL_FN = /^hsla?\(\s*([+-]?[\d.]+)(?:deg)?[,\s]+([\d.]+)%?[,\s]+([\d.]+)%?/i;
export function parseRgb(color) {
  const c = String(color ?? '').trim();
  const name = c.toLowerCase();
  if (Object.hasOwn(NAMED, name)) return parseRgb(NAMED[name]);
  const q = HSL_FN.exec(c);
  if (q) {
    const h = ((+q[1] % 360) + 360) % 360, s = Math.min(1, q[2] / 100), l = Math.min(1, q[3] / 100);
    return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
  }
  const m = RGB_FN.exec(c);
  if (m) return [+m[1], +m[2], +m[3]].map((v) => Math.max(0, Math.min(255, Math.round(v))));
  let h = c.replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map((x) => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
}

// Colores válidos: hex, rgb()/hsl() y nombres CSS. Cualquier otra cosa se
// descarta: los colores viajan a atributos, CSS y tooltips (sin inyección).
const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgba?|hsla?)\([\d\s.,%/+-]+\)|[a-z]{3,20}|transparent|none)$/i;
export const isColor = (c) => typeof c === 'string' && COLOR_RE.test(c.trim());

/** ¿Es un hex de 3 o 6 dígitos (#abc, #aabbcc)? */
export const isHex = (c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c ?? ''));

/** ¿Es un `rgb(r, g, b)` / `rgba(…)` que parseRgb sabe leer? */
export const isRgbFn = (c) => RGB_FN.test(String(c ?? '').trim());

/** ¿Un color que se puede mezclar y medir (hex o rgb())? */
export const isMixable = (c) => isHex(String(c ?? '').trim()) || isRgbFn(c);

// Colores como aparecen en un SVG terminado: hex, rgb()/rgba(), hsl()/hsla()
// (las pieles los reemplazan; las huellas de los ids los ignoran).
export const COLOR_TOKEN = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g;
/** Lo mismo, y un `var(--x, respaldo)` entero como un solo color. */
export const COLOR_OR_VAR = new RegExp(`var\\(\\s*--[\\w-]+\\s*,\\s*(?:${COLOR_TOKEN.source})\\s*\\)|${COLOR_TOKEN.source}`, 'g');

/** Hash FNV-1a de 32 bits en base 36: corto y estable (clases e ids). */
export function fnv(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

// ── Matemática de color compartida (theme, palette, colorscales) ───────────
/** Canal sRGB 0–255 → lineal 0–1. */
export const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Canal lineal 0–1 → sRGB 0–255 (codificación gamma). */
export const gam = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055);

/** Acota a [0, 1]; lo no finito va a 0. */
export const unit = (t) => Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));

/** [r, g, b] 0–255 → '#RRGGBB' (redondeado y acotado). */
export function rgbToHex([r, g, b]) {
  const f = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return ('#' + f(r) + f(g) + f(b)).toUpperCase();
}

/** Luminancia relativa WCAG. */
export function luminance(color) {
  const [r, g, b] = parseRgb(color).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razón de contraste WCAG entre dos colores. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** RGB lineal → OKLab. */
export function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Color (hex, rgb()…) → OKLab. */
export const toOklab = (c) => oklab(parseRgb(c).map(lin));

/** OKLab → '#RRGGBB' (fuera de gama, acotado). */
export function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return rgbToHex([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam));
}

/**
 * El mismo tono y croma, con la luminosidad justa para llegar a `min`:1 de
 * contraste contra `surface` (aclara sobre fondo oscuro, oscurece sobre claro).
 * Un color que ya cumple vuelve tal cual.
 */
export function liftContrast(color, surface, min = 3) {
  // Los paneles de una figura preguntan lo mismo una y otra vez.
  const key = `${color}|${surface}|${min}`;
  let c = LIFTED.get(key);
  if (c === undefined) {
    if (LIFTED.size >= 500) LIFTED.clear();
    LIFTED.set(key, (c = lifted(color, surface, min)));
  }
  return c;
}
const LIFTED = new Map();
function lifted(color, surface, min) {
  if (contrast(color, surface) >= min) return color;
  const [L, a, b] = toOklab(color);
  const up = luminance(surface) < 0.18;
  let c = color;
  for (let l = L; l >= 0 && l <= 1 && contrast(c, surface) < min; l += up ? 0.005 : -0.005) c = fromOklab([l, a, b]);
  return c;
}
