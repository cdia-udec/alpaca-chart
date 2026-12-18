// Tema Alpaca de fábrica, familias de paletas (palette / palettes), highlight en magenta,
// el loader y baseCSS().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, lint, toHTML, configure, safePlot, schema, themes, palettes, ramps, paletteFamilies, familyColors, themeFor, validatePalette, loader, loaderSVG, FONT_CSS, baseCSS, getTheme } from '../src/index.js';
import { floorRamp, contrast } from '../src/theme.js';
import { toOklab } from '../src/rgb.js';
import { baseCSS as fromCore } from '../src/types/bar.js';
import { ALPACA, colorMap } from '../src/theme.js';

const data = [{ r: 'Biobío', v: 3 }, { r: 'Ñuble', v: 5 }, { r: 'Maule', v: 2 }];
const bar = { type: 'bar', data, x: 'r', y: 'v' };
const byR = { ...bar, series: 'r' };
const lines = ['A', 'B', 'C'].flatMap((s, i) => [2022, 2023, 2024].map((x, j) => ({ s, x, y: i + j })));
const line = { type: 'line', data: lines, x: 'x', y: 'y', series: 's' };
const heat = ['x', 'y', 'z'].flatMap((a, i) => ['p', 'q'].map((b, j) => ({ a, b, n: i * 2 + j })));
const hm = { type: 'heatmap', data: heat, x: 'a', y: 'b', value: 'n' };
const FAMILIES = ['arcilla', 'nordico', 'tinta'];

