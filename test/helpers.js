// Utilidades compartidas por los tests (no es un archivo de tests: no termina en .test.js).
import assert from 'node:assert/strict';

// Textos de <text>, en orden.
export const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
// Tooltips (data-tip) con los saltos de línea normalizados.
export const tips = (svg) => [...svg.matchAll(/data-tip="([^"]*)"/g)].map((m) => m[1].replace(/&#10;|\n/g, '\n'));
// Sin restos de valores rotos.
export const clean = (svg) => !/NaN|undefined|object Object|Infinity/.test(svg);
export const count = (svg, re) => (svg.match(re) || []).length;

// SVG completo, sin valores rotos y con descripción accesible.
export function valid(svg, id = '') {
  assert.match(svg, /^<svg[^>]+viewBox="0 0 \d+ [\d.]+"/, id);
  assert.ok(svg.endsWith('</svg>'), id);
  assert.ok(clean(svg), `${id}: NaN/undefined/Infinity`);
  assert.match(svg, /<desc[^>]*>[^<]{20,}<\/desc>/, `${id}: sin descripción`);
  return svg;
}
