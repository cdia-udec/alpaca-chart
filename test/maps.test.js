// Mapas de regiones (choropleth y symbolmap): geometrías de fábrica y propias,
// coincidencia de claves, proyecciones, escalas de color, destacado, líneas y peso del SVG.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, toFeatureCollection } from '../src/index.js';
import { getTheme } from '../src/theme.js';
import '../src/geo/chile.js';
import '../src/geo/world.js';
import '../src/geo/usa.js';
import { choropleth, symbolMap, normKey, colorScale } from '../src/charts/choropleth.js';
import { getGeo, registerGeo, registeredGeo } from '../src/geo/registry.js';
import { fit, mercator, equalEarth, albersUsa, pathD, rings, makeProjection } from '../src/geo/projection.js';
import { themeFor } from '../src/theme.js';
import { customGeoGallery, southAmerica } from '../examples/specs-geo-custom.js';
import { clean } from './helpers.js';

const T = themeFor({});
const sq = (x, y, s = 9) => `M${x},${y}L${x + s},${y}L${x + s},${y + s}L${x},${y + s}Z`;
const strip = { paths: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i}`, sq(0, i * 10)])) };
const rows = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, a: i + 1, b: 10 - i, url: `/es/comuna/c${i}/` }));
const base = { type: 'choropleth', geo: strip, data: rows, key: 'id', value: 'a', width: 600, labels: false, locale: 'en' };
const regions = (svg) => [...svg.matchAll(/<(?:path|use) class="pa-m[^"]*"[^>]*>/g)].map((m) => m[0]);
const attr = (tag, a) => (tag.match(new RegExp(`\\s${a}="([^"]*)"`)) || [])[1];
const css = (svg) => svg.match(/<style>(.*?)<\/style>/s)[1];
const codes = (r) => [...r.errors, ...r.warnings].map((x) => x.code);
const nRegions = (svg) => (svg.match(/class="pa-m" d=/g) || []).length;
const world = { type: 'choropleth', geo: 'world', key: 'k', value: 'v', width: 720, labels: false, locale: 'en' };

// ── Claves: Chile, mundo, EE. UU. ─────────────────────────────────────────
test('Chile: las 16 regiones calzan con variantes del nombre, números romanos y códigos con cero ("08")', () => {
  const variants = [
    'Arica y Parinacota', 'Región de Tarapacá', 'ANTOFAGASTA', 'Atacama', 'IV', 'Región de Valparaíso', 'RM', "Libertador General Bernardo O'Higgins",
    'Región del Maule', 'Nuble', '08', 'La Araucanía', 'Los Rios', 'X', 'Aisén', 'Magallanes y de la Antártica Chilena',
  ];
  const _unmatched = [];
  const svg = choropleth({ geo: 'chile', data: variants.map((r, i) => ({ r, v: i + 1 })), key: 'r', value: 'v', _unmatched }, T);
  assert.deepEqual(_unmatched, []);
  assert.equal(nRegions(svg), 16);
  assert.ok(!svg.includes('Sin dato'));
  assert.equal(normKey('08'), normKey(8));
  assert.equal(normKey('004'), '4');
  assert.equal(normKey('0'), '0');
  assert.equal(normKey('Región del Biobío'), normKey('Bío-Bío'));
});

test('mundo: ISO-3, ISO-2 y nombres en español o inglés calzan igual; lo que no calza se reporta', () => {
  const _unmatched = [];
  const svg = choropleth({ geo: 'world', data: [{ p: 'CHL', v: 1 }, { p: 'Alemania', v: 2 }, { p: 'United States', v: 3 }, { p: 'Japan', v: 4 }, { p: 'Atlantis', v: 5 }], key: 'p', value: 'v', _unmatched }, T);
  assert.deepEqual(_unmatched, ['Atlantis']);
  assert.match(svg, /Sin coincidencia: Atlantis/);
  assert.ok(clean(svg));
  const fills = (s) => regions(s).map((t) => attr(t, 'fill'));
  const two = plot({ ...world, data: [{ k: 'CL', v: 1 }, { k: 'CN', v: 5 }, { k: 'US', v: 3 }] });
  assert.deepEqual(fills(two), fills(plot({ ...world, data: [{ k: 'CHL', v: 1 }, { k: 'CHN', v: 5 }, { k: 'USA', v: 3 }] })));
  assert.match(two, /data-key="CL"/);
  assert.doesNotMatch(two, /Unmatched/);
});

