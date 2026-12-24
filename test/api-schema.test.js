// La API que usan los agentes: plot / safePlot / safeDashboard, inferencia de tipo, errores
// con arreglo, lint, schema, toolDefinition, describe y la CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plot, safePlot, safeDashboard, lint, describe, toHTML, schema, dashboardSchema, toolDefinition, PlotError, resolve } from '../src/index.js';
import { didYouMean, editDistance, usedBy } from '../src/lint.js';
import { inferType } from '../src/infer.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'alpaca-chart.js');

const ventas = [{ region: 'Biobío', ventas: 1240 }, { region: 'Ñuble', ventas: 610 }, { region: 'Araucanía', ventas: 880 }];
const bars = [{ region: 'Biobío', ventas: 10 }, { region: 'Ñuble', ventas: 20 }, { region: 'Maule', ventas: 30 }];
const xy = [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 1 }];

const clean = (svg) => {
  assert.ok(svg.startsWith('<svg'), 'devuelve un SVG');
  assert.ok(!/NaN|Infinity/.test(svg), 'sin NaN / Infinity');
  assert.ok(!/>undefined<|undefined[ ,.)]/.test(svg), 'sin "undefined"');
  return svg;
};
/** Lanza un PlotError (no un TypeError) cuyo mensaje calza con `re` y trae pista. */
const plotError = (spec, re) => {
  assert.throws(() => plot(spec), (e) => {
    assert.ok(e instanceof PlotError, `se esperaba PlotError, llegó ${e.name}: ${e.message}`);
    if (re) assert.match(e.message, re);
    assert.ok(e.hint, 'trae una pista');
    return true;
  });
};
const all = (r) => [...r.errors, ...r.warnings, ...r.suggestions];
const codes = (r) => all(r).map((i) => i.code);
const issue = (r, code) => all(r).find((i) => i.code === code);

// ── Tipo y alias ────────────────────────────────────────────────────────────

test('tipo automático según los datos (lat/lon con mayúscula incluidos)', () => {
  assert.equal(safePlot({ data: ventas }).type, 'bar');
  assert.equal(safePlot({ data: [{ mes: '2024-01', v: 1 }, { mes: '2024-02', v: 2 }, { mes: '2024-03', v: 3 }] }).type, 'line');
  assert.equal(safePlot({ data: [{ a: 1.5, b: 2 }, { a: 2.5, b: 3 }] }).type, 'scatter');
  assert.equal(safePlot({ data: [{ source: 'A', target: 'B', v: 1 }] }).type, 'sankey');
  assert.equal(safePlot({ items: [{ label: 'x', value: 1 }] }).type, 'kpi');
  const geo = [{ Lat: -36.8, Lon: -73.05 }, { Lat: -33.4, Lon: -70.6 }];
  assert.equal(inferType({}, geo), 'pointmap');
  assert.ok(plot({ type: 'pointmap', data: geo, tiles: false }).includes('<svg'));
  // Y en los markers de un mapa: Lon/Lat dibujan lo mismo que lon/lat.
  const sq = (x) => `M${x},0L${x + 9},0L${x + 9},9L${x},9Z`;
  const map = { type: 'choropleth', geo: { paths: { a: sq(0), b: sq(10) } }, data: [{ id: 'a', v: 1 }, { id: 'b', v: 2 }], key: 'id', value: 'v', legend: false };
  const lower = plot({ ...map, markers: [{ lon: 5, lat: 5, label: 'P' }] });
  assert.ok(lower.includes('pa-markers'));
  assert.equal(plot({ ...map, markers: [{ Lon: 5, Lat: 5, label: 'P' }] }).replace(/pa[a-z0-9]+-d/g, ''), lower.replace(/pa[a-z0-9]+-d/g, ''));
});

test('el tipo con espacios o mayúsculas se reconoce; alias de seaborn', () => {
  const rows = [{ a: 'x', b: 1 }, { a: 'y', b: 2 }];
  assert.match(plot({ type: ' Bar ', data: rows, x: 'a', y: 'b' }), /^<svg/);
  assert.equal(safePlot({ type: 'Bar ', data: rows, x: 'a', y: 'b' }).type, 'bar');
  const d = [];
  for (const s of ['A', 'B']) for (let i = 0; i < 20; i++) d.push({ s, v: i + (s === 'B' ? 5 : 0) });
  assert.equal(safePlot({ type: 'boxplot', data: d, x: 's', y: 'v' }).type, 'box');
  assert.match(plot({ type: 'barplot', data: d, x: 's', y: 'v' }), /IC /); // barras de error en el tooltip
  assert.ok(plot({ type: 'countplot', data: d, x: 's' }).includes('>20<'));
  assert.equal(lint({ type: 'lmplot', data: d, x: 'v', y: 'v' }).type, 'regplot');
});

