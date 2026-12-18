// Metadatos para LLM y buscadores (src/meta.js). Por omisión el SVG no crece (sólo
// el aria-label); con `meta: true` lleva <title> y JSON-LD; las páginas, siempre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot as plot0, toHTML, dashboard, describe, configure } from '../src/index.js';
import { readMeta } from '../src/meta.js';

const rows = [{ region: 'Biobío', sales: 1240.5, url: '/b/' }, { region: 'Ñuble', sales: 980 }];
const bar = { type: 'bar', data: rows, x: 'region', y: 'sales' };
// Estas pruebas miran el bloque dentro del SVG: lo piden con `meta: true`.
const plot = (s) => plot0(s.meta === undefined ? { ...s, meta: true } : s);

test('meta: by default the SVG does not grow; only the aria-label gets a name', () => {
  const d = plot0(bar);
  assert.doesNotMatch(d, /<title|<metadata/);
  assert.match(d, /aria-label="[^"]*barras[^"]*"/);
  const off = plot0({ ...bar, meta: false });
  assert.ok(d.length - off.length < 120, `${d.length} vs ${off.length}`);
});
// La página sin sus <script> (la biblioteca incrustada nombra <metadata> en su código).
const noScripts = (html) => html.replace(/<script\b[\s\S]*?<\/script>/g, '');
const metaText = (svg) => /<metadata class="pa-meta"[^>]*>([\s\S]*?)<\/metadata>/.exec(svg)[1];

test('meta: <title>, <desc> and JSON-LD come first, before the CSS and the geometry', () => {
  const svg = plot({ ...bar, title: 'Biobío lidera' });
  assert.match(svg, /^<svg [^>]*><title>Biobío lidera<\/title><desc id="[^"]+">[^<]+<\/desc><metadata class="pa-meta" data-type="application\/ld\+json">/);
  assert.ok(svg.indexOf('<metadata') < svg.indexOf('<style>'));
  const ld = readMeta(svg);
  assert.equal(ld['@context'], 'https://schema.org');
  assert.equal(ld['@type'], 'Dataset');
  assert.equal(ld.name, 'Biobío lidera');
  // In the SVG the JSON leaves the description to <desc>; readMeta() puts it back.
  assert.equal(JSON.parse(metaText(svg)).description, undefined);
  assert.equal(ld.description, describe({ ...bar, title: 'Biobío lidera' }));
  assert.deepEqual(ld.variableMeasured, ['sales']);
  // Only the fields the chart uses; numbers raw (1240.5, not "1.240,5").
  assert.equal(ld.distribution.encodingFormat, 'text/csv');
  assert.equal(ld.distribution.text, 'region,sales\nBiobío,1240.5\nÑuble,980');
  assert.equal(ld.distribution.contentSize, '2 rows');
});

test('meta: an untitled chart gets a generated name in <title> and aria-label', () => {
  const svg = plot(bar);
  const name = /<title>([^<]+)<\/title>/.exec(svg)[1];
  assert.match(name, /barras/);
  assert.match(svg, new RegExp(`^<svg [^>]*aria-label="${name}"`));
  assert.equal(readMeta(svg).name, name);
  // ariaLabel wins in both.
  assert.match(plot({ ...bar, ariaLabel: 'Ventas' }), /aria-label="Ventas"[^>]*><title>Ventas<\/title>/);
});

test('meta: false leaves the SVG as before; rows and title limit it', () => {
  assert.match(plot({ ...bar, meta: false }), /aria-label="bar"/);
  const many = Array.from({ length: 500 }, (_, i) => ({ k: 'k' + i, v: i }));
  const ld = readMeta(plot({ type: 'bar', data: many, x: 'k', y: 'v' }));
  assert.equal(ld.distribution.text.split('\n').length, 51);
  assert.equal(ld.distribution.contentSize, '500 rows; the first 50 are included');
  const one = readMeta(plot({ type: 'bar', data: many, x: 'k', y: 'v', meta: { rows: 3 } }));
  assert.equal(one.distribution.text, 'k,v\nk0,0\nk1,1\nk2,2');
  const none = readMeta(plot({ type: 'bar', data: many, x: 'k', y: 'v', meta: { rows: 0 } }));
  assert.equal(none.distribution, undefined);
  assert.equal(none.size, '500 rows');
  assert.doesNotMatch(plot({ ...bar, meta: { title: false } }), /<title/);
  // Long cells are cut and the CSV has a ceiling in characters.
  const wide = Array.from({ length: 100 }, (_, i) => ({ k: 'x'.repeat(400) + i, v: i }));
  const w = readMeta(plot({ type: 'bar', data: wide, x: 'k', y: 'v', meta: { rows: 1000 } }));
  assert.ok(w.distribution.text.length <= 4000);
  assert.match(w.distribution.contentSize, /^100 rows; the first \d+ are included$/);
});

