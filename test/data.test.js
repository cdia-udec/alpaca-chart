// Formas de `data` (filas, columnas, encabezado + filas, CSV), tablas anchas, empaquetado de
// tablas en páginas y tableros, y formatos de número y porcentaje por idioma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, resolve, safePlot, lint, toRows, packTable, dashboard, planDashboard, toHTML, formatNumber, formatCompact, makeFormat } from '../src/index.js';
import { pct, deltaPct } from '../src/format.js';
import { fieldKind, ordinalOrder, num } from '../src/data.js';
import { parseDate } from '../src/format.js';
import { normalizeType, inferType } from '../src/infer.js';
import { estimate, polyfit, histogram } from '../src/stats.js';
import { gallery } from '../examples/gallery.js';
import { unpackPlan } from '../src/dashboard.js';
import { texts } from './helpers.js';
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

// ── Lectura por columna ─────────────────────────────────────────────────────
const desc = (spec) => { const r = safePlot(spec); assert.ok(r.ok, JSON.stringify(r.errors)); return r.description; };
const codes = (spec) => { const r = lint(spec); return [...r.errors, ...r.warnings, ...r.suggestions].map((x) => x.code); };

test('decimales como texto: el separador lo decide la columna', () => {
  assert.equal(num('0.125'), 0.125); assert.equal(num('-0,375'), -0.375); assert.equal(num('1.234'), 1234); assert.ok(Number.isNaN(num(Infinity)));
  const d = (a, b) => desc({ type: 'bar', data: [{ c: 'x', v: a }, { c: 'y', v: b }], x: 'c', y: 'v' });
  assert.match(d('1.234', '1.5'), /y con 1,5 .*x con 1,23/);
  assert.match(d('1.234', '5.678'), /y con 5\.678/);
  assert.deepEqual(toRows('a;v\nx;1.240,5\ny;2.300').map((r) => num(r.v)), [1240.5, 2300]);
});

test('años: por el nombre, por el paso o por el eje; una venta de 2.100 no lo es', () => {
  const col = (f, vs) => fieldKind(vs.map((v) => ({ [f]: v })), f);
  assert.equal(col('ventas', [1500, 2100, 1200]), 'number');
  assert.equal(col('año', [1992, 2002, 2017]), 'year');
  assert.equal(col('k', [2020, 2021, 2022]), 'year');
  assert.equal(col('ventas_año', [1500, 2600]), 'number');
  assert.match(desc({ data: [{ region: 'A', v: 1500 }, { region: 'B', v: 2100 }] }), /B con 2\.100/);
  // El eje de una línea y el de una dispersión siguen sin separador.
  assert.match(plot({ type: 'line', data: [{ q: 1990, v: 1 }, { q: 2002, v: 2 }, { q: 2017, v: 3 }], x: 'q', y: 'v' }), />2000</);
  assert.match(plot({ type: 'scatter', data: [{ año: 1990, v: 1 }, { año: 2002, v: 2 }, { año: 2017, v: 3 }], x: 'año', y: 'v' }), />2000</);
});

test('fechas: barras, trimestres, semanas, meses en cinco idiomas; orden de día y mes por columna', () => {
  const day = (s) => new Date(parseDate(s)).toISOString().slice(0, 10);
  for (const [s, d] of [['2024/03/05', '2024-03-05'], ['Q3 2023', '2023-07-01'], ['2024-T2', '2024-04-01'], ['2024-W05', '2024-01-29'], ['ene 2024', '2024-01-01'], ['Dec-24', '2024-12-01'], ['4 août 2024', '2024-08-04'], ['März 2024', '2024-03-01'], ['15 de março de 2024', '2024-03-15'], ['15/03/2024', '2024-03-15'], ['03/15/2024', '2024-03-15']]) assert.equal(day(s), d, s);
  for (const s of ['Mar 12', '1.2.10', '2010/11', 'Marzo', '31/02/2024', 'Zona 2024']) assert.ok(Number.isNaN(parseDate(s)), s);
  const line = (fs, o) => ({ type: 'line', data: fs.map((f, v) => ({ f, v: v + 3 })), x: 'f', y: 'v', ...o });
  assert.match(desc(line(['15/03/2024', '01/02/2024', '10/01/2024'])), /de 10 ene 2024 a 15 mar 2024\. De 5 a 3 /);
  assert.match(desc(line(['03/15/2024', '02/01/2024', '01/10/2024'], { locale: 'en' })), /of v, Jan 10, 2024 to/);
  assert.ok(codes(line(['01/02/2024', '02/03/2024', '03/04/2024'])).includes('date-order'));
  const nd = line(Array.from({ length: 12 }, (_, i) => (i === 4 ? 'pendiente' : `2024-${String(i + 1).padStart(2, '0')}`)));
  assert.match(desc(nd), /dic 2024/); assert.ok(codes(nd).includes('date-dropped'));
});