test('`color` literal (#hex, rgb()) es el color de la serie única, no un campo', () => {
  for (const type of ['scatter', 'line', 'bar', 'area']) {
    for (const color of ['#ff0000', 'rgb(255,0,0)']) assert.ok(plot({ type, data: xy, x: 'x', y: 'y', color }).includes(color), `${type} ${color}`);
  }
  for (const color of ['#ff0000', 'rgb(255,0,0)']) assert.ok(!lint({ type: 'line', data: xy, x: 'x', y: 'y', color }).errors.some((e) => e.code === 'field'), color);
  // Títulos de eje en false no escriben "false".
  assert.ok(!/>false</.test(plot({ type: 'scatter', data: xy, x: 'x', y: 'y', xLabel: false, yLabel: false })));
});

// ── Errores útiles y entrada degenerada ─────────────────────────────────────

test('error útil cuando falta un campo; safePlot no lanza y trae el arreglo', () => {
  assert.throws(() => plot({ type: 'bar', data: ventas, x: 'comuna', y: 'ventas' }), (e) => e instanceof PlotError && /Campos disponibles: "region", "ventas"/.test(e.message));
  const r = safePlot({ type: 'bar', data: ventas, x: 'comuna', y: 'ventas' });
  assert.equal(r.ok, false);
  assert.equal(r.svg, null);
  assert.ok(r.errors[0].fix.includes('region'));
});

test('safePlot y safeDashboard nunca lanzan con opciones de tipo equivocado, y cada aviso trae fix', () => {
  const rows = [{ a: 'x', b: 1 }, { a: 'y', b: 2 }];
  for (const [k, v] of [['title', {}], ['theme', { categorical: 5 }], ['refLines', 5], ['annotations', [null]]]) {
    for (const it of all(safePlot({ type: 'bar', data: rows, x: 'a', y: 'b', [k]: v }))) assert.ok(it.fix, `${k}: ${it.code} sin fix`);
  }
  assert.doesNotThrow(() => lint({ type: 'bar', data: rows, title: 5, theme: { categorical: 5 } }));
  const data = [{ region: 'N', v: 1 }, { region: 'S', v: 2 }];
  const ch = [{ type: 'bar', x: 'region', y: 'v' }];
  for (const d of [{ charts: 'x' }, { charts: {} }, { charts: [null] }, { kpis: 'a' }, { filters: 5, data, charts: ch }, { filters: [null], data, charts: ch }, { filters: ['a'], data: [1, 2], charts: ch }]) {
    let r;
    assert.doesNotThrow(() => { r = safeDashboard(d); }, JSON.stringify(d));
    for (const it of all(r)) assert.ok(it.fix, `${JSON.stringify(d)}: ${it.code} sin fix`);
  }
});

test('entrada degenerada → PlotError con pista, en el idioma pedido', () => {
  const sinNum = [{ g: 'a', v: null }, { g: 'b', v: '' }];
  const cases = [
    [{ type: 'sankey', data: [{ from: 'a', to: 'b', value: 0 }, { from: 'c', to: 'c', value: 5 }] }, /flujos positivos/],
    [{ type: 'sankey', locale: 'en', data: [{ from: 'a', to: 'a', value: 3 }] }, /no positive flows/],
    [{ type: 'sankey', data: [{ from: 'a', to: 'b', value: 3 }, { from: 'b', to: 'a', value: 2 }] }, /ciclo \(a → b → a\)/],
    [{ type: 'sankey', locale: 'en', data: [{ from: 'x', to: 'y', value: 1 }, { from: 'y', to: 'z', value: 1 }, { from: 'z', to: 'x', value: 1 }] }, /cycle/],
    [{ type: 'regplot', data: [{ x: null, y: null }, { x: null, y: null }], x: 'x', y: 'y' }, /valores numéricos/],
    [{ type: 'regplot', locale: 'en', data: [{ x: 'a', y: 1 }, { x: 'b', y: 2 }], x: 'x', y: 'y' }, /numeric values/],
    ...['box', 'violin', 'strip', 'swarm', 'point'].map((type) => [{ type, data: sinNum, x: 'g', y: 'v' }, /valores numéricos en `v`/]),
    [{ type: 'box', locale: 'en', data: sinNum, x: 'g', y: 'v' }, /No numeric values in `v`/],
    [{ type: 'radar', data: ['a', 'b', 'c'].map((axis) => ({ axis, value: null, series: 's' })), axis: 'axis', value: 'value', series: 'series' }, /valores numéricos/],
  ];
  for (const [spec, re] of cases) plotError(spec, re);
});

