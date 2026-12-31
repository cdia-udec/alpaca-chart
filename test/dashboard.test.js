// Tableros: plan (filas, principal ancho, colores comunes), KPIs, HTML autónomo, lint,
// y el modo artículo (secciones, tarjetas con pestañas, hallazgos automáticos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plot, configure, themes, dashboard, planDashboard, lintDashboard, safeDashboard, dashboardSchema, balancedRows, toolDefinition } from '../src/index.js';
import { DASH_CSS, dashboardMarkup, fieldLabel, fieldRoles, mediumSpans } from '../src/dashboard-node.js';
import { tableOf, csvOf, tableMarkup, kpiMarkup } from '../src/dashboard.js';
import { insightOf, STORY_CSS } from '../src/dashboard-story.js';
import { ALPACA } from '../src/theme.js';
import { count } from './helpers.js';
import { salesDashboard, salesStory } from '../examples/dashboard.js';

const rows = [
  { year: 2023, region: 'Norte', sales: 100, rate: 10.0 },
  { year: 2023, region: 'Sur', sales: 50, rate: 12.0 },
  { year: 2024, region: 'Norte', sales: 120, rate: 11.0 },
  { year: 2024, region: 'Sur', sales: 90, rate: 14.5 },
  { year: 2025, region: 'Norte', sales: 130, rate: 11.5 },
  { year: 2025, region: 'Sur', sales: 150, rate: 16.0 },
];
const story = (extra = {}) => ({
  locale: 'en', title: 'South overtook North', data: rows,
  intro: 'First paragraph.\n\nSecond paragraph.',
  sections: [
    { title: 'The South tripled its sales in two years', text: 'Sales in the South went from 50 to 150.', insight: 'The South passed the North in 2025.', kpis: [{ label: 'Sales', field: 'sales', agg: 'sum' }], charts: [{ type: 'line', x: 'year', y: 'sales', series: 'region', title: 'Sales by region', subtitle: 'Units', about: 'Counted at the till.' }] },
    { title: 'Unemployment rose faster in the South', charts: [{ type: 'bar', x: 'region', y: 'sales', title: 'Total sales' }, { type: 'line', x: 'year', y: 'rate', series: 'region', format: { suffix: '%', decimals: 1 }, title: 'Rate', source: 'Survey' }] },
  ],
  ...extra,
});
const noScript = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
const n = (s, re) => (s.match(re) || []).length;

// ── tablero clásico ────────────────────────────────────────────────────────
test('plan: principal a todo el ancho, filas completas, colores comunes, filtros y fuente una vez', () => {
  const plan = planDashboard(salesDashboard('es'));
  assert.equal(plan.panels[0].spec.type, 'line');
  assert.equal(plan.panels[0].span, 12);
  const byRow = {};
  for (const p of plan.panels) byRow[p.row] = (byRow[p.row] || 0) + p.span;
  assert.ok(Object.values(byRow).every((v) => v === 12), JSON.stringify(byRow));
  // Misma entidad, mismo color; donde se destaca, queda para el acento.
  const lit = plan.panels.filter((p) => p.spec.highlight === 'Ñuble');
  const c = plan.panels.filter((p) => !lit.includes(p)).map((p) => p.spec.colors['Ñuble']);
  assert.ok(c.length && c[0] && c.every((x) => x === c[0]));
  for (const p of lit) assert.equal(p.spec.colors['Ñuble'], undefined);
  assert.deepEqual(plan.filters.map((f) => f.control), ['buttons', 'buttons']);
  assert.ok(plan.panels.every((p) => p.spec.source === undefined));
  for (let k = 1; k <= 7; k++) {
    const r = balancedRows(Array(k).fill(6), false);
    assert.ok(r.every((row) => row.length <= 3 && row.reduce((a, x) => a + x.span, 0) === 12), `n=${k}`);
    assert.equal(r.flat().length, k);
  }
});

test('colores comunes: ninguna región se va a gris por otro campo; el destacado va en magenta', () => {
  const regions = ['Biobío', 'Ñuble', 'Maule', 'Araucanía', 'Los Ríos'];
  const data = regions.flatMap((r, i) => ['Tienda', 'Web'].map((c, j) => ({ region: r, canal: c, v: 100 - i * 10 + j })));
  const plan = planDashboard({ data, charts: [
    { type: 'bar', x: 'region', y: 'v', series: 'region' },
    { type: 'bar', x: 'region', y: 'v', highlight: 'Ñuble' },
    { type: 'donut', label: 'canal', value: 'v' },
  ] });
  for (const r of regions) assert.notEqual(plan.colors[r], themes.papel.other, r);
  const hl = plan.panels.find((p) => p.spec.highlight === 'Ñuble');
  assert.equal(hl.spec.colors['Ñuble'], undefined);
  const svg = plot(hl.spec);
  assert.ok(svg.includes(ALPACA.accent) && svg.includes(themes.papel.dim));
});

