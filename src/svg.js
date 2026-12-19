// Constructor mínimo de SVG como texto (funciona en Node y en el navegador).

import { ctx } from './context.js';
import { fnv } from './rgb.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
// Además de escapar, quita los caracteres que XML 1.0 prohíbe (controles y
// sustitutos sueltos): un solo \x00 en un dato invalida todo el SVG.
const BAD_XML = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
// La mayoría de los valores (colores, números, nombres) no tienen nada que escapar:
// una sola prueba sin captura evita las dos sustituciones.
const NEEDS_ESC = /[&<>"'\x00-\x08\x0B\x0C\x0E-\x1F\uD800-\uDFFF\uFFFE\uFFFF]/;
export const esc = (s) => {
  const str = String(s ?? '');
  return NEEDS_ESC.test(str) ? str.replace(BAD_XML, '').replace(/[&<>"']/g, (c) => ESC[c]) : str;
};

const UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/** Inverso de `esc` en una sola pasada (`&amp;lt;` vuelve a `&lt;`, no a `<`). */
export const unesc = (s) => String(s ?? '').replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => UNESC[m]);

/** Redondea a 2 decimales para SVG compactos. */
export const r2 = (n) => Math.round(n * 100) / 100;

/** Redondea a 1 decimal y lo devuelve como texto. */
/** Redondea a décimas (número). */
export const r1 = (v) => Math.round(v * 10) / 10;
export const f1 = (v) => r1(v).toString();
/** Redondea a `d` decimales (número: sin ceros de cola en el SVG). */
export const rd = (v, d = 2) => { const k = 10 ** d; return Math.round(v * k) / k; };

/**
 * Plantilla de trazado con los números a 2 decimales:
 * pd`M${x},${y}H${x2}` (sin esto, una cuenta como 1/3 deja 15 cifras en el SVG).
 */
export const pd = (s, ...v) => {
  let o = s[0];
  for (let i = 0; i < v.length; i++) o += (typeof v[i] === 'number' ? r2(v[i]) : v[i]) + s[i + 1];
  return o;
};

/** Trazo `M x,y L x,y…` de puntos [x, y], con `digits` decimales. */
export const polyline = (pts, digits = 2) => pts.map(([x, y], i) => (i ? 'L' : 'M') + rd(x, digits) + ',' + rd(y, digits)).join('');

// ── JSON en atributos ───────────────────────────────────────────────────────
// Entre comillas simples el JSON no necesita escapar sus comillas dobles (6 bytes
// cada una). Lo que sí rompería el atributo o el XML (< > & ' y los no-caracteres
// U+FFFE/U+FFFF) solo puede ir dentro de cadenas JSON, donde \u00XX vale lo mismo:
// JSON.parse(getAttribute(…)) devuelve el valor original sin decodificar nada.
const JSON_UNSAFE = /[<>&'\uFFFE\uFFFF]/g, JSON_NEEDS = /[<>&'\uFFFE\uFFFF]/;
const jsonEsc = (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0');
const jsonText = (obj) => {
  const s = JSON.stringify(obj) ?? 'null';
  return JSON_NEEDS.test(s) ? s.replace(JSON_UNSAFE, jsonEsc) : s;
};
/** Valor JSON para un atributo de `el()`: sale entre comillas simples, sin &quot;. */
class JsonValue { constructor(text) { this.text = text; } }
export const json = (obj) => new JsonValue(jsonText(obj));
/** Atributo ` name='{…}'` listo para concatenar, con el JSON escapado como en `json()`. */
export const jsonAttr = (name, obj) => ` ${name}='${jsonText(obj)}'`;

const ATTR_ALIAS = { className: 'class' };
const KEEP_CASE = new Set(['viewBox', 'preserveAspectRatio', 'gradientUnits', 'gradientTransform', 'patternUnits', 'patternTransform', 'patternContentUnits', 'clipPathUnits', 'refX', 'refY', 'markerWidth', 'markerHeight', 'markerUnits', 'textLength', 'lengthAdjust', 'startOffset']);

// camelCase → kebab-case, una vez por nombre de atributo. Con tope: hay nombres
// que salen de los datos (data-vtip-<id de vista>) y, en un proceso que dibuja
// miles de gráficos, la tabla crecería sin fin.
const NAMES = new Map();
const NAMES_MAX = 2000;
const attrName = (k) => {
  let n = NAMES.get(k);
  if (n === undefined) {
    n = ATTR_ALIAS[k] || (KEEP_CASE.has(k) ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()));
    if (NAMES.size >= NAMES_MAX) NAMES.clear();
    NAMES.set(k, n);
  }
  return n;
};

export function el(tag, attrs = {}, children) {
  let s = '<' + tag;
  for (const k in attrs) {
    if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
    const v = attrs[k];
    if (v === undefined || v === null || v === false) continue;
    const name = attrName(k);
    if (typeof v === 'object' && v instanceof JsonValue) { s += ` ${name}='${v.text}'`; continue; }
    // Escala de texto global: todo font-size numérico se multiplica aquí.
    // Un ancho o alto negativo (lienzo diminuto) es un error en SVG: se deja en 0.
    const val = typeof v === 'number' ? r2(k === 'fontSize' ? v * ctx.textScale : (k === 'width' || k === 'height') && v < 0 ? 0 : v) : v;
    s += ` ${name}="${esc(val)}"`;
  }
  if (children === undefined || children === null || children === '') return s + '/>';
  const inner = Array.isArray(children) ? children.flat(Infinity).filter(Boolean).join('') : children;
  return s + '>' + inner + '</' + tag + '>';
}

export const g = (attrs, children) => el('g', attrs, children);

/** Texto SVG. `children` se escapa. */
export function text(x, y, str, attrs = {}) {
  return el('text', { x, y, ...attrs }, esc(str));
}

/**
 * Barra con extremo de dato redondeado (4px) y base recta.
 * dir: hacia dónde crece la barra: 'up' | 'down' | 'right' | 'left'.
 */
export function barPath(x, y, w, h, dir = 'up', radius = 4) {
  if (w <= 0 || h <= 0) return '';
  const r = Math.max(0, Math.min(radius, (dir === 'up' || dir === 'down' ? w : h) / 2, dir === 'up' || dir === 'down' ? h : w));
  const R = r2;
  const x1 = x + w, y1 = y + h;
  if (r === 0) return `M${R(x)},${R(y)}H${R(x1)}V${R(y1)}H${R(x)}Z`;
  switch (dir) {
    case 'up':
      return `M${R(x)},${R(y1)}V${R(y + r)}Q${R(x)},${R(y)} ${R(x + r)},${R(y)}H${R(x1 - r)}Q${R(x1)},${R(y)} ${R(x1)},${R(y + r)}V${R(y1)}Z`;
    case 'down':
      return `M${R(x)},${R(y)}V${R(y1 - r)}Q${R(x)},${R(y1)} ${R(x + r)},${R(y1)}H${R(x1 - r)}Q${R(x1)},${R(y1)} ${R(x1)},${R(y1 - r)}V${R(y)}Z`;
    case 'right':
      return `M${R(x)},${R(y)}H${R(x1 - r)}Q${R(x1)},${R(y)} ${R(x1)},${R(y + r)}V${R(y1 - r)}Q${R(x1)},${R(y1)} ${R(x1 - r)},${R(y1)}H${R(x)}Z`;
    case 'left':
      return `M${R(x1)},${R(y)}H${R(x + r)}Q${R(x)},${R(y)} ${R(x)},${R(y + r)}V${R(y1 - r)}Q${R(x)},${R(y1)} ${R(x + r)},${R(y1)}H${R(x1)}Z`;
    default:
      return `M${R(x)},${R(y)}H${R(x1)}V${R(y1)}H${R(x)}Z`;
  }
}

/** Texto de tooltip: líneas unidas por \n en un atributo data-tip. */
export const tip = (...lines) => lines.filter((l) => l !== undefined && l !== null && l !== '').join('\n');

/**
 * Capa de puntos. Con pocos puntos, un <circle> por punto (tooltip propio).
 * Con muchos (> threshold), un solo <path> por estilo —los círculos como
 * arcos— y una capa invisible que busca el punto más cercano al pasar el
 * mouse. Es tan rápido como Canvas y conserva lo vectorial (ver docs).
 *
 * Con más de `caps` (por defecto el mismo `threshold`; `caps: false` lo apaga),
 * cada punto es un trazo de largo cero con punta redonda (`m dx dy h0`, ~10 bytes
 * en vez de ~45 con dos arcos). El color va en `stroke` y no en `fill`. El borde va debajo: el mismo trazo, más ancho, en el color
 * del borde; los trazos se definen una vez y se dibujan con dos <use>.
 */
export function dotLayer(circles, { threshold = 1500, maxTips = 20000, caps = threshold } = {}) {
  if (circles.length <= threshold) {
    // Un décimo de píxel basta para la posición (el valor por defecto de `el` serían dos decimales).
    const t = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
    return circles.map(({ 'data-href': href, ...c }) => linkWrap(href, el('circle', { ...c, cx: t(c.cx), cy: t(c.cy) }))).join('');
  }
  const groups = new Map();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const near = [], pal = [], palIdx = new Map();
  let last = null, lastG = null;
  const round = caps !== false && caps !== null && circles.length > +caps;
  for (const c of circles) {
    delete c['data-href']; // en capas densas no hay enlaces por punto
    // Puntos seguidos suelen compartir estilo: se reutiliza el grupo anterior sin armar la clave.
    let gr = last && last.fill === c.fill && last.fillOpacity === c.fillOpacity && last.r === c.r && last.stroke === c.stroke && last.strokeWidth === c.strokeWidth ? lastG : null;
    if (!gr) {
      const k = [c.fill, c.fillOpacity, c.r, c.stroke, c.strokeWidth].join('|');
      gr = groups.get(k);
      if (!gr) groups.set(k, (gr = { attrs: c, d: [], px: 0, py: 0 }));
    }
    last = c; lastG = gr;
    const r = +c.r, cx = +c.cx, cy = +c.cy;
    // Un décimo de píxel basta; el movimiento es relativo al punto anterior del grupo
    // (sobre coordenadas ya redondeadas, así el error no se acumula).
    const sx = Math.round((round ? cx : cx - r) * 10), sy = Math.round(cy * 10);
    const dx = sx - gr.px, dy = sy - gr.py;
    gr.px = sx; gr.py = sy;
    gr.d.push(`${gr.d.length ? 'm' : 'M'}${dx / 10}${dy < 0 ? '' : ' '}${dy / 10}`);
    x0 = Math.min(x0, cx - r); y0 = Math.min(y0, cy - r); x1 = Math.max(x1, cx + r); y1 = Math.max(y1, cy + r);
    if (near.length < maxTips) {
      let ci = palIdx.get(c.fill);
      if (ci === undefined) palIdx.set(c.fill, (ci = pal.push(c.fill) - 1));
      near.push([Math.round(cx * 10) / 10, Math.round(cy * 10) / 10, c['data-tip'] || '', ci]);
    }
  }
  const paths = [...groups.values()].map(({ attrs, d }) => {
    if (round) return capsPath(attrs, d);
    const r = +attrs.r, R = r2(r), W = r2(2 * r);
    // Dos arcos por círculo. Las banderas van separadas: pegadas (`0 106`) son válidas,
    // pero algunos conversores a PDF (Batik, librsvg antiguo) no las leen.
    const arc = `a${R} ${R} 0 1 0 ${W} 0 ${R} ${R} 0 1 0 ${-W} 0`;
    return el('path', { d: d.join(arc) + arc, fill: attrs.fill, fillOpacity: attrs.fillOpacity, stroke: attrs.stroke && attrs.stroke !== 'none' ? attrs.stroke : null, strokeWidth: attrs.stroke && attrs.stroke !== 'none' ? Math.min(+attrs.strokeWidth || 1, 0.75) : null });
  });
  // maxTips = 0: nadie pidió hover, así que no se escribe el índice.
  if (!near.length) return g({ class: 'pa-dense' }, paths);
  const hover = `<rect class="pa-near" x="${r2(x0)}" y="${r2(y0)}" width="${r2(Math.max(1, x1 - x0))}" height="${r2(Math.max(1, y1 - y0))}" fill="transparent"${jsonAttr('data-near', { c: pal, p: near })}/>`;
  return g({ class: 'pa-dense' }, [...paths, hover]);
}

/**
 * Un estilo de puntos densos como trazos de largo cero con punta redonda. Con
 * borde, el aro va debajo (diámetro 2r + borde) y el relleno encima (2r − borde):
 * la misma geometría que un círculo con trazo centrado en su orilla. El id sale
 * del contenido, así dos gráficos de una página no se pisan (o dibujan lo mismo).
 */
function capsPath(attrs, d) {
  const r = +attrs.r;
  const D = d.join('h0') + 'h0';
  const ring = attrs.stroke && attrs.stroke !== 'none' ? Math.min(+attrs.strokeWidth || 1, 0.75) : 0;
  const top = { stroke: attrs.fill, strokeOpacity: attrs.fillOpacity, strokeWidth: Math.max(0.5, 2 * r - ring) };
  if (!ring) return el('path', { d: D, fill: 'none', ...top, strokeLinecap: 'round' });
  const id = 'pa-dd' + fnv(D);
  return g({ fill: 'none', strokeLinecap: 'round' }, [
    el('defs', {}, el('path', { id, d: D })),
    el('use', { href: '#' + id, stroke: attrs.stroke, strokeWidth: 2 * r + ring }),
    el('use', { href: '#' + id, ...top }),
  ]);
}

/**
 * Envuelve una marca en un enlace (`href`, SVG 2). Sólo rutas y http(s): un
 * `javascript:` en los datos no llega al documento.
 */
export function linkWrap(href, inner) {
  if (href === undefined || href === null || href === '') return inner;
  const h = String(href).trim();
  if (!/^(https?:\/\/|\/|\.{0,2}\/|#|\?)/i.test(h)) return inner;
  return `<a href="${esc(h)}" class="pa-link">${inner}</a>`;
}

/** Sector de anillo (o de torta si r0 ≈ 0) de a0 a a1 radianes; coordenadas con 2 decimales. */
export function arcPath(cx, cy, r0, r1, a0, a1) {
  const f = r2;
  if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (r, a) => `${f(cx + r * Math.cos(a))},${f(cy + r * Math.sin(a))}`;
  if (r0 <= 0.01) return `M${f(cx)},${f(cy)}L${p(r1, a0)}A${f(r1)},${f(r1)} 0 ${large} 1 ${p(r1, a1)}Z`;
  return `M${p(r1, a0)}A${f(r1)},${f(r1)} 0 ${large} 1 ${p(r1, a1)}L${p(r0, a1)}A${f(r0)},${f(r0)} 0 ${large} 0 ${p(r0, a0)}Z`;
}

/** ¿Se toca la caja [x0, y0, x1, y1] con alguna de `boxes`? (choques de etiquetas) */
export const hitsAny = (box, boxes) => boxes.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
