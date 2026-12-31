// `compact`: el mismo dibujo en menos bytes, para páginas HTML con cientos de
// gráficos en línea (un sitio estático de miles de páginas). Se pide con
// `compact: true` o con un objeto que apaga partes: { skins, root, tips, hoist }.
//
// Lo que cambia (cada parte, sola, deja el dibujo idéntico en un navegador):
//
//  · skins  el color de una piel va como clase (`f3`, `s3`), no como
//           `fill="#hex" style="fill:var(--pa-s3)"`. Las reglas
//           (`.f3{fill:var(--pa-s3)!important}`, ver compactCSS) van en el
//           <style> del gráfico o, con `baseCSS: false`, una vez en la página
//           desde baseCSS({ compact: true }). `!important` porque la clase
//           ocupa el lugar de un style en línea: le gana a toda regla de la
//           página que no lo sea, como antes. Un atributo de presentación que un
//           style ya pisa se quita (salvo `none` y `transparent`, que el CSS de
//           una página puede leer como selector).
//  · root   la raíz sin lo que una página HTML no usa: xmlns (en línea no hace
//           falta), font-family="inherit" (es lo que hace sin él), los
//           data-pa-mode/lang/top del runtime y el style de tamaño, que pasa a
//           la clase `pa-chart` (con !important, como el style que reemplaza).
//           Sin título ni ariaLabel, el nombre accesible es la descripción
//           (aria-labelledby), que empieza igual que el aria-label.
//  · tips   los tooltips de un gráfico comparten líneas (el año de una
//           columna, la categoría de un grupo, la fuente): van una vez en la
//           raíz (`data-tips`, una línea por renglón) y cada marca lleva sus
//           índices en base 36 (`data-t="0 4 a"`). tipOf() de alpaca-chart/views
//           arma el texto. Sólo si ahorra bytes, y nunca en un mapa con vistas.
//  · hoist  una propiedad heredable (font-size, text-anchor, stroke-width…)
//           que llevan todos los hijos de un <g> con el mismo valor pasa al
//           <g>. Nunca fill ni stroke: el CSS de una página los lee como
//           selectores ([fill="none"]).
//
// No es para un SVG suelto (un archivo, un <img>): sin el CSS de la página o
// sin xmlns se vería en negro o no se vería.

import { r2 } from './svg.js';

/** Hasta cuántas variables de piel van como clase (las demás quedan en style). */
export const SKIN_CLASSES = 64;

/** Las reglas de las clases de piel y de la raíz, una vez por página. */
export function compactCSS(n = SKIN_CLASSES) {
  return '.pa-chart{max-width:100%!important;height:auto!important;font-variant-numeric:lining-nums tabular-nums;font-stretch:90%}' + skinRulesFor(n);
}

/** Opciones de `compact` normalizadas, o null. */
export function compactOptions(v) {
  if (!v) return null;
  const o = typeof v === 'object' ? v : {};
  return { skins: o.skins !== false, root: o.root !== false, tips: o.tips !== false, hoist: o.hoist !== false };
}

// ── Árbol mínimo ────────────────────────────────────────────────────────────
// alpaca-chart escribe XML bien formado: los valores de atributo no llevan '<'
// ni '>' (esc / json los escapan) y el texto tampoco. El <style> se copia tal
// cual (su CSS puede llevar '>').

const ATTR = /\s([^\s=/>]+)=(?:"([^"]*)"|'([^']*)')/g;

function parse(svg) {
  const root = { tag: '#root', attrs: [], kids: [] };
  const stack = [root];
  let i = 0;
  const n = svg.length;
  while (i < n) {
    const lt = svg.indexOf('<', i);
    if (lt < 0) { stack[stack.length - 1].kids.push(svg.slice(i)); break; }
    if (lt > i) stack[stack.length - 1].kids.push(svg.slice(i, lt));
    if (svg.charCodeAt(lt + 1) === 47) { // </
      const gt = svg.indexOf('>', lt);
      stack.pop();
      i = gt + 1;
      continue;
    }
    if (svg.startsWith('<!--', lt)) { const e = svg.indexOf('-->', lt); stack[stack.length - 1].kids.push(svg.slice(lt, e + 3)); i = e + 3; continue; }
    const gt = svg.indexOf('>', lt);
    const selfClose = svg.charCodeAt(gt - 1) === 47;
    const head = svg.slice(lt + 1, selfClose ? gt - 1 : gt);
    const sp = head.search(/[\s]/);
    const tag = sp < 0 ? head : head.slice(0, sp);
    const attrs = [];
    if (sp >= 0) for (const m of head.slice(sp).matchAll(ATTR)) attrs.push(m[2] !== undefined ? [m[1], m[2], '"'] : [m[1], m[3], "'"]);
    const node = { tag, attrs, kids: [] };
    stack[stack.length - 1].kids.push(node);
    i = gt + 1;
    if (selfClose) continue;
    if (tag === 'style' || tag === 'script') {
      const end = svg.indexOf(`</${tag}>`, i);
      node.kids.push(svg.slice(i, end));
      i = end + tag.length + 3;
      continue;
    }
    stack.push(node);
  }
  return root;
}

