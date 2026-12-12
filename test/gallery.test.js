// Toda la galería de ejemplos se dibuja completa en ambos temas, en escritorio y en teléfono,
// y el mismo spec da siempre el mismo SVG.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';
import { gallery } from '../examples/gallery.js';
import { valid } from './helpers.js';

test('galería: SVG válido en papel y noche, a 360 y 720 px', () => {
  for (const ex of gallery) {
    valid(plot(ex.spec), ex.id);
    for (const theme of ['papel', 'noche']) for (const width of [360, 720]) valid(plot({ ...ex.spec, theme, width }), `${ex.id}/${theme}/${width}`);
  }
});

test('galería: determinista (el mismo spec da el mismo SVG)', () => {
  for (const ex of gallery) assert.equal(plot(ex.spec), plot(ex.spec), ex.id);
});
