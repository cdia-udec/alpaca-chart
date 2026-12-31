// Marco común de cada gráfico: título (un hecho), bajada, leyenda, área de
// trazado y línea de fuente chica a la derecha. Nada de cajas ni filetes.
import { compactCSS } from './compact.js';
import { el, esc, g, text, r2 } from './svg.js';
import { measure, wrap, wrapBalanced, truncate } from './text.js';
import { FONT, FONT_CSS } from './theme.js';
import { ctx } from './context.js';
import { words } from './i18n.js';
import { blank } from './data.js';
import { COLOR_OR_VAR, fnv } from './rgb.js';
import { niceStep } from './scale.js';

export const SIZES = {
  title: 22,
  subtitle: 14.5,
  label: 12,
  axis: 12,
  legend: 12.5,
  source: 11,
};

const MAX_SIDE = 10000;
const MAX_FOOT = 720; // px: con un alto pedido mayor, la leyenda de abajo queda fuera de la vista
const MIN_AREA = 120; // px: trazado más su eje x
const MIN_ASPECT = 80; // con `aspect` manda la proporción, hasta que el trazado no cabe

/**
 * Alto por defecto de un trazado libre (el que no mide sus filas), con sus
 * ejes y sin título, leyenda ni fuente: `h` en un ancho corriente; en un
 * teléfono, algo más alto que ancho; en una lámina ancha crece hasta 1,35 × `h`.
 */
export const plotHeight = (h, width) => (width < 400
  ? Math.min(h, Math.max(360, Math.round(width * 1.12)))
  : Math.max(h, Math.min(Math.round(h * 1.35), Math.round(width * 0.42))));

/** Cuánto se achican los títulos en un ancho dado. */
export const narrowScale = (width) => (width < 420 ? 0.86 : width < 560 ? 0.93 : 1);

