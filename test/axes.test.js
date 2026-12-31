// Escalas, marcas de eje y formato de números y fechas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot } from '../src/index.js';
import { niceDomain, linear, log, logDomain, timeTicks, dateUnit } from '../src/scale.js';
import { makeFormat, smartDecimals, parseDate, formatDate, formatCompact, formatNumber, isDateLike } from '../src/format.js';
import { num } from '../src/data.js';
import { measure } from '../src/text.js';
import { axisDomain } from '../src/axes.js';
import { texts } from './helpers.js';

const cross = (svg) => JSON.parse(svg.match(/data-cross='([^']*)'/)[1]);
const yLabels = (svg) => [...svg.matchAll(/class="pa-axis pa-axis-y"[\s\S]*?<\/g>/g)].flatMap((m) => texts(m[0]));

// ── números ─────────────────────────────────────────────────────────────────

test('num: lee "1.234,5", "12,5%", "-$ 3.000"; símbolos sueltos o hexadecimal no son números', () => {
  for (const s of [' ', '%', '$', '0x10', 'Infinity', '-', '']) assert.ok(Number.isNaN(num(s)), JSON.stringify(s));
  assert.deepEqual(['-$ 3.000', '12,5%', '1.234,5', '1e3'].map(num), [-3000, 12.5, 1234.5, 1000]);
});

test('formatCompact y formatNumber: redondeo a la unidad siguiente, sin notación científica', () => {
  assert.equal(formatCompact(999999), '1 M');
  assert.equal(formatCompact(-999999, 'en'), '−1M');
  assert.equal(formatCompact(1500), '1,5 mil');
  assert.ok(!/e/.test(formatNumber(1e21)));
});

test('marcas: enteras sin ",0", fraccionarias con decimales, diminutas sin colapsar en 0', () => {
  const f = makeFormat(undefined, 'es', [0.1, 2.1]).tick(0.5);
  assert.deepEqual([0, 0.5, 1, 1.5, 2].map(f), ['0', '0,5', '1', '1,5', '2']);
  assert.deepEqual([1, 1.5].map(makeFormat(undefined, 'en', [0.1, 2.1]).tick(0.5)), ['1', '1.5']);
  assert.deepEqual([600, 1200.5].map(makeFormat({ decimals: 1 }, 'es', [590, 612]).tick(5)), ['600', '1.200,5']);
  assert.equal(makeFormat('percent', 'es', [0.01, 0.03]).tick(0.005)(0.02), '2%');
  assert.equal(makeFormat(undefined, 'en', [0, 2e-7]).tick(1e-7, [0, 1e-7, 2e-7])(1e-7), '0.0000001');
  assert.equal(makeFormat(undefined, 'es', [0.00001, 0.00002])(0.000012), '0,000012');
  assert.ok(smartDecimals(1e-7) >= 8);
});

test('miles de millones: una sola unidad por eje, sin "1.000,00 M"', () => {
  const f = makeFormat(undefined, 'es', [2e8, 1.1e9]);
  const ticks = [0, 2.5e8, 5e8, 7.5e8, 1e9, 1.25e9];
  assert.deepEqual(ticks.map(f.tick(2.5e8, ticks)), ['0', '250 M', '500 M', '750 M', '1.000 M', '1.250 M']);
  assert.ok([0, 5e8, 1e9].map(f.tick(5e8)).every((l) => !/,00/.test(l)), 'sin las marcas, la unidad sale de la mayor estimada');
  assert.deepEqual([0, 5e8, 1e9].map(makeFormat(undefined, 'en', [2e8, 1.1e9]).tick(5e8, [0, 5e8, 1e9])), ['0', '0.5B', '1B']);
  const data = ['A', 'B', 'C'].flatMap((s) => Array.from({ length: 8 }, (_, i) => ({ y: 2018 + i, s, v: 3e8 + i * 1e7 })));
  assert.ok(!yLabels(plot({ type: 'area', data, x: 'y', y: 'v', series: 's' })).some((t) => /,0 M/.test(t)));
});