function serialize(node) {
  if (typeof node === 'string') return node;
  if (node.tag === '#root') return node.kids.map(serialize).join('');
  let s = '<' + node.tag;
  for (const [k, v, q] of node.attrs) s += ` ${k}=${q}${v}${q}`;
  if (!node.kids.length) return s + '/>';
  return s + '>' + node.kids.map(serialize).join('') + '</' + node.tag + '>';
}

const get = (node, k) => { for (const a of node.attrs) if (a[0] === k) return a[1]; return null; };
const del = (node, k) => { const i = node.attrs.findIndex((a) => a[0] === k); if (i >= 0) node.attrs.splice(i, 1); };
const set = (node, k, v) => { const a = node.attrs.find((x) => x[0] === k); if (a) { a[1] = v; a[2] = '"'; } else node.attrs.push([k, v, '"']); };
const elems = (node) => node.kids.filter((k) => typeof k !== 'string');
function walk(node, fn) {
  for (const k of node.kids) if (typeof k !== 'string') { fn(k); walk(k, fn); }
}

// ── Pieles como clases ──────────────────────────────────────────────────────

const SKIN_VAR = /^var\(--pa-s(\d+)\)$/;
const KEEP_LITERAL = new Set(['none', 'transparent']);

function skinClasses(node, used) {
  const style = get(node, 'style');
  if (style === null) return;
  const decls = style.split(';').map((d) => d.trim()).filter(Boolean);
  const rest = [];
  const add = [];
  for (const d of decls) {
    const c = d.indexOf(':');
    const prop = d.slice(0, c).trim(), val = d.slice(c + 1).trim();
    const m = (prop === 'fill' || prop === 'stroke') && SKIN_VAR.exec(val);
    if (m && +m[1] < SKIN_CLASSES) {
      const c = (prop === 'fill' ? 'f' : 's') + m[1];
      add.push(c);
      used.add(c);
    } else rest.push(d);
    // El style pisa al atributo de presentación del mismo nombre: sobra.
    if (prop === 'fill' || prop === 'stroke') {
      const a = get(node, prop);
      if (a !== null && !KEEP_LITERAL.has(a)) del(node, prop);
    }
  }
  if (!add.length && rest.length === decls.length) return;
  if (rest.length) set(node, 'style', rest.join(';')); else del(node, 'style');
  if (add.length) {
    const cls = get(node, 'class');
    set(node, 'class', cls ? cls + ' ' + add.join(' ') : add.join(' '));
  }
}

// ── Raíz ────────────────────────────────────────────────────────────────────

const ROOT_STYLE = 'max-width:100%;height:auto;font-variant-numeric:lining-nums tabular-nums;font-stretch:90%';
const RUNTIME_ATTRS = ['data-pa-mode', 'data-pa-lang', 'data-pa-top'];

const textOf = (node) => (node ? node.kids.filter((k) => typeof k === 'string').join('') : '');

function lean(svg) {
  del(svg, 'xmlns');
  if (get(svg, 'font-family') === 'inherit') del(svg, 'font-family');
  for (const k of RUNTIME_ATTRS) del(svg, k);
  if (get(svg, 'style') === ROOT_STYLE) del(svg, 'style');
  // Sin título ni ariaLabel, el nombre es el comienzo de la descripción (o el
  // tipo): se nombra con ella y no se escribe dos veces.
  const label = get(svg, 'aria-label'), by = get(svg, 'aria-describedby');
  if (label !== null && by && (label === get(svg, 'data-pa-type') || textOf(elems(svg).find((k) => get(k, 'id') === by)).startsWith(label))) {
    del(svg, 'aria-label');
    del(svg, 'aria-describedby');
    set(svg, 'aria-labelledby', by);
  }
}

// ── Tooltips en una tabla ───────────────────────────────────────────────────

