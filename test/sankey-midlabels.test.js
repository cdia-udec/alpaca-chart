// sankey · `midLabels: "center"`: la composición angosta de las etapas del medio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';

const mids = ['Productos minerales', 'Alimentos, bebidas y tabaco', 'Metales comunes'];
const data = [];
for (const [i, a] of ['Antofagasta', 'Valparaíso'].entries()) for (const [j, m] of mids.entries()) data.push({ from: a, to: m, value: 10 + i * 3 + j });
for (const [j, m] of mids.entries()) for (const [k, z] of ['Asia', 'América'].entries()) data.push({ from: m, to: z, value: 8 + j + k });
const base = { type: 'sankey', data, from: 'from', to: 'to', value: 'value', relax: true, width: 300, labelWidth: [98, 98] };
const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[0]);

test('sankey: por defecto el rótulo del medio va al costado y se recorta en un teléfono', () => {
  const svg = plot(base);
  assert.ok(!svg.includes('>Productos minerales<'));
  assert.match(svg, />Prod[^<]*…</);
});

test('sankey: midLabels "center" centra el rótulo del medio y lo escribe entero', () => {
  const svg = plot({ ...base, midLabels: 'center' });
  const whole = texts(svg).find((t) => t.includes('>Metales comunes<'));
  assert.ok(whole, 'el nombre entero');
  assert.match(whole, /text-anchor="middle"/);
  // un nombre que no cabe en una línea se parte en dos, sin «…»
  assert.ok(svg.includes('>Alimentos, bebidas<') && svg.includes('>y tabaco<'));
  assert.ok(svg.includes('>Productos<') && svg.includes('>minerales<'));
  assert.ok(!texts(svg).some((t) => t.includes('…')));
  // los extremos no cambian
  assert.match(texts(svg).find((t) => t.includes('>Antofagasta<')), /text-anchor="end"/);
  assert.match(texts(svg).find((t) => t.includes('>Asia<')), /text-anchor="start"/);
});

test('sankey: sin height, el gráfico crece para las dos líneas; con uno corto, una línea', () => {
  const many = [];
  const ms = Array.from({ length: 16 }, (_, i) => `Familia de productos número ${i + 1}`);
  for (const m of ms) { many.push({ from: 'Región de origen', to: m, value: 5 }); many.push({ from: m, to: 'País de destino', value: 5 }); }
  const spec = { ...base, data: many, midLabels: 'center' };
  const h = (svg) => +svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];
  assert.ok(h(plot(spec)) > h(plot({ ...spec, midLabels: 'side' })));
  const tight = plot({ ...spec, height: 330 });
  assert.equal(h(tight), 330);
  assert.ok(!tight.includes('>Familia de<') && !tight.includes('>Familia<'), 'no parte el nombre si no cabe');
});

test('sankey: midLabels no cambia un sankey de dos etapas', () => {
  const two = [{ from: 'a', to: 'b', value: 2 }, { from: 'a', to: 'c', value: 1 }];
  assert.equal(plot({ type: 'sankey', data: two, midLabels: 'center' }), plot({ type: 'sankey', data: two }));
});