test('entrada rara que antes rompía dibuja limpio (Infinity, un valor por grupo, refLines objeto, kpi suelto)', () => {
  // Un DAG sí se dibuja.
  clean(plot({ type: 'sankey', data: [{ from: 'a', to: 'b', value: 3 }, { from: 'a', to: 'c', value: 2 }, { from: 'b', to: 'c', value: 1 }] }));
  const parts = [{ k: 'a', v: Infinity }, { k: 'b', v: 2 }, { k: 'c', v: 3 }];
  clean(plot({ type: 'donut', data: parts, label: 'k', value: 'v' }));
  clean(plot({ type: 'pie', data: parts, label: 'k', value: 'v' }));
  clean(plot({ type: 'chord', data: [{ from: 'a', to: 'b', value: Infinity }, { from: 'b', to: 'c', value: 2 }, { from: 'c', to: 'a', value: 1 }] }));
  clean(plot({ type: 'chord', matrix: [[0, Infinity, 2], [1, 0, 3], [2, 1, 0]], names: ['A', 'B', 'C'] }));
  clean(plot({ type: 'sankey', data: [{ from: 'a', to: 'b', value: Infinity }, { from: 'a', to: 'c', value: 2 }] }));
  // Un mapa de calor sin valores lo dice, sin "undefined".
  assert.match(clean(plot({ type: 'heatmap', data: [{ x: 'a', y: 'b', v: null }], x: 'x', y: 'y', value: 'v' })), /Ninguna celda/);
  // Violín con un valor por grupo, mezclado, o todos iguales: una marca por grupo.
  assert.ok((clean(plot({ type: 'violin', data: [{ g: 'a', v: 1 }, { g: 'b', v: 2 }], x: 'g', y: 'v' })).match(/class="pa-m"/g) || []).length >= 2);
  clean(plot({ type: 'violin', data: [{ g: 'a', v: 1 }, { g: 'a', v: 3 }, { g: 'a', v: 2 }, { g: 'b', v: 5 }], x: 'g', y: 'v' }));
  clean(plot({ type: 'violin', data: [{ g: 'a', v: 4 }, { g: 'a', v: 4 }, { g: 'b', v: 1 }, { g: 'b', v: 2 }], x: 'g', y: 'v' }));
  // refLines como objeto suelto funciona, y lint pide la lista.
  clean(plot({ type: 'box', data: [{ x: 'a', y: 1 }, { x: 'a', y: 3 }, { x: 'a', y: 2 }], x: 'x', y: 'y', refLines: { y: 2, label: 'Meta' } }));
  assert.match(issue(lint({ type: 'bar', data: [{ x: 'a', y: 1 }, { x: 'b', y: 3 }], x: 'x', y: 'y', refLines: { y: 2 } }), 'not-a-list').fix, /refLines: \[\{"y":2\}\]/);
  // kpi: un ítem como objeto, tendencias vacías y valores faltantes.
  clean(plot({ type: 'kpi', items: { label: 'Ventas', value: 3 } }));
  clean(plot({ type: 'kpi', items: [{ label: 'x', value: 5, trend: [null, null] }] }));
  assert.match(clean(plot({ type: 'kpi', items: [{ label: 'x', value: null }] })), /—/);
});

// ── describe, toHTML, schema, toolDefinition ────────────────────────────────

