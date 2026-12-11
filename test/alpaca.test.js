import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, themes, palettes, paletteFamilies, themeFor, loader, loaderSVG, FONT_CSS, dashboard, safeDashboard } from '../src/index.js';
import { planDashboard } from '../src/dashboard.js';
import { readFileSync } from 'node:fs';
import { ALPACA } from '../src/theme.js';

const data = [{ r: 'Biobío', v: 3 }, { r: 'Ñuble', v: 5 }, { r: 'Maule', v: 2 }];
const lines = ['A', 'B', 'C'].flatMap((s, i) => [2022, 2023, 2024].map((x, j) => ({ s, x, y: i + j })));

test('alpaca: tema de fábrica con la marca (suelo, navy, Geist)', () => {
  assert.equal(themes.papel.surface, ALPACA.ground);
  assert.equal(themes.papel.ink, ALPACA.navy);
  assert.equal(themes.noche.surface, ALPACA.navy);
  assert.equal(themes.alpaca, themes.papel);
  assert.equal(themes['alpaca-noche'], themes.noche);
  assert.match(themes.papel.font.family, /^'Geist'/);
  assert.match(themes.papel.font.mono, /^'Geist Mono'/);
  assert.match(FONT_CSS, /family=Geist:.*family=Geist\+Mono/);
  const svg = plot({ type: 'bar', data, x: 'r', y: 'v' });
  assert.match(svg, /font-family="&#39;Geist&#39;/);
  assert.match(svg, new RegExp(`fill="${ALPACA.ground}"`));
  assert.ok(svg.includes(themes.papel.categorical[0]));
});

test('alpaca: familia de fábrica, y CDIA sigue disponible', () => {
  assert.deepEqual(Object.keys(paletteFamilies).slice(0, 2), ['alpaca', 'cdia']);
  assert.equal(paletteFamilies.cdia.colors.length, 8);
  assert.equal(palettes.cdia[0], '#3A47B8');
  assert.deepEqual(themeFor({ palette: 'cdia' }).categorical, paletteFamilies.cdia.colors);
  // El magenta no es un color de serie.
  for (const t of [themes.papel, themes.noche]) for (const k of ['categorical', 'sequential', 'diverging']) assert.ok(!t[k].some((c) => /DC008D|F03DA6/i.test(c)), k);
});

test('alpaca: highlight de una sola cosa va en magenta; el resto se atenúa', () => {
  const bar = plot({ type: 'bar', data, x: 'r', y: 'v', highlight: 'Ñuble' });
  assert.ok(bar.includes(ALPACA.accent));
  assert.ok(bar.includes(themes.papel.dim));
  const line = plot({ type: 'line', data: lines, x: 'x', y: 'y', series: 's', highlight: 'B' });
  assert.match(line, new RegExp(`stroke="${ALPACA.accent}"`));
  const dark = plot({ type: 'line', data: lines, x: 'x', y: 'y', series: 's', highlight: 'B', theme: 'noche' });
  assert.ok(dark.includes(themes.noche.accent));
  // Dos destacados: conservan sus colores. Un color fijado o highlightColor mandan.
  assert.ok(!plot({ type: 'line', data: lines, x: 'x', y: 'y', series: 's', highlight: ['A', 'B'] }).includes(ALPACA.accent));
  assert.ok(!plot({ type: 'bar', data, x: 'r', y: 'v', highlight: 'Ñuble', colors: { 'Ñuble': '#123456' } }).includes(ALPACA.accent));
  assert.ok(plot({ type: 'bar', data, x: 'r', y: 'v', highlight: 'Ñuble', highlightColor: '#0A7F5A' }).includes('#0A7F5A'));
  // Sin highlight, ni rastro de magenta.
  assert.ok(!plot({ type: 'bar', data, x: 'r', y: 'v' }).includes(ALPACA.accent));
});

test('loader: el de la alpaca y el spinner, accesibles y con ids únicos', () => {
  const a = loader(), b = loader();
  assert.match(a, /role="status"/);
  assert.match(a, /Cargando…/);
  assert.match(loader({ locale: 'en' }), /Loading…/);
  assert.ok(a.includes('#dc008d'), 'la oreja magenta');
  assert.match(a, /prefers-reduced-motion/);
  const id = (s) => s.match(/clipPath id="([^"]+)-sq"/)[1];
  assert.notEqual(id(a), id(b));
  assert.ok(!/__ID__/.test(a));
  const s = loader({ kind: 'spinner', label: 'Sincronizando <datos>' });
  assert.equal((s.match(/class="pa-ld-h"/g) || []).length, 6);
  assert.match(s, /Sincronizando &lt;datos&gt;/);
  assert.match(loaderSVG({ size: 48 }), /width="48" height="48"/);
  assert.ok(!/<script/i.test(a + s));
  // Las clases van con prefijo: el <style> de un SVG en línea es global.
  assert.ok(!/class="[ldh]"/.test(a + s));
  // Un color raro no entra al style.
  assert.ok(!loader({ kind: 'spinner', color: 'red;background:url(x)' }).includes('url(x)'));
});

