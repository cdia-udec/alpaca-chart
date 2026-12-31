// Mapas para sitios estáticos: trazos ya proyectados (geo.paths), vistas en un solo SVG
// (CSS y alpaca-chart/views), puntos livianos, sprites, rótulos en el borde y tamaño sin style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, mapSprite, schema } from '../src/index.js';
import { parsePath, pathsToFeatures } from '../src/geo/paths.js';
import { pathD, identity } from '../src/geo/projection.js';
import { mainlandBox } from '../src/charts/choropleth.js';
import { setView, currentView, bindViews } from '../src/views-client.js';
import { attachSource } from '../src/interact.js';

// Una franja vertical de diez cuadrados (norte arriba) y una isla lejana.
const sq = (x, y, s = 9) => `M${x},${y}L${x + s},${y}L${x + s},${y + s}L${x},${y + s}Z`;
const strip = { paths: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i}`, sq(0, i * 10)])) };
const island = { paths: { ...strip.paths, far: sq(-400, 40, 3) }, names: { c0: ['Norte', 'norte'], c9: 'Sur' } };
const rows = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, a: i + 1, b: 10 - i, c: i % 2 ? 'par' : 'impar', url: `/es/comuna/c${i}/` }));
const base = { type: 'choropleth', geo: strip, data: rows, key: 'id', value: 'a', width: 600, labels: false, locale: 'en' };
const regions = (svg) => [...svg.matchAll(/<path class="pa-m[^"]*"[^>]*>/g)].map((m) => m[0]);
const attr = (tag, a) => (tag.match(new RegExp(`\\s${a}="([^"]*)"`)) || [])[1];
const css = (svg) => svg.match(/<style>(.*?)<\/style>/s)[1];
const codes = (r) => [...r.errors, ...r.warnings].map((x) => x.code);
const n = (s, re) => (s.match(re) || []).length;

// ── Trazos ya proyectados ────────────────────────────────────────────────
test('parsePath lee absolutos, relativos, H/V, curvas y números pegados; cierra anillos', () => {
  const [a] = parsePath('M10,10l5,0 0 5h-5z');
  assert.deepEqual(a.pts, [[10, 10], [15, 10], [15, 15], [10, 15]]);
  assert.equal(a.closed, true);
  const [b, c] = parsePath('M0 0H4V4L0 4ZM10-1.5.5.5'); // "-1.5.5.5" = -1.5, .5, .5
  assert.deepEqual(b.pts.at(-1), [0, 4]);
  assert.deepEqual(c.pts, [[10, -1.5], [0.5, 0.5]]);
  const [q] = parsePath('M0,0Q5,10 10,0');
  assert.equal(q.pts.length, 7);
  assert.ok(q.pts.some((p) => p[1] > 4)); // pasa cerca del control
  assert.deepEqual(parsePath('M0,0C0,10 10,10 10,0S20,-10 20,0')[0].pts.at(-1), [20, 0]);
  assert.throws(() => parsePath('L5 5', 'x'), /"x"/);
});

test('pathsToFeatures: polígonos, líneas, puntos, nombres y punto de rótulo; proyección identidad', () => {
  const fc = pathsToFeatures({ paths: { a: sq(0, 0), b: { d: 'M0,0L5,5', at: [2, 2] } }, points: { p: [3, 4] }, names: { a: ['Alfa', 'alfa'], p: 'Punto' } });
  assert.equal(fc.projection, 'identity');
  const [a, b, p] = fc.features;
  assert.deepEqual([a.geometry.type, a.properties.name], ['MultiPolygon', 'Alfa']);
  assert.deepEqual([b.geometry.type, b.properties.labelAt], ['LineString', [2, 2]]);
  assert.deepEqual([p.geometry.type, p.properties.dot], ['Point', true]);
});

test('geo: { paths } se dibuja sin proyectar: mismo orden, ids como claves, nombres en tooltips; landscape lo acuesta', () => {
  const r = regions(plot(base));
  assert.deepEqual(r.map((t) => attr(t, 'data-key')), rows.map((x) => x.id));
  const y0 = (t) => +attr(t, 'd').match(/^M[\d.]+,([\d.]+)/)[1];
  assert.ok(y0(r[0]) < y0(r[9])); // identidad: y hacia abajo
  assert.match(plot({ ...base, geo: island }), /data-tip="Norte\n1 · #10 of 10"/);
  const land = plot({ ...base, orientation: 'landscape' });
  const x0 = (t) => +attr(t, 'd').match(/^M([\d.]+),/)[1];
  assert.ok(x0(regions(land)[0]) < x0(regions(land)[9]));
  assert.ok(+attr(land, 'height') < 400);
});