test('describe, HTML y definición de herramienta', () => {
  assert.match(describe({ type: 'bar', data: ventas, x: 'region', y: 'ventas' }), /Mayor: Biobío con 1\.240/);
  // Barras al 100%: habla de partes, no de totales que son todos 100%.
  const d = describe({ type: 'bar', data: [{ r: 'A', c: 'x', v: 3 }, { r: 'A', c: 'y', v: 1 }, { r: 'B', c: 'x', v: 1 }, { r: 'B', c: 'y', v: 1 }], x: 'r', y: 'v', series: 'c', stack: 'percent', locale: 'en' });
  assert.doesNotMatch(d, /100%\./);
  assert.match(d, /x is the largest share on average; highest in A \(75%\), lowest in B \(50%\)/);
  const html = toHTML([{ data: ventas, title: 'Uno' }, { data: ventas, title: 'Dos', theme: 'noche' }]);
  assert.ok(html.startsWith('<!doctype html>') && html.includes('pa-chart'));
  assert.equal(toolDefinition().name, 'plot');
  assert.equal(toolDefinition({ flavor: 'openai' }).type, 'function');
});

test('schema: data no es obligatoria, las opciones están declaradas y schema.json está al día', () => {
  assert.ok(!(schema.required || []).includes('data'));
  for (const k of ['legend', 'exclude', 'colorScale', 'cmap', 'colormap', 'col', 'missing', 'hole', 'endLabels', 'showValues', 'jitter', 'valueDomain', 'orient', 'bandwidth', 'thresholds', 'legendTitle', 'facetOrder', 'collapsed', 'collapsible', 'critical', 'weekends', 'layout', 'curveness', 'lat', 'lon', 'tiles', 'tilesKey', 'tileStyle', 'zoom', 'center', 'tileOpacity',
    'leanDots', 'subWidth', 'groupLabels', 'rowLabelWidth', 'stackGap', 'labelWidth', 'xLabelPosition', 'yLabelPosition']) {
    assert.ok(schema.properties[k], k);
  }
  assert.ok(schema.properties.type.enum.includes('pointmap'));
  assert.ok(schema.properties.layout.anyOf[0].enum.includes('clusters'));
  const json = JSON.parse(readFileSync(join(ROOT, 'schema.json'), 'utf8'));
  assert.ok(json.properties.colorScale && !json.required, 'schema.json regenerado');
  // El del tablero no exige charts: bastan los KPI.
  assert.equal(dashboardSchema.required, undefined);
  for (const k of ['order', 'note', 'font', 'palette', 'textScale']) assert.ok(dashboardSchema.properties[k], k);
  assert.ok(safeDashboard({ title: 't', kpis: [{ label: 'a', value: 3 }] }).ok);
});

// ── lint ────────────────────────────────────────────────────────────────────

test('lint sugiere y advierte; título y fuente son opcionales', () => {
  const many = Array.from({ length: 6 }, (_, i) => [{ t: 2020, s: 'S' + i, v: i }, { t: 2021, s: 'S' + i, v: i + 1 }]).flat();
  const r = lint({ type: 'line', data: many, x: 't', y: 'v', series: 's' });
  assert.ok(r.suggestions.some((w) => w.code === 'line-many'));
  assert.ok(!r.suggestions.some((w) => ['title', 'source', 'subtitle'].includes(w.code)));
  assert.ok(codes(lint({ type: 'donut', data: Array.from({ length: 9 }, (_, i) => ({ k: 'k' + i, v: i + 1 })) })).includes('donut-slices'));
  // pie recibe las revisiones de la dona.
  assert.ok(codes(lint({ type: 'pie', data: Array.from({ length: 8 }, (_, i) => ({ k: 'k' + i, v: i + 1 })), label: 'k', value: 'v' })).includes('donut-slices'));
  const neg = lint({ type: 'pie', data: [{ k: 'a', v: -1 }, { k: 'b', v: 2 }], label: 'k', value: 'v', locale: 'en' });
  assert.match(neg.errors.find((e) => e.code === 'negative').message, /Pies cannot/);
  // format.decimals fuera de rango es un error.
  assert.ok(lint({ type: 'bar', data: [{ x: 'a', y: 1 }, { x: 'b', y: 3 }], x: 'x', y: 'y', format: { decimals: 200 } }).errors.some((e) => e.code === 'format-decimals'));
  assert.equal(lint({ type: 'bar', data: [{ x: 'a', y: 1 }], x: 'x', y: 'y', format: { decimals: 2 } }).errors.length, 0);
});

