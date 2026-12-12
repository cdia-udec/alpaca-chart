// Pieles (skins: varios juegos de colores en un SVG), colores var() de la página y el SVG
// liviano `bare` (con sus pieles).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, configure, skinCSS, lint } from '../src/index.js';
import { mergeSkins } from '../src/skins.js';

const data = [{ sector: 'Minería', y: 40 }, { sector: 'Comercio', y: 25 }, { sector: 'Servicios', y: 35 }];
const base = { type: 'bar', data, x: 'sector', y: 'y', series: 'sector', width: 520, height: 280, locale: 'en' };
const skins = [{ palette: ['#6e86c8', '#d9714f', '#19a17d'] }, { when: 'html.classic', palette: ['#0b3f8c', '#d52b1e', '#1d7a74'] }];
const noStyle = (s) => s.replace(/<style>.*?<\/style>/s, '');

test('skins: un SVG con todas las pieles; la primera en los atributos, las otras solo en el CSS', () => {
  const svg = plot({ ...base, skins });
  // La primera piel queda en los atributos (un <img> la ve).
  assert.match(svg, /fill="#6e86c8" style="fill:var\(--pa-s\d+\)"/);
  assert.match(svg, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#0b3f8c/);
  assert.doesNotMatch(noStyle(svg), /#0b3f8c/);
  // Lo que comparten todas las pieles (la tinta del texto) queda literal.
  assert.doesNotMatch(svg, /fill="#55657D" style="fill:var/);
  // Colores dentro de style y de <style>: var() con respaldo.
  assert.match(svg, /outline:2px solid var\(--pa-s\d+, #6e86c8\)/);
  // Misma geometría que un dibujo simple con la primera piel; determinista; una sola piel = dibujo simple.
  const plain = plot({ ...base, palette: skins[0].palette });
  const strip = (s) => noStyle(s).replace(/\s?style="[^"]*var\(--pa-s[^"]*"/g, '').replace(/ pa-skin-[a-z0-9]+/, '');
  assert.equal(strip(svg), strip(plain));
  assert.equal(svg, plot({ ...base, skins }));
  assert.equal(plot({ ...base, skins: [skins[0]] }), plain);
});

test('skins: colores de entidad y tema por piel; una diferencia de contraste es otro color más', () => {
  const svg = plot({ ...base, skins: [{ colors: { Minería: '#d69a2e' } }, { when: 'html.classic', colors: { Minería: '#7a6420' }, theme: { surface: '#ffffff' } }] });
  assert.match(svg, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#7a6420/);
  assert.match(svg, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#ffffff/);
  const pct = plot({
    type: 'bar', horizontal: true, stack: 'percent', width: 500, data: [{ c: 'X', s: 'a', v: 3 }, { c: 'X', s: 'b', v: 7 }], x: 'c', y: 'v', series: 's',
    skins: [{ palette: ['#f0e6c8', '#e8d8b0'], theme: { ink: 'var(--ink, #2f2a24)' } }, { when: 'html.classic', palette: ['#0b3f8c', '#10202f'], theme: { ink: 'var(--ink, #10202f)' } }],
  });
  assert.match(pct, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#FFFFFF/i);
});

test('skins: una piel solo cambia colores, necesita when, y se fija con configure()', () => {
  assert.throws(() => plot({ ...base, skins: [{}, { when: 'html.x', data: [] }] }), /data/);
  assert.throws(() => plot({ ...base, skins: [{}, { palette: ['#000'] }] }), /when/);
  assert.equal(safePlot({ ...base, skins: [{}, { when: 'html.x', locale: 'es', title: 'Otro' }] }).ok, false);
  configure({ skins });
  try {
    assert.match(plot(base), /pa-skin-/);
    assert.doesNotMatch(plot({ ...base, skins: null }), /pa-skin-/);
  } finally { configure(null); }
});

test('skins: funcionan en treemap y líneas', () => {
  assert.match(plot({ type: 'treemap', width: 500, height: 300, data: [{ g: 'A', k: 'a1', v: 3 }, { g: 'A', k: 'a2', v: 2 }, { g: 'B', k: 'b1', v: 4 }], path: ['g', 'k'], value: 'v', skins }), /pa-skin-/);
  const ln = plot({ type: 'line', width: 500, height: 300, data: [{ t: 2020, s: 'A', v: 1 }, { t: 2021, s: 'A', v: 2 }, { t: 2020, s: 'B', v: 2 }, { t: 2021, s: 'B', v: 1 }], x: 't', y: 'v', series: 's', skins });
  assert.match(ln, /stroke="#6e86c8"[^>]*style="[^"]*stroke:var\(--pa-s\d+\)/);
});

test('mergeSkins (regresión): un style antes de otros colores pintados en la misma etiqueta queda bien formado', () => {
  // El style crecía al agregarle cada color y corría las posiciones aún por reescribir (`vvar(--pa-s4, …)ta-tip=`).
  const a = '<svg><rect style="opacity:.5" fill="#111111" stroke="#222222" data-tip="x"/><path style="stroke:#555555" fill="#666666"></path></svg>';
  const b = '<svg><rect style="opacity:.5" fill="#333333" stroke="#444444" data-tip="x"/><path style="stroke:#777777" fill="#888888"></path></svg>';
  const out = mergeSkins([a, b], [null, 'html.x']);
  assert.match(out, /<rect style="opacity:\.5;stroke:var\(--pa-s1\);fill:var\(--pa-s0\)" fill="#111111" stroke="#222222" data-tip="x"\/>/);
  assert.match(out, /<path style="stroke:var\(--pa-s2, #555555\);fill:var\(--pa-s3\)" fill="#666666"><\/path>/);
  const bare = mergeSkins([a, b], [null, 'html.x'], { bare: true, style: false });
  assert.match(bare, /<rect style="opacity:\.5;stroke:var\(--pa-\w+, #222222\);fill:var\(--pa-\w+, #111111\)" data-tip="x"\/>/);
  assert.match(bare, /<path style="stroke:var\(--pa-\w+, #555555\);fill:var\(--pa-\w+, #666666\)"><\/path>/);
});

test('mergeSkins (regresión): miles de colores en una etiqueta se reescriben en tiempo lineal', () => {
  // Cada color volvía a recorrer el SVG desde el inicio y a copiarlo entero: cuadrático.
  const n = 20000;
  const a = `<svg><g data-c="${'#111111,'.repeat(n)}"></g>${'<circle fill="#123456"/>'.repeat(n)}</svg>`;
  const b = `<svg><g data-c="${'#222222,'.repeat(n)}"></g>${'<circle fill="#654321"/>'.repeat(n)}</svg>`;
  const t = process.cpuUsage();
  const out = mergeSkins([a, b], [null, 'html.x']);
  const ms = process.cpuUsage(t).user / 1000;
  assert.equal(out.match(/style="fill:var\(--pa-s1\)"/g).length, n);
  assert.ok(ms < 2000, `took ${ms.toFixed(0)} ms of CPU`);
});

// ── colores var() ──────────────────────────────────────────────────────────
test('css vars: se dibuja la variable con su respaldo; paletas y temas también; derivados calculados', () => {
  const svg = plot({ ...base, colors: { Minería: 'var(--accent, #0b3f8c)' } });
  assert.match(svg, /fill="#0b3f8c" style="fill:var\(--accent, #0b3f8c\)"/);
  // Sin la variable, es el dibujo simple con el respaldo.
  assert.equal(svg.replace(/ style="fill:var\(--accent, #0b3f8c\)"/g, ''), plot({ ...base, colors: { Minería: '#0b3f8c' } }));
  const area = plot({ type: 'area', width: 500, height: 280, data: [{ t: 2020, v: 1 }, { t: 2021, v: 3 }, { t: 2022, v: 2 }], x: 't', y: 'v', palette: ['var(--accent, #1d7a74)'], theme: { grid: 'var(--rule, #e5e7eb)' } });
  assert.match(area, /stroke:var\(--accent, #1d7a74\)/);
  assert.match(area, /stroke:var\(--rule, #e5e7eb\)/);
  // Sin respaldo usable: error con arreglo.
  const r = safePlot({ ...base, colors: { Minería: 'var(--accent)' } });
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r), /var\(--accent, #/);
});

test('css vars: anidadas en pieles, cada piel define su variable con el var() de la página', () => {
  const svg = plot({ ...base, colors: { Minería: 'var(--accent, #0b3f8c)' }, skins: [{}, { when: 'html.classic', colors: { Minería: 'var(--accent, #6e86c8)' } }] });
  assert.match(svg, /\.pa-skin-[a-z0-9]+\{--pa-s0:var\(--accent, #0b3f8c\)/);
  assert.match(svg, /html\.classic \.pa-skin-[a-z0-9]+\{--pa-s0:var\(--accent, #6e86c8\)/);
  assert.match(svg, /fill="#0b3f8c" style="fill:var\(--pa-s0\)"/);
});

test('css vars (regresión): un respaldo justo en el umbral de contraste no hace fallar la tinta de la etiqueta', () => {
  for (const c of ['#7f7f7f', '#8a8a8a', '#959595', '#6e86c8', '#d69a2e', '#19a17d']) {
    const palette = [c, '#b0b0b0', '#5a5a5a', '#cfcfcf'].map((x, i) => `var(--c${i}, ${x})`);
    assert.doesNotThrow(() => plot({ type: 'bar', horizontal: true, stack: 'percent', data: [1, 2, 3, 4].map((v, i) => ({ c: 'X', s: `p${i}`, v })), x: 'c', y: 'v', series: 's', palette, width: 600 }));
  }
});

// ── bare ───────────────────────────────────────────────────────────────────
const row = { v: 12.3, pa: 10.1, cl: 14.2, lo: 5.5, hi: 22.5 };
// El riel de la tabla de indicadores: escala y banda son el 90 % central.
const track = {
  type: 'rail', locale: 'es', data: [row], value: 'v', domain: ['lo', 'hi'], band: ['lo', 'hi'],
  refs: [{ field: 'pa', label: 'Región del Biobío' }, { field: 'cl', label: 'Chile' }],
  valueLabel: 'Valor', bandLabel: '90 % central de este nivel', fallback: 'none', dotRadius: 4.75,
  title: 'Tasa de pobreza', width: 132, height: 15,
};
const v = (name, fb) => `var(${name}, ${fb})`;
// Dos pieles cuyos colores son todos variables de la página (solo cambian los respaldos).
const pageSkins = [
  { theme: { surface: v('--paper', '#fbf7f1') }, colors: { rail: v('--ground-2', '#eee4d4'), band: v('--ground-2', '#eee4d4'), ref: v('--ink-3', '#9d9284'), value: v('--azul', '#5a6fae') } },
  { when: 'html:not(.painted)', theme: { surface: v('--paper', '#ffffff') }, colors: { rail: v('--ground-2', '#eef2f7'), band: v('--ground-2', '#eef2f7'), ref: v('--ink-3', '#8496a8'), value: v('--azul', '#0b3f8c') } },
];
const litSkins = [{ palette: ['#6e86c8'] }, { when: 'html.classic', palette: ['#0b3f8c'], theme: { surface: '#ffffff' } }];

test('bare: sin <style>, accesorios a11y, grupos vacíos ni data-pa-*; la misma geometría; por defecto nada cambia', () => {
  assert.equal(plot({ ...track, bare: false }), plot(track));
  const full = plot(track), svg = plot({ ...track, bare: true });
  assert.match(full, /<style>/);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 132 15" width="132" height="15" aria-hidden="true" class="pa-chart" data-tip="/);
  for (const re of [/<style/, /<title/, /<desc/, /role=/, /pa-header/, /font-family/, /data-pa-/, /max-width/, /class="pa-m"/, /fill="transparent"/]) assert.doesNotMatch(svg, re, String(re));
  // Las mismas marcas y posiciones: el punto y las referencias (un color → un path).
  const cx = (s) => (s.match(/<circle cx="([\d.]+)"/) || [])[1];
  assert.equal(cx(svg), cx(full));
  assert.deepEqual([...svg.matchAll(/M([\d.]+) 1V14/g)].map((m) => m[1]), [...full.matchAll(/x1="([\d.]+)" x2="\1" y1="1"/g)].map((m) => m[1]));
  // El tooltip sube a la raíz: responde toda la caja.
  assert.match(svg, /data-tip="Tasa de pobreza\nValor: 12,3\n/);
  // Un texto de respaldo conserva su fuente solo cuando hay texto.
  assert.match(plot({ type: 'rail', data: [{ v: 3 }], value: 'v', bare: true }), /font-family=[^]*<text /);
});

test('bare: un color var() va una vez, en el style, con su respaldo', () => {
  const colors = { value: v('--azul', '#5a6fae') };
  const svg = plot({ ...track, bare: true, colors });
  assert.match(svg, /<circle [^>]*style="fill:var\(--azul, #5a6fae\)"/);
  assert.doesNotMatch(svg, /fill="#5a6fae"/);
  assert.match(plot({ ...track, colors }), /fill="#5a6fae" [^>]*style="fill:var\(--azul, #5a6fae\)"/);
});

test('bare + skins: variables de la página no necesitan maquinaria de pieles', () => {
  const svg = plot({ ...track, bare: true, skins: pageSkins });
  assert.doesNotMatch(svg, /<style|pa-skin|--pa-/);
  // Cada color una vez, con el respaldo de la primera piel; la página reasigna la variable.
  assert.match(svg, /style="stroke:var\(--paper, #fbf7f1\);fill:var\(--azul, #5a6fae\)"/);
  assert.doesNotMatch(svg, /#eef2f7|#0b3f8c|#8496a8/);
  assert.doesNotMatch(svg, /(fill|stroke)="#(eee4d4|9d9284|5a6fae|fbf7f1)"/);
  assert.ok(svg.length < 700, `rail of ${svg.length} B`);
  assert.equal(skinCSS({ ...track, skins: pageSkins }), '');
});

test('bare + skins: colores literales que cambian → variables con nombre por contenido; skinCSS() las da una vez por página', () => {
  const svg = plot({ ...track, bare: true, skins: litSkins });
  assert.match(svg, /class="pa-chart pa-skins"/);
  assert.match(svg.match(/<style>(.*?)<\/style>/)[1], /^\.pa-skins\{--pa-[a-z0-9]+:#6e86c8;?[^}]*\}html\.classic \.pa-skins\{[^}]*#0b3f8c/);
  assert.match(svg, /fill:var\(--pa-[a-z0-9]+, #6e86c8\)/);
  assert.doesNotMatch(noStyle(svg), /#0b3f8c|fill="#6e86c8"/);
  // { skinCSS: false }: sin <style>; mismos colores → mismos nombres; skinCSS() una vez por piel.
  const a = { ...track, bare: { skinCSS: false }, skins: litSkins };
  const b = { ...a, data: [{ ...row, v: 7 }], width: 318 };
  const sa = plot(a), sb = plot(b);
  assert.doesNotMatch(sa + sb, /<style/);
  const names = (s) => [...new Set(s.match(/--pa-[a-z0-9]+/g))].sort();
  assert.deepEqual(names(sa), names(sb));
  const css = skinCSS([a, b]);
  assert.equal(css, skinCSS(a));
  for (const n of names(sa)) assert.equal(css.split(n + ':').length - 1, 2, `${n} una vez por piel`);
  assert.ok(plot({ ...a, bare: true }).includes(`<style>${css}</style>`));
});

test('bare + skins: variables distintas por piel → una variable de piel de var(); var() en una y literal en otra es error', () => {
  const svg = plot({ type: 'rail', data: [row], value: 'v', min: 'lo', max: 'hi', bare: true, skins: [{ colors: { value: v('--azul', '#5a6fae') } }, { when: 'html.c', colors: { value: v('--accent', '#0b3f8c') } }] });
  assert.match(svg, /fill:var\(--pa-[a-z0-9]+, var\(--azul, #5a6fae\)\)/);
  assert.match(svg, /html\.c \.pa-skins\{--pa-[a-z0-9]+:var\(--accent, #0b3f8c\)\}/);
  assert.throws(() => plot({ ...track, bare: true, skins: [{ colors: { value: v('--azul', '#5a6fae') } }, { when: 'html.c', colors: { value: '#0b3f8c' } }] }),
    (e) => /piel 2/.test(e.message) && /bare/.test(e.hint));
});

test('bare: spark, facet y tabla', () => {
  const d = [{ r: 'A', x: 1, y: 2 }, { r: 'A', x: 2, y: 3 }, { r: 'B', x: 1, y: 1 }, { r: 'B', x: 2, y: 5 }];
  const sp = plot({ type: 'spark', data: d.slice(0, 2), x: 'x', y: 'y', width: 100, height: 24, bare: true });
  assert.doesNotMatch(sp, /<style|<title|class="pa-m"|y="0"/);
  assert.match(sp, /data-tip="1\n2"/);
  // Un facet de paneles bare conserva el style de color de cada marca.
  assert.match(plot({ type: 'line', data: d, x: 'x', y: 'y', facet: 'r', width: 400, height: 200, bare: true, palette: [v('--accent', '#123456')] }), /stroke:var\(--accent, #123456\)/);
  // El CSS propio del tipo se queda (tarjetas de la tabla); las reglas de interacción se van.
  const t = plot({ type: 'table', data: d, bare: true });
  assert.match(t, /<style>/);
  assert.doesNotMatch(t, /\.pa-m\{transition/);
});
