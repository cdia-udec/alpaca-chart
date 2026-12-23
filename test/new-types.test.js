// Cascada, crestas, hexbin y calendario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, schema, themeFor } from '../src/index.js';
import { plot as only } from '../src/types/waterfall.js';
import { texts, tips, valid, count } from './helpers.js';

const steps = [['Ingresos', 420], ['Costos', -165], ['Otros', 24], ['Impuestos', -38]].map(([p, m]) => ({ p, m }));
const wf = { type: 'waterfall', data: steps, x: 'p', y: 'm' };
const temps = ['Arica', 'Santiago', 'Temuco'].flatMap((c, i) => Array.from({ length: 40 }, (_, k) => ({ c, t: 20 - 5 * i + ((k * 7) % 11) - 5, y: k % 2 ? '2015' : '2025' })));
const rl = { type: 'ridgeline', data: temps, x: 't', y: 'c' };
const pts = Array.from({ length: 900 }, (_, i) => ({ a: (i * 37) % 101 + 1, b: ((i * 37) % 101) + ((i * 13) % 29) + 1, v: i % 7 - 3, g: 'g' + (i % 2) }));
const hx = { type: 'hexbin', data: pts, x: 'a', y: 'b' };
const day = (i) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
const days = Array.from({ length: 366 }, (_, i) => ({ d: day(i), v: (i * 31) % 50, g: 'g' + (i % 2) })).filter((_, i) => i !== 40);
const cal = { type: 'calendar', data: days, x: 'd', value: 'v' };

test('los cuatro tipos: facet, subplots, oscuro, teléfono, formatos, textScale y entrada por tipo', () => {
  for (const [s, f] of [[wf, null], [rl, 'y'], [hx, 'g'], [cal, 'g']]) {
    for (const o of [{}, { theme: 'noche' }, { width: 360 }, { width: 240 }, { aspect: '1:1' }, { aspect: 'reel' }, { textScale: 2 }, { locale: 'en' }, { height: 200 }]) valid(plot({ ...s, ...o }), s.type + JSON.stringify(o));
    if (f) valid(plot({ ...s, facet: f }), s.type + ' facet');
    assert.ok(schema.properties.type.enum.includes(s.type));
    assert.equal(safePlot(s).ok, true, s.type);
  }
  valid(plot({ type: 'subplots', plots: [wf, rl, hx, cal] }));
  assert.equal(only(wf), plot(wf));
});

test('sin datos útiles: PlotError con pista', () => {
  for (const s of [{ ...wf, data: [{ p: 'a', m: null }] }, { ...rl, data: [{ c: 'a', t: null }] }, { ...hx, data: [{ a: null, b: 1 }] }, { ...cal, data: [{ d: '2024-01-01', v: null }] }, { ...cal, data: [{ d: 'lunes', v: 2 }] }]) {
    assert.throws(() => plot(s), (e) => e.name === 'PlotError' && !!e.hint, s.type);
    assert.throws(() => plot({ ...s, data: [] }), s.type);
  }
});

test('una sola fila se dibuja', () => {
  for (const s of [{ ...wf, data: steps.slice(0, 1) }, { ...rl, data: temps.slice(0, 1) }, { ...hx, data: pts.slice(0, 1) }, { ...cal, data: days.slice(0, 1) }]) valid(plot(s), s.type);
});

test('waterfall: cifras con signo, total al final, tonos del tema (nunca el acento)', () => {
  const svg = plot(wf), th = themeFor(wf);
  for (const t of ['+420', '−165', '+24', '−38', '241', 'Total']) assert.ok(texts(svg).includes(t), t);
  assert.ok(!svg.includes(th.accent));
  assert.ok(tips(svg).includes('Costos\n−165\nAcumulado: 255'));
  assert.ok(!texts(plot({ ...wf, total: false })).includes('Total'));
  assert.ok(plot({ ...wf, highlight: 'Costos' }).includes(th.accent));
  assert.ok(texts(plot({ ...wf, exclude: ['Costos'] })).includes('406'));
});

test('waterfall: saldo inicial, subtotales, un total que ya viene no se cuenta dos veces', () => {
  assert.ok(texts(plot({ ...wf, start: -500 })).includes('−259'));
  const sub = [...steps.slice(0, 2), { p: 'Margen', m: null, t: true }, ...steps.slice(2)];
  assert.ok(texts(plot({ ...wf, data: sub, total: ['Margen'] })).includes('255'));
  assert.equal(plot({ ...wf, data: sub, total: 't' }), plot({ ...wf, data: sub, total: ['Margen'] }));
  assert.equal(count(plot({ ...wf, data: [...steps, { p: 'Resultado neto', m: 241 }] }), />241</g), 1);
  // Un total escrito que no cuadra con los pasos se dice.
  assert.ok(tips(plot({ ...wf, data: [...steps, { p: 'Fin', m: 300 }], total: ['Fin'] })).some((t) => t.includes('Los pasos suman 241')));
});