test('colores (regresión): un color fijado para un gráfico no deja en gris las series de otro', () => {
  const plan = planDashboard({ colors: { A: '#2E5297', B: '#7BB7DA', C: '#1D777B', D: '#9D99C2', E: '#435A73' }, charts: [
    { type: 'bar', data: ['A', 'B', 'C', 'D', 'E'].map((k, i) => ({ k, v: i + 1 })), x: 'k', y: 'v' },
    { type: 'line', data: [{ t: 2020, s: 1, a: 2 }, { t: 2021, s: 2, a: 3 }], x: 't', y: ['s', 'a'] },
  ] });
  const line = plan.panels.find((p) => p.spec.type === 'line');
  assert.deepEqual(Object.keys(line.spec.colors), []);
  const svg = plot(line.spec);
  assert.ok(svg.includes(themes.papel.categorical[0]) && !svg.includes(themes.papel.other) && !svg.includes(themes.papel.dim));
});

test('HTML autónomo: KPIs calculados con variación, deltaFormat absoluto y nota; la plantilla única (banda, tarjetas)', () => {
  const html = dashboard(salesDashboard('en'));
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /Sales 2025/);
  assert.match(html, /▲ \+\d+%<\/span><small>vs 2024/);
  assert.match(html, /mountDashboard/);
  const body = noScript(html);
  assert.ok(!/NaN|undefined/.test(body));
  assert.match(body, /class="pa-kpis"/);
  const page = body.split('<body>')[1];
  assert.match(page, /<header class="pa-hero">/);
  assert.match(page, /class="pa-card"/);
  assert.doesNotMatch(page, /pa-story|class="pa-ins"/);
  const plan = planDashboard(salesDashboard('en'));
  assert.equal(plan.story, false);
  assert.equal(plan.cards, true);
  // `cards: false` vuelve al gráfico suelto.
  assert.doesNotMatch(noScript(dashboard({ ...salesDashboard('en'), cards: false })).split('<body>')[1], /class="pa-card"/);
  const k = dashboard({ locale: 'en', kpis: [
    { label: 'Seats', value: 260, delta: 46, deltaFormat: 'number', format: 'integer', period: 'from 214' },
    { label: 'Turnout', value: 0.488, delta: 2.7, deltaFormat: { decimals: 1, suffix: ' pts' }, format: 'percent' },
    { label: 'Share', value: 0.563, format: 'percent', note: 'provisional' },
  ], charts: [{ type: 'bar', data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }], x: 'a', y: 'v' }] });
  assert.match(k, /\+46<\/span><small>from 214/);
  assert.match(k, /\+2\.7 pts/);
  assert.ok(!/\+4,?600%/.test(k));
  assert.match(k, /provisional/);
});

test('lint del tablero: demasiados gráficos, KPIs o tortas; un error dice qué gráfico; herramienta', () => {
  const rep = lintDashboard({ charts: Array(10).fill({ type: 'donut', data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }, { a: 'z', v: 3 }] }), kpis: Array(7).fill({ label: 'k', value: 1 }) });
  for (const code of ['dash-many-charts', 'dash-many-kpis', 'dash-pies']) assert.ok(rep.suggestions.some((w) => w.code === code), code);
  const bad = safeDashboard({ charts: [{ type: 'bar', data: [{ a: 1 }], x: 'nope', y: 'a' }] });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => /Gráfico 1/.test(e.message)));
  assert.equal(toolDefinition({ kind: 'dashboard' }).name, 'dashboard');
});

test('los ejemplos de la skill alpaca-dashboard pasan los controles', () => {
  for (const f of ['us-midterms-2026', 'chile-desempleo-juvenil', 'neurips-2026']) {
    const r = safeDashboard(JSON.parse(readFileSync(new URL(`../skills/alpaca-dashboard/examples/${f}.json`, import.meta.url), 'utf8')));
    assert.ok(r.ok, `${f}: ${JSON.stringify(r.errors)}`);
  }
});

// ── artículo ───────────────────────────────────────────────────────────────
test('artículo: titular, intro, secciones, texto, recuadro, KPIs, tarjetas y fuentes al pie', () => {
  const html = noScript(dashboard(story()));
  assert.match(html, /class="pa-dash pa-story pa-dcards"/);
  assert.match(html, /<h1>South overtook North<\/h1>/);
  assert.match(html, /<div class="pa-prose pa-intro"><p>First paragraph\.<\/p><p>Second paragraph\.<\/p><\/div>/);
  assert.equal(n(html, /<section class="pa-sec"/g), 2);
  assert.match(html, /<h2 id="[\w-]+">The South tripled its sales in two years<\/h2>/);
  assert.match(html, /<aside class="pa-callout"><b>Key insight<\/b><p>The South passed the North in 2025\.<\/p><\/aside>/);
  assert.match(html, /class="pa-kslot" data-k="s0"/);
  // Tarjetas: titular y bajada en HTML (no en el SVG); "about" en Fuentes.
  assert.equal(n(html, /<article class="pa-card"/g), 3);
  assert.match(html, /<h3 id="[\w-]+-p0-h">Sales by region<\/h3><p class="pa-csub">Units<\/p>/);
  assert.doesNotMatch(html, /<g class="pa-header">[^]*?Sales by region/);
  assert.match(html, /<dt>About this data<\/dt><dd>Counted at the till\.<\/dd>/);
  // El texto del autor apaga los hallazgos automáticos; fuentes una vez.
  assert.doesNotMatch(html, /class="pa-ins"/);
  assert.match(html, /<h2>Sources and notes<\/h2><ul><li>Source: Survey<\/li><\/ul>/);
});

