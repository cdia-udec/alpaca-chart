// `compact`: el mismo dibujo en menos bytes. Cada prueba compara lo que un
// navegador pintaría (fill, stroke y las propiedades heredables de cada marca,
// resueltas por style > clase de piel > atributo > herencia) y los tooltips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, baseCSS } from '../src/index.js';
import { _test } from '../src/compact.js';
import { tipOf, TIP_SELECTOR, PAINTED_SELECTOR } from '../src/views-client.js';

const { parse } = _test;
const skins = [{ palette: ['#6e86c8', '#d9714f', '#19a17d', '#d69a2e'] }, { when: 'html:not(.painted)', palette: ['#0b3f8c', '#d52b1e', '#1d7a74', '#8a5a14'], theme: { ink: '#10202f' } }];
const INH = ['fill', 'stroke', 'font-size', 'font-weight', 'font-family', 'font-style', 'text-anchor', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-opacity', 'fill-opacity', 'paint-order', 'shape-rendering', 'dominant-baseline'];
const CONTAINER = new Set(['g', 'a', 'svg', '#root']);
const SKIP = new Set(['style', 'desc', 'title', 'metadata']);

/** Las marcas en orden, cada una con lo que pinta y sus atributos propios. */
function painted(svg) {
  const out = [];
  const go = (node, inh) => {
    for (const k of node.kids) {
      if (typeof k === 'string' || SKIP.has(k.tag)) continue;
      const a = Object.fromEntries(k.attrs.map(([n, v]) => [n, v]));
      const eff = { ...inh };
      for (const p of INH) if (a[p] !== undefined) eff[p] = a[p];
      for (const c of (a.class || '').split(' ')) {
        const m = /^([fs])(\d+)$/.exec(c);
        if (m) eff[m[1] === 'f' ? 'fill' : 'stroke'] = `var(--pa-s${m[2]})`;
      }
      for (const d of (a.style || '').split(';')) {
        const i = d.indexOf(':');
        if (i > 0 && INH.includes(d.slice(0, i).trim())) eff[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
      if (!CONTAINER.has(k.tag)) {
        const own = Object.entries(a).filter(([n]) => !INH.includes(n) && !['class', 'style', 'data-tip', 'data-t'].includes(n)).sort();
        out.push(JSON.stringify([k.tag, own, INH.map((p) => eff[p] ?? null)]));
      }
      go(k, eff);
    }
  };
  go(parse(svg), {});
  return out;
}

/** Los tooltips en orden de documento, con data-t resuelto contra data-tips. */
function tooltips(svg) {
  const root = parse(svg).kids.find((k) => typeof k !== 'string');
  const tab = (root.attrs.find((a) => a[0] === 'data-tips') || [, ''])[1].split('\n');
  const out = [];
  const go = (node) => {
    for (const k of node.kids) {
      if (typeof k === 'string') continue;
      for (const [n, v] of k.attrs) {
        if (n === 'data-tip') out.push(v);
        if (n === 'data-t') out.push(v.split(' ').map((i) => tab[parseInt(i, 36)]).join('\n'));
      }
      go(k);
    }
  };
  go(root);
  return out;
}

const years = [];
for (let y = 2000; y < 2024; y++) for (const s of ['Ocupación', 'Desocupación']) years.push({ y, s, v: ((y * 7 + s.length * 13) % 5) + 10 });
const cats = ['Biobío', 'Ñuble', 'Maule', 'Araucanía'].flatMap((r) => ['2017', '2024'].map((c) => ({ r, c, v: r.length * 3 + +c % 7 })));
const tree = ['Propia', 'Arrendada', 'Cedida'].flatMap((a, i) => ['pagada', 'con contrato', 'otro'].map((b, j) => ({ a, b: `${a} ${b}`, v: 100 - i * 20 - j * 7 })));

const SPECS = {
  line: { type: 'line', data: years, x: 'y', y: 'v', series: 's', crosshair: false, legend: false, background: false, baseCSS: false },
  bar: { type: 'bar', data: cats, x: 'r', y: 'v', series: 'c', legend: false, background: false },
  stacked: { type: 'bar', data: cats, x: 'r', y: 'v', series: 'c', stack: true },
  treemap: { type: 'treemap', data: tree, path: ['a', 'b'], value: 'v', locale: 'en' },
  pyramid: { type: 'pyramid', data: ['0-4', '5-9', '10-14'].flatMap((age) => ['Hombres', 'Mujeres'].map((sex) => ({ age, sex, value: 100 + age.length * 7 + sex.length }))), age: 'age', sex: 'sex', value: 'value' },
  choropleth: { type: 'choropleth', geo: 'chile', key: 'region', value: 'v', data: [{ region: 'Biobío', v: 3 }, { region: 'Ñuble', v: 5 }, { region: 'Maule', v: 4 }] },
  table: { type: 'table', data: cats, columns: ['r', 'c', 'v'] },
};

for (const [name, spec] of Object.entries(SPECS)) {
  for (const sk of [false, true]) {
    test(`compact ${name}${sk ? ' con pieles' : ''}: pinta lo mismo, con los mismos tooltips, en menos bytes`, () => {
      const s = sk ? { ...spec, skins } : spec;
      const a = plot(s), b = plot({ ...s, compact: true });
      // Sin las reglas en cada gráfico (la página las pone una vez), siempre más liviano.
      const a0 = plot({ ...s, baseCSS: false }), b0 = plot({ ...s, baseCSS: false, compact: true });
      assert.ok(b0.length < a0.length, `${b0.length} >= ${a0.length}`);
      assert.deepEqual(painted(b), painted(a));
      assert.deepEqual(tooltips(b), tooltips(a));
      if (sk) assert.doesNotMatch(b, /style="[^"]*var\(--pa-s\d+\)/, 'un color de piel quedó en style');
      // Determinista.
      assert.equal(plot({ ...s, compact: true }), b);
    });
  }
}

test('compact: las reglas de piel van en el <style> del gráfico, o una vez en la página con baseCSS: false', () => {
  const s = { ...SPECS.bar, skins };
  const inl = plot({ ...s, compact: true });
  assert.match(inl, /<style>[^<]*:where\(\.pa-chart\) \.f(\d+)\{fill:var\(--pa-s\1\)!important\}/);
  const out = plot({ ...s, compact: true, baseCSS: false });
  assert.doesNotMatch(out, /\.f0\{/);
  assert.match(out, /class="[^"]*\bf\d+\b/);
  const css = baseCSS({ compact: true });
  assert.match(css, /\.pa-chart\{max-width:100%!important;height:auto!important/);
  assert.match(css, /:where\(\.pa-chart\) \.s63\{stroke:var\(--pa-s63\)!important\}/);
  assert.doesNotMatch(baseCSS(), /\.f0\{/);
});

test('compact: la raíz sin lo que una página no usa; nombrada por su descripción si no hay título', () => {
  const svg = plot({ ...SPECS.bar, meta: false, compact: true });
  const head = svg.slice(0, svg.indexOf('>'));
  assert.doesNotMatch(head, /xmlns=|data-pa-mode|data-pa-lang|data-pa-top|max-width/);
  assert.match(head, /aria-labelledby="([^"]+)"/);
  const id = /aria-labelledby="([^"]+)"/.exec(head)[1];
  assert.match(svg, new RegExp(`<desc id="${id}">[^<]{10,}`));
  // Con título, el nombre sigue siendo el título.
  assert.match(plot({ ...SPECS.bar, title: 'Matrícula', compact: true }), /^<svg[^>]*aria-label="Matrícula"/);
  // Cada parte se apaga sola.
  assert.match(plot({ ...SPECS.bar, compact: { root: false } }), /^<svg [^>]*xmlns=/);
});

test('compact: tooltips en una tabla en la raíz; tipOf los arma', () => {
  const svg = plot({ ...SPECS.line, compact: true });
  assert.match(svg, /^<svg[^>]*data-tips="/);
  assert.doesNotMatch(svg, /data-tip="/);
  assert.match(svg, /<g class="pa-cols" fill="transparent"><rect x=/);
  // tipOf con un DOM mínimo.
  const tab = /data-tips="([^"]*)"/.exec(svg)[1];
  const root = { getAttribute: (k) => (k === 'data-tips' ? tab : null) };
  const ref = /data-t="([^"]*)"/.exec(svg)[1];
  const mark = {
    getAttribute: (k) => (k === 'data-t' ? ref : null),
    hasAttribute: (k) => k === 'data-t',
    getAttributeNames: () => ['data-t'],
    closest: (sel) => (sel === '[data-tips]' ? root : null),
  };
  assert.equal(tipOf(mark), tooltips(svg)[0]);
  assert.match(tipOf(mark), /^2000\n/);
  assert.equal(TIP_SELECTOR, '[data-tip], [data-t]');
  assert.match(PAINTED_SELECTOR, /\.f0, \.s0/);
  // Sin ahorro (un solo tooltip), sin tabla.
  assert.doesNotMatch(plot({ type: 'rail', value: 5, min: 0, max: 10, tooltip: 'x', compact: true }), /data-tips/);
});