test('mundo: microestados como puntos, solo con dato salvo "all"; una línea llega a ellos', () => {
  const data = [{ k: 'SG', v: 4 }, { k: 'MLT', v: 2 }, { k: 'Chile', v: 1 }];
  assert.match(plot({ ...world, data }), /Unmatched: SG, MLT/);
  const on = plot({ ...world, data, microstates: true, links: [{ from: 'CL', to: 'SG', value: 3 }] });
  assert.doesNotMatch(on, /Unmatched/);
  const dots = regions(on).filter((t) => /a2\.5[, ]2\.5 0 1[, ]0/.test(attr(t, 'd')));
  assert.deepEqual(dots.map((t) => attr(t, 'data-key')).sort(), ['MLT', 'SG']);
  assert.match(on, /data-tip="Singapore\n4/);
  assert.match(on, /data-key="CL→SG"/);
  const all = plot({ ...world, data, microstates: 'all', pointRadius: 3 });
  assert.ok(regions(all).filter((t) => /a3[, ]3 0 1[, ]0/.test(attr(t, 'd'))).length > 60);
});

test('EE. UU.: estados por sigla, nombre en inglés o español y FIPS; Puerto Rico solo con datos; recuadros', () => {
  const keys = ['CA', 'Texas', 'Nueva York', 'north carolina', '06', 12, 'Washington DC', 'Hawái', 'Alaska', 'US-WA'];
  const _unmatched = [];
  const svg = choropleth({ geo: 'usa', data: keys.map((k, i) => ({ k, v: i + 1 })), key: 'k', value: 'v', _unmatched }, T);
  assert.deepEqual(_unmatched, []);
  assert.equal(nRegions(svg), 51); // 50 estados + DC
  assert.equal(nRegions(choropleth({ geo: 'usa', data: [{ k: 'PR', v: 1 }, { k: 'TX', v: 2 }], key: 'k', value: 'v' }, T)), 52);
  for (const re of [/>TX</, /class="pa-callouts/, /class="pa-insets"/, /class="pa-zoom" data-zoom="/]) assert.match(svg, re);
  // albersUsa: Alaska y Hawái abajo a la izquierda, no al noroeste.
  const p = albersUsa();
  const [ak, akY] = p([-150, 64]), [hi] = p([-157, 20.8]), [me] = p([-69, 45]), [, waY] = p([-120, 47.5]);
  assert.ok(ak < me && hi < me && akY > waY);
});

test('data-key: las regiones llevan la clave que usó el dato (estable también sin dato); los marcadores la suya', () => {
  const svg = plot({ type: 'choropleth', geo: 'chile', data: [{ cut: 'Biobío', v: 3 }], key: 'cut', value: 'v', markers: [{ lon: -73.05, lat: -36.82, label: 'Concepción', id: '8101' }] });
  assert.match(svg, /data-key="Biobío"/);
  assert.match(svg, /data-key="8101"/);
  const keys = [...svg.matchAll(/<path class="pa-m"[^>]*data-key="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(keys).size, 16);
});

// ── Geometría propia y registro ───────────────────────────────────────────
test('registro: GeoJSON propio; nombres desconocidos, geo vacío y URLs en Node dan errores útiles', () => {
  const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'A' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] } }] };
  registerGeo('cuadrado', fc);
  assert.ok(registeredGeo().includes('cuadrado'));
  assert.ok(clean(choropleth({ geo: fc, data: [{ k: 'A', v: 1 }], key: 'k', value: 'v' }, T)));
  assert.throws(() => getGeo('marte'), /Disponibles/);
  assert.throws(() => plot({ type: 'choropleth', geo: { type: 'FeatureCollection', features: [] }, data: [{ n: 'a', v: 1 }], key: 'n', value: 'v' }), /geometr/);
  const r = safePlot({ geo: 'https://example.com/comunas.geojson', data: [{ a: 'x', v: 1 }], key: 'a', value: 'v' });
  assert.equal(r.ok, false);
  assert.match(r.errors[0].fix || r.errors[0].message, /readFileSync|URL/);
});

test('geo propio: detecta la propiedad que calza (ADMIN), colorea categorías y dibuja capas y marcadores', () => {
  const r = safePlot(customGeoGallery[0].spec);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(r.warnings.length, 0, JSON.stringify(r.warnings));
  assert.match(r.description, /Español \(9\), .*Portugués \(1\)/);
  assert.match(r.description, /12 marcadores/);
  assert.match(r.svg, /Trópico de Capricornio/);
});

test('geo propio: featureKey explícito, arreglo de features, geometría suelta y TopoJSON con arcos compartidos', () => {
  const fc = southAmerica('en');
  for (const geo of [fc, fc.features]) {
    const r = safePlot({ type: 'choropleth', geo, data: [{ code: 'CHL', v: 1 }, { code: 'ARG', v: 2 }], key: 'code', value: 'v', featureKey: 'ISO_A3' });
    assert.ok(r.ok && r.warnings.length === 0, JSON.stringify([r.errors, r.warnings]));
  }
  assert.equal(toFeatureCollection({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }).features.length, 1);
  const topo = {
    type: 'Topology', transform: { scale: [1, 1], translate: [0, 0] },
    objects: { zonas: { type: 'GeometryCollection', geometries: [
      { type: 'Polygon', arcs: [[0, 1]], properties: { nombre: 'Oeste' } },
      { type: 'Polygon', arcs: [[-1, 2]], properties: { nombre: 'Este' } },
    ] } },
    arcs: [[[10, 0], [0, 10]], [[10, 10], [-10, 0], [0, -10], [10, 0]], [[10, 0], [10, 0], [0, 10], [-10, 0]]],
  };
  assert.deepEqual(toFeatureCollection(topo).features[1].geometry.coordinates[0], [[10, 10], [10, 0], [20, 0], [20, 10], [10, 10]]);
  const r = safePlot({ geo: topo, projection: 'planar', data: [{ z: 'Oeste', v: 1 }, { z: 'Este', v: 4 }], key: 'z', value: 'v' });
  assert.ok(r.ok && r.warnings.length === 0 && clean(r.svg), JSON.stringify([r.errors, r.warnings]));
});