test('pestañas sin JavaScript: radios por tarjeta, el gráfico primero, la tabla ya en el HTML', () => {
  const cards = noScript(dashboard(story())).split('<article class="pa-card"').slice(1);
  const names = new Set();
  for (const c of cards) {
    const radios = [...c.matchAll(/<input type="radio" class="pa-vr pa-vr-(\w)" name="([^"]+)" id="([^"]+)"( checked)?>/g)];
    assert.deepEqual(radios.map((r) => r[1]), ['c', 't', 's']);
    assert.deepEqual(radios.map((r) => !!r[4]), [true, false, false]);
    assert.equal(new Set(radios.map((r) => r[2])).size, 1);
    names.add(radios[0][2]);
    for (const r of radios) assert.match(c, new RegExp(`<label for="${r[3]}" data-t="${r[1]}">`));
    assert.match(c, /<div class="pa-v-table" data-table="p\d+"[^>]*><table>/);
    assert.match(c, /<span class="pa-dl" hidden>/);
  }
  assert.equal(names.size, cards.length);
  // El gráfico oculto conserva su ancho (no display:none); al imprimir, el gráfico siempre.
  assert.match(DASH_CSS, /\.pa-vr-t:checked~\.pa-cviews>\.pa-v-chart,\.pa-vr-s:checked~\.pa-cviews>\.pa-v-chart\{visibility:hidden;position:absolute/);
  assert.match(DASH_CSS, /@media print\{[^}]*\.pa-tabs[^}]*display:none!important\}/);
});

