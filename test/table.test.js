// type: "table": columnas inferidas, paginación, orden, búsqueda, totales, tarjetas en el
// teléfono, idioma, columnas de rango (riel), enlaces y missingLabel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, resolve, lint, schema, toolDefinition, detectLocale, formatNumber } from '../src/index.js';
import { statusOf, pagerItems } from '../src/charts/table.js';
import { tableGallery } from '../examples/specs-table.js';
import { clean, texts, tips, count } from './helpers.js';

const regiones = [
  { region: 'Biobío', ventas: 3890, variacion: -0.012, estado: 'En riesgo', tendencia: [12, 11, 11, 10, 10], avance: 0.7, activo: true, web: 'https://biobio.cl' },
  { region: 'Ñuble', ventas: 720.5, variacion: 0.15, estado: 'Completado', tendencia: [1, 2, 2, 3, 4], avance: 0.55, activo: false, web: 'javascript:alert(1)' },
  { region: 'Maule', ventas: 1530, variacion: 0.08, estado: 'Atrasado', tendencia: [4, 5, 5, 6, 6], avance: 1.05, activo: true, web: 'https://maule.cl' },
  { region: 'Araucanía', ventas: null, variacion: 0, estado: 'En curso', tendencia: [3, 3, 2, 3, 3], avance: 0.4, activo: false, web: 'https://araucania.cl' },
];
const base = { type: 'table', title: 'Biobío concentra la mitad de las ventas del sur', subtitle: 'Ventas, millones de pesos, 2025', source: 'datos ilustrativos', data: regiones };
const rowsOf = (svg) => count(svg, /class="pa-tr"/g);

test('table: infiere el indicador de cada columna (números, variación, avance, estado, booleano)', () => {
  const svg = plot({ ...base, width: 1100 });
  assert.ok(clean(svg));
  assert.match(svg, /role="table"[^]*role="columnheader"/);
  const t = texts(svg);
  // Decimales parejos por columna (720,5 → 721 porque hay miles), variación con signo, avance en %.
  for (const s of ['3.890', '721', '+15,0%', '−1,2%', '0,0%', '70%', '105%', '—', 'En riesgo']) assert.ok(t.includes(s), s);
  assert.match(svg, /aria-label="Sí"/);
  // Por nombre: "Varieties" no es una variación; "var_ventas" sí.
  const delta = (k) => texts(plot({ type: 'table', data: [3, -5, 2].map((v, i) => ({ k: 'abc'[i], [k]: v })) }));
  assert.ok(!delta('Varieties').some((s) => s.startsWith('+')));
  assert.ok(delta('var_ventas').includes('+3'));
});

test('table: estados reconocidos en varios idiomas', () => {
  const cases = { Completado: 'good', 'at risk': 'warning', Atrasado: 'critical', 'em andamento': 'info', Abgeschlossen: 'good', Biobío: null };
  for (const [s, want] of Object.entries(cases)) assert.equal(statusOf(s), want, s);
});