test('meta: bare stays bare; cells (spark, rail) stay lean; configure({ meta: false }) turns it off', () => {
  const b = plot({ type: 'spark', data: rows, x: 'region', y: 'sales', bare: true });
  assert.doesNotMatch(b, /<title|<metadata|<desc/);
  const s = plot({ type: 'spark', data: rows, x: 'region', y: 'sales' });
  assert.doesNotMatch(s, /<title/); // sin tooltip nativo en una celda
  assert.equal(readMeta(s).distribution, undefined);
  const r = plot({ type: 'rail', value: 5, min: 0, max: 10 });
  assert.doesNotMatch(r, /<title/);
  configure({ meta: false });
  try { assert.doesNotMatch(plot0(bar), /<title|<metadata/); } finally { configure(null); }
  assert.match(plot(bar), /<metadata/);
});

test('meta: hostile data cannot close the metadata, a script or a CDATA section', () => {
  const evil = '</metadata><script>alert(1)</script>]]><!-- & "q"  ';
  const svg = plot({ type: 'bar', data: [{ r: evil, v: 1 }, { r: 'b', v: 2 }], x: 'r', y: 'v', title: evil });
  const raw = metaText(svg);
  assert.ok(!/[<>&]/.test(raw), raw);
  assert.doesNotMatch(svg, /<script>alert/);
  assert.doesNotMatch(svg, /\]\]>/);
  const ld = JSON.parse(raw);
  assert.equal(ld.name, evil);
  assert.ok(ld.distribution.text.includes('"</metadata><script>alert(1)</script>]]><!-- & ""q""  "'));
  // The <title> is XML-escaped.
  assert.match(svg, /<title>&lt;\/metadata&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;\]\]&gt;&lt;!-- &amp; &quot;q&quot;/);
  // Link columns and script URLs never travel in the data.
  const linked = readMeta(plot({ ...bar, data: rows.map((x) => ({ ...x, url: 'javascript:alert(1)' })), href: 'url' }));
  assert.doesNotMatch(JSON.stringify(linked), /javascript:|url/);
  const inferred = readMeta(plot({ data: [{ a: 'x', b: 'javascript:alert(1)', c: 1 }, { a: 'y', b: 'ok', c: 2 }] }));
  assert.doesNotMatch(JSON.stringify(inferred), /javascript:/);
});

test('meta: dates and missing values are raw ISO and empty cells', () => {
  const ld = readMeta(plot({ type: 'line', data: [{ d: new Date(Date.UTC(2024, 0, 1)), v: 1 }, { d: new Date(Date.UTC(2024, 1, 1)), v: null }, { d: new Date(Date.UTC(2024, 2, 1)), v: 3 }], x: 'd', y: 'v' }));
  assert.equal(ld.distribution.text, 'd,v\n2024-01-01,1\n2024-02-01,\n2024-03-01,3');
});

test('meta: maps carry their values, not their geometry', () => {
  const data = [{ region: 'Biobío', v: 10 }, { region: 'Ñuble', v: 7 }, { region: 'Maule', v: 4 }];
  const svg = plot({ type: 'choropleth', geo: 'chile', data, key: 'region', value: 'v' });
  const raw = metaText(svg);
  assert.ok(raw.length < 600, String(raw.length));
  assert.ok(raw.length < svg.length * 0.05);
  assert.match(readMeta(svg).distribution.text, /^region,v\nBiobío,10/);
});

test('meta: facets and skins get one block on the outer SVG', () => {
  const f = plot({ ...bar, data: [...rows.map((r) => ({ ...r, g: 'A' })), ...rows.map((r) => ({ ...r, g: 'B' }))], facet: 'g' });
  assert.equal((f.match(/<metadata/g) || []).length, 1);
  assert.equal((f.match(/<title>/g) || []).length, 1);
  const sk = plot({ ...bar, skins: [{ palette: ['#3a47b8'] }, { when: 'html.b', palette: ['#0b3f8c'] }] });
  assert.equal((sk.match(/<metadata/g) || []).length, 1);
});