test('alpaca: tema de fábrica (suelo, navy, Geist) y familias alpaca/cdia; el magenta no es color de serie', () => {
  assert.equal(themes.papel.surface, ALPACA.ground);
  assert.equal(themes.papel.ink, ALPACA.navy);
  assert.equal(themes.noche.surface, ALPACA.navy);
  assert.equal(themes.alpaca, themes.papel);
  assert.equal(themes['alpaca-noche'], themes.noche);
  assert.match(themes.papel.font.family, /^'Geist'/);
  assert.match(themes.papel.font.mono, /^'Geist Mono'/);
  assert.match(FONT_CSS, /family=Geist:.*family=Geist\+Mono/);
  const svg = plot(bar);
  assert.match(svg, /font-family="&#39;Geist&#39;/);
  assert.match(svg, new RegExp(`fill="${ALPACA.ground}"`));
  assert.ok(svg.includes(themes.papel.categorical[0]));
  assert.deepEqual(Object.keys(paletteFamilies).slice(0, 2), ['alpaca', 'cdia']);
  assert.equal(paletteFamilies.cdia.colors.length, 8);
  assert.equal(palettes.cdia[0], '#3A47B8');
  assert.deepEqual(themeFor({ palette: 'cdia' }).categorical, paletteFamilies.cdia.colors);
  for (const t of [themes.papel, themes.noche]) for (const k of ['categorical', 'sequential', 'diverging']) assert.ok(!t[k].some((c) => /DC008D|F03DA6/i.test(c)), k);
});

test('alpaca: highlight de una sola cosa va en magenta y atenúa el resto; varios, un color fijado o highlightColor no', () => {
  const hb = plot({ ...bar, highlight: 'Ñuble' });
  assert.ok(hb.includes(ALPACA.accent) && hb.includes(themes.papel.dim));
  assert.match(plot({ ...line, highlight: 'B' }), new RegExp(`stroke="${ALPACA.accent}"`));
  assert.ok(plot({ ...line, highlight: 'B', theme: 'noche' }).includes(themes.noche.accent));
  assert.ok(!plot({ ...line, highlight: ['A', 'B'] }).includes(ALPACA.accent));
  assert.ok(!plot({ ...bar, highlight: 'Ñuble', colors: { 'Ñuble': '#123456' } }).includes(ALPACA.accent));
  assert.ok(plot({ ...bar, highlight: 'Ñuble', highlightColor: '#0A7F5A' }).includes('#0A7F5A'));
  assert.ok(!plot(bar).includes(ALPACA.accent));
});

test('loader: el de la alpaca y el spinner, accesibles, con ids únicos y sin inyección', () => {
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
  // Clases con prefijo: el <style> de un SVG en línea es global.
  assert.ok(!/class="[ldh]"/.test(a + s));
  assert.ok(!loader({ kind: 'spinner', color: 'red;background:url(x)' }).includes('url(x)'));
});

test('familias minimalistas: pasan el validador en claro y oscuro, en su orden', () => {
  for (const name of FAMILIES) {
    const f = paletteFamilies[name];
    assert.equal(f.colors.length, 5, name);
    assert.equal(f.dark.length, 5, name);
    assert.equal(f.minChroma, 0.04);
    assert.equal(f.sequential.length, 8);
    assert.equal(f.diverging.length, 7);
    for (const [mode, colors] of [['light', f.colors], ['dark', f.dark]]) {
      const r = validatePalette(colors, { mode, minChroma: f.minChroma });
      assert.ok(r.ok, `${name}/${mode}: ${r.checks.filter((c) => c.status === 'fail').map((c) => c.detail).join(' | ')}`);
      assert.equal(r.checks.find((c) => c.name === 'cvd').status, 'pass', `${name}/${mode} daltonismo`);
      // Los tres primeros se distinguen todos entre sí (dispersión, mapas).
      const r3 = validatePalette(colors.slice(0, 3), { mode, pairs: 'all', minChroma: f.minChroma });
      assert.equal(r3.checks.find((c) => c.name === 'cvd').status, 'pass', `${name}/${mode} primeros 3`);
      // Apagadas a propósito: con el piso de fábrica se leerían como gris.
      assert.equal(validatePalette(colors, { mode }).checks.find((c) => c.name === 'chroma').status, 'fail');
    }
  }
});

test('palette: familia → categórica y rampas a juego, con variante oscura; lo explícito manda', () => {
  const f = paletteFamilies.nordico;
  const t = themeFor({ palette: 'nordico' });
  assert.deepEqual([t.categorical, t.sequential, t.diverging], [f.colors, f.sequential, f.diverging]);
  const d = themeFor({ palette: 'nordico', theme: 'noche' });
  // En oscuro la rampa sube su extremo bajo hasta 2:1 contra el fondo (mismo orden y tonos).
  assert.deepEqual([d.categorical, d.sequential], [f.dark, floorRamp(f.sequentialDark, d.surface)]);
  assert.ok(contrast(d.sequential[0], d.surface) >= 1.95);
  assert.deepEqual(familyColors('nordico', 'dark').categorical, f.dark);
  assert.equal(familyColors('nada'), null);
  assert.deepEqual(themeFor({ palette: 'nordico', ramp: 'teal' }).sequential, ramps.teal);
  assert.equal(themeFor({ palette: 'nordico', colorScale: 'viridis' }).cmap, 'viridis');
  assert.deepEqual(themeFor({ palette: 'nordico', theme: { sequential: ['#fff', '#000'] } }).sequential, ['#fff', '#000']);
  // Nombres sueltos para theme.categorical y ramp.
  assert.deepEqual(palettes.tinta, paletteFamilies.tinta.colors);
  assert.deepEqual(palettes['tinta-noche'], paletteFamilies.tinta.dark);
  assert.deepEqual(ramps['tinta-diverging'], paletteFamilies.tinta.diverging);
  assert.ok(plot({ ...byR, palette: 'arcilla' }).includes(paletteFamilies.arcilla.colors[0]));
  // Desde la 6.ª serie, gris; lint lo dice (Alpaca y las familias traen 5, CDIA 8).
  const six = ['A', 'B', 'C', 'D', 'E', 'F'].map((r, i) => ({ r, v: i + 1 }));
  const s6 = { type: 'bar', data: six, x: 'r', y: 'v', series: 'r' };
  assert.ok(plot({ ...s6, palette: 'tinta' }).includes(themeFor({ palette: 'tinta' }).other));
  const max = lint({ ...s6, palette: 'tinta', locale: 'en' }).warnings.find((i) => i.code === 'series-max');
  assert.ok(max && /only 5 distinguishable/.test(max.message), JSON.stringify(max));
  assert.ok(lint(s6).warnings.some((i) => i.code === 'series-max'));
  assert.ok(!lint({ ...s6, palette: 'cdia' }).warnings.some((i) => i.code === 'series-max'));
});

test('palettes: alternativas en un SVG que la página elige con data-palette (también con rampas)', () => {
  const svg = plot({ ...byR, palettes: ['cdia', 'nordico', 'tinta'] });
  for (const n of ['nordico', 'tinta']) {
    assert.match(svg, new RegExp(`\\[data-palette="${n}"\\] \\.pa-skin-`));
    assert.ok(svg.includes(paletteFamilies[n].colors[0]), n);
  }
  assert.ok(!svg.includes('data-palette="cdia"'), 'la primera va en los atributos, sin regla');
  // `palette` decide la de por defecto; true = todas.
  assert.match(plot({ ...byR, palette: 'tinta', palettes: ['nordico'] }), /fill="#3B538A"/i);
  const all = plot({ ...byR, palettes: true });
  for (const n of FAMILIES) assert.match(all, new RegExp(`\\[data-palette="${n}"\\]`));
  // El degradado de la leyenda: un id, sin choques entre gráficos con otra alternativa.
  const h1 = plot({ ...hm, palettes: ['cdia', 'arcilla'] });
  const ids = [...new Set(h1.match(/pa-ramp-[a-z0-9-]+/g))];
  assert.equal(ids.length, 1);
  assert.ok(h1.includes(`url(#${ids[0]})`));
  assert.notEqual(plot({ ...hm, palettes: ['cdia', 'nordico'] }).match(/pa-ramp-[a-z0-9-]+/)[0], ids[0]);
  assert.doesNotThrow(() => plot({ ...hm, theme: 'noche', palettes: true }));
});

test('palettes: nombres inválidos, lint, configure() y botones en toHTML', () => {
  assert.equal(safePlot({ ...bar, palettes: ['cdia', 'x"]{}'] }).ok, false);
  const m = lint({ ...bar, palettes: ['cdia', 'bosqe'] }).warnings.find((i) => i.code === 'palette-unknown');
  assert.ok(m && /nordico/.test(m.fix));
  assert.ok(!lint({ ...bar, palettes: true }).warnings.some((i) => i.code === 'palette-unknown'));
  assert.ok(!lint({ ...byR, palette: 'arcilla' }).warnings.some((i) => /^palette-/.test(i.code)));
  // Una lista propia igual de apagada sí avisa: el piso bajo es sólo para las familias.
  assert.ok(lint({ ...byR, palette: paletteFamilies.arcilla.colors }).warnings.some((i) => i.code === 'palette-chroma'));
  configure({ palettes: ['cdia', 'arcilla'] });
  try {
    assert.match(plot(byR), /\[data-palette="arcilla"\]/);
    assert.ok(!/data-palette/.test(plot({ ...byR, palettes: null })));
  } finally { configure(null); }
  const html = toHTML([{ ...byR, palettes: ['cdia', 'nordico'] }], { lang: 'en' });
  assert.match(html, /<nav class="pa-palettes" aria-label="Color palette">/);
  assert.match(html, /data-palette="nordico"[^>]*><i/);
  assert.match(html, />Nordic</);
  assert.ok(!/pa-palettes/.test(toHTML([bar])));
});

// ── baseCSS ────────────────────────────────────────────────────────────────
const styleOf = (svg) => (svg.match(/<style>([\s\S]*?)<\/style>/) || [, null])[1];

test('baseCSS(): reglas comunes de gráfico, redes y mapas, con el acento dado y saneado', () => {
  const css = baseCSS({ accent: 'var(--accent)' });
  assert.match(css, /^\.pa-m\{transition:opacity \.15s ease\}/);
  assert.match(css, /\.pa-chart:focus-visible\{outline:2px solid var\(--accent\);/);
  assert.match(css, /\.pa-focus \.pa-net \.pa-m\{opacity:\.12\}/);
  assert.match(css, /\.pa-zoomed \.pa-zoom-hide\{opacity:0\}/);
  assert.match(baseCSS(), /outline:2px solid currentColor/);
  assert.doesNotMatch(baseCSS({ accent: 'red}</style><script>' }), /[<>]|red\}/);
  assert.equal(fromCore, baseCSS);
});

test('baseCSS: false quita solo el bloque común; lo propio (pieles, vistas) se queda', () => {
  const b = { ...bar, locale: 'en', idPrefix: 'b' };
  const full = plot(b), lean = plot({ ...b, baseCSS: false });
  assert.equal(lean, full.replace(/<style>[\s\S]*?<\/style>/, ''));
  assert.equal(plot({ ...b, baseCSS: true }), full);
  const s = styleOf(plot({ ...b, baseCSS: false, skins: [{ palette: ['#aa0000'] }, { when: 'html.x', palette: ['#0000aa'] }] }));
  assert.match(s, /^\.pa-skin-\w+\{--pa-s\d+:#aa0000/);
  assert.match(s, /html\.x \.pa-skin-\w+\{/);
  assert.doesNotMatch(s, /pa-focus|focus-visible/);
  const sq = (x, y) => `M${x},${y}L${x + 9},${y}L${x + 9},${y + 9}L${x},${y + 9}Z`;
  const m = styleOf(plot({ type: 'choropleth', geo: { paths: { a: sq(0, 0), b: sq(0, 10) } }, data: [{ id: 'a', p: 1, q: 2 }, { id: 'b', p: 2, q: 1 }], key: 'id', value: 'p', labels: false, locale: 'en', views: [{ id: 'p' }, { id: 'q', value: 'q' }], baseCSS: false }));
  assert.match(m, /\.pv1/);
  assert.doesNotMatch(m, /pa-zoom-hide\{transition/);
  assert.equal(schema.properties.baseCSS.type, 'boolean');
});

test('colorMap no repite un color fijado por el usuario', () => {
  const t = themeFor({});
  const m = colorMap(['A', 'B', 'C'], t, { A: t.categorical[1] });
  assert.notEqual(m.get('B'), t.categorical[1]);
  assert.notEqual(m.get('C'), t.categorical[1]);
});

test('tema JSON: fusión profunda y paletas con nombre', () => {
  const t = getTheme({ extends: 'noche', categorical: 'okabe-ito', marks: { lineWidth: 3 }, type: { title: 26 } });
  assert.equal(t.surface, themes.noche.surface);
  assert.equal(t.categorical[0], palettes['okabe-ito'][0]);
  assert.equal(t.marks.lineWidth, 3);
  assert.equal(t.marks.barRadius, 3);
  const svg = plot({ data: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }], title: 'Hola', theme: { type: { title: 30 } }, palette: ['#123456'] });
  assert.match(svg, /font-size="30"/);
  assert.match(svg, /#123456/);
});

test('las paletas de fábrica pasan el validador', () => {
  // Alpaca es sobria a propósito: se valida con el piso de croma de las familias (0,04).
  const minChroma = paletteFamilies.alpaca.minChroma;
  for (const [t, mode] of [[themes.papel, 'light'], [themes.noche, 'dark']]) {
    const r = validatePalette(t.categorical, { mode, surface: t.surface, minChroma });
    assert.ok(r.ok, JSON.stringify(r.checks));
    assert.equal(r.checks.find((c) => c.name === 'cvd').status, 'pass');
    assert.equal(validatePalette(t.categorical.slice(0, 3), { mode, surface: t.surface, minChroma, pairs: 'all' }).checks.find((c) => c.name === 'cvd').status, 'pass');
  }
  assert.equal(validatePalette(['#2E5297', '#3B48B9']).ok, false);
});

test('configure(): fuente y escala de texto globales; el spec siempre gana', async () => {
  const { configure } = await import('../src/index.js');
  try {
    configure({ font: 'Poppins', textScale: 2 });
    const svg = plot({ data: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }], title: 'Hola' });
    assert.match(svg, /font-family="&#39;Poppins&#39;/);
    assert.match(svg, /font-size="44"/); // título 22 × 2
    const own = plot({ data: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }], title: 'Hola', textScale: 1, font: "'Inter', sans-serif" });
    assert.match(own, /font-size="22"/);
    assert.match(own, /font-family="&#39;Inter&#39;, sans-serif"/);
  } finally {
    configure(null);
  }
  assert.deepEqual(configure(), {});
});

test('noche: series, atenuado y «Otros» llegan a 3:1; los rellenos de las rampas a 2:1 con pasos visibles', () => {
  const t = themes.noche;
  for (const c of [...t.categorical, t.dim, t.other, ...t.others]) assert.ok(contrast(c, t.surface) >= 3, c);
  for (const c of [t.sequential[0], t.diverging[3]]) assert.ok(contrast(c, t.surface) >= 1.95, c);
  // Divergente: el extremo es lo más saturado y lo más visible de cada lado.
  const L = t.diverging.map((c) => contrast(c, t.surface));
  assert.ok(L[0] > L[1] && L[1] > L[2] && L[2] > L[3] && L[6] > L[5] && L[5] > L[4] && L[4] > L[3]);
  // Clases vecinas separables (ΔE OKLab × 100).
  const dE = (a, b) => { const A = toOklab(a), B = toOklab(b); return 100 * Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
  for (const r of [t.sequential, t.diverging]) for (let i = 1; i < r.length; i++) assert.ok(dE(r[i], r[i - 1]) >= 6, `${r[i - 1]} → ${r[i]}`);
});

test('desde la 6ª serie, grises que se turnan: dos vecinas nunca comparten gris', () => {
  for (const t of [themes.papel, themes.noche]) {
    const keys = 'ABCDEFGHIJ'.split('');
    const cm = colorMap(keys, t);
    const extra = keys.slice(5).map((k) => cm.get(k));
    for (let i = 1; i < extra.length; i++) assert.notEqual(extra[i], extra[i - 1]);
    assert.equal(extra[0], t.other);
  }
  // Un tema que sólo cambia `other` sigue usando ese gris.
  const one = colorMap('ABCDEFG'.split(''), getTheme({ other: '#999999' }));
  assert.equal(one.get('F'), '#999999');
  assert.equal(one.get('G'), '#999999');
});
