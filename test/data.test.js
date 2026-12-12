// Formas de `data` (filas, columnas, encabezado + filas, CSV), tablas anchas, empaquetado de
// tablas en páginas y tableros, y formatos de número y porcentaje por idioma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, toRows, packTable, dashboard, planDashboard, toHTML, formatNumber, formatCompact, makeFormat } from '../src/index.js';
import { pct, deltaPct } from '../src/format.js';
import { unpackPlan } from '../src/dashboard.js';
import { packPlan } from '../src/dashboard-node.js';

const rows = [{ region: 'Biobío', sales: 1240 }, { region: 'Ñuble', sales: 830 }, { region: 'Maule', sales: 610 }];

test('data: columns, header + rows, { columns, rows } and CSV draw the same chart as rows', () => {
  const ref = plot({ type: 'bar', data: rows, x: 'region', y: 'sales' });
  const forms = [
    { region: ['Biobío', 'Ñuble', 'Maule'], sales: [1240, 830, 610] },
    [['region', 'sales'], ['Biobío', 1240], ['Ñuble', 830], ['Maule', 610]],
    { columns: ['region', 'sales'], rows: [['Biobío', 1240], ['Ñuble', 830], ['Maule', 610]] },
    'region,sales\nBiobío,1240\nÑuble,830\nMaule,610\n',
    'region\tsales\r\nBiobío\t1240\r\nÑuble\t830\r\nMaule\t610',
  ];
  for (const data of forms) {
    assert.equal(plot({ type: 'bar', data, x: 'region', y: 'sales' }), ref);
    const r = safePlot({ type: 'bar', data, x: 'region', y: 'sales' });
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.deepEqual(lint({ type: 'bar', data, x: 'region', y: 'sales' }).errors, []);
  }
});

test('data: CSV quotes, ";" delimiter, empty cells and type inference', () => {
  const t = toRows('name;value;note\n"Biobío; sur";"1.240,5";\nÑuble;007;"dice ""hola"""\n');
  assert.deepEqual(t, [{ name: 'Biobío; sur', value: '1.240,5', note: null }, { name: 'Ñuble', value: '007', note: 'dice "hola"' }]);
  assert.deepEqual(toRows('a,b\n1,-2.5e3'), [{ a: 1, b: -2500 }]);
  assert.equal(toRows('just text'), 'just text');
});

test('data: rows and { label: value } maps pass through unchanged', () => {
  assert.equal(toRows(rows), rows);
  const map = { Biobío: 10, Ñuble: 5 };
  assert.equal(toRows(map), map);
  assert.ok(plot({ type: 'bar', data: map }).includes('Biobío'));
});

test('packTable: field names once, only when every row has the same fields', () => {
  const p = packTable(rows);
  assert.deepEqual(p[0], ['region', 'sales']);
  assert.deepEqual(toRows(p), rows);
  const ragged = [{ a: 1 }, { a: 2, b: 3 }];
  assert.equal(packTable(ragged), ragged);
  assert.equal(packTable([{ a: 1 }, { a: undefined }]).length, 2);
});

test('dashboard: shared data is embedded once and restored', () => {
  const data = [];
  for (const r of ['A', 'B', 'C']) for (let m = 1; m <= 12; m++) data.push({ month: `2025-${String(m).padStart(2, '0')}`, region: r, sales: m * 10 });
  const spec = { title: 'q', data, filters: ['region'], kpis: [{ label: 'Ventas', field: 'sales', agg: 'sum' }], charts: [{ type: 'line', x: 'month', y: 'sales', series: 'region' }, { type: 'bar', x: 'region', y: 'sales' }] };
  const plan = planDashboard(spec);
  const packed = JSON.parse(JSON.stringify(packPlan(plan)));
  assert.ok(packed.panels.every((p) => p.sharedData && p.spec.data === undefined));
  assert.ok(Array.isArray(packed.data[0]));
  const back = unpackPlan(packed);
  assert.deepEqual(back.data, data);
  assert.ok(back.panels.every((p) => p.spec.data === back.data));
  const html = dashboard(spec);
  const tag = '<script type="application/json" id="pa-dash-plan">';
  const i = html.lastIndexOf(tag);
  // Cada fila aparece una sola vez en la página (no una vez por gráfico).
  if (i > 0) assert.equal(html.slice(i, html.indexOf('</script>', i)).split('"2025-01"').length - 1, 3);
  // Columnar input for the dashboard too.
  const cols = { month: data.map((r) => r.month), region: data.map((r) => r.region), sales: data.map((r) => r.sales) };
  assert.deepEqual(planDashboard({ ...spec, data: cols }).data, data);
});

