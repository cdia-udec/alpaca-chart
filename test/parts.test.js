// Partes de un todo: treemap, sunburst, donut/pie, waffle, ribbon y wordcloud,
// más la jerarquía y squarify. La galería completa está en gallery.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, resolve, themes } from '../src/index.js';
import { squarify } from '../src/charts/treemap.js';
import { buildHierarchy, findNode } from '../src/hierarchy.js';
import { countWords } from '../src/charts/wordcloud.js';
import { exportaciones3 } from '../examples/specs-parts.js';
import { tips, clean, count, texts } from './helpers.js';
import { contrast } from '../src/theme.js';
import { wordsGallery } from '../examples/specs-words.js';

const skinned = (svg, color) => assert.match(svg, new RegExp(`html\\.classic \\.pa-skin-[a-z0-9]+\\{[^}]*${color}`));
const marks = (svg) => count(svg, /class="pa-m"/g);

// ── jerarquía, treemap, sunburst ───────────────────────────────────────────
test('squarify anidado conserva el área en cada nivel y no se sale', () => {
  const { root } = buildHierarchy({ data: exportaciones3, path: ['sector', 'subsector', 'producto'], value: 'valor' });
  const check = (node, x, y, w, h) => {
    if (!node.children.length) return;
    const rects = squarify(node.children, x, y, w, h);
    assert.ok(Math.abs(rects.reduce((a, r) => a + r.w * r.h, 0) - w * h) < 1e-6 * w * h + 1e-6);
    for (const r of rects) {
      assert.ok(r.x >= x - 1e-9 && r.y >= y - 1e-9 && r.x + r.w <= x + w + 1e-6 && r.y + r.h <= y + h + 1e-6);
      check(r, r.x, r.y, r.w, r.h);
    }
  };
  check(root, 0, 0, 640, 400);
});

test('la jerarquía agrega filas repetidas y respeta depth', () => {
  const data = [{ a: 'X', b: 'p', v: 1 }, { a: 'X', b: 'p', v: 2 }, { a: 'X', b: 'q', v: 3 }, { a: 'Y', b: 'r', v: 10 }, { a: 'Y', b: 'r', v: -5 }];
  const { root } = buildHierarchy({ data, path: ['a', 'b'], value: 'v' });
  assert.equal(root.value, 16);
  assert.deepEqual(root.children.map((c) => c.name), ['Y', 'X']);
  assert.equal(findNode(root, ['X', 'p']).value, 3);
  assert.ok(buildHierarchy({ data, path: ['a', 'b'], value: 'v', depth: 1 }).root.children.every((c) => c.children.length === 0));
});

const ex3 = { data: exportaciones3, path: ['sector', 'subsector', 'producto'], value: 'valor' };

test('treemap: data-drill en grupos y foco con migas de pan', () => {
  assert.ok(plot({ type: 'treemap', ...ex3 }).includes(`data-drill='["Minería"]'`));
  const f = plot({ type: 'treemap', ...ex3, focus: ['Agro'] });
  assert.ok(f.includes(`data-drill='[]'`), 'miga raíz');
  assert.ok(f.includes('>Cerezas<') && !f.includes('>Cobre<'));
  assert.ok(f.includes(`data-drill='["Agro","Fruta fresca"]'`));
});

test('sunburst: arcos con hijos llevan data-drill y el foco sube con el centro', () => {
  assert.ok(plot({ type: 'sunburst', ...ex3 }).includes(`data-drill='["Minería","Metálica"]'`));
  assert.ok(plot({ type: 'sunburst', ...ex3, focus: ['Minería'] }).includes(`class="pa-center" data-drill='[]'`));
});

test('treemap y sunburst: un foco sobre una hoja muestra al padre, no un gráfico vacío', () => {
  const data = [{ r: 'A', g: 'x', v: 5 }, { r: 'A', g: 'y', v: 2 }, { r: 'B', g: 'x', v: 3 }];
  for (const type of ['treemap', 'sunburst']) {
    const leaf = plot({ type, data, path: ['r', 'g'], value: 'v', focus: ['A', 'x'] });
    assert.ok(clean(leaf) && leaf.includes('>A<'), type);
    assert.equal(marks(leaf), marks(plot({ type, data, path: ['r', 'g'], value: 'v', focus: ['A'] })), type);
  }
});

test('treemap groupTitles: un título por grupo y áreas proporcionales entre grupos', () => {
  const data = [];
  const groups = { A: [40, 25, 10, 5], B: [30, 12, 8], C: [20, 6, 4, 3], D: [9, 6], E: [3, 2] };
  for (const [g, vals] of Object.entries(groups)) vals.forEach((v, i) => data.push({ g, m: `${g}${i}`, v }));
  const spec = { type: 'treemap', data, path: ['g', 'm'], value: 'v', width: 720, height: 480 };
  assert.doesNotMatch(plot({ ...spec, groupTitles: false }), /class="pa-band"/);
  const svg = plot({ ...spec, groupTitles: true });
  assert.ok(count(svg, /class="pa-band"/g) >= 4);
  assert.match(svg, />A</);
  // La franja del título se suma al grupo: cada hoja grande mide su valor a una sola escala.
  const val = new Map(data.map((d) => [d.m, d.v]));
  const k = [];
  for (const m of svg.matchAll(/<g class="pa-m"[^>]*data-tip="([^"]*)"[^>]*><rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"/g)) {
    const name = m[1].split(/&#10;|\n/)[0].split(' › ').pop();
    if (val.get(name) >= 10) k.push((+m[2] * +m[3]) / val.get(name));
  }
  assert.ok(k.length >= 4 && Math.max(...k) / Math.min(...k) < 1.12, `px² por unidad: ${k}`);
});

