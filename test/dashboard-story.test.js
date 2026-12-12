import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboard, planDashboard, lintDashboard, safeDashboard, dashboardSchema } from '../src/index.js';
import { DASH_CSS, dashboardMarkup } from '../src/dashboard.js';
import { tableOf, csvOf, insightOf, tableMarkup } from '../src/dashboard-story.js';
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

test('dashboard clásico: sin cambios (sin tarjetas, sin hallazgos, sin texto de artículo)', () => {
  const plan = planDashboard(salesDashboard('en'));
  assert.equal(plan.story, undefined);
  assert.equal(plan.cards, undefined);
  assert.ok(plan.panels.every((p) => p.head === undefined && p.spec.title));
  const html = noScript(dashboard(salesDashboard('en'))).split('<body>')[1];
  assert.doesNotMatch(html, /class="pa-card"|pa-story|class="pa-ins"|type="radio"/);
  assert.match(html, /class="pa-kpis"/);
});

test('artículo: titular, intro, secciones con titular, texto, recuadro, KPIs y tarjetas', () => {
  const html = noScript(dashboard(story()));
  assert.match(html, /class="pa-dash pa-story pa-dcards"/);
  assert.match(html, /<h1>South overtook North<\/h1>/);
  assert.match(html, /<div class="pa-prose pa-intro"><p>First paragraph\.<\/p><p>Second paragraph\.<\/p><\/div>/);
  assert.equal((html.match(/<section class="pa-sec"/g) || []).length, 2);
  assert.match(html, /<h2 id="[\w-]+">The South tripled its sales in two years<\/h2>/);
  assert.match(html, /<aside class="pa-callout"><b>Key insight<\/b><p>The South passed the North in 2025\.<\/p><\/aside>/);
  assert.match(html, /class="pa-kslot" data-k="s0"/);
  // Tarjetas: titular y bajada en HTML (no en el SVG), fuente al pie, "about" en Fuentes.
  assert.equal((html.match(/<article class="pa-card"/g) || []).length, 3);
  assert.match(html, /<h3 id="[\w-]+-p0-h">Sales by region<\/h3><p class="pa-csub">Units<\/p>/);
  assert.doesNotMatch(html, /<g class="pa-header">[^]*?Sales by region/);
  assert.match(html, /<dt>About this data<\/dt><dd>Counted at the till\.<\/dd>/);
  assert.match(html, /Source: Survey/);
  // El texto del autor apaga los hallazgos automáticos.
  assert.doesNotMatch(html, /class="pa-ins"/);
  // Fuentes y notas al pie, una vez cada una.
  assert.match(html, /<h2>Sources and notes<\/h2><ul><li>Source: Survey<\/li><\/ul>/);
});

test('pestañas sin JavaScript: radios + etiquetas + CSS, la tabla ya está en el HTML', () => {
  const html = noScript(dashboard(story()));
  const cards = html.split('<article class="pa-card"').slice(1);
  const names = new Set();
  for (const c of cards) {
    const radios = [...c.matchAll(/<input type="radio" class="pa-vr pa-vr-(\w)" name="([^"]+)" id="([^"]+)"( checked)?>/g)];
    assert.deepEqual(radios.map((r) => r[1]), ['c', 't', 's']);
    assert.equal(radios.filter((r) => r[4]).length, 1, 'una sola vista marcada');
    assert.equal(radios[0][4], ' checked', 'el gráfico se ve primero');
    assert.equal(new Set(radios.map((r) => r[2])).size, 1);
    names.add(radios[0][2]);
    for (const r of radios) assert.match(c, new RegExp(`<label for="${r[3]}" data-t="${r[1]}">`));
    assert.match(c, /<div class="pa-v-table" data-table="p\d+"[^>]*><table>/);
    // Descargas: ocultas hasta que el navegador las conecta.
    assert.match(c, /<span class="pa-dl" hidden>/);
  }
  assert.equal(names.size, cards.length, 'cada tarjeta tiene su propio grupo de radios');
  // CSS: cada radio muestra su vista; el gráfico oculto conserva su ancho (no display:none).
  assert.match(DASH_CSS, /\.pa-v-table,\.pa-v-src\{display:none\}/);
  assert.match(DASH_CSS, /\.pa-vr-t:checked~\.pa-cviews>\.pa-v-table,\.pa-vr-s:checked~\.pa-cviews>\.pa-v-src\{display:block\}/);
  assert.match(DASH_CSS, /\.pa-vr-t:checked~\.pa-cviews>\.pa-v-chart,\.pa-vr-s:checked~\.pa-cviews>\.pa-v-chart\{visibility:hidden;position:absolute/);
  assert.match(DASH_CSS, /\.pa-vr-c:checked~\.pa-cfoot label\[data-t=c\]/);
  // Al imprimir, el gráfico siempre.
  assert.match(DASH_CSS, /@media print\{[^}]*\.pa-tabs[^}]*display:none!important\}\.pa-cviews>\.pa-v-chart\{visibility:visible!important/);
});