test('table: paginación por defecto, orden natural, vacíos al final y búsqueda sin tildes', () => {
  const data = Array.from({ length: 37 }, (_, i) => ({ nombre: `Comuna ${i + 1}`, poblacion: (i * 7919) % 1000 + 10, zona: i % 2 ? 'Norte' : 'Sur' }));
  const svg = plot({ ...base, data });
  assert.match(svg, /data-page="2"/);
  assert.match(svg, /aria-current="page"/);
  assert.ok(texts(svg).includes('1–10 / 37'));
  assert.equal(rowsOf(svg), 10);
  const last = plot({ ...base, data, page: 99 });
  assert.ok(texts(last).includes('31–37 / 37'));
  assert.equal(rowsOf(last), 7);
  assert.match(last, /pa-pg-off/);
  assert.equal(rowsOf(plot({ ...base, data, pageSize: false })), 37);
  const sorted = plot({ ...base, data, sortBy: 'poblacion' });
  assert.ok(texts(sorted).includes(String(Math.max(...data.map((d) => d.poblacion)))));
  assert.match(sorted, /aria-sort="descending"/);
  const asc = texts(plot({ ...base, data, sort: '+nombre', pageSize: 3 }));
  assert.ok(['Comuna 1', 'Comuna 2', 'Comuna 3'].every((s) => asc.includes(s)), 'orden natural de números en texto');
  const byV = texts(plot({ ...base, sortBy: 'ventas', sort: 'asc' }));
  assert.ok(byV.indexOf('721') < byV.indexOf('3.890'));
  assert.ok(byV.indexOf('Araucanía') > byV.indexOf('Biobío'), 'la fila sin ventas va al final');
  assert.equal(count(plot({ ...base, query: 'nuble' }), /class="pa-tr[ "]/g), 1);
  assert.match(plot({ ...base, query: 'zzz' }), />Sin resultados</);
  assert.deepEqual(pagerItems(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(pagerItems(10, 20), [1, '…', 9, 10, 11, '…', 20]);
  assert.deepEqual(pagerItems(19, 20), [1, '…', 16, 17, 18, 19, 20]);
});

test('table: filas de total (suma; la variación no se suma; total por columna; avance con meta suma)', () => {
  const t = texts(plot({ ...base, total: true }));
  assert.ok(t.includes('Total') && t.includes('6.141'));
  assert.ok(!t.includes('+5,5%'));
  const col = texts(plot({ type: 'table', data: [{ k: 'a', v: 1, w: 2 }, { k: 'b', v: 2, w: 3 }, { k: 'c', v: 3, w: 4 }], columns: ['k', { field: 'v', total: 'sum' }, 'w'] }));
  assert.equal(col[col.indexOf('Total') + 1], '6');
  // Regresión: el total de un avance con meta (gasto vs presupuesto) suma, no promedia.
  const p = texts(plot({ type: 'table', total: true, data: [{ p: 'A', gasto: 50, presupuesto: 100 }, { p: 'B', gasto: 150, presupuesto: 100 }], columns: ['p', { field: 'gasto', type: 'progress', target: 'presupuesto', good: 'down' }, 'presupuesto'] }));
  assert.deepEqual(p.slice(p.indexOf('Total') + 1, p.indexOf('Total') + 3), ['200', '200']);
});

test('table: tarjetas en pantallas angostas, columnas en escritorio; temas y textScale sin valores rotos', () => {
  assert.doesNotMatch(plot({ ...base, width: 900 }), /pa-cards/);
  assert.match(plot({ ...base, width: 360 }), /pa-cards/);
  assert.doesNotMatch(plot({ ...base, width: 360, cards: false }), /pa-cards/);
  assert.match(plot({ ...base, cards: true }), /pa-cards/);
  for (const theme of ['papel', 'noche']) for (const textScale of [1, 1.6]) assert.ok(clean(plot({ ...base, theme, textScale, highlight: 'Maule', rank: true, total: true, group: 'estado', width: 360 })));
});

test('table: idioma reconocido del texto, formatos de cada idioma; sin texto, el de por defecto', () => {
  const cases = [[['Sales grew 12% in the South', 'Region'], 'en'], [['Las ventas del sur crecieron'], 'es'], [['As vendas da região cresceram não só no sul'], 'pt'], [['Les ventes de la région ont augmenté depuis'], 'fr'], [['Der Umsatz ist im Süden gewachsen und die Region'], 'de'], [['12345'], null]];
  for (const [t, want] of cases) assert.equal(detectLocale(t), want, t[0]);
  const data = [{ team: 'North', revenue: 12345.5 }, { team: 'South', revenue: 9876 }, { team: 'East', revenue: 4321 }];
  const en = { type: 'table', title: 'The North team leads revenue', source: 'illustrative data', data };
  assert.equal(resolve(en).locale, 'en');
  assert.ok(texts(plot(en)).includes('12,346'));
  assert.match(plot(en), /Source: illustrative data/);
  // locale explícito gana; "auto" sirve en cualquier gráfico; los demás no cambian su valor por defecto.
  assert.equal(resolve({ ...en, locale: 'es' }).locale, 'es');
  assert.equal(resolve({ type: 'bar', title: 'Revenue by team, the North leads', data, locale: 'auto' }).locale, 'en');
  assert.equal(resolve({ type: 'bar', data }).locale, undefined);
  assert.equal(formatNumber(1234.5, 1, 'fr').replace(/\s/g, ' '), '1 234,5');
  assert.equal(formatNumber(1234.5, 1, 'pt-BR'), '1.234,5');
  const de = plot({ ...en, title: 'Der Umsatz ist im Norden am höchsten', source: 'Beispieldaten', total: true });
  assert.match(de, />Gesamt<[^]*Quelle: Beispieldaten/);
  // Regresión: sin texto reconocible se usa el idioma por defecto, no el de Node.
  assert.ok(['12,0%', '0,5%'].every((s) => texts(plot({ type: 'table', data: [{ v: '12%' }, { v: '3,5%' }, { v: '0,5%' }] })).includes(s)));
  assert.ok(texts(plot({ type: 'table', data: [{ p: '$ 3.000' }, { p: '$ 12.500' }, { p: '$ 990' }] })).includes('$12.500'));
});

test('table: lint revisa columnas y orden en el idioma de la tabla; un spec correcto queda limpio', () => {
  const bad = lint({ type: 'table', data: regiones, columns: ['region', 'ventaz', { field: 'variacion', type: 'arrows' }], sortBy: 'venta' });
  const codes = bad.errors.map((e) => e.code);
  for (const c of ['field', 'table-column-type', 'table-sort']) assert.ok(codes.includes(c), c);
  assert.ok(bad.errors.find((e) => e.code === 'table-sort').fix.includes('ventas'));
  const en = lint({ type: 'table', title: 'Sales by team', data: [{ team: 'A', sales: 1 }], columns: ['team', { field: 'sales', type: 'barz' }] });
  assert.match(en.errors.find((e) => e.code === 'table-column-type').message, /Unknown column type/);
  const ok = safePlot({ ...base, columns: ['region', { field: 'ventas', type: 'bar' }, { field: 'variacion', type: 'delta', good: 'down' }], sortBy: 'ventas', pageSize: 5, total: true, rank: true });
  assert.ok(ok.ok, JSON.stringify(ok.errors));
  assert.deepEqual(ok.warnings, []);
  assert.match(ok.description, /^Tabla de 4 filas/);
  assert.ok(lint({ ...base, columns: Array.from({ length: 10 }, () => 'region') }).warnings.some((w) => w.code === 'table-wide'));
  // La galería de tablas no deja avisos.
  for (const ex of tableGallery) assert.deepEqual(safePlot(ex.spec).warnings, [], ex.id);
});

test('table: columnas explícitas (avance con meta, calor) y escape de texto', () => {
  const data = [
    { proyecto: 'Planta <norte>', gasto: 120, presupuesto: 100, nota: 6.5 },
    { proyecto: 'Planta "sur"', gasto: 80, presupuesto: 100, nota: 4.2 },
    { proyecto: 'Centro & datos', gasto: 95, presupuesto: 90, nota: 5.8 },
  ];
  const svg = plot({ type: 'table', data, columns: ['proyecto', { field: 'gasto', type: 'progress', target: 'presupuesto', good: 'down', label: 'Gasto vs. presupuesto' }, { field: 'nota', type: 'heat', colorScale: 'RdYlGn', format: { decimals: 1 } }] });
  assert.ok(clean(svg));
  assert.match(svg, /Planta &lt;norte&gt;/);
  assert.doesNotMatch(svg, /<norte>/);
  assert.ok(texts(svg).includes('120%') && texts(svg).includes('6,5'));
  assert.match(svg, /Gasto vs\. presupuesto/);
});

test('table: schema, alias "tabla", inferencia por columns; columns numérico sigue siendo facet', () => {
  assert.ok(schema.properties.type.enum.includes('table'));
  assert.ok(schema.properties.columns.anyOf.some((a) => a.type === 'array'));
  assert.ok(schema.properties.locale.enum.includes('auto'));
  assert.match(toolDefinition().description, /table/);
  assert.equal(resolve({ type: 'tabla', data: regiones }).type, 'table');
  assert.equal(resolve({ data: regiones, columns: ['region'] }).type, 'table');
  assert.ok(clean(plot({ type: 'bar', data: regiones.map((r) => ({ ...r, ventas: r.ventas ?? 0 })), x: 'region', y: 'ventas', facet: 'estado', columns: 2 })));
});

test('table link: solo http(s), mailto y rutas del sitio llevan href; las URLs completas en otra pestaña', () => {
  const links = plot({ ...base, columns: ['region', { field: 'web', type: 'link' }] });
  assert.match(links, /href="https:\/\/biobio.cl"/);
  assert.ok(texts(links).includes('biobio.cl'));
  const data = [{ n: 'Lebu', u: '/es/comuna/lebu/' }, { n: 'INE', u: 'https://www.ine.gob.cl' }, { n: 'Bad', u: 'javascript:alert(1)' }, { n: 'Rel', u: './x' }];
  const svg = plot({ type: 'table', data, columns: ['n', { field: 'u', type: 'link', text: 'n' }], width: 640 });
  assert.match(svg, /<a href="\/es\/comuna\/lebu\/" class="pa-link"><text[^>]*>Lebu<\/text><\/a>/);
  assert.match(svg, /<a href="\.\/x" class="pa-link">/);
  assert.match(svg, /<a href="https:\/\/www\.ine\.gob\.cl" target="_blank" rel="noopener noreferrer">/);
  assert.doesNotMatch(links + svg, /href="javascript/);
});

test('table missingLabel: el texto va en la celda, el tooltip y las tarjetas; por defecto una raya', () => {
  const data = [{ n: 'A', v: 10, b: 5 }, { n: 'B', v: null, b: 7 }, { n: 'C', v: 30, b: null }];
  const spec = { type: 'table', data, columns: ['n', { field: 'v', type: 'number' }, { field: 'b', type: 'bar' }], locale: 'es', width: 600 };
  assert.equal(texts(plot(spec)).filter((t) => t === '—').length, 2);
  const svg = plot({ ...spec, missingLabel: 'sin dato' });
  assert.equal(texts(svg).filter((t) => t === 'sin dato').length, 2);
  assert.ok(!texts(svg).includes('—'));
  assert.ok(tips(svg).some((t) => t === 'B\nV: sin dato'), tips(svg).join(' ## '));
  assert.ok(texts(plot({ ...spec, missingLabel: 's/d', width: 300, cards: true })).includes('s/d'));
  assert.ok(!lint({ ...spec, missingLabel: 'sin dato' }).warnings.some((w) => w.code === 'unknown-option'));
});

// ── columna de rango (un riel por fila) ────────────────────────────────────
const ind = [
  { name: 'Poverty', v: 17.3, lo: 2.1, hi: 41.5, q1: 9, q3: 22, med: 14.8, reg: 15, cl: 16, p5: 4, p95: 30 },
  { name: 'Schooling', v: 11.6, lo: 7.2, hi: 15.1, q1: 9.8, q3: 11.2, med: 10.4, reg: 11, cl: 11.2, p5: 8, p95: 14 },
  { name: 'Country only', v: 4.2 },
];
const col = { field: 'v', type: 'range', min: 'lo', max: 'hi', band: ['q1', 'q3'], median: 'med' };
const tbl = (c, data = ind, extra = {}) => ({ type: 'table', data, columns: ['name', c], locale: 'en', width: 640, ...extra });
const dots = (svg) => count(svg, /<circle /g);
const chevrons = (svg) => count(svg, /<path d="M[^"]*Z"/g);

test('table range: refs con sus etiquetas (ref + refLabel = una ref); fila sin min/max imprime su número', () => {
  const two = plot(tbl({ ...col, refs: [{ field: 'reg', label: 'Region' }, { field: 'cl', label: 'Chile' }] }));
  assert.ok(tips(two).some((t) => t.includes('Region: 15') && t.includes('Chile: 16')));
  assert.equal(plot(tbl({ ...col, ref: 'cl', refLabel: 'Chile' })), plot(tbl({ ...col, refs: [{ field: 'cl', label: 'Chile' }] })));
  const svg = plot(tbl(col));
  assert.equal(dots(svg), 2, 'dos rieles, no tres');
  assert.ok(texts(svg).includes('4.2'));
  // Columna de referencia sin min/max: cada fila conserva su punto en la escala común; tarjetas igual.
  assert.equal(dots(plot(tbl({ field: 'v', type: 'range', ref: 'cl' }))), 3);
  assert.equal(dots(plot(tbl(col, ind, { width: 358, cards: true }))), 2);
});

test('table range: clip y domain dibujan como chevrón lo que pasa del extremo; outsideLabel lo nombra', () => {
  const data = [{ name: 'A', v: 50, lo: 0, hi: 40 }, { name: 'B', v: 20, lo: 10, hi: 30 }];
  const svg = plot(tbl({ field: 'v', type: 'range', min: 'lo', max: 'hi', clip: true, scale: 'row' }, data));
  assert.deepEqual([dots(svg), chevrons(svg)], [1, 1]);
  assert.ok(tips(svg).some((t) => /^A\nV: 50 \(beyond the scale\)/.test(t)));
  assert.equal(chevrons(plot(tbl({ field: 'v', type: 'range', min: 'lo', max: 'hi', clip: true }, data))), 1);
  const dom = plot(tbl({ field: 'v', type: 'range', domain: ['p5', 'p95'], refs: [{ field: 'cl', label: 'Chile' }], domainLabel: 'p5–p95' }));
  assert.equal(dots(dom), 3, 'sin min/max la fila sin domain usa la escala de la columna');
  assert.ok(tips(dom).some((t) => t.includes('p5–p95: 4.0–30.0')));
  const out = plot({ type: 'table', locale: 'es', data: [{ n: 'A', v: 40, lo: 1, hi: 9 }], columns: ['n', { field: 'v', type: 'range', min: 'lo', max: 'hi', clip: true, scale: 'row', outsideLabel: 'sobre el máximo', halo: false }] });
  assert.match(out, /sobre el máximo/);
});

// (de g2-grid y grid) formatBy por fila y columna de rango

const indicators = [
  { name: 'Poverty', unit: 'percent', chile: 17.3, lo: 2.1, hi: 41.5, q1: 9, q3: 22, med: 14.8 },
  { name: 'Schooling', unit: { type: 'number', suffix: ' yrs', decimals: 1 }, chile: 11.6, lo: 7.2, hi: 15.1, q1: 9.8, q3: 11.2, med: 10.4 },
  { name: 'Households', unit: 'integer', chile: 6522000, lo: 120, hi: 512000, q1: 2500, q3: 21000, med: 6800 },
  { name: 'Income', unit: null, chile: 712345.5, lo: 300000, hi: 2100000, q1: 500000, q3: 800000, med: 610000 },
];
const rangeCol = { field: 'chile', type: 'range', min: 'lo', max: 'hi', band: ['q1', 'q3'], median: 'med', formatBy: 'unit' };

test('table formatBy: cada fila con su formato, en la celda, el tooltip y las tarjetas del teléfono', () => {
  const svg = plot({ type: 'table', data: indicators, columns: ['name', rangeCol], locale: 'en', width: 720 });
  for (const s of ['17.3%', '11.6 yrs', '6,522,000']) assert.ok(texts(svg).includes(s), s);
  assert.ok(tips(svg).some((s) => s.includes('Range: 7.2 yrs–15.1 yrs') && s.includes('Median: 10.4 yrs')));
  assert.ok(tips(svg).some((s) => s.includes('Range: 2.1%–41.5%')));
  const cards = plot({ type: 'table', data: indicators, columns: ['name', rangeCol, { field: 'med', formatBy: 'unit' }], locale: 'en', width: 358, cards: true });
  assert.ok(texts(cards).includes('10.4 yrs'));
});

test('table formatBy: una función (valor, fila); sin total entre unidades; cada riel con su escala', () => {
  const fn = (v, r) => `${r.name[0]}:${v}`;
  const svg = plot({ type: 'table', data: indicators, columns: ['name', { ...rangeCol, formatBy: fn }, { field: 'med', formatBy: fn }], total: true, locale: 'en', width: 760 });
  const t = texts(svg);
  assert.ok(t.includes('P:17.3') && t.includes('H:6522000') && t.includes('S:10.4'));
  assert.ok(!t.includes('Total'), 'sin fila de total con unidades mezcladas');
  const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="[\d.]+" r="4.5"/g)].map((m) => Math.round(+m[1]));
  assert.ok(dots.length === 4 && new Set(dots).size > 1);
});

