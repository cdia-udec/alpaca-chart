import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, lint } from '../src/index.js';
import { parseAspect, fitAspect } from '../src/aspect.js';
import { measure } from '../src/text.js';

// Datos chicos para cada familia de tipos.
const regiones = ['Biobío', 'Araucanía', 'Ñuble', 'Maule', 'Los Ríos', 'Los Lagos'];
const ventas = regiones.map((region, i) => ({ region, ventas: 1240 - i * 150 }));
const canal = regiones.flatMap((region, i) => ['Tienda', 'Online', 'Mayorista'].map((c, j) => ({ region, canal: c, ventas: 300 + ((i * 37 + j * 91) % 260) })));
const meses = Array.from({ length: 24 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);
const serie = meses.flatMap((mes, i) => regiones.slice(0, 3).map((region, j) => ({ mes, region, ventas: 80 + j * 20 + Math.round(15 * Math.sin(i / 2 + j)) })));
const puntos = Array.from({ length: 40 }, (_, i) => ({ x: i, y: (i * 7919) % 97, g: i % 2 ? 'A' : 'B' }));
const calor = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'].flatMap((d, i) => ['08', '10', '12', '14'].map((h, j) => ({ dia: d, hora: h, n: 20 + ((i * 13 + j * 7) % 40) })));
const reclamos = [
  ['Retraso en la entrega del pedido', 412], ['Cobro duplicado en la tarjeta', 268], ['Producto distinto al solicitado', 201],
  ['Problemas para acceder a la cuenta', 176], ['Atención telefónica sin respuesta', 154], ['Devolución no procesada', 120], ['Boleta o factura con errores', 86],
].map(([motivo, casos]) => ({ motivo, casos }));

const SPECS = {
  bar: { type: 'bar', data: ventas, x: 'region', y: 'ventas', title: 'Biobío concentra el 30% de las ventas', source: 'datos ilustrativos' },
  barStack: { type: 'bar', data: canal, x: 'region', y: 'ventas', series: 'canal', stack: 'percent', horizontal: true, title: 'Composición por canal' },
  barLong: { type: 'bar', data: reclamos, x: 'motivo', y: 'casos', title: 'Casi tres de cada diez reclamos son por retrasos', highlight: 'Retraso en la entrega del pedido' },
  line: { type: 'line', data: serie, x: 'mes', y: 'ventas', series: 'region', title: 'Ventas mensuales', subtitle: 'Millones de pesos', source: 'datos ilustrativos' },
  areaFacet: { type: 'area', data: serie, x: 'mes', y: 'ventas', facet: 'region', title: 'Tres regiones' },
  scatter: { type: 'scatter', data: puntos, x: 'x', y: 'y', hue: 'g', title: 'Dispersión' },
  donut: { type: 'donut', data: ventas, label: 'region', value: 'ventas', title: 'Partes' },
  halfDonut: { type: 'donut', half: true, data: ventas.slice(0, 3), label: 'region', value: 'ventas', title: 'Media dona' },
  treemap: { type: 'treemap', data: canal, path: ['region', 'canal'], value: 'ventas', title: 'Treemap' },
  heatmap: { type: 'heatmap', data: calor, x: 'hora', y: 'dia', value: 'n', title: 'Calor' },
  waffle: { type: 'waffle', data: ventas, series: 'region', value: 'ventas', title: 'Waffle' },
  choropleth: { type: 'choropleth', geo: 'chile', data: ventas, key: 'region', value: 'ventas', title: 'Mapa' },
};
const MODES = { '16:9': [960, 540], '4:3': [800, 600], '1:1': [720, 720], '4:5': [640, 800], reel: [540, 960], '9:16': [540, 960] };

const sizeOf = (svg) => {
  const m = /^<svg\b[^>]*?viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/.exec(svg);
  return m ? { vx: +m[1], vy: +m[2], vw: +m[3], vh: +m[4], w: +m[5], h: +m[6] } : null;
};

test('aspect: nombres, "W:H", números y valores inválidos', () => {
  assert.equal(parseAspect('16:9'), 16 / 9);
  assert.equal(parseAspect('reel'), 9 / 16);
  assert.equal(parseAspect('story'), 9 / 16);
  assert.equal(parseAspect('4x5'), 4 / 5);
  assert.equal(parseAspect('3/2'), 1.5);
  assert.equal(parseAspect(2), 2);
  assert.equal(parseAspect('1.5'), 1.5);
  assert.equal(parseAspect('banana'), null);
  assert.equal(parseAspect(0), null);
  assert.equal(parseAspect(1000), 4); // acotado
});

test('aspect: proporción exacta del SVG entero en cada formato y tipo', () => {
  for (const [mode, [W, H]] of Object.entries(MODES)) {
    for (const [name, spec] of Object.entries(SPECS)) {
      const s = sizeOf(plot({ ...spec, aspect: mode }));
      assert.ok(s, `${name} ${mode}: sin viewBox`);
      assert.equal(s.w, W, `${name} ${mode}: ancho`);
      assert.equal(s.h, H, `${name} ${mode}: alto`);
      assert.ok(Math.abs(s.vw / s.vh - W / H) < 0.005, `${name} ${mode}: viewBox ${s.vw}×${s.vh}`);
    }
  }
});

test('aspect: los tipos que respetan el alto no se encuadran (viewBox desde 0, 0)', () => {
  for (const mode of ['16:9', '1:1', 'reel']) {
    for (const name of ['bar', 'barStack', 'barLong', 'line', 'areaFacet', 'scatter', 'donut', 'treemap', 'heatmap', 'waffle']) {
      const s = sizeOf(plot({ ...SPECS[name], aspect: mode }));
      assert.deepEqual([s.vx, s.vy, s.vw, s.vh], [0, 0, s.w, s.h], `${name} ${mode}`);
    }
  }
});

test('aspect: width o height solos escalan el formato; ambos mandan', () => {
  const a = sizeOf(plot({ ...SPECS.bar, aspect: '16:9', width: 1280 }));
  assert.deepEqual([a.w, a.h], [1280, 720]);
  const b = sizeOf(plot({ ...SPECS.bar, aspect: '4:5', height: 1000 }));
  assert.deepEqual([b.w, b.h], [800, 1000]);
  const c = sizeOf(plot({ ...SPECS.bar, aspect: '16:9', width: 500, height: 500 }));
  assert.deepEqual([c.w, c.h], [500, 500]);
  const d = sizeOf(plot({ ...SPECS.bar, aspect: 2 }));
  assert.deepEqual([d.w, d.h], [960, 480]);
  const e = sizeOf(plot({ ...SPECS.bar, aspect: '21:9' }));
  assert.equal(e.w, 960);
  assert.equal(e.h, Math.round(960 / (21 / 9)));
});

test('aspect: tablas, KPI y miniaturas lo ignoran; lint lo dice', () => {
  const t = { type: 'table', data: ventas };
  assert.equal(plot({ ...t, aspect: 'reel' }), plot(t));
  const k = { type: 'kpi', items: [{ label: 'Ventas', value: 1250 }] };
  assert.equal(plot({ ...k, aspect: '16:9' }), plot(k));
  assert.ok(lint({ ...t, aspect: 'reel' }).warnings.some((w) => w.code === 'aspect-ignored'));
  assert.ok(lint({ ...SPECS.bar, aspect: '16:9', width: 500, height: 400 }).warnings.some((w) => w.code === 'aspect-ignored'));
  assert.ok(lint({ ...SPECS.bar, aspect: 'banana' }).warnings.some((w) => w.code === 'aspect'));
  assert.deepEqual(lint({ ...SPECS.bar, aspect: 'reel' }).warnings.filter((w) => /aspect|unknown/.test(w.code)), []);
});

test('aspect: formatos verticales se adaptan al teléfono', () => {
  // Texto más grande: el título del reel mide más que el de 16:9.
  const fs = (svg) => Math.max(...[...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]));
  assert.ok(fs(plot({ ...SPECS.bar, aspect: 'reel' })) > fs(plot({ ...SPECS.bar, aspect: '16:9' })));
  // `textScale` explícito manda.
  assert.equal(fs(plot({ ...SPECS.bar, aspect: 'reel', textScale: 1 })), fs(plot({ ...SPECS.bar, width: 540, height: 960 })));
  // Etiquetas largas: sobre la barra (alineadas a la izquierda), enteras.
  const reel = plot({ ...SPECS.barLong, aspect: 'reel' });
  assert.match(reel, />Atención telefónica sin respuesta</);
  assert.doesNotMatch(reel, /…</);
  // Leyenda lateral → arriba.
  const side = plot({ ...SPECS.line, aspect: 'reel', legend: 'right', labels: false });
  const top = plot({ ...SPECS.line, aspect: 'reel', legend: 'top', labels: false });
  assert.equal(side, top);
  // Más de 6 categorías van en filas.
  const many = Array.from({ length: 8 }, (_, i) => ({ c: 'C' + i, v: 10 + i }));
  const svg = plot({ type: 'bar', data: many, x: 'c', y: 'v', aspect: 'reel' });
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*>C\d</g)].map((m) => +m[1]);
  assert.equal(new Set(ys).size, 8, 'una fila por categoría');
});

