// Barras y columnas, baseline, dumbbell y bump/slope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, schema, lint } from '../src/index.js';
import { plot as dumbbellOnly } from '../src/types/dumbbell.js';
import { measure } from '../src/text.js';
import { texts, tips, count } from './helpers.js';

const rowKeys = (svg) => [...svg.matchAll(/class="pa-db-row" data-key="([^"]+)"/g)].map((m) => m[1]);

// ── barras ──────────────────────────────────────────────────────────────────

test('bar: la etiqueta de una barra negativa no pisa la de su categoría', () => {
  const svg = plot({ type: 'bar', data: [{ a: 'x', v: -5 }, { a: 'y', v: -2 }], x: 'a', y: 'v' });
  const yOf = (t) => +new RegExp(`<text[^>]* y="([\\d.]+)"[^>]*>${t}<`).exec(svg)[1];
  assert.ok(yOf('x') - yOf('−5') >= 12);
});

test('bar: highlight de una serie atenúa las demás en barras agrupadas', () => {
  const data = [{ a: 'x', s: 'p', v: 3 }, { a: 'y', s: 'p', v: 2 }, { a: 'x', s: 'q', v: 3 }];
  assert.ok(plot({ type: 'bar', data, x: 'a', y: 'v', series: 's', highlight: 'q' }).includes('#D2CEC7'));
});

test('bar: un valor que falta no es un cero (missingMark, missingLabel)', () => {
  const data = [{ r: 'A', s: 'Census', v: 10 }, { r: 'A', s: 'Survey', v: null }, { r: 'B', s: 'Census', v: 5 }, { r: 'B', s: 'Survey', v: 6 }];
  const svg = plot({ type: 'bar', data, x: 'r', y: 'v', series: 's', missingMark: 'n/a', locale: 'en' });
  assert.match(svg, /data-tip="A\nSurvey: no data"/);
  assert.match(svg, />n\/a</);
  assert.match(plot({ type: 'bar', data, x: 'r', y: 'v', series: 's', missingLabel: 's/d' }), /Survey: s\/d/);
});