test('treemap groupTitles "auto" (por omisión): el primer nivel lleva título y ahorra la leyenda; false los apaga', () => {
  const data = [];
  const groups = { A: [40, 25, 10], B: [30, 12, 8], C: [20, 6, 4], D: [9, 6], E: [8, 2] };
  for (const [g, vals] of Object.entries(groups)) vals.forEach((v, i) => data.push({ g, m: `${g}${i}`, v }));
  const spec = { type: 'treemap', data, path: ['g', 'm'], value: 'v', width: 720, height: 480 };
  const bands = (s) => count(plot({ ...spec, ...s }), /class="pa-band"/g);
  assert.ok(bands({}) >= 4, 'los grupos donde cabe, con su nombre');
  assert.ok(!plot({ ...spec, data: data.filter((d) => 'AB'.includes(d.g)) }).includes('pa-legend'), 'todos nombrados: sin leyenda');
  assert.ok(plot({ ...spec, groupTitles: false }).includes('pa-legend'), 'sin títulos vuelve la leyenda');
  assert.ok(bands({ highlight: 'A' }) >= 3, 'highlight: el resto va en gris');
  assert.ok(bands({ colorBy: 'change', compareData: data.map((d) => ({ ...d, v: d.v * 0.9 })) }) >= 3, 'color por variación');
  assert.ok(bands({ legend: false }) >= 3, 'sin leyenda');
  assert.equal(bands({ highlight: 'A', groupTitles: false }), 0, 'false los apaga siempre');
  const nine = [...data, ...['F', 'G', 'H', 'I'].flatMap((g) => [{ g, m: g + '0', v: 7 }, { g, m: g + '1', v: 3 }])];
  assert.ok(count(plot({ ...spec, data: nine }), /class="pa-band"/g) >= 3, 'un noveno grupo cae en el gris de Otros');
  // Dentro de un grupo, los subgrupos comparten el color del padre: llevan título.
  const deep = data.map((d) => ({ ...d, s: d.m.endsWith('0') ? 'uno' : 'dos' }));
  assert.ok(count(plot({ ...spec, data: deep, path: ['g', 's', 'm'], focus: ['A'] }), /class="pa-band"/g) >= 2);
  assert.equal(safePlot({ ...spec, groupTitles: 'auto' }).ok, true);
  assert.equal(safePlot({ ...spec, groupTitles: 'yes' }).ok, false);
});

test('treemap con grupos: título con el valor, nombre dentro de un grupo chico y atenuar al pasar el puntero', () => {
  const data = [];
  for (let i = 0; i < 10; i++) data.push({ g: 'Grande', m: 'G' + i, v: 100 + i });
  for (let i = 0; i < 8; i++) data.push({ g: 'Chico', m: 'Un elemento con nombre largo ' + i, v: 8 });
  const svg = plot({ type: 'treemap', data, path: ['g', 'm'], value: 'v', width: 480, groupTitles: true, showValues: true });
  assert.match(svg, /class="pa-band"[^]*?>Grande<[^]*?% · 1\.045</, 'nombre, participación y valor');
  // «Chico» no tiene lugar para la franja y sus teselas no llevan nombre: el del grupo va dentro, sin tapar tooltips.
  assert.match(svg, /<g class="pa-glabel" pointer-events="none">[^]*?>Chico</);
  // Cada grupo es un bloque que se puede abrir; al pasar sobre uno, los demás se atenúan.
  assert.match(svg, /<g class="pa-groups">/);
  assert.doesNotMatch(svg, /pa-group:hover|fill-opacity/); // color sólido, sin atenuar grupos
  assert.equal(count(svg, /class="pa-group"[^>]*data-drill/g), 2);
  // Canal ancho entre grupos y fino entre teselas: un treemap sin grupos no lleva la regla.
  assert.doesNotMatch(plot({ type: 'treemap', data, label: 'm', value: 'v' }), /pa-groups/);
});

// ── donut / pie ────────────────────────────────────────────────────────────
test('dona: agrupa en Otros, etiquetas exteriores con guía, media dona y pie', () => {
  const data = Array.from({ length: 9 }, (_, i) => ({ k: 'Cat ' + i, v: 10 - i }));
  assert.ok(plot({ type: 'donut', data, label: 'k', value: 'v' }).includes('>Otros<'));
  const out = plot({ type: 'donut', data: data.slice(0, 5), label: 'k', value: 'v', labels: 'outside', width: 760 });
  assert.equal(count(out, /<path d="M[^"]+L[^"]+L[^"]+" fill="none"/g), 5, 'una guía por segmento');
  assert.ok(plot({ type: 'donut', half: true, data: data.slice(0, 3), label: 'k', value: 'v' }).includes('Total'));
  assert.ok(plot({ type: 'pie', data: data.slice(0, 4), label: 'k', value: 'v' }).includes('data-pa-type="pie"'));
});

test('dona: sin valores positivos es un error claro; una sola porción es un círculo sin NaN', () => {
  assert.equal(safePlot({ type: 'donut', data: [{ a: 'x', v: 0 }, { a: 'y', v: -2 }], label: 'a', value: 'v' }).ok, false);
  assert.throws(() => plot({ type: 'pie', data: [{ a: 'x', v: 0 }], label: 'a', value: 'v' }), /valores positivos/);
  assert.ok(clean(plot({ type: 'donut', data: [{ a: 'x', v: 5 }], label: 'a', value: 'v' })));
});

// ── waffle ─────────────────────────────────────────────────────────────────
const wdata = [{ s: 'Exact', n: 812 }, { s: 'Rounding', n: 290 }, { s: 'Discrepancy', n: 47 }];
const wspec = { type: 'waffle', data: wdata, series: 's', value: 'n', width: 520, locale: 'en' };
const squaresOf = (svg) => (svg.match(/<path d="M[^"]*"/g) || []).map((p) => count(p, /Z/g));

test('waffle: un cuadro por unidad, el mayor primero, leyenda con cuentas', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ k: i < 20 ? 'A' : i < 27 ? 'B' : 'C' }));
  const svg = plot({ type: 'waffle', data: rows, series: 'k', locale: 'en' });
  assert.deepEqual(squaresOf(svg), [20, 7, 3]);
  assert.match(svg, />A · 20</);
  assert.match(svg, /data-tip="A\n20 \(66\.7%\)"/);
});

