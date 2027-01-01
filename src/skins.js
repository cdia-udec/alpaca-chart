// Pieles: un mismo SVG con varios juegos de colores, y el CSS elige cuál se ve.
//
//   plot({ ...spec, skins: [
//     { palette: [...], colors: {...} },                        // la primera: la de siempre
//     { when: 'html.classic', palette: [...], theme: {...} },   // otra, bajo un selector
//   ] })
//
// Un sitio estático no puede entregar otro relleno cuando el lector cambia de
// aspecto: el relleno ya está en el archivo. Así que cada marca lleva todos.
// Cada piel es un parche del spec (theme, palette, ramp, colors, colorScale…)
// y se dibuja aparte; como sólo cambian colores, los dibujos son idénticos
// salvo en los colores. Donde difieren, el color pasa a una variable CSS:
//
//   <path fill="#2E5297" style="fill:var(--pa-s0)"/>
//   <style>.pa-skin-x{--pa-s0:#2E5297} html.classic .pa-skin-x{--pa-s0:#0B3F8C}</style>
//
// El atributo conserva el color de la primera piel: un SVG dentro de un <img>
// (sin CSS de la página) se ve con ella, y el runtime sigue comparando
// atributos para iluminar una entrada de la leyenda. Lo que no es un color
// (posiciones, textos, orden) tiene que salir igual en todas las pieles; si
// no, se lanza un error en vez de mezclar dos dibujos distintos.

import { esEn } from './i18n.js';
import { PlotError } from './data.js';
import { COLOR_TOKEN as COLOR, COLOR_OR_VAR, fnv as hash, isMixable, parseRgb } from './rgb.js';

// Atributos de presentación: una propiedad CSS del mismo nombre puede pisarlos.
const PRESENTATION = new Set(['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color']);
// Claves del parche que no son del spec.
const OWN = new Set(['when', 'name']);

// Con `bare`, un `var(--x, respaldo)` entero es un solo color (COLOR_OR_VAR):
// dos pieles pueden nombrar variables distintas en el mismo lugar.

/** Parte un SVG en [texto, color, texto, color, …, texto]. */
function tokens(svg, re = COLOR) {
  const out = [];
  let last = 0;
  for (const m of svg.matchAll(re)) {
    out.push(svg.slice(last, m.index), m[0]);
    last = m.index + m[0].length;
  }
  out.push(svg.slice(last));
  return out;
}

/**
 * Dónde cae cada posición de `positions` (en orden creciente) en `svg`: dentro
 * de una etiqueta (con su atributo), de un <style> o en texto.
 *
 * Una sola pasada por el SVG para todas las posiciones. Buscar hacia atrás
 * desde cada color (`lastIndexOf('<style', at)`) recorría el SVG entero por
 * color cuando no tenía <style>: cuadrático en el tamaño del dibujo, y en un
 * mapa con miles de marcas era la mayor parte del tiempo de plot().
 */
function contexts(svg, positions) {
  const out = [];
  let lt = -1, gt = -1, open = -1, close = -1, quote = -1, i = 0;
  for (const at of positions) {
    // Lo que hay antes de `at`: un color nunca empieza con '<', '>' ni '"', así
    // que es lo mismo que mirar hacia atrás desde `at` inclusive.
    for (; i < at; i++) {
      const ch = svg.charCodeAt(i);
      if (ch === 60) { // <
        lt = i;
        if (svg.startsWith('<style', i)) open = i;
        else if (svg.startsWith('</style', i)) close = i;
      } else if (ch === 62) gt = i; // >
      else if (ch === 34) quote = i; // "
    }
    if (lt > gt) {
      // Dentro de una etiqueta: el atributo es el último `nombre="` antes del
      // color, con su valor abierto hasta él (lo mismo que /([\w:-]+)="[^"]*$/
      // sobre la etiqueta hasta `at`, sin copiarla: una etiqueta con miles de
      // colores la copiaba y recorría entera una vez por color).
      let attr = null;
      if (quote > lt && svg.charCodeAt(quote - 1) === 61) { // ="
        let a = quote - 1;
        while (a > lt && NAME_CHAR.test(svg[a - 1])) a--;
        if (a < quote - 1) attr = svg.slice(a, quote - 1);
      }
      out.push({ kind: 'tag', start: lt, attr });
    } else out.push({ kind: open > close ? 'css' : 'text' });
  }
  return out;
}