test('aspect: el aluvial se pone vertical en un reel', () => {
  const data = ['2010', '2015', '2020'].flatMap((x, i) => ['A', 'B', 'C'].map((s, j) => ({ x, s, v: 10 + i * j })));
  const spec = { type: 'alluvial', data, x: 'x', y: 'v', series: 's' };
  assert.equal(plot({ ...spec, aspect: 'reel' }), plot({ ...spec, width: 540, height: 960, orientation: 'vertical', textScale: 1.3 }));
});

test('aspect: en un reel ningún texto ni rectángulo se sale del lienzo', () => {
  for (const name of ['bar', 'barStack', 'barLong', 'line', 'scatter', 'donut', 'halfDonut', 'treemap', 'heatmap', 'waffle']) {
    const svg = plot({ ...SPECS[name], aspect: 'reel' });
    const { w: W, h: H } = sizeOf(svg);
    for (const m of svg.matchAll(/<text\b([^>]*)>([^<]*)</g)) {
      const at = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
      if (at.transform || at.x === undefined) continue;
      const x = +at.x, y = +at.y, size = +(at['font-size'] || 12);
      const tw = measure(m[2].replace(/&amp;/g, '&'), size, +(at['font-weight'] || 400)) / 1.05;
      const anchor = at['text-anchor'] || 'start';
      const x0 = anchor === 'end' ? x - tw : anchor === 'middle' ? x - tw / 2 : x;
      assert.ok(x0 >= -1 && x0 + tw <= W + 1, `${name}: «${m[2]}» se sale a lo ancho (${x0.toFixed(1)}…${(x0 + tw).toFixed(1)} de ${W})`);
      assert.ok(y - size * 0.8 >= -1 && y <= H + 1, `${name}: «${m[2]}» se sale a lo alto (y ${y} de ${H})`);
    }
    // Las áreas de tooltip transparentes pueden pasarse un poco; las marcas no.
    for (const m of svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*>/g)) {
      if (/fill="transparent"/.test(m[0])) continue;
      const [x, y, w, h] = m.slice(1).map(Number);
      assert.ok(x >= -1 && y >= -1 && x + w <= W + 1 && y + h <= H + 1, `${name}: rect ${m[0]} fuera de ${W}×${H}`);
    }
  }
});

