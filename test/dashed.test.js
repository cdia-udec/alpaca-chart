// dashed / dashedFrom / dashedLabel: lo que no es una cifra firme va rayado o discontinuo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot } from '../src/index.js';
import { dashedMatcher } from '../src/dashed.js';
import { dashedGallery } from '../examples/specs-dashed.js';
import { clean, count } from './helpers.js';

const years = (from, n) => Array.from({ length: n }, (_, i) => ({ año: from + i, v: 10 + i }));
const pairs = (data, f) => data.flatMap((r) => [{ ...r, s: 'A' }, { ...r, s: 'B', ...f(r) }]);

test('galería punteada: cada ejemplo raya o discontinúa algo', () => {
  for (const ex of dashedGallery) assert.match(plot(ex.spec), /<pattern|stroke-dasharray/, ex.id);
});

test('dashedMatcher: lista, nombre, campo, campo con valor y true', () => {
  const data = [{ c: 'A', f: true, e: 'est' }, { c: 'B', f: 'no', e: 'real' }];
  const m = (dashed) => dashedMatcher({ dashed }, data, 'c');
  assert.ok(m(['A'])('A'));
  assert.ok(!m('A')('B'));
  assert.ok(m('f')('A') && !m('f')('B'));
  assert.ok(m({ field: 'e', equals: 'real' })('B'));
  assert.ok(m(true)('B'));
  assert.equal(dashedMatcher({}, data, 'c'), null);
});

test('barras: dashedFrom raya desde ese año con su clave; dashed raya una serie entera', () => {
  const svg = plot({ type: 'bar', data: years(2022, 5), x: 'año', y: 'v', dashedFrom: 2025, dashedLabel: 'Estimado' });
  assert.equal(count(svg, /<path[^>]+data-dashed="1"/g), 2);
  assert.match(svg, /class="pa-key" data-color="dashed"/);
  assert.match(svg, /Estimado/);
  const multi = plot({ type: 'bar', data: pairs(years(2022, 5), (r) => ({ v: r.v + 1 })), x: 'año', y: 'v', series: 's', dashed: 'B' });
  assert.equal(count(multi, /<path[^>]+data-dashed="1"/g), 5);
});

test('líneas y áreas: tramo proyectado discontinuo con etiqueta, serie discontinua, área recortada', () => {
  const data = years(2019, 6);
  const svg = plot({ type: 'line', data, x: 'año', y: 'v', dashedFrom: 2023, dashedLabel: 'Proyección', points: true });
  assert.equal(count(svg, /stroke-dasharray="5 6"/g), 1);
  assert.match(svg, />Proyección</);
  assert.match(svg, /2023 · Proyección/);
  assert.equal(count(plot({ type: 'line', data: pairs(data, (r) => ({ v: r.v * 2 })), x: 'año', y: 'v', series: 's', dashed: 'B' }), /stroke-dasharray="5 6"/g), 1);
  const area = plot({ type: 'area', data: pairs(data, () => ({})), x: 'año', y: 'v', series: 's', dashedFrom: 2023 });
  assert.equal(count(area, /clip-path="url\(#pa-dash-[^"]+-r\)"/g), 2);
  assert.ok(clean(area));
});

test('dona: segmento rayado, también en la muestra de la leyenda', () => {
  const svg = plot({ type: 'donut', data: [{ k: 'A', v: 5 }, { k: 'B', v: 3 }], label: 'k', value: 'v', dashed: 'B' });
  assert.equal(count(svg, /data-dashed="1"/g), 1);
  assert.ok(count(svg, /fill="url\(#pa-hatch-[^"]+-h0\)"/g) >= 2);
});

test('lint sugiere dashedLabel cuando falta', () => {
  const r = safePlot({ type: 'bar', data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }], x: 'a', y: 'v', dashed: 'y' });
  assert.ok(r.ok);
  assert.ok(r.suggestions.some((s) => s.code === 'dashed-label'));
});