test('lint: opciones desconocidas con "¿quisiste decir?"; las válidas (y todo el schema) no se marcan', () => {
  const r = lint({ type: 'bar', data: bars, x: 'region', y: 'ventas', titel: 'x', hightlight: 'Ñuble' });
  const msgs = r.warnings.filter((w) => w.code === 'unknown-option');
  assert.equal(msgs.length, 2);
  assert.match(msgs[0].fix, /`title`/);
  assert.match(msgs[1].fix, /`highlight`/);
  const ok = lint({ type: 'bar', data: bars, x: 'region', y: 'ventas', title: 'Maule lidera con 30', source: 'x', legend: 'bottom', exclude: 'Maule', colorScale: 'viridis', cmap: 'Blues', col: undefined, endLabels: false, showValues: true, labelsFor: {}, _internal: 1, palette: 'tab10', facetOrder: [], collapsed: [], weekends: true, curveness: 0.2, tiles: 'osm', primary: true, span: 6 });
  assert.deepEqual(ok.warnings.filter((w) => w.code === 'unknown-option'), []);
  assert.ok(!codes(ok).some((c) => c.startsWith('enum-')));
  const spec = { type: 'bar', data: bars, x: 'region', y: 'ventas' };
  for (const k of Object.keys(schema.properties)) if (!(k in spec)) spec[k] = undefined;
  assert.deepEqual(lint(spec).warnings.filter((w) => w.code === 'unknown-option'), []);
  // Opciones nuevas: conocidas, y con su propia sugerencia cuando no aplican.
  assert.ok(!lint({ type: 'swarm', data: [{ r: 'a', v: 1 }], x: 'v', y: 'r', leanDots: true, xLabelPosition: 'top' }).warnings.some((w) => w.code === 'unknown-option'));
  assert.ok(lint({ type: 'bar', data: [{ a: 'x', v: 1 }], x: 'a', y: 'v', leanDots: true }).suggestions.some((s) => s.code === 'lean-dots-type'));
  // Las revisiones de opciones pueden sugerir (sug llega a checkOptions).
  const dg = lint({ type: 'dendrogram', data: [{ id: 'a', parent: null, height: 1 }, { id: 'b', parent: 'a', w: 2 }], size: 'w', orientation: 'vertical' });
  assert.ok(!dg.warnings.some((w) => w.code === 'lint-failed'), JSON.stringify(dg.warnings));
  assert.ok(dg.suggestions.some((s) => s.code === 'dendrogram-size-vertical'));
});

test('lint: valores de enum inválidos son errores con arreglo', () => {
  const r = lint({ type: 'bar', data: bars, x: 'region', y: 'ventas', format: 'percentage', stack: 'yes', yScale: 'sqrt', legend: 'middle' });
  const e = Object.fromEntries(r.errors.map((x) => [x.code, x]));
  assert.match(e['enum-format'].fix, /"percent"/);
  assert.ok(e['enum-stack'] && e['enum-yScale'] && e['enum-legend']);
  assert.equal(r.ok, false);
  const en = lint({ type: 'bar', locale: 'en', data: bars, x: 'region', y: 'ventas', xScale: 'lgo' });
  assert.match(en.errors[0].message, /is not a valid value/);
  assert.match(en.errors[0].fix, /Did you mean `xScale: "log"`/);
  assert.ok(codes(lint({ type: 'network', data: [{ from: 'a', to: 'b' }], layout: 'spiral' })).includes('enum-layout'));
  assert.ok(!codes(lint({ type: 'network', data: [{ from: 'a', to: 'b' }], layout: 'circle' })).includes('enum-layout'));
});

test('lint: highlight / dashed / exclude que no calzan con ninguna categoría avisan', () => {
  const r = lint({ type: 'bar', data: bars, x: 'region', y: 'ventas', highlight: 'Nuble', exclude: ['Maule', 'Aysén'], dashed: 'Arica' });
  assert.match(issue(r, 'highlight-unknown').message, /"Nuble"/);
  assert.match(issue(r, 'exclude-unknown').message, /"Aysén"/);
  assert.ok(!issue(r, 'exclude-unknown').message.includes('Maule'));
  assert.ok(issue(r, 'dashed-unknown'));
  // Un campo en `dashed` y los nombres de series de una tabla ancha sirven.
  const wide = lint({ type: 'line', data: [{ m: '2024-01', a: 1, b: 2, p: true }], x: 'm', y: ['a', 'b'], highlight: 'b', dashed: 'p' });
  assert.ok(!codes(wide).some((c) => c.endsWith('-unknown')));
});