test('teléfono: una columna, paneles que encogen y ningún ancho fijo fuera de los SVG', () => {
  assert.match(DASH_CSS, /@media \(max-width:700px\)\{[^@]*\.pa-grid\{grid-template-columns:minmax\(0,1fr\)[;}]/);
  assert.match(DASH_CSS, /\.pa-panel\{grid-column:span var\(--s\);min-width:0/);
  assert.match(DASH_CSS, /\.pa-v-table\{max-height:440px;overflow:auto/);
  const html = noScript(dashboard(story())).replace(/<svg[\s\S]*?<\/svg>/g, '');
  assert.doesNotMatch(html, /style="[^"]*\bwidth:\s*\d{3,}px/);
  assert.doesNotMatch(html, /<table[^>]*width=/);
});

test('el CSS de las tarjetas no toca las clases de los gráficos (tabla, mapas con vistas)', () => {
  const svg = plot({ type: 'table', data: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }] }) + plot({ type: 'choropleth', geo: 'chile', key: 'r', value: 'v', data: [{ r: 'Ñuble', v: 1 }], views: [{ id: 'a', value: 'v' }, { id: 'b', value: 'v' }] });
  const used = new Set([...svg.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  assert.deepEqual([...STORY_CSS.matchAll(/\.(pa-[\w-]+)/g)].map((m) => m[1]).filter((c) => used.has(c)), []);
});

test('escape: el texto del autor nunca se vuelve marcado (también en la tabla)', () => {
  const evil = '<img src=x onerror=alert(1)>"\'&';
  const html = noScript(dashboard({
    title: evil, subtitle: evil, intro: evil, insights: [evil], source: evil, data: [{ a: evil, v: 1 }, { a: 'b', v: 2 }],
    sections: [{ id: '"><x', title: evil, text: evil, insight: evil, note: evil, charts: [{ type: 'bar', x: 'a', y: 'v', title: evil, subtitle: evil, about: evil, note: evil }] }],
  }));
  assert.doesNotMatch(html, /<img src=x|"><x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;&quot;/);
  assert.match(tableMarkup({ type: 'bar', x: 'a', y: 'v', data: [{ a: evil, v: 1 }] }, 'en'), /&lt;img/);
});

test('hallazgos automáticos: modestos, con cifras de los datos, en el idioma del tablero', () => {
  const s = story({ intro: undefined, sections: story().sections.map(({ text: _t, insight: _i, ...x }) => x) });
  const plan = planDashboard(s);
  assert.equal(plan.insightsAuto, true);
  assert.deepEqual(plan.insights.map((x) => x.text), [
    'Sur rose from 50 in 2023 to 150 in 2025 (+200%).',
    'Norte leads with 350 (55% of the total), ahead of Sur (290).',
  ]);
  assert.ok(plan.insights.every((x) => /^p\d+$/.test(x.panel)));
  const html = noScript(dashboard(s));
  assert.match(html, /<aside class="pa-ins"[^>]*><h2[^>]*>Key insights<\/h2>/);
  assert.match(html, /Computed from the data in each chart, without filters\./);
  const sur = rows.filter((r) => r.region === 'Sur'), y25 = rows.filter((r) => r.year === 2025);
  const cases = [
    // Tasas: el cambio va en puntos, no en %.
    [{ type: 'line', x: 'year', y: 'rate', format: { suffix: '%', decimals: 1 }, data: sur }, 'es', 'Rate subió de 12,0% en 2023 a 16,0% en 2025 (+4,0 pts).'],
    // Una serie que es un periodo: el último, no la suma.
    [{ type: 'bar', x: 'region', y: 'sales', series: 'year', data: rows }, 'en', 'In 2025, Sur leads with 150 (54% of the total), ahead of Norte (130).'],
    // Tasas: sin "parte del total".
    [{ type: 'bar', x: 'region', y: 'rate', format: 'percent', data: y25 }, 'en', 'Sur leads with 16%, ahead of Norte (11.5%).'],
    [{ type: 'choropleth', geo: 'chile', key: 'region', value: 'v', data: [{ region: 'Ñuble', v: 11.6 }, { region: 'Biobío', v: 10.6 }, { region: 'Aysén', v: 4.5 }] }, 'en', 'Ñuble has the highest value (11.6) and Aysén the lowest (4.5).'],
    [{ type: 'dumbbell', x: 'age', y: 'r', series: 'p', format: { suffix: '%' }, data: [{ age: 'A', p: '2025', r: 20 }, { age: 'A', p: '2026', r: 25 }, { age: 'B', p: '2025', r: 9 }, { age: 'B', p: '2026', r: 10 }] }, 'en', 'The widest gap is in A: 20% (2025) against 25% (2026), +5.0 pts.'],
    [{ type: 'bar', x: 'region', y: 'sales', data: rows }, 'pt', 'Norte lidera com 350 (55% do total), à frente de Sur (290).'],
    // Sin algo que decir con seguridad: nada.
    [{ type: 'scatter', x: 'sales', y: 'rate', data: rows }, 'en', null],
    [{ type: 'bar', x: 'region', y: 'sales', data: [{ region: 'a', sales: 1 }, { region: 'b', sales: 1 }] }, 'en', null],
  ];
  for (const [spec, loc, want] of cases) assert.equal(insightOf(spec, loc), want, spec.type);
  // insights: false → ninguno; una lista → la del autor; el clásico los pide con true.
  assert.equal(planDashboard({ ...s, insights: false }).insights.length, 0);
  assert.deepEqual(planDashboard({ ...s, insights: ['Mine.'] }).insights, [{ text: 'Mine.' }]);
  const flat = planDashboard({ ...salesDashboard('en'), insights: true });
  assert.ok(flat.insights.length >= 2 && flat.insights.every((x) => /^p\d+$/.test(x.panel)));
  assert.match(noScript(dashboard({ ...salesDashboard('en'), insights: true })), /class="pa-ins"/);
});

test('tabla de un gráfico: agrega como el gráfico y el CSV no ejecuta fórmulas', () => {
  const t = tableOf({ type: 'bar', x: 'region', y: 'sales', data: rows });
  assert.deepEqual(t.columns.map((c) => c.field), ['region', 'sales']);
  assert.deepEqual(t.rows, [{ region: 'Norte', sales: 350 }, { region: 'Sur', sales: 290 }]);
  assert.deepEqual(tableOf({ type: 'line', x: 'year', y: ['sales', 'rate'], data: rows }).columns.map((c) => c.field), ['year', 'sales', 'rate']);
  assert.equal(tableOf({ type: 'table', data: rows }), null);
  assert.equal(csvOf({ type: 'bar', x: 'a', y: 'v', data: [{ a: '=HYPERLINK("x")', v: 1 }, { a: 'b, c', v: -2 }] }), `A,V\n"'=HYPERLINK(""x"")",1\n"b, c",-2`);
});

test('tarjetas en el tablero clásico con tabs: true; tabs: false por gráfico; claves del tablero fuera de plot()', () => {
  const spec = { ...salesDashboard('en'), tabs: true };
  spec.charts = spec.charts.map((c, i) => (i === 3 ? { ...c, tabs: false } : c));
  const plan = planDashboard(spec);
  assert.equal(plan.cards, true);
  assert.equal(plan.story, false);
  const html = noScript(dashboardMarkup(plan));
  assert.equal(n(html, /<article class="pa-card"/g), 4);
  assert.equal(n(html, /class="pa-tabs"/g), 3);
  assert.ok(plan.panels.every((p) => !('tabs' in p.spec) && !('about' in p.spec)));
});

test('lint de artículos: titulares que parecen etiquetas, secciones vacías, gráficos por sección; schema', () => {
  const rep = lintDashboard({ locale: 'en', data: rows, sections: [{ title: 'Sales', charts: [{ type: 'bar', x: 'region', y: 'sales' }] }, { title: '' }, { title: 'Three charts in one section here', charts: Array(5).fill({ type: 'bar', x: 'region', y: 'sales' }) }] });
  assert.ok(rep.ok);
  assert.ok(rep.suggestions.some((s) => s.code === 'dash-section-label' && s.section === 0));
  assert.ok(rep.warnings.some((s) => s.code === 'dash-section-empty' && s.section === 1));
  assert.ok(rep.suggestions.some((s) => s.code === 'dash-section-charts' && s.section === 2));
  assert.ok(!rep.suggestions.some((s) => s.code === 'dash-many-charts'), 'un artículo no tiene tope');
  assert.ok(!rep.warnings.some((w) => w.code === 'unknown-option'), '`about` y `tabs` son del tablero');
  for (const k of ['sections', 'insights', 'intro', 'tabs']) assert.ok(dashboardSchema.properties[k], k);
});

test('el ejemplo del sitio como artículo: colores comunes entre secciones y cifras sin NaN', () => {
  for (const lang of ['es', 'en']) {
    const r = safeDashboard(salesStory(lang));
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.ok(!/NaN|undefined|\[object/.test(noScript(r.html)));
    const p = r.plan.panels;
    assert.deepEqual([...new Set(p.map((x) => x.section))], [0, 1, 2]);
    const maule = p.map((x) => x.spec.colors && x.spec.colors.Maule).filter(Boolean);
    assert.ok(maule.length >= 2 && maule.every((c) => c === maule[0]));
    assert.ok(r.plan.insights.length >= 2);
  }
});

test('KPI trendBy ordena periodos numéricos como números (1, 2, … 10)', () => {
  const data = [];
  for (let m = 1; m <= 12; m++) data.push({ month: m, sales: m * 10 });
  const r = safeDashboard({ title: 't', source: 's', data, kpis: [{ label: 'Ventas', field: 'sales', trendBy: 'month' }], charts: [{ type: 'bar', x: 'month', y: 'sales', title: 't' }] });
  assert.ok(r.ok);
  const pts = r.html.match(/polyline points="([^"]*)"/)[1].split(' ').map((p) => +p.split(',')[1]);
  // Serie creciente: el eje y (invertido) debe bajar de forma monótona.
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i] < pts[i - 1], `punto ${i} fuera de orden`);
});

// ── plantilla única y tablero automático ───────────────────────────────────
const monthly = () => {
  const out = [];
  for (const y of [2024, 2025]) for (let m = 1; m <= 12; m++) for (const region of ['Norte', 'Sur', 'Centro']) for (const canal of ['Web', 'Tienda']) {
    out.push({ mes: `${y}-${String(m).padStart(2, '0')}`, region, canal, ventas: 100 + m + (y - 2024) * 20 + (region === 'Sur' ? m * 2 : 0), tasa_conversion: region === 'Sur' ? 0.04 : 0.03 });
  }
  return out;
};

test('automático: con solo data y título salen KPIs, principal, desgloses, filtros; titulares con hallazgos', () => {
  const r = safeDashboard({ title: 'Ventas', data: monthly() });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.warnings, []);
  const p = r.plan;
  assert.deepEqual(p.auto, { time: 'mes', measures: ['ventas', 'tasa_conversion'], dimensions: ['canal', 'region'] });
  // Principal: la serie de tiempo a todo el ancho, por la dimensión más corta; meses rotulados como meses.
  const [line, ...rest] = p.panels;
  assert.equal(line.spec.type, 'line');
  assert.equal(line.span, 12);
  assert.equal(line.spec.series, 'canal');
  assert.equal(line.spec.xTicks, 'data');
  assert.equal(line.head.title, 'Alza de 38% en ventas entre ene 2024 y dic 2025');
  // Nunca dos veces la misma medida por la misma dimensión: el canal vuelve como parte del total.
  const pairs = p.panels.filter((x) => x.spec.type !== 'donut').map((x) => `${x.spec.y}|${x.spec.series ?? x.spec.x}`);
  assert.equal(new Set(pairs).size, pairs.length);
  assert.deepEqual(rest.map((x) => x.spec.type), ['bar', 'bar', 'donut']);
  // La tasa se promedia y se escribe en %; el ranking nombra (y destaca) al que encabeza.
  const tasa = rest.find((x) => x.spec.y === 'tasa_conversion');
  assert.equal(tasa.spec.aggregate, 'mean');
  assert.equal(tasa.spec.format, 'percent');
  assert.equal(tasa.head.title, 'Sur encabeza en tasa conversión, con 4%');
  const ventas = rest.find((x) => x.spec.type === 'bar' && x.spec.y === 'ventas');
  assert.equal(ventas.head.title, 'Sur lidera en ventas con 36% del total');
  assert.equal(ventas.spec.highlight, 'Sur');
  assert.ok(p.panels.every((x) => x.head.title && !/_/.test(x.head.title)));
  // KPIs: el último mes frente al anterior, con tendencia; números con separador; la tasa, en puntos.
  assert.equal(p.kpis[0].compare.current, '2025-12');
  assert.equal(p.kpis[0].label, 'Ventas · dic 2025');
  assert.equal(p.kpis[1].format, 'percent');
  assert.equal(p.kpis[1].deltaFormat, 'points');
  const kpis = r.html.split('<body>')[1].match(/<section class="pa-kpis"[\s\S]*?<\/section>/)[0];
  assert.match(kpis, /<p class="v">840<\/p>/);
  assert.match(kpis, /<p class="v">3,33%<\/p>[\s\S]*?sin cambio/);
  assert.match(kpiMarkup({ locale: 'es' }, [{ v: 2526 }], [{ label: 'v', field: 'v', format: 'number' }]), /<p class="v">2\.526<\/p>/);
  assert.equal(n(kpis, /<polyline/g), 2);
  assert.equal(kpis.match(/polyline points="([^"]*)"/)[1].split(' ').length, 24);
  // Filtro con su nombre en castellano; sin recuadro de hallazgos que repita los titulares.
  assert.deepEqual(p.filters.map((f) => [f.field, f.label]), [['region', 'Región']]);
  assert.equal(p.insights.length, 0);
});