test('toHTML: <title>, meta description and JSON-LD in <head>; a hidden caption per chart', () => {
  const html = toHTML([{ ...bar, title: 'Uno' }, { type: 'line', data: [{ m: '2024-01', v: 1 }, { m: '2024-02', v: 2 }], x: 'm', y: 'v' }]);
  assert.match(html, /<title>Uno<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]+barras[^"]+">/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.equal(ld['@graph'].length, 2);
  assert.equal(ld['@graph'][0].distribution.text, 'region,sales\nBiobío,1240.5\nÑuble,980');
  // The SVGs leave their copy to the <head>.
  assert.doesNotMatch(noScripts(html), /<metadata/);
  assert.equal((html.match(/<figcaption class="pa-sr">/g) || []).length, 2);
  // The title argument still wins.
  assert.match(toHTML(bar, { title: 'Informe' }), /<title>Informe<\/title>/);
  // Hostile data stays inside its <script>.
  const evil = toHTML({ type: 'bar', data: [{ r: '</script><script>alert(1)</script>', v: 1 }, { r: 'b', v: 2 }], x: 'r', y: 'v' });
  const j = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(evil)[1];
  assert.ok(!/[<>]/.test(j));
  assert.doesNotMatch(noScripts(evil), /<script>alert/);
});

test('dashboard: one JSON-LD in <head>, shared rows once', () => {
  const html = dashboard({ title: 'Ventas', subtitle: 'Por región', data: [{ r: 'a', v: 1 }, { r: 'b', v: 2 }], charts: [{ type: 'bar', x: 'r', y: 'v' }, { type: 'donut', label: 'r', value: 'v' }] });
  assert.match(html, /<title>Ventas<\/title>\n<meta name="description" content="Por región">/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.equal(ld['@graph'].length, 3);
  assert.equal(ld['@graph'].filter((d) => d.distribution).length, 1);
  assert.doesNotMatch(noScripts(html), /<metadata/);
});

const ids = (svg) => [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
// ── Ids internos: por contenido, estables, con idPrefix ─────────────────────
const series = (k) => Array.from({ length: 12 }, (_, i) => ({ year: 2013 + i, v: Math.sin(i + k) * 10 + 20 }));
const untitled = (k, extra = {}) => ({ type: 'line', data: series(k), x: 'year', y: 'v', width: 902, height: 176, yDomain: [0, 40], ...extra });

test('ids: two untitled 902×176 line charts with other data share no id (clip, aria)', () => {
  const a = plot0(untitled(0)), b = plot0(untitled(1));
  assert.match(a, /<clipPath id="pa-clip-[a-z0-9]+"/);
  for (const id of ids(a)) assert.ok(!ids(b).includes(id), id);
  // Same drawing → same ids: stable across builds.
  assert.equal(plot0(untitled(0)), a);
  // An option that does not change the drawing does not change the ids.
  assert.equal(plot0(untitled(0, { bare: false, yFormat: undefined })), a);
});

test('ids: small untitled charts with the same description get their own -d', () => {
  const spark = (k) => plot0({ type: 'bar', data: [{ a: 'x', v: k }, { a: 'y', v: 2 }], x: 'a', y: 'v', width: 300, height: 160 });
  const t = (s) => /aria-describedby="([^"]+)"/.exec(s)[1];
  assert.notEqual(t(spark(1)), t(spark(3)));
});

test('ids: skins and CSS-variable colors keep the ids of the plain drawing', () => {
  const spec = untitled(0, { dashedFrom: 2020, dashedLabel: 'Proj.', type: 'area' });
  const plain = ids(plot0(spec));
  const skinned = plot0({ ...spec, skins: [{}, { when: 'html.x', palette: ['#0b3f8c'] }] });
  assert.deepEqual(ids(skinned), plain);
  const vars = plot0({ ...spec, colors: { v: 'var(--accent, #3a47b8)' } });
  assert.deepEqual(ids(vars), plain);
});

test('ids: idPrefix names every internal id (clip, gradient, hatch, ramp, marker, pattern, gantt)', () => {
  const pre = (s) => ids(s).every((id) => id.startsWith('blk-'));
  assert.ok(pre(plot0(untitled(0, { idPrefix: 'blk', dashedFrom: 2020, dashedLabel: 'P' }))));
  assert.match(plot0(untitled(0, { idPrefix: 'blk' })), /id="blk-clip"/);
  assert.match(plot0({ ...untitled(0, { idPrefix: 'blk' }), yDomain: undefined }), /id="blk-grad"/);
  const hm = plot0({ type: 'heatmap', data: [{ x: 'a', y: 'p', v: 1 }, { x: 'b', y: 'p', v: null }, { x: 'a', y: 'q', v: 3 }], x: 'x', y: 'y', value: 'v', missing: 'hatch', idPrefix: 'blk' });
  assert.ok(pre(hm), ids(hm).join());
  assert.match(hm, /id="blk-ramp"/);
  assert.match(hm, /id="blk-hm-nd"/);
  const bar = plot0({ type: 'bar', data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }], x: 'a', y: 'v', dashed: 'y', dashedLabel: 'P', idPrefix: 'blk' });
  assert.ok(pre(bar), ids(bar).join());
  const flow = plot0({ type: 'flowchart', data: [{ from: 'A', to: 'B' }], idPrefix: 'blk' });
  assert.match(flow, /<marker id="blk-arrow"/);
  const gantt = plot0({ type: 'gantt', data: [{ task: 'a', start: '2024-01-01', end: '2024-01-10', progress: 0.5 }, { task: 'b', start: '2024-01-11', end: '2024-01-20', dependsOn: 'a' }], idPrefix: 'blk' });
  assert.ok(pre(gantt), ids(gantt).join());
  // Without idPrefix no id keeps the placeholder.
  for (const s of [plot0(untitled(0)), plot0({ type: 'gantt', data: [{ task: 'a', start: '2024-01-01', end: '2024-01-10', progress: 0.5 }] })]) assert.doesNotMatch(s, //);
});

