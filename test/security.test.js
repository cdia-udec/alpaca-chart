// Seguridad: el texto del autor y los datos nunca se vuelven marcado ni código, las URLs se
// filtran, las claves de prototipo no contaminan nada y los tamaños absurdos terminan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, dashboard, toHTML, configure, toRows, themeFor, registerTheme } from '../src/index.js';
import { truncate, measure } from '../src/text.js';
import { el, json, jsonAttr, esc } from '../src/svg.js';
import { embedTiles } from '../src/charts/pointmap.js';

const rows = [{ region: 'Biobío', sales: 1240 }, { region: 'Ñuble', sales: 830 }];
const bar = { type: 'bar', data: rows, x: 'region', y: 'sales' };
const X = '"><img src=x onerror=alert(1)></style><script>alert(2)</script>';
// El código de la biblioteca embebido en la página trae sus propias etiquetas: solo se mira el resto.
const sinBundle = (html) => html.replace(/<script>[\s\S]*?<\/script>/g, '');

// ── Escape del texto ────────────────────────────────────────────────────────

test('el texto del usuario se escapa en el SVG (categorías, título, rótulos de punto)', () => {
  const svg = plot({ data: [{ k: '<script>alert(1)</script>', v: 1 }, { k: 'b & c', v: 2 }], title: 'A < B' });
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('b &amp; c'));
  const sc = plot({ type: 'scatter', data: [{ x: 1, y: 2, n: 'A & "B" <c>' }, { x: 2, y: 1, n: 'd' }], x: 'x', y: 'y', label: 'n' });
  assert.ok(sc.includes('A &amp; &quot;B&quot; &lt;c&gt;'));
});

test('páginas y tableros: los textos hostiles quedan inertes', () => {
  const html = toHTML({ type: 'bar', data: [{ region: X, sales: 1 }, { region: 'b', sales: 2 }], x: 'region', y: 'sales', title: X, subtitle: X, source: X, font: X, theme: { font: { family: X, import: 'https://fonts.googleapis.com/' + X }, surface: X } }, { title: X, lang: X });
  assert.ok(!/<img src=x|<script>alert/.test(sinBundle(html)));
  assert.ok(!/<link[^>]*evil/.test(html));
  const dash = dashboard({ title: X, subtitle: X, source: X, font: X, theme: { surface: X, ink: X, font: { family: X } }, data: [{ r: X, v: 1, y: 1 }, { r: 'b', v: 2, y: 2 }], kpis: [{ label: X, field: 'v', period: X }, { label: X, value: 1, delta: 0.2, period: X }], charts: [{ type: 'bar', x: 'r', y: 'v', title: X }], filters: [{ field: 'r', label: X, all: X }] });
  assert.ok(!/<img src=x|<script>alert/.test(sinBundle(dash)));
  // Los datos incrustados no cierran su <script> ni abren un comentario.
  const j = toHTML({ type: 'bar', data: [{ region: '</script><!-- ', sales: 1 }, { region: 'b', sales: 2 }], x: 'region', y: 'sales' }).match(/id="pa-data">([\s\S]*?)<\/script>/);
  if (j) assert.ok(!j[1].includes('<'));
});

test('toHTML: las comillas del font-family quedan sin escapar en <style>, y una fuente no lo cierra', () => {
  const h = toHTML({ ...bar, font: "'Foo Bar', serif" });
  const css = h.match(/body\{[^}]*\}/)[0];
  assert.ok(!css.includes('&#39;') && css.includes("font-family:'Foo Bar'"));
  assert.ok(!toHTML({ ...bar, font: '</style><script>alert(1)</script>' }).includes('</style><script>alert(1)'));
});

test('skins.when debe ser un selector CSS; los colores de clase de colorScale se validan', () => {
  const r = safePlot({ ...bar, skins: [{}, { when: 'html.dark}</style><script>alert(1)</script><style>', palette: ['#111111', '#222222'] }] });
  assert.equal(r.ok, false);
  assert.ok(!String(r.svg).includes('<script'));
  assert.ok(plot({ ...bar, skins: [{}, { when: '[data-theme="dark"] .x', palette: ['#111111', '#222222'] }] }).includes('[data-theme="dark"] .x'));
  const data = [{ region: 'Biobío', v: 1, w: 2 }, { region: 'Ñuble', v: 3, w: 4 }];
  const c = safePlot({ type: 'choropleth', data, key: 'region', value: 'v', views: [{ id: 'a', value: 'v' }, { id: 'b', value: 'w', colorScale: { colors: ['#fff', 'x</style><script>alert(1)</script>'], breaks: [1.5] } }] });
  assert.equal(c.ok, false);
  assert.ok(!String(c.svg).includes('<script'));
});