export function createFrame(spec, theme, defaults = {}) {
  // `chrome: false` (sparklines): sin título, bajada ni fuente dibujados (el
  // título sigue en aria-label para lectores de pantalla) y sin tamaño mínimo.
  const chrome = defaults.chrome !== false;
  // Topes de tamaño: un `width` o `height` de 1e9 no debe generar un SVG de cientos de MB.
  const width = Math.min(MAX_SIDE, Math.max(defaults.minWidth ?? spec._minWidth ?? 240, +spec.width || defaults.width || 720));
  // Con textos más grandes (textScale), el alto por defecto crece para no aplastar los datos.
  const XS = ctx.textScale;
  // Sin `height`, el alto por defecto es el del TRAZADO y lo demás se suma:
  // título, bajada, leyenda, fuente y márgenes nunca le quitan lugar. Un tipo
  // da `plot` (trazado libre, ver plotHeight) o `height` (lo que mide su
  // contenido). Con `height` (o `aspect`) el total es el pedido.
  const auto = chrome && !(+spec.height > 0);
  // Un panel de una grilla (facet, subplots) no cambia el alto que le dieron.
  const panel = spec._minHeight !== undefined;
  const h0 = defaults.plot || !defaults.height ? plotHeight(defaults.plot || 440, width)
    : defaults.fixedHeight ? defaults.height : Math.max(defaults.height, Math.min(Math.round(defaults.height * 1.35), Math.round(width * 0.36)));
  let height = Math.min(MAX_SIDE * 2, Math.max(defaults.minHeight ?? spec._minHeight ?? 160, +spec.height || Math.round(h0 * (1 + 0.55 * (XS - 1)))));
  // Responsivo: en pantallas angostas, menos margen y títulos algo menores
  // (nunca bajo 11 px en ejes). El ancho útil es lo que más importa en móvil.
  const k = narrowScale(width);
  const T0 = { ...SIZES, ...(theme.type || {}) };
  const T = { ...T0, title: Math.round(T0.title * k * 2) / 2, subtitle: Math.max(12, Math.round(T0.subtitle * (k < 1 ? 0.95 : 1) * 2) / 2) };
  // Margen: sin margen a los lados (el gráfico llega al borde de su contenedor)
  // y uno chico arriba y abajo. `padding` acepta un número, [vertical, horizontal],
  // [arriba, derecha, abajo, izquierda] o { top, right, bottom, left }.
  const P = paddingSides(spec.padding ?? defaults.padding ?? theme.layout?.padding);
  const pad = P.left, padR = P.right, padT = P.top, padB = P.bottom;
  const innerW = width - pad - padR;
  // Borde derecho dibujable: los rótulos del eje x no sobresalen más allá.
  ctx.frameRight = width - padR;
  const parts = [];
  let y = padT;

  const tw = T.titleWeight ?? 600;
  // El título va más ancho que los rótulos (font-stretch): se mide con un 10% más.
  const titleLines = chrome && spec.title ? wrapBalanced(spec.title, innerW, T.title * 1.1, tw, 5) : [];
  const subLines = chrome && spec.subtitle ? wrapBalanced(spec.subtitle, innerW, T.subtitle, 400, 5) : [];
  const header = [];
  const X = ctx.textScale; // alturas de línea crecen con la escala de texto
  const tlh = Math.round(T.title * X * 1.3), slh = Math.round(T.subtitle * X * 1.42);
  titleLines.forEach((l, i) => {
    header.push(text(pad, y + T.title * X * 0.9 + i * tlh, l, { fill: spec._titleColor ?? theme.ink, fontSize: T.title, fontWeight: tw, letterSpacing: '-0.005em', style: theme.font?.titleStretch ? `font-stretch:${+theme.font.titleStretch}%` : null }));
  });
  if (titleLines.length) y += titleLines.length * tlh + 2;
  subLines.forEach((l, i) => {
    header.push(text(pad, y + T.subtitle * X * 1.0 + i * slh, l, { fill: theme.lede, fontSize: T.subtitle }));
  });
  if (subLines.length) y += subLines.length * slh + 2;
  if (titleLines.length || subLines.length) y += 10;
  // Paneles de un facet: el encabezado de todos mide lo que el más alto, para
  // que el trazado empiece a la misma altura en cada uno.
  if (spec._headerMin > y) y = spec._headerMin;

  const srcText = chrome && spec.source ? (/^(fuente|source|fonte|quelle)/i.test(spec.source) ? spec.source : words(spec.locale).source + spec.source) : '';
  // Una fuente larga salta a una segunda línea en vez de salirse por la izquierda.
  // (con holgura: en 11,5 px la letra del sistema es algo más ancha que Archivo)
  const srcLines = srcText ? wrap(srcText, innerW * 0.96, T.source, 400, 2) : [];
  const srcLH = Math.round(T.source * X * 1.35);
  const sourceH = srcText ? Math.round(18 * Math.max(1, X * 0.95)) + (srcLines.length - 1) * srcLH : 0;
  if (auto) height += y + sourceH + padB;
  let legendPos = legendPosition(spec, width);
  let legendBottom = null; // leyenda inferior: se dibuja en finish(), cuando el alto es definitivo
  // Alto del pie: la fuente y la leyenda de abajo, en una misma línea (`share`) si caben.
  const footH = () => (!legendBottom ? sourceH : legendBottom.share ? Math.max(sourceH, legendBottom.h + 14) : sourceH + legendBottom.h + 12);

  const frame = {
    width,
    pad,
    padding: P,
    theme,
    legendPosition: legendPos,
    get height() { return height; },
    top: y,
    get bottom() { return height - padB - footH(); },
    /** Alto extra fuera del área de trazado (pie + margen + leyenda inferior). */
    get chrome() { return padB + footH(); },
    /**
     * Dibuja la leyenda y devuelve el área de trazado restante. La leyenda va
     * abajo por defecto, en la línea de la fuente si cabe, y arriba en un gráfico
     * que no cabe en la pantalla (`tall`, o más de 720 px de alto pedido), donde el
     * pie queda lejos; `legend: "top" | "bottom" | "left" | "right"` la mueve y
     * `legend: false` la quita (cada gráfico arma la suya sin preguntar).
     */
    layout(legend = [], opts0 = {}) {
      const a = this._area(legend, opts0);
      // `_inset` [arriba, derecha, abajo, izquierda]: lo que su grilla (facet, subplots) le pide ceder para alinear los trazados.
      const I = spec._inset;
      if (I) { a.x += I[3]; a.y += I[0]; a.w = Math.max(40, a.w - I[1] - I[3]); a.h = Math.max(40, a.h - I[0] - I[2]); }
      if (spec._domains) spec._domains.box = [a.y, width - a.x - a.w, height - a.y - a.h, a.x];
      return a;
    },
    /** Un panel le cuenta a su grilla dónde quedó su trazado (px a cada borde del SVG) y los títulos de sus ejes. */
    plotArea(inner, titles) {
      if (!spec._domains) return;
      spec._domains.gaps = [inner.y, width - inner.x - inner.w, height - inner.y - inner.h, inner.x];
      if (titles) spec._domains.titles = titles;
    },
    _area(legend, opts0) {
      let ly = y;
      // Con un `height` tan bajo que título, leyenda y pie dejarían menos de esto al trazado, el SVG crece lo justo.
      const room = () => { const lack = (spec._aspect ? MIN_ASPECT : MIN_AREA) * XS - (frame.bottom - ly); if (chrome && !auto && !panel && lack > 0) height += Math.ceil(lack); };
      // El degradado de una rampa: un id del gráfico, no de sus colores (pieles).
      const opts = { rampId: chartId(spec, 'ramp'), ...opts0 };
      // Un panel le cuenta a su grilla (facet, subplots) qué leyenda habría dibujado.
      if (spec._domains) spec._domains.legend = legend;
      const items = spec.legend === false ? [] : withExcluded(legend, spec, theme);
      const extraBottom = Math.max(0, (XS - 1) * 22);
      // Una barra de color (continua o por clases) se queda siempre abajo: se lee
      // después del dibujo, como un eje.
      const bar = items.some((it) => it.type === 'ramp' || it.type === 'steps');
      if (!legendAsked(spec) && !bar && legendPos === 'bottom' && !panel && (opts0.tall || (!auto && height > MAX_FOOT))) frame.legendPosition = legendPos = 'top';
      if (items.length && (legendPos === 'left' || legendPos === 'right')) {
        const colW = Math.min(innerW * 0.32, Math.max(90, legendWidth(items, T.legend)));
        const { svg, h } = drawLegend(items, legendPos === 'left' ? pad : width - padR - colW, ly + 2, colW, theme, { ...opts, size: T.legend, vertical: true });
        header.push(svg);
        const gap = 16;
        // Una columna de muchas entradas más alta que el trazado no se corta: crece el SVG.
        if (!panel && ly + 2 + h > frame.bottom) height += Math.ceil(ly + 2 + h - frame.bottom);
        return { x: legendPos === 'left' ? pad + colW + gap : pad, y: ly, w: innerW - colW - gap, h: Math.max(40, frame.bottom - ly - extraBottom) };
      }
      if (items.length && legendPos === 'bottom') {
        const probe = drawLegend(items, pad, 0, innerW, theme, { ...opts, size: T.legend });
        const before = sourceH;
        legendBottom = { items, opts, h: probe.h, base: probe.base, share: srcLines.length === 1 && probe.w + 1.04 * measure(srcLines[0], T.source) + 20 <= innerW };
        if (auto) height += footH() - before;
        room();
        return { x: pad, y: ly, w: innerW, h: Math.max(40, frame.bottom - ly - extraBottom) };
      }
      if (items.length) {
        const { svg, h } = drawLegend(items, pad, ly, innerW, theme, { ...opts, size: T.legend });
        header.push(svg);
        ly += h + 10; // la leyenda pegada al gráfico que explica
        if (auto) height += h + 10;
      }
      room();
      // Banda extra bajo el área para etiquetas y títulos de eje agrandados.
      return { x: pad, y: ly, w: innerW, h: Math.max(40, frame.bottom - ly - extraBottom) };
    },
    /** Pasada de medición (`_measure`, de facet y subplots): el SVG sin dibujar, sólo con su tamaño. */
    outline: () => `<svg width="${width}" height="${r2(height)}"></svg>`,
    /** Permite a gráficos de alto automático (kpi) fijar el alto final. */
    setHeight(h) { height = h; },
    /** Contenido que no se comprime (filas de una tabla, tarjetas, cajas): si no cabe en el `height` pedido, el SVG crece en vez de cortarlo. */
    contain(bottom) { if (!panel && bottom > frame.bottom) height = Math.ceil(bottom + frame.chrome); },
    /**
     * Sin `height` en el spec, el alto justo para que el contenido termine en
     * `bottom` (más el pie). Con `area`, la devuelve con el alto nuevo.
     */
    fit(bottom, area) {
      if (spec._domains) spec._domains.fits = true; // se mide por su contenido: su grilla le pregunta el alto
      if (spec.height !== undefined) return area;
      height = bottom + frame.chrome;
      return area && { ...area, h: frame.bottom - area.y };
    },
    finish(body, { desc = '', type = 'chart', defs = '', role = 'img', css = '', root = null } = {}) {
      if (legendBottom) {
        const { svg } = drawLegend(legendBottom.items, pad, legendBottom.share ? height - padB - 2 - legendBottom.base : height - padB - sourceH - legendBottom.h - 2, innerW, theme, { ...legendBottom.opts, size: T.legend });
        header.push(svg);
      }
      srcLines.forEach((l, i) => parts.push(text(width - padR, height - padB - 2 - (srcLines.length - 1 - i) * srcLH, l, { fill: theme.muted, fontSize: T.source, textAnchor: 'end' })));
      // `ariaLabel`: el nombre que lee un lector de pantalla, sin dibujar un título.
      const label = spec.ariaLabel === undefined || spec.ariaLabel === null || spec.ariaLabel === '' ? null : String(spec.ariaLabel);
      // `idPrefix`: una base propia (dos gráficos iguales en una página no se pisan).
      // Sin él, la huella del dibujo (resolveIds): dos gráficos chicos sin
      // título y con la misma descripción ya no comparten `-d`.
      const id = idBase(spec) ?? 'pa' + ID_MARK;
      const fontImport = spec.fontImport ? `@import url('${theme.font?.import || FONT_CSS}');` : '';
      if (spec.bare) return resolveIds(bareSvg({ spec, theme, width, height, header, body, parts, defs, css: fontImport + css, root }));
      // `baseCSS: false`: las reglas que todo gráfico repite las pone la página
      // una vez (baseCSS()); aquí queda sólo lo propio de este dibujo.
      const style = fontImport + (spec.baseCSS === false ? '' : BASE_CSS(theme.categorical[0], type)) + css;
      return resolveIds(el(
        'svg',
        {
          xmlns: 'http://www.w3.org/2000/svg',
          viewBox: `0 0 ${width} ${r2(height)}`,
          width,
          height: r2(height),
          role,
          // Sin <title> aquí: lo agrega plot() (src/meta.js) y attach() lo quita en el
          // navegador, donde saldría como tooltip nativo encima del propio.
          'aria-label': label ?? (spec.title || type),
          'aria-describedby': `${id}-d`,
          fontFamily: spec.fontFamily || theme.font?.family || FONT,
          class: 'pa-chart' + (root?.class ? ' ' + root.class : ''),
          'data-pa-type': type,
          'data-pa-mode': theme.mode,
          'data-pa-lang': String(spec.locale || 'es').slice(0, 2),
          'data-pa-top': r2(frame.top),
          // Los colores que usa la capa del navegador (tooltip, crosshair, contornos).
          'data-pa-ui': [theme.surface, theme.ink, theme.muted, theme.tint].join('|'),
          'data-pa-tip': theme.tooltip && (theme.tooltip.bg || theme.tooltip.ink) ? `${theme.tooltip.bg || ''},${theme.tooltip.ink || ''}` : null,
          style: 'max-width:100%;height:auto;' + textStyle(theme),
          ...(root ? Object.fromEntries(Object.entries(root).filter(([k]) => k !== 'class')) : {}),
        },
        [
          el('desc', { id: `${id}-d` }, esc(desc)),
          style ? el('style', {}, style.replace(/<\/(style)/gi, '<\\/$1')) : '',
          defs ? el('defs', {}, defs) : '',
          spec.background === false ? '' : el('rect', { width, height: r2(height), fill: theme.surface }),
          g({ class: 'pa-header' }, header),
          g({ class: 'pa-body' }, body),
          parts.join(''),
        ]
      ));
    },
  };
  return frame;
}

