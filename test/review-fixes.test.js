// Regresiones de la revisión de código: `color` literal, títulos de eje en
// false, leyenda de la nube y nombres de lat/lon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';

const data = [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 1 }];

for (const type of ['scatter', 'line', 'bar', 'area']) {
  test(`${type}: \`color\` literal (#hex, rgb()) es el color de la serie única, no un campo`, () => {
    const hex = plot({ type, data, x: 'x', y: 'y', color: '#ff0000' });
    assert.ok(hex.includes('#ff0000'), 'usa el #hex');
    const rgb = plot({ type, data, x: 'x', y: 'y', color: 'rgb(255,0,0)' });
    assert.ok(rgb.includes('rgb(255,0,0)'), 'usa el rgb()');
  });
}

test('scatter: xLabel/yLabel false no dibujan "false"', () => {
  const svg = plot({ type: 'scatter', data, x: 'x', y: 'y', xLabel: false, yLabel: false });
  assert.ok(!/>false</.test(svg));
});

test('scatter: los rótulos de punto se escapan', () => {
  const svg = plot({ type: 'scatter', data: [{ x: 1, y: 2, n: 'A & "B" <c>' }, { x: 2, y: 1, n: 'd' }], x: 'x', y: 'y', label: 'n' });
  assert.ok(svg.includes('A &amp; &quot;B&quot; &lt;c&gt;'));
});

test('wordcloud: legend false quita la leyenda de grupos', () => {
  const words = [{ w: 'uno', v: 5, g: 'a' }, { w: 'dos', v: 3, g: 'b' }, { w: 'tres', v: 2, g: 'a' }];
  const a = plot({ type: 'wordcloud', data: words, text: 'w', value: 'v', series: 'g' });
  const b = plot({ type: 'wordcloud', data: words, text: 'w', value: 'v', series: 'g', legend: false });
  assert.ok(a.includes('class="pa-key'));
  assert.ok(!b.includes('class="pa-key'));
});

test('lat/lon: Lat/Lon (con mayúscula) sirven en markers, pointmap y la inferencia del tipo', async () => {
  const { inferType } = await import('../src/infer.js');
  const sq = (x, y, s = 9) => `M${x},${y}L${x + s},${y}L${x + s},${y + s}L${x},${y + s}Z`;
  const geo = { paths: { a: sq(0, 0), b: sq(10, 0) } };
  const base = { type: 'choropleth', geo, data: [{ id: 'a', v: 1 }, { id: 'b', v: 2 }], key: 'id', value: 'v', legend: false };
  const lower = plot({ ...base, markers: [{ lon: 5, lat: 5, label: 'P' }] });
  const upper = plot({ ...base, markers: [{ Lon: 5, Lat: 5, label: 'P' }] });
  assert.ok(lower.includes('pa-markers'));
  assert.equal(upper.replace(/pa[a-z0-9]+-d/g, ''), lower.replace(/pa[a-z0-9]+-d/g, ''));
  const rows = [{ Lat: -36.8, Lon: -73.05 }, { Lat: -33.4, Lon: -70.6 }];
  assert.equal(inferType({}, rows), 'pointmap');
  assert.ok(plot({ type: 'pointmap', data: rows, tiles: false }).includes('<svg'));
});

test('dodge1D: guarda la separación, respeta el fondo y, si no cabe, parte desde arriba', async () => {
  const { dodge1D } = await import('../src/labels.js');
  const ys = (a) => a.map((it) => it.y);
  assert.deepEqual(ys(dodge1D([{ y: 10 }, { y: 50 }, { y: 90 }], 20, 0, 100)), [10, 50, 90]);
  assert.deepEqual(ys(dodge1D([{ y: 95 }, { y: 96 }, { y: 97 }], 20, 0, 100)), [60, 80, 100]);
  // No caben: ninguno queda sobre `top` (los mapas con rótulos al costado se salían por arriba).
  assert.deepEqual(ys(dodge1D([{ y: 5 }, { y: 6 }, { y: 7 }], 20, 10, 40)), [10, 30, 50]);
});

test('pct y deltaPct: porcentajes con locale, signo y decimales', async () => {
  const { pct, deltaPct } = await import('../src/format.js');
  assert.equal(pct(12.5, 'es', { decimals: 1 }), '12,5%');
  assert.equal(pct(12.0, 'en', { decimals: 1, trim: true }), '12%');
  assert.equal(pct(-3, 'es', { signed: true }), '−3%');
  assert.equal(pct(7.25, 'es', { decimals: 1, space: true }), '7,3 %');
  assert.equal(deltaPct(0.054, 'en'), '5.4%');
  assert.equal(deltaPct(-0.25, 'es'), '25%');
  assert.equal(deltaPct(-0.25, 'es', { signed: true }), '−25%');
  assert.equal(deltaPct(0, 'es', { signed: true }), '0%');
});

test('hist atenúa con highlight; ecdf y hist de un grupo usan el color pedido', async () => {
  const { themeFor } = await import('../src/theme.js');
  const dim = themeFor({}).dim;
  const rows = Array.from({ length: 40 }, (_, i) => ({ v: (i * 7) % 23, g: i % 2 ? 'a' : 'b' }));
  const a = plot({ type: 'hist', data: rows, x: 'v', hue: 'g' });
  const b = plot({ type: 'hist', data: rows, x: 'v', hue: 'g', highlight: 'a' });
  assert.ok(!a.includes(dim) || a.split(dim).length < b.split(dim).length);
  assert.ok(b.includes(`fill="${dim}"`), 'el grupo no destacado va atenuado');
  for (const type of ['ecdf', 'hist', 'kde']) assert.ok(plot({ type, data: rows, x: 'v', color: '#ff0000' }).includes('#ff0000'), type);
});

test('lint: un `color` literal no se revisa como campo', async () => {
  const { lint } = await import('../src/index.js');
  for (const color of ['#ff0000', 'rgb(255,0,0)']) {
    const r = lint({ type: 'line', data, x: 'x', y: 'y', color });
    assert.ok(!r.errors.some((e) => e.code === 'field'), color);
  }
});

test('describe: 100% stacked bars talk about shares, not totals that are all 100%', async () => {
  const { describe } = await import('../src/index.js');
  const data = [{ r: 'A', c: 'x', v: 3 }, { r: 'A', c: 'y', v: 1 }, { r: 'B', c: 'x', v: 1 }, { r: 'B', c: 'y', v: 1 }];
  const d = describe({ type: 'bar', data, x: 'r', y: 'v', series: 'c', stack: 'percent', locale: 'en' });
  assert.doesNotMatch(d, /100%\./);
  assert.match(d, /x is the largest share on average; highest in A \(75%\), lowest in B \(50%\)/);
});