test('table formatBy lint: el campo debe existir; solo tipos numéricos; barras entre unidades sugieren', () => {
  const base = { type: 'table', data: indicators, locale: 'en' };
  assert.ok(lint({ ...base, columns: ['name', { ...rangeCol, formatBy: 'nope' }] }).errors.some((e) => e.code === 'field'));
  assert.ok(lint({ ...base, columns: ['name', { field: 'chile', type: 'text', formatBy: 'unit' }] }).warnings.some((w) => w.code === 'table-formatby-type'));
  assert.ok(lint({ ...base, columns: ['name', { field: 'chile', type: 'bar', formatBy: 'unit' }] }).suggestions.some((w) => w.code === 'table-formatby-bar'));
  assert.equal(lint({ ...base, columns: ['name', rangeCol] }).errors.length, 0);
});

test('table range: riel, banda, mediana, referencia y tooltip completo; escala por fila y tarjetas', () => {
  const data = [
    { ind: 'Pobreza', v: 6.5, min: 0.4, max: 28, q1: 4, q3: 11, med: 7.2, cl: 6.5 },
    { ind: 'Hacinamiento', v: 9.1, min: 2, max: 24, q1: 6, q3: 12, med: 8.4, cl: 7.9 },
  ];
  const spec = (width, extra = {}) => ({ type: 'table', data, width, locale: 'en', columns: ['ind', { field: 'v', type: 'range', min: 'min', max: 'max', band: ['q1', 'q3'], median: 'med', ref: 'cl', refLabel: 'Chile', ...extra }] });
  const svg = plot(spec(640));
  for (const re of [/<circle[^>]*r="4\.5"/, /Range: 0\.4–28/, /Median: 7\.2/, /Chile: 6\.5/]) assert.match(svg, re);
  assert.equal(safePlot(spec(358, { scale: 'row' })).ok, true);
  assert.equal(safePlot({ ...spec(300), cards: true }).ok, true);
});