test('x numérico entero ≥ 10.000 se compacta; bajo eso, enteros con separador', () => {
  const svg = plot({ type: 'line', data: Array.from({ length: 6 }, (_, i) => ({ x: i * 50000, v: i })), x: 'x', y: 'v' });
  assert.ok(/>\d+ mil</.test(svg) && !/>100\.000</.test(svg));
  assert.match(plot({ type: 'line', data: Array.from({ length: 6 }, (_, i) => ({ x: i * 1000, v: i })), x: 'x', y: 'v' }), />2\.000</);
});

test('yFormat escribe solo las marcas del eje; format sigue en etiquetas y tooltips', () => {
  const data = [2019, 2020, 2021, 2022, 2023].map((t, i) => ({ t, v: 1.5e9 * (1 + i / 4) }));
  const spec = { type: 'line', data, x: 't', y: 'v', width: 500, format: (v) => `US$ ${Math.round(v / 1e6)} millones` };
  const svg = plot({ ...spec, yFormat: (v) => `${v / 1e9}`, crosshair: false });
  assert.ok(yLabels(svg).includes('2') && !yLabels(svg).some((t) => t.startsWith('US$')));
  assert.match(svg, />US\$ 3000 millones</);
  assert.equal(plot(spec), plot({ ...spec, yFormat: undefined }));
  const b = plot({ type: 'column', data, x: 't', y: 'v', labels: false, width: 500, format: (v) => `${v} u.`, yFormat: (v) => `${v / 1e9} mil M` });
  assert.match(b, />3 mil M</);
  assert.match(b, /data-tip="[^"]*3000000000 u\./);
});

// ── fechas ──────────────────────────────────────────────────────────────────

test('fechas: rangos inválidos, bisiestos, zonas horarias y memo', () => {
  for (const s of ['2020-21', '2024-13', '2024-02-31', '2024-00']) assert.equal(isDateLike(s), false, s);
  assert.equal(isDateLike('2024-02-29'), true);
  assert.equal(parseDate('2024-03'), Date.UTC(2024, 2, 1));
  for (const s of ['2023-02-29', '1900-02-29', '2024-04-31', '0000-02-29']) assert.ok(Number.isNaN(parseDate(s)), s);
  assert.equal(parseDate('2000-02-29'), Date.UTC(2000, 1, 29));
  assert.equal(parseDate('2024-12-31'), Date.UTC(2024, 11, 31));
  assert.equal(parseDate('2024-03-01T10:00-03:00'), Date.UTC(2024, 2, 1, 13));
  assert.equal(parseDate('2024-03-01T10:00:00Z'), Date.UTC(2024, 2, 1, 10));
  assert.equal(parseDate('2024-03-01T10:00:00.250+05:30'), Date.UTC(2024, 2, 1, 4, 30, 0, 250));
  assert.equal(parseDate('2024-03-01T10:00'), Date.UTC(2024, 2, 1, 10));
  for (const s of ['2024-02-29', '2024-13', '2024-03-01T10:00-03:00']) assert.ok(Object.is(parseDate(s), parseDate(s)));
});

test('eje de tiempo por hora y por minuto: "HH:mm", la fecha al cambiar el día y tooltips con hora', () => {
  const { ticks, unit } = timeTicks(Date.UTC(2024, 2, 3, 6), Date.UTC(2024, 2, 4, 18), 6, 'es');
  assert.equal(unit, 'hour');
  assert.ok(ticks.length >= 4 && ticks.length <= 7);
  assert.ok(ticks.some((t) => /^\d{2}:\d{2}$/.test(t.label)) && ticks.some((t) => t.label === '4 mar'));
  assert.match(ticks[0].label, /^3 mar \d{2}:\d{2}$/);
  assert.equal(timeTicks(Date.UTC(2024, 0, 1, 9), Date.UTC(2024, 0, 1, 11), 6, 'en').unit, 'minute');
  assert.equal(dateUnit([Date.UTC(2024, 0, 1, 9), Date.UTC(2024, 0, 1, 10)]), 'hour');
  assert.equal(dateUnit([Date.UTC(2024, 0, 1, 9, 15)]), 'minute');
  assert.equal(formatDate(Date.UTC(2024, 0, 1, 9, 5), 'minute', 'es'), '1 ene 2024 09:05');
  const data = Array.from({ length: 24 }, (_, i) => ({ t: `2024-03-03T${String(i).padStart(2, '0')}:00`, v: i }));
  const svg = plot({ type: 'line', data, x: 't', y: 'v' });
  assert.equal(new Set(cross(svg).map((e) => e.t)).size, 24);
  assert.match(cross(svg)[5].t, /05:00$/);
  assert.ok((svg.match(/>\d{2}:\d{2}</g) || []).length >= 2);
});