test('waffle: totales grandes toman una unidad redonda y los cuadros suman el total redondeado', () => {
  const svg = plot(wspec);
  assert.match(svg, />1 square = 5</);
  assert.equal(squaresOf(svg).reduce((a, b) => a + b, 0), Math.round(1149 / 5));
  assert.match(svg, /data-tip="Discrepancy\n47 \(4\.1%\)\n9 × 5"/);
});

test('waffle: columns, order, facet, highlight; sin valores es un error', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ k: i % 2 ? 'A' : 'B', g: i < 6 ? 'X' : 'Y' }));
  assert.match(plot({ type: 'waffle', data: rows, series: 'k', columns: 4, height: 200 }), /<svg/);
  const ord = plot({ type: 'waffle', data: rows, series: 'k', order: ['B', 'A'] });
  assert.ok(ord.indexOf('data-tip="B') < ord.indexOf('data-tip="A'));
  assert.ok(count(plot({ type: 'waffle', data: rows, series: 'k', facet: 'g' }), /data-pa-type="waffle"/g) >= 2);
  assert.match(plot({ ...wspec, highlight: 'Exact' }), /#D2CEC7/i);
  assert.equal(safePlot({ type: 'waffle', data: [{ s: 'a', n: 0 }], series: 's', value: 'n' }).ok, false);
});

const checks = [
  ...Array.from({ length: 7 }, (_, i) => ({ status: 'Exact', label: `Population ${i}`, body: `Published: ${100 + i}\nRebuilt: ${100 + i}` })),
  { status: 'Declared difference', label: 'Households', body: 'Published: 50\nRebuilt: 49\nDifference: 1' },
  { status: 'Exact', label: 'Last exact', body: 'Published: 1\nRebuilt: 1' },
];
const wf = { type: 'waffle', data: checks, series: 'status', locale: 'en', width: 300, legend: false, tooltip: { title: 'label', text: 'body', replace: true } };

test('waffle perSquare: una marca por cuadro con su propia fila, en el orden de las series', () => {
  const t = tips(plot({ ...wf, perSquare: true, order: ['Exact', 'Declared difference'] }));
  assert.equal(t.length, checks.length);
  assert.ok(t.includes('Last exact\nPublished: 1\nRebuilt: 1'));
  assert.equal(t.findIndex((x) => x.startsWith('Households')), checks.length - 1);
  assert.equal(tips(plot(wf)).length, 2, 'sin perSquare, una marca por serie');
  // Con campo de valor cada fila llena su cuenta; con unidad > 1 vuelve a una marca por serie.
  const svg = plot({ type: 'waffle', data: [{ s: 'a', v: 2, who: 'Ana' }, { s: 'a', v: 1, who: 'Bea' }, { s: 'b', v: 3, who: 'Caro' }], series: 's', value: 'v', perSquare: true, tooltip: { title: 'who', replace: true } });
  assert.deepEqual(tips(svg), ['Ana', 'Ana', 'Bea', 'Caro', 'Caro', 'Caro']);
  const big = { type: 'waffle', data: [{ s: 'a', v: 4000 }, { s: 'b', v: 1000 }], series: 's', value: 'v', perSquare: true };
  assert.equal(tips(plot(big)).length, 2);
  assert.ok(lint(big).warnings.some((w) => w.code === 'waffle-persquare-unit'));
});

const sq = { type: 'waffle', data: Array.from({ length: 37 }, (_, i) => ({ r: i < 30 ? 'Exact' : 'Declared', who: 'check ' + i })), series: 'r', perSquare: true, columns: 12, cellSize: 11, padding: 0 };

test('waffle perSquare: un <rect> por cuadro, liviano (menos bytes que los arcos de antes)', () => {
  const svg = plot({ ...sq, meta: false });
  assert.equal(count(svg, /<g class="pa-m"[^>]*><rect /g), 37);
  assert.match(svg, /<rect x="[\d.]+" y="[\d.]+" width="9" height="9" rx="1.5" fill=/);
  assert.ok(svg.length < 7000, String(svg.length));
});

test('waffle cellRadius: 0 esquinas rectas, un número fija rx (tope: un círculo), en ambos modos', () => {
  const sharp = plot({ ...sq, cellRadius: 0 });
  assert.match(sharp, /width="9" height="9" fill=/);
  assert.doesNotMatch(sharp, /height="9" rx=/);
  assert.match(plot({ ...sq, cellRadius: 1 }), /width="9" height="9" rx="1"/);
  assert.match(plot({ ...sq, cellRadius: 40 }), /rx="4.5"/);
  const series = { type: 'waffle', data: [{ s: 'a', v: 40 }, { s: 'b', v: 25 }], series: 's', value: 'v' };
  assert.match(plot(series), /a[\d.]+,[\d.]+ 0 0 1/);
  assert.doesNotMatch(plot({ ...series, cellRadius: 0 }), /a[\d.]+,[\d.]+ 0 0 1/);
});