test('aspect: encuadre de un SVG que no cupo (centrado, fondo cubierto)', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300"><rect width="400" height="300" fill="#fff"/><circle cx="1" cy="1" r="1"/></svg>';
  const out = fitAspect(svg, 400, 400);
  assert.match(out, /viewBox="0 -50 400 400" width="400" height="400"/);
  assert.match(out, /<rect x="0" y="-50" width="400" height="400" fill="#fff"/);
  const wide = fitAspect(svg, 600, 300);
  assert.match(wide, /viewBox="-100 0 600 300" width="600" height="300"/);
  const tall = fitAspect(svg, 200, 300);
  assert.match(tall, /viewBox="0 -150 400 600" width="200" height="300"/);
  // Medio píxel de redondeo: se completa abajo, sin correr el dibujo.
  assert.match(fitAspect(svg, 400, 301), /viewBox="0 0 400 301"/);
  assert.equal(fitAspect(svg, 400, 300), svg);
});

test('barras horizontales al 100%: la marca «100%» del eje no se sale por la derecha', () => {
  const svg = plot({ ...SPECS.barStack, aspect: undefined });
  const { w: W } = sizeOf(svg);
  const m = /<text x="([\d.]+)"[^>]*text-anchor="middle"[^>]*>100%</.exec(svg);
  assert.ok(m, 'hay marca 100%');
  assert.ok(+m[1] + measure('100%', 12) / 2 / 1.05 <= W + 0.5, `100% en x=${m[1]} de ${W}`);
});