function tipTable(svg) {
  if (get(svg, 'data-views') !== null || get(svg, 'data-tips') !== null) return;
  const marks = [];
  walk(svg, (k) => { if (get(k, 'data-tip') !== null) marks.push(k); });
  if (marks.length < 2) return;
  const index = new Map();
  const lines = [];
  let before = 0;
  const refs = marks.map((k) => {
    const t = get(k, 'data-tip');
    before += t.length + 11; // ` data-tip=""`
    return t.split('\n').map((l) => {
      let i = index.get(l);
      if (i === undefined) { i = lines.length; index.set(l, i); lines.push(l); }
      return i.toString(36);
    }).join(' ');
  });
  const table = lines.join('\n');
  const after = table.length + 12 + refs.reduce((a, r) => a + r.length + 9, 0);
  if (after >= before) return;
  marks.forEach((k, j) => {
    const at = k.attrs.findIndex((a) => a[0] === 'data-tip');
    k.attrs[at] = ['data-t', refs[j], '"'];
  });
  set(svg, 'data-tips', table);
}

// ── Propiedades heredables al grupo ─────────────────────────────────────────

const INHERITED = ['font-size', 'font-weight', 'font-family', 'font-style', 'text-anchor', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-opacity', 'fill-opacity', 'paint-order', 'shape-rendering', 'dominant-baseline'];
// Hijos que no heredan del <g> (su contenido hereda de donde se usa o no se pinta).
const NOT_PAINTED = new Set(['defs', 'clipPath', 'mask', 'pattern', 'linearGradient', 'radialGradient', 'marker', 'symbol', 'title', 'desc', 'metadata', 'style', 'filter']);

function hoist(node) {
  for (const k of elems(node)) hoist(k);
  if (node.tag !== 'g' && node.tag !== 'a') return;
  const kids = elems(node);
  if (kids.length < 2 || kids.some((k) => NOT_PAINTED.has(k.tag))) return;
  for (const p of INHERITED) {
    // Todos los hijos la declaran (si uno no, heredaría el valor nuevo): el
    // valor más repetido sube y los demás quedan en su hijo.
    const vals = kids.map((k) => get(k, p));
    if (vals.includes(null)) continue;
    const own = get(node, p);
    const n = new Map();
    for (const v of vals) n.set(v, (n.get(v) || 0) + 1);
    let best = null, bn = 0;
    for (const [v, c] of n) if (c > bn) { best = v; bn = c; }
    if (own !== null ? !n.has(own) : bn < 2) continue;
    const v = own ?? best;
    for (const k of kids) if (get(k, p) === v) del(k, p);
    if (own === null) set(node, p, v);
  }
}

/** Un <g> sin hijos ni nada más que una clase no dibuja nada. */
function dropEmpty(node) {
  node.kids = node.kids.filter((k) => {
    if (typeof k === 'string') return true;
    dropEmpty(k);
    return !(k.tag === 'g' && !k.kids.length && k.attrs.every((a) => a[0] === 'class'));
  });
}

/**
 * Compacta un SVG de alpaca-chart (ver arriba). `opts` sale de
 * compactOptions(); `inlineCSS`: las reglas de las clases van en el <style>
 * del gráfico (si la página no las pone con baseCSS({ compact: true })).
 */
export function compactSvg(svg, opts, { inlineCSS = true } = {}) {
  if (!opts || typeof svg !== 'string' || !svg.startsWith('<svg')) return svg;
  const tree = parse(svg);
  const top = elems(tree)[0];
  if (!top) return svg;
  const used = new Set();
  let movedRoot = false;
  if (opts.skins) walk(tree, (k) => skinClasses(k, used));
  // Un SVG dentro de otro (facetas, pieles de celdas) también es una raíz.
  if (opts.root) {
    const roots = [top];
    walk(top, (k) => { if (k.tag === 'svg' && (get(k, 'class') || '').includes('pa-chart')) roots.push(k); });
    for (const r of roots) { const had = get(r, 'style') === ROOT_STYLE; lean(r); movedRoot = movedRoot || had; }
  }
  if (opts.tips) tipTable(top);
  if (opts.hoist) hoist(top);
  dropEmpty(top);
  if (inlineCSS && (used.size || movedRoot)) {
    const css = (movedRoot ? compactCSS(0) : '') + [...used].sort().map(rule).join('');
    let st = null;
    for (const k of elems(top)) if (k.tag === 'style') { st = k; break; }
    if (st) st.kids = [css + (st.kids[0] || '')];
    else top.kids.unshift({ tag: 'style', attrs: [], kids: [css] });
  }
  return serialize(tree);
}

const rule = (c) => `:where(.pa-chart) .${c}{${c[0] === 'f' ? 'fill' : 'stroke'}:var(--pa-s${c.slice(1)})!important}`;

function skinRulesFor(n) {
  let css = '';
  for (let i = 0; i < n; i++) css += `:where(.pa-chart) .f${i}{fill:var(--pa-s${i})!important}:where(.pa-chart) .s${i}{stroke:var(--pa-s${i})!important}`;
  return css;
}

export const _test = { parse, serialize, r2 };
