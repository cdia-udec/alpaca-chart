// Heatmap y escalas por clases (colorScale con breaks), más bandas de grupos y raleo de rótulos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint } from '../src/index.js';
import { binnedScale } from '../src/colorscales.js';
import { measure } from '../src/text.js';
import { texts, tips, count } from './helpers.js';

const skinned = (svg, color) => assert.match(svg, new RegExp(`html\\.classic \\.pa-skin-[a-z0-9]+\\{[^}]*${color}`));
const firstCellY = (svg) => Math.min(...[...svg.matchAll(/<g class="pa-m"[^>]*><rect x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1]));
const groupBand = (svg, axis = 'x') => svg.match(new RegExp(`<g class="pa-groups pa-groups-${axis}">.*?</g>(?=<|$)`, 's'))[0];

// Migración entre regiones: diagonal grande, una celda vacía, enlaces por fila y columna.
const regions = ['Arica', 'Tarapacá', 'Antofagasta'];
const flows = [];
for (const a of regions) for (const b of regions) flows.push({ born: a, lives: b, people: a === b ? 600000 : a === 'Arica' && b === 'Antofagasta' ? null : 1000 + a.length * 100 + b.length, href: `/es/region/${a}/`, cref: `/es/region/${b}/` });
const fm = { type: 'heatmap', data: flows, x: 'lives', y: 'born', value: 'people', width: 600, locale: 'en', format: 'integer' };

// Sectores por región con familias (grupos de columnas) y valores alrededor de 0.
const sectors = ['Agro', 'Pesca', 'Minería', 'Industria', 'Comercio'];
const fam = { Agro: 'Recursos naturales renovables', Pesca: 'Recursos naturales renovables', Minería: 'Minería', Industria: 'Industria', Comercio: 'Servicios' };
const sg = regions.flatMap((r, i) => sectors.map((s, j) => ({ sector: s, region: r, family: fam[s], d: r === 'Arica' && s === 'Pesca' ? null : ((i * 5 + j) % 7) - 3 })));
const hm = { type: 'heatmap', data: sg, x: 'sector', y: 'region', value: 'd', width: 600, locale: 'en' };
const famColors = { 'Recursos naturales renovables': '#6e8b3d', Minería: '#b5651d', Servicios: '#5a6fae' };

// Rejilla chica para las escalas por clases.
const grid = [];
for (const y of ['A', 'B', 'C']) for (const x of ['p', 'q', 'r', 's']) grid.push({ x, y, v: { A: -2, B: 0.1, C: 3 }[y] * (x.charCodeAt(0) - 110), g: x < 'r' ? 'G1' : 'G2', z: y === 'C' ? 'Z2' : 'Z1' });
const gs = { type: 'heatmap', data: grid, x: 'x', y: 'y', value: 'v', width: 520 };
const bins = { colors: ['#2166AC', '#92C5DE', '#F7F7F7', '#F4A582', '#B2182B'], breaks: [-4, -1, 1, 4] };
const DIV = ['#2166AC', '#4393C3', '#92C5DE', '#F4A582', '#D6604D', '#B2182B'];

// ── enlaces, rótulos, celdas ───────────────────────────────────────────────
test('rowHref / colHref: los rótulos de fila y columna enlazan; URLs inseguras no; también como función', () => {
  const svg = plot({ ...fm, rowHref: 'href', colHref: 'cref' });
  for (const r of regions) assert.equal(count(svg, new RegExp(`<a href="/es/region/${r}/" class="pa-link">`, 'g')), 2, r);
  assert.doesNotMatch(plot({ ...fm, data: flows.map((r) => ({ ...r, href: 'javascript:alert(1)' })), rowHref: 'href' }), /javascript:/);
  assert.match(plot({ ...fm, colHref: (l) => `/c/${l.length}` }), /<a href="\/c\/5" class="pa-link">/);
});