test('toHTML: one copy of a table shared by several charts', () => {
  const html = toHTML([{ type: 'bar', data: rows, x: 'region', y: 'sales' }, { type: 'donut', data: rows, label: 'region', value: 'sales' }]);
  if (!html.includes('id="pa-data"')) return; // sin bundle: no hay specs incrustados
  const specs = [0, 1].map((k) => { const t = `<script type="application/json" id="pa-spec-${k}">`; const i = html.lastIndexOf(t); return JSON.parse(html.slice(i + t.length, html.indexOf('</script>', i))); });
  assert.deepEqual(specs.map((s) => s._paData), [0, 0]);
  const t = '<script type="application/json" id="pa-data">', i = html.lastIndexOf(t);
  const tables = JSON.parse(html.slice(i + t.length, html.indexOf('</script>', i)));
  assert.equal(tables.length, 1);
  assert.deepEqual(toRows(tables[0]), rows);
});

test('tabla ancha (y como lista) se convierte en series', () => {
  const data = [{ año: 2023, ingresos: 10, costos: 8 }, { año: 2024, ingresos: 12, costos: 9 }, { año: 2025, ingresos: 15, costos: 9 }];
  const svg = plot({ type: 'line', data, x: 'año', y: ['ingresos', 'costos'] });
  assert.ok(svg.includes('>Ingresos<') && svg.includes('>Costos<'));
});

// ── Formatos ────────────────────────────────────────────────────────────────
test('formato numérico en español', () => {
  assert.equal(formatNumber(1234567.891, 1), '1.234.567,9');
  assert.equal(formatNumber(-3.5, 1), '−3,5');
  assert.equal(formatCompact(1250000000), '1.250 M');
  assert.equal(formatCompact(12900), '13 mil');
  assert.equal(formatCompact(1290), '1,3 mil');
  assert.equal(makeFormat('percent', 'es', [0.25, 0.5])(0.561), '56,1%');
  assert.equal(makeFormat('percent', 'es', [25, 50])(56.1), '56,1%');
  assert.equal(makeFormat('currency', 'es', [18500])(18500), '$18.500');
  assert.equal(makeFormat(undefined, 'en', [1, 2])(1234.5), '1,235');
  assert.equal(makeFormat(undefined, 'en', [1, 2])(12.34), '12.3');
});

test('pct y deltaPct: porcentajes con locale, signo y decimales', () => {
  assert.equal(pct(12.5, 'es', { decimals: 1 }), '12,5%');
  assert.equal(pct(12.0, 'en', { decimals: 1, trim: true }), '12%');
  assert.equal(pct(-3, 'es', { signed: true }), '−3%');
  assert.equal(pct(7.25, 'es', { decimals: 1, space: true }), '7,3 %');
  assert.equal(deltaPct(0.054, 'en'), '5.4%');
  assert.equal(deltaPct(-0.25, 'es'), '25%');
  assert.equal(deltaPct(-0.25, 'es', { signed: true }), '−25%');
  assert.equal(deltaPct(0, 'es', { signed: true }), '0%');
});

// (de bugs-0.11.test.js, F1)

test('categorías vacías van en "(sin dato)" / "(no data)", sin tocar los datos', () => {
  const d = [{ c: 'a', s: 'x', v: 3 }, { c: null, s: 'y', v: 2 }, { c: 'b', s: '', v: 4 }];
  for (const type of ['bar', 'donut', 'radar', 'heatmap', 'line'])
    assert.ok(!/>null<|"null"/.test(plot({ type, data: d, x: 'c', y: type === 'heatmap' ? 's' : 'v', value: 'v', label: 'c', axis: 'c', series: type === 'donut' || type === 'heatmap' ? undefined : 's' })), type);
  assert.ok(plot({ type: 'sankey', data: [{ from: 'a', to: null, value: 2 }, { from: 'a', to: 'b', value: 1 }] }).includes('(sin dato)'));
  assert.ok(plot({ type: 'bar', data: d, x: 'c', y: 'v', locale: 'en' }).includes('(no data)'));
  assert.equal(d[1].c, null);
});

test('format: una función escribe etiquetas, tooltips y marcas', () => {
  const base = { type: 'bar', data: [{ s: 'A', y: 40 }, { s: 'B', y: 25 }], x: 's', y: 'y', locale: 'en' };
  const svg = plot({ ...base, labels: true, format: (v) => `${v} u.` });
  assert.match(svg, />40 u\.</);
  assert.match(svg, /data-tip="[^"]*40 u\./);
  assert.equal(safePlot({ ...base, format: (v) => String(v) }).ok, true);
});