// Las reglas comunes a todo gráfico (atenuado al enfocar una marca, foco de
// teclado) y las de dos familias (red, mapas con zoom).
const CSS_NET = '.pa-focus .pa-net .pa-m{opacity:.12}.pa-focus .pa-net .pa-m.pa-on{opacity:1}';
const CSS_MAP = '.pa-zoom path,.pa-zoom circle,.pa-zoom rect{vector-effect:non-scaling-stroke}.pa-zoom-hide{transition:opacity .2s ease}.pa-zoomed .pa-zoom-hide{opacity:0}';
const BASE_CSS = (accent, type) => `.pa-m{transition:opacity .15s ease}.pa-focus .pa-m{opacity:.28}.pa-focus .pa-m.pa-on{opacity:1}@media (prefers-reduced-motion:reduce){.pa-m{transition:none}}.pa-chart:focus-visible{outline:2px solid ${accent};outline-offset:2px}.pa-key,.pa-crumb,[data-drill],[data-node]{cursor:pointer}`
  + (type === 'network' || type === 'facet' || type === 'subplots' || type === '*' ? CSS_NET : '')
  + (type === '*' || /^(choropleth|symbolmap|pointmap|facet|subplots)$/.test(type) ? CSS_MAP : '');

/**
 * Las reglas que cada SVG lleva en su <style> y son iguales en todos, para
 * escribirlas una vez en la hoja de la página cuando los gráficos se dibujan
 * con `baseCSS: false` (cientos por página, miles de páginas). `accent` es el
 * color del contorno de foco (cualquier color CSS, también `var(--x)`); por
 * omisión, `currentColor`.
 */