test('pasos de 2 días y de siglos; años en pasos 1/2/5/10 (nunca 2001, 2004…)', () => {
  assert.ok(timeTicks(Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 11), 6).ticks.length >= 4);
  const cent = timeTicks(Date.UTC(1500, 0, 1), Date.UTC(2080, 0, 1), 6).ticks;
  assert.ok(cent.length <= 7);
  assert.deepEqual(cent.map((t) => t.label).slice(0, 2), ['1500', '1600']);
  const data = Array.from({ length: 12 }, (_, i) => ({ y: 2000 + i, v: i }));
  for (const width of [360, 520]) {
    const ys = [...plot({ type: 'line', data, x: 'y', y: 'v', width }).matchAll(/text-anchor="(?:middle|start|end)">(20\d\d)</g)].map((m) => +m[1]);
    const steps = new Set(ys.slice(1).map((y, i) => y - ys[i]));
    assert.ok(ys.length >= 2 && steps.size === 1 && [1, 2, 5, 10].includes([...steps][0]), `${width}: ${ys}`);
  }
});

/** Textos que se pisan en una misma línea base, con anclas reales y anchos medidos. */
function collisions(svg, gap = 2) {
  const out = [], rows = new Map();
  for (const m of svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"([^>]*)>([^<]*)<\/text>/g)) {
    const size = +(m[3].match(/font-size="([\d.]+)"/) || [0, 12])[1];
    const anchor = (m[3].match(/text-anchor="(\w+)"/) || [0, 'start'])[1];
    const w = measure(m[4], size);
    const x0 = anchor === 'middle' ? +m[1] - w / 2 : anchor === 'end' ? +m[1] - w : +m[1];
    if (!rows.has(m[2])) rows.set(m[2], []);
    rows.get(m[2]).push({ x0, x1: x0 + w, t: m[4] });
  }
  for (const row of rows.values()) {
    row.sort((a, b) => a.x0 - b.x0);
    for (let i = 1; i < row.length; i++) if (row[i].x0 < row[i - 1].x1 + gap) out.push(`${row[i - 1].t} | ${row[i].t}`);
  }
  return out;
}

test('eje de tiempo en un teléfono: sin rótulos que choquen, raleado a pasos del calendario', () => {
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  for (const width of [300, 420]) for (const [a, b] of [[2010 * 12, 2026 * 12 + 1], [2023 * 12, 2025 * 12 + 5]]) {
    const data = [];
    for (let t = a; t <= b; t++) data.push({ d: `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`, v: 10 + (t % 5) });
    assert.deepEqual(collisions(plot({ type: 'line', data, x: 'd', y: 'v', width })), [], `line ${width}`);
    const col = plot({ type: 'column', data, x: 'd', y: 'v', width, sort: 'none', labels: false });
    assert.deepEqual(collisions(col), [], `column ${width}`);
    const idx = [...col.matchAll(/fill="#55657D" font-size="12"[^>]*>([^<]+)</g)].map((m) => MES.indexOf(m[1].split(' ')[0]));
    const gaps = new Set(idx.slice(1).map((v, i) => (v - idx[i] + 12) % 12));
    assert.ok(gaps.size <= 1 && [...gaps].every((g) => [0, 1, 2, 3, 4, 6].includes(g)), `${width}: ${idx}`);
  }
});

// ── escalas ─────────────────────────────────────────────────────────────────