test('bar 100%: format recibe la fracción, la descripción habla de partes y el «100%» del eje cabe', () => {
  const d = [{ c: 'X', s: 'a', v: 1 }, { c: 'X', s: 'b', v: 2 }];
  assert.match(plot({ type: 'bar', horizontal: true, stack: 'percent', data: d, x: 'c', y: 'v', series: 's', format: (v) => `${(v * 100).toFixed(1)} pct` }), /a: 33\.3 pct/);
  const desc = plot({ type: 'bar', data: [{ a: 'x', v: 1, s: 'p' }, { a: 'x', v: 3, s: 'q' }], x: 'a', y: 'v', series: 's', stack: 'percent' }).match(/<desc[^<]*/)[0];
  assert.ok(!desc.includes('400%') && desc.includes('100%'));
  // Regresión: la marca «100%» del eje horizontal no se sale por la derecha.
  const regiones = ['Biobío', 'Araucanía', 'Ñuble', 'Maule'];
  const canal = regiones.flatMap((region, i) => ['Tienda', 'Online'].map((c, j) => ({ region, c, v: 300 + ((i * 37 + j * 91) % 260) })));
  const svg = plot({ type: 'bar', data: canal, x: 'region', y: 'v', series: 'c', stack: 'percent', horizontal: true, title: 'Canal' });
  const W = +svg.match(/viewBox="0 0 ([\d.]+)/)[1];
  const m = /<text x="([\d.]+)"[^>]*text-anchor="middle"[^>]*>100%</.exec(svg);
  assert.ok(m && +m[1] + measure('100%', 12) / 2 / 1.05 <= W + 0.5);
});

test('top ≤ 0 o no numérico se ignora (bar, wordcloud, bump)', () => {
  const d = [{ a: 'a', v: 1 }, { a: 'b', v: 3 }, { a: 'c', v: 2 }];
  const bd = [{ x: '1', y: 1, s: 'a' }, { x: '2', y: 2, s: 'a' }, { x: '1', y: 2, s: 'b' }, { x: '2', y: 1, s: 'b' }];
  const bump = (t) => plot({ type: 'bump', data: bd, x: 'x', y: 'y', series: 's', top: t }).replace(/pa\w+-/g, '');
  for (const top of [-1, 0, 'x']) {
    assert.ok(!plot({ type: 'bar', data: d, x: 'a', y: 'v', top }).includes('Otros'), `bar top ${top}`);
    assert.match(plot({ type: 'wordcloud', data: d.map((r) => ({ word: r.a, n: r.v })), text: 'word', value: 'n', top }), />b</);
    assert.equal(bump(top), bump(undefined), `bump top ${top}`);
  }
  assert.ok(plot({ type: 'bar', data: d, x: 'a', y: 'v', top: 2 }).includes('Otros'));
});

test('bar: con xTicks cada N las etiquetas usan el espacio de N categorías (no se recortan)', () => {
  const M = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const data = [24, 25].flatMap((yy) => M.map((m, i) => ({ m: `${m}. ${yy}`, v: 100 + i })));
  const svg = plot({ type: 'column', data, x: 'm', y: 'v', sort: 'none', width: 358, labels: false, xTicks: { every: 4 } });
  const shown = [...svg.matchAll(/fill="#4A5975" font-size="12"[^>]*>([a-z][^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(shown, ['ene. 24', 'may. 24', 'sep. 24', 'ene. 25', 'may. 25', 'sep. 25']);
});

// ── baseline ────────────────────────────────────────────────────────────────

const bdata = [['Arica', 87], ['Tarapacá', 112], ['Antofagasta', 131], ['Biobío', 78]].map(([r, v]) => ({ r, v }));
const bbase = { type: 'bar', data: bdata, x: 'r', y: 'v', baseline: 100, width: 720, locale: 'es' };
// Columnas: M x,yBase V… Q x,yEnd — dónde parte y dónde termina cada una.
const cols = (svg) => [...svg.matchAll(/<g class="pa-m" data-tip="([^"\n]+)\n?[^"]*"><rect[^>]*\/><path d="M[\d.]+,([\d.]+)V[\d.]+Q[\d.]+,([\d.]+)/g)].map((m) => ({ c: m[1], y0: +m[2], y1: +m[3] }));

test('baseline: las columnas divergen desde una sola línea, proporcionales a la distancia', () => {
  const c = cols(plot(bbase));
  assert.equal(c.length, 4);
  assert.equal(new Set(c.map((k) => k.y0)).size, 1, 'todas parten de la base');
  const up = c.find((k) => k.c === 'Antofagasta'), down = c.find((k) => k.c === 'Biobío');
  assert.ok(up.y1 < up.y0 && down.y1 > down.y0);
  assert.ok(Math.abs((up.y0 - up.y1) / (down.y1 - down.y0) - 31 / 22) < 0.12);
});

test('baseline: etiquetas, tooltips, eje y refLines en la escala original', () => {
  const svg = plot({ ...bbase, labels: false, refLines: [{ y: 120, label: 'Meta' }], baselineLabel: 'Chile' });
  assert.match(svg, /data-tip="Antofagasta\n131 · 1\.º de 4"/);
  assert.ok(!/>31</.test(svg) && !/>−22</.test(svg));
  for (const t of ['Meta · 120', 'Chile · 100', '140', '80']) assert.ok(svg.includes(`>${t}<`), t);
  assert.match(plot(bbase), />131</);
});

test('baseline: en barras horizontales el rótulo de la base no pisa la primera barra (también en teléfono)', () => {
  for (const width of [720, 358]) {
    const svg = plot({ ...bbase, horizontal: true, baselineLabel: 'Chile', width });
    const label = /<text x="[\d.]+" y="([\d.]+)"[^>]*>Chile · 100</.exec(svg);
    const firstBar = Math.min(...[...svg.matchAll(/<g class="pa-m"[^>]*><path d="M[\d.]+,([\d.]+)/g)].map((m) => +m[1]));
    assert.ok(label && +label[1] < firstBar, `${width}`);
  }
});

test('baseline: valida, false quita la línea, las barras apiladas la ignoran', () => {
  assert.deepEqual(safePlot({ ...bbase, baselineLabel: 'Chile' }).warnings, []);
  assert.ok(!/Chile · 100/.test(plot({ ...bbase, baselineLabel: false })));
  const stacked = { type: 'bar', data: ['a', 'b'].flatMap((s) => bdata.map((d) => ({ ...d, s }))), x: 'r', y: 'v', series: 's', stack: true };
  assert.equal(plot({ ...stacked, baseline: 100 }), plot(stacked));
});

// ── dumbbell ────────────────────────────────────────────────────────────────

// Esperanza de vida al nacer (CELADE), hombres y mujeres, tres años censales.
const life = [
  { year: '1920', sex: 'Men', v: 30.9 }, { year: '1920', sex: 'Women', v: 32.21 },
  { year: '1952', sex: 'Men', v: 52.95 }, { year: '1952', sex: 'Women', v: 56.83 },
  { year: '1982', sex: 'Men', v: 67.55 }, { year: '1982', sex: 'Women', v: 74.55 },
];
const db = { type: 'dumbbell', data: life, x: 'year', y: 'v', series: 'sex', locale: 'en', format: { decimals: 1 } };

test('dumbbell: una fila por categoría en orden, una línea y un punto por serie; bajo a la izquierda, alto a la derecha', () => {
  const svg = plot(db);
  assert.deepEqual(rowKeys(svg), ['1920', '1952', '1982']);
  assert.equal(count(svg, /<circle [^>]*stroke-width="1.5"\/>/g), 6);
  assert.equal(count(svg, /stroke-linecap="round"/g), 3);
  assert.match(svg, /text-anchor="end"[^>]*>30\.9</);
  assert.match(svg, /text-anchor="start"[^>]*>32\.2</);
});

test('dumbbell: diff escribe último − primero con signo y nombra su columna; sort gap ordena', () => {
  const svg = plot({ ...db, diff: 'Women − men' });
  const t = texts(svg);
  for (const v of ['Women − men', '+1.3', '+3.9', '+7.0']) assert.ok(t.includes(v), v);
  assert.ok(tips(svg).includes('1982\nMen: 67.5\nWomen: 74.5\nWomen − men: +7.0'));
  assert.deepEqual(rowKeys(plot({ ...db, sort: 'gap', highlight: '1952' })), ['1982', '1952', '1920']);
  // En un teléfono no se pierde ninguna fila ni la diferencia.
  const phone = plot({ ...db, width: 340, diff: true });
  assert.equal(rowKeys(phone).length, 3);
  assert.ok(texts(phone).includes('+7.0'));
});

test('dumbbell: un valor que falta nunca es un cero', () => {
  const svg = plot({ ...db, data: [...life, { year: '1992', sex: 'Men', v: null }, { year: '1992', sex: 'Women', v: null }, { year: '2002', sex: 'Women', v: 79.7 }] });
  const t = texts(svg);
  assert.ok(t.includes('no data') && t.includes('79.7'));
  assert.ok(rowKeys(svg).includes('2002'));
});

test('dumbbell: xDomain, zero, format y xFormat en el eje de valores', () => {
  assert.ok(texts(plot({ ...db, xDomain: [0, 80] })).includes('80'));
  assert.ok(texts(plot({ ...db, zero: true })).includes('0'));
  const t = texts(plot({ ...db, format: (v) => v.toFixed(1), xDomain: [0, 80] }));
  assert.ok(t.includes('74.5') && t.includes('20') && !t.includes('20.0'), 'las marcas conservan sus decimales');
  assert.ok(texts(plot({ ...db, xDomain: [0, 80], xFormat: (v) => `${v} y` })).includes('40 y'));
});

test('dumbbell: necesita series; alias, schema y entrada por tipo', () => {
  assert.equal(safePlot({ ...db, series: undefined }).ok, false);
  assert.match(plot({ ...db, type: 'pesas' }), /data-pa-type="dumbbell"/);
  assert.ok(schema.properties.type.enum.includes('dumbbell') && schema.properties.diff);
  assert.equal(dumbbellOnly(db), plot(db));
});

// ── bump / slope ────────────────────────────────────────────────────────────

const yrs = [2018, 2020, 2022, 2024];
const level = { Minería: 90, Comercio: 70, Servicios: 75, Turismo: 30, Agro: 50 };
const grow = { Minería: -12, Comercio: 6, Servicios: 1, Turismo: 15, Agro: 2 };
const bumpData = Object.keys(level).flatMap((s) => yrs.map((y, i) => ({ y, s, v: level[s] + grow[s] * i })));
const bump = { type: 'bump', data: bumpData, x: 'y', y: 'v', series: 's', width: 640, locale: 'en' };

test('bump: el 1.º arriba, nombres en ambos extremos, puestos ganados y perdidos; top N', () => {
  const svg = plot(bump);
  assert.match(svg, />1\. Minería</);
  assert.match(svg, /data-tip="Comercio\n2024: #1 \(88\)"/);
  assert.match(svg, />▲2</); // Turismo: 5.º → 3.º
  assert.match(svg, />▼4</); // Minería: 1.º → 5.º
  const top = plot({ ...bump, top: 2 });
  assert.match(top, />below 2</);
  assert.doesNotMatch(top, /data-tip="Agro/); // nunca estuvo entre los 2 primeros
});

test('bump: slope con extremos, rangos dados, angosto, highlight, skins; necesita series', () => {
  assert.equal(count(plot({ ...bump, type: 'slope' }), /data-tip="Minería/g), 2);
  const ranked = plot({ type: 'bump', data: [{ t: 'a', s: 'X', r: 2 }, { t: 'a', s: 'Y', r: 1 }, { t: 'b', s: 'X', r: 1 }, { t: 'b', s: 'Y', r: 2 }], x: 't', rank: 'r', series: 's', locale: 'en' });
  assert.match(ranked, /data-tip="X\nb: #1"/);
  assert.match(plot({ ...bump, width: 358 }), />1\. Comercio</);
  assert.match(plot({ ...bump, highlight: 'Turismo' }), /#D2CEC7/i);
  const sk = plot({ ...bump, skins: [{ colors: { Turismo: '#d69a2e' } }, { when: 'html.classic', colors: { Turismo: '#7a6420' } }] });
  assert.match(sk, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#7a6420/);
  assert.equal(safePlot({ type: 'bump', data: bumpData, x: 'y', y: 'v' }).ok, false);
});

test('slope: el valor en el eje, «nombre valor» en ambos extremos; `scale: "rank"` vuelve al puesto', () => {
  const svg = plot({ ...bump, type: 'slope' });
  assert.ok(texts(svg).includes('88') && texts(svg).includes('Comercio'));
  assert.match(svg, /data-tip="Comercio\n2024: 88\nChange: \+18"/);
  assert.doesNotMatch(svg, />1\. /);
  assert.match(plot({ ...bump, type: 'slope', scale: 'rank' }), />1\. Minería</);
});

const ventas = [{ region: 'Biobío', ventas: 1240 }, { region: 'Ñuble', ventas: 610 }, { region: 'Araucanía', ventas: 880 }];

test('barras ordenadas de mayor a menor y etiquetadas', () => {
  const svg = plot({ type: 'bar', data: ventas, x: 'region', y: 'ventas' });
  const iB = svg.indexOf('>Biobío<'), iA = svg.indexOf('>Araucanía<'), iN = svg.indexOf('>Ñuble<');
  assert.ok(iB < iA && iA < iN);
  assert.ok(svg.includes('>1.240<'));
});

test('stackGap: px between stacked segments; 0 joins them; default 2', () => {
  const data = ['a', 'b', 'c'].flatMap((s, i) => [{ k: 'x', s, v: 10 + i }, { k: 'y', s, v: 5 + i }]);
  const base = { type: 'bar', data, x: 'k', y: 'v', series: 's', stack: true, horizontal: true };
  assert.equal(plot({ ...base, stackGap: 2 }), plot(base));
  const segs = (s) => [...s.matchAll(/<path d="M([\d.]+),[\d.]+H([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  const z = segs(plot({ ...base, stackGap: 0 }));
  assert.ok(z.some(([a], i) => z.some(([, b], j) => j !== i && Math.abs(a - b) < 0.02)));
  const vert = { ...base, horizontal: false };
  assert.notEqual(plot({ ...vert, stackGap: 0 }), plot(vert));
  assert.ok(lint({ ...base, stackGap: -1 }).errors.some((e) => e.code === 'enum-stackGap'));
});

// ── orden, «Otros», rótulos ─────────────────────────────────────────────────

const order = (svg) => [...new Set(tips(svg).map((t) => t.split('\n')[0]))];
const rows = (o) => Object.entries(o).map(([c, v]) => ({ c, v }));

test('bar: meses, días y tramos conservan su orden; sort y top lo cambian', () => {
  const data = rows({ mar: 30, ene: 40, abr: 80, feb: 60 });
  assert.deepEqual(order(plot({ type: 'bar', data, x: 'c', y: 'v' })), ['ene', 'feb', 'mar', 'abr']);
  assert.deepEqual(order(plot({ type: 'bar', data, x: 'c', y: 'v', sort: 'desc' })), ['abr', 'feb', 'ene', 'mar']);
  assert.deepEqual(order(plot({ type: 'bar', data: rows({ '65+': 9, '0-14': 1, '15-64': 5 }), x: 'c', y: 'v' })), ['0-14', '15-64', '65+']);
  assert.deepEqual(order(plot({ type: 'bar', data, x: 'c', y: 'v', order: ['abr', 'ene', 'feb', 'mar'] })), ['abr', 'ene', 'feb', 'mar']);
});

test('bar: un «Otros» de los datos se suma a la cola y va al final; un promedio se recalcula', () => {
  const t = tips(plot({ type: 'bar', data: rows({ Otros: 50, a: 40, b: 30, c: 20, d: 10 }), x: 'c', y: 'v', top: 2 }));
  assert.deepEqual(t, ['a\n40', 'b\n30', 'Otros\n80']);
  assert.ok(tips(plot({ type: 'bar', data: rows({ a: 10, b: 9, c: 2, d: 4 }), x: 'c', y: 'v', top: 2, aggregate: 'mean' })).includes('Otros\n3'));
  const many = Array.from({ length: 60 }, (_, i) => ({ c: `ciudad ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(97 + (i >> 3))}`, v: 20 + (i % 7) }));
  const r = safePlot({ type: 'bar', data: many, x: 'c', y: 'v', aggregate: 'mean' });
  assert.ok(!r.svg.includes('Otros') && r.svg.includes('y 35 categorías más') && r.warnings.some((w) => w.code === 'bars-cut'));
});

test('bar: rótulos con los mismos decimales; «1 categoría» en singular', () => {
  const t = texts(plot({ type: 'bar', data: rows({ x: 47, y: 2.98, z: 19.8 }), x: 'c', y: 'v' }));
  for (const v of ['47,0', '3,0', '19,8']) assert.ok(t.includes(v), v);
  assert.match(plot({ type: 'bar', data: rows({ x: 3 }), x: 'c', y: 'v' }), /en 1 categoría\./);
});

test('nombres largos: columnas, líneas y mapas de calor los escriben todos', () => {
  const names = ['Subsecretaría de Desarrollo Regional', 'Ministerio de Vivienda y Urbanismo', 'Dirección General de Aguas', 'Servicio Nacional de Turismo', 'Corporación de Fomento'];
  const data = names.map((c, i) => ({ c, v: 50 - i * 9, k: 'A' }));
  for (const width of [360, 720]) for (const spec of [{ type: 'column', x: 'c', y: 'v' }, { type: 'line', x: 'c', y: 'v' }, { type: 'heatmap', x: 'c', y: 'k', value: 'v' }]) {
    const t = texts(plot({ data, width, ...spec })).join('|');
    for (const n of names) assert.ok(t.includes(n.split(' ')[0]), `${spec.type} ${width}: ${n}`);
  }
});

test('bar: los rótulos de dos líneas de referencia no se pisan; la meta sobre el máximo se ve', () => {
  const data = rows({ a: 574, b: 310 });
  const spec = { type: 'bar', data, x: 'c', y: 'v', refLines: [{ y: 600, label: 'Meta' }, { y: 620, label: 'Media' }] };
  const box = (svg, t) => { const m = new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${t}<`).exec(svg); assert.ok(m, t); return [+m[1], +m[2]]; };
  for (const horizontal of [false, true]) {
    const svg = plot({ ...spec, horizontal }), a = box(svg, 'Meta · 600'), b = box(svg, 'Media · 620');
    assert.ok(Math.abs(a[1] - b[1]) >= 14 || Math.abs(a[0] - b[0]) > 60);
  }
});

test('bar: annotations nombra una categoría; yScale log avisa', () => {
  for (const horizontal of [false, true]) assert.ok(texts(plot({ type: 'bar', data: rows({ a: 5, b: 3 }), x: 'c', y: 'v', horizontal, annotations: [{ x: 'b', label: 'Nueva ley' }] })).includes('Nueva ley'));
  assert.ok(safePlot({ type: 'bar', data: rows({ a: 5, b: 3 }), x: 'c', y: 'v', yScale: 'log' }).warnings.some((w) => w.code === 'bar-log'));
});

// ── variantes ───────────────────────────────────────────────────────────────

const mt = [{ c: 'a', v: 10, t: 12 }, { c: 'b', v: 8, t: 6 }, { c: 'd', v: 5, t: 5 }];

test('lollipop, line y target: marcas, leyenda y tooltip', () => {
  assert.equal(count(plot({ type: 'bar', data: mt, x: 'c', y: 'v', mark: 'lollipop' }), /<circle /g), 3);
  const svg = plot({ type: 'bar', data: mt, x: 'c', y: 'v', line: 't', labelsFor: { t: 'Meta' } });
  assert.ok(texts(svg).includes('Meta') && tips(svg).includes('a\n10\nMeta: 12'));
  assert.equal(count(svg, /<circle /g), 3);
  assert.ok(tips(plot({ type: 'bar', data: mt, x: 'c', y: 'v', target: 't', horizontal: true })).includes('b\n8\nT: 6 (133%)'));
  const w = safePlot({ type: 'bar', data: mt.map((r) => ({ ...r, t: r.t * 100 })), x: 'c', y: 'v', line: 't' }).warnings.find((k) => k.code === 'bar-line-scale');
  assert.match(w.fix, /subplots/);
});

test('band: barras de error dadas; un sum no inventa intervalo', () => {
  const data = mt.map((r) => ({ ...r, lo: r.v - 1, hi: r.v + 2 }));
  assert.ok(tips(plot({ type: 'bar', data, x: 'c', y: 'v', band: { lower: 'lo', upper: 'hi', label: 'IC 90%' } })).includes('a\n10 (IC 90%: 9–12)'));
  assert.ok(!/IC 95/.test(plot({ type: 'barplot', data: [...mt, ...mt], x: 'c', y: 'v', estimator: 'sum' })));
});

test('pareto: de mayor a menor, acumulado hasta 100% en un solo eje', () => {
  const svg = plot({ type: 'bar', data: rows({ a: 10, b: 50, c: 40 }), x: 'c', y: 'v', pareto: 80 });
  assert.deepEqual(tips(svg), ['b\n50\n% acumulado: 50%', 'c\n40\n% acumulado: 90%', 'a\n10\n% acumulado: 100%']);
  assert.match(svg, /2 categorías mayores suman 90% de 100/);
});

const lk = ['p1', 'p2'].flatMap((q, i) => ['Mal', 'Regular', 'Bien'].map((a, j) => ({ q, a, n: [[2, 4, 4], [6, 2, 2]][i][j] })));

test('stack diverging: la neutra partida en cero, sumas positivas a los dos lados, el orden de `order`', () => {
  const spec = { type: 'bar', data: lk, x: 'q', y: 'n', series: 'a', stack: 'diverging', order: ['Mal', 'Regular', 'Bien'] };
  const svg = plot(spec), t = texts(svg);
  for (const v of ['20%', '40%', '60%']) assert.ok(t.includes(v), v);
  assert.ok(!t.some((x) => x.startsWith('−')));
  assert.deepEqual(order(svg), ['p1', 'p2']);
  assert.ok(safePlot({ ...spec, order: ['Mal', 'Bien'] }).warnings.some((w) => w.code === 'diverging-order'));
  assert.ok(safePlot({ ...spec, facet: 'q' }).ok);
});

test('marimekko y funnel: anchos por total, porcentaje del inicio y del paso anterior', () => {
  const mk = plot({ type: 'bar', data: lk.map((r) => ({ ...r, n: r.q === 'p1' ? r.n * 3 : r.n })), x: 'q', y: 'n', series: 'a', stack: 'marimekko' });
  assert.ok(tips(mk).some((t) => t.startsWith('p1\nTotal: 30 (75%)')));
  const f = plot({ type: 'bar', data: rows({ Visitas: 200, Registro: 50, Pago: 25 }), x: 'c', y: 'v', mark: 'funnel' }), t = texts(f);
  for (const v of ['100%', '25%', '13%', '50%']) assert.ok(t.includes(v), v);
  assert.deepEqual(order(f), ['Visitas', 'Registro', 'Pago']);
});

test('slope: el rótulo derecho cabe, no se pierden series en silencio, fechas con nombre de mes y refLines', () => {
  const mk = (names, xs) => names.flatMap((s, i) => xs.map((x, j) => ({ x, s, v: 30 + i * 7 + j * 5 })));
  const base = { type: 'slope', x: 'x', y: 'v', series: 's', width: 360 };
  const svg = plot({ ...base, data: mk(['Norte', 'Sur', 'Este', 'Oeste'], [2015, 2025]) });
  const [, x, v] = svg.match(/>Oeste<\/text><text x="([\d.]+)"[^>]*>(\d+)</);
  assert.ok(+x + measure(v, 12, 700) * 1.05 <= 360);
  const many = plot({ ...base, data: mk(Array.from({ length: 25 }, (_, i) => `C${i + 1}`), [2015, 2025]) });
  assert.equal(count(many, /class="pa-bump-s"/g), 25);
  const d = plot({ ...base, data: mk(['A', 'B'], ['2024-01', '2024-02']), refLines: [{ y: 33, label: 'Meta' }] });
  assert.match(d, />ene 2024</);
  assert.match(d, />Meta · 33</);
});

test('bump: la destacada que termina bajo las N lleva su nombre y su puesto real', () => {
  const data = Array.from({ length: 9 }, (_, i) => [[1, i === 8 ? 99 : 50 - i], [2, 50 - i]].map(([x, v]) => ({ x, s: `C${i + 1}`, v }))).flat();
  assert.match(plot({ type: 'bump', data, x: 'x', y: 'v', series: 's', top: 3, highlight: 'C9' }), />9\. C9</);
});

test('bar: las cifras que no caben sobre sus columnas dejan su lugar al eje; `labels: true` escribe las que no se pisan', () => {
  const data = Array.from({ length: 16 }, (_, i) => ({ a: 2010 + i, v: 12000 + i * 531 }));
  const spec = { type: 'column', data, x: 'a', y: 'v' };
  const figures = (s) => (s.match(/font-weight="600"[^>]*>\d\d\.\d{3}</g) || []).length;
  assert.equal(figures(plot({ ...spec, width: 360 })), 0);
  assert.match(plot({ ...spec, width: 360 }), />20 mil</);
  assert.equal(figures(plot({ ...spec, width: 1100 })), 16);
  const some = figures(plot({ ...spec, width: 360, labels: true }));
  assert.ok(some > 3 && some < 16, String(some));
});

test('bar: `labels: true` también en barras agrupadas; sin ningún dato va al final y dice «sin dato»', () => {
  const data = [['A', 'x', 31], ['A', 'y', 42], ['B', 'x', 53], ['B', 'y', 64]].map(([c, s, v]) => ({ c, s, v }));
  for (const horizontal of [true, false]) for (const v of [31, 42, 53, 64]) assert.match(plot({ type: 'bar', data, x: 'c', y: 'v', series: 's', labels: true, horizontal }), new RegExp(`font-size="11"[^>]*>${v}<`));
  const rows = [['A', 3], ['B', null], ['C', -2]].map(([c, v]) => ({ c, v }));
  const svg = plot({ type: 'bar', data: rows, x: 'c', y: 'v', horizontal: true });
  assert.ok(svg.indexOf('>C</text>') < svg.indexOf('>B</text>'));
  const st = plot({ type: 'bar', data: [...data, { c: 'Z', s: 'x', v: null }], x: 'c', y: 'v', series: 's', stack: true });
  assert.match(st, />sin dato<\/text>/);
});

test('columnas apiladas y marimekko: la leyenda al costado va en el orden de las partes', () => {
  const data = ['A', 'B'].flatMap((c) => ['uno', 'dos', 'tres'].map((s, i) => ({ c, s, v: i + 2 })));
  const at = (o) => { const s = plot({ type: 'bar', data, x: 'c', y: 'v', series: 's', width: 720, ...o }); return s.indexOf('>uno<') < s.indexOf('>tres<'); };
  for (const stack of [true, 'percent', 'marimekko']) { assert.equal(at({ stack, legend: 'right' }), false); assert.equal(at({ stack }), true); }
  assert.equal(at({ stack: true, legend: 'right', horizontal: true }), true);
});

test('bar + line: un rótulo sobre una barra lleva fondo; waterfall en columnas nombra todos los pasos', () => {
  const data = [['Ene', 320, 200], ['Feb', 290, 350]].map(([m, v, t]) => ({ m, v, t }));
  const svg = plot({ type: 'column', data, x: 'm', y: 'v', line: 't', width: 480 });
  assert.equal((svg.match(/<rect[^>]*height="14"[^>]*rx="3"/g) || []).length, 1);
  const steps = ['Ventas', 'Costo directo', 'Remuneraciones', 'Arriendo', 'Otros ingresos', 'Impuestos'];
  const wf = plot({ type: 'waterfall', data: steps.map((p, i) => ({ p, v: i ? -50 : 900 })), x: 'p', y: 'v', width: 420, horizontal: false });
  for (const p of steps) assert.ok(wf.includes(`>${p}</text>`), p);
});

test('column: un «sin dato» que no cabe a lo ancho va de pie, y no apaga las cifras que sí caben', () => {
  const data = Array.from({ length: 12 }, (_, i) => ({ a: 2010 + i, v: i === 4 ? null : 20 + i }));
  const svg = plot({ type: 'column', data, x: 'a', y: 'v', width: 480 });
  assert.match(svg, /rotate\(-90 [^>]*>sin dato</);
  assert.match(svg, />31<\/text>/);
});

test('exclude quita una categoría aunque no haya serie; top deja las N mayores en cualquier orden', () => {
  const data = [['r', 'v'], ['Maule', 60], ['Ñuble', 40], ['Biobío', 90]];
  assert.ok(!texts(plot({ type: 'bar', data, x: 'r', y: 'v', exclude: ['Maule'] })).includes('Maule'));
  const six = [['c', 'v'], ['f', 60], ['a', 10], ['d', 40], ['b', 20], ['e', 50], ['c', 30]];
  const t = texts(plot({ type: 'bar', data: six, x: 'c', y: 'v', top: 3, sort: 'asc' }));
  assert.ok(['d', 'e', 'f'].every((c) => t.includes(c)) && !t.includes('a'), t.join('|'));
});

test('dashedFrom con categorías: desde esa en adelante; count no cuenta celdas vacías', () => {
  const data = ['Q1', 'Q2', 'Q3', 'Q4'].map((q, i) => ({ q, v: i + 1 }));
  assert.match(safePlot({ type: 'bar', data, x: 'q', y: 'v', dashedFrom: 'Q3' }).description, /Q3, Q4/);
  const t = tips(plot({ type: 'bar', data: [{ c: 'a', v: 1 }, { c: 'a', v: null }, { c: 'b', v: 2 }], x: 'c', y: 'v', aggregate: 'count' }));
  assert.ok(t.every((s) => !/2/.test(s)), t.join(' / '));
});

test('waterfall: una meta alta entra en el eje; un paso repetido tras un subtotal es otro paso', () => {
  const t = texts(plot({ type: 'waterfall', data: [['p', 'v'], ['Inicio', 60], ['Sube', 40], ['Baja', -20]], x: 'p', y: 'v', refLines: [{ y: 500, label: 'Meta' }] }));
  assert.ok(t.some((s) => /^\d+$/.test(s) && +s >= 400), t.join('|'));
  const twice = [['p', 'v'], ['Ventas', 100], ['Costos', -30], ['Margen', 70], ['Costos', -20], ['Final', 50]];
  assert.equal(texts(plot({ type: 'waterfall', data: twice, x: 'p', y: 'v', total: ['Margen', 'Final'] })).filter((s) => s === 'Costos').length, 2);
});

test('lint: barras que no parten de cero o se cortan, y una fecha en refLines', () => {
  const codes = (o) => lint({ type: 'bar', data: [['c', 'v'], ['a', 10], ['b', 40]], x: 'c', y: 'v', ...o }).warnings.map((w) => w.code);
  assert.ok(codes({ yDomain: [20, 50] }).includes('bar-domain'));
  assert.ok(codes({ yDomain: [0, 30] }).includes('bar-domain'));
  assert.ok(!codes({ yDomain: [0, 50] }).includes('bar-domain'));
  assert.ok(codes({ data: [['c', 'v'], [2019, 1], [2020, 2]], refLines: [{ x: 2020, label: 'Ley' }] }).includes('refline-x'));
});
