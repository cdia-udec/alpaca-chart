// Distribuciones y relaciones: hist, kde, ecdf, regplot, box/violin/strip/swarm/point,
// radar, corr/clustermap, pairplot y dotplot. La galería completa está en gallery.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, resolve, schema } from '../src/index.js';
import { beeswarm } from '../src/charts/categorical.js';
import { correlations, clusterTree } from '../src/charts/corr.js';
import { notas, salarios, estudio, paisesSint, barrios } from '../examples/specs-stats.js';
import { texts, tips, valid, count } from './helpers.js';
import { histogram, kde, naturalBounds, fiveNumber, estimate } from '../src/stats.js';

const skinned = (svg, color) => assert.match(svg, new RegExp(`html\\.classic \\.pa-skin-[a-z0-9]+\\{[^}]*${color}`));
const heightOf = (svg) => +svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];

// ── hist, kde, ecdf, regplot ───────────────────────────────────────────────
test('hist, kde, ecdf y regresión: cada variante dibuja un SVG válido', () => {
  const specs = [
    ...['layer', 'stack', 'dodge', 'fill'].map((multiple) => ({ type: 'hist', data: notas, x: 'nota', hue: 'modalidad', multiple })),
    ...['count', 'percent', 'density', 'probability'].map((stat) => ({ type: 'hist', data: notas, x: 'nota', stat, kde: true })),
    { type: 'hist', data: notas, y: 'nota', element: 'step' },
    { type: 'hist', data: salarios, x: 'sueldo', xScale: 'log', cumulative: true },
    ...['layer', 'stack', 'fill'].map((multiple) => ({ type: 'kde', data: salarios, x: 'sueldo', hue: 'area', multiple, rug: true })),
    { type: 'kde', data: salarios, x: 'sueldo', cumulative: true, xScale: 'log' },
    { type: 'ecdf', data: salarios, x: 'sueldo', hue: 'area', complementary: true },
    { type: 'regplot', data: estudio, x: 'horas', y: 'nota', order: 2 },
    { type: 'regplot', data: estudio, x: 'horas', y: 'nota', lowess: true, scatter: false },
    { type: 'regplot', data: paisesSint, x: 'ingreso', y: 'vida', hue: 'region', logx: true, annotate: true, locale: 'en' },
    { type: 'residplot', data: estudio, x: 'horas', y: 'nota', lowess: true },
    { type: 'jointplot', data: paisesSint, x: 'ingreso', y: 'vida', hue: 'region', xScale: 'log', marginal: 'kde' },
  ];
  for (const s of specs) valid(plot(s), `${s.type} ${s.multiple || s.stat || ''}`);
});

test('leyenda por grupo (hue) y legend: false; dominios exactos y _domains', () => {
  assert.ok(plot({ type: 'kde', data: salarios, x: 'sueldo', hue: 'area' }).includes('>Tecnología<'));
  assert.ok(!plot({ type: 'kde', data: salarios, x: 'sueldo', hue: 'area', legend: false }).includes('pa-legend'));
  const s = { type: 'regplot', data: estudio, x: 'horas', y: 'nota', xDomain: [0, 20], yDomain: [1, 7], _domains: {} };
  plot(s);
  assert.deepEqual([s._domains.x, s._domains.y], [[0, 20], [1, 7]]);
  const h = { type: 'hist', data: notas, x: 'nota', _domains: {} };
  plot(h);
  const vs = notas.map((r) => r.nota);
  assert.ok(h._domains.y[0] === 0 && h._domains.x[0] <= Math.min(...vs) && h._domains.x[1] >= Math.max(...vs));
});

test('regresión correcta: pendiente y R² en la descripción', () => {
  const svg = plot({ type: 'regplot', data: Array.from({ length: 20 }, (_, i) => ({ x: i, y: 2 * i + 1 })), x: 'x', y: 'y' });
  assert.match(svg, /R² 1,00/);
  assert.match(svg, /El ajuste sube/);
});

test('error útil cuando falta un campo', () => {
  for (const s of [{ type: 'hist', data: notas, x: 'puntaje' }, { type: 'regplot', data: estudio, x: 'horas', y: 'promedio' }, { type: 'box', data: notas, x: 'grupo', y: 'nota' }]) {
    assert.throws(() => plot(s), /Campos disponibles/, s.type);
  }
});

test('hist: un grupo sin valores > 0 en escala log no deja leyenda fantasma', () => {
  const data = [{ v: -1, g: 'neg' }, { v: 0, g: 'neg' }, { v: 1, g: 'pos' }, { v: 10, g: 'pos' }, { v: 100, g: 'pos' }];
  const svg = plot({ type: 'hist', x: 'v', hue: 'g', xScale: 'log', data, stat: 'percent', commonNorm: false });
  assert.ok(!svg.includes('>neg<') && !/NaN|undefined/.test(svg));
});

// ── box, violin, strip, swarm, point, radar ────────────────────────────────
const rows = [];
for (const [g, mu] of [['A', 10], ['B', 14], ['C', 8]]) for (let i = 0; i < 30; i++) rows.push({ g, h: i % 2 ? 'x' : 'y', v: mu + ((i * 37) % 11) - 5 });

test('box, violin, strip, swarm y point con hue, orientación y log', () => {
  for (const type of ['box', 'violin', 'strip', 'swarm', 'point']) {
    for (const extra of [{}, { hue: 'h' }, { x: 'v', y: 'g' }, { yScale: 'log', locale: 'en' }]) valid(plot({ type, data: rows, x: 'g', y: 'v', ...extra }), `${type} ${JSON.stringify(extra)}`);
  }
  valid(plot({ type: 'violin', data: rows, x: 'g', y: 'v', hue: 'h', split: true, inner: 'quartiles' }), 'violin split');
  valid(plot({ type: 'point', data: rows, x: 'g', y: 'v', estimator: 'median', errorbar: 'sd' }), 'point median');
});

test('yDomain se respeta y _domains informa el dominio usado; legend: false', () => {
  const _domains = {};
  const svg = plot({ type: 'box', data: rows, x: 'g', y: 'v', hue: 'h', yDomain: [0, 30], _domains, legend: false });
  assert.deepEqual(_domains.y, [0, 30]);
  assert.ok(!svg.includes('pa-legend'));
});