const NAME_CHAR = /[\w:-]/;

/** Suma `prop:valor` al atributo style de la etiqueta que empieza en `start`. */
function addStyle(svg, start, decl) {
  const end = svg.indexOf('>', start);
  const tag = svg.slice(start, end);
  const m = tag.match(/\sstyle="([^"]*)"/);
  let next;
  if (m) {
    // Si el style ya declara la propiedad (un color `var(--x, …)`), esa manda.
    const prop = decl.slice(0, decl.indexOf(':'));
    if (new RegExp('(?:^|;)\\s*' + prop + '\\s*:').test(m[1])) return svg;
    const body = m[1].trim().replace(/;$/, '');
    next = tag.replace(m[0], ` style="${body ? body + ';' : ''}${decl}"`);
  } else {
    const selfClose = tag.endsWith('/');
    next = (selfClose ? tag.slice(0, -1) : tag) + ` style="${decl}"` + (selfClose ? '/' : '');
  }
  return svg.slice(0, start) + next + svg.slice(end);
}

/** Lanza si los dibujos difieren en algo que no sea un color. */
function same(parts, msg, fix) {
  const n = parts[0].length;
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    if (!(p.length === n && p.every((t, j) => j % 2 === 1 || t === parts[0][j]))) {
      throw new PlotError(msg(i), fix);
    }
  }
}

/**
 * Reescribe los colores `at` = [[índice del token, css(color), decl]] de `svg`
 * (cuyas piezas son `base`). En CSS y en atributos style, el color pasa a
 * `css(color)`; en un atributo de presentación se suma `prop:decl` al style y
 * el atributo conserva el literal. En data-* y en el texto no se toca.
 */
function rewrite(svg, base, at, bare = false) {
  if (!at.length) return svg;
  const offsets = [];
  let pos = 0;
  for (const t of base) { offsets.push(pos); pos += t.length; }
  const starts = at.map(([j]) => offsets[j]);
  const ctx = contexts(svg, starts);
  // Cada cambio cae dentro de una etiqueta (atributo style o de presentación)
  // o sobre el color mismo (CSS). Una etiqueta se reescribe aparte, como un
  // texto corto (rewriteTag), y el SVG se arma una sola vez al final:
  // reescribirlo entero por cada color era cuadrático.
  const edits = []; // [desde, hasta, texto], en orden
  for (let k = 0; k < at.length;) {
    const c = ctx[k];
    if (c.kind === 'tag') {
      let k1 = k + 1;
      while (k1 < at.length && ctx[k1].kind === 'tag' && ctx[k1].start === c.start) k1++;
      const gt = svg.indexOf('>', c.start);
      const end = gt < 0 ? svg.length : gt + 1;
      const items = [];
      for (let q = k; q < k1; q++) {
        const [j, css, decl] = at[q];
        items.push({ s: starts[q] - c.start, color: base[j], css, decl, attr: ctx[q].attr });
      }
      const tag = rewriteTag(svg.slice(c.start, end), items, bare);
      if (tag !== null) edits.push([c.start, end, tag]);
      k = k1;
    } else {
      if (c.kind === 'css') {
        const [j, css] = at[k];
        edits.push([starts[k], starts[k] + base[j].length, css(base[j])]);
      }
      k++;
    }
  }
  const out = [];
  let from = 0;
  for (const [a, b, text] of edits) {
    out.push(svg.slice(from, a), text);
    from = b;
  }
  out.push(svg.slice(from));
  return out.join('');
}