export function baseCSS({ accent = 'currentColor', compact = false } = {}) {
  // `compact: true`: también las clases de piel y de la raíz que escriben los
  // gráficos con `compact` y `baseCSS: false` (src/compact.js).
  return BASE_CSS(String(accent).replace(/[{}<>;]/g, ''), '*') + (compact ? compactCSS() : '');
}

/** Margen por lado. Por defecto: 8 px arriba y abajo, nada a los lados. */
export const DEFAULT_PADDING = { top: 8, right: 0, bottom: 8, left: 0 };
export function paddingSides(v) {
  const n = (x, d) => (Number.isFinite(+x) && x !== null && x !== '' ? Math.max(0, +x) : d);
  if (v === undefined || v === null || v === '') return { ...DEFAULT_PADDING };
  if (Array.isArray(v)) {
    const [t, r = t, b = t, l = r] = v;
    return { top: n(t, 8), right: n(r, 0), bottom: n(b, 8), left: n(l, 0) };
  }
  if (typeof v === 'object') {
    const D = DEFAULT_PADDING;
    const vy = v.y ?? v.vertical, vx = v.x ?? v.horizontal;
    return { top: n(v.top ?? vy, D.top), right: n(v.right ?? vx, D.right), bottom: n(v.bottom ?? vy, D.bottom), left: n(v.left ?? vx, D.left) };
  }
  const k = n(v, 0);
  return { top: k, right: k, bottom: k, left: k };
}

