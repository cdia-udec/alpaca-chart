// Flujos: sankey, alluvial, cuerdas, diagrama de flujo y dendrograma (más spreadLabels y los árboles).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint } from '../src/index.js';
import { spreadLabels } from '../src/labels.js';
import { getTheme } from '../src/theme.js';
import { prepareChord } from '../src/charts/chord.js';
import { fromParents, fromLinkage, leaves, cutTree } from '../src/tree.js';
import { flowGallery } from '../examples/specs-flow.js';
import { texts, clean, tips } from './helpers.js';

const E = (a) => a.map(([from, to, value]) => ({ from, to, value }));
const H = (svg) => +svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];
const noWarn = (r) => !r.warnings.some((w) => w.code === 'unknown-option');

// ── sankey ──────────────────────────────────────────────────────────────────
test('spreadLabels: keeps the gap, the order and the bounds, and moves nothing that fits', () => {
  assert.deepEqual(spreadLabels([10, 60, 120], 31, 0, 200), [10, 60, 120]);
  const at = spreadLabels([100, 101, 102, 103], 30, 0, 400);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 30 - 1e-9);
  // Desplazamiento mínimo: el bloque queda centrado en lo que pide (media 101,5).
  assert.ok(Math.abs(at.reduce((a, b) => a + b, 0) / 4 - 101.5) < 1e-9);
  const low = spreadLabels([390, 395, 399], 20, 0, 400);
  assert.ok(low[2] <= 400 && low[0] >= 0 && low[1] - low[0] >= 20 - 1e-9);
  assert.equal(spreadLabels([0, 1, 2], 20, 10, 400)[0], 10);
});