/**
 * Los colores de una etiqueta: `items` = [{ s, color, css, decl, attr }], con
 * `s` la posición del color en `tag`, en orden. Devuelve la etiqueta nueva, o
 * null si no hay nada que pintar en ella.
 *
 * Primero lo que tiene posición, sobre la etiqueta tal como vino: el color de
 * un atributo style pasa a `css(color)`, y con `bare` se quita el atributo de
 * presentación. Después, de atrás hacia adelante, cada atributo de
 * presentación suma `prop:decl` al style (addStyle lo busca por nombre). Antes
 * se hacía todo de atrás hacia adelante sobre el SVG entero y, si el style
 * venía antes que otro color de la misma etiqueta, el style crecía y las
 * posiciones que faltaban quedaban corridas: el SVG salía roto. Cuando el
 * style va al final, que es como escribe alpaca-chart, el resultado es el mismo.
 */
function rewriteTag(tag, items, bare) {
  const cuts = []; // [desde, hasta, texto], en orden
  const decls = [];
  for (const { s, color, css, decl, attr } of items) {
    if (attr === 'style') cuts.push([s, s + color.length, css(color)]);
    else if (PRESENTATION.has(attr)) {
      // `bare`: el color va una sola vez, en el style (con su respaldo); el
      // atributo sobra en una página con CSS.
      if (bare) {
        const m = tag.slice(0, s).match(/\s[\w:-]+="[^"]*$/);
        if (m) cuts.push([m.index, tag.indexOf('"', s) + 1, '']);
      }
      decls.push(`${attr}:${decl}`);
    }
  }
  if (!cuts.length && !decls.length) return null;
  let out = '';
  let from = 0;
  for (const [a, b, text] of cuts) {
    out += tag.slice(from, a) + text;
    from = b;
  }
  out += tag.slice(from);
  for (let d = decls.length - 1; d >= 0; d--) out = addStyle(out, 0, decls[d]);
  return out;
}

// ── Colores como variables CSS ──────────────────────────────────────────────
//
//   plot({ ...spec, colors: { Minería: 'var(--accent, #0b3f8c)' } })
//
// La página decide el color (por sección, por modo); el respaldo es el que se
// usa para calcular (contraste del texto sobre la marca, tintes, el <img>
// sin CSS). Se dibuja dos veces: con los respaldos y con una «sonda» casi
// igual por variable. Donde aparece la sonda exacta, la marca lleva el color
// mismo y se escribe la variable; donde aparece otro color (un tinte o un
// texto elegido por contraste), es un derivado y queda calculado con el respaldo.

const VAR = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+?))?\s*\)$/;
const NOT_STYLE = new Set(['data', 'compareData', 'geo', 'layers', 'markers']);

const rgbOf = (c) => (isMixable(c) ? parseRgb(c) : null);

/** Las variables de color del spec: expresión → { name, fallback, probe }. */
export function cssVars(spec) {
  const found = new Map();
  const walk = (v, key) => {
    if (typeof v === 'string') {
      const m = VAR.exec(v.trim());
      if (!m || found.has(v)) return;
      const fb = m[2] && m[2].trim();
      if (!fb || !rgbOf(fb)) {
        throw new PlotError(`El color \`${v}\` necesita un respaldo hex o rgb(): con él se calculan contrastes y tintes.`, `var(${m[1]}, #2E5297)`);
      }
      found.set(v, { name: m[1], fallback: fb });
    } else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!(key === undefined && NOT_STYLE.has(k))) walk(x, k);
  };
  walk(spec);
  // Sondas: el mismo color en otra notación (rgba con una opacidad casi 1,
  // distinta por variable). Todo lo que se calcula a partir del color —el texto
  // blanco o tinta encima, un tinte— sale idéntico; sólo cambia cómo se escribe.
  // (Correr el tono un punto bastaba, cerca de un umbral, para voltear el
  // contraste y cambiar el dibujo.)
  let k = 0;
  for (const v of found.values()) {
    const [r, g, b] = rgbOf(v.fallback);
    k++;
    v.probe = `rgba(${r}, ${g}, ${b}, 0.${String(99990 + k).padStart(5, '0')})`;
  }
  return found;
}

function replaceVars(v, map, which, key) {
  if (typeof v === 'string') return map.has(v) ? map.get(v)[which] : v;
  if (Array.isArray(v)) return v.map((x) => replaceVars(x, map, which));
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = key === undefined && NOT_STYLE.has(k) ? x : replaceVars(x, map, which, k);
    return out;
  }
  return v;
}