/**
 * `bare: true`: la marca liviana, para cientos de rieles o sparklines en una
 * página HTML que ya dice qué son. Sin <style> de interacción (sí el CSS
 * propio del tipo: vistas de un mapa, fichas de una tabla), sin <title> ni
 * <desc> y `aria-hidden` (el sentido lo lleva el HTML de alrededor), sin
 * grupos vacíos, sin fondo (salvo `background: true`), sin data-pa-* (no hay
 * runtime) y sin `max-width:100%` en línea, que en una tabla automática deja
 * la columna en cero. `font-family` sólo si hay texto y no es `inherit`.
 */
function bareSvg({ spec, theme, width, height, header, body, parts, defs, css, root }) {
  const h = r2(height);
  const inner = [
    defs ? el('defs', {}, defs) : '',
    spec.background === true ? el('rect', { width, height: h, fill: theme.surface }) : '',
    header.length ? g({ class: 'pa-header' }, header) : '',
    body,
    parts.join(''),
  ].flat(Infinity).filter(Boolean).join('');
  const hasText = /<text\b/.test(inner);
  const family = spec.fontFamily || theme.font?.family || FONT;
  const { class: cls, ...rest } = root || {};
  return el('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: `0 0 ${width} ${h}`,
    width,
    height: h,
    'aria-hidden': 'true',
    class: 'pa-chart' + (cls ? ' ' + cls : ''),
    fontFamily: hasText && family !== 'inherit' ? family : null,
    style: hasText ? textStyle(theme) : null,
    'data-pa-tip': theme.tooltip && (theme.tooltip.bg || theme.tooltip.ink) ? `${theme.tooltip.bg || ''},${theme.tooltip.ink || ''}` : null,
    ...rest,
  }, (css ? el('style', {}, css) : '') + inner);
}

/** Cifras tabulares y ancho de la letra: con ellos se midió el texto (src/text.js). */
const textStyle = (theme) => 'font-variant-numeric:lining-nums tabular-nums' + (theme.font?.stretch ? `;font-stretch:${+theme.font.stretch}%` : '');

/** Posición de la leyenda: `legend: "top" | "bottom" | "left" | "right"` (o { position }). */
/** ¿Pidió el spec un lugar para la leyenda (`legend: "top"`, `{ position }` o `legendPosition`)? */
export function legendAsked(spec) {
  return typeof spec.legend === 'string' || (!!spec.legend && typeof spec.legend === 'object' && !!spec.legend.position) || !!spec.legendPosition;
}

export function legendPosition(spec, width = 720) {
  const v = typeof spec.legend === 'string' ? spec.legend : spec.legend && typeof spec.legend === 'object' ? spec.legend.position : spec.legendPosition;
  const p = String(v || 'bottom').toLowerCase();
  const pos = { arriba: 'top', abajo: 'bottom', izquierda: 'left', derecha: 'right' }[p] || p;
  if (!['top', 'bottom', 'left', 'right'].includes(pos)) return 'bottom';
  // En pantallas angostas una columna lateral roba demasiado ancho: va abajo.
  if ((pos === 'left' || pos === 'right') && width < 520) return 'bottom';
  return pos;
}