test('waffle bajo skins: por serie y por cuadro', () => {
  skinned(plot({ ...wspec, skins: [{ palette: ['#6e86c8', '#d9714f', '#19a17d'] }, { when: 'html.classic', palette: ['#0b3f8c', '#d52b1e', '#1d7a74'] }] }), '#0b3f8c');
  const cols = (a, b) => [{ colors: { Exact: a, Declared: '#d9714f', 'Declared difference': '#d9714f' } }, { when: 'html.classic', colors: { Exact: b, Declared: '#d52b1e', 'Declared difference': '#d52b1e' } }];
  const rects = plot({ ...sq, skins: cols('#6e86c8', '#0b3f8c') });
  assert.match(rects, /<rect [^>]*fill="#6e86c8" style="fill:var\(--pa-s\d+\)"/);
  skinned(rects, '#d52b1e');
  assert.equal(tips(plot({ ...wf, perSquare: true, skins: cols('#6e86c8', '#0b3f8c') })).length, checks.length);
});

// ── ribbon ─────────────────────────────────────────────────────────────────
const rdata = [
  { row: 'A', label: 'North', value: 300 }, { row: 'A', label: 'Centre', value: 600 }, { row: 'A', label: 'South', value: 100 },
  { row: 'B', label: 'Far north', value: 200 }, { row: 'B', label: 'Centre', value: 1300 }, { row: 'B', label: 'South', value: 500 },
];
const rspec = { type: 'ribbon', data: rdata, width: 720, locale: 'en' };
const rects = (svg) => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/g)].map((m) => ({ x: +m[1], y: +m[2], w: +m[3] }));

test('ribbon: una marca por parte, en el orden de los datos, con su parte de la fila', () => {
  const svg = plot(rspec);
  assert.equal(marks(svg), 6);
  assert.match(svg, /data-tip="North\n300 · 30% of A"/);
  const r = rects(svg);
  assert.ok(r[0].x < r[1].x && r[1].x < r[2].x && r[0].y === r[1].y);
});

test('ribbon: escala común (el largo sigue al total) o share (todas llenas); un nombre va dentro solo si cabe', () => {
  const len = (svg) => {
    const ys = [...new Set(rects(svg).map((r) => r.y))];
    return ys.map((y) => rects(svg).filter((r) => r.y === y).reduce((s, r) => s + r.w, 0));
  };
  const [a, b] = len(plot(rspec));
  assert.ok(Math.abs(b / a - 2) < 0.05);
  const [pa, pb] = len(plot({ ...rspec, scale: 'share' }));
  assert.ok(Math.abs(pa - pb) < 1);
  assert.ok(!/>Far north</.test(plot({ ...rspec, width: 260 })));
});