test('beeswarm no superpone puntos', () => {
  const pos = Array.from({ length: 80 }, (_, i) => 100 + ((i * 13) % 40));
  const off = beeswarm(pos, 4);
  for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) assert.ok(Math.hypot(pos[i] - pos[j], off[i] - off[j]) >= 8 - 1e-6);
});

test('radar en formato ancho y normalizado', () => {
  const wide = [{ nombre: 'A', vel: 10, fuerza: 200, precision: 0.8 }, { nombre: 'B', vel: 14, fuerza: 120, precision: 0.6 }];
  assert.ok(valid(plot({ type: 'radar', data: wide, axes: ['vel', 'fuerza', 'precision'], label: 'nombre', normalize: true })).includes('fuerza: 200'));
});

// ── swarm / strip: clamp, radio fijo, filas (DiffDistance) ─────────────────
const dots = (svg) => [...svg.matchAll(/<circle class="pa-m" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => ({ x: +m[1], y: +m[2], r: +m[3] }));
const runs = ['Casen 2024', 'Censo Agropecuario 2021', 'Registro tributario · SII', 'Comercio exterior'];
const rel = [];
runs.forEach((run, i) => {
  for (let k = 0; k < [3, 5, 30, 9][i]; k++) rel.push({ run, rel: 10 ** (-3 + i + (k % 6) * 0.02 + Math.floor(k / 6) * 0.3), title: `${run} #${k}` });
});
const dd = { type: 'swarm', data: rel, x: 'rel', y: 'run', order: runs, xScale: 'log', xDomain: [1e-4, 100], clamp: 'always', format: (v) => `${v}%`, radius: 4.2, fixedRadius: true, width: 920, locale: 'en', xLabel: '' };
const nameY = (svg, n) => +svg.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${n}</text>`))[1];

test('swarm fixedRadius: el radio se mantiene sin solapes y las filas crecen; rowHeight fija el paso', () => {
  const svg = plot(dd);
  const ds = dots(svg);
  assert.ok(ds.length === rel.length && ds.every((d) => d.r === 4.2));
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) assert.ok(Math.hypot(ds[i].x - ds[j].x, ds[i].y - ds[j].y) >= 2 * 4.2 - 0.05);
  const shrunk = plot({ ...dd, fixedRadius: undefined });
  assert.ok(dots(shrunk)[0].r < 4.2 && heightOf(svg) > heightOf(shrunk));
  // rowHeight, con o sin fixedRadius: filas a ese paso.
  for (const s of [{ ...dd, rowHeight: 30 }, { ...dd, fixedRadius: undefined, rowHeight: 60 }]) {
    const out = plot(s);
    assert.ok(Math.abs(nameY(out, 'Comercio exterior') - nameY(out, 'Casen 2024') - 3 * s.rowHeight) < 0.05);
  }
  assert.ok(dots(plot({ ...dd, rowHeight: 30 })).every((d) => d.r === 4.2));
  assert.ok(lint({ ...dd, type: 'strip' }).suggestions.some((s) => s.code === 'fixedradius-swarm'));
});

test('rowLine: una guía por categoría detrás de los puntos; "dashed" es 2 3; también vertical y en box', () => {
  const dashed = plot({ ...dd, rowHeight: 30, rowLine: 'dashed' });
  const g = dashed.match(/<g class="pa-rowlines">(.*?)<\/g>/s)[1];
  assert.equal(count(g, /<line /g), runs.length);
  assert.equal(count(g, /stroke-dasharray="2 3"/g), runs.length);
  assert.ok(dashed.indexOf('pa-rowlines') < dashed.indexOf('<circle class="pa-m"'));
  assert.doesNotMatch(plot({ ...dd, rowLine: true }).match(/<g class="pa-rowlines">(.*?)<\/g>/s)[1], /dasharray/);
  assert.doesNotMatch(plot(dd), /pa-rowlines/);
  assert.match(plot({ type: 'swarm', data: rel, x: 'run', y: 'rel', horizontal: false, rowLine: true, width: 700 }), /<g class="pa-rowlines"><line x1="([\d.]+)" x2="\1"/);
  assert.match(plot({ type: 'box', data: rel, x: 'rel', y: 'run', rowLine: 'dashed' }), /pa-rowlines/);
});

const diffs = [
  { source: 'Censo 2024', rel: 0.00002, title: 'Población, Arica', body: 'Published: 1\nRebuilt: 2' },
  { source: 'Censo 2024', rel: 0.5, title: 'A', body: 'a' },
  { source: 'Censo 2024', rel: 0.51, title: 'B', body: 'b' },
  { source: 'Casen 2024', rel: 3, title: 'C', body: 'c' },
  { source: 'SII', rel: 250, title: 'D', body: 'd' },
];
const sw = { type: 'swarm', data: diffs, x: 'rel', y: 'source', xScale: 'log', xDomain: [1e-4, 100], clamp: true, radius: 4.2, width: 920, locale: 'en', format: (v) => `${v}%`, tooltip: { title: 'title', text: 'body', replace: true } };

test('clamp en eje log: lo de fuera va al borde y las marcas extremas dicen ≤ / ≥ ("always" aunque nada salga)', () => {
  const svg = plot(sw);
  assert.ok(texts(svg).includes('≤ 0.0001%') && texts(svg).includes('≥ 100%'));
  const cx = dots(svg).map((d) => d.x);
  const xs = [...svg.matchAll(/<line x1="([\d.]+)" x2="\1" y1="[\d.]+" y2="[\d.]+" stroke="[^"]+"/g)].map((m) => +m[1]);
  assert.ok(Math.min(...cx) >= Math.min(...xs) - 1 && Math.max(...cx) <= Math.max(...xs) + 1, 'dentro del eje');
  const inside = texts(plot({ ...sw, data: diffs.filter((r) => r.rel <= 100) }));
  assert.ok(!inside.includes('≥ 100%') && inside.includes('100%'));
  // Un 0 en eje log recortado va al borde bajo, sin volver lineal el eje.
  assert.ok(texts(plot({ ...sw, data: [...diffs, { source: 'SII', rel: 0, title: 'Z', body: 'z' }] })).includes('≤ 0.0001%'));
  const always = texts(plot({ ...dd, data: rel.filter((r) => r.rel >= 1e-4 && r.rel <= 100) }));
  assert.ok(always.includes('≤ 0.0001%') && always.includes('≥ 100%'));
  assert.ok(lint({ ...sw, xDomain: undefined }).warnings.some((w) => w.code === 'clamp-no-domain'));
  assert.ok(lint({ ...dd, clamp: 'allways' }).errors.some((e) => e.code === 'enum-clamp'));
});

test('swarm: puntos que se tocan se apartan y cada uno lleva su fila en el tooltip (strip también)', () => {
  const svg = plot(sw);
  assert.ok(new Set(dots(svg).map((d) => d.y)).size > 3);
  assert.ok(tips(svg).includes('Población, Arica\nPublished: 1\nRebuilt: 2'));
  assert.ok(tips(plot({ ...sw, tooltip: undefined })).includes('Censo 2024\n0.5%'));
  assert.ok(tips(plot({ ...sw, type: 'strip' })).includes('C\nc'));
});

test('yLabelPosition "above": nombres sobre cada fila, justo encima de su punto más alto; el eje gana ancho', () => {
  const left = plot({ ...sw, width: 358 });
  const above = plot({ ...sw, width: 358, yLabelPosition: 'above' });
  const name = (svg) => svg.match(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>Casen 2024<\/text>/);
  assert.match(name(left)[0], /text-anchor="end"/);
  assert.ok(+name(above)[1] < +name(left)[1]);
  const firstGrid = (svg) => Math.min(...[...svg.matchAll(/<line x1="([\d.]+)" x2="\1"/g)].map((m) => +m[1]));
  assert.ok(firstGrid(above) < firstGrid(left) - 50);
  for (const type of ['swarm', 'strip']) {
    const svg = plot({ ...dd, type, width: 358, rowHeight: 40, yLabelPosition: 'above', fixedRadius: type === 'swarm' });
    const ys = runs.map((n) => nameY(svg, n));
    ys.forEach((y, i) => {
      const mine = dots(svg).filter((d) => d.y > y && d.y < (ys[i + 1] ?? Infinity));
      const gap = Math.min(...mine.map((d) => d.y - d.r)) - y;
      assert.ok(mine.length && gap >= 3.5 && gap <= 4.5, `${type} fila ${i}: ${gap}`);
    });
  }
});

// ── corr, clustermap, pairplot ─────────────────────────────────────────────
const cr = [
  { a: 1, b: 2, c: 9, d: 5, g: 'x' }, { a: 2, b: 4, c: 7, d: 5, g: 'y' }, { a: 3, b: 6, c: 8, d: 5, g: 'x' },
  { a: 4, b: 8, c: 4, d: 5, g: 'y' }, { a: 5, b: 11, c: 2, d: 5, g: 'x' }, { a: 6, b: 12, c: null, d: 5, g: 'y' },
];
const ab = (pairs) => pairs.map(([a, b]) => ({ a, b }));

test('correlations: Pearson, Spearman (empates promediados), p exacto, casos completos y columnas constantes', () => {
  const { r, n, p } = correlations(cr, ['a', 'b', 'c', 'd']);
  assert.ok(Math.abs(r[0][1] - 0.9948) < 1e-3 && r[0][1] === r[1][0] && p[0][1] < 0.01);
  assert.equal(n[0][2], 5); // c tiene un vacío
  assert.ok(Number.isNaN(r[0][3]) && Number.isNaN(r[3][3]), 'd no varía');
  assert.equal(correlations(cr, ['a', 'b'], 'spearman').r[0][1], 1);
  const t = correlations(ab([[1, 1], [2, 1], [2, 3], [3, 4], [4, 4]]), ['a', 'b'], 'spearman');
  assert.ok(Math.abs(t.r[0][1] - 8.25 / Math.sqrt(9.5 * 9)) < 1e-12);
  // p de la t de Student como scipy: pearsonr([1..5],[2,1,4,3,5]) → r 0,8, p 0,10409; n = 3, r = 0,5 → p = 2/3.
  const s = correlations(ab([[1, 2], [2, 1], [3, 4], [4, 3], [5, 5]]), ['a', 'b']);
  assert.ok(Math.abs(s.r[0][1] - 0.8) < 1e-12 && Math.abs(s.p[0][1] - 0.104088) < 1e-5);
  assert.ok(Math.abs(correlations(ab([[1, 1], [2, 3], [3, 2]]), ['a', 'b']).p[0][1] - 2 / 3) < 1e-9);
});

test('clusterTree: junta primero las variables más correlacionadas', () => {
  const t = clusterTree([[1, 0.9, 0.1], [0.9, 1, 0.2], [0.1, 0.2, 1]]);
  assert.deepEqual([...(t.left.left ? t.left : t.right).members].sort(), [0, 1]);
});

test('corr, clustermap y pairplot de la galería: sin avisos en teléfono y pantalla ancha, también en inglés', () => {
  for (const type of ['corr', 'clustermap', 'pairplot']) {
    const spec = { type, data: barrios, vars: ['ingreso', 'escolaridad', 'pobreza', 'densidad'], title: 't', source: 's' };
    for (const width of [360, 1200]) {
      const r = safePlot({ ...spec, width });
      assert.ok(r.ok && r.warnings.length === 0, `${type}/${width}: ${JSON.stringify(r.warnings)}`);
    }
    valid(plot({ ...spec, locale: 'en' }), type + '/en');
  }
});

test('corr: triángulo inferior por defecto, completo con cluster, y dendrograma', () => {
  const vars = ['ingreso', 'escolaridad', 'pobreza', 'densidad'];
  const cells = (svg) => count(svg, /class="pa-m"/g);
  const tree = /<path d="M[^"]+V[^"]+H/;
  assert.equal(cells(plot({ type: 'corr', data: barrios, vars })), 6);
  assert.equal(cells(plot({ type: 'corr', data: barrios, vars, triangle: 'full' })), 16);
  const cm = plot({ type: 'clustermap', data: barrios, vars });
  assert.equal(cells(cm), 16);
  assert.match(cm, tree);
  assert.match(cm, /agrupamiento jerárquico/);
  assert.doesNotMatch(plot({ type: 'corr', data: barrios, vars, cluster: true, dendrogram: false }), tree);
});

test('corr: descripción con el par más fuerte de cada signo, formato del idioma, alpha y matriz larga', () => {
  const r = safePlot({ type: 'correlation', data: cr, vars: ['a', 'b', 'c'], locale: 'en', title: 't', source: 's' });
  assert.equal(r.type, 'corr');
  assert.match(r.description, /Strongest positive: A and B \(1\.00\)/);
  assert.match(r.description, /Strongest negative: B and C \(−0\.93\)/);
  assert.match(plot({ type: 'corr', data: cr, vars: ['a', 'c'] }), /−0,92/);
  assert.match(plot({ type: 'corr', data: cr, vars: ['a', 'b', 'c'], alpha: 0.001 }), /no significativa/);
  const m = [{ x: 'A', y: 'B', r: 0.5 }, { x: 'A', y: 'C', r: -0.2 }, { x: 'B', y: 'C', r: 0.9 }];
  const long = safePlot({ type: 'corr', data: m, x: 'x', y: 'y', value: 'r', title: 't', source: 's' });
  assert.ok(long.ok);
  assert.match(long.description, /B y C \(0,90\)/);
  assert.match(long.description, /A y C \(−0,20\)/);
});

test('pairplot: paneles, hue, corner y límite de 6 variables', () => {
  const vars = ['ingreso', 'escolaridad', 'pobreza'];
  valid(plot({ type: 'pairplot', data: barrios, vars, kind: 'reg', diag: 'kde' }), 'reg+kde');
  valid(plot({ type: 'pairplot', data: barrios, vars, upper: 'scatter' }), 'upper scatter');
  assert.doesNotMatch(valid(plot({ type: 'pairplot', data: barrios, vars, corner: true })), /n = 120/, 'sin paneles de r');
  assert.match(plot({ type: 'pairplot', data: barrios, vars }), /n = 120/);
  const many = safePlot({ type: 'pairplot', data: barrios, title: 't', source: 's' });
  assert.ok(many.warnings.some((w) => w.code === 'pairplot-many'));
  assert.match(many.description, /6 variables/);
  assert.equal(resolve({ type: 'splom', data: barrios }).type, 'pairplot');
});

test('lint: corr y pairplot explican cómo corregir el spec', () => {
  const codes = (s) => { const r = lint({ title: 't', source: 's', ...s }); return [...r.errors, ...r.warnings, ...r.suggestions].map((x) => x.code); };
  const cases = [
    [{ type: 'corr', data: [{ a: 1, g: 'x' }, { a: 2, g: 'y' }] }, 'corr-vars'],
    [{ type: 'corr', data: cr, vars: ['a', 'g'] }, 'corr-numeric'],
    [{ type: 'corr', data: cr, vars: ['a', 'zz'] }, 'field'],
    [{ type: 'corr', data: cr }, 'corr-few-rows'],
    [{ type: 'corr', data: cr }, 'corr-constant'],
    [{ type: 'corr', data: cr, method: 'kendal' }, 'enum-method'],
    [{ type: 'corr', data: cr, alpha: 5 }, 'corr-alpha'],
    [{ type: 'pairplot', data: cr, diag: 'violin' }, 'enum-diag'],
  ];
  for (const [s, code] of cases) assert.ok(codes(s).includes(code), code);
  assert.ok(!codes({ type: 'clustermap', data: barrios, vars: ['ingreso', 'pobreza', 'densidad'] }).includes('unknown-option'));
  assert.throws(() => plot({ type: 'corr', data: [{ a: 1, g: 'x' }] }), /al menos dos campos numéricos/);
  for (const k of ['vars', 'method', 'triangle', 'cluster', 'alpha', 'diag', 'upper', 'corner']) assert.ok(schema.properties[k], k);
});

// ── dotplot ────────────────────────────────────────────────────────────────
const units = Array.from({ length: 40 }, (_, i) => ({ n: 'U' + i, v: 400 + ((i * 37) % 600), t: i % 3 ? 'Private' : 'State' }));
const dps = { type: 'dotplot', data: units, x: 'v', label: 'n', series: 't', bin: 50, width: 640, locale: 'en' };

test('dotplot: un punto por fila apilado en su intervalo, un tooltip cada uno; categorías, bins y alias', () => {
  const svg = plot(dps);
  assert.equal(count(svg, /<circle[^>]*fill-opacity/g), 40);
  assert.equal(count(svg, /class="pa-m"/g), 40);
  assert.match(svg, /data-tip="U1\nv: 437\nt: Private"/);
  const byX = new Map();
  for (const m of svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)) byX.set(m[1], [...(byX.get(m[1]) || []), m[2]]);
  assert.ok([...byX.values()].some((ys) => ys.length > 1 && new Set(ys).size === ys.length), 'se apilan');
  assert.equal(count(plot({ type: 'dotplot', data: [{ c: 'a' }, { c: 'a' }, { c: 'b' }], x: 'c' }), /<circle[^>]*fill-opacity/g), 3);
  assert.match(plot({ type: 'dot-plot', data: units, x: 'v', bins: 10 }), /data-pa-type="dotplot"/);
  assert.equal(safePlot({ type: 'dotplot', data: [{ v: 'x' }], x: 'nope' }).ok, false);
});

test('dotplot: ticks propios; highlight con anillo y el resto más claro', () => {
  const svg = plot({ ...dps, ticks: [[500, '$500k'], [900, '$900k']], highlight: 'U7' });
  for (const re of [/>\$500k</, />\$900k</, /stroke-width="1\.75"/, /fill-opacity="0\.3"/, />U7</]) assert.match(svg, re);
});

const inst = Array.from({ length: 24 }, (_, i) => ({ name: 'Inst ' + i, dropout: 5 + ((i * 7) % 30), chile: 18.4 }));
const dp = { type: 'dotplot', data: inst, x: 'dropout', bin: 2, label: 'name', width: 600, locale: 'en', format: (v) => `${v}%` };

test('dotplot refLines: línea rotulada detrás de los puntos, con su tooltip; el alto crece', () => {
  const svg = plot({ ...dp, refLines: [{ x: 18.4, label: 'Chile' }] });
  assert.ok(texts(svg).includes('Chile · 18.4%'));
  assert.ok(tips(svg).includes('Chile\n18.4%'));
  assert.ok(svg.indexOf('class="pa-refs"') < svg.indexOf('<circle'));
  assert.ok(heightOf(svg) > heightOf(plot(dp)));
  // Un campo: todas las filas deben coincidir; si no, no hay línea y lint lo dice.
  assert.ok(texts(plot({ ...dp, refLines: [{ x: 'chile', label: 'Chile', showValue: false }] })).includes('Chile'));
  const split = inst.map((r, i) => ({ ...r, chile: i % 2 ? 1 : 2 }));
  assert.doesNotMatch(plot({ ...dp, data: split, refLines: [{ x: 'chile', label: 'Chile' }] }), /pa-refs/);
  assert.ok(lint({ ...dp, data: split, refLines: [{ x: 'chile', label: 'Chile' }] }).warnings.some((w) => w.code === 'refline-field'));
  assert.ok(!lint({ ...dp, refLines: [{ x: 'chile', label: 'Chile' }] }).warnings.some((w) => w.code === 'refline-field'));
});

test('dotplot refLines: una referencia fuera de los datos ensancha el eje', () => {
  const svg = plot({ ...dp, refLines: [{ x: 80, label: 'Far' }] });
  const ref = +/class="pa-ref"[^>]*><line x1="([\d.]+)"/.exec(svg)[1];
  assert.ok(ref > Math.max(...[...svg.matchAll(/<circle cx="([\d.]+)"/g)].map((m) => +m[1])));
  assert.match(svg, /text-anchor="end"[^>]*>Far · 80%/);
});

test('dotplot refLines: dash (true = 3 3, patrón, otro = sólido) y showValue: false también en el tooltip', () => {
  const dash = (d) => plot({ ...dp, refLines: [{ x: 18.4, label: 'Chile', dash: d }] }).match(/stroke-dasharray="([^"]+)"/)?.[1];
  assert.equal(dash(true), '3 3');
  assert.equal(dash('4 2'), '4 2');
  assert.equal(dash('url(x)'), undefined);
  assert.equal(dash(undefined), undefined);
  const quiet = tips(plot({ ...dp, refLines: [{ x: 18.4, label: 'Chile', showValue: false }] }));
  assert.ok(quiet.includes('Chile') && !quiet.some((t) => t.startsWith('Chile') && /18/.test(t)));
  assert.ok(tips(plot({ ...dp, refLines: [{ x: 18.4, showValue: false }] })).includes('18.4%'));
});

test('dotplot dotRadius: el radio se mantiene aunque el intervalo sea más angosto, salvo que no quepa en el alto', () => {
  const narrow = { ...dp, bin: 0.2, width: 358 };
  const r = (svg) => +svg.match(/<circle[^>]* r="([\d.]+)"/)[1];
  assert.ok(r(plot(narrow)) < 2);
  assert.equal(r(plot({ ...narrow, dotRadius: 4 })), 4);
  const tall = Array.from({ length: 30 }, (_, i) => ({ name: 'T' + i, dropout: 5 }));
  assert.ok(r(plot({ ...dp, data: tall, dotRadius: 6, height: 140 })) < 6);
});

// ── skins y colores CSS ────────────────────────────────────────────────────
test('las opciones nuevas de swarm y dotplot pasan por skins y colores var()', () => {
  const two = (a, b) => [{ palette: [a] }, { when: 'html.classic', palette: [b] }];
  skinned(plot({ ...dd, rowHeight: 30, rowLine: 'dashed', skins: two('#d9714f', '#d52b1e') }), '#d52b1e');
  skinned(plot({ ...sw, skins: two('#d9714f', '#d52b1e') }), '#d52b1e');
  assert.match(plot({ ...dd, rowLine: 'dashed', palette: ['var(--rojo, #d9714f)'] }), /var\(--rojo, #d9714f\)/);
  skinned(plot({ ...dps, skins: [{ palette: ['#6e86c8', '#d9714f'] }, { when: 'html.classic', palette: ['#0b3f8c', '#d52b1e'] }] }), '#0b3f8c');
  const ref = plot({ ...dp, refLines: [{ x: 18.4, label: 'Chile', dash: true, color: '#6e86c8' }], skins: [{ palette: ['#6e86c8'] }, { when: 'html.classic', palette: ['#0b3f8c'], refLines: [{ x: 18.4, label: 'Chile', dash: true, color: '#0b3f8c' }] }] });
  assert.match(ref, /stroke-dasharray="3 3"/);
  assert.match(ref, /Chile · 18.4%/);
  skinned(ref, '#0b3f8c');
});

// (de audit-scales.test.js, F1)

test('histogram: con domain no cuenta lo de afuera; un valor justo en el borde va a la barra de arriba, bordes limpios', () => {
  assert.equal(histogram([1, 2, 3, 4, 5, 10], { domain: [2, 6], bins: 4 }).reduce((a, b) => a + b.count, 0), 4);
  const h = histogram([5, 5, 5]);
  assert.equal(h.find((b) => b.x0 === 4.5 && b.x1 === 5.5).count, 3); // un solo valor entero: su barra, centrada
  assert.ok(h.every((b) => String(b.x0).length < 8));
});

const runs2 = ['Censo', 'Casen', 'SII'];
const rel2 = runs2.flatMap((run, j) => Array.from({ length: 30 }, (_, i) => ({ run, rel: 10 ** (((i * 37 + j * 11) % 60) / 10 - 4) })));
const sw2 = { type: 'swarm', data: rel2, x: 'rel', y: 'run', xScale: 'log', xDomain: [1e-4, 100], clamp: 'always', radius: 4.2, fixedRadius: true, rowHeight: 30, xLabel: '', width: 920, locale: 'en' };

test('strip/swarm leanDots: the style goes once on the group; dots carry cx/cy (1 decimal), r and their tooltip', () => {
  // Sin el JSON-LD (igual en ambos): se compara el dibujo.
  const plain = plot({ ...sw2, meta: false }), lean = plot({ ...sw2, meta: false, leanDots: true });
  assert.doesNotMatch(plain, /pa-dots/);
  const dots = [...lean.matchAll(/<circle class="pa-m"[^>]*>/g)].map((m) => m[0]);
  assert.equal(dots.length, rel2.length);
  for (const d of dots) {
    assert.doesNotMatch(d, /\s(fill|stroke|fill-opacity|stroke-width|style)=/);
    assert.match(d, /cx="-?\d+(\.\d)?" cy="-?\d+(\.\d)?" r="[\d.]+" data-tip="/);
  }
  assert.match(lean, /<g class="pa-dots" fill="#[0-9A-Fa-f]{6}" fill-opacity="[\d.]+" stroke="#[0-9A-Fa-f]{6}" stroke-width="1">/);
  assert.match(lean, /\.pa-dots \.pa-m:hover\{stroke:currentColor/);
  assert.ok(lean.length < plain.length * 0.95, `${lean.length} vs ${plain.length}`);
  // Skins: the variable once per group, not per dot.
  const skins = [{ palette: ['#3a47b8'] }, { when: 'html.classic', palette: ['#0b3f8c'] }];
  const sk = plot({ ...sw2, meta: false, leanDots: true, skins });
  assert.equal(count(sk, /style="fill:var\(--pa-s0\)"/g), count(sk, /<g class="pa-dots"/g));
  const skPlain = plot({ ...sw2, meta: false, skins });
  assert.ok(sk.length < skPlain.length * 0.8, `${sk.length} vs ${skPlain.length}`);
  // strip, with hue: one group per run of the same color.
  const st = plot({ type: 'strip', data: rel2.map((r, i) => ({ ...r, h: i % 2 ? 'a' : 'b' })), x: 'rel', y: 'run', hue: 'h', leanDots: true });
  assert.ok(count(st, /<g class="pa-dots"/g) >= 2);
  assert.equal(count(st, /<circle class="pa-m"/g), rel2.length);
});

test('strip/swarm xLabelPosition "top": the value axis over the rows, same height', () => {
  const bottom = plot(sw2), top = plot({ ...sw2, xLabelPosition: 'top' });
  const h = (s) => /viewBox="0 0 \d+ ([\d.]+)"/.exec(s)[1];
  assert.equal(h(top), h(bottom));
  const tickY = (s) => +/<g class="pa-axis pa-axis-x">.*?<text[^>]*y="([\d.]+)"/.exec(s)[1];
  const dotY = (s) => Math.min(...[...s.matchAll(/<circle class="pa-m" cx="[\d.]+" cy="([\d.]+)"/g)].map((m) => +m[1]));
  assert.ok(tickY(top) < dotY(top), `${tickY(top)} < ${dotY(top)}`);
  assert.ok(tickY(bottom) > dotY(bottom));
  // With an axis title, it goes above the ticks.
  const titled = plot({ ...sw2, xLabel: 'Off by', xLabelPosition: 'top' });
  const ty = +/<text[^>]*y="([\d.]+)"[^>]*>Off by</.exec(titled)[1];
  assert.ok(ty < tickY(titled));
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

test('rendimiento: estadísticos con Float64Array, jerarquías anchas y categorías en Map', async () => {
  const { sortedNums, fiveNumber, median, ecdf } = await import('../src/stats.js');
  const { height } = await import('../src/hierarchy.js');
  assert.deepEqual([...sortedNums([3, NaN, -1, '2', 10, Infinity, 0])], [-1, 0, 3, 10]);
  assert.equal(median([5, 1, NaN, 3]), 3);
  const f = fiveNumber([1, 2, 3, 4, 100]);
  assert.deepEqual([f.whiskerLo, f.whiskerHi, f.outliers], [1, 4, [100]]);
  assert.ok(Array.isArray(ecdf([2, 1])) && Array.isArray(ecdf([2, 1])[0]));
  // Math.max(...hijos) desbordaba la pila con ~150 mil hijos.
  assert.equal(height({ children: Array.from({ length: 200000 }, () => ({ children: [] })) }), 1);
  // Línea con x categórico: posiciones por Map (antes indexOf por fila).
  const cats = Array.from({ length: 3000 }, (_, i) => ({ k: 'c' + i, v: i % 7 }));
  const t = performance.now();
  assert.match(plot({ type: 'line', data: cats, x: 'k', y: 'v' }), /<svg/);
  assert.ok(performance.now() - t < 2000);
});

test('refLines en hist, kde, ecdf, regplot; "mean" y "median" se calculan de los datos', () => {
  const data = Array.from({ length: 60 }, (_, i) => ({ v: i, w: (i * 7) % 31 }));
  for (const type of ['hist', 'kde', 'ecdf', 'regplot']) {
    const svg = plot({ type, data, x: 'v', ...(type === 'regplot' ? { y: 'w' } : {}), refLines: [{ x: 'mean' }, { x: 90, label: 'Meta' }], width: 720 });
    assert.match(svg, /Promedio · 29,5/, type);
    assert.match(svg, /Meta/, type);
  }
});

test('regplot sin puntos suficientes no inventa un ajuste; hist en paneles comparte los tramos', () => {
  const svg = plot({ type: 'regplot', data: [1, 2, 3, 4].map((w) => ({ v: 5, w })), x: 'v', y: 'w' });
  assert.match(svg, /Faltan puntos para un ajuste/);
  assert.doesNotMatch(svg, /R² =/);
  const data = Array.from({ length: 90 }, (_, i) => ({ v: i < 60 ? i / 10 : i * 3, g: i < 60 ? 'a' : 'b' }));
  const w = new Set(tips(plot({ type: 'hist', data, x: 'v', facet: 'g', locale: 'en' })).map((t) => t.split('\n')[0].split(' – ').map((x) => +x.replace(/,/g, ''))).filter((p) => p.length === 2 && p.every(Number.isFinite)).map(([a, b]) => b - a));
  assert.equal(w.size, 1);
});

test('point: `band` y `forest` (cuadrados, referencia, cifras parejas); una suma no lleva intervalo', () => {
  const data = [['A', 0.5, 0.4, 0.7, 10], ['B', 1.12, 0.9, 1.4, 40]].map(([s, rr, lo, hi, w]) => ({ s, rr, lo, hi, w }));
  const svg = plot({ type: 'point', data, x: 'rr', y: 's', band: { lower: 'lo', upper: 'hi' }, forest: true, size: 'w', xScale: 'log' });
  assert.ok(texts(svg).includes('0,50 (0,40–0,70)'));
  assert.match(svg, /class="pa-ref"/);
  assert.match(svg, /1 excluye el 1/);
  const sums = tips(plot({ type: 'point', data: [...data, ...data], x: 's', y: 'rr', estimator: 'sum' }));
  assert.ok(sums.length && sums.every((t) => !/IC/.test(t)));
});

test('histogram: short-range integers get one bar per value (the top one is not merged into the one below)', () => {
  const h = histogram([1, 1, 2, 3, 4, 4, 4, 5, 5]);
  assert.deepEqual(h.map((b) => b.count), [2, 1, 1, 3, 2]);
  assert.equal(h[0].x0, 0.5);
  assert.match(plot({ type: 'hist', data: [1, 1, 2, 3, 4, 4, 4, 5, 5].map((v) => ({ v })), x: 'v' }), /data-tip="4&#10;3|data-tip="4\n3/);
});

test('kde with bounds: no density outside, and the area is still 1', () => {
  const vs = Array.from({ length: 200 }, (_, i) => -Math.log(1 - (i + 0.5) / 200));
  const area = (d) => d.reduce((a, p, i) => (i ? a + ((p[1] + d[i - 1][1]) / 2) * (p[0] - d[i - 1][0]) : 0), 0);
  const d = kde(vs, { bounds: naturalBounds(0.01, 6), gridSize: 800, cut: 6 });
  assert.equal(d[0][0], 0);
  assert.ok(Math.abs(area(d) - 1) < 0.002);
  assert.ok(d[0][1] > 0.7, 'the edge does not fall to half its density');
  assert.ok(kde(vs, { bounds: [0, Infinity], extent: [-1, 3] })[0][1] === 0);
  assert.deepEqual(naturalBounds(0.2, 0.9, true), [0, 1]);
  assert.deepEqual(naturalBounds(-1, 2), [-Infinity, Infinity]);
});

test('box whiskers never go inside the box; the median interval covers at least 95%', () => {
  const f = fiveNumber([1, 1, 1, 100]);
  assert.ok(f.whiskerHi >= f.q3 && f.whiskerLo <= f.q1);
  assert.deepEqual(f.outliers, [100]);
  // n = 100: los órdenes 40 y 61 (cobertura binomial 96,5%); 41 y 60 daban 94,3%.
  const e = estimate(Array.from({ length: 100 }, (_, i) => i + 1), { estimator: 'median' });
  assert.deepEqual([e.lo, e.hi], [40, 61]);
});

test('box/point: years sort, a log scale leaves values ≤ 0 out with a warning, highlight colors its category', () => {
  const data = [2021, 2019, 2020].flatMap((a) => [1, 2, 3, 40].map((v) => ({ a, v: v * (a - 2018) })));
  const names = (svg) => [...svg.matchAll(/>(20\d\d)</g)].map((q) => q[1]);
  assert.deepEqual(names(plot({ type: 'point', data, x: 'a', y: 'v', meta: false })).slice(0, 3), ['2019', '2020', '2021']);
  const r = safePlot({ type: 'box', data: [...data, { a: 2020, v: 0 }], x: 'a', y: 'v', yScale: 'log' });
  assert.ok(r.warnings.some((w) => w.code === 'log-nonpositive'));
  const hl = (type) => plot({ type, data, x: 'a', y: 'v', highlight: '2020', meta: false });
  const pink = plot({ type: 'box', data, x: 'a', y: 'v', highlight: '2020', meta: false }).match(/stroke="(#[0-9A-Fa-f]{6})" stroke-width="2\.5"/g);
  assert.equal(new Set(pink).size, 2);
  assert.ok(hl('point').includes(pink.find((p, i) => pink.indexOf(p) === pink.lastIndexOf(p)).slice(8, 15)));
});

test('dotplot: integers sit on their value, tall stacks stay within the height; huge swarms stay fast', () => {
  const h = (svg) => +/height="([\d.]+)"/.exec(svg)[1];
  const skew = Array.from({ length: 3000 }, (_, i) => ({ v: Math.exp((i % 97) / 14), z: 'ab'[i % 2] }));
  assert.ok(h(plot({ type: 'dotplot', data: skew, x: 'v' })) < 520);
  assert.equal(h(plot({ type: 'dotplot', data: skew, x: 'v', height: 300 })), 300);
  const t0 = performance.now();
  plot({ type: 'swarm', data: Array.from({ length: 20000 }, (_, i) => ({ z: 'ab'[i % 2], v: Math.sin(i) * (i % 7) })), x: 'z', y: 'v' });
  assert.ok(performance.now() - t0 < 4000);
});

// ── Relaciones y grillas, segunda vuelta ───────────────────────────────────
const cloudOf = (n) => Array.from({ length: n }, (_, i) => ({ a: (i * 37) % 101, b: ((i * 53) % 97) + i / n, h: i, d: new Date(Date.UTC(2024, 0, 1 + (i % 200))).toISOString().slice(0, 10) }));

test('scatter: un hue numérico va en una rampa, también con facet, y el lint no habla de series', () => {
  const data = cloudOf(300).map((r) => ({ ...r, z: r.h % 2 ? 'x' : 'y' }));
  for (const extra of [{}, { facet: 'z' }]) {
    const svg = plot({ type: 'scatter', data, x: 'a', y: 'b', hue: 'h', ...extra });
    assert.equal((svg.match(/<linearGradient/g) || []).length, 1);
    assert.ok(+/height="([\d.]+)"/.exec(svg)[1] < 700);
  }
  assert.ok(!safePlot({ type: 'scatter', data, x: 'a', y: 'b', hue: 'h' }).warnings.some((w) => /series-max|scatter-colors/.test(w.code)));
});

test('scatter: fechas en x, con metas y dominio en fechas; regplot dice adónde ir', () => {
  const data = cloudOf(120);
  const svg = plot({ type: 'scatter', data, x: 'd', y: 'b', locale: 'en', refLines: [{ x: '2024-02-01', label: 'Opening' }] });
  assert.match(svg, />Jan 2024</);
  assert.match(svg, />Opening · /);
  assert.equal((plot({ type: 'scatter', data, x: 'd', y: 'b', xDomain: ['2024-01-01', '2024-01-10'] }).match(/<circle class="pa-m"/g) || []).length, 10);
  assert.match(safePlot({ type: 'regplot', data, x: 'd', y: 'b', locale: 'en' }).errors[0].fix, /scatter/);
});

test('scatter: connect: true une en el orden de los datos', () => {
  assert.match(plot({ type: 'scatter', data: cloudOf(8), x: 'a', y: 'b', connect: true }), /class="pa-link"/);
});

test('scatter: el nombre de un punto no queda bajo su anotación', () => {
  const data = [{ n: 'Uno', a: 1, b: 1 }, { n: 'Dos', a: 2, b: 3 }, { n: 'Tres', a: 3, b: 2 }];
  const svg = plot({ type: 'scatter', data, x: 'a', y: 'b', label: 'n', annotations: [{ x: 2, y: 3, label: 'Nota larga' }] });
  const at = (t) => { const m = new RegExp(`<text([^>]*)>${t}</text>`).exec(svg)[1]; return { x: +/ x="([\d.]+)"/.exec(m)[1], y: +/ y="([\d.]+)"/.exec(m)[1], end: /text-anchor="end"/.test(m) }; };
  const p = at('Dos'), q = at('Nota larga');
  assert.ok(Math.abs(p.y - q.y) > 11 || (p.end ? p.x <= q.x : p.x >= q.x + 40), JSON.stringify([p, q]));
});

test('corr: 60 variables caben en el ancho pedido', () => {
  const data = Array.from({ length: 30 }, (_, i) => Object.fromEntries(Array.from({ length: 60 }, (_, j) => ['v' + j, Math.sin(i * (j + 1))])));
  for (const width of [360, 720]) {
    const svg = plot({ type: 'corr', data, width });
    const right = Math.max(...[...svg.matchAll(/<rect x="([\d.]+)"[^>]*? width="([\d.]+)"/g)].map((m) => +m[1] + +m[2]));
    assert.ok(right <= width, `${width}: ${right}`);
  }
});

test('hexbin y regplot: tres marcas o más en un teléfono, y la leyenda de conteos sin repetir', () => {
  const data = cloudOf(80).map((r) => ({ ...r, a: 11 + r.a * 0.88 }));
  for (const type of ['regplot', 'hexbin']) {
    const axis = /pa-axis-x"[\s\S]*?<\/g><\/g>/.exec(plot({ type, data, x: 'a', y: 'b', width: 360 }))[0];
    assert.ok((axis.match(/<text/g) || []).length >= 3, type);
  }
});

test('pairplot con muchas filas: omite los puntos tapados y pesa mucho menos', () => {
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const data = { a: [], b: [], c: [] };
  for (let i = 0; i < 40000; i++) { const z = r() + r(); data.a.push(z); data.b.push(z + r()); data.c.push(r()); }
  const svg = plot({ type: 'pairplot', data, vars: ['a', 'b', 'c'], width: 480 });
  const dots = (svg.match(/h0/g) || []).length;
  assert.ok(dots > 1000 && dots < 60000, `${dots} puntos dibujados de 120.000`);
});

test('intervalos de confianza: cuantil exacto de la t con pocos datos', () => {
  for (const [n, level, t] of [[4, 0.99, 5.8409], [4, 0.95, 3.1824], [5, 0.95, 2.7764], [10, 0.95, 2.2622], [201, 0.95, 1.9719]]) {
    const vs = Array.from({ length: n }, (_, i) => i), mean = (n - 1) / 2, sd = Math.sqrt(vs.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
    const r = estimate(vs, { estimator: 'mean', errorbar: 'ci', level });
    assert.ok(Math.abs((r.hi - r.value) / (sd / Math.sqrt(n)) - t) < 3e-4, `n ${n}: ${(r.hi - r.value) / (sd / Math.sqrt(n))}`);
  }
});

test('hist xDomain: lo de fuera no se suma a la última barra', () => {
  const d = [5, 15, 25, 35, 45, 55, 65, 75, 85, 95, 99, 100, 101, 103, 105, 108, 109, 111, 150].map((x) => ({ x }));
  const t = tips(plot({ type: 'hist', data: d, x: 'x', binWidth: 10, xDomain: [0, 100] }));
  assert.match(t[t.length - 1], /(^|\D)3(\D|$)/);
  assert.ok(!t.some((s) => /(^|\D)10( |$|\n)/.test(s.split('\n')[1] ?? '')), t.join(' / '));
});

test('point: con yScale log, un intervalo que baja de cero no vuelve lineal la escala', () => {
  const data = Array.from({ length: 12 }, (_, i) => ({ g: 'ab'[i % 2], v: i % 5 ? 0.1 * i : 40 }));
  const at = (yScale) => texts(plot({ type: 'point', data, x: 'g', y: 'v', yScale }));
  assert.ok(!at('log').includes('0'));
  assert.notDeepEqual(at('log'), at('linear'));
  // La barra del intervalo llega al borde del eje: cortada antes, diría un límite que no es.
  const svg = plot({ type: 'point', data, x: 'g', y: 'v', yScale: 'log' }), foot = Math.max(...[...svg.matchAll(/<line[^>]*y1="([\d.]+)"/g)].map((m) => +m[1]));
  const bars = [...svg.matchAll(/<g class="pa-m"[^>]*><line[^>]*>/g)].map(([t]) => Math.max(...[...t.matchAll(/ y[12]="([\d.]+)"/g)].map((m) => +m[1])));
  assert.ok(bars.length === 2 && bars.every((b) => Math.abs(b - foot) < 1.5), `${bars} / ${foot}`);
});

test('regplot: un ajuste curvo no se describe sólo por sus puntas', () => {
  const data = Array.from({ length: 21 }, (_, i) => ({ x: i, y: -((i - 10) ** 2) }));
  assert.match(safePlot({ type: 'regplot', data, x: 'x', y: 'y', order: 2 }).description, /sube y luego baja/);
});