/** Entradas excluidas con shift + clic (spec.exclude): siguen en la leyenda, apagadas, para volver a sumarlas. */
function withExcluded(items, spec, theme) {
  const ex = spec._excluded;
  if (!ex || !ex.length) return items;
  // Quedó una sola serie (sin leyenda propia): su clave vuelve, para poder sumar de nuevo a las apagadas.
  if (!items.length && spec._alone != null) items = [{ label: spec._alone, value: spec._alone, color: (spec.colors && spec.colors[spec._alone]) || theme.categorical[0], shape: 'square' }];
  if (!items.length) return items;
  const have = new Set(items.map((it) => String(it.value ?? it.label)));
  const extra = ex.filter((v) => !have.has(String(v))).map((v) => ({ label: String(v), value: v, color: (spec.colors && spec.colors[v]) || theme.dim, shape: items[0]?.shape === 'line' ? 'line' : items[0]?.shape || 'square', off: true }));
  return [...items, ...extra];
}

function legendWidth(items, size) {
  const X = ctx.textScale;
  return Math.max(...items.map((it) => (it.type === 'ramp' ? 220 : it.type === 'steps' ? 320 : 18 * X + measure(String(it.label), size) + 12)));
}

function drawLegend(items, x0, y0, maxW, theme, opts) {
  const out = [];
  const size = opts.size ?? SIZES.legend;
  const X = ctx.textScale;
  const rowH = Math.round((opts.vertical ? 22 : 20) * X);
  const vertical = !!opts.vertical;
  let x = x0, y = y0, ramps = 0, wide = 0;
  // Una fila con una barra de color lleva sus marcas debajo: la que sigue baja más.
  const TICK_ROW = 15;
  let tallRow = false;
  const newRow = () => { wide = Math.max(wide, x - x0 - 18); x = x0; y += rowH + (tallRow ? TICK_ROW : 0); tallRow = false; };
  // El degradado de una rampa (en <defs>); devuelve su id.
  const gradient = (it) => {
    const gid = (opts.rampId || 'pa-ramp-' + Math.abs(hash(it.stops.join(''))).toString(36)) + (ramps++ ? '-' + ramps : '');
    out.push(el('defs', {}, el('linearGradient', { id: gid }, it.stops.map((c, i) => el('stop', { offset: `${r2((i / (it.stops.length - 1)) * 100)}%`, stopColor: c })))));
    return gid;
  };
  // El título de una clave en fila, recortado a una parte del ancho.
  const title = (it, share, gap) => {
    const tw = Math.min(measure(it.title, size), maxW * share);
    out.push(text(x, y + 10, truncate(it.title, tw, size), { fill: theme.lede, fontSize: size }));
    x += tw + gap;
  };
  for (const it of items) {
    // Clave escalonada (escala por clases): un cuadro por clase y los cortes
    // rotulados debajo, entre cuadro y cuadro. Ocupa dos filas.
    if (it.type === 'steps') {
      if (x > x0) newRow();
      if (it.title) title(it, 0.45, 10);
      const n = it.colors.length, gap = 2;
      const w = Math.max(60, Math.min(x0 + maxW - x, Math.max(140, n * 46)));
      const sw = (w - gap * (n - 1)) / n;
      it.colors.forEach((c, i) => out.push(g({ class: 'pa-key', 'data-color': c }, [
        el('rect', { x: x + i * (sw + gap), y: y + 1, width: sw, height: 10, rx: i === 0 || i === n - 1 ? 3 : 1, fill: c }),
      ])));
      let last = -Infinity;
      (it.labels || []).forEach((lab, i) => {
        const cx = x + (i + 1) * (sw + gap) - gap / 2;
        const lw = measure(lab, SIZES.axis);
        if (cx - lw / 2 < last + 6) return;
        out.push(text(cx, y + 11 + rowH * 0.8, lab, { fill: theme.muted, fontSize: SIZES.axis, textAnchor: 'middle' }));
        last = cx + lw / 2;
      });
      y += rowH;
      x = x0 + maxW; // lo que siga empieza en una fila nueva
      continue;
    }
    if (it.type === 'ramp' && !vertical) {
      // Barra de color (colorbar) en fila: ancha, con las marcas debajo. Un
      // dominio numérico (`domain` + `format`) suma marcas redondas entre los
      // extremos; sin él, sólo los extremos ya escritos (`min`, `max`).
      if (x > x0 && x0 + maxW - x < 260) newRow();
      const gid = gradient(it);
      if (it.title) title(it, 0.35, 12);
      const free = x0 + maxW - x;
      const rw = Math.max(Math.min(160, free), Math.min(free, 440, Math.max(200, free * 0.62)));
      out.push(el('rect', { class: 'pa-ramp', x, y: y + 1, width: rw, height: 10, rx: 3, fill: `url(#${gid})` }));
      for (const [t, lab, anchor] of rampTicks(it, rw)) {
        const tx = x + t * rw;
        out.push(el('line', { x1: tx, x2: tx, y1: y + 11, y2: y + 14, stroke: theme.muted, strokeWidth: 1, strokeOpacity: 0.6 }));
        out.push(text(tx, y + 25, lab, { fill: theme.muted, fontSize: SIZES.axis, textAnchor: anchor }));
      }
      tallRow = true;
      x += rw + 22;
      continue;
    }
    if (it.type === 'ramp') {
      if (vertical && x > x0) { x = x0; y += rowH; }
      const w = Math.min(220, maxW);
      const gid = gradient(it);
      if (it.title) {
        out.push(text(x, y + 10, it.title, { fill: theme.lede, fontSize: size }));
        if (vertical) y += rowH; else x += measure(it.title, size) + 10;
      }
      out.push(text(x, y + 10, it.min, { fill: theme.muted, fontSize: SIZES.axis }));
      x += measure(it.min, SIZES.axis) + 6;
      const rw = vertical ? Math.max(40, Math.min(w * 0.6, maxW - (x - x0) - measure(it.max, SIZES.axis) - 6)) : w * 0.6;
      out.push(el('rect', { x, y: y + 2, width: rw, height: 10, rx: 5, fill: `url(#${gid})` }));
      x += rw + 6;
      out.push(text(x, y + 10, it.max, { fill: theme.muted, fontSize: SIZES.axis }));
      x += measure(it.max, SIZES.axis) + 18;
      continue;
    }
    const sw = 10 * Math.min(1.6, X);
    let label = String(it.label);
    if (vertical) label = truncate(label, maxW - sw - 10, size);
    const w = 18 * X + measure(label, size) + 18;
    if ((vertical || x + w > x0 + maxW) && x > x0) newRow();
    const cy = y + 6.5 * X;
    const v = it.value !== undefined ? it.value : it.key ? undefined : it.label;
    const val = v !== undefined ? ` data-value="${esc(String(v))}"` : '';
    // En oscuro lo apagado a 0,5 desaparece contra el navy: 0,7.
    const faded = it.off ? 0.45 : it.active === false ? (theme.mode === 'dark' ? 0.7 : 0.5) : null;
    out.push(`<g class="pa-key${it.off ? ' pa-key-off' : ''}" data-color="${esc(it.key ?? it.color)}"${val}${it.active ? ' aria-pressed="true"' : ''}${faded ? ` opacity="${faded}"` : ''}>`);
    out.push(el('rect', { x: x - 3, y: y - 3, width: w - 10, height: rowH - 1, rx: 4, fill: 'transparent' }));
    // Entradas punteadas: línea discontinua o cuadro rayado con borde discontinuo.
    if (it.off) out.push(el('rect', { x: x + 0.75, y: cy - sw / 2 + 0.75, width: sw - 1.5, height: sw - 1.5, rx: 2, fill: 'none', stroke: it.color, strokeWidth: 1.5 }));
    else if (it.shape === 'line') out.push(el('line', { x1: x, x2: x + sw * 1.2, y1: cy, y2: cy, stroke: it.color, strokeWidth: 2.5, strokeLinecap: it.dashed ? 'butt' : 'round', strokeDasharray: it.dashed ? '4 2.5' : null }));
    else if (it.shape === 'square' && it.dashed) out.push(el('rect', { x: x + 0.6, y: cy - sw / 2 + 0.6, width: sw - 1.2, height: sw - 1.2, rx: 2, fill: it.fill || it.color, stroke: it.stroke || it.color, strokeWidth: 1.2, strokeDasharray: '3 2' }));
    else if (it.shape === 'square') out.push(el('rect', { x, y: cy - sw / 2, width: sw, height: sw, rx: 2.5, fill: it.color, fillOpacity: it.opacity }));
    else if (it.shape === 'ring') out.push(el('circle', { cx: x + sw / 2, cy, r: sw / 2 - 1, fill: theme.surface, stroke: it.color, strokeWidth: 1.75 }));
    else if (it.shape === 'none') { /* una nota en la leyenda (p. ej. «1 cuadro = 10»): sin marca */ }
    else out.push(el('circle', { cx: x + sw / 2, cy, r: sw / 2, fill: it.color }));
    out.push(text(x + sw + 6, y + 11 * X, label, { fill: theme.lede, fontSize: size, textDecoration: it.off ? 'line-through' : null }));
    out.push('</g>');
    x += w;
  }
  // `w`: ancho ocupado; `base`: del borde superior a la línea de su último texto (para ponerla en la línea de la fuente).
  return { svg: g({ class: 'pa-legend' }, out), h: y - y0 + rowH - 6 * X + (tallRow ? TICK_ROW : 0), w: Math.max(wide, x - x0 - 18), base: y - y0 + (tallRow ? TICK_ROW + 10 : 11 * X) };
}