test('hojas de estilo de fuentes solo de servicios de fuentes, salvo que el código permita el host', () => {
  assert.equal(themeFor({ ...bar, theme: { font: { family: 'X', import: 'https://evil.example/x.css' } } }).font.import, undefined);
  assert.match(themeFor({ font: 'Poppins' }).font.import, /fonts\.googleapis\.com/);
  registerTheme('sec-acme', { font: { family: 'Acme', import: 'https://cdn.acme.example/f.css' } });
  assert.equal(themeFor({ theme: 'sec-acme' }).font.import, 'https://cdn.acme.example/f.css');
  configure({ fontHosts: ['fonts.acme.example'] });
  try {
    assert.equal(themeFor({ theme: { font: { import: 'https://fonts.acme.example/a.css' } } }).font.import, 'https://fonts.acme.example/a.css');
  } finally { configure(null); }
  assert.equal(themeFor({ theme: { font: { family: 'x;background:url(https://e/b)' } } }).font.family.includes(';'), false);
});

test('un color nunca apunta fuera del documento: url(https://…) no llega a fill ni a stroke', () => {
  for (const u of ['url(https://evil.example/x)', 'url( "//evil.example/x")', 'u\\72l(https://evil.example/x)']) {
    for (const s of [{ ...bar, labelColor: u }, { ...bar, colors: u }, { type: 'network', data: [{ a: 'x', b: 'y' }], from: 'a', to: 'b', edgeColor: u }]) {
      const r = safePlot(s);
      assert.ok(r.svg && !/(fill|stroke)="[^"]*evil/.test(r.svg), u);
    }
  }
  assert.equal(el('rect', { fill: 'url(https://evil.example/x)', stroke: 'u\\72l(//e)' }), '<rect fill="currentColor" stroke="currentColor"/>');
  assert.equal(el('rect', { fill: 'url(#g)' }), '<rect fill="url(#g)"/>');
});

// ── JSON en atributos (data-cross, data-drill, data-near) ───────────────────
// Comillas simples, sin &quot;, y < > & ' escapados como \u00XX dentro de las cadenas.

const NASTY = [
  `'><script>alert(1)</script>`,
  `"' onmouseover='alert(1)`,
  'a & b &amp; c &#39; d',
  '</svg><img src=x onerror=alert(1)>',
  'línea\nnueva\ttab   \u0000 ￾￿',
  'suelto \uD800 y \uDC00 · par 😀',
  '\\u0027 ya escapado',
];
// Lo que haría el navegador: tomar el valor entre comillas simples y decodificar entidades.
const decode = (s) => s.replace(/&(#\d+|#x[\da-f]+|quot|amp|lt|gt|apos);/gi, (m, e) => {
  const named = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" }[e.toLowerCase()];
  if (named) return named;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1));
});
const valueOf = (attr, name) => {
  const m = new RegExp(` ${name}='([^']*)'`).exec(attr);
  assert.ok(m, `falta ${name}`);
  return JSON.parse(decode(m[1]));
};

