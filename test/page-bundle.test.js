import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { plot, toHTML, dashboard, bundleSource, resolve } from '../src/index.js';
import { pageBundle } from '../src/page-bundle.js';

const lib = bundleSource();
const read = (f) => (f === 'alpaca-chart.js' ? lib : bundleSource(f));
const marked = lib && lib.includes('\n//#pa-mod ');
const skip = !marked && 'dist sin marcas de módulo (npm run build)';

const rows = [{ region: 'Biobío', sales: 1240 }, { region: 'Ñuble', sales: 830 }, { region: 'Maule', sales: 610 }];
const ts = Array.from({ length: 24 }, (_, i) => ({ m: `2024-${String((i % 12) + 1).padStart(2, '0')}`, s: i < 12 ? 'A' : 'B', v: 100 + i * 3 }));

/** Ejecuta un script de página y devuelve su window (o el que se le pasa, con otro script encima). */
function load(src, sandbox = { console }) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox;
}
const run = (src) => load(src).alpacaChart;

test('window.cantariaChart es el mismo objeto que window.alpacaChart; las geometrías se suman por el nombre de siempre', { skip }, () => {
  const spec = { type: 'choropleth', geo: 'chile', data: rows, key: 'region', value: 'sales' };
  const geo = bundleSource('alpaca-chart-geo.js');
  for (const src of [lib, pageBundle([resolve(spec)], read), pageBundle([resolve(spec)], read, { dashboard: true })]) {
    const w = load(src);
    assert.ok(w.alpacaChart && w.cantariaChart === w.alpacaChart);
  }
  const w = load(geo, load(lib));
  assert.equal(w.cantariaChart.plot(spec), plot(spec));
  // Sirve también con una alpaca-chart.js anterior, que sólo define alpacaChart.
  const old = load(lib);
  delete old.cantariaChart;
  assert.equal(load(geo, old).alpacaChart.plot(spec), plot(spec));
});

test('page bundle: only the modules of the page types, and the same SVG as the full library', { skip }, () => {
  const specs = [{ type: 'line', data: ts, x: 'm', y: 'v', series: 's' }, { type: 'bar', data: rows, x: 'region', y: 'sales' }];
  const src = pageBundle(specs.map((s) => resolve(s)), read);
  assert.ok(src && src.length < lib.length / 3, `${src && src.length} vs ${lib.length}`);
  assert.ok(src.includes('"charts/line"') && src.includes('"charts/bar"'));
  // Ni lint ni schema, ni otros tipos, ni el tablero; sin mapas, ni geometrías ni el loader.
  for (const id of ['charts/network', 'charts/table', 'lint', 'schema', 'charts/choropleth', 'dashboard', 'geo/registry', 'loader', 'loader-art']) assert.ok(!src.includes(`"${id}"`), id);
  const pa = run(src);
  for (const s of specs) assert.equal(pa.plot(s), plot(s));
  assert.equal(typeof pa.render, 'function');
});

test('page bundle: maps bring only their geometry', { skip }, () => {
  const chile = pageBundle([resolve({ type: 'choropleth', data: rows, key: 'region', value: 'sales' })], read);
  assert.ok(chile.includes('"geo/chile"') && !chile.includes('"geo/world"') && !chile.includes('"geo/usa"'));
  assert.ok(!chile.includes('"charts/pointmap"') && !chile.includes('"loader"'));
  // `geo` por URL: el mapa trae el loader y lo conecta a render().
  const url = pageBundle([resolve({ type: 'choropleth', geo: '/mapas/x.geojson', data: rows, key: 'region', value: 'sales' })], read);
  assert.ok(url.includes('"loader"') && url.includes('._bindRemote('));
  assert.equal(typeof run(url).render, 'function');
  const pts = pageBundle([resolve({ type: 'pointmap', data: [{ lon: -73, lat: -36.8 }], lon: 'lon', lat: 'lat' })], read);
  assert.ok(pts.includes('"charts/pointmap"') && !pts.includes('"charts/choropleth"'));
  const spec = { type: 'choropleth', geo: 'mundo', data: [{ c: 'CL', v: 1 }, { c: 'AR', v: 2 }], key: 'c', value: 'v' };
  const world = pageBundle([resolve(spec)], read);
  assert.ok(world.includes('"geo/world"') && !world.includes('"geo/chile"'));
  const pa = run(world);
  assert.equal(pa.plot(spec), plot(spec));
  assert.equal(typeof pa.registerGeo, 'function');
  const own = pageBundle([resolve({ type: 'choropleth', geo: { type: 'FeatureCollection', features: [] }, data: rows, key: 'region', value: 'sales' })], read);
  assert.ok(!own.includes('"geo/data/'));
});

test('page bundle: dashboards carry the mount code; toHTML and dashboard() embed light scripts', { skip }, () => {
  const d = pageBundle([resolve({ type: 'kpi', items: [{ label: 'a', value: 1 }] })], read, { dashboard: true });
  assert.equal(typeof run(d).mountDashboard, 'function');
  // El plan, el marcado y los hallazgos ya vienen hechos en la página.
  for (const id of ['dashboard-node', 'dashboard-story', 'lint', 'schema']) assert.ok(!d.includes(`"${id}"`), id);
  const page = toHTML([{ type: 'bar', data: rows, x: 'region', y: 'sales' }]);
  assert.ok(page.length < lib.length / 2, `toHTML ${page.length}`);
  const dash = dashboard({ title: 'q', data: rows, charts: [{ type: 'bar', x: 'region', y: 'sales' }, { type: 'donut', label: 'region', value: 'sales' }] });
  assert.ok(dash.length < lib.length / 2, `dashboard ${dash.length}`);
  assert.ok(dash.includes('alpacaChart.mountDashboard('));
});

test('page bundle: an unknown type or an old dist falls back to the whole library', { skip }, () => {
  assert.equal(pageBundle([{ type: 'nope' }], read), null);
  assert.equal(pageBundle([{ type: 'bar' }], () => 'no marks here'), null);
});