/**
 * Marcas bajo una barra de color: [fracción 0–1, texto, anclaje]. Los extremos
 * siempre (`min`, `max`); con `domain` y `format`, también valores redondos
 * entre ellos que no choquen con sus vecinos (el 0 de una escala divergente).
 */
function rampTicks(it, rw) {
  const ends = [[0, String(it.min ?? ''), 'start'], [1, String(it.max ?? ''), 'end']].filter((t) => t[1] !== '');
  const d = it.domain;
  if (!Array.isArray(d) || typeof it.format !== 'function' || !(d[1] > d[0])) return ends;
  const fs = SIZES.axis, GAP = 10;
  const span = d[1] - d[0];
  const step = niceStep(span, Math.max(2, Math.min(6, Math.floor(rw / 70))));
  const inner = [];
  for (let v = Math.ceil(d[0] / step - 1e-9) * step; v < d[1] - step * 0.25; v += step) {
    const t = (v - d[0]) / span;
    if (t < 0.08 || t > 0.92) continue;
    inner.push([t, it.format(+v.toPrecision(12)), 'middle']);
  }
  // Sin choques: cada marca interior deja aire con los extremos y con la anterior.
  const left = ends.find((e) => e[0] === 0), right = ends.find((e) => e[0] === 1);
  let last = left ? measure(left[1], fs) : -Infinity;
  const lim = right ? rw - measure(right[1], fs) : Infinity;
  const keep = [];
  for (const tk of inner) {
    // Sin rótulo, o repetido por redondeo («1, 2, 2»): no va.
    if (!tk[1] || ends.concat(keep).some((e) => e[1] === tk[1])) continue;
    const w = measure(tk[1], fs), c = tk[0] * rw;
    if (c - w / 2 < last + GAP || c + w / 2 > lim - GAP) continue;
    keep.push(tk);
    last = c + w / 2;
  }
  return [...ends, ...keep];
}

