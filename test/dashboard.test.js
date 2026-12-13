// Tableros: plan (filas, principal ancho, colores comunes), KPIs, HTML autónomo, lint,
// y el modo artículo (secciones, tarjetas con pestañas, hallazgos automáticos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plot, themes, dashboard, planDashboard, lintDashboard, safeDashboard, dashboardSchema, balancedRows, toolDefinition } from '../src/index.js';
import { DASH_CSS, dashboardMarkup } from '../src/dashboard-node.js';
import { tableOf, csvOf, tableMarkup } from '../src/dashboard.js';
import { insightOf, STORY_CSS } from '../src/dashboard-story.js';
import { ALPACA } from '../src/theme.js';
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
  assert.ok(svg.includes('#2E5297') && svg.includes('#7BB7DA'));
});

test('HTML autónomo: KPIs calculados con variación, deltaFormat absoluto y nota; sin tarjetas ni artículo', () => {
  const html = dashboard(salesDashboard('en'));
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /Sales 2025/);
  assert.match(html, /▲ \+\d+%<small>vs 2024/);
  assert.match(html, /mountDashboard/);
  const body = noScript(html);
  assert.ok(!/NaN|undefined/.test(body));
  assert.match(body, /class="pa-kpis"/);
  assert.doesNotMatch(body.split('<body>')[1], /class="pa-card"|pa-story|class="pa-ins"|type="radio"/);
  const plan = planDashboard(salesDashboard('en'));
  assert.equal(plan.story, undefined);
  assert.equal(plan.cards, undefined);
  const k = dashboard({ locale: 'en', kpis: [
    { label: 'Seats', value: 260, delta: 46, deltaFormat: 'number', format: 'integer', period: 'from 214' },
    { label: 'Turnout', value: 0.488, delta: 2.7, deltaFormat: { decimals: 1, suffix: ' pts' }, format: 'percent' },
    { label: 'Share', value: 0.563, format: 'percent', note: 'provisional' },
  ], charts: [{ type: 'bar', data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }], x: 'a', y: 'v' }] });
  assert.match(k, /\+46<small>from 214/);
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
  assert.match(DASH_CSS, /@media \(max-width:700px\)\{\.pa-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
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
  assert.ok(flat.insights.length >= 2 && flat.insights.every((x) => !x.panel));
  assert.match(noScript(dashboard({ ...salesDashboard('en'), insights: true })), /class="pa-ins"/);
});

test('tabla de un gráfico: agrega como el gráfico y el CSV no ejecuta fórmulas', () => {
  const t = tableOf({ type: 'bar', x: 'region', y: 'sales', data: rows });
  assert.deepEqual(t.columns.map((c) => c.field), ['region', 'sales']);
  assert.deepEqual(t.rows, [{ region: 'Norte', sales: 350 }, { region: 'Sur', sales: 290 }]);
  assert.deepEqual(tableOf({ type: 'line', x: 'year', y: ['sales', 'rate'], data: rows }).columns.map((c) => c.field), ['year', 'sales', 'rate']);
  assert.equal(tableOf({ type: 'table', data: rows }), null);
  assert.equal(csvOf({ type: 'bar', x: 'a', y: 'v', data: [{ a: '=HYPERLINK("x")', v: 1 }, { a: 'b, c', v: -2 }] }), 'A,V\n"=HYPERLINK(""x"")",1\n"b, c",-2');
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