test('automático en inglés, por años y con muchas entidades: el último año, el ranking y su puesto', () => {
  const countries = ['Chile', 'Peru', 'Colombia', 'Mexico', 'Brazil', 'Argentina', 'Uruguay', 'Ecuador', 'Bolivia', 'Paraguay', 'Panama', 'Costa Rica'];
  const data = countries.flatMap((c, i) => [2021, 2022, 2023, 2024, 2025].map((year) => ({ country: c, year, exports_usd: (10 + i * 3 + (year - 2021) * (i % 3)) * 1e9 })));
  const r = safeDashboard({ locale: 'en', title: 'Exports', data });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.warnings, []);
  const p = r.plan;
  assert.deepEqual(p.panels.map((x) => x.spec.type), ['line', 'bar', 'bump']);
  assert.match(p.panels[0].head.title, /^Exports up \d+% from 2021 to 2025$/);
  const bar = p.panels[1];
  assert.ok(bar.spec.data.every((row) => row.year === 2025));
  assert.match(bar.head.title, /^Costa Rica leads exports with \d+% of the total$/);
  assert.match(bar.head.subtitle, /, 2025$/);
  assert.equal(new Set(p.panels[2].spec.data.map((row) => row.country)).size, 5);
  assert.match(p.panels[2].head.title, /^Costa Rica (has led|rose from #\d+ to #1) since 2021$/);
  assert.equal(p.kpis[0].format, 'compact');
  assert.equal(p.kpis[1].label, 'Exports (USD) · 2021–2025');
  assert.equal(p.kpis[1].cumulative, true);
});

test('nombres de campo legibles: tildes en castellano, monedas entre paréntesis, inglés sin cambios', () => {
  assert.equal(fieldLabel('region'), 'Región');
  assert.equal(fieldLabel('poblacion_total'), 'Población total');
  assert.equal(fieldLabel('categoria'), 'Categoría');
  assert.equal(fieldLabel('anio'), 'Año');
  assert.equal(fieldLabel('ventas_clp'), 'Ventas (CLP)');
  assert.equal(fieldLabel('region', 'en'), 'Region');
  assert.equal(fieldLabel('exports_usd', 'en'), 'Exports (USD)');
});

test('KPI: una variación nula dice "sin cambio"; deltaFormat "points" en puntos', () => {
  const html = (k) => kpiMarkup({ locale: 'es' }, [], [k]);
  assert.match(html({ label: 'a', value: 10, delta: 0 }), /sin cambio/);
  assert.doesNotMatch(html({ label: 'a', value: 10, delta: 0 }), /■|0%/);
  const rows = [{ m: 1, t: 0.25 }, { m: 2, t: 0.254 }];
  assert.match(kpiMarkup({ locale: 'es' }, rows, [{ label: 't', field: 't', agg: 'mean', format: 'percent', deltaFormat: 'points', compare: { field: 'm', current: 2, previous: 1 } }]).replace(/<[^>]+>/g, ''), /▲ \+0,4 pts/);
  assert.match(kpiMarkup({ locale: 'en' }, rows, [{ label: 't', field: 't', agg: 'mean', format: 'percent', deltaFormat: 'points', compare: { field: 'm', current: 2, previous: 1 } }]), /\+0\.4 pts/);
});

test('automático: las pistas mandan; lo explícito apaga lo automático; sin tiempo hay dispersión', () => {
  const data = monthly();
  const hinted = planDashboard({ data, measures: ['ventas'], dimensions: ['region'], time: false });
  assert.equal(hinted.auto.time, null);
  assert.deepEqual(hinted.panels.map((x) => x.spec.type), ['bar']);
  assert.equal(hinted.kpis.at(-1).agg, 'distinct');
  const own = planDashboard({ data, charts: [{ type: 'bar', x: 'region', y: 'ventas' }] });
  assert.equal(own.auto, null);
  assert.equal(own.panels.length, 1);
  assert.equal(planDashboard({ data, auto: false, kpis: [{ label: 'n', value: 1 }] }).panels.length, 0);
  const pts = Array.from({ length: 20 }, (_, i) => ({ tienda: `T${i % 4}`, ventas: 100 + i * 7, margen: 0.1 + (i % 5) / 50 }));
  const sc = planDashboard({ data: pts });
  assert.ok(sc.panels.some((x) => x.spec.type === 'scatter'));
  assert.equal(lintDashboard({ data: pts }).ok, true);
});

test('plantilla: página y gráficos sobre el mismo fondo, sin tarjetas; un tema propio se respeta', () => {
  const base = { data: rows, charts: [{ type: 'bar', x: 'region', y: 'sales' }] };
  const day = planDashboard(base);
  assert.equal(day.theme.surface, themes.papel.surface);
  assert.ok(plot(day.panels[0].spec).includes('fill="#FFFFFF"'));
  const night = planDashboard({ ...base, theme: 'noche' });
  assert.equal(night.theme.surface, themes.noche.surface);
  const custom = planDashboard({ ...base, theme: { extends: 'papel', surface: '#FAF7F0' } });
  assert.equal(custom.theme.surface, '#FAF7F0');
  const html = noScript(dashboard({ ...base, title: 'T', subtitle: 'S', source: 'Src', updated: '2026-01-01', kpis: [{ label: 'k', value: 1 }] }));
  assert.match(html, /<div class="pa-dash pa-dcards"/);
  assert.match(html, /<p class="pa-eyebrow">.*<span>Tablero<\/span><span>Actualizado 2026-01-01<\/span><span>1 gráfico<\/span><\/p><h1>T<\/h1><p class="pa-dsub">S<\/p><p class="pa-byline">Fuente: Src<\/p>/);
  assert.match(html, /<p class="pa-made">/);
  // Normas: 4 px sólo en controles, sin sombras ni píldoras, y controles de 44 px.
  assert.doesNotMatch(DASH_CSS, /box-shadow|999px|border-radius:(?!4px)/);
  assert.match(DASH_CSS, /\.pa-dfilter button,[^{]*\{[^}]*min-height:44px/);
});

test('filas: lo que pide todo el ancho va solo; pares a la mitad; 8 + 4 solo con uno angosto', () => {
  // tabla (12) en medio: corta la fila.
  assert.deepEqual(balancedRows([6, 6, 12, 6, 6], false).map((r) => r.map((x) => x.span)), [[6, 6], [12], [6, 6]]);
  assert.deepEqual(balancedRows([8, 6], false).map((r) => r.map((x) => x.span)), [[6, 6]]);
  assert.deepEqual(balancedRows([8, 4], false).map((r) => r.map((x) => x.span)), [[8, 4]]);
  assert.deepEqual(balancedRows([4, 4, 4], false).map((r) => r.map((x) => x.span)), [[4, 4, 4]]);
  assert.deepEqual(balancedRows([6, 6, 6, 6, 6], false).map((r) => r.length), [2, 3]);
  const plan = planDashboard({ data: rows, charts: [{ type: 'line', x: 'year', y: 'sales', series: 'region' }, { type: 'bar', x: 'region', y: 'sales' }, { type: 'table' }] });
  assert.deepEqual(plan.panels.map((p) => p.span), [12, 12, 12]);
});

const ROWS = ['N', 'S'].flatMap((r, i) => ['Web', 'Fono'].flatMap((c, j) => [2023, 2024].map((y) => ({ r, c, y, v: 10 + i * 7 + j, w: 3 + j }))));
test('una medida, un color: el mismo en sus gráficos y en su KPI, y se puede fijar', () => {
  const spec = { data: ROWS, kpis: [{ label: 'V', field: 'v', trendBy: 'y' }, { label: 'W', field: 'w', trendBy: 'y' }], charts: [{ type: 'line', x: 'y', y: 'v', aggregate: 'sum' }, { type: 'line', x: 'y', y: 'w', aggregate: 'sum' }] };
  const p = planDashboard(spec);
  assert.notEqual(p.measureColors.v, p.measureColors.w);
  for (const m of ['v', 'w']) { assert.equal(p.panels.find((x) => x.spec.y === m).spec.color, p.measureColors[m]); assert.ok(kpiMarkup(p, ROWS).includes(p.measureColors[m])); }
  assert.equal(planDashboard({ ...spec, colors: { w: '#123456' } }).measureColors.w, '#123456');
});

test('subplots en un tablero: tablas de sus paneles; un panel que falla deja ok en false con el html', () => {
  const sub = { type: 'subplots', x: 'y', data: ROWS, plots: [{ type: 'line', y: 'v' }, { type: 'bar', y: 'w' }, { type: 'donut', label: 'c', value: 'v' }] };
  assert.equal(count(tableMarkup(sub, 'es'), /<table/g), 2);
  const bad = safeDashboard({ data: ROWS, charts: [{ type: 'bar', x: 'c', y: 'v' }, { type: 'choropleth', geo: { type: 'FeatureCollection', features: [] }, key: 'r', value: 'v' }] });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].chart, 1);
  assert.ok(bad.html.includes('<svg'));
});