test('teléfono (390 px): nada empuja el ancho de la página', () => {
  // La grilla pasa a una columna, los paneles pueden encogerse y la tabla se desplaza dentro de su caja.
  assert.match(DASH_CSS, /@media \(max-width:700px\)\{\.pa-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(DASH_CSS, /\.pa-panel\{grid-column:span var\(--s\);min-width:0/);
  assert.match(DASH_CSS, /\.pa-v-table\{max-height:440px;overflow:auto/);
  assert.match(DASH_CSS, /\.pa-panel figure svg\{width:100%;height:auto/);
  assert.match(DASH_CSS, /\.pa-dfilter\{display:flex;align-items:center;gap:6px;flex-wrap:wrap/);
  // Ningún ancho fijo en el marcado fuera de los SVG (que se escalan al 100 %).
  const html = noScript(dashboard(story())).replace(/<svg[\s\S]*?<\/svg>/g, '');
  assert.doesNotMatch(html, /style="[^"]*\bwidth:\s*\d{3,}px/);
  assert.doesNotMatch(html, /<table[^>]*width=/);
});

test('el CSS de las tarjetas no toca las clases de los gráficos (tabla, mapas con vistas)', async () => {
  const { plot } = await import('../src/index.js');
  const { STORY_CSS } = await import('../src/dashboard-story.js');
  const svg = plot({ type: 'table', data: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }] }) + plot({ type: 'choropleth', geo: 'chile', key: 'r', value: 'v', data: [{ r: 'Ñuble', v: 1 }], views: [{ id: 'a', value: 'v' }, { id: 'b', value: 'v' }] });
  const used = new Set([...svg.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)));
  const mine = new Set([...STORY_CSS.matchAll(/\.(pa-[\w-]+)/g)].map((m) => m[1]));
  const clash = [...mine].filter((c) => used.has(c));
  assert.deepEqual(clash, []);
});

test('escape: el texto del autor nunca se vuelve marcado', () => {
  const evil = '<img src=x onerror=alert(1)>"\'&';
  const html = noScript(dashboard({
    title: evil, subtitle: evil, intro: evil, insights: [evil], source: evil, data: [{ a: evil, v: 1 }, { a: 'b', v: 2 }],
    sections: [{ id: '"><x', title: evil, text: evil, insight: evil, note: evil, charts: [{ type: 'bar', x: 'a', y: 'v', title: evil, subtitle: evil, about: evil, note: evil }] }],
  }));
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /"><x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;&quot;/);
  // La tabla también escapa los valores.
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
  // Tasas: el cambio va en puntos, no en %.
  assert.equal(insightOf({ type: 'line', x: 'year', y: 'rate', format: { suffix: '%', decimals: 1 }, data: rows.filter((r) => r.region === 'Sur') }, 'es'), 'Rate subió de 12,0% en 2023 a 16,0% en 2025 (+4,0 pts).');
  // Una serie que es un periodo: el último, no la suma de todos.
  assert.equal(insightOf({ type: 'bar', x: 'region', y: 'sales', series: 'year', data: rows }, 'en'), 'In 2025, Sur leads with 150 (54% of the total), ahead of Norte (130).');
  // Mapas: extremos; tasas: sin "parte del total".
  assert.match(insightOf({ type: 'bar', x: 'region', y: 'rate', format: 'percent', data: rows.filter((r) => r.year === 2025) }, 'en'), /^Sur leads with 16%, ahead of Norte \(11\.5%\)\.$/);
  assert.doesNotMatch(insightOf({ type: 'bar', x: 'region', y: 'rate', format: 'percent', data: rows.filter((r) => r.year === 2025) }, 'en'), /of the total/);
  assert.match(insightOf({ type: 'choropleth', geo: 'chile', key: 'region', value: 'v', data: [{ region: 'Ñuble', v: 11.6 }, { region: 'Biobío', v: 10.6 }, { region: 'Aysén', v: 4.5 }] }, 'en'), /^Ñuble has the highest value \(11\.6\) and Aysén the lowest \(4\.5\)\.$/);
  assert.match(insightOf({ type: 'dumbbell', x: 'age', y: 'r', series: 'p', format: { suffix: '%' }, data: [{ age: 'A', p: '2025', r: 20 }, { age: 'A', p: '2026', r: 25 }, { age: 'B', p: '2025', r: 9 }, { age: 'B', p: '2026', r: 10 }] }, 'en'), /^The widest gap is in A: 20% \(2025\) against 25% \(2026\), \+5\.0 pts\.$/);
  // Sin algo que decir con seguridad: nada.
  assert.equal(insightOf({ type: 'scatter', x: 'sales', y: 'rate', data: rows }, 'en'), null);
  assert.equal(insightOf({ type: 'bar', x: 'region', y: 'sales', data: [{ region: 'a', sales: 1 }, { region: 'b', sales: 1 }] }, 'en'), null);
  // Otros idiomas.
  assert.match(insightOf({ type: 'bar', x: 'region', y: 'sales', data: rows }, 'pt'), /^Norte lidera com 350 \(55% do total\), à frente de Sur \(290\)\.$/);
  // insights: false → ninguno; una lista → la del autor.
  assert.equal(planDashboard({ ...s, insights: false }).insights.length, 0);
  assert.deepEqual(planDashboard({ ...s, insights: ['Mine.'] }).insights, [{ text: 'Mine.' }]);
  // El tablero clásico los pide con insights: true.
  const flat = planDashboard({ ...salesDashboard('en'), insights: true });
  assert.ok(flat.insights.length >= 2 && flat.insights.every((x) => !x.panel));
  assert.match(noScript(dashboard({ ...salesDashboard('en'), insights: true })), /class="pa-ins"/);
});

test('tabla de un gráfico: agrega como el gráfico y el CSV no ejecuta fórmulas', () => {
  const t = tableOf({ type: 'bar', x: 'region', y: 'sales', data: rows });
  assert.deepEqual(t.columns.map((c) => c.field), ['region', 'sales']);
  assert.deepEqual(t.rows, [{ region: 'Norte', sales: 350 }, { region: 'Sur', sales: 290 }]);
  const wide = tableOf({ type: 'line', x: 'year', y: ['sales', 'rate'], data: rows.filter((r) => r.region === 'Sur') });
  assert.deepEqual(wide.columns.map((c) => c.field), ['year', 'sales', 'rate']);
  assert.equal(tableOf({ type: 'table', data: rows }), null);
  const csv = csvOf({ type: 'bar', x: 'a', y: 'v', data: [{ a: '=HYPERLINK("x")', v: 1 }, { a: 'b, c', v: -2 }] });
  assert.equal(csv, 'A,V\n"=HYPERLINK(""x"")",1\n"b, c",-2');
});

test('tarjetas en el tablero clásico con tabs: true; tabs: false por gráfico', () => {
  const spec = { ...salesDashboard('en'), tabs: true };
  spec.charts = spec.charts.map((c, i) => (i === 3 ? { ...c, tabs: false } : c));
  const plan = planDashboard(spec);
  assert.equal(plan.cards, true);
  assert.equal(plan.story, false);
  assert.equal(plan.panels.filter((p) => p.tabs).length, 3);
  const html = noScript(dashboardMarkup(plan));
  assert.equal((html.match(/<article class="pa-card"/g) || []).length, 4);
  assert.equal((html.match(/class="pa-tabs"/g) || []).length, 3);
  // Las claves del tablero no llegan a plot().
  assert.ok(plan.panels.every((p) => !('tabs' in p.spec) && !('about' in p.spec)));
});

test('lint de artículos: titulares que parecen etiquetas, secciones vacías y gráficos de cada sección', () => {
  const rep = lintDashboard({ locale: 'en', data: rows, sections: [{ title: 'Sales', charts: [{ type: 'bar', x: 'region', y: 'sales' }] }, { title: '' }, { title: 'Three charts in one section here', charts: Array(5).fill({ type: 'bar', x: 'region', y: 'sales' }) }] });
  assert.ok(rep.ok);
  assert.ok(rep.suggestions.some((s) => s.code === 'dash-section-label' && s.section === 0));
  assert.ok(rep.warnings.some((s) => s.code === 'dash-section-empty' && s.section === 1));
  assert.ok(rep.suggestions.some((s) => s.code === 'dash-section-charts' && s.section === 2));
  assert.ok(!rep.suggestions.some((s) => s.code === 'dash-many-charts'), 'el total de un artículo no tiene tope');
  assert.ok(!rep.warnings.some((w) => w.code === 'unknown-option'), '`about` y `tabs` son del tablero');
  const bad = safeDashboard({ sections: [{ title: 'A finding in a sentence', charts: [{ type: 'bar', data: [{ a: 1 }], x: 'nope', y: 'a' }] }] });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => /Gráfico 1/.test(e.message)));
  assert.ok(dashboardSchema.properties.sections && dashboardSchema.properties.insights && dashboardSchema.properties.intro && dashboardSchema.properties.tabs);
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