test('porcentaje: un valor sobre 1,5 no cambia la escala; lint avisa', () => {
  assert.equal(makeFormat('percent', 'es', [0.5, 2.4])(2.4), '240%');
  assert.equal(makeFormat('percent', 'es', [0.4, 12, 30])(12), '12%');
  assert.ok(codes({ type: 'bar', format: 'percent', data: [{ c: 'a', v: 0.5 }, { c: 'b', v: 2.4 }], x: 'c', y: 'v' }).includes('percent-scale'));
});

test('estimate, aggregate, polyfit e histogram', () => {
  assert.equal(estimate([1, 2, 3, 4, 100], { estimator: 'median' }).value, 3);
  assert.deepEqual(estimate([1, 2, 3], { estimator: 'sum' }), { value: 6, lo: null, hi: null, label: '' });
  assert.equal(estimate([1, 2, 3], { errorbar: 'pi', level: 90, locale: 'en' }).label, '90% range');
  const g = [1, 2, 3, 4, 100].map((y) => ({ x: 'a', y }));
  assert.match(desc({ type: 'bar', aggregate: 'mediana', data: g, x: 'x', y: 'y' }), / a: 3\./);
  assert.ok(codes({ type: 'bar', aggregate: 'moda', data: g, x: 'x', y: 'y' }).includes('enum-aggregate'));
  const two = polyfit([0, 10], [0, 100]);
  assert.ok(Math.abs(two.predict(5) - 50) < 1e-9 && two.r2 === 1);
  assert.equal(polyfit([1, 1, 1], [0, 5, 10]).ok, false);
  assert.ok(histogram([1, 2, 3], { bins: -4 }).every((b) => b.x1 > b.x0));
});

test('ordinalOrder: meses, días, trimestres, tramos y nombres numerados; null si no es claro', () => {
  for (const o of [['Ene', 'Feb', 'Mar'], ['Lun', 'Mar', 'Dom'], ['Mo', 'Di', 'So'], ['segunda', 'terça-feira', 'sábado'], ['Q1', 'Q3'], ['Q4 2023', 'Q1 2024'], ['Semana 2', 'Semana 10'], ['Menos de 18', '18-24', '25 a 64', '65+'], ['T1', 'T2', '(sin dato)']]) assert.deepEqual(ordinalOrder([...o].sort()), o);
  for (const o of [['Norte', 'Sur'], ['A1', 'B2'], ['2', '10'], ['Enero']]) assert.equal(ordinalOrder(o), null);
});

test('tipos: nombres con espacios, "chart" o en español; los que faltan cargar lo dicen', () => {
  for (const [n, t] of [['bar chart', 'bar'], ['PieChart', 'pie'], ['heat_map', 'heatmap'], ['Gráfico de líneas', 'line'], ['gantt-chart', 'gantt'], ['cascada', 'waterfall'], ['joyplot', 'ridgeline']]) assert.equal(normalizeType(n)[0], t, n);
  assert.deepEqual(normalizeType('likert'), ['bar', { stack: 'diverging' }]);
  assert.equal(normalizeType('ranking', { x: 'a', y: 'v' })[0], 'bar');
  assert.equal(normalizeType('ranking', { x: 'a', y: 'v', series: 's' })[0], 'bump');
  assert.equal(normalizeType('mosaic', { plots: [] })[0], 'subplots');
  assert.match(lint({ type: 'scater', data: rows, x: 'region', y: 'sales' }).errors[0].fix, /"scatter"/);
  for (const type of ['constructor', 'valueOf']) { const r = safePlot({ type, data: rows }); assert.equal(r.ok, false); assert.equal(r.svg, null); }
});