// Un origen grande y muchos chicos, como la migración de toda la vida de una región.
const regions = ['Arica', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo', 'Valparaíso', 'O’Higgins', 'Maule', 'Ñuble', 'Biobío', 'Araucanía', 'Los Ríos', 'Los Lagos', 'Aysén', 'Magallanes'];
const crowded = [
  { from: 'L:here', to: 'R:here', value: 7000 },
  ...regions.map((r, i) => ({ from: 'L:' + r, to: 'R:here', value: 20 + i * 9 })),
  ...regions.map((r, i) => ({ from: 'L:here', to: 'R:' + r, value: 15 + i * 7 })),
];
const skNodes = [
  { id: 'L:here', label: 'Metropolitana', column: 0 }, { id: 'R:here', label: 'Metropolitana', column: 1 },
  ...regions.map((r) => ({ id: 'L:' + r, label: r, column: 0 })), ...regions.map((r) => ({ id: 'R:' + r, label: r, column: 1 })),
];
const skSpec = { type: 'sankey', data: crowded, nodes: skNodes, order: 'given', width: 900, locale: 'en' };
// Línea base del nombre de cada nodo, por x (una columna por x de anclaje).
const nameYs = (svg, size = '12.5') => [...svg.matchAll(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*font-size="${size}"[^>]*font-weight="500"`, 'g'))].map((m) => [+m[1], +m[2]]);

test('sankey relax: every node is named, no two labels in a column overprint, leaders to moved ones', () => {
  const svg = plot({ ...skSpec, relax: true });
  const ys = nameYs(svg);
  assert.equal(ys.length, 32);
  assert.ok(nameYs(plot(skSpec)).length < 32); // sin relax los nodos chicos quedan sin nombre
  const byX = new Map();
  for (const [x, y] of ys) byX.set(x, [...(byX.get(x) || []), y]);
  assert.equal(byX.size, 2);
  for (const col of byX.values()) {
    col.sort((a, b) => a - b);
    for (let i = 1; i < col.length; i++) assert.ok(col[i] - col[i - 1] >= 31 - 0.02, `gap ${col[i] - col[i - 1]}`);
  }
  const leaders = (svg.match(/class="pa-leader"/g) || []).length;
  assert.ok(leaders > 5 && leaders < 32, `leaders: ${leaders}`);
  // El nodo grande tiene su rótulo al lado: sin línea guía.
  assert.doesNotMatch(svg, /<g data-key="L:here"[^>]*>(?:(?!<\/g>).)*pa-leader/s);
  // Segunda línea con el valor bajo cada nombre.
  assert.equal((svg.match(/<text [^>]*font-size="12" (?![^>]*font-weight)[^>]*>[\d,]+<\/text>/g) || []).length, 32);
});

test('sankey relax: grows without height, keeps an explicit one (one line per label), a number is the spacing; lint', () => {
  assert.ok(H(plot({ ...skSpec, relax: true })) > H(plot(skSpec)));
  const fixed = plot({ ...skSpec, relax: true, height: 360 });
  assert.equal(H(fixed), 360);
  assert.equal(nameYs(fixed, '12').length, 32);
  assert.equal((plot({ ...skSpec, relax: 18 }).match(/font-weight="500"/g) || []).length, 32);
  assert.equal(safePlot({ ...skSpec, relax: 'yes' }).ok, false);
  const r = safePlot({ ...skSpec, relax: true, title: 'x', source: 'y' });
  assert.ok(r.ok && noWarn(r));
});

test('sankey relax: three columns, skins and CSS-variable colors', () => {
  const data = [
    ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k, i) => ({ from: 'r:' + k, to: 'o:x', value: i ? 3 + i : 400 })),
    { from: 'o:x', to: 'c:1', value: 300 }, ...[2, 3, 4, 5, 6, 7].map((k) => ({ from: 'o:x', to: 'c:' + k, value: k * 2 })),
  ];
  const spec = { type: 'sankey', data, relax: true, stages: ['Region', 'Office', 'Country'], linkColor: ['source', 'target'], width: 720, colors: { 'o:x': 'var(--ink, #222222)' } };
  const svg = plot({ ...spec, skins: [{ theme: { muted: 'var(--ink-3, #9d9284)' } }, { when: 'html.classic', theme: { muted: 'var(--ink-3, #8496a8)' } }] });
  assert.match(svg, /class="pa-leader"[^>]*style="stroke:var\(/);
  assert.match(svg, /var\(--ink, #222222\)/);
  assert.ok(safePlot(spec).ok);
});

// `midLabels: "center"`: la composición angosta de las etapas del medio.
const mids = ['Productos minerales', 'Alimentos, bebidas y tabaco', 'Metales comunes'];
const midData = [];
for (const [i, a] of ['Antofagasta', 'Valparaíso'].entries()) for (const [j, m] of mids.entries()) midData.push({ from: a, to: m, value: 10 + i * 3 + j });
for (const [j, m] of mids.entries()) for (const [k, z] of ['Asia', 'América'].entries()) midData.push({ from: m, to: z, value: 8 + j + k });
const midSpec = { type: 'sankey', data: midData, relax: true, width: 300, labelWidth: [98, 98] };
const tags = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[0]);

test('sankey midLabels: "side" cuts on a phone; "center" writes the name whole, on two lines', () => {
  const side = plot({ ...midSpec, midLabels: 'side' });
  assert.ok(!side.includes('>Productos minerales<'));
  assert.match(side, />Prod[^<]*…</);
  const svg = plot({ ...midSpec, midLabels: 'center' });
  assert.match(tags(svg).find((t) => t.includes('>Metales comunes<')), /text-anchor="middle"/);
  assert.match(texts(svg).join('|'), /Alimentos,( bebidas\|y| bebidas y\||\|bebidas y) ?tabaco/); // entero, en dos líneas
  assert.ok(!texts(svg).some((t) => t.includes('…')));
  // Los extremos no cambian.
  assert.match(tags(svg).find((t) => t.includes('>Antofagasta<')), /text-anchor="end"/);
  assert.match(tags(svg).find((t) => t.includes('>Asia<')), /text-anchor="start"/);
  // Dos etapas: midLabels no cambia nada.
  const two = E([['a', 'b', 2], ['a', 'c', 1]]);
  assert.equal(plot({ type: 'sankey', data: two, midLabels: 'center' }), plot({ type: 'sankey', data: two }));
});

test('sankey midLabels: grows for two lines without height; a short one keeps one line', () => {
  const many = [];
  for (let i = 1; i <= 16; i++) { const m = `Familia de productos número ${i}`; many.push({ from: 'Región de origen', to: m, value: 5 }, { from: m, to: 'País de destino', value: 5 }); }
  const spec = { ...midSpec, data: many, midLabels: 'center' };
  assert.ok(H(plot(spec)) > H(plot({ ...spec, midLabels: 'side' })));
  const tight = plot({ ...spec, height: 330 });
  assert.equal(H(tight), 330);
  assert.ok(!tight.includes('>Familia de<') && !tight.includes('>Familia<'), 'no parte el nombre si no cabe');
});

test('sankey: link tooltip follows the locale; degenerate flows draw clean; a cycle is an error', () => {
  const d = E([['a', 'b', 3], ['a', 'c', 1]]);
  assert.match(plot({ type: 'sankey', data: d, locale: 'en' }), /75% of a/);
  assert.match(plot({ type: 'sankey', data: d }), /75% de a/);
  for (const type of ['network', 'chord', 'sankey']) assert.ok(clean(plot({ type, data: E([['a', 'b', 1]]) })), type);
  assert.throws(() => plot({ type: 'sankey', data: E([['a', 'b', 1], ['b', 'a', 1]]) }), /ciclo/);
});

// ── cuerdas ─────────────────────────────────────────────────────────────────
test('chord: matrix or rows, directed or not; a highlight that matches nothing is ignored', () => {
  const { names, m } = prepareChord({ data: E([['A', 'B', 5], ['B', 'A', 3], ['A', 'C', 2]]) });
  assert.deepEqual(names, ['A', 'B', 'C']);
  assert.equal(m[0][1], 5);
  const matrix = [[0, 5, 2], [3, 0, 0], [0, 1, 0]];
  assert.ok(clean(plot({ type: 'chord', matrix, names: ['A', 'B', 'C'] })));
  assert.match(plot({ type: 'chord', matrix, names: ['A', 'B', 'C'], directed: true, locale: 'en' }), /A → B/);
  assert.throws(() => plot({ type: 'chord', data: E([['A', 'A', 1]]) }));
  const d = E([['a', 'b', 2], ['b', 'c', 1]]);
  assert.equal(plot({ type: 'chord', data: d, highlight: 'zzz' }), plot({ type: 'chord', data: d }));
});

// ── alluvial ────────────────────────────────────────────────────────────────
const alRows = [
  ['1907', 'Europa', 60], ['1907', 'América', 35], ['1907', 'Asia', 5],
  ['1920', 'Europa', 50], ['1920', 'América', 45], ['1920', 'Asia', 5],
  ['1970', 'Europa', 30], ['1970', 'América', 60], ['1970', 'Asia', 10],
  ['2024', 'Europa', 5], ['2024', 'América', 90], ['2024', 'Asia', 0],
].map(([y, s, v]) => ({ y, s, v }));
const alSpec = { type: 'alluvial', data: alRows, x: 'y', y: 'v', series: 's', scale: 'share', width: 640, locale: 'en' };
const europe = (svg) => (svg.match(/data-key="Europa:\d{4}→\d{4}"/g) || []).length;

test('alluvial: one ribbon per series between neighbours, never across a break; shares in tooltips; var() colours', () => {
  const svg = plot(alSpec);
  assert.equal(europe(svg), 3);
  const cut = plot({ ...alSpec, breaks: [{ before: '1970', label: 'New definition' }] });
  assert.equal(europe(cut), 2);
  assert.doesNotMatch(cut, /data-key="Europa:1920→1970"/);
  assert.match(cut, />New definition</);
  // Una serie que llega a 0 termina en punta: cinta sí, nodo no.
  assert.match(svg, /data-key="Asia:1970→2024"/);
  assert.doesNotMatch(svg, /data-key="Asia:2024"/);
  assert.match(svg, /data-tip="Europa\n1907 → 1920: 60(\.0)?% → 50(\.0)?%/);
  assert.match(svg, />América</);
  assert.match(plot({ ...alSpec, width: 358, orientation: 'vertical' }), />2024</);
  assert.equal(safePlot({ type: 'alluvial', data: alRows, x: 'y', y: 'v' }).ok, false); // sin series
  // Colores var() en cada orientación y escala.
  const vs = { ...alSpec, colors: { Europa: 'var(--eu, #19a17d)', América: 'var(--am, #6e86c8)' }, theme: { surface: 'var(--paper, #ffffff)', ink: 'var(--ink, #10202f)' } };
  for (const o of [{}, { orientation: 'vertical', width: 358 }, { scale: undefined }]) assert.ok(safePlot({ ...vs, ...o }).ok, JSON.stringify(o));
});

// ── diagrama de flujo ───────────────────────────────────────────────────────
test('flowchart: no overlapping nodes and inside the width, in every direction', () => {
  const base = flowGallery.find((g) => g.id === 'flujo-compra').spec;
  for (const width of [390, 1150]) for (const direction of [undefined, 'TB', 'LR']) {
    const spec = { ...base, width, direction, _layout: {} };
    assert.ok(clean(plot(spec)));
    const ns = spec._layout.nodes;
    assert.equal(ns.length, 13);
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
      const a = ns[i], b = ns[j];
      assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), `${a.id} y ${b.id} se superponen (${width}, ${direction})`);
    }
    for (const n of ns) assert.ok(n.x >= 0 && n.x + n.w <= width, `${n.id} fuera del ancho (${width}, ${direction})`);
  }
});

test('flowchart: nodes from the edges, cycles and edge labels; empty is an error', () => {
  const spec = { type: 'flowchart', data: [{ from: 'A', to: 'B' }, { from: 'B', to: 'C', label: 'Sí' }, { from: 'C', to: 'A', label: 'Reintentar' }], _layout: {} };
  const svg = plot(spec);
  assert.ok(clean(svg));
  assert.equal(spec._layout.nodes.length, 3);
  assert.ok(svg.includes('>Reintentar<') && svg.includes('>Sí<'));
  assert.match(svg, /<marker id="pa-arrow-[a-z0-9]+"/);
  assert.throws(() => plot({ type: 'flowchart', data: [] }), /no tiene nodos/);
});

// ── dendrograma ─────────────────────────────────────────────────────────────
const Z = [[0, 1, 0.2, 2], [2, 3, 0.3, 2], [4, 5, 0.7, 4], [6, 7, 1.1, 5]];
const zLabels = ['Arica', 'Iquique', 'Calama', 'Antofagasta', 'Copiapó'];
const zSpec = { type: 'dendrogram', linkage: Z, labels: zLabels, width: 640, locale: 'en' };

test('tree helpers: linkage, parents, cut', () => {
  const t = fromLinkage(Z);
  assert.deepEqual(leaves(t), [2, 3, 4, 0, 1]);
  assert.deepEqual(cutTree(t, 0.5).map((n) => leaves(n)), [[2, 3], [4], [0, 1]]);
  const p = fromParents([{ id: 'r', parent: null, height: 2 }, { id: 'a', parent: 'r', height: 1 }, { id: 'x', parent: 'a' }, { id: 'y', parent: 'a' }, { id: 'z', parent: 'r' }, { id: 'w', parent: 'r' }]);
  assert.deepEqual(leaves(p), ['x', 'y', 'z', 'w']);
  assert.equal(p.h, 2);
  // Un padre con un solo hijo se atraviesa.
  assert.deepEqual(leaves(fromParents([{ id: 'r', parent: null, height: 1 }, { id: 'm', parent: 'r', height: 0.5 }, { id: 'x', parent: 'm' }, { id: 'y', parent: 'r' }])), ['x', 'y']);
  assert.throws(() => fromParents([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }]));
});

test('dendrogram: leaves labelled, type inferred from linkage, labels must match; cut names its groups', () => {
  const r = safePlot(zSpec);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  for (const l of zLabels) assert.match(r.svg, new RegExp(`>${l}<`));
  assert.ok(safePlot({ linkage: Z, labels: zLabels }).svg.includes('data-pa-type="dendrogram"'));
  assert.equal(safePlot({ ...zSpec, labels: ['a'] }).ok, false);
  const svg = plot({ ...zSpec, cut: 0.5, clusters: ['Copper', 'Atacama', 'Far north'] });
  assert.match(svg, />Far north · 2</);
  assert.match(svg, /stroke-dasharray="4 3"/); // la línea de corte
  assert.match(svg, /data-tip="Calama\nCopper"/);
  assert.match(svg, /Cut at 0\.5 gives 3 groups/);
});

test('dendrogram: rows input with thinned labels, vertical, skins', () => {
  const many = Array.from({ length: 120 }, (_, i) => ({ id: 'L' + i, parent: 'g' + (i % 6) }))
    .concat(Array.from({ length: 6 }, (_, i) => ({ id: 'g' + i, parent: 'root', height: 1 })), [{ id: 'root', parent: null, height: 2 }]);
  const shown = (plot({ type: 'dendrogram', data: many, height: 400, width: 640 }).match(/>L\d+</g) || []).length;
  assert.ok(shown > 0 && shown < 120, `thinned: ${shown}`);
  assert.match(plot({ ...zSpec, orientation: 'vertical' }), /rotate\(90/);
  const sk = plot({ ...zSpec, cut: 0.5, skins: [{ palette: ['#6e86c8', '#d9714f', '#19a17d'] }, { when: 'html.classic', palette: ['#0b3f8c', '#d52b1e', '#1d7a74'] }] });
  assert.match(sk, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#0b3f8c/);
});

// Ramas cortadas de un árbol de comunas: la forma del árbol del sitio.
const tree = [
  { id: 'root', parent: null, height: 15.4, label: '342 comunas' },
  { id: 'n1', parent: 'root', height: 10.1, label: '263 comunas' },
  { id: 'n2', parent: 'root', height: 5.4, label: '79 comunas' },
  { id: 'b0', parent: 'n1', label: 'Los Ángeles · Curicó', dim: 'Housing', comunas: 70, why: '↑ apartments 1.6' },
  { id: 'b1', parent: 'n1', label: 'San Vicente · Molina', dim: 'Economy', comunas: 48, why: '↓ income 19.7' },
  { id: 'b2', parent: 'n2', label: 'Las Condes · Ñuñoa', dim: 'Housing', comunas: 5, why: '↑ apartments 71.6' },
  { id: 'b3', parent: 'n2', label: 'Huara · Camiña', dim: 'Ageing', comunas: 3, why: '↑ crowding 16.7' },
];
const dSpec = { type: 'dendrogram', data: tree, label: 'label', width: 900, locale: 'en' };

test('dendrogram series: leaf colors from a field without cut, with a legend and pinned colors', () => {
  const svg = plot({ ...dSpec, series: 'dim', colors: { Ageing: '#9c7bc4' } });
  const sw = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="5" height="[\d.]+" rx="1.5" fill="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(sw.length, 4);
  assert.equal(sw[0], sw[2]); // las dos Housing
  assert.notEqual(sw[0], sw[1]);
  assert.equal(sw[3], '#9c7bc4');
  assert.match(svg, />Housing</); // leyenda
  assert.doesNotMatch(plot({ ...dSpec, series: 'dim', legend: false }), />Housing</);
  assert.match(svg, /data-color="#9c7bc4"/); // cabecera del tooltip
  assert.doesNotMatch(svg, /stroke-dasharray="4 3"/); // sin corte
});

test('dendrogram size and sub: weight bars with figures, two-line leaves, axis title; vertical keeps the weight in the tooltip', () => {
  const svg = plot({ ...dSpec, series: 'dim', size: 'comunas', sub: 'why', xLabel: 'Ward merge height' });
  for (const v of ['70', '48', '5', '3']) assert.match(svg, new RegExp(`>${v}</text>`));
  const bars = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="[\d.]+" rx="1" /g)].map((m) => +m[1]);
  assert.equal(bars.length, 4);
  assert.ok(Math.abs(bars[0] / bars[1] - 70 / 48) < 0.02);
  assert.match(svg, />Ward merge height</);
  assert.ok(H(svg) > H(plot(dSpec)) + 40); // hojas de dos líneas
  assert.match(svg, /data-tip="Las Condes · Ñuñoa\nHousing\nComunas: 5\n↑ apartments 71\.6"/);
  const v = plot({ ...dSpec, size: 'comunas', orientation: 'vertical' });
  assert.doesNotMatch(v, /rx="1" /);
  assert.match(v, /Comunas: 70/);
});

test('dendrogram tooltips: leaves always, joins with tooltip, fields of each row; false silences them', () => {
  assert.doesNotMatch(plot(dSpec), /pa-joins/);
  const joins = plot({ ...dSpec, size: 'comunas', tooltip: true }).match(/<g class="pa-joins">(.*?)<\/g>/s)[1];
  assert.equal((joins.match(/<rect /g) || []).length, 3);
  assert.match(joins, /data-tip="342 comunas\nHeight: 15\.4\n4 leaves\nComunas: 126"/);
  const f = plot({ ...dSpec, tooltip: { fields: ['why'], title: 'label' } });
  assert.match(f, /data-tip="Huara · Camiña\nWhy: ↑ crowding 16\.7"/);
  assert.match(f, /data-tip="79 comunas\nHeight: 5\.4\n2 leaves"/);
  assert.doesNotMatch(plot({ ...dSpec, tooltip: false }), /data-tip=/);
  // Con linkage, las uniones se nombran por su número de hojas.
  assert.match(plot({ type: 'dendrogram', linkage: [[0, 1, 0.2, 2], [2, 3, 0.3, 2], [4, 5, 0.7, 4]], labels: ['a', 'b', 'c', 'd'], tooltip: true, locale: 'en' }), /data-tip="4 leaves\nHeight: 0\.7"/);
});

test('dendrogram: new options under skins and CSS variables, lint clean, deterministic', () => {
  const spec = { ...dSpec, series: 'dim', size: 'comunas', sub: 'why', tooltip: true, xLabel: 'h', title: 'Twelve kinds of commune', source: 'Census' };
  const svg = plot({ ...spec, skins: [{ colors: { Housing: '#19a17d', Economy: 'var(--accent, #5a6fae)' } }, { when: 'html.classic', colors: { Housing: '#1d7a74', Economy: 'var(--accent, #0b3f8c)' } }] });
  assert.match(svg, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#1d7a74/);
  assert.match(svg, /var\(--accent, #5a6fae\)/);
  const r = safePlot(spec);
  assert.ok(r.ok && noWarn(r), JSON.stringify([r.errors, r.warnings]));
  assert.equal(safePlot({ ...spec, sub: 'nope' }).ok, false);
  assert.equal(plot(spec), plot(spec));
});

// (de bugs-0.11.test.js y details.test.js, F1)

test('flowchart: una etiqueta de arista larguísima se recorta', () => {
  const nodes = [{ id: 'a' }, { id: 'b' }];
  assert.ok(plot({ type: 'flowchart', nodes, edges: [{ from: 'a', to: 'b', label: 'Etiqueta ' + 'larga '.repeat(40) }] }).includes('…'));
  assert.ok(safePlot({ type: 'flowchart', nodes, edges: [{ from: 'a', to: 'b', label: 'ok' }] }).ok);
});

test('sankey: ids de nodo aparte de las etiquetas, columnas fijas, orden dado, etapas y color de enlace', () => {
  const svg = plot({
    type: 'sankey', from: 'f', to: 't', value: 'v', order: 'given', stages: ['Region', 'Office', 'Country'], linkColor: ['source', 'target'],
    data: [{ f: 'r:2', t: 'a:2', v: 10 }, { f: 'a:2', t: 'p:CN', v: 8 }, { f: 'a:2', t: 'p:US', v: 2 }],
    nodes: [{ id: 'r:2', label: 'Antofagasta', column: 0 }, { id: 'a:2', label: 'Antofagasta', sub: 'customs', column: 1 }, { id: 'p:US', label: 'USA' }, { id: 'p:CN', label: 'China' }],
    colors: { 'p:CN': '#D52B1E' }, locale: 'en',
  });
  assert.equal((svg.match(/data-key="r:2"|data-key="a:2"/g) || []).length, 2, 'misma etiqueta en dos etapas: dos nodos, sin error de ciclo');
  assert.match(svg, />Region<.*>Office<.*>Country</s);
  assert.match(svg, />customs</);
  assert.match(svg, /data-key="a:2→p:CN"[^>]*|fill="#D52B1E"[^>]*data-key="a:2→p:CN"/);
  assert.ok(svg.indexOf('>USA<') < svg.indexOf('>China<'));
});

// (de g3-grid2 y g4-misc) sankey pathPrecision y dendrograma: eje, tickFormat, sub multilínea, labelWidth/treeWidth

test('sankey: trazos de enlace redondeados (2 decimales; pathPrecision para menos)', () => {
  const sk = { type: 'sankey', data: [{ from: 'A', to: 'X', value: 3.3 }, { from: 'A', to: 'Y', value: 1.7 }, { from: 'B', to: 'X', value: 2.9 }], width: 500 };
  const nums = (svg) => [...svg.matchAll(/<path class="pa-m" d="([^"]+)"/g)].flatMap((m) => m[1].match(/-?\d+(\.\d+)?/g));
  for (const [p, re] of [[undefined, /\.\d{3}/], [1, /\.\d{2}/], [0, /\./]]) for (const n of nums(plot({ ...sk, pathPrecision: p }))) assert.doesNotMatch(n, re, `${p}: ${n}`);
  assert.ok(plot({ ...sk, pathPrecision: 1 }).length < plot(sk).length);
});

const dtree = [
  { id: 'root', parent: null, height: 15.4 },
  { id: 'n1', parent: 'root', height: 10.1 },
  { id: 'n2', parent: 'root', height: 5.4 },
  { id: 'b0', parent: 'n1', label: 'Los Ángeles · Curicó', sub: '70 comunas\n↑ apartments 1.6\n↓ income 19.7' },
  { id: 'b1', parent: 'n1', label: 'San Vicente · Molina', sub: '48 comunas' },
  { id: 'b2', parent: 'n2', label: 'Las Condes · Ñuñoa', sub: '5 comunas\n↑ apartments 71.6' },
  { id: 'b3', parent: 'n2', label: 'Huara · Camiña' },
];
const den = { type: 'dendrogram', data: dtree, label: 'label', width: 600, locale: 'en' };
const axisTicks = (svg) => [...svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" fill="[^"]+" font-size="11" text-anchor="middle">([^<]+)<\/text>/g)].map((m) => ({ x: +m[1], t: m[2] }));

test('dendrograma: el eje de altura lleva las marcas que caben; tickFormat/xFormat aparte de format', () => {
  assert.equal(axisTicks(plot(den)).length, 4);
  const narrow = axisTicks(plot({ ...den, treeWidth: 70, format: { decimals: 2, suffix: ' u.' } }));
  assert.ok(narrow.length >= 1 && narrow.length < 4);
  for (let i = 1; i < narrow.length; i++) assert.ok(Math.abs(narrow[i].x - narrow[i - 1].x) > 40, 'no se tocan');
  const svg = plot({ ...den, format: { decimals: 2 }, tickFormat: { decimals: 0 }, tooltip: true });
  assert.deepEqual(axisTicks(svg).map((t) => t.t), ['0', '5', '10', '15']);
  assert.ok(tips(svg).some((t) => /Height: 15\.40/.test(t)), 'el tooltip sigue con format');
  assert.ok(axisTicks(plot({ ...den, format: { decimals: 2 }, xFormat: { suffix: ' d' } })).map((t) => t.t).includes('0 d'));
});

test('dendrograma: sub con "\\n" escribe varias líneas bajo el nombre y la fila crece', () => {
  const svg = plot({ ...den, sub: 'sub' });
  for (const l of ['70 comunas', '↑ apartments 1.6', '↓ income 19.7', '↑ apartments 71.6']) assert.ok(texts(svg).includes(l), l);
  const y = (s) => +svg.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${s}</text>`))[1];
  assert.ok(y('70 comunas') > y('Los Ángeles · Curicó') && y('↓ income 19.7') > y('↑ apartments 1.6') && y('↑ apartments 1.6') > y('70 comunas'));
  const h = (s) => +s.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];
  const one = plot({ ...den, data: dtree.map((r) => (r.sub ? { ...r, sub: r.sub.split('\n')[0] } : r)), sub: 'sub' });
  assert.ok(h(svg) > h(one));
  assert.ok(tips(svg).some((s) => s.includes('70 comunas\n↑ apartments 1.6')));
});