test('ids: facet panels resolve their own ids', () => {
  const data = [...series(0).map((r) => ({ ...r, g: 'A' })), ...series(2).map((r) => ({ ...r, g: 'B' }))];
  const svg = plot0({ type: 'line', data, x: 'year', y: 'v', facet: 'g', yDomain: [0, 40] });
  const clips = ids(svg).filter((id) => id.startsWith('pa-clip-'));
  assert.equal(clips.length, 2);
  assert.notEqual(clips[0], clips[1]);
  assert.doesNotMatch(svg, //);
});

test('ariaLabel nombra cualquier gráfico en aria-label (y en <title> con meta) sin dibujar un título', () => {
  const base = { type: 'choropleth', geo: { paths: { a: 'M0,0L9,0L9,9Z', b: 'M10,0L19,0L19,9Z' } }, data: [{ id: 'a', v: 1 }, { id: 'b', v: 2 }], key: 'id', value: 'v', labels: false, locale: 'en' };
  const svg = plot({ ...base, ariaLabel: 'Map of Chile' });
  assert.match(svg, /^<svg [^>]*aria-label="Map of Chile"/);
  assert.doesNotMatch(svg, /<text[^>]*>Map of Chile</);
  assert.match(plot({ ...base, ariaLabel: 'Map of Chile', meta: true }), /<title>Map of Chile<\/title>/);
  const off = plot({ ...base, meta: false });
  assert.match(off, /^<svg [^>]*aria-label="choropleth"/);
  assert.doesNotMatch(off, /<title/);
  const bar = plot({ type: 'bar', data: [{ x: 'a', y: 1 }], x: 'x', y: 'y', title: 'Drawn title', ariaLabel: 'Spoken name' });
  assert.match(bar, /^<svg [^>]*aria-label="Spoken name"/);
  assert.match(bar, />Drawn title<\/text>/);
});

test('describe(): las entidades se decodifican una sola vez (&amp;lt; no vuelve a ser <)', () => {
  const d = describe({ type: 'bar', data: [{ c: 'A &lt; B', v: 3 }, { c: 'C', v: 1 }], x: 'c', y: 'v' });
  assert.match(d, /A &lt; B/);
  assert.doesNotMatch(d, /A < B/);
});