test('lint: escalas de color (desconocida, cualitativa, arcoíris) y paletas', () => {
  const base = { type: 'heatmap', data: [{ x: 'a', y: 'b', v: 1 }], x: 'x', y: 'y', value: 'v' };
  assert.match(lint({ ...base, colorScale: 'virdis' }).errors.find((e) => e.code === 'colorscale-unknown').fix, /"viridis"/);
  assert.ok(codes(lint({ ...base, cmap: 'tab10' })).includes('colorscale-qualitative'));
  for (const name of ['jet', 'rainbow', 'hsv', 'nipy_spectral', 'gist_ncar', 'gist_stern', 'gist_rainbow']) {
    assert.match(lint({ ...base, colormap: name }).warnings.find((x) => x.code === 'colorscale-rainbow')?.fix || '', /viridis/, name);
  }
  for (const ok of ['viridis', 'Viridis', 'viridis_r', 'RdBu', 'coolwarm', ['#FFFFFF', '#000000'], { name: 'Blues', reverse: true }]) {
    assert.ok(!codes(lint({ ...base, colorScale: ok })).some((c) => c.startsWith('colorscale')), JSON.stringify(ok));
  }
  assert.ok(codes(lint({ ...base, palette: 'tab11' })).includes('palette-unknown'));
  assert.ok(!codes(lint({ ...base, palette: 'Set2' })).includes('palette-unknown'));
});

test('lint: claves de tema, tokens secretos de Mapbox y fases contraídas del gantt', () => {
  assert.match(issue(lint({ type: 'bar', data: bars, theme: { backgrond: '#fff', accent: '#123456' } }), 'theme-key').fix, /theme\.background/);
  assert.ok(codes(lint({ type: 'bar', data: bars, theme: 'nochee' })).includes('theme-unknown'));
  const pm = lint({ type: 'pointmap', data: [{ lat: -36.8, lon: -73 }], tiles: 'mapbox-light', tilesKey: 'sk.abc' });
  assert.ok(pm.errors.some((e) => e.code === 'tiles-secret'));
  assert.ok(!pm.errors.some((e) => e.code === 'type'), 'pointmap es un tipo conocido');
  assert.ok(codes(lint({ type: 'pointmap', data: [{ lat: 1, lon: 1 }], tiles: 'osmm' })).includes('enum-tiles'));
  const plan = [{ task: 'A', start: '2026-01-05', end: '2026-01-09', phase: 'Diseño' }, { task: 'B', start: '2026-01-12', end: '2026-01-16', phase: 'Obra' }];
  const g = issue(lint({ type: 'gantt', data: plan, group: 'phase', collapsed: ['Diseño', 'Cierre'], today: '2026-01-10' }), 'gantt-collapsed-unknown');
  assert.match(g.message, /Cierre/);
  assert.ok(!g.message.includes('Diseño'));
  const big = Array.from({ length: 30 }, (_, i) => ({ task: 'T' + i, start: '2026-01-05', end: '2026-01-09', phase: i < 15 ? 'P1' : 'P2' }));
  assert.ok(codes(lint({ type: 'gantt', data: big, group: 'phase', today: '2026-01-10' })).includes('gantt-collapse'));
});

test('lint: los mensajes siguen el idioma; didYouMean / editDistance', () => {
  assert.match(issue(lint({ type: 'bar', data: bars, x: 'region', y: 'ventas', titel: 'x' }), 'unknown-option').message, /Opción desconocida/);
  assert.match(issue(lint({ type: 'bar', data: bars, x: 'region', y: 'ventas', titel: 'x', locale: 'en' }), 'unknown-option').message, /Unknown option/);
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(didYouMean('titel', ['title', 'type']), 'title');
  assert.equal(didYouMean('percentage', ['number', 'percent']), 'percent');
  assert.equal(didYouMean('zzzz', ['title']), null);
});

// ── CLI ─────────────────────────────────────────────────────────────────────