test('pathPrecision / simplify: relativas a décimas por omisión, más chicas al pedirlo; null vuelve a absolutas', () => {
  const plain = plot(base), abs = plot({ ...base, pathPrecision: null }), tight = plot({ ...base, pathPrecision: 0, simplify: 0.5 });
  assert.ok(tight.length < plain.length && plain.length < abs.length);
  assert.match(attr(regions(tight)[0], 'd'), /^M\d+,\d+l[-\d .]+z$/);
  assert.match(attr(regions(plain)[0], 'd'), /^M[\d.]+,[\d.]+l[-\d .]+z$/);
  assert.doesNotMatch(abs, /d="M[^"]*l/);
  // La simplificación quita puntos casi alineados y deja los vértices.
  const wiggle = { type: 'Polygon', coordinates: [[[0, 0], [5, 0.1], [10, 0], [10, 10], [0, 10], [0, 0]]] };
  assert.equal(pathD(wiggle, identity(), { compact: { precision: 0, simplify: 0.5 } }), 'M0,0l10 0 0 10-10 0z');
  assert.equal(pathD(wiggle, identity(), { compact: { precision: 1, simplify: 0 } }), 'M0,0l5 .1 5-.1 0 10-10 0z');
});

test('fitTo "mainland" encuadra lo que el mar no separa (la isla lejana queda fuera)', () => {
  const fc = pathsToFeatures(island);
  assert.deepEqual(mainlandBox(fc.features), [0, 0, 9, 99]);
  assert.equal(mainlandBox(pathsToFeatures({ paths: { ...strip.paths, edge: sq(9, 40, 30) } }).features)[2], 39); // grande pero vecina
  assert.equal(mainlandBox(fc.features.slice(0, 3)), null);
  const w = (svg) => { const xs = [...attr(regions(svg).find((t) => attr(t, 'data-key') === 'c0'), 'd').matchAll(/[ML]([\d.-]+),/g)].map((m) => +m[1]); return Math.max(...xs) - Math.min(...xs); };
  assert.ok(w(plot({ ...base, geo: island, fitTo: 'mainland', pathPrecision: null })) > 3 * w(plot({ ...base, geo: island, pathPrecision: null })));
});

// ── Vistas ───────────────────────────────────────────────────────────────
const views = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta', value: 'b', colorScale: 'viridis' }, { id: 'c', value: 'c', highlight: 'c3' }];

test('views: una geometría; la primera vista en los atributos, las otras como clases, tooltips, leyendas y CSS', () => {
  const svg = plot({ ...base, views });
  const root = svg.match(/^<svg[^>]*>/)[0];
  assert.equal(attr(root, 'data-view'), 'a');
  assert.equal(attr(root, 'data-views'), 'a b c');
  const r = regions(svg);
  assert.equal(r.length, 10);
  assert.match(attr(r[0], 'class'), /^pa-m pv1-\d+ pv2-\d+$/);
  assert.equal(attr(r[0], 'data-tip'), 'c0\nAlpha: 1 · #10 of 10');
  assert.equal(attr(r[0], 'data-vtip-b'), 'c0\nBeta: 10 · #1 of 10');
  assert.equal(attr(r[0], 'data-vtip-c'), 'c0\nimpar');
  const scope = attr(root, 'class').split(' ')[2];
  for (const [i, id] of ['a', 'b', 'c'].entries()) assert.ok(css(svg).includes(`.${scope}:not([data-view="${id}"]) .pv${i}{display:none}`));
  assert.match(css(svg), new RegExp(`\\.${scope}\\[data-view="b"\\] \\.pv1-\\d+\\{fill:#[0-9A-F]{6}!important\\}`));
  assert.equal(n(svg, /<g class="pv\d"><g class="pa-legend pa-map-legend">/g), 3);
  assert.match(svg, /<g class="pa-outlines pv2"[^>]*><path/);
  assert.match(svg, /3 views: Alpha, Beta, c\./);
  // La primera vista pinta exactamente lo que pinta el mapa sin vistas.
  const fills = (s) => regions(s).map((t) => attr(t, 'fill'));
  assert.deepEqual(fills(plot({ ...base, views: [{ id: 'a' }, { id: 'b', value: 'b' }] })), fills(plot(base)));
});