test('choropleth con vistas: una región sin tooltip en ninguna vista no lleva data-vtip vacíos', () => {
  const data = [{ region: 'Biobío', a: 3, b: 1 }, { region: 'Ñuble', a: 5, b: 2 }];
  const svg = plot({ type: 'choropleth', geo: 'chile', key: 'region', value: 'a', data, missing: 'context', views: [{ id: 'a' }, { id: 'b', value: 'b' }] });
  assert.doesNotMatch(svg, /data-vtip-b=""/);
  assert.match(svg, /data-vtip-b="[^"]+"/);
});

test('spark: pathPrecision 1 escribe el trazo con un decimal', () => {
  const data = [3.333, 4.777, 2.111, 5.555].map((v, i) => ({ x: i, y: v }));
  const s = { type: 'spark', data, x: 'x', y: 'y', width: 97, height: 23, fill: true };
  const d2 = /<path d="([^"]+)"[^>]*fill="none"|<path d="(M[^"]+)"/.exec(plot(s));
  const one = plot({ ...s, pathPrecision: 1 });
  assert.ok(one.length < plot(s).length);
  for (const [, d] of one.matchAll(/ d="([^"]+)"/g)) assert.doesNotMatch(d, /\.\d\d/);
  assert.ok(d2);
});

test('bar agrupado: un tooltip igual en todas las barras va una vez, en el grupo', () => {
  const svg = plot({ ...SPECS.bar, tooltip: () => 'Mes entero' });
  const n = (svg.match(/data-tip="Mes entero"/g) || []).length;
  assert.equal(n, 4); // una por región, no una por barra
  assert.match(svg, /<g data-tip="Mes entero"><rect/);
});