test('CLI: un tablero se dibuja en HTML; --tool, --lint; un pipe cerrado (EPIPE) sale en silencio', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pa-cli-'));
  const file = join(dir, 'dash.json');
  writeFileSync(file, JSON.stringify({ title: '¿Cómo van las ventas?', data: bars, charts: [{ type: 'bar', x: 'region', y: 'ventas', title: 'Maule lidera' }] }));
  // El HTML incrusta la biblioteca (~1 MB): más que el búfer por omisión de Node.
  const html = execFileSync(process.execPath, [CLI, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.match(html, /^<!doctype html>/i);
  const tool = JSON.parse(execFileSync(process.execPath, [CLI, '--tool', 'dashboard'], { encoding: 'utf8' }));
  assert.equal(tool.name, 'dashboard');
  assert.ok(tool.input_schema.properties.charts);
  assert.equal(JSON.parse(execFileSync(process.execPath, [CLI, '--tool', 'openai'], { encoding: 'utf8' })).function.name, 'plot');
  assert.equal(JSON.parse(spawnSync(process.execPath, [CLI, file, '--lint'], { encoding: 'utf8' }).stdout).ok, true);
  const r = spawnSync('/bin/sh', ['-c', `"${process.execPath}" "${CLI}" --schema | head -c 10 > /dev/null`], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.ok(!/EPIPE|Error/.test(r.stderr), r.stderr);
});

test('toolDefinition({ compact: true }): corta, abierta y con el mismo nombre que la completa', () => {
  const full = toolDefinition(), c = toolDefinition({ compact: true });
  assert.equal(c.name, full.name);
  assert.ok(JSON.stringify(c).length < 10000 && JSON.stringify(full).length > 50000);
  assert.notEqual((c.input_schema || c.parameters).additionalProperties, false);
});

// ── Uso por un agente que no leyó la documentación ──────────────────────────

const N = 60, crowd = Array.from({ length: N }, (_, i) => ({ height: 150 + (i * 7) % 41 + i / 100, weight: 50 + (i * 11) % 37, age: 20 + i % 50, sex: i % 2 ? 'F' : 'M', group: 'ABC'[i % 3] }));
const wide = [{ year: 2020, revenue: 5, costs: 3 }, { year: 2021, revenue: 6, costs: 4 }, { year: 2022, revenue: 8, costs: 5 }];

test('sin tipo: el que elegiría un experto', () => {
  const type = (s) => resolve(s).type;
  assert.equal(type({ data: crowd, x: 'height' }), 'hist');
  assert.equal(type({ data: crowd, vars: ['height', 'weight', 'age'] }), 'corr');
  assert.equal(type({ data: crowd.map(({ sex, group }) => ({ sex, group })), x: 'sex' }), 'count');
  assert.equal(type({ data: crowd, x: 'sex' }), 'count');
  assert.equal(type({ data: [{ d: 1, h: 'a', n: 2 }, { d: 2, h: 'b', n: 3 }], x: 'd', y: 'h', value: 'n' }), 'heatmap');
  assert.equal(type({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] }), 'flowchart');
  assert.equal(type({ type: 'catplot', kind: 'violin', data: crowd, x: 'group', y: 'height' }), 'violin');
  assert.ok(safePlot({ type: 'network', nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] }).ok);
  // Una tabla ancha por año muestra todas sus medidas, no sólo la primera.
  assert.deepEqual(resolve({ data: wide }).y, ['revenue', 'costs']);
  assert.deepEqual(resolve({ type: 'line', data: wide, x: 'year' }).y, ['revenue', 'costs']);
  assert.equal(resolve({ type: 'line', data: wide.map((r) => ({ ...r, costs: r.costs * 1e4 })), x: 'year' }).y, undefined);
});

test('cada arreglo se puede aplicar tal cual', () => {
  const base = { type: 'bar', locale: 'en', data: bars, x: 'region', y: 'ventas' };
  const fix = (extra) => { const r = lint({ ...base, ...extra }); return [...r.errors, ...r.warnings].map((i) => i.fix).join(' | '); };
  for (const [extra, code] of [[{ limit: 2 }, 'top: 2'], [{ ylim: [0, 9] }, 'yDomain: [0,9]'], [{ log_y: true }, 'yScale: "log"'], [{ stacked: true }, 'stack: true'], [{ showLegend: false }, 'legend: false'],
    [{ x: 'Región' }, 'x: "region"'], [{ format: '$' }, 'format: "currency"'], [{ stack: 'normalize' }, 'stack: "percent"'], [{ sort: 'descending' }, 'sort: "desc"'], [{ group: 'region' }, 'series: "region"'],
    [{ lo: 'a', hi: 'b' }, 'band: { lower: "a", upper: "b" }'], [{ highlight: 'maul' }, '"Maule"'], [{ type: 'scater' }, 'type: "scatter"'], [{ type: 'gauge' }, 'type: "kpi"'], [{ title: { text: 'Hi' } }, 'title: "Hi"']]) assert.ok(fix(extra).includes(code), `${JSON.stringify(extra)} → ${fix(extra)}`);
  assert.match(fix({ y2: 'costos' }), /no dual axis/);
  assert.ok(!/Did you mean/.test(fix({ style: 'x' })));
  assert.match(lint({ type: 'sankey', locale: 'en', data: [{ a: 'x', b: 'y', v: 1 }], source: 'a', target: 'b' }).warnings.map((w) => w.fix).join(), /from: "a".*to: "b"/);
});