test('geo propio: puntos, coordenadas planas (UTM) y capas de líneas', () => {
  const pts = { type: 'FeatureCollection', features: [['A', -70, -33], ['B', -73, -37]].map(([n, x, y]) => ({ type: 'Feature', properties: { NOMBRE: n }, geometry: { type: 'Point', coordinates: [x, y] } })) };
  const r1 = safePlot({ geo: pts, data: [{ n: 'A', v: 1 }, { n: 'B', v: 2 }], key: 'n', value: 'v' });
  assert.ok(r1.ok && clean(r1.svg));
  assert.match(r1.svg, /a5[, ]5 0 1[, ]0/);
  const utm = { type: 'FeatureCollection', features: [0, 1].map((i) => ({ type: 'Feature', properties: { id: 'Z' + i }, geometry: { type: 'Polygon', coordinates: [[[670000 + i * 1000, 5920000], [671000 + i * 1000, 5920000], [671000 + i * 1000, 5921000], [670000 + i * 1000, 5920000]]] } })) };
  const r2 = safePlot({ geo: utm, data: [{ z: 'Z0', v: 1 }, { z: 'Z1', v: 3 }], key: 'z', value: 'v' });
  assert.ok(r2.ok && clean(r2.svg), JSON.stringify(r2.errors));
  const line = { type: 'Feature', properties: { name: 'Ruta' }, geometry: { type: 'LineString', coordinates: [[-72, -36], [-73, -37]] } };
  const r3 = safePlot({ geo: 'chile', data: [{ r: 'Biobío', v: 1 }], key: 'r', value: 'v', layers: [{ geo: line, label: 'Ruta' }], fitTo: [-74, -38, -71, -36] });
  assert.ok(r3.ok && clean(r3.svg));
});

// ── Proyecciones y encuadre ──────────────────────────────────────────────
test('proyecciones: el ajuste cabe en el rectángulo; nombres sin mayúsculas ni guiones', () => {
  for (const [name, raw] of [['chile', mercator()], ['world', equalEarth()], ['usa', albersUsa()]]) {
    const fc = getGeo(name);
    const box = [10, 20, 310, 420];
    const p = fit(fc.features, raw, box);
    for (const f of fc.features) for (const r of rings(f.geometry)) for (const pt of r) {
      const [x, y] = p(pt);
      assert.ok(x >= box[0] - 0.01 && x <= box[2] + 0.01 && y >= box[1] - 0.01 && y <= box[3] + 0.01, `${name} fuera del rectángulo`);
    }
    assert.ok(pathD(fc.features[0].geometry, p).startsWith('M'));
  }
  for (const n of ['equalearth', 'EqualEarth', 'Equal-Earth', 'albersusa', 'MERCATOR']) assert.equal(typeof makeProjection(n), 'function', n);
  assert.equal(makeProjection('nada'), null);
});

const firstPt = (svg, k) => { const d = svg.match(new RegExp(`d="M([\\d.-]+),([\\d.-]+)[^"]*"[^>]*data-key="${k}"`)); return [+d[1], +d[2]]; };

test('orientation: landscape acuesta Chile con el norte a la izquierda; rotate: 90 al revés; algo ya ancho no cambia', () => {
  const chile = { type: 'choropleth', geo: 'chile', key: 'r', value: 'v', width: 900, data: [{ r: 'Arica y Parinacota', v: 1 }, { r: 'Magallanes', v: 2 }, { r: 'Biobío', v: 3 }] };
  const svg = plot({ ...chile, orientation: 'landscape' });
  const [w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  assert.ok(w > h * 2, `${w}x${h}`);
  assert.ok(firstPt(svg, 'Arica y Parinacota')[0] < firstPt(svg, 'Biobío')[0] && firstPt(svg, 'Biobío')[0] < firstPt(svg, 'Magallanes')[0]);
  assert.doesNotMatch(svg, /<text[^>]*rotate\(/); // el texto queda derecho
  const r90 = plot({ ...chile, rotate: 90 });
  assert.ok(firstPt(r90, 'Arica y Parinacota')[0] > firstPt(r90, 'Magallanes')[0]);
  const w0 = { ...world, data: [{ k: 'CHL', v: 1 }] };
  assert.equal(plot({ ...w0, orientation: 'landscape' }), plot(w0));
});

test('projection identity: coordenadas tal cual; flipY para geometría con y hacia arriba', () => {
  const box = (y) => ({ type: 'Polygon', coordinates: [[[0, y], [10, y], [10, y + 10], [0, y + 10], [0, y]]] });
  const geo = { type: 'FeatureCollection', features: [['Arriba', 0], ['Abajo', 100]].map(([name, y]) => ({ type: 'Feature', properties: { name }, geometry: box(y) })) };
  const spec = { type: 'choropleth', geo, projection: 'identity', key: 'n', value: 'v', data: [{ n: 'Arriba', v: 1 }, { n: 'Abajo', v: 2 }], width: 400, legend: false };
  const down = plot(spec), up = plot({ ...spec, flipY: true });
  assert.ok(firstPt(down, 'Arriba')[1] < firstPt(down, 'Abajo')[1]);
  assert.ok(firstPt(up, 'Arriba')[1] > firstPt(up, 'Abajo')[1]);
});

test('fitPadding: fracción del encuadre o píxeles; validado y avisado sin fitTo; fitTo "markers"', () => {
  const width = (o) => { const d = attr(regions(plot({ ...base, fitTo: ['c2', 'c3', 'c4'], ...o })).find((t) => attr(t, 'data-key') === 'c3'), 'd'); const n = d.match(/-?[\d.]+/g).map(Number); return n[2] - n[0]; };
  const w6 = width({}), w0 = width({ fitPadding: 0 }), w2 = width({ fitPadding: 0.02 });
  assert.ok(w0 > w2 && w2 > w6, `${w0} ${w2} ${w6}`);
  assert.ok(width({ fitPadding: '40px' }) < w0);
  assert.equal(width({ fitPadding: 0.06 }), w6); // 0,06 es el valor por omisión
  assert.throws(() => plot({ ...base, fitTo: ['c2'], fitPadding: 3 }), /fitPadding/);
  assert.ok(codes(lint({ ...base, fitPadding: 0.02 })).includes('fit-padding-alone'));
  // fitTo: "markers" encuadra los marcadores.
  const mk = { markers: [{ lon: 2, lat: 32, label: 'a' }, { lon: 7, lat: 46, label: 'b' }] };
  assert.notEqual(plot({ ...base, ...mk, fitTo: 'markers' }), plot({ ...base, ...mk }));
});

// ── Escalas de color ─────────────────────────────────────────────────────
test('escalas: cuantiles, cortes dados y divergente simétrica alrededor de 0', () => {
  const q = colorScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], {}, T);
  assert.equal(q.colors.length, q.breaks.length + 1);
  assert.deepEqual(colorScale([1, 5, 9], { scale: [3, 6] }, T).breaks, [3, 6]);
  const d = colorScale([-3, -1, 0.5, 3.1], { midpoint: 0 }, T);
  assert.equal(d.colors.length % 2, 0);
  assert.ok(d.breaks.includes(0));
  const s = colorScale([-2.6, 1, 8.9], { midpoint: 0 }, T);
  assert.equal(s.min, -s.max);
});

