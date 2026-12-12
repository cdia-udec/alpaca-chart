// baseCSS: las reglas comunes de cada <style>, una vez en la página.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, baseCSS, schema } from '../src/index.js';
import { baseCSS as fromCore } from '../src/types/bar.js';

const data = [{ r: 'a', v: 3 }, { r: 'b', v: 5 }];
const bar = { type: 'bar', data, x: 'r', y: 'v', locale: 'en', idPrefix: 'b' };
const styleOf = (svg) => (svg.match(/<style>([\s\S]*?)<\/style>/) || [, null])[1];

test('baseCSS(): the common rules of a chart, of networks and of maps, with the accent given', () => {
  const css = baseCSS({ accent: 'var(--accent)' });
  assert.match(css, /^\.pa-m\{transition:opacity \.15s ease\}/);
  assert.match(css, /\.pa-chart:focus-visible\{outline:2px solid var\(--accent\);/);
  assert.match(css, /\.pa-focus \.pa-net \.pa-m\{opacity:\.12\}/);
  assert.match(css, /\.pa-zoomed \.pa-zoom-hide\{opacity:0\}/);
  assert.match(baseCSS(), /outline:2px solid currentColor/);
  assert.doesNotMatch(baseCSS({ accent: 'red}</style><script>' }), /[<>]|red\}/);
  assert.equal(fromCore, baseCSS);
});

test('baseCSS: false drops only the shared block; the default output is unchanged', () => {
  const full = plot(bar), lean = plot({ ...bar, baseCSS: false });
  assert.match(styleOf(full), /^\.pa-m\{transition/);
  assert.equal(styleOf(lean), null);
  // todo lo demás, igual: nombre accesible, descripción, marcas
  assert.equal(lean, full.replace(/<style>[\s\S]*?<\/style>/, ''));
  assert.match(lean, /role="img" aria-label="[^"]+" aria-describedby="[^"]+-d"/);
  assert.equal(plot({ ...bar, baseCSS: true }), full);
});

test('baseCSS: false keeps what is the chart\'s own: skins and views', () => {
  const skins = [{ palette: ['#aa0000'] }, { when: 'html.x', palette: ['#0000aa'] }];
  const s = styleOf(plot({ ...bar, baseCSS: false, skins }));
  assert.match(s, /^\.pa-skin-\w+\{--pa-s\d+:#aa0000/);
  assert.match(s, /html\.x \.pa-skin-\w+\{/);
  assert.doesNotMatch(s, /pa-focus|focus-visible/);
  const sq = (x, y) => `M${x},${y}L${x + 9},${y}L${x + 9},${y + 9}L${x},${y + 9}Z`;
  const map = { type: 'choropleth', geo: { paths: { a: sq(0, 0), b: sq(0, 10) } }, data: [{ id: 'a', p: 1, q: 2 }, { id: 'b', p: 2, q: 1 }], key: 'id', value: 'p', labels: false, locale: 'en',
    views: [{ id: 'p' }, { id: 'q', value: 'q' }] };
  const m = styleOf(plot({ ...map, baseCSS: false }));
  assert.match(m, /\.pv1/);
  assert.doesNotMatch(m, /pa-zoom-hide\{transition/);
  assert.equal(schema.properties.baseCSS.type, 'boolean');
});