test('tabla: periodos como columnas (la fila primero, sin barra suelta) y tasas que no se suman', () => {
  const wide = plot({ type: 'table', width: 720, data: [['cuenta', '2024', '2025'], ['Ingresos', 120, 131], ['Costos', 80, 91], ['Otros', 5, 7]] });
  assert.ok(wide.indexOf('>Cuenta<') < wide.indexOf('>2024<'));
  assert.match(plot({ type: 'table', data: [{ c: 'a', '2025-01': 1, '2025-02': 2 }] }), />ene 2025</);
  const t = plot({ type: 'table', total: true, data: [['region', 'poblacion', 'tasa', 'mensajes'], ['A', 100, 8, 10], ['B', 300, 10, 30]] });
  const total = t.slice(t.indexOf('pa-ttotal'));
  assert.match(total, />400</);
  assert.match(total, />9</);
  assert.match(total, />40</);
});

test('kpi: tres cifras en la compacta y puntos en una tasa', () => {
  const s = plot({ type: 'kpi', items: [{ label: 'Población', value: 18480000 }, { label: 'Tasa', value: 0.234, format: 'percent', delta: 0.004, deltaFormat: 'points' }] });
  assert.match(s, />18,5\sM</);
  assert.match(s, /\+0,4 pts/);
});