/** Un id de SVG/CSS a partir de lo que dé quien llama (letras, dígitos, - y _). */
/** La base de ids que pide `idPrefix` (ya saneada), o null si no viene. */
export const idBase = (spec) => (spec && !blank(spec.idPrefix) ? domId(spec.idPrefix) : null);
export const domId = (v) => { const s = String(v).replace(/[^A-Za-z0-9_-]+/g, '-'); return /^[A-Za-z_]/.test(s) ? s : 'pa-' + s; };

export function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

// ── Ids internos ────────────────────────────────────────────────────────────
//
// Un SVG en línea comparte ids con toda la página: dos gráficos que den el
// mismo `pa-clip-…` se pisan el recorte (y si el primero está oculto, el
// segundo pierde el suyo). Cada id se escribe con una marca (ID_MARK) y, ya
// dibujado el gráfico, resolveIds() la cambia por una huella del SVG entero
// sin sus colores: dos gráficos que se dibujan distinto (otros datos, series,
// dominios, ancho, alto) dan ids distintos, y una opción que no cambia el
// dibujo no cambia el id. Sin colores, porque las pieles y los `var(--x)`
// dibujan el mismo gráfico con otros y tienen que dar los mismos ids.
// Con `idPrefix`, cada id es `<idPrefix>-<tipo>` y no hay marca.

/** Lo que resolveIds() reemplaza por la huella (un carácter de uso privado). */
export const ID_MARK = '\uE000';

/**
 * Id interno de un gráfico: `<idPrefix>-<kind>` si el spec trae `idPrefix`;
 * si no, `pa-<kind>-<huella>` (la huella la pone resolveIds()). Dos ids de un
 * mismo gráfico se distinguen por `kind`.
 */
export function chartId(spec, kind) {
  const base = idBase(spec);
  if (base) return base + '-' + kind;
  return 'pa-' + kind + '-' + ID_MARK;
}

/** Cambia cada ID_MARK de un SVG terminado por la huella de su contenido sin colores. */
export function resolveIds(svg) {
  if (typeof svg !== 'string' || svg.indexOf(ID_MARK) < 0) return svg;
  // Sin colores ni modo claro/oscuro (ni variables con su respaldo, como los separa skins.js).
  return svg.split(ID_MARK).join(fnv(svg.replace(COLOR_OR_VAR, '').replace(/ data-pa-mode="\w+"/, '')));
}