test('colores comunes: ni en respuestas divergentes ni en un gráfico pintado a medias', () => {
  const serv = ['A', 'B', 'C', 'D'];
  const line = { type: 'line', x: 't', y: 'v', series: 's', data: ['A', 'B'].flatMap((s) => [2024, 2025].map((t) => ({ t, s, v: 1 }))) };
  const panels = planDashboard({ charts: [line,
    { type: 'box', x: 's', y: 'v', data: serv.flatMap((s) => [1, 2, 3].map((v) => ({ s, v }))) },
    { type: 'bar', x: 's', y: 'v', data: ['A', 'B'].map((s) => ({ s, v: 2 })) },
    { type: 'bar', x: 'q', y: 'v', series: 'r', stack: 'diverging', data: ['No', 'Tal vez', 'Sí'].map((r) => ({ q: 'P1', r, v: 3 })) }] }).panels;
  const colors = (i) => Object.keys(panels.find((p) => p.id === `p${i}`).spec.colors);
  assert.deepEqual(colors(1), []);
  assert.deepEqual(colors(2).sort(), ['A', 'B']);
  assert.deepEqual(colors(3), []);
});

test('entre 700 y 1000 px las filas también suman 12', () => {
  assert.deepEqual(mediumSpans([{ i: 0 }, { i: 1 }], [4, 8]), [6, 6]);
  assert.deepEqual(mediumSpans([{ i: 0 }, { i: 1 }], [8, 4], 0), [7, 5]);
  assert.deepEqual(mediumSpans([{ i: 0 }, { i: 1 }, { i: 2 }], [4, 4, 6]), [6, 6, 12]);
});