test('minigráficos: un hueco conserva su lugar en la serie', () => {
  const cx = (t) => +/<circle[^>]*cx="([\d.]+)"/.exec(plot({ type: 'table', data: [{ k: 'a', t }] }))[1];
  assert.ok(cx([1, 2, null, null]) < cx([1, 2, 3, 4]) - 20);
  const end = (trend) => +/<circle[^>]*cx="([\d.]+)"/.exec(plot({ type: 'kpi', items: [{ label: 'x', value: 2, trend }] }))[1];
  assert.ok(end([1, 2, null, null]) < end([1, 2, 3, 4]) - 20);
});

test('kpi: un texto con «%» conserva su unidad y no se multiplica por 100', () => {
  const t = texts(plot({ type: 'kpi', items: [{ label: 'a', value: '0,5%', format: 'percent' }, { label: 'b', value: '45,3%' }, { label: 'c', value: 0.453, format: 'percent' }] }));
  assert.deepEqual(t.filter((s) => s.includes('%')), ['0,5%', '45,3%', '45,3%']);
});

test('heat: `colorScale: { colors, breaks }` pinta por clases, en la columna o en la tabla', () => {
  const data = [1, 5, 9, 12].map((v, i) => ({ n: 'r' + i, v })), cs = { colors: ['#ffffff', '#ff0000', '#00ff00'], breaks: [5, 10] };
  const fills = (o, c) => [...plot({ type: 'table', data, columns: ['n', { field: 'v', type: 'heat', ...c }], ...o }).matchAll(/<rect[^>]*rx="5"[^>]*fill="([^"]+)"/g)].map((m) => m[1].toLowerCase());
  const want = ['#ffffff', '#ff0000', '#ff0000', '#00ff00'];
  assert.deepEqual(fills({}, { colorScale: cs }), want);
  assert.deepEqual(fills({ colorScale: cs }, {}), want);
  assert.deepEqual(fills({}, { colorScale: { ...cs, closed: 'right' } }), ['#ffffff', '#ffffff', '#ff0000', '#00ff00']);
  const bad = safePlot({ type: 'table', data, columns: ['n', { field: 'v', type: 'heat', colorScale: { colors: ['red'], breaks: [1, 2] } }] });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0].message, /2 cortes van 3 colores/);
});