test('inferencia: roles nombrados, serie que falta, una medida, edad × sexo', () => {
  const long = ['A', 'B'].flatMap((region) => [2020, 2021].map((year, i) => ({ region, year, v: i + 1 })));
  assert.match(desc({ data: long }), /A: .*B: /s);
  assert.ok(codes({ type: 'line', data: long, x: 'year', y: 'v' }).includes('rows-summed'));
  assert.equal(inferType({}, [{ v: 3 }, { v: 4 }]), 'hist');
  assert.equal(inferType({ label: 'c', value: 'v' }, [{ c: 'a', s: 'p', v: 3 }, { c: 'b', s: 'q', v: 4 }]), 'bar');
  assert.equal(inferType({}, [{ edad: '0-14', sexo: 'H', n: 3 }, { edad: '0-14', sexo: 'M', n: 4 }]), 'pyramid');
});

test('lint: opciones que el tipo no usa, valores que no se dibujan', () => {
  const data = [{ c: 'a', s: 'p', v: 3 }, { c: 'b', s: 'q', v: -4 }];
  for (const o of [{ type: 'bar', yScale: 'log' }, { type: 'scatter', x: 'v', cluster: true }, { type: 'hist', x: 'v' }, { type: 'heatmap', bins: 4 }]) assert.ok(codes({ data, x: 'c', y: 'v', ...o }).includes('option-ignored'), o.type);
  // La galería no usa ninguna opción de más: si esto falla, la descripción de la opción en el schema no nombra al tipo.
  for (const { id, spec } of gallery) assert.ok(!codes(spec).includes('option-ignored'), id);
  for (const type of ['sunburst', 'waffle', 'treemap']) assert.ok(codes({ type, data, path: ['c'], label: 'c', value: 'v' }).includes('negative'), type);
  assert.ok(codes({ type: 'bar', data: data.map((r) => ({ ...r, v: '5 km' })), x: 'c', y: 'v' }).includes('no-values'));
  assert.ok(codes({ type: 'flowchart', nodes: [{ id: 'a' }], edges: [{ from: 'a', to: 'zz' }] }).includes('edge-node'));
  // Un campo que aparece recién en la fila 61 existe.
  assert.ok(safePlot({ type: 'bar', data: Array.from({ length: 80 }, (_, i) => (i < 60 ? { a: 'k' } : { a: 'k', z: i })), x: 'a', y: 'z' }).ok);
  assert.throws(() => toHTML([]), /spec/);
});

test('data como texto JSON, { values: filas } y { labels, datasets }', () => {
  const rows = [{ a: 'x', v: 1 }, { a: 'y', v: 2 }];
  assert.deepEqual(toRows(JSON.stringify(rows)), rows);
  assert.deepEqual(toRows({ values: rows }), rows);
  assert.deepEqual(toRows({ labels: ['x', 'y'], datasets: [{ label: 'S', data: [1, 2] }] }), [{ label: 'x', value: 1 }, { label: 'y', value: 2 }]);
  assert.equal(toRows({ labels: ['x', 'y'], datasets: [{ label: 'S', data: [1, 2] }, { label: 'T', data: [3, 4] }] })[2].series, 'T');
  assert.equal(resolve({ type: 'bar', data: { labels: ['x', 'y'], datasets: [{ label: '2023', data: [1, 2] }, { label: '2024', data: [3, 4] }] } }).series, 'series');
  assert.equal(toRows('[roto'), '[roto');
});