test('hallazgos: embudo, notas sin "parte del total", día con su preposición, exclude', () => {
  const f = { type: 'bar', mark: 'funnel', x: 'e', y: 'n', data: [{ e: 'Visita', n: 1000 }, { e: 'Alta', n: 200 }, { e: 'Pago', n: 50 }] };
  assert.equal(insightOf(f, 'es'), 'De Visita a Pago llega el 5% (50 de 1.000).');
  const nota = { type: 'bar', x: 'g', y: 'nota', data: [{ g: 'a', nota: 6 }, { g: 'b', nota: 5 }, { g: 'c', nota: 4 }] };
  assert.doesNotMatch(insightOf(nota, 'es'), /total/);
  assert.match(insightOf({ ...nota, exclude: ['a'] }, 'es'), /^b encabeza/);
  assert.match(insightOf({ type: 'line', x: 'd', y: 'v', data: [{ d: '2025-09-01', v: 10 }, { d: '2025-09-02', v: 20 }] }, 'en'), /on Sep 1, 2025 to 20 on Sep 2, 2025/);
});

test('tablero automático: "registrations" se suma, "tasa" se promedia', () => {
  const r = fieldRoles([{ registrations: 1, messages: 2, tasa_uso: 3 }]);
  assert.deepEqual(['registrations', 'messages', 'tasa_uso'].map(r.aggOf), ['sum', 'sum', 'mean']);
});