test('jsonAttr y json() en el(): ida y vuelta exacta con cadenas maliciosas', () => {
  for (const s of NASTY) {
    const obj = { s, list: [s, 1, null, true], [s]: s };
    const a = jsonAttr('data-x', obj);
    assert.doesNotMatch(a.slice(9, -1), /[<>&'￾￿]/, a);
    // XML válido: sin controles ni sustitutos sueltos.
    assert.doesNotMatch(a, /[\x00-\x08\x0B\x0C\x0E-\x1F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    assert.deepEqual(valueOf(a, 'data-x'), obj);
  }
  // Sin nada que escapar, el JSON sale tal cual.
  assert.equal(jsonAttr('data-x', ['Agro', 'Fruta fresca']), ` data-x='["Agro","Fruta fresca"]'`);
  const g = el('g', { 'data-drill': json(NASTY), class: 'k' });
  assert.ok(g.startsWith(`<g data-drill='`));
  assert.deepEqual(valueOf(g, 'data-drill'), NASTY);
});

test('data-drill y data-cross sobreviven a nombres maliciosos', () => {
  const data = NASTY.flatMap((s, i) => [{ a: s, b: 'h' + i, v: 10 + i }, { a: s, b: s + '2', v: 5 }]);
  const tm = plot({ type: 'treemap', data, path: ['a', 'b'], value: 'v' });
  const drills = [...tm.matchAll(/data-drill='([^']*)'/g)].map((m) => JSON.parse(decode(m[1]))[0]);
  for (const s of NASTY) assert.ok(drills.includes(s.replace(/[\x00￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')) || drills.includes(s), s);
  const sb = plot({ type: 'sunburst', data, path: ['a', 'b'], value: 'v' });
  assert.ok(/data-drill='/.test(sb) && !/data-drill="/.test(sb));
  const lines = plot({ type: 'line', data: NASTY.flatMap((s) => [2020, 2021, 2022].map((x, i) => ({ x, y: i + s.length, s }))), x: 'x', y: 'y', series: 's' });
  const m = /data-cross='([^']*)'/.exec(lines);
  assert.ok(m, 'falta data-cross');
  assert.doesNotMatch(m[1], /[<>&']/);
  assert.ok(JSON.stringify(JSON.parse(decode(m[1]))).includes('script'));
});

// ── Prototipos ──────────────────────────────────────────────────────────────

test('los nombres de prototipo no son paletas, rampas, filtros, tipos ni temas', () => {
  for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.ok(plot({ ...bar, palette: k }).startsWith('<svg'));
    assert.ok(plot({ ...bar, theme: { categorical: k, sequential: k, diverging: k } }).startsWith('<svg'));
    assert.equal(safePlot({ type: k, data: rows }).ok, false);
  }
  assert.ok(plot({ ...bar, theme: 'constructor' }));
  assert.ok(plot({ ...bar, theme: JSON.parse('{"extends":"__proto__","__proto__":{"polluted":1}}') }));
  const d = dashboard({ data: [{ a: 'x', v: 1 }, { a: 'y', v: 2 }], charts: [{ type: 'bar', x: 'a', y: 'v' }], filters: ['constructor', 'toString'] });
  assert.ok(!d.includes('data-f="0"'));
  // Ni las filas (encabezado __proto__) ni configure() contaminan Object.prototype.
  const r = toRows([['__proto__', 'v'], [{ polluted: 1 }, 1]]);
  assert.equal(Object.getPrototypeOf(r[0]), Object.prototype);
  configure(JSON.parse('{"__proto__":{"polluted":1},"locale":"en"}'));
  try {
    assert.equal(Object.getPrototypeOf(configure()), Object.prototype);
  } finally { configure(null); }
  assert.equal({}.polluted, undefined);
});

// ── Red: solo URLs públicas ─────────────────────────────────────────────────

test('embedTiles solo descarga imágenes https públicas (sin hosts internos ni HTML)', async () => {
  const asked = [];
  const png = async (u) => { asked.push(u); return { ok: true, headers: { get: (k) => (k === 'content-type' ? 'image/png' : null) }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  const urls = ['http://169.254.169.254/latest/meta-data', 'https://127.0.0.1/a.png', 'https://localhost/a.png', 'https://localhost./a.png', 'https://metadata/a.png',
    'https://foo.internal./a.png', 'https://0.1.2.3/a.png', 'https://[::1]/a.png', 'https://2130706433/a.png', 'https://tiles.example.com/1/2/3.png'];
  const svg = `<svg>${urls.map((u) => `<image class="pa-tile" href="${u}"/>`).join('')}</svg>`;
  const out = await embedTiles(svg, { fetch: png });
  assert.deepEqual(asked, ['https://tiles.example.com/1/2/3.png']);
  assert.ok(out.includes('data:image/png;base64,'));
  const html = async () => ({ ok: true, headers: { get: (k) => (k === 'content-type' ? 'text/html' : null) }, arrayBuffer: async () => new ArrayBuffer(3) });
  assert.ok(!(await embedTiles(svg, { fetch: html })).includes('data:text/html'));
});

test('loadGeo solo descarga por http(s)', async () => {
  const { loadGeo } = await import('../src/runtime.js');
  for (const u of ['javascript:alert(1)', 'data:application/json,{}', 'file:///etc/passwd']) await assert.rejects(loadGeo(u), /http/);
});

// ── Tamaños absurdos: terminan, acotados ────────────────────────────────────

test('truncate es lineal (200 000 letras no cuelgan) y conserva lo que cabe justo', () => {
  const t0 = Date.now();
  const big = 'ab '.repeat(70000);
  assert.ok(plot({ type: 'bar', data: [{ region: big, sales: 1 }, { region: 'x', sales: 2 }], x: 'region', y: 'sales', title: big, source: big }).length > 0);
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  assert.equal(truncate('Programa de mejoramiento', 60, 12), 'Programa…');
  assert.equal(truncate('corto', 200, 12), 'corto');
  assert.ok(truncate('x'.repeat(50), 1, 12).endsWith('…'));
  // Un texto cuyo ancho es justo el espacio (salvo redondeo) no se corta.
  const t = 'Población y territorio', w = measure(t, 12.5, 500);
  assert.equal(truncate(t, w - 1e-12, 12.5, 500), t);
  assert.notEqual(truncate(t, w - 1, 12.5, 500), t);
});

test('una jerarquía absurdamente profunda se rechaza en vez de agotar la memoria', () => {
  const path = Array.from({ length: 200 }, (_, i) => 'l' + i);
  const data = [{ ...Object.fromEntries(path.map((p) => [p, 'x'])), v: 1 }];
  for (const type of ['treemap', 'sunburst']) {
    const r = safePlot({ type, data, path, value: 'v' });
    assert.equal(r.ok, false);
    assert.match(r.errors[0].message, /niveles/);
  }
});

test('los productos cruzados de categorías se acotan (3 000 filas no piden 9 millones de celdas)', () => {
  const d = Array.from({ length: 3000 }, (_, i) => ({ a: 'a' + i, b: 'b' + i, v: i % 7 }));
  const t0 = Date.now();
  for (const spec of [{ type: 'heatmap', x: 'a', y: 'b', value: 'v' }, { type: 'heatmap' }, { type: 'radar', axis: 'a', series: 'b', value: 'v' }, { type: 'bar', x: 'a', series: 'b', y: 'v' }]) {
    const r = safePlot({ data: d, ...spec });
    assert.equal(r.ok, false, spec.type);
    assert.match(r.errors[0].message, /celdas/);
  }
  assert.ok(Date.now() - t0 < 3000);
  const ok = Array.from({ length: 600 }, (_, i) => ({ d: 'd' + (i % 30), h: 'h' + (i % 20), v: i }));
  assert.ok(safePlot({ type: 'heatmap', data: ok, x: 'd', y: 'h', value: 'v' }).ok);
});

test('tamaños absurdos quedan acotados (bins, unidades de waffle, ancho, padding de pointmap)', () => {
  const d = Array.from({ length: 500 }, (_, i) => ({ x: i % 97, y: i, s: 'abcde'[i % 5] }));
  const t0 = Date.now();
  assert.ok(safePlot({ type: 'hist', data: d, x: 'x', bins: 1e7 }).ok);
  assert.ok(safePlot({ type: 'hist', data: d, x: 'x', binWidth: 1e-9 }).ok);
  assert.ok(safePlot({ type: 'dotplot', data: d, x: 'x', bins: 1e9 }).ok);
  assert.ok(safePlot({ type: 'waffle', data: d.slice(0, 50), series: 's', value: 'y', unit: 1e-9 }).ok);
  assert.ok(plot({ type: 'dotplot', data: d, x: 'x', width: 1e9 }).length < 5e6);
  // Un padding absurdo daba un zoom NaN que giraba para siempre.
  const pts = [{ lon: -73, lat: -37 }, { lon: -70.6, lat: -33.4 }];
  for (const padding of [400, 1000, 1e9]) assert.ok(plot({ type: 'pointmap', data: pts, lon: 'lon', lat: 'lat', padding }).startsWith('<svg'));
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
});

// (de audit-core.test.js, F1)

test('esc: escapa <&> y quita caracteres prohibidos en XML', () => {
  assert.equal(esc('a\x00b\x0B<&>'), 'ab&lt;&amp;&gt;');
  assert.equal(esc('😀'), '😀');
});