/** Dibuja un spec con colores `var(--x, respaldo)`; `draw` es plot() sin variables. */
export function plotWithVars(spec, map, draw, bare = false) {
  const a = draw(replaceVars(spec, map, 'fallback'));
  const b = draw(replaceVars(spec, map, 'probe'));
  const pa = tokens(a);
  const pb = tokens(b);
  same([pa, pb], () => 'Un color `var()` cambió algo más que colores al dibujarse.', 'Usa un respaldo cercano al color que la página va a dar.');
  const norm = (c) => c.toLowerCase().replace(/\s+/g, '');
  const byProbe = new Map([...map.values()].map((v) => [norm(v.probe), v]));
  const at = [];
  for (let j = 1; j < pa.length; j += 2) {
    if (pa[j].toLowerCase() === pb[j].toLowerCase()) continue;
    const v = byProbe.get(norm(pb[j]));
    if (!v) continue; // un derivado: queda calculado con el respaldo
    at.push([j, (c) => `var(${v.name}, ${c})`, `var(${v.name}, ${pa[j]})`]);
  }
  return rewrite(a, pa, at, bare);
}


/** El spec de una piel: el spec sin `skins`, con el parche encima (theme se fusiona). */
function skinSpec(spec, patch) {
  const { skins, ...base } = spec;
  // `skins: null` también tapa unas pieles globales de configure().
  const s = { ...base, skins: null };
  for (const [k, v] of Object.entries(patch || {})) {
    if (OWN.has(k)) continue;
    if (k === 'colors' && v && typeof v === 'object') s.colors = { ...(base.colors || {}), ...v };
    else if (k === 'theme' && v && typeof v === 'object' && base.theme && typeof base.theme === 'object' && v.extends === undefined) s.theme = { ...base.theme, ...v };
    else s[k] = v;
  }
  return s;
}

// Los degradados de leyenda (pa-ramp-…): entre pieles es el mismo degradado
// con otros colores. Todas toman los ids de la primera, con un sufijo sacado de
// los colores de todas las pieles: el id del dibujo no lleva colores
// (resolveIds), y dos gráficos de una página con la misma primera piel y otras
// distintas no deben compartir id (el `var()` de las paradas se lee en el
// SVG donde está el degradado).
const RAMP_ID = /pa-ramp-[a-z0-9]+/g;
const RAMP_DEF = /<linearGradient\b[^>]*\bid="pa-ramp-[\s\S]*?<\/linearGradient>/g;
/**
 * El SVG terminado, con los colores de sus degradados en el id: dos gráficos
 * que sólo difieren en la rampa no comparten leyenda en una misma página.
 */
export function stampRamps(svg) {
  if (typeof svg !== 'string' || svg.indexOf('id="pa-ramp-') < 0) return svg;
  const tag = hash((svg.match(RAMP_DEF) || []).join(''));
  return svg.replace(RAMP_ID, (id) => id + tag);
}
function sameRampIds(svgs) {
  const ids = svgs.map((svg) => [...new Set(svg.match(RAMP_ID) || [])]);
  if (!ids[0].length) return svgs;
  const tag = hash(svgs.map((svg) => (svg.match(RAMP_DEF) || []).join('')).join('|'));
  return svgs.map((svg, i) => {
    const map = new Map(ids[i].map((id, k) => [id, (ids[0][k] || id) + '-' + tag]));
    return svg.replace(RAMP_ID, (id) => map.get(id) || id);
  });
}

/**
 * Une los SVG de varias pieles en uno. `svgs[0]` es la piel por defecto;
 * `whens[i]` es el selector CSS (de un ancestro) bajo el que rige la piel i.
 */