test('cuantiles en datos sesgados conservan sus clases (cada corte redondeado a su propia magnitud)', () => {
  // De 100 mil a 27.000 millones: redondear al rango daba 0 en todos los cortes bajos.
  const vals = [1e5, 3e5, 8e5, 2e6, 6e6, 1.5e7, 4e7, 1.2e8, 5e8, 2.7e10];
  const svg = plot({ ...base, data: rows.map((r, i) => ({ ...r, a: vals[i] })), classes: 5, legend: true });
  assert.equal(new Set(regions(svg).map((t) => attr(t, 'fill'))).size, 5);
  assert.match(plot({ ...base, classes: 5, legend: true }), />2\.8<\/text>/); // sin sesgo, lo de siempre
});

test('colorScale con cortes dados: closed "right", cortes repetidos o vacíos, en cada vista', () => {
  const ramp = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006'];
  const binColor = (v, br) => { let i = 0; while (i < br.length && v > br[i]) i++; return ramp[i]; };
  const data = rows.map((r, i) => ({ ...r, a: [0, 0, 0, 1, 2, 2, 5, 7, 9, 9][i], b: [3, 3, 3, 3, 3, 3, 3, 4, 8, 8][i] }));
  const brA = [0, 0, 2, 5, 9], brB = [3, 3, 3, 3, 4];
  const svg = plot({ ...base, data, colorScale: { breaks: brA, colors: ramp, closed: 'right' }, views: [{ id: 'a' }, { id: 'b', value: 'b', colorScale: { breaks: brB, colors: ramp, closed: 'right' } }] });
  const r = regions(svg);
  assert.deepEqual(r.map((t) => attr(t, 'fill')), data.map((d) => binColor(d.a, brA)));
  const rule = new Map([...css(svg).matchAll(/\[data-view="b"\] \.(pv1-\d+)\{fill:(#[0-9a-f]{6})!important\}/gi)].map((m) => [m[1], m[2]]));
  assert.deepEqual(r.map((t) => rule.get(attr(t, 'class').split(' ').find((c) => c.startsWith('pv1-')))), data.map((d) => binColor(d.b, brB)));
  const one = plot({ ...base, colorScale: { breaks: [], colors: ['#123456'] } });
  assert.deepEqual([...new Set(regions(one).map((t) => attr(t, 'fill')))], ['#123456']);
  assert.throws(() => plot({ ...base, colorScale: { breaks: [], colors: ['#123456', '#654321'] } }), /0 breaks need 1 colors/);
});

test('legend: false quita también la barra de una escala numérica', () => {
  const s = { type: 'choropleth', geo: 'chile', data: [{ r: 'Antofagasta', v: 1 }, { r: 'Biobío', v: 5 }, { r: 'Los Lagos', v: 9 }], key: 'r', value: 'v' };
  assert.match(plot(s), /pa-map-legend/);
  assert.doesNotMatch(plot({ ...s, legend: false }), /pa-map-legend/);
});

test('dashed en mapas: rayado por nombre, lista o campo, con clave de leyenda; también en symbolmap', () => {
  const data = [{ s: 'TX', v: 3, est: true }, { s: 'CA', v: 5, est: false }, { s: 'NY', v: 4, est: 'sí' }];
  for (const dashed of ['est', ['Texas', 'New York'], { field: 'est' }]) {
    const svg = choropleth({ geo: 'usa', data, key: 's', value: 'v', dashed, dashedLabel: 'Preliminar' }, T);
    assert.equal((svg.match(/data-dashed="1"/g) || []).length, 2, JSON.stringify(dashed));
    for (const re of [/<pattern id="[^"]+-h0"/, /data-color="dashed"/, /Preliminar/]) assert.match(svg, re);
  }
  assert.equal((symbolMap({ geo: 'usa', data, key: 's', value: 'v', dashed: 'est' }, T).match(/<circle[^>]+data-dashed="1"/g) || []).length, 2);
});

// ── Destacado ────────────────────────────────────────────────────────────
test('highlight: respeta labels: false; "outline" no atenúa; color y grosor del anillo por vista y por piel', () => {
  assert.doesNotMatch(plot({ ...base, highlight: 'c3' }), /<text[^>]*>c3<\/text>|class="pa-map-label"/);
  assert.match(plot({ ...base, labels: undefined, highlight: 'c3' }), /<text[^>]*>c3<\/text>/);
  const dim = plot({ ...base, highlight: 'c3' });
  assert.equal(regions(dim).filter((t) => attr(t, 'opacity') === '0.5').length, 9);
  assert.equal(attr(dim.match(/<g class="pa-outlines"[^>]*>/)[0], 'stroke-width'), '1.5');
  const out = plot({ ...base, highlight: 'c3', highlightMode: 'outline' });
  assert.equal(regions(out).filter((t) => attr(t, 'opacity')).length, 0);
  assert.match(out, /<g class="pa-outlines"[^>]*><path d="/);
  assert.throws(() => plot({ ...base, highlight: 'c3', highlightMode: 'fade' }), /highlightMode/);
  assert.ok(codes(lint({ ...base, highlight: 'c3', highlightMode: 'outlne' })).includes('enum-highlightMode'));
  const ring = plot({ ...base, highlight: 'c3', highlightColor: '#ff0000', highlightWidth: 4 }).match(/<g class="pa-outlines"[^>]*>/)[0];
  assert.deepEqual(['stroke', 'stroke-width', 'pointer-events'].map((a) => attr(ring, a)), ['#ff0000', '4', 'none']);
  const v = plot({ ...base, views: [{ id: 'a' }, { id: 'b', value: 'b', highlight: 'c2', highlightColor: '#00ff00' }] });
  assert.equal(attr(v.match(/<g class="pa-outlines pv1"[^>]*>/)[0], 'stroke'), '#00ff00');
  const sk = plot({ ...base, highlight: 'c3', skins: [{ highlightColor: 'var(--rojo, #c0463c)' }, { when: 'html.x', highlightColor: 'var(--rojo, #d52b1e)' }] });
  const g = sk.match(/<g class="pa-outlines"[^>]*>/)[0];
  assert.equal(attr(g, 'stroke'), '#c0463c');
  assert.match(attr(g, 'style'), /^stroke:var\(--pa-s\d+\)$/);
  assert.match(sk, /html\.x \.pa-skin-[a-z0-9]+\{[^}]*var\(--rojo, #d52b1e\)/);
  assert.throws(() => plot({ ...base, highlight: 'c3', highlightWidth: 0 }), /highlightWidth/);
});

// ── Líneas entre lugares ─────────────────────────────────────────────────
const links = (svg) => [...svg.matchAll(/<path class="pa-m pa-link"[^>]*>/g)].map((m) => m[0]);

test('links en el mundo: una marca por relación, ancho ∝ valor, extremos desconocidos se reportan, [lon, lat] se nombra «lat, lon»', () => {
  const svg = plot({ ...world, data: [{ k: 'CHL', v: 1 }, { k: 'CHN', v: 5 }, { k: 'USA', v: 3 }],
    links: { data: [{ from: 'CHL', to: 'CHN', value: 40 }, { from: 'CHL', to: 'USA', value: 10 }, { from: [-70.5, -33.4], to: 'CHN', value: 5 }, { from: 'CHL', to: 'ZZZ', value: 1 }] } });
  const L = links(svg);
  assert.equal(L.length, 3);
  const w = (k) => +attr(L.find((l) => l.includes(`data-key="${k}"`)), 'stroke-width');
  assert.ok(Math.abs(w('CHL→CHN') / w('CHL→USA') - 4) < 0.01);
  assert.match(svg, /data-tip="Chile → China\n40"/);
  assert.match(svg, /data-tip="-33\.4, -70\.5 → China\n5"/);
  assert.ok(L.every((l) => !/marker-end/.test(l)));
  assert.match(svg, /unknown end: ZZZ/);
  assert.doesNotMatch(svg.match(/<g class="pa-links">.*?<\/g>/s)[0], /<text/); // labels: false
});

test('links: widthScale "sqrt", fromLabel, format propio, puntos en los extremos; en symbolmap y bajo pieles', () => {
  const lk = (o) => plot({ ...base, links: { data: [{ f: 'c0', t: 'c9', v: 100 }, { f: [4, 4], t: 'c5', v: 25, n: 'Port' }], from: 'f', to: 't', value: 'v', ...o } });
  assert.deepEqual(links(lk({})).map((t) => +attr(t, 'stroke-width')), [6, 1.5]);
  assert.deepEqual(links(lk({ widthScale: 'sqrt' })).map((t) => +attr(t, 'stroke-width')), [6, 3]);
  assert.match(links(lk({}))[1], /data-tip="4, 4 → c5\n25"/);
  assert.match(links(lk({ fromLabel: 'n' }))[1], /data-tip="Port → c5\n25"/);
  assert.match(links(lk({ format: { suffix: ' t' } }))[0], /data-tip="c0 → c9\n100 t"/);
  assert.equal([...lk({ ends: true }).match(/<g class="pa-link-ends"[^>]*>(.*?)<\/g>/)[1].matchAll(/<circle /g)].length, 4);
  assert.match(lk({ ends: { radius: 4 } }), /<circle [^>]*r="4"/);
  assert.doesNotMatch(lk({}), /pa-link-ends/);
  assert.throws(() => lk({ widthScale: 'log' }), /widthScale/);
  const sym = plot({ ...world, type: 'symbolmap', data: [{ k: 'CHL', v: 1 }, { k: 'CHN', v: 5 }], links: [{ from: 'CHL', to: 'CHN', value: 3 }], skins: [{ palette: ['#6e86c8'] }, { when: 'html.c', palette: ['#0b3f8c'] }] });
  assert.match(sym, /pa-link[^>]*stroke="#6e86c8"[^>]*style="[^"]*stroke:var\(--pa-s\d+\)/);
});

// ── Enlaces, ids y peso ──────────────────────────────────────────────────
test('href: las regiones enlazan a su fila (rutas y http; nunca javascript:)', () => {
  assert.match(plot({ ...base, href: 'url' }), /<a href="\/es\/comuna\/c0\/" class="pa-link"><path class="pa-m"/);
  assert.doesNotMatch(plot({ ...base, data: rows.map((r) => ({ ...r, url: 'javascript:alert(1)' })), href: 'url' }), /javascript:/);
  assert.doesNotMatch(plot(base), /<a href/);
});

test('ids: dos mapas sin título del mismo ancho no comparten ids internos; idPrefix los fija; las pieles los conservan', () => {
  const ids = (svg) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const a = ids(plot({ ...base, tall: false, data: rows.slice(0, 8) }));
  const b = ids(plot({ ...base, tall: false, data: rows.slice(0, 8).map((r) => ({ ...r, a: r.a * 2 })) }));
  assert.ok(a.some((x) => x.endsWith('-clip')));
  assert.equal(a.filter((x) => b.includes(x)).length, 0);
  const p = ids(plot({ ...base, tall: false, idPrefix: 'mapa 1' }));
  assert.ok(p.includes('mapa-1-d') && p.includes('mapa-1-map-clip'));
  assert.doesNotThrow(() => plot({ ...base, skins: [{}, { when: 'html.x', theme: { sequential: ['#eeeeee', '#000000'] } }] }));
});

test('peso: trazos compartidos en el grupo; cada región solo data-key y fill (lo punteado conserva data-color)', () => {
  const svg = plot(base);
  const g = svg.match(/<g class="pa-regions"[^>]*>/)[0];
  assert.equal(attr(g, 'stroke-linejoin'), 'round');
  assert.ok(attr(g, 'stroke') && attr(g, 'stroke-width'));
  for (const t of regions(svg)) {
    for (const a of ['stroke', 'stroke-width', 'stroke-linejoin', 'data-k', 'data-color']) assert.equal(attr(t, a), undefined, `${a} in ${t}`);
    assert.ok(attr(t, 'data-key') && attr(t, 'fill'));
  }
  assert.match(plot({ ...base, dashed: 'c2' }), /data-dashed="1" data-color="#/);
  const b = plot({ ...base, borderColor: '#ff00ff', borderWidth: 2 }).match(/<g class="pa-regions"[^>]*>/)[0];
  assert.deepEqual([attr(b, 'stroke'), attr(b, 'stroke-width')], ['#ff00ff', '2']);
});

test('choropleth: la barra de una escala numérica va bajo el mapa; `legend: "top"` la sube', () => {
  const data = [{ region: 'Biobío', v: 8.3 }, { region: 'Ñuble', v: 9.1 }, { region: 'Maule', v: 7.2 }, { region: 'Araucanía', v: 7.7 }, { region: 'Los Lagos', v: 4.6 }];
  const mapLegendY = (svg) => {
    const m = /<g transform="translate\(0,([\d.]+)\)"><g class="pa-legend pa-map-legend">/.exec(svg);
    return m ? +m[1] : 0;
  };
  const down = plot({ type: 'choropleth', geo: 'chile', data, key: 'region', value: 'v' });
  assert.ok(mapLegendY(down) > 300, 'la barra baja bajo el mapa');
  const up = plot({ type: 'choropleth', geo: 'chile', data, key: 'region', value: 'v', legend: 'top' });
  assert.equal(mapLegendY(up), 0);
  assert.match(up, /pa-map-legend/);
});

// ── Relleno por clase en mapas con muchas regiones ──
const grid = (n, w = 50) => {
  const features = [], data = [];
  for (let i = 0; i < n; i++) {
    const x = (i % w) * 0.001, y = Math.floor(i / w) * 0.001, id = 'r' + i;
    features.push({ type: 'Feature', properties: { id, name: 'M' + i }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.0009, y], [x + 0.0009, y + 0.0009], [x, y + 0.0009], [x, y]]] } });
    data.push({ id, a: (i * 37) % 100, b: (i * 11) % 50 });
  }
  return { geo: { type: 'FeatureCollection', features }, key: 'id', data, value: 'a', width: 800, height: 600 };
};

test('choropleth con > 1 500 regiones: el relleno va en una clase por color, no en cada <path>; fillClasses: false lo deshace', () => {
  const spec = { type: 'choropleth', ...grid(5000, 100) };
  const svg = plot(spec), attr = plot({ ...spec, fillClasses: false });
  const paths = (x) => [...x.matchAll(/<path class="pa-m[^>]*>/g)].map((m) => m[0]);
  assert.equal(paths(svg).length, 5000);
  assert.ok(paths(svg).every((p) => !/ fill=/.test(p) && /class="pa-m pf\d+"/.test(p)));
  assert.ok(paths(attr).every((p) => / fill="#/.test(p)));
  // Una regla por color, con alcance en el grupo, y la lista de colores en data-fills.
  const rules = [...svg.matchAll(/\.(pa-map-[\w-]+-fc) \.pf(\d+)\{fill:(#[0-9A-Fa-f]{6})\}/g)];
  assert.ok(rules.length >= 2 && rules.length <= 9);
  const fills = JSON.parse(svg.match(/data-fills="([^"]+)"/)[1].replace(/&quot;/g, '"'));
  assert.equal(fills.length, rules.length);
  assert.match(svg, new RegExp(`<g class="pa-regions pa-fc ${rules[0][1]}"`));
  // Mismo color por región que con atributos.
  const byAttr = paths(attr).map((p) => p.match(/fill="(#\w+)"/)[1]);
  const byClass = paths(svg).map((p) => fills[+p.match(/pf(\d+)/)[1]]);
  assert.deepEqual(byClass.map((c) => c.toLowerCase()), byAttr.map((c) => c.toLowerCase()));
  const drop = (attr.length - svg.length) / 5000;
  assert.ok(drop > 9, `ahorro ${drop} B/región`);
});

test('choropleth con ≤ 1 500 regiones no cambia; con vistas, las reglas de cada vista siguen ahí', () => {
  const small = { type: 'choropleth', ...grid(1500) };
  assert.equal(plot(small), plot({ ...small, fillClasses: false }));
  assert.match(plot(small), /<path class="pa-m"[^>]* fill="#/);
  const v = plot({ type: 'choropleth', ...grid(2000), views: [{ id: 'a', value: 'a' }, { id: 'b', value: 'b' }] });
  assert.match(v, /<path class="pa-m pv1-\d+ pf\d+"/);
  assert.match(v, /\[data-view="b"\] \.pv1-\d+\{fill:#[0-9A-Fa-f]{6}!important/);
  assert.match(v, /\.pa-map-[\w-]+-fc \.pf0\{fill:/);
});

test('choropleth merge: true: las regiones que se pintan igual y no llevan nada propio van en un <path> por pintura', () => {
  const spec = { type: 'choropleth', ...grid(3000, 60), tooltip: false, labels: false, legend: false };
  const each = plot(spec), one = plot({ ...spec, merge: true });
  const own = (x) => [...x.matchAll(/<path class="pa-m[ "][^>]*>/g)].map((m) => m[0]);
  const merged = (x) => [...x.matchAll(/<path class="pa-merged[^>]*>/g)].map((m) => m[0]);
  assert.equal(own(each).length, 3000);
  assert.equal(merged(each).length, 0);
  assert.equal(own(one).length, 0);
  // Un trazo por color, con todas sus regiones como subtrazos, y sin llaves.
  const colors = new Set(own(each).map((p) => p.match(/pf\d+/)[0]));
  assert.equal(merged(one).length, colors.size);
  assert.equal(merged(one).reduce((n, p) => n + p.match(/ d="([^"]*)"/)[1].split('M').length - 1, 0), 3000);
  assert.ok(merged(one).every((p) => !/data-key|data-tip|data-vtip/.test(p)));
  // Cada región sigue en el trazo de su color: los mismos subtrazos que antes, por clase.
  const subs = (p) => p.match(/ d="([^"]*)"/)[1].split('M').filter(Boolean).sort();
  for (const c of colors) {
    const before = own(each).filter((p) => p.includes(c + '"')).flatMap(subs).sort();
    const after = merged(one).filter((p) => p.includes(c + '"')).flatMap(subs).sort();
    assert.deepEqual(after, before);
  }
  const drop = (each.length - one.length) / 3000;
  assert.ok(drop > 30, `ahorro ${drop} B/región`);
  // Sin `merge` nada cambia.
  assert.equal(plot({ ...spec, merge: false }), each);
});

test('choropleth merge con vistas: se unen las regiones con la misma clase en cada vista; las vistas siguen pintando', () => {
  const views = [{ id: 'a', value: 'a' }, { id: 'b', value: 'b', tooltip: false }];
  const spec = { type: 'choropleth', ...grid(2000), tooltip: false, labels: false, legend: false, views, viewSelector: '.box:has(#v-{id}:checked)' };
  const each = plot(spec), one = plot({ ...spec, merge: true });
  const combos = new Set([...each.matchAll(/<path class="pa-m (pv1-\w+ pf\d+)"/g)].map((m) => m[1]));
  const merged = [...one.matchAll(/<path class="pa-merged (pv1-\w+ pf\d+)"[^>]*>/g)];
  assert.equal(merged.length, combos.size);
  assert.deepEqual(new Set(merged.map((m) => m[1])), combos);
  assert.match(one, /\.box:has\(#v-b:checked\) \.pa-map-[\w-]+ \.pv1-\d+\{fill:#[0-9A-Fa-f]{6}!important|\.box:has\(#v-b:checked\)[^{]*\.pv1-\d+\{fill:/);
  assert.ok(one.length < each.length / 2);
});

test('choropleth merge: la región con tooltip, enlace o destacado conserva su <path> y su llave', () => {
  const base = grid(40, 8);
  base.data.forEach((d, i) => { if (i === 3) d.url = '/r3'; });
  // Con tooltip no se une ninguna.
  const tips = plot({ type: 'choropleth', ...base, labels: false, legend: false, merge: true });
  assert.equal([...tips.matchAll(/<path class="pa-m[ "]/g)].length, 40);
  assert.doesNotMatch(tips, /pa-merged/);
  // Sin tooltip: la enlazada y la destacada quedan aparte, sobre las unidas.
  const svg = plot({ type: 'choropleth', ...base, labels: false, legend: false, tooltip: false, merge: true, href: 'url', highlight: ['r7'], highlightMode: 'outline' });
  const own = [...svg.matchAll(/<path class="pa-m"[^>]*data-key="(r\d+)"/g)].map((m) => m[1]);
  assert.deepEqual(own.sort(), ['r3', 'r7']);
  assert.ok(svg.indexOf('pa-merged') < svg.indexOf('data-key="r3"'));
  const n = [...svg.matchAll(/<path class="pa-merged[^>]*>/g)].reduce((k, m) => k + m[0].match(/ d="([^"]*)"/)[1].split('M').length - 1, 0);
  assert.equal(n, 38);
});

test('symbolmap: highlight en el acento, negativos vacíos con su clave', () => {
  const t = getTheme();
  const data = [{ s: 'TX', v: 30 }, { s: 'CA', v: 39 }, { s: 'IL', v: -12 }];
  const svg = plot({ type: 'symbolmap', geo: 'usa', key: 's', value: 'v', data, highlight: 'TX', locale: 'en' });
  const c = [...svg.matchAll(/<circle[^>]*data-color="([^"]+)"[^>]*>/g)].map((m) => m[0]);
  assert.equal(c.filter((x) => x.includes(`fill="${t.accent}"`)).length, 1);
  assert.equal(c.filter((x) => x.includes(`fill="${t.muted}"`)).length, 1);
  assert.match(svg, />Negative</);
  assert.ok(!plot({ type: 'symbolmap', geo: 'usa', key: 's', value: 'v', data: data.slice(0, 2) }).includes('Negativo'));
});

const regiones = (f) => getGeo('chile').features.map((x, i) => ({ region: x.properties.name, valor: f(i) }));

test('facet de mapas: una sola escala de color con su leyenda; ningún panel corta las filas de Chile', () => {
  const data = [2020, 2021].flatMap((anio) => regiones((i) => i + (anio - 2020) * 100).map((r) => ({ ...r, anio })));
  const svg = plot({ type: 'choropleth', geo: 'chile', data, key: 'region', value: 'valor', facet: 'anio', width: 600 });
  const fills = svg.split('<svg x=').slice(1);
  assert.equal(fills.length, 2);
  const colors = fills.map((s) => new Set([...s.matchAll(/<path class="pa-m"[^>]*data-key="[^"]+"[^>]*fill="(#[0-9a-f]+)"/gi)].map((m) => m[1])));
  assert.ok(colors[0].size && colors[1].size && [...colors[0]].filter((c) => colors[1].has(c)).length <= 1, 'valores de 0 a 15 y de 100 a 115 no comparten colores');
  assert.equal(svg.split('>Valor<').length, 2, 'una leyenda para todos');
  for (const s of fills) assert.match(s, />Magallanes</);
});

test('mapa bajo: la columna de nombres nunca se sale; quedan los valores más altos', () => {
  const svg = plot({ type: 'choropleth', geo: 'chile', data: regiones((i) => i), key: 'region', value: 'valor', height: 200, width: 600 });
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1]);
  assert.ok(Math.max(...ys) <= 200);
  assert.match(svg, />Magallanes</);
  assert.doesNotMatch(svg, />Arica y Parinacota</);
});

test('mundo cortado en Bering: Rusia de una pieza y más ancho; con fitTo, sprite o Antártida, como siempre', () => {
  const at = (o) => { const s = plot({ type: 'choropleth', geo: 'world', data: [{ p: 'RUS', v: 1 }, { p: 'CHL', v: 2 }], key: 'p', value: 'v', pathPrecision: null, ...o }); return [.../data-key="RUS"/.test(s) ? s.match(/<path[^>]*data-key="RUS"[^>]*>/)[0].matchAll(/([\d.]+),([\d.]+)/g) : []].map((m) => +m[1]); };
  const span = (xs) => Math.max(...xs) - Math.min(...xs);
  assert.ok(span(at({})) * 1.2 < span(at({ antarctica: true })), 'Chukotka queda junto al resto, no al otro lado del mapa');
  assert.equal(span(at({ fitTo: [-180, -56, 180, 84] })) > span(at({})), true);
});

test('cuantiles con muchos ceros: el cero queda en su clase y el resto conserva las demás', () => {
  const sc = colorScale([...Array(40).fill(0), 3, 8, 12, 20, 33, 45, 60, 90], {}, getTheme('claro'));
  assert.equal(sc.colors.length, 5);
  assert.equal(sc.cls(0), 0);
  assert.ok(sc.cls(3) > 0 && sc.cls(90) === 4);
});

test('nombres: variantes de otras fuentes calzan; lo que no, trae el más parecido o microstates', () => {
  const un = (geo, ks, locale) => { const _unmatched = []; plot({ type: 'choropleth', geo, locale, data: ks.map((k) => ({ k, v: 1 })), key: 'k', value: 'v', _unmatched }); return _unmatched; };
  assert.deepEqual(un('chile', ['VIII Región', 'CL-BI', 'Magallanes y Antártica']), []);
  assert.deepEqual(un('world', ['Türkiye', 'Korea, Rep.', 'Congo, Dem. Rep.', 'Iran (Islamic Republic of)', 'Lao PDR']), []);
  assert.deepEqual(un('chile', ['Biobbio', 'Foo']), ['Biobbio (¿Biobío?)', 'Foo']);
  assert.deepEqual(un('world', ['Singapore', 'Brazli'], 'en'), ['Singapore (microstates: true)', 'Brazli (Brazil?)']);
});

test('symbolmap: la leyenda de tamaños dice qué mide y legend: false la quita; un destacado chico se ve', () => {
  const data = getGeo('usa').features.map((f, i) => ({ s: f.properties.name, casos: f.properties.name === 'Texas' ? 1 : 1000 * i }));
  const spec = { type: 'symbolmap', geo: 'usa', data, key: 's', value: 'casos', highlight: 'Texas' };
  const svg = plot(spec);
  assert.match(svg, /pa-size-legend"[^>]*><text[^>]*>Casos</);
  assert.doesNotMatch(plot({ ...spec, legend: false }), /pa-size-legend/);
  assert.ok(+/<circle[^>]*r="([\d.]+)"[^>]*data-tip="Texas/.exec(svg)[1] >= 4);
});

test('choropleth: el código del dato manda sobre el id de la geometría; exclude quita regiones', () => {
  const geo = { type: 'FeatureCollection', features: [0, 1, 2, 3].map((i) => ({ type: 'Feature', id: i, properties: { CUT_REG: i + 1, NOM: 'Reg' + (i + 1) }, geometry: { type: 'Polygon', coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] } })) };
  const svg = plot({ type: 'choropleth', geo, key: 'CUT_REG', value: 'v', data: [1, 2, 3, 4].map((k) => ({ CUT_REG: k, v: k * 10 })) });
  for (const k of [1, 2, 3, 4]) assert.match(svg, new RegExp(`Reg${k}[^"]*${k}0`));
  assert.match(safePlot({ type: 'choropleth', geo: 'chile', data: [{ r: 'Maule', v: 9 }, { r: 'Biobío', v: 2 }, { r: 'Ñuble', v: 3 }], key: 'r', value: 'v', exclude: ['Maule'] }).description, /Mayor: Ñuble con 3/);
});