test('ribbon: rows con metadatos, breaks, highlight, enlaces y detalle en el tooltip', () => {
  const svg = plot({
    ...rspec, rows: [{ id: 'B', label: 'Later', note: 'prelim.', href: '/b/' }, { id: 'A', label: 'Earlier' }],
    breaks: [{ before: 'A', label: 'A war' }], highlight: 'B',
    href: 'link', detail: 'more', data: rdata.map((r) => ({ ...r, link: '/x/', more: 'line one\nline two' })),
  });
  assert.ok(svg.indexOf('>Later<') < svg.indexOf('>Earlier<'));
  for (const re of [/prelim\.<\/tspan>/, /stroke-dasharray="3 3"/, />A war</, /opacity="0\.32"/, /<a href="\/b\/" class="pa-link">/, /line one\nline two"/]) assert.match(svg, re);
});

// ── wordcloud ──────────────────────────────────────────────────────────────
test('wordcloud: palabras vacías por idioma (también sin tildes)', () => {
  const w = (t, locale) => countWords(t, { locale }).map((x) => x.text);
  assert.deepEqual(w('tambien casa también', 'es'), ['casa']);
  assert.deepEqual(w('não casa uma', 'pt'), ['casa']);
  assert.deepEqual(w('les maison pour', 'fr'), ['maison']);
  assert.deepEqual(w('und Haus nicht', 'de'), ['Haus']);
});

test('wordcloud: la misma palabra en dos series se conserva en ambas', () => {
  const svg = plot({ type: 'wordcloud', data: [{ w: 'agua', s: 'g1', n: 5 }, { w: 'agua', s: 'g2', n: 3 }], text: 'w', value: 'n', series: 's' });
  assert.equal(count(svg, />agua</g), 2);
});

// (de layout-gaps, audit-bar y bugs-0.11, F1)

const tree = [
  ['Minería', 'Cobre', 5000], ['Minería', 'Litio', 900], ['Minería', 'Hierro y otros minerales metálicos', 320], ['Minería', 'Oro', 3],
  ['Servicios', 'Comercio al por mayor y al por menor', 2600], ['Servicios', 'Transporte y almacenamiento', 800], ['Servicios', 'Actividades financieras y de seguros', 1500], ['Servicios', 'Administración pública', 5],
  ['Agro', 'Fruta', 1100],
].map(([fam, leaf, v]) => ({ fam, leaf, v }));
const tm = { type: 'treemap', data: tree, path: ['fam', 'leaf'], value: 'v' };

test('treemap: tileLabels "wrap" escribe nombres largos en varias líneas; auto por omisión; lint rechaza valores raros', () => {
  const spec = { ...tm, width: 320, height: 420, legend: false };
  const auto = plot(spec);
  assert.doesNotMatch(auto, />Hierro y</);
  assert.match(plot({ ...spec, tileLabels: 'wrap' }), />Hierro y</);
  assert.equal(auto, plot({ ...spec, tileLabels: 'auto' }));
  assert.ok(lint({ ...spec, tileLabels: 'wrapped' }).errors.length > 0);
});

test('treemap: una parte que no es cero nunca se escribe 0%', () => {
  const svg = plot({ ...tm, data: [...tree, { fam: 'Pesca', leaf: 'Algas', v: 5 }], width: 720 });
  assert.match(svg, />Pesca &lt;0,1%</);
  assert.match(plot({ ...tm, data: [...tree, { fam: 'Pesca', leaf: 'Algas', v: 5 }], width: 720, locale: 'en' }), />Pesca &lt;0\.1%</);
  assert.match(plot({ ...tm, data: [...tree, { fam: 'Pesca', leaf: 'Algas', v: 12 }], width: 720 }), />Pesca 0,1%</);
});

test('treemap: shareOf escribe la parte del grupo, del total o ambas al enfocar', () => {
  const spec = { ...tm, width: 720, focus: ['Minería'] };
  assert.match(plot(spec), />80%</);
  assert.equal(plot(spec), plot({ ...spec, shareOf: 'group' }));
  assert.match(plot({ ...spec, shareOf: 'total' }), />41% del total</);
  assert.match(plot({ ...spec, shareOf: 'both' }), />80% · 41% del total</);
  assert.match(plot({ ...spec, shareOf: 'both', locale: 'en' }), />80% · 41% of total</);
  const top = { ...spec, focus: undefined };
  assert.equal(plot(top), plot({ ...top, shareOf: 'both' }), 'sin foco, una sola parte');
});

test('treemap: la tinta de los rótulos sigue a cada skin (tinta sobre claro, blanco sobre oscuro)', () => {
  const pale = { Cobre: '#e9c98f', Litio: '#ead2a6', Fruta: '#bfe3d5', Minería: '#e9c98f', Servicios: '#c9d3ea', Agro: '#bfe3d5' };
  const dark = { Cobre: '#5a3a0c', Litio: '#6b4a18', Fruta: '#0f4d48', Minería: '#5a3a0c', Servicios: '#0b3f8c', Agro: '#0f4d48' };
  const ink = ['#2f2a24', '#10202f'];
  const svg = plot({ ...tm, width: 640, height: 340, legend: false, skins: [{ colors: pale, theme: { ink: `var(--ink, ${ink[0]})` } }, { when: 'html.classic', colors: dark, theme: { ink: `var(--ink, ${ink[1]})` } }] });
  const css = /<style>([\s\S]*?)<\/style>/.exec(svg)[1];
  const block = (sel) => Object.fromEntries((new RegExp(sel + '\\{([^}]*)\\}').exec(css)[1]).split(';').map((d) => [d.slice(0, d.indexOf(':')), d.slice(d.indexOf(':') + 1)]));
  const skins = [block('\\.pa-skin-[a-z0-9]+'), block('html\\.classic \\.pa-skin-[a-z0-9]+')];
  const value = (attrV, style, k) => { const v = /fill:var\((--pa-s\d+)\)/.exec(style || ''); if (!v) return attrV; const c = skins[k][v[1]]; const m = /^var\(--[\w-]+,\s*(.+)\)$/.exec(c); return m ? m[1] : c; };
  let checked = 0;
  for (const m of svg.matchAll(/<g class="pa-m"[^>]*>(<rect [^>]*>)((?:<text [^>]*>[^<]*<\/text>)+)/g)) {
    const rf = /fill="([^"]+)"/.exec(m[1])[1], rs = (/style="([^"]*)"/.exec(m[1]) || [])[1];
    for (const t of m[2].matchAll(/<text ([^>]*)>/g)) for (const k of [0, 1]) {
      const fg = value(/fill="([^"]+)"/.exec(t[1])[1], (/style="([^"]*)"/.exec(t[1]) || [])[1], k), bg = value(rf, rs, k);
      assert.equal(fg.toLowerCase(), k === 0 ? ink[0] : '#ffffff', `skin ${k}: ${fg} sobre ${bg}`);
      assert.ok(contrast(fg, bg) >= 4.5);
      checked++;
    }
  }
  assert.ok(checked >= 8);
});

test('sunburst: un focus que no es lista no lanza', () => {
  const data = [{ a: 'x', b: 'p', v: 1 }, { a: 'y', b: 'q', v: 2 }];
  for (const focus of [{ a: 1 }, 5, 'x', null]) assert.doesNotThrow(() => plot({ type: 'sunburst', data, path: ['a', 'b'], value: 'v', focus }), JSON.stringify(focus));
});