test('choropleth con vistas: data-vtip sólo donde difiere de data-tip; regionKeys: false sin data-key', () => {
  const data = [{ region: 'Biobío', a: 3 }, { region: 'Ñuble', a: 5 }];
  const svg = plot({ type: 'choropleth', geo: 'chile', key: 'region', value: 'a', data, views: [{ id: 'a' }, { id: 'b', value: 'a', colorScale: 'Reds' }] });
  assert.doesNotMatch(svg, /data-vtip-b=/);
  assert.match(svg, /data-key=/);
  assert.doesNotMatch(plot({ type: 'choropleth', geo: 'chile', key: 'region', value: 'a', data, regionKeys: false }), /data-key=/);
});

test('compact en una red: la arista guarda su destino (data-to) y su tooltip (data-t) sin repetir atributos', () => {
  const spec = { type: 'network', data: [{ from: 'a', to: 'b', value: 2 }, { from: 'b', to: 'c', value: 3 }, { from: 'a', to: 'c', value: 1 }], from: 'from', to: 'to', value: 'value' };
  for (const compact of [false, true]) for (const [tag] of plot({ ...spec, compact }).matchAll(/<path class="pa-m[^>]*>/g)) {
    const names = [...tag.matchAll(/\s([\w-]+)="/g)].map((m) => m[1]);
    assert.equal(new Set(names).size, names.length, tag);
    assert.match(tag, /data-s="\w" data-to="\w"/);
  }
});