test('dashboard: colores comunes por campo y el magenta del highlight', async () => {
  const { planDashboard } = await import('../src/index.js');
  const regions = ['Biobío', 'Ñuble', 'Maule', 'Araucanía', 'Los Ríos'];
  const data = regions.flatMap((r, i) => ['Tienda', 'Web'].map((c, j) => ({ region: r, canal: c, v: 100 - i * 10 + j })));
  const plan = planDashboard({ data, charts: [
    { type: 'bar', x: 'region', y: 'v', series: 'region' },
    { type: 'bar', x: 'region', y: 'v', highlight: 'Ñuble' },
    { type: 'donut', label: 'canal', value: 'v' },
  ] });
  // Cinco regiones, cinco colores: ninguna se va a gris por culpa de los canales.
  for (const r of regions) assert.notEqual(plan.colors[r], themes.papel.other, r);
  // El destacado no hereda el color común: queda para el acento.
  const hl = plan.panels.find((p) => p.spec.highlight === 'Ñuble');
  assert.equal(hl.spec.colors['Ñuble'], undefined);
  const svg = plot(hl.spec);
  assert.ok(svg.includes(ALPACA.accent));
  assert.ok(svg.includes(themes.papel.dim));
});

test('dashboard KPI: absolute change with deltaFormat, and a note', () => {
  const html = dashboard({ locale: 'en', kpis: [
    { label: 'Seats', value: 260, delta: 46, deltaFormat: 'number', format: 'integer', period: 'from 214' },
    { label: 'Turnout', value: 0.488, delta: 2.7, deltaFormat: { decimals: 1, suffix: ' pts' }, format: 'percent' },
    { label: 'Share', value: 0.563, format: 'percent', note: 'provisional' },
  ], charts: [{ type: 'bar', data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }], x: 'a', y: 'v' }] });
  assert.match(html, /\+46<small>from 214/);
  assert.match(html, /\+2\.7 pts/);
  assert.ok(!html.includes('+4,600%') && !html.includes('+4600%'));
  assert.match(html, /provisional/);
});

test('dashboard colors: a color pinned for one chart does not gray out another chart’s series', () => {
  const plan = planDashboard({ colors: { A: '#2E5297', B: '#7BB7DA', C: '#1D777B', D: '#9D99C2', E: '#435A73' }, charts: [
    { type: 'bar', data: ['A', 'B', 'C', 'D', 'E'].map((k, i) => ({ k, v: i + 1 })), x: 'k', y: 'v' },
    { type: 'line', data: [{ t: 2020, s: 1, a: 2 }, { t: 2021, s: 2, a: 3 }], x: 't', y: ['s', 'a'] },
  ] });
  const line = plan.panels.find((p) => p.spec.type === 'line');
  assert.deepEqual(Object.keys(line.spec.colors), []);
  const svg = plot(line.spec);
  assert.ok(svg.includes('#2E5297') && svg.includes('#7BB7DA'));
});

test('alpaca-dashboard examples pass the dashboard checks', () => {
  for (const f of ['us-midterms-2026', 'chile-desempleo-juvenil', 'neurips-2026']) {
    const spec = JSON.parse(readFileSync(new URL(`../skills/alpaca-dashboard/examples/${f}.json`, import.meta.url), 'utf8'));
    const r = safeDashboard(spec);
    assert.ok(r.ok, `${f}: ${JSON.stringify(r.errors)}`);
  }
});