test('views: las clases siguen la clase de color de cada valor, igual en cada piel; var() de la página dentro de una vista', () => {
  const skins = [{ theme: { sequential: ['#eeeeee', '#111111'] } }, { when: 'html.dark', theme: { sequential: ['#ffeeee', '#330000'] } }];
  const svg = plot({ ...base, views, skins });
  assert.match(svg, /html\.dark \.pa-skin-/);
  assert.match(svg, /\.pv1-\d+\{fill:#[0-9A-F]{6}!important\}/); // viridis: igual en las dos pieles
  assert.match(plot({ ...base, views: [{ id: 'a' }, { id: 'b', value: 'b' }], skins }), /\[data-view="b"\] \.pv1-\d+\{fill:var\(--pa-s\d+, #[0-9A-Fa-f]{6}\)!important\}/);
  assert.match(plot({ ...base, views: [{ id: 'a' }, { id: 'c', value: 'c', colors: { par: 'var(--par, #112233)' } }] }), /\.pv1-\d+\{fill:var\(--par, #112233\)!important\}/);
});

test('views: líneas por vista, missing "context" sin tooltip, vistas inválidas con error y lint', () => {
  const svg = plot({ ...base, views: [{ id: 'a', links: [{ from: 'c0', to: 'c9', value: 2 }] }, { id: 'b', value: 'b', links: [{ from: 'c0', to: 'c5', value: 1 }] }] });
  assert.match(svg, /<g class="pv0"><g class="pa-links"><path[^>]*data-key="c0→c9"/);
  assert.match(svg, /<g class="pv1"><g class="pa-links"><path[^>]*data-key="c0→c5"/);
  const ctx = plot({ ...base, data: rows.slice(0, 5), missing: 'context' });
  assert.equal(attr(regions(ctx)[9], 'data-tip'), undefined);
  assert.ok(attr(regions(ctx)[0], 'data-tip'));
  assert.doesNotMatch(ctx, /No data</);
  for (const [bad, re] of [[[{ id: 'A' }], /attribute/], [[{ id: 'a' }, { id: 'a' }], /Two views/], [[{ id: 'a', geo: 'chile' }], /cannot change `geo`/], [[], /list of views/]]) {
    const out = safePlot({ ...base, views: bad, title: 't', source: 's' });
    assert.equal(out.ok, false);
    assert.match(out.errors[0].message, re);
  }
  assert.throws(() => plot({ ...base, type: 'symbolmap', views }), /choropleth/);
  assert.deepEqual(lint({ ...base, title: 't', source: 's', views: [{ id: 'Bad' }, { id: 'b', value: 'nope' }] }).errors.map((e) => e.code).sort(), ['views-field', 'views-id']);
  assert.equal(lint({ ...base, title: 't', source: 's', views }).errors.length, 0);
  assert.ok(lint({ ...base, type: 'bar', x: 'id', y: 'a', views }).warnings.some((w) => w.code === 'views-type'));
  for (const [o, code] of [[{ simplify: -1 }, 'simplify'], [{ pathPrecision: 7 }, 'path-precision'], [{ microstates: 'some' }, 'enum-microstates']]) assert.ok(codes(lint({ ...base, ...o })).includes(code), code);
  for (const o of [{ views }, { pathPrecision: 1 }, { simplify: 1 }, { microstates: true }]) assert.ok(!codes(lint({ ...base, ...o })).includes('unknown-option'), Object.keys(o)[0]);
});

test('viewSelector: las reglas cuelgan de un ancestro (texto con {id} o función); validado contra salir del <style>', () => {
  const two = views.slice(0, 2);
  const svg = plot({ ...base, views: two, viewSelector: '#blk:has(input[value={id}]:checked)' });
  const c = css(svg);
  const scope = attr(svg.match(/^<svg[^>]*>/)[0], 'class').split(' ')[2];
  assert.doesNotMatch(c, /data-view/);
  assert.ok(c.includes(`.${scope} .pv1{display:none}`));
  assert.ok(c.includes(`#blk:has(input[value=b]:checked) .${scope} .pv0{display:none}`));
  assert.ok(c.includes(`#blk:has(input[value=b]:checked) .${scope} .pv1{display:inline}`));
  assert.match(c, new RegExp(`#blk:has\\(input\\[value=b\\]:checked\\) \\.${scope} \\.pv1-\\d+\\{fill:#[0-9A-F]{6}!important\\}`));
  assert.match(svg, /data-view="a" data-views="a b"/); // setView sigue funcionando
  assert.match(svg, /data-vtip-b="/);
  assert.ok(css(plot({ ...base, views: two, viewSelector: (id, i) => `.show-${id}, .pick-${i}` })).includes(':is(.show-b, .pick-1) .'));
  for (const bad of ['.x-{id}}body{color:red', '.x-{id}</style>']) assert.throws(() => plot({ ...base, views, viewSelector: bad }), /selector/);
  assert.throws(() => plot({ ...base, views, viewSelector: '.x' }), /\{id\}/);
  assert.throws(() => plot({ ...base, views: [{ id: 'a' }, { id: 'b', value: 'b', viewSelector: '.y-{id}' }] }), /viewSelector/);
  assert.ok(codes(lint({ ...base, views, viewSelector: '.x' })).includes('view-selector'));
  assert.ok(codes(lint({ ...base, viewSelector: '.x-{id}' })).includes('view-selector-alone'));
});

// El cliente: cambiar de vista es cambiar un atributo (DOM falso mínimo).
function fakeDom(svg) {
  const parse = (t) => new Map([...t.matchAll(/\s([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&#10;/g, '\n')]));
  const node = (a) => ({ getAttribute: (k) => (a.has(k) ? a.get(k) : null), setAttribute: (k, v) => a.set(k, String(v)), removeAttribute: (k) => a.delete(k), hasAttribute: (k) => a.has(k) });
  const root = node(parse(svg.match(/^<svg[^>]*>/)[0]));
  const marks = regions(svg).map((t) => node(parse(t)));
  root.matches = (sel) => sel === 'svg[data-views]';
  root.querySelectorAll = (sel) => (sel === 'style' ? [] : marks.filter((m) => m.hasAttribute(sel.match(/\[([\w-]+)\]/)[1])));
  return { root, marks };
}

test('alpaca-chart/views: setView cambia data-view y los tooltips, y vuelve; una región sin dato pierde el suyo', () => {
  const { root, marks } = fakeDom(plot({ ...base, views }));
  assert.equal(currentView(root), 'a');
  assert.equal(setView(root, 'b'), 1);
  assert.equal(root.getAttribute('data-view'), 'b');
  assert.equal(marks[0].getAttribute('data-tip'), 'c0\nBeta: 10 · #1 of 10');
  assert.equal(setView(root, 'b'), 0); // ya estaba
  assert.equal(setView(root, 'zz'), 0); // no existe
  setView(root, 'a');
  assert.equal(marks[0].getAttribute('data-tip'), 'c0\nAlpha: 1 · #10 of 10');
  const ctx = fakeDom(plot({ ...base, views: [{ id: 'a' }, { id: 'b', value: 'b', data: rows.slice(0, 3), missing: 'context' }] }));
  setView(ctx.root, 'b');
  assert.equal(ctx.marks[9].getAttribute('data-tip'), null);
  assert.equal(typeof bindViews(null), 'function');
});

// ── Puntos livianos (marcadores y extremos de líneas) ────────────────────
const hstrip = { paths: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i}`, sq(i * 10, 0)])) };
const mb = { ...base, geo: hstrip, legend: false };
const pts = [{ x: 5, y: 5, s: 10, c: '#aa0000', t: 'first' }, { x: 35, y: 5, s: 1, c: '#00aa00', t: 'second' }, { x: 75, y: 5, s: 4, c: '#aa0000', t: 'third' }];
const M = { data: pts, lon: 'x', lat: 'y', labels: false };
const dots = (svg) => [...svg.matchAll(/<circle class="pa-m[^"]*"[^>]*>/g)].map((m) => m[0]);
const group = (svg, cls = 'pa-markers') => (svg.match(new RegExp(`<g class="${cls}[^"]*"[^>]*>`)) || [])[0];

test('markers: borde en el grupo, una clase por color con una regla; nada de fill/stroke/style por punto; un color va al grupo', () => {
  const svg = plot({ ...mb, markers: { ...M, size: 's', color: 'c', label: 't' } });
  const G = group(svg);
  assert.equal(attr(G, 'stroke-width'), '1.5');
  const ds = dots(svg);
  assert.equal(ds.length, 3);
  for (const d of ds) {
    for (const a of ['fill', 'stroke', 'stroke-width', 'style', 'data-color']) assert.equal(attr(d, a), undefined, `${a} on ${d}`);
    assert.match(attr(d, 'class'), /^pa-m pk\d$/);
  }
  const scope = attr(G, 'class').split(' ')[1];
  assert.ok(css(svg).includes(`.${scope} .pk0{fill:#aa0000}`) && css(svg).includes(`.${scope} .pk1{fill:#00aa00}`));
  assert.equal(ds.filter((d) => d.includes('pk0')).length, 2);
  const one = plot({ ...mb, markers: M });
  assert.ok(attr(group(one), 'fill'));
  assert.ok(dots(one).every((d) => attr(d, 'class') === 'pa-m'));
  assert.doesNotMatch(css(one), /\.pk\d/);
  // Un mapa sin puntos no cambia.
  assert.doesNotMatch(plot(mb), /-dots|pa-edge/);
});

test('markers: stroke, strokeWidth, opacity, precision (o pathPrecision) y validación', () => {
  const m = { ...M, size: 's', maxRadius: 9 };
  const off = plot({ ...mb, markers: { ...m, stroke: false, opacity: 0.82, precision: 0 } });
  assert.deepEqual(['stroke', 'stroke-width', 'fill-opacity'].map((a) => attr(group(off), a)), [undefined, undefined, '0.82']);
  for (const d of dots(off)) {
    assert.equal(attr(d, 'fill-opacity'), undefined);
    for (const a of ['cx', 'cy', 'r']) assert.match(attr(d, a), /^-?\d+$/);
  }
  const red = group(plot({ ...mb, markers: { ...m, stroke: '#ff0000', strokeWidth: 0.5 } }));
  assert.deepEqual([attr(red, 'stroke'), attr(red, 'stroke-width')], ['#ff0000', '0.5']);
  // Sin opacity: 0,8 solo en los puntos de más de 6 px.
  const def = dots(plot({ ...mb, markers: m }));
  assert.ok(def.some((d) => attr(d, 'fill-opacity') === '0.8') && def.every((d) => attr(d, 'fill-opacity') !== '1'));
  assert.ok(dots(plot({ ...mb, pathPrecision: 1, markers: m })).every((d) => /^-?\d+(\.\d)?$/.test(attr(d, 'cx'))));
  assert.throws(() => plot({ ...mb, markers: { ...m, opacity: 2 } }), /opacity/);
  assert.throws(() => plot({ ...mb, markers: { ...m, precision: 5 } }), /precision/);
});

test('markers: pieles y var() pasan por la regla (los puntos no cambian); un color inválido no llega al <style>', () => {
  const skin = (c1, c2) => ({ markers: { ...M, data: pts.map((p, i) => ({ ...p, c: i === 1 ? c2 : c1 })), color: 'c' } });
  const sk = plot({ ...mb, skins: [skin('#aa0000', '#00aa00'), { when: 'html.dark', ...skin('#ff8888', '#88ff88') }] });
  assert.ok(dots(sk).every((d) => attr(d, 'style') === undefined));
  assert.match(css(sk), /-dots \.pk0\{fill:var\(--pa-s\d+, #aa0000\)\}/);
  assert.match(css(sk), /html\.dark \.pa-skin-[a-z0-9]+\{[^}]*#ff8888/);
  const v = plot({ ...mb, markers: { ...M, color: 'var(--accent, #0b3f8c)' } });
  assert.match(css(v), /-dots \.pk0\{fill:var\(--accent, #0b3f8c\)\}/);
  assert.ok(dots(v).every((d) => !/fill="var/.test(d)));
  assert.doesNotMatch(plot({ ...mb, markers: { ...M, data: [{ x: 5, y: 5, c: 'red}body{display:none' }, { x: 15, y: 5, c: '#00aa00' }], color: 'c' } }), /body\{display/);
});

test('markers con leyenda conservan data-color en los puntos del color de la clave; el runtime lee el color calculado', () => {
  const svg = plot({ ...mb, legend: true, markers: { ...M, data: [{ x: 5, y: 5 }, { x: 15, y: 5, color: '#00aa00' }], color: '#aa0000', legend: 'Ports' } });
  assert.equal(dots(svg).filter((d) => attr(d, 'data-color') === '#aa0000').length, 1);
  assert.match(attachSource, /closest\('\.pa-markers,\.pa-link-ends'\)/);
  assert.match(attachSource, /classList\.contains\('pa-markers'\)/);
  assert.doesNotThrow(() => new Function(`return ${attachSource}`)());
});

test('markers.minRadius (3 por omisión) y markers.tooltip / markers.format propios', () => {
  const m = { ...M, data: [{ x: 5, y: 5, s: 100 }, { x: 15, y: 5, s: 0.01 }], size: 's', maxRadius: 8 };
  const rs = (svg) => dots(svg).map((d) => +attr(d, 'r')).sort((a, b) => a - b);
  assert.deepEqual(rs(plot({ ...mb, markers: m })), [3, 8]);
  assert.deepEqual(rs(plot({ ...mb, markers: { ...m, minRadius: 0.75 } })), [0.75, 8]);
  assert.throws(() => plot({ ...mb, markers: { ...m, minRadius: -1 } }), /minRadius/);
  assert.ok(codes(lint({ ...mb, markers: { ...m, minRadius: 9 } })).includes('markers-min-radius'));
  const t = { ...M, size: 's', label: 't' };
  const tips = (o) => dots(plot({ ...mb, format: { suffix: ' u' }, markers: { ...t, ...o } })).map((d) => attr(d, 'data-tip'));
  assert.ok(tips({}).includes('first\n10 u')); // el formato del mapa
  assert.ok(tips({ format: { suffix: ' pts' } }).includes('first\n10 pts'));
  assert.ok(tips({ tooltip: (d) => ({ title: d.title.toUpperCase(), lines: [`size ${d.row.s}`] }) }).includes('FIRST\nsize 10'));
  assert.ok(tips({ tooltip: { fields: [{ field: 'c', label: 'Color' }] } }).includes('first\n10 u\nColor: #aa0000'));
  assert.ok(tips({ tooltip: { text: 't', replace: true } }).includes('first\nfirst'));
  assert.ok(tips({ tooltip: false }).every((x) => x === undefined));
});

test('views[].markers: puntos por vista en su grupo pv, false deja una vista sin, sin propios toma los del spec; clases compartidas', () => {
  const svg = plot({ ...mb, views: [{ id: 'a', markers: { ...M, data: pts.slice(0, 2) } }, { id: 'b', value: 'b', markers: { ...M, maxRadius: 4 } }, { id: 'c', value: 'b', markers: false }], viewSelector: '#m:has(input[value={id}]:checked)' });
  const by = (s, i) => (s.match(new RegExp(`<g class="pv${i}"><g class="pa-markers[^]*?</g></g>`)) || [''])[0];
  assert.deepEqual([0, 1, 2].map((i) => n(by(svg, i), /<circle/g)), [2, 3, 0]);
  assert.match(css(svg), /#m:has\(input\[value=b\]:checked\) \.pa-v-[a-z0-9]+ \.pv1\{display:inline\}/);
  const shared = plot({ ...mb, views: [{ id: 'a' }, { id: 'b', value: 'b' }], markers: M });
  assert.equal(dots(shared).length, 3);
  assert.doesNotMatch(shared, /<g class="pv\d"><g class="pa-markers/);
  const fallback = plot({ ...mb, markers: { ...M, data: pts.slice(0, 1) }, views: [{ id: 'a' }, { id: 'b', value: 'b', markers: M }] });
  assert.deepEqual([0, 1].map((i) => n(by(fallback, i), /<circle/g)), [1, 3]);
  const v = (c) => ({ ...M, data: pts.map((p, i) => ({ ...p, c: i ? c : '#123456' })), color: 'c' });
  assert.equal(n(css(plot({ ...mb, views: [{ id: 'a', markers: v('#aa0000') }, { id: 'b', value: 'b', markers: v('#aa0000') }] })), /\.pk\d\{fill/g), 2);
});

test('vistas que solo cambian puntos no cuestan nada a las regiones; una vista con datos sigue repintando', () => {
  const mk = (k) => ({ ...M, data: pts.slice(0, k) });
  const svg = plot({ ...mb, data: rows.map((r) => ({ id: r.id, v: null })), value: 'v', missing: 'context', views: [{ id: 'a', markers: mk(1) }, { id: 'b', markers: mk(2) }, { id: 'c', markers: mk(3) }], viewSelector: '.s-{id}' });
  const regs = regions(svg);
  assert.equal(regs.length, 10);
  for (const r of regs) { assert.equal(attr(r, 'class'), 'pa-m'); assert.doesNotMatch(r, /data-vtip/); }
  assert.doesNotMatch(css(svg), /\.pv\d-n/);
  const mixed = plot({ ...mb, views: [{ id: 'a', markers: mk(1) }, { id: 'b', value: 'b', markers: mk(2) }] });
  assert.match(mixed, /class="pa-m pv1-\d"/);
  assert.match(mixed, /data-vtip-b="/);
});

// ── Extremos de las líneas ───────────────────────────────────────────────
const lk = [{ from: 'c0', to: 'c5', value: 9 }, { from: 'c0', to: 'c9', value: 1 }, { from: 'c3', to: 'c9', value: 3 }];
const endR = (svg) => Object.fromEntries([...svg.matchAll(/<circle [^>]*?r="([\d.]+)" data-key="(c\d)"/g)].map((m) => [m[2], +m[1]]));

test('links.ends: un color en el grupo, varios en clases; sin fill por punto', () => {
  const one = plot({ ...mb, links: { data: lk.slice(0, 2), ends: true } });
  assert.ok(attr(group(one, 'pa-link-ends'), 'fill'));
  const ends = [...one.matchAll(/<circle [^>]*data-key="c\d"[^>]*>/g)].map((m) => m[0]);
  assert.equal(ends.length, 3);
  assert.ok(ends.every((d) => attr(d, 'fill') === undefined));
  const two = plot({ ...mb, links: { data: [{ ...lk[0], k: '#aa0000' }, { ...lk[1], k: '#00aa00' }], color: 'k', ends: true } });
  assert.match(attr(group(two, 'pa-link-ends'), 'class'), /-dots$/);
  assert.match(two, /<circle class="pk\d"/);
});

test('links.ends.radius [min, max]: por la suma de líneas que llegan (sqrt o linear); skip y skipPoints', () => {
  const r = endR(plot({ ...mb, links: { data: lk, ends: { radius: [1, 6] } } }));
  // c0: 9 + 1 = 10 (la mayor), c5: 9, c9: 1 + 3 = 4.
  assert.equal(r.c0, 6);
  assert.equal(r.c5, Math.round(6 * Math.sqrt(0.9) * 100) / 100);
  assert.equal(r.c9, Math.round(6 * Math.sqrt(0.4) * 100) / 100);
  const lin = endR(plot({ ...mb, links: { data: lk, ends: { radius: [2, 6], scale: 'linear' } } }));
  assert.equal(lin.c3, 2);
  assert.equal(lin.c9, Math.round(6 * 0.4 * 100) / 100);
  assert.throws(() => plot({ ...mb, links: { data: lk, ends: { radius: [6, 1] } } }), /radius/);
  assert.throws(() => plot({ ...mb, links: { data: lk, ends: { scale: 'log' } } }), /scale/);
  assert.ok(codes(lint({ ...mb, links: { data: lk, ends: { scale: 'log' } } })).includes('enum-ends.scale'));
  const sk = endR(plot({ ...mb, links: { data: lk, ends: { skip: ['c0'] } } }));
  assert.ok(sk.c0 === undefined && sk.c5 && sk.c9 && sk.c3);
  const sp = plot({ ...mb, geo: { paths: hstrip.paths, points: { o: [50, 30] } }, links: { data: [{ from: 'o', to: 'c2', value: 1 }, { from: 'o', to: 'c7', value: 2 }], ends: { skipPoints: true } } });
  const ends = sp.match(/<g class="pa-link-ends[^]*?<\/g>/)[0];
  assert.doesNotMatch(ends, /data-key="o"/);
  assert.match(ends, /data-key="c2"/);
});

// ── Sprite: los contornos en un archivo aparte ───────────────────────────
test('mapSprite: un <path id> por región dentro de <g id="all">; sprite dibuja <use> con una matriz que calza con el trazo en línea', () => {
  const file = mapSprite({ geo: island });
  assert.match(file, /<defs><g id="all"><path id="gc0"/);
  const ids = [...file.matchAll(/<path id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 11);
  assert.ok(ids.every((id) => /^gc\d$|^gfar$/.test(id)));
  assert.match(file, /vector-effect="non-scaling-stroke"/);
  for (const orientation of [undefined, 'landscape']) {
    const inline = plot({ ...base, geo: island, orientation });
    const viaFile = plot({ ...base, geo: island, orientation, sprite: '/maps/strip.svg' });
    assert.doesNotMatch(viaFile, /<path class="pa-m/);
    assert.equal(n(viaFile, /<use class="pa-m"[^>]*href="\/maps\/strip\.svg#g[^"]+"/g), 11);
    const [a, b, c, d, e, f] = viaFile.match(/<g transform="matrix\(([^)]+)\)"><use/)[1].split(' ').map(Number);
    const [, qx, qy] = file.match(/id="gc3" d="M([\d.-]+),([\d.-]+)/).map(Number);
    const [, sx, sy] = attr(regions(inline).find((t) => attr(t, 'data-key') === 'c3'), 'd').match(/^M([\d.-]+),([\d.-]+)/).map(Number);
    assert.ok(Math.abs(a * qx + c * qy + e - sx) < 0.3 && Math.abs(b * qx + d * qy + f - sy) < 0.3, String(orientation));
  }
  // Con vistas y enlaces: clases, tooltips y <a> van en el <use>.
  assert.match(plot({ ...base, sprite: '/m.svg', views, href: 'url' }), /<a href="\/es\/comuna\/c0\/" class="pa-link"><use class="pa-m pv1-\d+ pv2-\d+"[^>]*data-vtip-b="c0\nBeta/);
  for (const bad of ['javascript:alert(1)', '/m.svg#x']) assert.throws(() => plot({ ...base, sprite: bad }), /sprite/);
  assert.match(lint({ ...base, title: 't', source: 's', sprite: 'x.svg#a' }).errors.map((e) => e.code).join(), /sprite/);
});

test('only: con sprite conserva el encuadre del archivo entero; sin sprite es un subconjunto; lo que no calza falla', () => {
  const box = [0, 0, 39, 9];
  const mat = (svg) => svg.match(/<g transform="(matrix\([^)]*\))"/)[1];
  const full = plot({ ...mb, sprite: '/s.svg', fitTo: box, fitPadding: 0 });
  const sub = plot({ ...mb, sprite: '/s.svg', fitTo: box, fitPadding: 0, only: ['c0', 'c1', 'c2', 'c3'] });
  assert.equal(mat(sub), mat(full));
  assert.equal(n(sub, /<use /g), 4);
  assert.doesNotMatch(sub, /Unmatched/);
  assert.equal(n(plot({ ...mb, only: 'c3' }), /<path class="pa-m"/g), 1);
  assert.throws(() => plot({ ...mb, only: ['zz'] }), /only/);
  assert.equal(n(mapSprite({ geo: hstrip, only: ['c3'] }), /<path id=/g), 10); // el archivo queda entero
  assert.throws(() => plot({ ...mb, views: [{ id: 'a' }, { id: 'b', only: ['c1'] }] }), /only/);
});

const sb = { ...base, data: [{ id: 'c2', a: 5, url: '/c2/' }, { id: 'c7', a: 9, url: '/c7/' }], missing: 'context', sprite: '/s.svg', highlightMode: 'outline' };
const uses = (svg) => [...svg.matchAll(/<use [^>]*>/g)].map((m) => m[0]);

test('spriteBase: un <use> de fondo para lo que no tiene dato; lo demás encima igual que sin la opción', () => {
  const each = uses(plot(sb)), one = uses(plot({ ...sb, spriteBase: true }));
  assert.equal(each.length, 10);
  assert.equal(one.length, 3);
  assert.match(one[0], /class="pa-base"[^>]*href="\/s\.svg#all"/);
  const fillOf = (t) => t.match(/ fill="([^"]+)"/)[1];
  assert.equal(fillOf(one[0]), fillOf(each.find((t) => /#gc0"/.test(t))));
  assert.doesNotMatch(one[0], /data-key|data-tip/);
  assert.deepEqual(one.slice(1), each.filter((t) => /#gc[27]"/.test(t)));
  assert.match(plot({ ...sb, spriteBase: true, highlight: 'c7' }), /<g class="pa-outlines"[^>]*><g transform="matrix[^>]*><use href="\/s\.svg#gc7"\/>/);
  assert.equal(schema.properties.spriteBase.type, 'boolean');
});

test('spriteBase deja aparte lo que tiene tooltip o enlace, y no aplica con only, highlight atenuado ni vistas que repintan', () => {
  assert.equal(uses(plot({ ...sb, missing: 'plain', spriteBase: true })).length, 10);
  const linked = plot({ ...sb, spriteBase: true, href: 'url' });
  assert.equal(uses(linked).length, 3);
  assert.equal(n(linked, /<a href=/g), 2);
  const all = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, a: null, url: `/c${i}/` }));
  assert.ok(uses(plot({ ...sb, data: all, href: 'url', spriteBase: true })).every((t) => !/pa-base/.test(t)));
  const noBase = (o) => uses(plot({ ...sb, spriteBase: true, ...o })).every((t) => !/#all"/.test(t));
  assert.ok(noBase({ only: ['c1', 'c2', 'c3'] }));
  assert.ok(noBase({ highlight: 'c2', highlightMode: 'dim' }));
  const vr = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, a: i < 2 ? 1 : null, b: i + 1 }));
  assert.ok(noBase({ data: vr, views: [{ id: 'a' }, { id: 'b', value: 'b' }] }));
});

// ── Rótulos en el borde y tamaño ─────────────────────────────────────────
test('edgeLabels: una banda bajo el mapa, una marca por lugar, en orden; los que chocan quedan ocultos', () => {
  const items = [{ at: 'c0', label: 'Zero' }, { at: 'c9', label: 'Nine' }, { at: 'c1', label: 'A much longer overlapping name' }, { at: [55, 5], label: 'Point', key: 'p' }];
  const svg = plot({ ...mb, edgeLabels: items });
  const h = (s) => +attr(s.match(/^<svg[^>]*>/)[0], 'height');
  assert.ok(h(svg) > h(plot(mb)));
  const E = [...svg.matchAll(/<g class="(pa-edge[^"]*)" data-key="([^"]+)">(.*?)<\/g>/g)].map((m) => ({ cls: m[1], key: m[2], body: m[3] }));
  assert.deepEqual(E.map((e) => e.key), ['c0', 'c9', 'c1', 'p']);
  assert.ok(E.every((e) => /<line /.test(e.body)));
  assert.equal(E[0].cls, 'pa-edge');
  assert.equal(E[2].cls, 'pa-edge pa-edge-off');
  assert.match(E[2].body, /display="none"/);
  const land = Math.max(...[...svg.matchAll(/<path class="pa-m" d="M[\d.]+,([\d.]+)/g)].map((m) => +m[1]));
  assert.ok(+E[0].body.match(/y1="([\d.]+)"/)[1] > land); // bajo la tierra
});

test('edgeLabels: max, side y errores', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ at: `c${i}`, label: `R${i}` }));
  assert.equal(n(plot({ ...mb, edgeLabels: { data: items, max: 2 } }), /class="pa-edge"/g), 2);
  assert.match(plot({ ...mb, edgeLabels: { data: items.slice(0, 2), side: 'right' } }), /<text [^>]*text-anchor="start"[^>]*>R0<\/text>/);
  assert.throws(() => plot({ ...mb, edgeLabels: { data: items, side: 'middle' } }), /side/);
  assert.ok(codes(lint({ ...mb, edgeLabels: { data: items, side: 'botom' } })).includes('enum-edgeLabels.side'));
  assert.ok(codes(lint({ ...mb, edgeLabels: 'x' })).includes('edge-labels'));
  assert.ok(!codes(lint({ ...mb, edgeLabels: items, only: ['c1'], inlineSize: false })).includes('unknown-option'));
});

test('inlineSize: false quita max-width y height:auto del style raíz (también en otros tipos)', () => {
  const root = (svg) => svg.match(/^<svg[^>]*>/)[0];
  assert.match(attr(root(plot(mb)), 'style'), /max-width:100%;height:auto/);
  assert.equal(attr(root(plot({ ...mb, inlineSize: false })), 'style'), 'font-variant-numeric:lining-nums tabular-nums;font-stretch:90%');
  const bar = root(plot({ type: 'bar', data: [{ a: 'x', b: 1 }], x: 'a', y: 'b', inlineSize: false }));
  assert.doesNotMatch(bar, /max-width/);
  assert.match(bar, /width="\d+" height="[\d.]+"/);
  assert.ok(codes(lint({ ...mb, inlineSize: 'no' })).includes('inline-size'));
});
