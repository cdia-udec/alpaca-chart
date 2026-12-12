// type: "rail": una fila de una distribución en una celda de tabla (riel, banda, mediana,
// referencias, el punto; clip/domain con chevrones; tooltip.omit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, schema } from '../src/index.js';
import { plot as corePlot } from '../src/core.js';
import { plot as railOnly } from '../src/types/rail.js';
import { texts, tips } from './helpers.js';

const circles = (svg) => [...svg.matchAll(/<circle [^>]*>/g)].map((m) => m[0]);
const chevrons = (svg) => [...svg.matchAll(/<path d="M[^"]*Z"/g)].map((m) => m[0]);
const xsOf = (path) => [...path.matchAll(/([\d.]+),[\d.]+/g)].map((m) => +m[1]);
const radius = (svg) => +/<circle [^>]*r="([\d.]+)"/.exec(svg)[1];

const row = { chile: 11.6, lo: 7.1, hi: 15.9, q1: 9.2, q3: 10.8, med: 9.9, reg: 10.5, loName: 'Colchane', hiName: 'Vitacura' };
const base = { type: 'rail', data: [row], value: 'chile', min: 'lo', max: 'hi', band: ['q1', 'q3'], median: 'med', locale: 'en' };

test('rail: 160 × 18 por defecto, con riel, banda, mediana, refs y el punto; un solo tooltip y nada de texto', () => {
  const svg = plot({ ...base, refs: [{ field: 'reg', label: 'Biobío' }, { value: 12, label: 'Target' }], valueLabel: 'Chile' });
  assert.match(svg, /^<svg[^>]* width="160" height="18"/);
  assert.match(svg, /data-pa-type="rail"/);
  assert.equal(circles(svg).length, 1);
  assert.equal((svg.match(/<rect [^>]*height="8"/g) || []).length, 1, 'una banda');
  assert.equal((svg.match(/<line /g) || []).length, 4, 'riel + mediana + dos refs');
  assert.deepEqual(tips(svg), ['Chile: 11.6\nRange: 7.1–15.9\nMiddle half: 9.2–10.8\nMedian: 9.9\nBiobío: 10.5\nTarget: 12']);
  assert.deepEqual(texts(svg), []);
  // Extremos nombrados desde campos; toda etiqueta puede ser texto o campo.
  assert.equal(tips(plot({ ...base, minLabel: 'loName', maxLabel: 'hiName', valueLabel: 'Chile', bandLabel: 'Quartiles', medianLabel: 'Median commune' }))[0],
    'Chile: 11.6\nColchane: 7.1\nVitacura: 15.9\nQuartiles: 9.2–10.8\nMedian commune: 9.9');
});

test('rail: cabe en 130 y 330 px; las marcas caben en cualquier alto y crecen con él (hasta 1,5×)', () => {
  for (const width of [130, 330]) {
    const svg = plot({ ...base, width });
    assert.match(svg, new RegExp(`width="${width}" height="18"`));
    const cx = +/<circle cx="([\d.]+)"/.exec(svg)[1];
    assert.ok(cx > 5 && cx < width - 5, `${width}: ${cx}`);
  }
  const r12 = radius(plot({ ...base, height: 12 }));
  assert.ok(r12 <= 4.5 && r12 >= 2, String(r12));
  assert.deepEqual([18, 24, 40].map((height) => radius(plot({ ...base, height }))), [4.5, 6, 6.75]);
});

test('rail: clip mantiene la escala min–max y dibuja un valor pasado como chevrón hacia ese lado', () => {
  const past = { ...base, data: [{ ...row, chile: 24.4 }] };
  // Sin clip la escala se estira hasta el valor.
  assert.deepEqual([circles(plot(past)).length, chevrons(plot(past)).length], [1, 0]);
  const clipped = plot({ ...past, clip: true });
  assert.equal(circles(clipped).length, 0);
  const xs = xsOf(chevrons(clipped)[0]);
  assert.ok(Math.max(...xs) > 150 && xs[0] === Math.max(...xs), 'apunta a la derecha');
  assert.match(tips(clipped)[0], /^Chile: 24\.4 \(beyond the scale\)/);
  const rail = /<line x1="([\d.]+)" x2="([\d.]+)"/.exec(clipped);
  assert.ok(+rail[1] <= 7 && +rail[2] >= 153, 'la escala no se estiró');
  const lx = xsOf(chevrons(plot({ ...base, data: [{ ...row, chile: 2 }], clip: true }))[0]);
  assert.ok(lx[0] === Math.min(...lx) && lx[0] < 8, 'apunta a la izquierda');
});

test('rail: domain desde campos (p5–p95) recorta como clip; refs pasadas son chevrones abiertos', () => {
  const data = [{ v: 33.3, p5: 35.2, p95: 43.4, reg: 38.6, cl: 38.1, far: 50 }];
  const svg = plot({ type: 'rail', data, value: 'v', domain: ['p5', 'p95'], refs: [{ field: 'reg', label: 'Biobío' }, { field: 'cl', label: 'Chile' }, { field: 'far', label: 'Far' }], domainLabel: 'Communes p5–p95', locale: 'en', format: (x) => x.toFixed(1) });
  assert.deepEqual([circles(svg).length, chevrons(svg).length], [0, 1]);
  assert.match(svg, /<path d="M[^"]*" fill="none"/);
  assert.match(svg, /<line x1="6" x2="154"/, 'sin min/max el riel cubre el domain');
  assert.equal(tips(svg)[0], 'V: 33.3 (beyond the scale)\nBiobío: 38.6\nChile: 38.1\nFar: 50.0 (beyond the scale)\nCommunes p5–p95: 35.2–43.4');
  assert.equal(circles(plot({ type: 'rail', value: 40, domain: [35, 45] })).length, 1);
});

test('rail: sin rango imprime la cifra (o nada con fallback: none), nunca un punto solo', () => {
  const svg = plot({ type: 'rail', data: [{ v: 4.2, cl: 5 }], value: 'v', refs: ['cl'], format: (x) => `${x} %` });
  assert.equal(circles(svg).length, 0);
  assert.deepEqual(texts(svg), ['4.2 %']);
  const none = plot({ type: 'rail', data: [{ v: 4.2 }], value: 'v', fallback: 'none' });
  assert.deepEqual([circles(none).length, texts(none).length], [0, 0]);
  assert.equal(circles(plot({ type: 'rail', value: 3, min: 1 })).length, 0, 'un extremo solo no es rango');
  // Números sin data, format como función en el tooltip.
  assert.equal(tips(plot({ type: 'rail', value: 0.5, min: 0, max: 1, median: 0.4, format: (v) => `${Math.round(v * 100)} pct`, valueLabel: 'Here' }))[0], 'Here: 50 pct\nRango: 0 pct–100 pct\nMediana: 40 pct');
});

test('rail: colores por parte, variables CSS y pieles', () => {
  const svg = plot({ ...base, color: 'var(--azul, #0b3f8c)', colors: { rail: 'var(--ground-2, #e3e9f1)', band: '#dbe6f6' }, refs: [{ field: 'reg', color: 'var(--ink-3, #8496a8)' }] });
  for (const c of ['var(--azul, #0b3f8c)', 'var(--ground-2, #e3e9f1)', 'var(--ink-3, #8496a8)']) assert.ok(svg.includes(c), c);
  const skinned = plot({ ...base, skins: [{ theme: { categorical: ['#5a6fae'] } }, { when: 'html.classic', theme: { categorical: ['#0b3f8c'] } }] });
  assert.match(skinned, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#0b3f8c/i);
  assert.equal(circles(skinned).length, 1);
});

// El riel de la tabla de indicadores (escala y banda: el 90 % central).
const prow = { v: 12.3, pa: 10.1, cl: 14.2, lo: 5.5, hi: 22.5 };
const track = {
  type: 'rail', locale: 'es', data: [prow], value: 'v', domain: ['lo', 'hi'], band: ['lo', 'hi'],
  refs: [{ field: 'pa', label: 'Región del Biobío' }, { field: 'cl', label: 'Chile' }],
  valueLabel: 'Valor', bandLabel: 'Escala', fallback: 'none', dotRadius: 4.75, title: 'Tasa de pobreza', width: 132, height: 15,
};
const tipOf = (svg) => (svg.match(/data-tip="([^"]*)"/) || [])[1];

test('rail: railWidth, colors.bandStroke (adentro de la banda) y halo: false', () => {
  const plain = plot(track), svg = plot({ ...track, railWidth: 3, colors: { bandStroke: '#334455' }, halo: false });
  assert.match(svg, /<line [^>]*stroke-width="3"/);
  const rect = (s) => s.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/).slice(1).map(Number);
  const [x, y, w, h] = rect(svg), [x0, y0, w0, h0] = rect(plain);
  assert.deepEqual([x - x0, y - y0, w0 - w, h0 - h], [0.5, 0.5, 1, 1]);
  assert.match(svg, /<rect [^>]*stroke="#334455" stroke-width="1"/);
  assert.match(svg, /<circle [^>]*fill="[^"]+"\/>/);
  assert.match(plain, /<circle [^>]*stroke="#F4F8F7" stroke-width="1.5"/);
  assert.match(plot({ ...track, data: [{ ...prow, v: 40 }], halo: false }), /<path d="M[^"]+Z" fill="[^"]+"\/>/);
});

test('rail: outsideLabel dice cómo cae un valor fuera de la escala (por defecto, en el idioma)', () => {
  const svg = plot({ ...track, data: [{ ...prow, v: 40 }], outsideLabel: 'más allá de la comuna más alta' });
  assert.match(svg, /Valor: 40 \(más allá de la comuna más alta\)/);
  assert.doesNotMatch(svg, /fuera de la escala/);
  assert.match(plot({ ...track, locale: 'en', data: [{ ...prow, v: 40 }] }), /beyond the scale/);
});

test('tooltip.omit quita una línea por nombre (no por prefijo; RegExp desde JS) y conserva el resto', () => {
  const all = tipOf(plot(track)).split('\n');
  assert.ok(all.some((l) => l.startsWith('Escala:')));
  assert.deepEqual(tipOf(plot({ ...track, tooltip: { omit: ['Escala'] } })).split('\n'), all.filter((l) => !l.startsWith('Escala:')));
  assert.ok(tipOf(plot({ ...track, refs: [{ field: 'cl', label: 'Chilean' }], tooltip: { omit: ['Chile'] } })).includes('Chilean: 14,2'));
  assert.doesNotMatch(tipOf(plot({ ...track, tooltip: { omit: [/^Región/] } })), /Región/);
  assert.equal(tipOf(plot({ ...track, data: [{ ...prow, note: 'Nota' }], tooltip: { omit: ['Escala'], text: 'note' } })).split('\n').at(-1), 'Nota');
  // Sin título, la primera línea de datos encabeza el tooltip (el anfitrión la lee como título).
  const { title, ...noTitle } = track;
  assert.equal(tipOf(plot({ ...noTitle, bare: true })).split('\n')[0], 'Valor: 12,3');
});

test('rail: registrado en la entrada completa, core y la suya; alias, schema y lint', () => {
  for (const p of [plot, corePlot, railOnly]) assert.match(p({ type: 'rail', value: 1, min: 0, max: 2 }), /data-pa-type="rail"/);
  assert.equal(plot({ type: 'riel', value: 1, min: 0, max: 2 }), plot({ type: 'rail', value: 1, min: 0, max: 2 }));
  assert.ok(schema.properties.type.enum.includes('rail'));
  for (const k of ['min', 'max', 'median', 'refs', 'domain', 'clip', 'fallback', 'valueLabel', 'minLabel', 'maxLabel', 'domainLabel']) assert.ok(schema.properties[k], k);
  const ok = lint({ type: 'rail', value: 5, min: 0, max: 4, clip: true, refs: [{ value: 3, label: 'x' }] });
  assert.deepEqual([ok.errors, ok.warnings], [[], []]);
  const bad = lint({ type: 'rail', data: [{ a: 1 }, { a: 2 }], value: 'a', min: 'nope', max: 3, refs: [{ label: 'q' }], fallback: 'dot', domain: [1] });
  const codes = [...bad.errors, ...bad.warnings].map((e) => e.code);
  for (const c of ['field', 'rail-refs', 'enum-fallback', 'rail-domain', 'rail-rows']) assert.ok(codes.includes(c), `${c}: ${codes}`);
  assert.ok(lint({ type: 'rail', value: 5 }).suggestions.some((s) => s.code === 'rail-no-range'));
  assert.equal(safePlot({ type: 'rail', value: 5, min: 0, max: 9 }).ok, true);
  // Las opciones de bare y del riel son conocidas, y no se piden título ni fuente.
  const r = lint({ ...track, title: undefined, bare: { skinCSS: false }, halo: false, railWidth: 3, outsideLabel: 'x', colors: { bandStroke: '#333' }, tooltip: { omit: ['Escala'] } });
  const all = [...r.errors, ...r.warnings, ...r.suggestions].map((x) => x.code);
  assert.ok(!all.some((c) => ['unknown-option', 'title', 'source'].includes(c)), all.join());
});