test('vacíos en un grupo de años o códigos: "(sin dato)" al final y los años en orden, nunca "null"', () => {
  const rows = ['A', 'B'].flatMap((c, i) => [null, 2003, 2001, 2002].map((y, j) => ({ c, y, n: y && y - 2000, v: 5 + 3 * i + 7 * j, w: 2 + i * j + j })));
  const specs = [
    { type: 'bar', x: 'c', y: 'v', series: '@' }, { type: 'scatter', x: 'v', y: 'w', hue: '@' }, { type: 'regplot', x: 'v', y: 'w', hue: '@' },
    { type: 'heatmap', x: '@', y: 'c', value: 'v' }, { type: 'dumbbell', x: 'c', y: 'v', series: '@' }, { type: 'ribbon', row: '@', label: 'c', value: 'v' },
    { type: 'donut', label: '@', value: 'v' }, { type: 'hist', x: 'v', hue: '@' }, { type: 'radar', axis: 'c', value: 'v', series: '@' }, { type: 'wordcloud', text: 'c', value: 'v', series: '@' },
  ];
  for (const f of ['y', 'n']) for (const s of specs) {
    const svg = plot({ data: rows, ...JSON.parse(JSON.stringify(s).replaceAll('@', f)) });
    assert.doesNotMatch(svg, />null<|="null"|undefined/, `${s.type} por ${f}`);
  }
  const heat = texts(plot({ type: 'heatmap', data: rows, x: 'y', y: 'c', value: 'v' }));
  assert.deepEqual(heat.slice(-4), ['2001', '2002', '2003', '(sin dato)']);
  // Los rótulos de vacío de los cinco idiomas van al final de un orden natural.
  for (const none of ['(sem dados)', '(sans données)', '(keine Daten)']) assert.deepEqual(ordinalOrder([none, 'Feb', 'Jan']), ['Jan', 'Feb', none]);
  // Una fila sin id no es una hoja del dendrograma.
  assert.doesNotMatch(plot({ type: 'dendrogram', data: [{ id: 'r', parent: null }, { id: 'a', parent: 'r' }, { id: 'b', parent: 'r' }, { id: null, parent: 'r' }] }), />null</);
});

test('números en texto: monedas con su código, raya como signo, «.-» final y apóstrofo de miles', () => {
  for (const [t, n] of [['USD 100', 100], ['1.200 EUR', 1200], ['S/ 250', 250], ['MX$ 20', 20], ['$1.990.-', 1990], ['–5', -5], ["1'234.5", 1234.5], ['US$ 1,200.50', 1200.5]]) assert.equal(num(t), n, t);
  for (const t of ['COP 26', 'COP26', '2020-2021', "5'30", 'S/N', '–', 'Plan 5']) assert.ok(Number.isNaN(num(t)), t);
});

test('CSV con «;»: «1.240» junto a «980» son miles', () => {
  assert.match(desc({ type: 'bar', data: 'c;v\na;980\nb;1.240\nc;2.300', x: 'c', y: 'v' }), /2\.300/);
});

test('fechas de JS: cada tipo las lee como el día que son', () => {
  const day = (m) => new Date(2024, m, 1), data = [0, 1, 2, 3].map((m) => ({ d: day(m), v: m + 1, s: 'ab'[m % 2] }));
  for (const spec of [{ type: 'line', x: 'd', y: 'v' }, { type: 'bar', x: 'd', y: 'v' }, { type: 'heatmap', x: 'd', y: 's', value: 'v' }, { type: 'table' }]) {
    const svg = plot({ ...spec, data });
    assert.ok(!/GMT|Invalid|NaN/.test(svg), spec.type);
  }
});

test('un año suelto en una opción de un eje de fechas es su 1 de enero', () => {
  const data = [['2024-01-01', 10], ['2024-06-01', 11], ['2025-01-01', 12], ['2025-06-01', 13]].map(([d, v]) => ({ d, v }));
  assert.match(desc({ type: 'line', data, x: 'd', y: 'v', dashedFrom: 2025 }), /desde ene 2025/);
});

test('un texto con «%» y format percent no se multiplica por 100', () => {
  const t = texts(plot({ type: 'bar', data: [{ c: 'a', v: '0,5%' }, { c: 'b', v: '1,2%' }], x: 'c', y: 'v', format: 'percent' }));
  assert.ok(t.includes('1,2%') && t.includes('0,5%'), t.join('|'));
});