test('dendrograma labelWidth / treeWidth: la columna de nombres pasa el 30 % o el árbol toma un ancho fijo', () => {
  const full = 'Una hoja con un nombre muy largo, de esos que el treinta por ciento de un dibujo ancho corta';
  const d = { type: 'dendrogram', data: [{ id: 'r' }, { id: 'a', parent: 'r', height: 1 }, { id: full, parent: 'a' }, { id: 'c', parent: 'a' }, { id: 'd', parent: 'r' }], width: 1236, padding: 0 };
  const leaf = (svg) => texts(svg).find((t) => t.startsWith('Una hoja'));
  assert.match(leaf(plot(d)), /…$/);
  assert.equal(leaf(plot({ ...d, labelWidth: 600 })), full);
  assert.match(leaf(plot({ ...d, labelWidth: 100 })), /…$/);
  const svg = plot({ ...d, treeWidth: 250 });
  assert.equal(leaf(svg), full);
  const xs = [...svg.matchAll(/<path[^>]* d="M([\d.]+)[, ][\d.]+[HV]/g)].map((m) => +m[1]);
  assert.ok(xs.length > 0 && Math.max(...xs) <= 252, 'el árbol mide treeWidth');
});

const tree2 = [
  { id: 'r', parent: null, height: 3 },
  { id: 'ab', parent: 'r', height: 2 },
  { id: 'a', parent: 'ab', height: 0, label: 'Minería', sub: 'Exportaciones mineras: 58 % del total regional del país', n: 70 },
  { id: 'b', parent: 'ab', height: 0, label: 'Salud', sub: 'Egresos hospitalarios: 12 por mil habitantes al año', n: 9 },
  { id: 'c', parent: 'r', height: 0, label: 'Educación', sub: 'Matrícula superior: 41 mil estudiantes en 2024', n: 30 },
];
const dg = { type: 'dendrogram', data: tree2, label: 'label', sub: 'sub', size: 'n', labels: true, width: 358, treeWidth: 48, locale: 'en' };

test('dendrogram subWidth "full": sub lines run under the size column; the bar moves to the name line', () => {
  const subs = (s) => [...s.matchAll(/<text[^>]*font-size="11"[^>]*>([^<]+)</g)].map((m) => m[1]).filter((t) => !/^\d+$/.test(t));
  const plain = plot(dg), full = plot({ ...dg, subWidth: 'full' });
  const longer = subs(full).join('').length;
  assert.ok(longer > subs(plain).join('').length, `${subs(full)} vs ${subs(plain)}`);
  assert.ok(subs(full).some((t) => !t.endsWith('…')));
  // The count still shows.
  assert.match(full, />70</);
  // Without `size`, "full" changes nothing.
  assert.equal(plot({ ...dg, size: undefined, subWidth: 'full' }), plot({ ...dg, size: undefined }));
  assert.ok(lint({ ...dg, subWidth: 'wide' }).errors.some((e) => e.code === 'enum-subWidth'));
});

test('sankey: the widest end label is not cut by rounding; labelWidth sets each side', () => {
  for (const w of [640, 720, 902, 1100]) {
    const svg = plot({ type: 'sankey', width: w, data: [{ from: 'Censo', to: 'Población y territorio', value: 3 }, { from: 'Casen', to: 'Población y territorio', value: 2 }, { from: 'Casen', to: 'X', value: 1 }] });
    assert.match(svg, />Población y territorio</, String(w));
  }
  const data = [{ from: 'Encuesta de caracterización socioeconómica', to: 'Empleo e ingresos del hogar', value: 3 }, { from: 'B', to: 'C', value: 1 }];
  const cut = plot({ type: 'sankey', width: 640, data });
  assert.doesNotMatch(cut, />Empleo e ingresos del hogar</);
  const wide = plot({ type: 'sankey', width: 640, data, labelWidth: { right: 0.35 } });
  assert.match(wide, />Empleo e ingresos del hogar</);
  assert.equal(plot({ type: 'sankey', width: 640, data, labelWidth: [0.22, 0.35] }), wide);
  const px = plot({ type: 'sankey', width: 640, data, labelWidth: 300 });
  assert.match(px, />Encuesta de caracterización socioeconómica</);
  assert.ok(lint({ type: 'sankey', data, labelWidth: [0.3] }).errors.some((e) => e.code === 'sankey-label-width'));
});

/* Lectura a 360 px, destacados y datos incompletos. */
test('sankey: highlight pone el nodo en el acento y atenúa los flujos ajenos', () => {
  const t = getTheme();
  const svg = plot({ type: 'sankey', data: E([['A', 'X', 5], ['B', 'X', 3], ['B', 'Y', 3], ['C', 'Y', 3]]), highlight: 'B' });
  assert.ok(svg.includes(t.accent));
  assert.ok(svg.includes(t.dim));
  assert.ok(!plot({ type: 'sankey', data: E([['A', 'X', 5]]) }).includes(t.accent));
});

test('dendrogram: sin alturas dibuja por niveles; alturas infinitas, filas nulas y ciclos', () => {
  const rows = [{ id: 'R', parent: null }, { id: 'a', parent: 'R' }, { id: 'b', parent: 'R' }, { id: 'c', parent: 'a' }, { id: 'd', parent: 'a' }];
  assert.equal(fromParents(rows, 'id', 'parent').levels, true);
  const xs = new Set(plot({ type: 'dendrogram', data: rows }).match(/M[\d.]+/g));
  assert.ok(xs.size > 1);
  for (const data of [[null, ...rows], rows.map((r) => ({ ...r, height: r.id === 'R' ? Infinity : 1 }))]) {
    assert.doesNotMatch(plot({ type: 'dendrogram', data }), /NaN|Infinity/);
  }
  const r = safePlot({ type: 'dendrogram', locale: 'en', data: [...rows, { id: 'x', parent: 'y' }, { id: 'y', parent: 'x' }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /cycle/);
});

test('chord: a 360 px los nombres largos van enteros a la leyenda', () => {
  const names = ['Gobierno Regional del Biobío', 'Subsecretaría de Educación Superior', 'Universidad de Concepción'];
  const data = E([[names[0], names[1], 5], [names[1], names[2], 4], [names[2], names[0], 3]]);
  const small = texts(plot({ type: 'chord', data, width: 360 }));
  for (const n of names) assert.ok(small.some((s) => s.includes(n)), n);
  assert.ok(!small.some((s) => s.includes('…')));
});

test('flowchart: un id fuera de nodes avisa con sugerencia; las palabras no se salen a 360 px', () => {
  const nodes = [{ id: 'comprar' }, { id: 'pagar' }];
  const w = safePlot({ type: 'flowchart', nodes, edges: [{ from: 'comprar', to: 'pagr' }] }).warnings.filter((x) => x.code === 'edge-node');
  assert.equal(w.length, 1);
  assert.match(w[0].fix, /pagar/);
  assert.ok(!safePlot({ type: 'flowchart', nodes, edges: [{ from: 'comprar', to: 'pagar' }] }).warnings.some((x) => x.code === 'edge-node'));
  const svg = plot({ type: 'flowchart', width: 360, nodes: [{ id: 'z', label: '¿Responsabilidad extracontractual?', type: 'decision' }, ...[0, 1, 2, 3].map((i) => ({ id: i, label: 'Internacionalización' }))], edges: [0, 1, 2, 3].map((i) => ({ from: 'z', to: i })) });
  assert.match(svg, />Internacio(na)?-</); // se parte entre sílabas
});

test('very deep trees and long chains draw without exhausting the stack', () => {
  const n = 4000, rows = [];
  for (let i = 0; i < n; i++) rows.push({ id: 'n' + i, parent: i ? 'n' + (i - 1) : null, height: n - i }, { id: 'l' + i, parent: 'n' + i, height: 0 });
  rows.push({ id: 'end', parent: 'n' + (n - 1), height: 0 });
  assert.ok(safePlot({ type: 'dendrogram', data: rows, cut: n / 2 }).ok);
  assert.ok(safePlot({ type: 'dendrogram', linkage: Array.from({ length: n }, (_, i) => [i ? n + i : 0, i + 1, i + 1, i + 2]) }).ok);
  assert.ok(safePlot({ type: 'flowchart', data: Array.from({ length: 12000 }, (_, i) => ({ from: 'n' + i, to: 'n' + (i + 1) })) }).ok);
});

test('sankey: on a phone the middle stages are centred by themselves and nothing is cut', () => {
  const { relax, labelWidth, ...spec } = midSpec;
  const svg = plot({ ...spec, width: 360 });
  assert.ok(!texts(svg).some((t) => t.includes('…')));
  assert.match(tags(svg).find((t) => t.includes('Productos')), /text-anchor="middle"/);
  assert.doesNotMatch(tags(plot({ ...spec, width: 900 })).find((t) => t.includes('Productos')), /text-anchor="middle"/);
  assert.ok(safePlot({ ...spec, nodes: [{ id: 'Antofagasta', column: -1 }] }).ok);
});

test('flowchart: narrow lanes go inside each step; a return leaves by the side of its node', () => {
  const nodes = ['Secretaría de Postgrado', 'Comité Académico', 'Finanzas', 'Estudiante'].map((lane, i) => ({ id: 'n' + i, label: 'Documentación académica', lane }));
  const spec = { type: 'flowchart', nodes, edges: [0, 1, 2].map((i) => ({ from: 'n' + i, to: 'n' + (i + 1) })) };
  const svg = plot({ ...spec, width: 360 });
  assert.ok(!svg.includes('pa-lanes') && texts(svg).includes('Comité Académico') && !/-<\/text>/.test(svg));
  assert.match(svg, /en 4 carriles/);
  assert.match(plot({ ...spec, width: 360, swimlanes: true }), /pa-lanes/);
  assert.match(plot({ ...spec, width: 900 }), /pa-lanes/);
  const back = plot({ type: 'flowchart', width: 720, data: [{ from: 'A', to: 'B' }, { from: 'B', to: 'C' }, { from: 'C', to: 'D' }, { from: 'C', to: 'B', label: 'falla' }] });
  const starts = [...back.matchAll(/<path d="M([\d.]+),([\d.]+)[^>]*marker-end/g)].map((m) => m[1] + ',' + m[2]);
  assert.equal(new Set(starts).size, starts.length);
});

// ── Auditoría de 0.18: áreas, etapas y rótulos que no correspondían a los datos ──

test('wordcloud: el área de la palabra es su cuenta, también con valores parecidos; tildes sueltas y grupo destacado', () => {
  const data = [['datos', 100], ['redes', 99], ['mapas', 98], ['tablas', 97], ['grafos', 24]].map(([w, v]) => ({ w, v }));
  const svg = plot({ type: 'wordcloud', data, text: 'w', value: 'v' });
  const size = Object.fromEntries([...svg.matchAll(/<text([^>]*)>([^<]*)</g)].map((m) => [m[2], +/font-size="([\d.]+)"/.exec(m[1])[1]]));
  assert.ok(Math.abs(size.tablas / size.datos - Math.sqrt(0.97)) < 0.02, JSON.stringify(size));
  assert.ok(Math.abs(size.grafos / size.datos - Math.sqrt(0.24)) < 0.03, JSON.stringify(size));
  const nfd = texts(plot({ type: 'wordcloud', text: 'educación pública educación pública'.normalize('NFD') }));
  assert.ok(nfd.includes('educación') && nfd.includes('pública'), nfd.join());
  assert.ok(!texts(plot({ type: 'wordcloud', text: 'educación pública educación pública', stopwords: ['educacion'] })).includes('educación'));
});

test('sankey: 80 nodos en una etapa caben y conservan su alto; `column` desde 1 y a medias', () => {
  const svg = plot({ type: 'sankey', data: Array.from({ length: 80 }, (_, i) => ({ from: `o${i}`, to: 'Z', value: i + 1 })) });
  const H = +/viewBox="0 0 \d+ ([\d.]+)"/.exec(svg)[1];
  const rects = (s) => [...s.matchAll(/<rect[^>]*\srx="2"[^>]*>/g)];
  const nodes = rects(svg).map(([t]) => ['y', 'height'].map((k) => +new RegExp(`\\s${k}="([-\\d.]+)"`).exec(t)[1]));
  assert.ok(nodes.length >= 81 && nodes.every(([y, h]) => y >= 0 && h > 0 && y + h <= H), `alto ${H}`);
  const chain = [{ from: 'A', to: 'B', value: 5 }, { from: 'B', to: 'C', value: 5 }];
  const xs = (nodes) => { const s = plot({ type: 'sankey', data: chain, nodes }); assert.ok(clean(s)); return rects(s).map(([t]) => +/\sx="([-\d.]+)"/.exec(t)[1]).sort((a, b) => a - b); };
  for (const cols of [[1, 2, 3], [0, 1, 2]]) assert.equal(new Set(xs(['A', 'B', 'C'].map((id, i) => ({ id, column: cols[i] })))).size, 3);
  assert.equal(new Set(xs([{ id: 'B', column: 2 }])).size, 3, 'C va después de B');
});

test('waffle y ribbon: las fracciones no se redondean a enteros', () => {
  const waffle = plot({ type: 'waffle', data: [{ k: 'a', v: 0.6 }, { k: 'b', v: 0.4 }], label: 'k', value: 'v' });
  assert.ok(texts(waffle).some((t) => /0,6/.test(t)) && texts(waffle).some((t) => /0,01/.test(t)), texts(waffle).join('|'));
  const ribbon = tips(plot({ type: 'ribbon', data: [{ r: 'X', k: 'a', v: 0.2 }, { r: 'X', k: 'b', v: 0.3 }], row: 'r', label: 'k', value: 'v' })).join(' | ');
  assert.ok(/0,2\b/.test(ribbon) && /0,3\b/.test(ribbon), ribbon);
});

test('flowchart: un carril que sólo está en los nodos es suyo; el retorno no cruza al vecino', () => {
  const lanes = texts(plot({ type: 'flowchart', lanes: ['Ventas', 'Bodega'], nodes: [{ id: 'a', lane: 'Ventas' }, { id: 'b', lane: 'Bodega' }, { id: 'c', lane: 'Finanzas' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }] }));
  assert.ok(lanes.includes('Finanzas'), lanes.join('|'));
  const svg = plot({ type: 'flowchart', direction: 'TB', edges: [['Inicio', 'A'], ['Inicio', 'B'], ['Inicio', 'C'], ['B', 'D'], ['D', 'B']].map(([from, to]) => ({ from, to })) });
  assert.ok(clean(svg));
});

test('radar: `domain` acota el dibujo; filas repetidas de una serie se promedian', () => {
  const long = [50, 120, 200].map((v, i) => ({ e: 'xyz'[i], v }));
  const pts = [...plot({ type: 'radar', data: long, axis: 'e', value: 'v', domain: [0, 50] }).matchAll(/<circle[^>]*\scx="([-\d.]+)" cy="([-\d.]+)"/g)].map((m) => [+m[1], +m[2]]);
  assert.ok(pts.length && pts.every(([x, y]) => x > 0 && x < 720 && y > 0), JSON.stringify(pts));
  const wide = plot({ type: 'radar', data: [{ s: 'X', a: 1, b: 2, c: 3 }, { s: 'X', a: 5, b: 6, c: 7 }], axes: ['a', 'b', 'c'], label: 's' });
  assert.ok(tips(wide).some((t) => /\b3\b/.test(t)) && !tips(wide).some((t) => /\b7\b/.test(t)), tips(wide).join(' / '));
});

test('donut: lo destacado no se pliega en «Otros»', () => {
  const data = Array.from({ length: 9 }, (_, i) => ({ k: `p${i}`, v: 20 - 2 * i }));
  assert.match(plot({ type: 'donut', data, label: 'k', value: 'v', highlight: 'p8' }), /#DC008D/i);
});

test('alluvial: fechas con nombre, rótulos dentro del lienzo y un error claro sin valores', () => {
  const month = ['2024-01', '2024-02'].flatMap((m, i) => ['A', 'B'].map((s, j) => ({ m, s, v: 3 + i + j })));
  assert.ok(texts(plot({ type: 'alluvial', data: month, x: 'm', y: 'v', series: 's' })).some((t) => /ene/.test(t)));
  const many = [2000, 2001].flatMap((y) => Array.from({ length: 40 }, (_, i) => ({ y, s: `s${i}`, v: 1 + i })));
  const ys = [...plot({ type: 'alluvial', data: many, x: 'y', y: 'v', series: 's' }).matchAll(/<text[^>]*\sy="([-\d.]+)"/g)].map((m) => +m[1]);
  assert.ok(Math.min(...ys) >= 0);
  assert.throws(() => plot({ type: 'alluvial', data: month.map((r) => ({ ...r, v: 0 })), x: 'm', y: 'v', series: 's' }), /positivos/);
});

test('lint: chord con `matrix` y flowchart con solo `nodes` son válidos; un autoenlace avisa y el nodo queda en la red', () => {
  assert.ok(safePlot({ type: 'chord', names: ['A', 'B'], matrix: [[0, 5], [3, 0]] }).ok);
  assert.ok(safePlot({ type: 'flowchart', nodes: [{ id: 'a' }, { id: 'b' }] }).ok);
  assert.ok(!safePlot({ type: 'bar', data: [], x: 'a', y: 'b' }).ok);
  const r = safePlot({ type: 'network', data: [{ from: 'A', to: 'B', value: 3 }, { from: 'C', to: 'C', value: 100 }], from: 'from', to: 'to', value: 'value' });
  assert.ok(r.warnings.some((w) => w.code === 'self-loop') && /data-node="C"/.test(r.svg));
});