test('xLabelAngle: cabezas giradas arriba o abajo; las recortadas guardan el nombre en el tooltip', () => {
  const long = flows.map((r) => ({ ...r, lives: r.lives + ' y sus alrededores inmediatos del norte grande' }));
  const svg = plot({ ...fm, data: long, xLabelAngle: -90, xLabelPosition: 'top' });
  assert.equal(count(svg, /text-anchor="start" transform="rotate\(-90 /g), 3);
  assert.ok(tips(svg).includes('Arica y sus alrededores inmediatos del norte grande'));
  assert.ok(+/<text x="[\d.]+" y="([\d.]+)"[^>]*transform="rotate/.exec(svg)[1] < firstCellY(svg), 'sobre la primera fila');
  assert.match(plot({ ...fm, xLabelAngle: -45 }), /text-anchor="end" transform="rotate\(-45/);
});

test('cellGap: 0 junta las celdas (sin redondeo); [x, y] por eje', () => {
  const a = plot({ ...fm, cellGap: 0 });
  assert.doesNotMatch(a, /class="pa-m"[^>]*><rect[^>]*rx="3"/);
  const w = [...a.matchAll(/class="pa-m"[^>]*><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].slice(0, 2).map((m) => [+m[1], +m[2]]);
  assert.ok(Math.abs(w[0][0] + w[0][1] - w[1][0]) < 0.02);
  assert.match(plot({ ...fm, cellGap: [1, 4] }), /class="pa-m"[^>]*><rect[^>]*rx="3"/);
});

test('diagonal: color propio fuera de la escala, con su entrada de leyenda y línea de tooltip', () => {
  const svg = plot({ ...fm, diagonal: { label: 'Born and lives here', color: '#7A3E9D', opacity: 0.5 } });
  assert.equal(count(svg, /fill="#7A3E9D" fill-opacity="0.5"/g), 3);
  assert.ok(texts(svg).includes('Born and lives here'));
  assert.ok(tips(svg).some((t) => t.includes('600,000') && t.includes('Born and lives here')));
  // La rampa se calcula solo con los cruces.
  const legend = texts(svg.slice(0, svg.indexOf('pa-body')));
  assert.ok(!legend.includes('600,000') && legend.includes('2,108'), legend.join('|'));
  // Un vacío en la diagonal sigue siendo «sin dato».
  const miss = flows.map((r) => (r.born === 'Arica' && r.lives === 'Arica' ? { ...r, people: null } : r));
  assert.equal(count(plot({ ...fm, data: miss, diagonal: { label: 'x', color: '#7A3E9D' } }), /fill="#7A3E9D"/g), 3); // 2 celdas + muestra
});

test('cellColor: un campo nombra la clase de la celda, con color de `colors`', () => {
  const data = flows.map((r) => ({ ...r, kind: r.born === 'Tarapacá' && r.lives === 'Arica' ? 'Revised' : null }));
  const svg = plot({ ...fm, data, cellColor: 'kind', colors: { Revised: '#C05621' } });
  assert.equal(count(svg, /fill="#C05621"/g), 2); // la celda y su muestra
  assert.ok(texts(svg).includes('Revised'));
  assert.ok(tips(svg).some((t) => t.startsWith('Tarapacá · Arica') && t.endsWith('Revised')));
});

test('labelFormat escribe el número de la celda; tooltip y leyenda siguen con format', () => {
  const svg = plot({ ...fm, labels: true, labelFormat: (v) => (v > 2000 ? '' : 'n'), format: (v) => `${v} people` });
  assert.ok(texts(svg).includes('n'));
  assert.ok(tips(svg).some((t) => /\d+ people/.test(t)));
});

test('rowTip: el texto de la fila va en su rótulo, no en cada celda', () => {
  const data = [{ r: 'A', c: '1', v: 1, n: 'Normal: 10' }, { r: 'A', c: '2', v: 2, n: 'Normal: 10' }, { r: 'B', c: '1', v: 3 }];
  const s = { type: 'heatmap', data, x: 'c', y: 'r', value: 'v' };
  assert.equal(count(plot({ ...s, rowTip: 'n' }), /data-tip="Normal: 10"/g), 1);
  assert.doesNotMatch(plot(s), /Normal: 10/);
  assert.match(plot({ ...s, rowTip: (l) => `row ${l}` }), /data-tip="row B"/);
});

test('cornerLabel: en la esquina vacía, partido en \\n; abajo bajo las filas; recortado con tooltip', () => {
  const top = plot({ ...hm, xLabelAngle: -90, xLabelPosition: 'top', cornerLabel: 'born in ↓\nlives in →' });
  const corner = top.match(/<g class="pa-corner">(.*?)<\/g>/s)[1];
  assert.deepEqual(texts(corner), ['born in ↓', 'lives in →']);
  const ys = [...corner.matchAll(/y="([\d.]+)"/g)].map((m) => +m[1]);
  assert.ok(ys[0] < ys[1] && ys[1] < firstCellY(top));
  assert.ok(+plot({ ...hm, cornerLabel: 'born in ↓ / lives in →' }).match(/<g class="pa-corner"><text x="[\d.]+" y="([\d.]+)"/)[1] > firstCellY(top));
  const long = 'where each person was born, against where each person lives now';
  assert.match(plot({ ...hm, width: 300, cornerLabel: long }), new RegExp(`<g class="pa-corner" data-tip="${long}">`));
  assert.doesNotMatch(plot(hm), /pa-corner/);
});

// ── vacíos, floor/ceiling, filas vacías ────────────────────────────────────
test('missing: gap no dibuja, plain un contorno, hatch un patrón; missingLabel en el tooltip', () => {
  const data = [{ x: 'a', y: 'r', v: 1 }, { x: 'b', y: 'r', v: null }, { x: 'a', y: 's', v: 2 }, { x: 'b', y: 's', v: 3 }];
  const s = { type: 'heatmap', data, x: 'x', y: 'y', value: 'v' };
  assert.equal(count(plot({ ...s, missing: 'gap' }), /class="pa-m"/g), 3);
  assert.match(plot({ ...s, missing: 'plain' }), /fill="transparent" stroke=/);
  assert.match(plot({ ...s, missing: 'hatch' }), /<pattern id="pa-hm-nd-/);
  assert.ok(tips(plot(hm)).includes('Arica · Pesca\n—'));
  assert.ok(tips(plot({ ...hm, missingLabel: 'no data' })).includes('Arica · Pesca\nno data'));
});

test('floor: la celda bajo el piso queda sin color y conserva su valor en el tooltip', () => {
  const data = [{ x: 'a', y: 'r', v: 0.5 }, { x: 'b', y: 'r', v: 1.4 }, { x: 'c', y: 'r', v: 2 }];
  assert.match(plot({ type: 'heatmap', data, x: 'x', y: 'y', value: 'v', floor: 1.2, width: 400 }), /data-tip="r · a\n0,5"><rect[^>]*fill="transparent"/);
});

test('emptyRow: una fila sin valores se escribe de lado a lado, sin salirse de la rejilla', () => {
  const data = [{ x: 'a', y: 'r', v: 1 }, { x: 'b', y: 'r', v: 2 }, { x: 'a', y: 's', v: null }, { x: 'b', y: 's', v: null }];
  const svg = plot({ type: 'heatmap', data, x: 'x', y: 'y', value: 'v', emptyRow: 'sin dato', width: 400 });
  assert.ok(texts(svg).includes('sin dato'));
  assert.equal(count(svg, /class="pa-m"/g), 3);
  const narrow = plot({ ...fm, data: flows.map((r) => (r.born === 'Arica' ? { ...r, people: null } : r)), width: 358, emptyRow: 'no data — the register for this region was withheld by the source' });
  assert.ok(texts(narrow).some((t) => t.endsWith('…')));
});

// ── escalas por clases ─────────────────────────────────────────────────────
test('colorScale por clases: celdas con el color de su clase y leyenda escalonada (format en los cortes)', () => {
  const svg = plot({ ...gs, colorScale: bins });
  for (const c of ['#2166AC', '#B2182B']) assert.match(svg, new RegExp(`fill="${c}"`));
  assert.equal(count(svg, /class="pa-key"/g), 5);
  for (const b of ['−4', '−1', '1', '4']) assert.ok(texts(svg).includes(b));
  assert.ok(texts(plot({ ...gs, colorScale: bins, format: (v) => `${v} u` })).includes('-4 u'));
});

test('colorScale por clases en coropletas y en treemap por cambio', () => {
  const c = plot({ type: 'choropleth', geo: 'chile', data: [{ r: 'Biobío', v: 3 }, { r: 'Maule', v: 9 }], key: 'r', value: 'v', colorScale: { colors: ['#EEEEEE', '#999999', '#333333'], breaks: [2, 5] }, width: 400 });
  assert.match(c, /#999999/);
  assert.match(c, /#333333/);
  const d = [{ g: 'A', k: 'a', v: 10, t: 2023 }, { g: 'B', k: 'c', v: 8, t: 2023 }, { g: 'A', k: 'a', v: 8, t: 2022 }, { g: 'B', k: 'c', v: 9, t: 2022 }];
  const t = plot({ type: 'treemap', data: d, path: ['g', 'k'], value: 'v', time: 't', colorBy: 'change', colorScale: { colors: ['#B2182B', '#EEEEEE', '#2166AC'], breaks: [-0.05, 0.05] }, width: 500 });
  assert.match(t, /#2166AC/);
  assert.match(t, /#B2182B/);
});

test('colorScale por clases: cortes y colores que no calzan son un error con arreglo', () => {
  const bad = { ...gs, colorScale: { colors: ['#000', '#fff'], breaks: [0, 1] } };
  assert.equal(safePlot(bad).ok, false);
  assert.ok(lint(bad).errors.some((e) => e.code === 'colorscale-breaks'));
  assert.equal(safePlot({ ...bad, colorScale: { name: 'Blues', breaks: [0, 1, 2] } }).ok, true);
});

test('colorScale closed: "right" deja un valor igual al corte en la clase de abajo (heatmap y mapa)', () => {
  const cs3 = (extra) => binnedScale({ colorScale: { colors: ['#aaaaaa', '#bbbbbb', '#cccccc'], breaks: [10, 20], ...extra } });
  assert.deepEqual([9, 10, 15, 20, 21].map(cs3().cls), [0, 1, 1, 2, 2]);
  assert.deepEqual([9, 10, 15, 20, 21].map(cs3({ closed: 'right' }).cls), [0, 0, 1, 1, 2]);
  assert.throws(() => cs3({ closed: 'up' }), /closed/);
  const d = [{ x: 'a', y: 'r', v: 10 }, { x: 'b', y: 'r', v: 20 }];
  const cs = { colors: ['#111111', '#555555', '#999999'], breaks: [10, 20] };
  const fills = (svg) => [...svg.matchAll(/<g class="pa-m"[^>]*><rect [^>]*fill="(#[0-9a-f]+)"/gi)].map((m) => m[1]);
  assert.deepEqual(fills(plot({ type: 'heatmap', data: d, x: 'x', y: 'y', value: 'v', colorScale: cs })), ['#555555', '#999999']);
  assert.deepEqual(fills(plot({ type: 'heatmap', data: d, x: 'x', y: 'y', value: 'v', colorScale: { ...cs, closed: 'right' } })), ['#111111', '#555555']);
  assert.match(plot({ type: 'choropleth', geo: 'chile', data: [{ r: 'Maule', v: 20 }], key: 'r', value: 'v', colorScale: { ...cs, closed: 'right' }, width: 400 }), /fill="#555555"/);
});

test('colorScale: cortes repetidos se funden (sin lanzar) y la clase vacía se va; decrecientes lanzan', () => {
  const five = ['#000000', '#111111', '#222222', '#333333', '#444444'];
  const b = binnedScale({ colorScale: { colors: five, breaks: [1, 5, 5, 9] } });
  assert.deepEqual(b.breaks, [1, 5, 9]);
  assert.deepEqual(b.colors, ['#000000', '#111111', '#333333', '#444444']);
  assert.deepEqual([0, 1, 4, 5, 8, 9].map(b.color), ['#000000', '#111111', '#111111', '#333333', '#333333', '#444444']);
  assert.deepEqual([5, 5.1].map(binnedScale({ colorScale: { colors: five, breaks: [1, 5, 5, 9], closed: 'right' } }).color), ['#111111', '#333333']);
  assert.throws(() => binnedScale({ colorScale: { colors: ['#aaaaaa', '#bbbbbb', '#cccccc'], breaks: [2, 1] } }), /creciente/);
  const spec = { ...hm, colorScale: { colors: ['#000000', '#333333', '#666666', '#999999', '#cccccc'], breaks: [-1, 0.5, 0.5, 2] } };
  assert.equal(safePlot(spec).ok, true);
  assert.ok(lint(spec).suggestions.some((s) => s.code === 'colorscale-repeated-breaks'));
  assert.doesNotMatch(plot(spec), /<rect[^>]*fill="#666666"/);
});

// ── midClass ───────────────────────────────────────────────────────────────
test('midClass: "neutral" pinta la clase del 0 con el tinte del tema; { color } con el dado; un color malo vuelve a neutral', () => {
  const mid = { colors: ['#2166AC', '#92C5DE', '#F7F7F7', '#F4A582', '#B2182B'], breaks: [-2, -0.5, 0.5, 2] };
  const tint = plot({ ...hm, colorScale: mid, midClass: 'neutral' });
  assert.doesNotMatch(tint.replace(/<style>.*?<\/style>/s, '').replace(/<g class="pa-legend".*?<\/g><\/g>/s, ''), /fill="#F7F7F7"/);
  assert.match(plot({ ...hm, colorScale: mid, midClass: { color: '#f3ece0' } }), /fill="#f3ece0"/);
  assert.equal(plot({ ...hm, colorScale: mid, midClass: { color: 'not a color!' } }), tint);
  assert.ok(lint({ ...hm, colorScale: mid, midClass: { color: 'nope!' } }).warnings.some((w) => w.code === 'midclass-color'));
});

test('midClass con colores divergentes sin el del medio: se inserta donde va el 0', () => {
  const breaks = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];
  const same = (a, b) => assert.equal(plot({ ...hm, colorScale: a, midClass: { color: '#f3ece0' } }), plot({ ...hm, colorScale: b, midClass: { color: '#f3ece0' } }));
  same({ colors: DIV, breaks }, { colors: [...DIV.slice(0, 3), '#f3ece0', ...DIV.slice(3)], breaks });
  // Desparejo (dos cortes bajo 0) y con reverse.
  const c3 = ['#000001', '#000002', '#000003'];
  same({ colors: c3, breaks: [-2, -1, 1] }, { colors: ['#000001', '#000002', '#f3ece0', '#000003'], breaks: [-2, -1, 1] });
  same({ colors: c3, breaks: [-2, -1, 1], reverse: true }, { colors: ['#000001', '#f3ece0', '#000002', '#000003'], breaks: [-2, -1, 1], reverse: true });
  assert.ok(safePlot({ ...hm, colorScale: { colors: DIV, breaks }, midClass: 'neutral' }).ok);
  assert.ok(!lint({ ...hm, colorScale: { colors: DIV, breaks }, midClass: 'neutral' }).errors.some((e) => e.code === 'colorscale-breaks'));
  // Sin midClass la lista corta sigue siendo un error; con 0 en un corte no hay dónde insertar.
  assert.equal(safePlot({ ...hm, colorScale: { colors: DIV, breaks } }).ok, false);
  assert.equal(safePlot({ ...hm, colorScale: { colors: DIV.slice(0, 5), breaks: [-2, -1, 0, 1, 2] }, midClass: 'neutral' }).ok, false);
});

// ── grupos ─────────────────────────────────────────────────────────────────
test('xGroup / yGroup: bandas con nombres de grupo en heatmap, bar y strip, sin reordenar', () => {
  const h = plot({ ...gs, xGroup: 'g', yGroup: 'z', width: 600 });
  assert.match(h, /class="pa-groups pa-groups-x"/);
  assert.match(h, /class="pa-groups pa-groups-y"/);
  for (const n of ['G1', 'G2', 'Z1', 'Z2']) assert.ok(texts(h).includes(n), n);
  const d = [['Arica', 'Norte'], ['Atacama', 'Norte'], ['Santiago', 'Centro'], ['Biobío', 'Sur'], ['Aysén', 'Sur']].map(([r, z], i) => ({ r, z, v: i + 1 }));
  assert.match(plot({ type: 'bar', horizontal: true, sort: 'none', data: d, x: 'r', y: 'v', yGroup: 'z', width: 358 }), /pa-groups-y/);
  const vb = plot({ type: 'bar', horizontal: false, sort: 'none', data: d, x: 'r', y: 'v', xGroup: 'z', width: 600 });
  assert.match(vb, /pa-groups-x/);
  assert.ok(texts(vb).indexOf('Arica') < texts(vb).indexOf('Aysén'));
  assert.match(plot({ type: 'strip', data: d.flatMap((r) => [r, { ...r, v: r.v + 1 }]), x: 'r', y: 'v', xGroup: 'z', width: 600 }), /pa-groups-x/);
  assert.equal(safePlot({ type: 'bar', data: d, x: 'r', y: 'v', xGroup: 'nope' }).ok, false);
});

test('xGroup: un nombre de grupo recortado está entero en su tooltip', () => {
  const svg = plot({ ...hm, xGroup: 'family', width: 420 });
  assert.ok(texts(svg).some((t) => /^Recursos.*…$/.test(t)));
  assert.ok(tips(svg).includes('Recursos naturales renovables'));
  assert.ok(!tips(svg).includes('Servicios'), 'el que cabe no lleva tooltip');
});

test('groupColors: una franja del color de cada grupo en el borde de la banda que da a la rejilla', () => {
  const band = groupBand(plot({ ...hm, xGroup: 'family', groupColors: famColors }));
  for (const c of Object.values(famColors)) assert.match(band, new RegExp(`<rect [^>]*height="3" fill="${c}"/>`));
  assert.equal(count(band, /height="3"/g), 3);
  assert.match(plot({ ...hm, x: 'region', y: 'sector', yGroup: 'family', groupColors: famColors }), /<g class="pa-groups pa-groups-y">.*<rect [^>]*width="3"[^>]*fill="#b5651d"/s);
  assert.ok(lint({ ...hm, groupColors: famColors }).warnings.some((w) => w.code === 'groupcolors-no-group'));
  assert.ok(lint({ ...hm, xGroup: 'family', groupColors: { Nope: '#000' } }).suggestions.some((w) => w.code === 'groupcolors-unknown'));
});

test('groupStripe "labels": la franja entre los rótulos de columna y la rejilla; "grid" es lo de siempre', () => {
  const s = { ...hm, xGroup: 'family', groupColors: famColors, xLabelPosition: 'top' };
  const top = plot({ ...s, groupStripe: 'labels' });
  const rects = [...top.match(/<g class="pa-group-stripes">(.*?)<\/g>/s)[1].matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="3"/g)];
  assert.equal(rects.length, 3);
  for (const r of rects) assert.ok(Math.abs(+r[1] + 5 - (firstCellY(top) - 1)) < 1.01);
  assert.doesNotMatch(groupBand(top), /height="3"/);
  assert.ok(texts(groupBand(top)).includes('Minería'));
  assert.match(groupBand(plot(s)), /height="3"/);
  assert.equal(plot({ ...s, groupStripe: 'grid' }), plot(s));
  assert.match(plot({ ...hm, x: 'region', y: 'sector', yGroup: 'family', groupColors: famColors, groupStripe: 'labels' }), /<g class="pa-group-stripes"><rect x="[\d.]+" y="[\d.]+" width="3"/);
  assert.ok(lint({ ...hm, xGroup: 'family', groupStripe: 'labels' }).suggestions.some((x) => x.code === 'groupstripe-no-colors'));
  assert.ok(lint({ ...s, groupStripe: 'label' }).errors.some((e) => e.code === 'enum-groupStripe'));
});

// ── raleo de rótulos ───────────────────────────────────────────────────────
test('xTicks / yTicks cada N (heatmap y barras)', () => {
  const data = [];
  for (let t = 2000; t < 2012; t++) for (const y of ['a', 'b', 'c', 'd']) data.push({ t: String(t), y, v: t % 7 });
  const labs = texts(plot({ type: 'heatmap', data, x: 't', y: 'y', value: 'v', xTicks: { every: 5 }, yTicks: { every: 2 }, width: 900 }));
  assert.ok(['2000', '2005', '2010', 'a', 'c'].every((l) => labs.includes(l)) && !labs.includes('2001') && !labs.includes('b'));
  const bl = texts(plot({ type: 'bar', horizontal: false, sort: 'none', data: data.filter((r) => r.y === 'a'), x: 't', y: 'v', xTicks: { every: 3 }, width: 900 }));
  assert.ok(bl.includes('2003') && !bl.includes('2004'));
});

// ── esquema, lint, skins y colores CSS ─────────────────────────────────────
test('las opciones del heatmap están en el esquema; lint pide campos que existan y nombres para clases y diagonal', () => {
  const r = lint({ ...fm, rowHref: 'href', colHref: 'cref', xLabelAngle: -90, xLabelPosition: 'top', cellGap: 0, diagonal: { label: 'x' }, cellColor: 'href', labelFormat: 'integer' });
  assert.ok(!r.warnings.some((w) => w.code === 'unknown-option'), JSON.stringify(r.warnings));
  assert.ok(lint({ ...fm, rowHref: 'nope' }).errors.some((e) => e.code === 'field' && e.message.includes('nope')));
  const data = flows.map((d) => ({ ...d, kind: d.born === d.lives ? 'Stayed' : null }));
  assert.ok(lint({ ...fm, data, cellColor: 'kind' }).suggestions.some((t) => t.code === 'cellcolor-no-color'));
  assert.ok(!lint({ ...fm, data, cellColor: 'kind', colors: { Stayed: '#123456' } }).suggestions.some((t) => t.code === 'cellcolor-no-color'));
  assert.ok(lint({ ...fm, diagonal: true }).suggestions.some((t) => t.code === 'diagonal-label'));
});

test('diagonal, midClass y groupColors pasan por skins y colores var()', () => {
  const pair = (k, a, b) => [{ [k]: a }, { when: 'html.classic', [k]: b }];
  skinned(plot({ ...fm, xLabelAngle: -90, xLabelPosition: 'top', rowHref: 'href', cellGap: 0, skins: pair('diagonal', { label: 'Stayed', color: '#5a6fae' }, { label: 'Stayed', color: '#0b3f8c' }) }), '#0b3f8c');
  assert.match(plot({ ...fm, diagonal: { label: 'Stayed', color: 'var(--azul, #5a6fae)' } }), /var\(--azul, #5a6fae\)/);
  const mid = plot({ ...hm, colorScale: { colors: DIV, breaks: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5] }, skins: pair('midClass', { color: '#f3ece0' }, { color: '#f4f6f9' }) });
  assert.match(mid, /fill="#f3ece0" style="fill:var\(--pa-s\d+\)"/);
  skinned(mid, '#f4f6f9');
  assert.match(plot({ ...hm, colorScale: { colors: DIV, breaks: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5] }, midClass: { color: 'var(--neutro, #f3ece0)' } }), /var\(--neutro, #f3ece0\)/);
  skinned(plot({ ...hm, xGroup: 'family', xLabelPosition: 'top', groupStripe: 'labels', skins: pair('groupColors', { Minería: '#b5651d' }, { Minería: '#7a3e00' }) }), '#7a3e00');
});

// (de tick-trim.test.js, F1)

test('colorScale acepta nombres CSS en la lista', () => {
  const r = safePlot({ type: 'heatmap', data: [{ x: 'a', y: 'b', v: 1 }, { x: 'b', y: 'a', v: 2 }], x: 'x', y: 'y', value: 'v', colorScale: ['white', 'steelblue'] });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

// ── 4 & 11. heatmap ─────────────────────────────────────────────────────────
const hmData = ['Arica', 'Biobío', 'Magallanes'].flatMap((y, j) => ['Minería', 'Comercio', 'Salud', 'Educación'].map((x, i) => ({ y, x, v: i + j, fam: i < 2 ? 'Industria y comercio' : 'Servicios' })));
const hm2 = { type: 'heatmap', data: hmData, x: 'x', y: 'y', value: 'v', xGroup: 'fam', groupColors: { 'Industria y comercio': '#aa3300', Servicios: '#118844' }, groupStripe: 'labels', xLabelPosition: 'top', width: 358 };

test('heatmap groupLabels: false drops the group-name band and keeps the colored stripes (named in their tooltip)', () => {
  const on = plot(hm2), off = plot({ ...hm2, groupLabels: false });
  assert.match(on, /pa-groups-x/);
  assert.doesNotMatch(off, /pa-groups/);
  assert.match(off, /<g class="pa-group-stripes"><rect[^>]*fill="#aa3300" data-tip="Industria y comercio"\/>/);
  const h = (s) => +/viewBox="0 0 \d+ ([\d.]+)"/.exec(s)[1];
  assert.ok(h(off) < h(on));
  // Without groupStripe, the stripes also move next to the labels.
  assert.match(plot({ ...hm2, groupStripe: undefined, groupLabels: false }), /pa-group-stripes/);
});

test('heatmap rowLabelWidth caps the row-label column; yLabelPosition "above" writes the name over its row', () => {
  const long = hmData.map((r) => ({ ...r, y: r.y + ' y Antártica Chilena, región del extremo sur del país' }));
  const base = { type: 'heatmap', data: long, x: 'x', y: 'y', value: 'v', width: 720 };
  const firstCell = (s) => +/<g class="pa-m"[^>]*><rect x="([\d.]+)"/.exec(s)[1];
  assert.ok(firstCell(plot({ ...base, rowLabelWidth: 0.45 })) > firstCell(plot(base)));
  assert.equal(firstCell(plot({ ...base, rowLabelWidth: 0.45 })), firstCell(plot({ ...base, rowLabelWidth: 0.45 * 720 })));
  const above = plot({ ...base, yLabelPosition: 'above' });
  assert.ok(firstCell(above) < 40);
  assert.match(above, new RegExp(`>${long[0].y}<`)); // whole name, full width
  const cellY = +/<g class="pa-m"[^>]*><rect x="[\d.]+" y="([\d.]+)"/.exec(above)[1];
  const nameY = +new RegExp(`<text[^>]*y="([\\d.]+)"[^>]*>${long[0].y}<`).exec(above)[1];
  assert.ok(nameY < cellY);
  assert.ok(lint({ ...base, rowLabelWidth: -1 }).errors.some((e) => e.code === 'enum-rowLabelWidth'));
});

test('colorScale reads rgb() / rgba() colors instead of dropping them', () => {
  const d = [{ x: 'a', y: 'p', v: 1 }, { x: 'b', y: 'p', v: 5 }, { x: 'c', y: 'p', v: 3 }];
  const s = { type: 'heatmap', data: d, x: 'x', y: 'y', value: 'v' };
  assert.equal(plot({ ...s, colorScale: ['rgb(255, 255, 255)', 'rgba(0,0,255,0.5)'] }), plot({ ...s, colorScale: ['#ffffff', '#0000ff'] }));
  assert.equal(plot({ ...s, colorScale: { colors: ['rgb(255,255,255)', 'rgb(0,0,255)'] } }), plot({ ...s, colorScale: { colors: ['#ffffff', '#0000ff'] } }));
  const r = lint({ ...s, title: 't', source: 's', colorScale: ['#fff', 'rgb(0,0,255)', 'nocolor'] });
  assert.ok(r.warnings.some((w) => w.code === 'colorscale-color' && /nocolor/.test(w.message)));
});

const cells = [];
for (const d of ['Lun', 'Mar', 'Mié']) for (const h of ['08', '10', '12']) cells.push({ d, h, v: d.length * +h + (h === '12' ? 40 : 0) });
const legendY = (svg) => +/<g class="pa-legend">[\s\S]*?<rect class="pa-ramp" x="[\d.]+" y="([\d.]+)" width="([\d.]+)" height="10" rx="3" fill="url\(#/.exec(svg)[1];
const rampW = (svg) => +/<rect class="pa-ramp" x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="10" rx="3" fill="url\(#/.exec(svg)[1];
const cellsTop = (svg) => Math.min(...[...svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="[\d.]+" rx="3" fill="#/g)].map((m) => +m[1]));

test('heatmap: la barra de color va abajo por omisión, ancha y con marcas', () => {
  const svg = plot({ type: 'heatmap', data: cells, x: 'h', y: 'd', value: 'v', source: 'datos' });
  assert.ok(legendY(svg) > cellsTop(svg), 'la barra queda bajo las celdas');
  assert.ok(rampW(svg) >= 200, `ancha: ${rampW(svg)}`);
  // Más marcas que los dos extremos.
  const legend = /<g class="pa-legend">([\s\S]*?)<\/g>\s*(<text|<\/svg|<g)/.exec(svg)?.[1] ?? svg;
  const ticks = (legend.match(/<line /g) || []).length;
  assert.ok(ticks >= 3, `marcas: ${ticks}`);
  // No choca con la fuente: queda arriba de ella o, si caben, a su izquierda en la misma línea.
  const [, srcX, srcY] = /<text x="([\d.]+)" y="([\d.]+)"[^>]*text-anchor="end"[^>]*>Fuente/.exec(svg).map(Number);
  const rampX = +/class="pa-ramp" x="([\d.]+)"/.exec(svg)[1];
  assert.ok(legendY(svg) + 10 + 15 < srcY || rampX + rampW(svg) + 20 < srcX - measure('Fuente: datos', 12), 'la barra y sus marcas no tocan la fuente');
});

test('heatmap y corr: `legend: "top"` sigue dejando la barra arriba', () => {
  const top = plot({ type: 'heatmap', data: cells, x: 'h', y: 'd', value: 'v', legend: 'top' });
  assert.ok(legendY(top) < cellsTop(top));
  const rows = Array.from({ length: 30 }, (_, i) => ({ a: i, b: i * 2 + (i % 3), c: 30 - i }));
  const corr = plot({ type: 'corr', data: rows });
  const corrTop = plot({ type: 'corr', data: rows, legend: 'top' });
  assert.ok(legendY(corr) > legendY(corrTop));
});

test('heatmap: valores a ambos lados de 0, escala divergente; celda vacía rayada con su nota; decimales parejos', () => {
  const data = [['a', 'p', -2.5], ['a', 'q', 3], ['b', 'p', 1.25]].map(([x, y, v]) => ({ x, y, v }));
  const svg = plot({ type: 'heatmap', data, x: 'x', y: 'y', value: 'v' });
  assert.ok(texts(svg).includes('sin dato') && texts(svg).includes('3,00') && texts(svg).includes('−2,50'));
  assert.ok(texts(svg).includes('−3')); // la rampa es simétrica en torno a 0
  assert.ok(!texts(plot({ type: 'heatmap', data, x: 'x', y: 'y', value: 'v', diverging: false, missing: 'tint' })).includes('sin dato'));
});

test('heatmap: años desordenados van en orden; uno de mayor a menor se respeta; un solo valor no lleva rampa', () => {
  const at = (years) => { const svg = plot({ type: 'heatmap', data: years.map((y, i) => ({ z: 'a', y, v: i })), x: 'y', y: 'z', value: 'v' }); return [...svg.matchAll(/>(20\d\d)<\/text>/g)].map((m) => +m[1]); };
  assert.deepEqual(at([2016, 2018, 2015, 2017]), [2015, 2016, 2017, 2018]);
  assert.deepEqual(at([2018, 2017, 2016]), [2018, 2017, 2016]);
  assert.doesNotMatch(plot({ type: 'heatmap', data: [{ a: 'x', b: 'y', v: 3 }], x: 'a', y: 'b', value: 'v' }), /linearGradient/);
});

test('fechas ISO como nombres: columnas de heatmap y paneles por mes; el total negativo no tapa su nombre', () => {
  const data = ['2024-01', '2024-02'].flatMap((m) => ['a', 'b'].map((r, i) => ({ m, r, v: i + 1 })));
  assert.match(plot({ type: 'heatmap', data, x: 'm', y: 'r', value: 'v', meta: false }), />ene 2024</);
  assert.match(plot({ type: 'bar', data, x: 'r', y: 'v', facet: 'm', locale: 'en', meta: false }), />Jan 2024</);
  const w = plot({ type: 'waterfall', horizontal: false, data: [{ k: 'x', v: 10 }, { k: 'y', v: -40 }], x: 'k', y: 'v', meta: false });
  const ys = [...w.matchAll(/<text[^>]* y="([\d.]+)"[^>]*>(−30|Total)</g)].map((m) => [m[2], +m[1]]);
  assert.ok(Math.abs(ys[0][1] - ys[1][1]) > 12, JSON.stringify(ys));
});
