// spriteBase: el fondo de un mapa con sprite en un solo <use>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, mapSprite, schema } from '../src/index.js';

const sq = (x, y, s = 9) => `M${x},${y}L${x + s},${y}L${x + s},${y + s}L${x},${y + s}Z`;
const strip = { paths: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i}`, sq(0, i * 10)])) };
// Dos lugares con dato sobre diez; el resto es fondo, sin tarjeta.
const some = [{ id: 'c2', v: 5, url: '/c2/' }, { id: 'c7', v: 9, url: '/c7/' }];
const base = { type: 'choropleth', geo: strip, data: some, key: 'id', value: 'v', width: 600, labels: false, locale: 'en', missing: 'context', sprite: '/s.svg', highlightMode: 'outline' };
const uses = (svg) => [...svg.matchAll(/<use [^>]*>/g)].map((m) => m[0]);

test('mapSprite wraps the areas in <g id="all">; region ids still resolve', () => {
  const file = mapSprite({ geo: strip });
  assert.match(file, /<defs><g id="all"><path id="gc0"/);
  assert.equal((file.match(/<path id=/g) || []).length, 10);
});

test('spriteBase: one <use> for every region without data, the rest on top', () => {
  const each = uses(plot(base)), one = uses(plot({ ...base, spriteBase: true }));
  assert.equal(each.length, 10);
  assert.equal(one.length, 3);
  assert.match(one[0], /class="pa-base"[^>]*href="\/s\.svg#all"/);
  // el fondo lleva el relleno que llevaba cada región sin dato, y nada más
  const fillOf = (t) => t.match(/ fill="([^"]+)"/)[1];
  assert.equal(fillOf(one[0]), fillOf(each.find((t) => /#gc0"/.test(t))));
  assert.doesNotMatch(one[0], /data-key|data-tip/);
  assert.deepEqual(one.slice(1).map((t) => t.match(/#(gc\d)"/)[1]), ['gc2', 'gc7']);
  // lo que tiene dato sale igual que sin la opción
  assert.deepEqual(one.slice(1), each.filter((t) => /#gc[27]"/.test(t)));
  // el anillo de lo destacado sigue aparte
  const hl = plot({ ...base, spriteBase: true, highlight: 'c7' });
  assert.match(hl, /<g class="pa-outlines"[^>]*><g transform="matrix[^>]*><use href="\/s\.svg#gc7"\/>/);
});

test('spriteBase keeps a <use> for whatever has a tooltip or a link', () => {
  // `missing: "plain"`: lo que no tiene dato dice «No data» en su tarjeta
  assert.equal(uses(plot({ ...base, missing: 'plain', spriteBase: true })).length, 10);
  // con enlace por fila: sólo las filas con url quedan aparte
  const linked = plot({ ...base, spriteBase: true, href: 'url' });
  assert.equal(uses(linked).length, 3);
  assert.equal((linked.match(/<a href=/g) || []).length, 2);
  // todas con enlace y sin dato: ninguna va al fondo
  const all = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, v: null, url: `/c${i}/` }));
  const allLinked = uses(plot({ ...base, data: all, href: 'url', spriteBase: true }));
  assert.equal(allLinked.length, 10);
  assert.ok(allLinked.every((t) => !/pa-base/.test(t)));
});

test('spriteBase is ignored where the base would show: only, dim highlight, views that repaint', () => {
  const sub = uses(plot({ ...base, spriteBase: true, only: ['c1', 'c2', 'c3'] }));
  assert.equal(sub.length, 3);
  assert.ok(sub.every((t) => !/#all"/.test(t)));
  const dim = uses(plot({ ...base, spriteBase: true, highlight: 'c2', highlightMode: 'dim' }));
  assert.ok(dim.every((t) => !/#all"/.test(t)));
  // una vista que pinta otras regiones les da su clase: ninguna es fondo
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, a: i < 2 ? 1 : null, b: i + 1 }));
  const v = uses(plot({ ...base, data: rows, value: 'a', spriteBase: true, views: [{ id: 'a' }, { id: 'b', value: 'b' }] }));
  assert.ok(v.every((t) => !/#all"/.test(t)));
  assert.equal(v.length, 10);
});

test('spriteBase: same input, same drawing; in the schema', () => {
  assert.equal(plot({ ...base, spriteBase: true }), plot({ ...base, spriteBase: true }));
  assert.equal(schema.properties.spriteBase.type, 'boolean');
});