export function mergeSkins(svgs, whens, { bare = false, style = true } = {}) {
  if (svgs.length === 1) return svgs[0];
  // Claro u oscuro es del tema, no del dibujo: manda el de la primera piel.
  const mode = / data-pa-mode="\w+"/.exec(svgs[0])?.[0];
  svgs = sameRampIds(svgs).map((s) => (mode ? s.replace(/ data-pa-mode="\w+"/, mode) : s));
  const parts = svgs.map((s) => tokens(s, bare ? COLOR_OR_VAR : COLOR));
  const n = parts[0].length;
  same(parts, (i) => `La piel ${i + 1} cambia algo más que colores (posiciones, textos u orden).`,
    bare ? 'Con `bare`, un color es `var()` en todas las pieles o en ninguna; y una piel sólo puede traer theme, palette, ramp, colorScale y colors.'
      : 'Una piel sólo puede traer theme, palette, ramp, colorScale y colors: lo demás va en el spec.');
  if (bare) return mergeBare(svgs, parts, whens, style);
  // Colores que difieren entre pieles → una variable por combinación, en orden de aparición.
  const vars = new Map();
  const at = []; // [índice del token, nombre de la variable]
  for (let j = 1; j < n; j += 2) {
    const combo = parts.map((p) => p[j]);
    if (combo.every((c) => c.toLowerCase() === combo[0].toLowerCase())) continue;
    const key = combo.join('|');
    if (!vars.has(key)) vars.set(key, { name: `--pa-s${vars.size}`, combo });
    at.push([j, vars.get(key).name]);
  }
  if (!vars.size) return svgs[0];

  let svg = rewrite(svgs[0], parts[0], at.map(([j, name]) => [j, (c) => `var(${name}, ${c})`, `var(${name})`]));

  // El nombre sale de la geometría, no de los colores: dos pasadas que sólo
  // difieren en color (las de `var()`) dan la misma clase.
  const cls = 'pa-skin-' + hash(parts[0].filter((_, j) => j % 2 === 0).join('\u0000') + '\u0000' + whens.join('|'));
  const decl = (i) => [...vars.values()].map((v) => `${v.name}:${v.combo[i]}`).join(';');
  const rules = [`.${cls}{${decl(0)}}`];
  for (let i = 0; i < svgs.length; i++) {
    if (whens[i]) rules.push(`${whens[i]} .${cls}{${decl(i)}}`);
  }
  // La clase va en la raíz; las reglas, en el <style> del SVG (o uno nuevo).
  svg = svg.replace(/^<svg\b([^>]*?)\sclass="([^"]*)"/, (m, a, c) => `<svg${a} class="${c} ${cls}"`);
  if (!svg.includes(cls)) svg = svg.replace(/^<svg\b/, `<svg class="${cls}"`);
  const css = rules.join('');
  if (svg.includes('</style>')) svg = svg.replace('</style>', css + '</style>');
  else svg = svg.replace(/^(<svg\b[^>]*>)/, `$1<style>${css}</style>`);
  return svg;
}