test('kpi y waffle: columns raros usan el valor por defecto; enorme no deja anchos negativos; meta con valor no numérico sin NaN', () => {
  const noBad = (svg) => assert.ok(clean(svg.replace(/<style[\s\S]*?<\/style>/g, '')));
  for (const columns of [0, -2, 'a', [], [1, 2], NaN]) {
    const k = plot({ type: 'kpi', items: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }], columns });
    assert.match(k, /viewBox="0 0 720 \d+/, `kpi ${JSON.stringify(columns)}`);
    noBad(k);
    noBad(plot({ type: 'waffle', data: [{ s: 'a', v: 3 }, { s: 'b', v: 2 }], series: 's', value: 'v', columns }));
  }
  assert.doesNotThrow(() => plot({ type: 'kpi', columns: [] }));
  const huge = plot({ type: 'kpi', items: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }], columns: 1e6 });
  assert.ok(!/(width|height)="-/.test(huge));
  noBad(huge);
  noBad(plot({ type: 'kpi', items: [{ label: 'a', value: 'x', target: 0 }] }));
});

test('treemap: color sólido por categoría y variación vs periodo anterior', async () => {
  const { exportacionesAnuales: d } = await import('../examples/specs-more.js');
  const svg = plot({ type: 'treemap', data: d, path: ['sector', 'producto'], value: 'valor', time: 'año' });
  const fills = [...svg.matchAll(/data-tip="Minería › [^"]*"><rect[^>]*fill="(#[0-9A-F]{6})"/gi)].map((m) => m[1].toUpperCase());
  assert.ok(fills.length >= 4 && new Set(fills).size === 1, `Minería con varios tonos: ${[...new Set(fills)]}`);
  assert.match(svg, /▲ \d|▼ \d/); // variación en las etiquetas
  assert.match(svg, /vs 2024/); // en el tooltip
  const ch = plot({ type: 'treemap', data: d, path: ['sector', 'producto'], value: 'valor', time: 'año', colorBy: 'change' });
  assert.match(ch, /Variación vs 2024/);
});

test('squarify conserva el área total', () => {
  const rects = squarify([{ value: 6 }, { value: 6 }, { value: 4 }, { value: 3 }, { value: 2 }, { value: 2 }, { value: 1 }], 0, 0, 600, 400);
  const area = rects.reduce((a, r) => a + r.w * r.h, 0);
  assert.ok(Math.abs(area - 240000) < 1e-6);
  for (const r of rects) assert.ok(r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.w <= 600 + 1e-6 && r.y + r.h <= 400 + 1e-6);
});

test('wordcloud: legend false quita la leyenda de grupos', () => {
  const words = [{ w: 'uno', v: 5, g: 'a' }, { w: 'dos', v: 3, g: 'b' }, { w: 'tres', v: 2, g: 'a' }];
  const a = plot({ type: 'wordcloud', data: words, text: 'w', value: 'v', series: 'g' });
  const b = plot({ type: 'wordcloud', data: words, text: 'w', value: 'v', series: 'g', legend: false });
  assert.ok(a.includes('class="pa-key'));
  assert.ok(!b.includes('class="pa-key'));
});

// (texts de helpers: [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)])

test('wordcloud: las palabras más frecuentes primero y más grandes', () => {
  const svg = plot(wordsGallery[0].spec);
  const words = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" class="pa-m"[^>]*?font-size="([\d.]+)"[^>]*>([^<]+)</g)].map((m) => ({ s: +m[3], t: m[4] }));
  assert.ok(words.length > 20);
  assert.equal(words[0].t, 'datos');
  assert.ok(words[0].s > words.at(-1).s * 3);
});

test('wordcloud: texto crudo, stopwords, inferencia del tipo y lint', () => {
  const ws = countWords('Los datos y los datos. Datos para la empresa; la empresa decide.');
  assert.deepEqual(ws.sort((a, b) => b.value - a.value)[0], { text: 'datos', value: 3 });
  assert.ok(!ws.some((w) => ['los', 'para', 'la'].includes(w.text.toLowerCase())));
  assert.equal(resolve({ text: 'hola mundo mundo' }).type, 'wordcloud');
  const r = safePlot({ text: ['Más datos, menos Excel', 'Datos limpios para decidir'] });
  assert.ok(r.ok && clean(r.svg), JSON.stringify(r.errors));
  assert.ok(lint({ type: 'wordcloud', data: [{ w: 'a', v: 1 }], locale: 'en' }).suggestions.some((s) => s.code === 'wordcloud-few'));
});

test('treemap shareOf: si la cifra larga no cabe, una más corta en vez de ninguna', () => {
  const data = [{ f: 'A', l: 'Uno', v: 600 }, { f: 'A', l: 'Dos', v: 90 }, { f: 'A', l: 'Tres', v: 60 }, { f: 'B', l: 'Otro', v: 900 }];
  const spec = { type: 'treemap', data, path: ['f', 'l'], value: 'v', focus: ['A'], width: 360, height: 300, legend: false };
  const both = texts(plot({ ...spec, shareOf: 'both' }));
  assert.ok(both.includes('80% · 36% del total'), both.join('|'));
  assert.ok(both.includes('12%') && both.includes('8%'), both.join('|'));
  const total = texts(plot({ ...spec, shareOf: 'total' }));
  assert.ok(total.includes('36% del total') && total.includes('5,5%'), total.join('|'));
});

test('treemap tileLabels "wrap": una baldosa alta escribe más de tres líneas y aún su parte', () => {
  const data = [{ f: 'A', l: 'Servicios de alojamiento y de comidas para turistas', v: 140 }, { f: 'A', l: 'Otro', v: 860 }];
  const t = texts(plot({ type: 'treemap', data, path: ['f', 'l'], value: 'v', focus: ['A'], width: 720, height: 420, legend: false, tileLabels: 'wrap' }));
  const i = t.indexOf('14%');
  assert.ok(i > 0, t.join('|'));
  const name = t.slice(t.indexOf('Otro') + 2, i);
  assert.ok(name.length > 3, name.join('|'));
  assert.equal(name.join(' '), 'Servicios de alojamiento y de comidas para turistas');
});

// ── Color de familia, vacíos, icicle y casos borde ─────────────────────────
const fam = [{ g: 'Norte', k: 'Tienda', v: 6 }, { g: 'Norte', k: 'Online', v: 4 }, { g: 'Sur', k: 'Tienda', v: 3 }, { g: 'Sur', k: null, v: 2 }];
const fspec = { data: fam, path: ['g', 'k'], value: 'v' };

test('treemap y sunburst: un nombre de más abajo no le quita el color a su familia; la ruta entera sí', () => {
  for (const type of ['treemap', 'sunburst']) {
    assert.ok(!plot({ type, ...fspec, colors: { Tienda: '#123456' } }).includes('#123456'), type);
    assert.equal(count(plot({ type, ...fspec, colors: { 'Norte › Tienda': '#123456' } }), /fill="#123456"/g), 1, type);
    // con `highlight`, la leyenda de lo apagado va apagada
    const dim = plot({ type, ...fspec, highlight: 'Norte' });
    assert.ok(count(dim, /#D2CEC7/gi) >= 2, type);
  }
});

test('jerarquía: un nivel vacío corta la rama; infinitos y negativos se omiten y se dicen; sin positivos es un error', () => {
  const { root } = buildHierarchy(fspec);
  assert.deepEqual(findNode(root, ['Sur']).children.map((c) => c.name), ['Tienda']);
  assert.ok(!plot({ type: 'sunburst', ...fspec }).includes('sin dato'));
  assert.ok(plot({ type: 'treemap', ...fspec }).includes('Sur › (sin dato)'), 'el treemap no estira a los hermanos');
  for (const type of ['treemap', 'sunburst']) {
    const svg = plot({ type, ...fspec, data: [...fam, { g: 'Norte', k: 'x', v: Infinity }, { g: 'Sur', k: 'y', v: -1 }] });
    assert.ok(clean(svg) && svg.includes('Se omite 1 valor'), type);
    assert.throws(() => plot({ type, ...fspec, data: [{ g: 'a', k: 'b', v: 0 }] }), /valores positivos/);
  }
});

test('sunburst layout "icicle": mismas marcas, drill y tooltips, el alto es el valor; muchas hojas ínfimas van juntas', () => {
  const svg = plot({ type: 'sunburst', layout: 'icicle', ...fspec, legend: false });
  const sun = plot({ type: 'sunburst', ...fspec, legend: false });
  assert.ok(clean(svg) && svg.includes(`data-drill='["Norte"]'`) && svg.includes('data-pa-type="sunburst"'));
  assert.deepEqual(tips(svg), tips(sun));
  assert.equal(plot({ type: 'icicle', ...fspec, legend: false }), svg);
  assert.ok(plot({ type: 'icicle', ...fspec, focus: ['Norte'] }).includes(`class="pa-center" data-drill='[]'`));
  const many = Array.from({ length: 20000 }, (_, i) => ({ g: 'G' + (i % 5), k: 'k' + i, v: 1 }));
  for (const layout of [undefined, 'icicle']) {
    const big = plot({ type: 'sunburst', layout, data: many, path: ['g', 'k'], value: 'v' });
    assert.ok(big.length < 100000 && />?G0 › 4000 más/.test(big));
  }
});

test('dona: legend false, bottom y left; con height la tabla entra entera; un Otros propio se suma al resto', () => {
  const data = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((k, i) => ({ k, v: 9 - i }));
  const base = { type: 'donut', data, label: 'k', value: 'v' };
  const outs = [undefined, false, 'bottom', 'top', 'left'].map((legend) => plot({ ...base, legend }));
  assert.equal(new Set(outs).size, 5);
  assert.ok(!/<rect[^>]*width="10"/.test(outs[1]), 'sin tabla');
  for (const height of [200, 260, 360]) for (const width of [320, 440]) {
    const svg = plot({ ...base, height, width });
    const ys = [...svg.matchAll(/<text[^>]* y="([\d.]+)"/g)].map((m) => +m[1]);
    assert.ok(ys.length >= 10 && Math.max(...ys) < height, `${width}×${height}`);
  }
  const o = plot({ ...base, data: [{ k: 'Otros', v: 50 }, ...data, { k: 'Seis', v: 1 }] });
  assert.equal(tips(o).filter((t) => t.startsWith('Otros')).length / 2, 1);
  assert.match(o, /Otros\n5[16]/);
});

test('ribbon: suma pares repetidos, highlight de una parte y filas en cero', () => {
  const data = [{ r: 'A', k: 'x', v: 2 }, { r: 'A', k: 'y', v: 3 }, { r: 'A', k: 'x', v: 5 }, { r: 'Z', k: 'x', v: 0 }];
  const s = { type: 'ribbon', data, row: 'r', label: 'k', value: 'v' };
  assert.equal(marks(plot(s)), 2);
  assert.match(plot(s), /data-tip="x\n7 /);
  assert.ok(clean(plot(s)));
  const hl = plot({ ...s, highlight: 'y' });
  assert.ok(!hl.includes('opacity="0.32"') && /#D2CEC7/i.test(hl));
  assert.equal(safePlot({ ...s, data: [data[3]] }).ok, false);
});

test('radar: un valor vacío no va al centro; wordcloud: frases largas en dos líneas; kpi: 1250 no es un año', () => {
  const data = ['a', 'b', 'c', 'd'].map((a, i) => ({ a, v: i === 1 ? null : 5 + i }));
  const r = plot({ type: 'radar', data, axis: 'a', value: 'v' });
  assert.equal(count(r, /<circle/g), 3);
  assert.match(r, /stroke-dasharray/);
  const cloud = plot({ type: 'wordcloud', width: 360, text: 't', value: 'v', data: [{ t: 'Ministerio de Desarrollo Social y Familia', v: 10 }, { t: 'Subsecretaría de Educación Superior', v: 9 }, { t: 'Salud', v: 7 }] });
  assert.ok(cloud.includes('Social y Familia</text>') && !/No caben|menos frecuente/.test(cloud));
  const k = plot({ type: 'kpi', items: [{ label: 'Pedidos', value: 1250 }, { label: 'Año', value: 2024 }] });
  assert.ok(k.includes('>1.250<') && k.includes('>2024<'));
});

// ── segunda ronda ──────────────────────────────────────────────────────────
const tri = ['Minería', 'Forestal'].flatMap((g, i) => ['Uno', 'Dos'].flatMap((k, j) => ['Asia', 'Europa'].map((z) => ({ g, k: k + i, z, v: 40 - 10 * i - 5 * j }))));
const tspec = { data: tri, path: ['g', 'k', 'z'], value: 'v', width: 480 };

test('treemap de tres niveles: el segundo lleva título por omisión; false lo quita', () => {
  const svg = plot({ type: 'treemap', ...tspec });
  assert.equal(count(svg, /class="pa-band"/g), 6); // los dos grupos y sus cuatro ramas
  assert.match(svg, />Uno0</);
  assert.ok(!plot({ type: 'treemap', ...tspec, groupTitles: false }).includes('pa-band'));
});

test('icicle: sin leyenda si la primera columna nombra a todos; cada rama, el color de su familia', () => {
  const svg = plot({ type: 'icicle', ...tspec });
  assert.ok(!svg.includes('pa-legend') && !svg.includes('fill-opacity'));
  assert.deepEqual([...new Set([...svg.matchAll(/<rect[^>]*rx=[^>]*fill="(#\w{6})"/g)].map((m) => m[1]))], themes.papel.categorical.slice(0, 2));
  assert.ok(plot({ type: 'icicle', ...tspec, legend: 'bottom' }).includes('pa-legend'));
  const low = [...tri, { g: 'Ínfimo', k: 'x', z: 'y', v: 0.5 }];
  assert.ok(plot({ type: 'icicle', ...tspec, data: low }).includes('pa-legend'), 'una caja sin nombre: la leyenda queda');
});

test('jerarquía con highlight de una hoja: una leyenda toda gris no va', () => {
  for (const type of ['treemap', 'sunburst']) {
    assert.ok(!plot({ type, ...tspec, highlight: 'Asia' }).includes('pa-legend'), type);
    assert.ok(plot({ type, ...tspec, highlight: 'Forestal', groupTitles: false, legend: 'bottom' }).includes('pa-legend'), type);
  }
});

test('treemap: href por hoja, también en una rama corta', () => {
  const data = [{ g: 'A', k: 'x', v: 3, u: '/ax' }, { g: 'A', k: 'y', v: 2, u: '/ay' }, { g: 'B', k: null, v: 4, u: '/b' }];
  const svg = plot({ type: 'treemap', data, path: ['g', 'k'], value: 'v', href: 'u' });
  for (const u of ['/ax', '/ay', '/b']) assert.ok(svg.includes(`href="${u}"`), u);
});

test('dona: en un ancho medio la tabla va debajo con los nombres enteros; con la leyenda pedida al lado, sin alto vacío', () => {
  const data = ['Educación superior y técnica', 'Salud', 'Vivienda y urbanismo', 'Transporte'].map((k, i) => ({ k, v: 100 - 20 * i }));
  const d = { type: 'donut', data, label: 'k', value: 'v', width: 480 };
  assert.ok(plot(d).includes('>Educación superior y técnica<'));
  assert.ok(+/height="([\d.]+)"/.exec(plot({ ...d, legend: 'right' }))[1] < 300);
  // Sin leyenda: cada segmento con su nombre afuera, en dos o tres líneas.
  const no = plot({ ...d, legend: false });
  for (const w of ['Educación', 'Salud', 'urbanismo', 'Transporte']) assert.ok(new RegExp(`>[^<]*${w}[^<]*<`).test(no.replace(/<desc[^]*?<\/desc>/, '')), w);
});

test('waffle con facet: mismo tamaño de cuadro en todos los paneles; columns son paneles', () => {
  const data = [['N', 60], ['S', 190]].flatMap(([f, v]) => [{ f, k: 'a', v }, { f, k: 'b', v: 20 }]);
  const svg = plot({ type: 'waffle', data, series: 'k', value: 'v', facet: 'f', columns: 2, perSquare: true, width: 600 });
  assert.equal(new Set([...svg.matchAll(/class="pa-m"[^>]*><rect[^>]* height="([\d.]+)"/g)].map((m) => m[1])).size, 1);
  assert.ok(+/height="([\d.]+)"/.exec(svg)[1] < 400);
  assert.match(plot({ type: 'waffle', data: data.map((r) => ({ ...r, v: r.v * 10 })), series: 'k', value: 'v', facet: 'f' }), /1 cuadro = 10/);
});

test('ribbon: la parte destacada se nombra en la leyenda', () => {
  assert.match(plot({ ...rspec, highlight: 'North' }), /pa-legend[^]*?>North</);
});
