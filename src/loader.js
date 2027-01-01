// alpaca-chart · el loader: lo que se ve mientras algo carga.
//
//   loader()                                  // la alpaca, con luz que recorre las facetas
//   loader({ kind: 'cantaria' })              // el escarabajo, con las alas batiendo
//   loader({ kind: 'spinner', size: 16 })     // seis triángulos, del color del texto
//   loader({ label: 'Cargando datos' })       // con una línea de estado (Archivo)
//
// La alpaca y el spinner son los de la guía de marca Alpaca tal cual ("light runs
// over the facets" y "six triangles"): facetas planas, sin contornos ni degradados,
// magenta sólo en la oreja. Todos respetan prefers-reduced-motion. Devuelven HTML
// (un <div role="status">) listo para innerHTML; render() lo muestra solo
// mientras descarga un mapa por URL.

import { FONT, ALPACA } from './theme.js';
import { esc } from './svg.js';
import { SHIMMER, SPINNER } from './loader-art.js';
import { BEETLE, BEETLE_CSS } from './loader-beetle.js';

let seq = 0;
const px = (v, d) => (Number.isFinite(+v) && +v > 0 ? Math.min(+v, 2048) : d);

// Las reglas viajan dentro del SVG (sirve en cualquier página) con nombres
// propios: el <style> de un SVG en línea es global en el documento.
const SHIMMER_CSS =
  '.pa-ld-l,.pa-ld-d{opacity:0;animation:pa-ld-shine 2.8s cubic-bezier(.45,0,.55,1) infinite}' +
  `.pa-ld-l{fill:#fff;--pa-ld-peak:.8}.pa-ld-d{fill:${ALPACA.navy};--pa-ld-peak:.16}` +
  '@keyframes pa-ld-shine{0%,46%,100%{opacity:0}16%{opacity:var(--pa-ld-peak)}}' +
  '@media (prefers-reduced-motion:reduce){.pa-ld-l,.pa-ld-d{animation:none}}';
const SPINNER_CSS =
  '.pa-ld-h{fill:currentColor;stroke:currentColor;stroke-width:6;stroke-linejoin:round;opacity:.22;animation:pa-ld-run .9s linear infinite}' +
  '@keyframes pa-ld-run{0%{opacity:1}100%{opacity:.22}}' +
  '@media (prefers-reduced-motion:reduce){.pa-ld-h{animation:none;opacity:.6}}';

/** Sólo el SVG. kind: "alpaca" (por defecto), "cantaria" o "spinner". */
export function loaderSVG({ kind = 'alpaca', size } = {}) {
  const spin = kind === 'spinner', beetle = kind === 'cantaria';
  const s = px(size, spin ? 16 : 96);
  const body = spin ? SPINNER : beetle ? BEETLE : SHIMMER.replace(/__ID__/g, `pa-ld${++seq}`);
  const box = beetle ? 64 : 512;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}" width="${s}" height="${s}" style="width:${s}px;height:${s}px;max-width:none;flex:none;display:block" aria-hidden="true" focusable="false"><style>${spin ? SPINNER_CSS : beetle ? BEETLE_CSS : SHIMMER_CSS}</style>${body}</svg>`;
}

/**
 * Loader listo para innerHTML: { kind, size, label, locale, color }.
 * Sin `label` el texto ("Cargando…" / "Loading…") queda sólo para lectores de
 * pantalla. `color` tiñe el spinner, el cuerpo del escarabajo y la línea de estado.
 */
export function loader({ kind = 'alpaca', size, label, locale = 'es', color } = {}) {
  const text = label ?? { en: 'Loading…', pt: 'Carregando…', fr: 'Chargement…', de: 'Wird geladen…' }[String(locale).slice(0, 2).toLowerCase()] ?? 'Cargando…';
  const spin = kind === 'spinner';
  const tint = typeof color === 'string' && /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i.test(color) ? color : null;
  // Sin `color`, la línea hereda el color del texto de la página (legible en
  // el tema claro y en el oscuro); bajo el ícono va un poco más suave.
  const lab = label
    ? `<span style="font:14px/20px ${FONT};color:${tint || 'inherit'}${tint || spin ? '' : ';opacity:.72'}">${esc(text)}</span>`
    : `<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap">${esc(text)}</span>`;
  const box = spin
    ? 'display:inline-flex;align-items:center;gap:8px;position:relative'
    : 'display:grid;justify-items:center;align-content:center;gap:14px;padding:24px 0;position:relative';
  const own = tint && (spin || kind === 'cantaria') ? `;color:${tint}` : '';
  return `<div class="pa-loader" role="status" aria-live="polite" style="${box}${own}">${loaderSVG({ kind, size })}${lab}</div>`;
}