const SELECTOR = /^[\w\s.#:>+~*,()[\]="'|^$-]{1,200}$/;

// ── Paletas alternativas ────────────────────────────────────────────────────
//
//   plot({ ...spec, palettes: ['alpaca', 'arcilla', 'nordico', 'tinta'] })
//   <html data-palette="nordico">   ← la página elige; sin atributo, la primera
//
// Cada alternativa es una piel con `when: [data-palette="nombre"]`. La primera
// (o `palette`, si el spec la trae) es la de siempre y va en los atributos.

const PALETTE_NAME = /^[\w-]{1,40}$/;

/** Nombres de las alternativas de un spec (la de por defecto primero), o null. */
export function paletteAlternatives(spec, all) {
  let list = spec && spec.palettes;
  if (list === true) list = all;
  if (typeof list === 'string') list = list.split(/[\s,]+/).filter(Boolean);
  if (!Array.isArray(list) || !list.length) return null;
  list.forEach((n, i) => {
    if (typeof n !== 'string' || !PALETTE_NAME.test(n)) {
      throw new PlotError(`palettes[${i}] debe ser el nombre de una paleta (letras, números y guiones).`, 'palettes: ["alpaca", "arcilla", "nordico", "tinta"]');
    }
  });
  const first = typeof spec.palette === 'string' ? spec.palette : list[0];
  const names = [...new Set([first, ...list])];
  // "cantaria" y "alpaca" son la misma: si vienen las dos, queda la primera.
  const twin = { cantaria: 'alpaca', alpaca: 'cantaria' };
  return names.filter((n, i) => !names.slice(0, i).includes(twin[n]));
}

/** `palettes` → `skins`: una piel por alternativa, bajo [data-palette="nombre"]. */
export function palettesToSkins(spec, names) {
  const base = Array.isArray(spec.skins) && spec.skins.length ? spec.skins : [{}];
  const [first, ...rest] = names;
  return [
    { ...base[0], palette: base[0].palette ?? first },
    ...base.slice(1),
    ...rest.map((n) => ({ when: `[data-palette="${n}"]`, palette: n })),
  ];
}

// ── Pieles en modo `bare` ───────────────────────────────────────────────────
//
// Cientos de marcas chicas en una página no pueden llevar cada una su <style>.
// Con `bare`, cada piel se dibuja aparte (con sus propias variables) y se unen así:
//
//  · un color `var(--x, respaldo)` en todas las pieles: la variable es de la
//    página, que ya la reasigna en cada piel. Se escribe una vez, con el
//    respaldo de la primera piel, sin maquinaria: style="stroke:var(--x, #eee4d4)".
//  · un color que cambia entre pieles (literales, o variables distintas como
//    --azul y --accent): una variable con nombre por contenido,
//    --pa-<hash de los colores y los selectores>, y la clase fija `pa-skins` en
//    la raíz. Las reglas («.pa-skins{--pa-k:#a} html.x .pa-skins{--pa-k:#b}»)
//    van en un <style> del SVG o, con `bare: { skinCSS: false }`, una sola vez
//    en la página: skinCSS(specs) las devuelve. Como el nombre sale de los
//    colores, todos los SVG con la misma combinación comparten la variable.
//
// En ambos casos el color va sólo en el style, con el respaldo de la primera
// piel: sin el CSS de las pieles se ve la primera, nunca un relleno negro.

const VAR_NAME = /^var\(\s*(--[\w-]+)/;
const SKINS_CLASS = 'pa-skins';

// Quien recoge las reglas de las pieles mientras se dibuja (skinCSS).
let sink = null;

/** Corre `fn` y devuelve las pieles `bare` que se dibujaron: [{ whens, vars: [{ name, combo }] }]. */
export function collectSkins(fn) {
  const prev = sink;
  const got = [];
  sink = got;
  try { fn(); } finally { sink = prev; }
  return got;
}

/** La hoja de estilo de unas pieles `bare` (ver collectSkins), con cada variable una vez. */
export function skinRules(list) {
  const groups = new Map(); // selectores → { whens, vars: Map(name → combo) }
  for (const { whens, vars } of list) {
    const key = whens.join('\u0000');
    if (!groups.has(key)) groups.set(key, { whens, vars: new Map() });
    for (const v of vars) groups.get(key).vars.set(v.name, v.combo);
  }
  const out = [];
  for (const { whens, vars } of groups.values()) {
    const names = [...vars.keys()].sort();
    const decl = (i) => names.map((nm) => `${nm}:${vars.get(nm)[i]}`).join(';');
    out.push(`${whens[0] ? whens[0] + ' ' : ''}.${SKINS_CLASS}{${decl(0)}}`);
    for (let i = 1; i < whens.length; i++) if (whens[i]) out.push(`${whens[i]} .${SKINS_CLASS}{${decl(i)}}`);
  }
  return out.join('');
}

function mergeBare(svgs, parts, whens, style) {
  const vars = new Map();
  const at = [];
  // Los colores que difieren entre pieles, con su posición en la primera.
  const differ = [];
  let pos = 0;
  for (let j = 1; j < parts[0].length; j += 2) {
    pos += parts[0][j - 1].length;
    const at0 = pos;
    pos += parts[0][j].length;
    const combo = parts.map((p) => p[j]);
    if (combo.every((c) => c.toLowerCase() === combo[0].toLowerCase())) continue;
    differ.push([j, at0, combo]);
  }
  const ctx = contexts(svgs[0], differ.map((d) => d[1]));
  for (let d = 0; d < differ.length; d++) {
    const [j, , combo] = differ[d];
    // Sólo lo que se pinta: un color en data-* o en el texto queda como en la primera piel.
    const c = ctx[d];
    if (!(c.kind === 'css' || (c.kind === 'tag' && (c.attr === 'style' || PRESENTATION.has(c.attr))))) continue;
    // La misma variable en todas: es de la página; queda el respaldo de la primera piel.
    const v0 = VAR_NAME.exec(combo[0]);
    if (v0 && combo.every((c) => (VAR_NAME.exec(c) || [])[1] === v0[1])) continue;
    const key = combo.map((c) => c.toLowerCase().replace(/\s+/g, '')).join('|');
    if (!vars.has(key)) vars.set(key, { name: '--pa-' + hash(key + '\u0000' + whens.join('|')), combo });
    at.push([j, vars.get(key).name]);
  }
  if (!vars.size) return svgs[0];
  let svg = rewrite(svgs[0], parts[0], at.map(([j, name]) => [j, (c) => `var(${name}, ${c})`, `var(${name}, ${parts[0][j]})`]), true);
  svg = svg.replace(/^<svg\b([^>]*?)\sclass="([^"]*)"/, (m, a, c) => `<svg${a} class="${c} ${SKINS_CLASS}"`);
  if (!svg.includes(SKINS_CLASS)) svg = svg.replace(/^<svg\b/, `<svg class="${SKINS_CLASS}"`);
  const entry = { whens, vars: [...vars.values()] };
  if (sink) sink.push(entry);
  if (style) {
    const css = skinRules([entry]);
    if (/^<svg\b[^>]*>(<style>)/.test(svg)) svg = svg.replace('</style>', css + '</style>');
    else svg = svg.replace(/^(<svg\b[^>]*>)/, `$1<style>${css}</style>`);
  }
  return svg;
}

/** Valida `skins` y devuelve [specs, whens]. */
export function expandSkins(spec) {
  const list = spec.skins, L = (es, en) => esEn(spec.locale, es, en);
  if (!Array.isArray(list) || !list.length) throw new PlotError(L('`skins` debe ser una lista de parches del spec.', '`skins` must be a list of spec patches.'), 'skins: [{ palette: [...] }, { when: "html.dark", palette: [...] }]');
  list.forEach((p, i) => {
    if (!p || typeof p !== 'object') throw new PlotError(L(`skins[${i}] debe ser un objeto.`, `skins[${i}] must be an object.`), 'skins: [{ palette: [...] }, { when: "html.dark", palette: [...] }]');
    if (i > 0 && (typeof p.when !== 'string' || !p.when.trim())) throw new PlotError(L(`skins[${i}] necesita \`when\`: el selector CSS bajo el que rige.`, `skins[${i}] needs \`when\`: the CSS selector it applies under.`), 'when: "html.dark"');
    // `when` va tal cual a un <style>: solo un selector (sin llaves, <, ;, @, \, /, ni saltos).
    if (i > 0 && !SELECTOR.test(p.when.trim())) throw new PlotError(L(`skins[${i}].when no es un selector CSS válido.`, `skins[${i}].when is not a valid CSS selector.`), L('Usa un selector simple, p. ej. "html.dark", "[data-theme=dark]" o ".modo-oscuro".', 'Use a simple selector, e.g. "html.dark", "[data-theme=dark]" or ".dark-mode".'));
    for (const k of ['data', 'type', 'x', 'y', 'series', 'path', 'value', 'width', 'height']) {
      if (k in p) throw new PlotError(L(`skins[${i}] no puede cambiar \`${k}\`: una piel sólo cambia colores.`, `skins[${i}] cannot change \`${k}\`: a skin only changes colors.`), L('Mueve ese campo al spec.', 'Move that field to the spec.'));
    }
  });
  return [list.map((p) => skinSpec(spec, p)), list.map((p) => (p.when ? p.when.trim() : null))];
}