test('las opciones que un tipo lee no se avisan como ignoradas', () => {
  const quiet = (type, keys) => { for (const k of keys) assert.ok(usedBy(k) === null || usedBy(k).has(type), `${k} en ${type}`); };
  quiet('ridgeline', ['bandwidth', 'bwAdjust', 'cut', 'clip', 'order', 'rowHeight', 'xScale']);
  quiet('waterfall', ['orientation', 'barWidth', 'missingLabel']);
  quiet('hexbin', ['xScale', 'yScale', 'bins', 'shape']);
  quiet('calendar', ['missingLabel', 'layout']);
  quiet('network', ['edges', 'group']);
  quiet('point', ['ci']);
  quiet('gantt', ['unit']);
});

test('sugerencias: sin ruido, y con la que falta', () => {
  assert.ok(!codes(lint({ type: 'gantt', data: [{ task: 'A', start: '2001-01-01', end: '2001-02-01' }] })).includes('gantt-today'));
  assert.ok(!codes(lint({ type: 'wordcloud', text: 'uno dos dos tres' })).includes('wordcloud-measure'));
  assert.ok(codes(lint({ type: 'bar', data: crowd, x: 'group' })).includes('y-guessed'));
  assert.ok(codes(lint({ type: 'bar', data: crowd, x: 'group', y: 'height' })).includes('rows-summed'));
  assert.ok(!codes(lint({ type: 'bar', data: crowd, x: 'group', y: 'height', aggregate: 'mean' })).includes('rows-summed'));
});

test('lint: opciones con un valor que no existe, o que en ese caso no hacen nada', () => {
  const data = [{ c: 'a', v: 1 }, { c: 'b', v: 2 }], codes = (s) => lint(s).warnings.map((w) => w.code);
  assert.ok(codes({ type: 'choropleth', geo: 'chile', data: [{ r: 'Maule', v: 1 }], key: 'r', value: 'v', projection: 'robinson' }).includes('option-value'));
  assert.ok(codes({ type: 'hist', data, x: 'v', xScale: 'log', binWidth: 2 }).includes('option-ignored'));
  assert.ok(codes({ type: 'subplots', data, x: 'c', y: 'v', refLines: [{ y: 1 }], plots: [{ type: 'bar' }, { type: 'line' }] }).includes('option-ignored'));
  assert.ok(codes({ type: 'flowchart', nodes: [{ id: 'a', lane: 'V' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] }).includes('lane-missing'));
  assert.ok(codes({ type: 'bar', data: [{ c: 'a', v: '9,581' }, { c: 'b', v: '3,223' }], x: 'c', y: 'v' }).includes('number-ambiguous'));
  assert.ok(!codes({ type: 'bar', data: [{ c: 'a', v: '9.581' }, { c: 'b', v: '3.223' }], x: 'c', y: 'v' }).includes('number-ambiguous'));
});

test('cli: BOM, lista vacía, --describe y varios gráficos en un .svg', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pa-')), bin = join(dirname(fileURLToPath(import.meta.url)), '../bin/alpaca-chart.js');
  const run = (text, ...args) => { const f = join(dir, 's.json'); writeFileSync(f, text); return spawnSync(process.execPath, [bin, f, ...args], { encoding: 'utf8' }); };
  const bar = JSON.stringify({ type: 'bar', data: [{ c: 'a', v: 1 }, { c: 'b', v: 2 }], x: 'c', y: 'v' });
  assert.match(run('\uFEFF' + bar).stdout, /<svg/);
  assert.notEqual(run('[]').status, 0);
  assert.match(run(bar, '--describe').stdout, /Mayor: b/);
  assert.notEqual(run(`[${bar},${bar}]`, '-o', join(dir, 'x.svg')).status, 0);
});