test('niceDomain: sin ruido de punto flotante; integer nunca da pasos < 1 ni 2,5', () => {
  assert.deepEqual(niceDomain(0, 0.3), { min: 0, max: 0.3, step: 0.1 });
  assert.deepEqual(niceDomain(-0.3, 0.1), { min: -0.3, max: 0.1, step: 0.1 });
  assert.equal(niceDomain(1e-9, 3e-9).max, 3e-9);
  assert.equal(niceDomain(0, 3, 6).step, 0.5);
  assert.deepEqual(niceDomain(0, 3, 6, { integer: true }), { min: 0, max: 3, step: 1 });
  assert.equal(niceDomain(0, 12, 5, { integer: true }).step, 2);
  assert.deepEqual(niceDomain(0, 0, 5, { integer: true }), { min: 0, max: 1, step: 1 });
  // Conteos: ni la línea ni el histograma ponen marcas en 0,5.
  const svg = plot({ type: 'line', data: [0, 2, 1, 3].map((n, i) => ({ m: `2024-0${i + 1}`, n })), x: 'm', y: 'n', height: 420 });
  assert.ok(!yLabels(svg).some((t) => /,5$/.test(t)));
  const hist = plot({ type: 'hist', data: [1, 2, 2, 3, 7].map((v) => ({ v })), x: 'v', height: 500 });
  assert.ok(!yLabels(hist).some((t) => /,5$/.test(t)));
});

test('escalas seguras con dominios no finitos; ticks lineales sin repetir lejos del cero', () => {
  assert.deepEqual(linear(NaN, NaN, 0, 1).ticks(), []);
  assert.deepEqual(linear(0, Infinity, 0, 1).ticks(1), []);
  assert.ok(linear(0, 10, 0, 1).ticks(1e-12).length <= 1001);
  assert.ok(linear(0, 10, 0, 1).ticks(0).length > 0);
  for (const [a, b] of [[NaN, NaN], [Infinity, -Infinity]]) assert.deepEqual(niceDomain(a, b), { min: 0, max: 1, step: 0.2 });
  assert.deepEqual(log(NaN, NaN, 0, 1).ticks(), []);
  const ld = logDomain(0, 0);
  assert.ok(Number.isFinite(ld.min) && ld.max > ld.min);
  assert.deepEqual(timeTicks(NaN, NaN).ticks, []);
  const t = linear(1e12, 1e12 + 5, 0, 1).ticks();
  assert.equal(new Set(t).size, t.length);
});

test('escala log: rango estrecho con ≥ 3 marcas; cada marca con su propia unidad', () => {
  const t = log(100, 200, 0, 1).ticks();
  assert.ok(t.length >= 3 && t.every((v) => v >= 100 && v <= 200));
  assert.deepEqual(log(1, 1000, 0, 1).ticks(), [1, 3, 10, 30, 100, 300, 1000]);
  const labs = yLabels(plot({ type: 'line', data: [{ x: 2020, y: 1 }, { x: 2021, y: 100 }, { x: 2022, y: 10000 }], x: 'x', y: 'y', yScale: 'log' }));
  assert.ok(labs.includes('1') && labs.includes('10 mil'), labs.join(' | ')); // no "0,001 mil"
});

// (de grid) la última marca del eje de valores siempre va rotulada

const axisX = (svg) => {
  const m = svg.match(/class="pa-axis pa-axis-x"[\s\S]*?<\/g><\/g>/);
  return m ? [...m[0].matchAll(/>([^<>]+)<\/text>/g)].map((x) => +x[1].replace(/\./g, '')) : [];
};

test('eje: la última marca de valores es el primer valor redondo sobre el máximo, y va rotulada (barras y dispersión en teléfono)', () => {
  const data = [{ n: 'Metropolitana', v: 7400741 }, { n: 'Valparaíso', v: 1896053 }, { n: 'Arica y Parinacota', v: 244569 }];
  const full = (v) => Math.round(v).toLocaleString('de-DE');
  for (const width of [358, 1000]) {
    const nums = axisX(plot({ type: 'bar', horizontal: true, data, x: 'n', y: 'v', labels: true, axis: true, width, format: full }));
    assert.ok(nums.length >= 2 && nums.at(-1) >= 7400741, `${width}: ${nums}`);
  }
  const sc = Array.from({ length: 12 }, (_, i) => ({ a: i * 913457, b: i }));
  assert.ok(axisX(plot({ type: 'scatter', data: sc, x: 'a', y: 'b', width: 340, xFormat: full })).at(-1) >= 11 * 913457);
});