test('waterfall: un dato que falta no es un cero; nombres largos van en varias líneas', () => {
  assert.ok(texts(plot({ ...wf, data: [...steps, { p: 'IVA', m: null }] })).includes('sin dato'));
  assert.ok(texts(plot({ ...wf, data: steps.map((r) => ({ ...r, p: r.p + ' del ejercicio anterior' })) })).some((t) => t === 'anterior' || t === 'ejercicio anterior'));
  const tel = texts(plot({ ...wf, width: 360, data: [...steps, { p: 'Nuevas contrataciones en regiones', m: 9 }] })).join(' ');
  assert.ok(tel.includes('regiones'), tel);
  // En columnas apretadas el total nunca pierde su nombre.
  assert.ok(texts(plot({ ...wf, width: 360, horizontal: false, labels: false, legend: false, data: Array.from({ length: 20 }, (_, i) => ({ p: 'P' + i, m: i % 3 ? -3 : 9 })) })).includes('Total'));
});

test('ridgeline: una cresta por grupo, orden por mediana, x e y al revés, hue, exclude', () => {
  const names = (s) => texts(plot(s)).filter((t) => ['Arica', 'Santiago', 'Temuco'].includes(t));
  assert.deepEqual(names(rl), ['Arica', 'Santiago', 'Temuco']);
  assert.deepEqual(names({ ...rl, sort: 'median' }), ['Temuco', 'Santiago', 'Arica']);
  assert.deepEqual(names({ ...rl, exclude: ['Arica'] }), ['Santiago', 'Temuco']);
  assert.equal(plot({ ...rl, x: 'c', y: 't' }), plot(rl));
  assert.equal(tips(plot(rl)).length, 3);
  assert.equal(tips(plot({ ...rl, hue: 'y' })).filter((t) => /n = 20/.test(t)).length, 6);
  // Dos valores no son una distribución: puntos, no una cresta.
  assert.match(plot({ ...rl, data: [...temps, { c: 'Lota', t: 12 }, { c: 'Lota', t: 13 }] }), /<circle/);
});

test('hexbin: cuenta cada punto una vez, resume un campo, marca una fila y aguanta 100 mil', () => {
  for (const shape of ['hex', 'square']) {
    const n = tips(plot({ ...hx, shape })).map((t) => +/^([\d.]+) punto/.exec(t)[1].replace('.', ''));
    assert.equal(n.reduce((a, b) => a + b, 0), 900, shape);
  }
  assert.ok(tips(plot({ ...hx, value: 'v', aggregate: 'median' })).every((t) => /n = \d/.test(t)));
  valid(plot({ ...hx, xScale: 'log', yScale: 'log' }));
  const th = themeFor(hx);
  assert.ok(plot({ ...hx, data: [{ a: 50, b: 60, n: 'Lota' }, ...pts], label: 'n', highlight: 'Lota' }).includes(th.accent));
  const big = Array.from({ length: 100000 }, (_, i) => ({ x: Math.sin(i) * 50 + ((i * 17) % 23), y: Math.cos(i * 1.3) * 30 + ((i * 7) % 19) }));
  const t0 = performance.now();
  const svg = plot({ type: 'hexbin', data: big, x: 'x', y: 'y' });
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, `${ms} ms`); // holgado: la máquina de pruebas puede ir cargada
  assert.ok(svg.length < 600e3, `${svg.length} bytes`);
});

test('calendar: lunes primero (domingo sólo en en-US), fecha entera, huecos, divergente, repetidos', () => {
  const svg = plot(cal), t = tips(svg);
  assert.ok(t.includes('lunes, 1 ene 2024\n0'));
  assert.ok(t.includes('sábado, 10 feb 2024\nsin dato'));
  assert.equal(t.length, 366);
  const ini = (l) => texts(plot({ ...cal, locale: l, legend: false, data: days.slice(0, 31) })).filter((x) => /^[A-Z]$/.test(x)).slice(0, 7).join('');
  assert.equal(ini('es'), 'LMXJVSD');
  assert.equal(ini('en'), 'MTWTFSS');
  assert.equal(ini('en-US'), 'SMTWTFS');
  const th = themeFor(cal);
  assert.ok(plot({ ...cal, data: days.map((r) => ({ ...r, v: r.v - 25 })) }).includes(`stop-color="${th.diverging[0]}"`));
  assert.ok(!svg.includes(th.accent) && plot({ ...cal, highlight: '2024-05' }).includes(th.accent));
  assert.ok(tips(plot({ ...cal, data: [{ d: '2024-01-01T08:00', v: 2 }, { d: '2024-01-01T20:00', v: 5 }] })).includes('lunes, 1 ene 2024\n7'));
  assert.ok(tips(plot({ type: 'calendar', data: [{ d: '2024-01-01' }, { d: '2024-01-01' }], x: 'd' })).includes('lunes, 1 ene 2024\n2 registros'));
});