test('un gráfico con un campo mal escrito no se lleva el tablero; un KPI con periodo resiste el filtro de ese campo', () => {
  const r = safeDashboard({ data: ROWS, charts: [{ type: 'bar', x: 'c', y: 'v' }, { type: 'bar', x: 'c', y: 'nada' }] });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.ok(r.html.includes('<svg') && r.html.includes('pa-err'));
  const rows = [{ m: 1, v: 10 }, { m: 2, v: 15 }], k = [{ label: 'x', field: 'v', compare: { field: 'm', current: 2, previous: 1 } }];
  assert.match(kpiMarkup({ locale: 'es', kpis: k }, [rows[0]], k, () => rows), />15<.*\+50%/);
});

test('tableros: configure() llega a la página y un KPI imposible da «—» con aviso', () => {
  const data = [{ r: 'a', v: 1 }, { r: 'b', v: 3 }], charts = [{ type: 'bar', x: 'r', y: 'v' }];
  configure({ locale: 'en' });
  try { assert.match(dashboard({ data, charts }), /<html[^>]*lang="en"/); } finally { configure(null); }
  const bad = { data, charts, kpis: [{ label: 'K', field: 'v', agg: 'promediar' }, { label: 'R', field: 'v', agg: 'ratio' }] };
  const codes = lintDashboard(bad).warnings.map((w) => w.code);
  assert.ok(codes.includes('kpi-agg') && codes.includes('kpi-ratio'), codes.join());
  assert.equal(count(dashboard(bad), />—</g), 2);
});