test('escala log: dominio 1-2-5 sin décadas vacías', () => {
  const d = logDomain(16, 141);
  assert.deepEqual([d.min, d.max], [10, 200]);
  assert.deepEqual(log(d.min, d.max, 0, 1).ticks(), [10, 20, 50, 100, 200]);
});

test('ejes y texto: marcas suficientes, sin encimarse, y el SVG crece antes que cortar', () => {
  const D = Date.UTC, labels = (a, b, n) => timeTicks(a, b, n).ticks.map((t) => t.label);
  // Seis semanas no se quedan con una sola marca («ene 2024»); diez segundos, tampoco.
  assert.equal(labels(D(2023, 11, 10), D(2024, 0, 25), 6).length, 7);
  assert.deepEqual(labels(D(2024, 2, 5, 10), D(2024, 2, 5, 10, 0, 10), 4), ['5 mar 10:00:00', '10:00:05', '10:00:10']);
  assert.ok(axisDomain([3, 47], { nice: false, count: 3 }).ticks.length >= 3);
  // Formatos: unidad legible, cero sin unidad, centavos y valores cercanos.
  const marks = (f, v, t) => t.map(makeFormat(f, 'es', v).tick(t[1] - t[0], t));
  assert.deepEqual(marks('compact', [1240], [0, 250, 500, 1000]), ['0', '250', '500', '1.000']);
  assert.equal(marks({ decimals: 1 }, [67000], [0, 20000])[0], '0');
  assert.deepEqual(marks({ decimals: 0 }, [2], [0, 0.5, 1]), ['0', '0,5', '1']);
  assert.equal(makeFormat('currency', 'en', [0.00025, 0.003])(0.00025), '$0.00025');
  assert.equal(makeFormat(undefined, 'es', [1521000, 1551000])(1551000), '1,551 M');
  // Archivo al 90%: las cifras son tabulares y las en negrita miden más.
  assert.ok(measure('0', 100) >= 54 && measure('60', 100, 700) > measure('60', 100) && measure('J', 100) >= 50);
  // Un alto pedido muy bajo: las marcas del eje y no se enciman y las filas no se cortan.
  const pts = Array.from({ length: 9 }, (_, i) => ({ a: i, v: i * i }));
  const ys = [...plot({ type: 'ecdf', data: pts, x: 'v', height: 180, title: 'T', source: 'S' }).match(/<g class="pa-axis pa-axis-y">.*?<\/g>/)[0].matchAll(/ y="([\d.]+)"/g)].map((m) => +m[1]);
  assert.ok(ys.length > 1 && ys.every((y, i) => !i || Math.abs(y - ys[i - 1]) >= 12), String(ys));
  const h = (s) => +/height="([\d.]+)"/.exec(plot(s))[1];
  const tab = { type: 'table', data: pts };
  assert.equal(h({ ...tab, height: 160 }), Math.ceil(h(tab)));
  const many = pts.flatMap((p) => Array.from({ length: 30 }, (_, k) => ({ ...p, s: 'Serie ' + k })));
  assert.ok(h({ type: 'line', data: many, x: 'a', y: 'v', series: 's', legend: 'right' }) > 30 * 22);
});

test('un dominio a medias se rechaza con su arreglo; una medida que no es número no deja NaN', () => {
  const base = { data: [{ x: 1, y: 2, r: 1 }, { x: 3, y: 5, r: 2 }, { x: 4, y: 4, r: 3 }], x: 'x', y: 'y', locale: 'en' };
  for (const type of ['scatter', 'line', 'bar', 'hist']) for (const yDomain of [[0, null], [1], [], 'x', { min: 0 }]) {
    const r = safePlot({ ...base, type, yDomain });
    assert.equal(r.ok, false);
    assert.match(r.errors[0].message, /`yDomain` needs both ends/);
    assert.match(r.errors[0].fix, /yDomain: \[0, 100\]/);
  }
  assert.ok(safePlot({ ...base, type: 'scatter', yDomain: [0, 10], xDomain: null }).ok);
  for (const v of ['x', null, NaN, {}, '42']) assert.doesNotMatch(safePlot({ ...base, type: 'bubble', size: 'r', maxRadius: v, height: '300' }).svg, /NaN/);
});
