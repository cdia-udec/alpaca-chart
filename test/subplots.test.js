import test from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, toHTML } from '../src/index.js';

const data = [2020, 2021, 2022].flatMap((y, i) => ['A', 'B'].map((s, j) => ({ y, s, v: 10 + i * 5 + j, w: 4 + i })));
const plots = [{ type: 'line', y: 'v' }, { type: 'bar', y: 'w' }, { type: 'area', y: 'v' }];
const base = { data, x: 'y', series: 's', plots };
const panels = (svg) => [...svg.matchAll(/<svg\b[^>]*data-pa-panel="(\d+)"[^>]*>/g)].map(([t, i]) => ({ i: +i, ...Object.fromEntries(['x', 'y', 'width', 'height'].map((k) => [k, +(new RegExp(`\\s${k}="([-\\d.]+)"`).exec(t) || [])[1]])) }));
const size = (svg) => /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);

test('subplots: `plots` infers the type, inherits fields and never repeats an id', () => {
  const r = safePlot(base);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(r.type, 'subplots');
  assert.equal(panels(r.svg).length, 3);
  const ids = [...r.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal((r.svg.match(/class="pa-key/g) || []).length, 2); // una leyenda común
});

test('subplots: panels never overlap nor leave the drawing, at any width', () => {
  for (const width of [320, 480, 720, 1100]) for (const extra of [{}, { layout: ['AAB', 'CCB'] }, { columns: 2, widths: [2, 1] }, { title: 'T', source: 'S', letters: true }]) {
    const svg = plot({ ...base, ...extra, width });
    const [W, H] = size(svg), ps = panels(svg);
    for (const p of ps) {
      assert.ok(p.x >= 0 && p.x + p.width <= W + 1 && p.y + p.height <= H + 1, `${width} ${JSON.stringify(extra)} ${JSON.stringify(p)}`);
      for (const q of ps) if (q.i > p.i) assert.ok(p.x + p.width <= q.x + 0.5 || q.x + q.width <= p.x + 0.5 || p.y + p.height <= q.y + 0.5 || q.y + q.height <= p.y + 0.5, `${width} ${p.i}/${q.i}`);
    }
  }
});

test('subplots: errors name the panel; the layout is checked', () => {
  assert.throws(() => plot({ ...base, plots: [plots[0], { type: 'line', y: 'nope' }] }), /^PlotError: plots\[1\]: /);
  assert.throws(() => plot({ ...base, layout: ['AB', 'AC', 'BB'] }), /rect/);
  assert.throws(() => plot({ plots: [] }), /plots/);
  const rep = lint({ ...base, plots: [plots[0], { type: 'line', y: 'nope' }] });
  assert.equal(rep.ok, false);
  assert.equal(rep.errors[0].plot, 1);
  assert.match(toHTML([base]), /data-pa-panel="2"/);
});

test('height: title, subtitle, legend and source add to the total; an explicit height is the total', () => {
  const s = { type: 'bar', data, x: 'y', y: 'v' };
  const plain = size(plot(s))[1];
  assert.equal(plain, 456);
  assert.ok(size(plot({ ...s, title: 'T', subtitle: 'S', source: 'F' }))[1] > plain + 60);
  assert.equal(size(plot({ ...s, title: 'T', height: 300 }))[1], 300);
  assert.equal(size(plot({ ...s, height: null }))[1], plain);
});

test('facet: honors height, throws on a bad field, row × col grid', () => {
  const s = { type: 'line', data, x: 'y', y: 'v', facet: 's' };
  assert.equal(size(plot({ ...s, height: 600 }))[1], 600);
  assert.throws(() => plot({ ...s, y: 'nope' }), /nope/);
  assert.equal(size(plot({ ...s, width: 720 }))[0], 720);
  assert.ok(safePlot({ type: 'bar', data, x: 's', y: 'v', row: 'y', col: 's' }).ok);
});

test('subplots y facet: el último panel llena su fila; menos huecos; títulos de eje sólo afuera', () => {
  const five = panels(plot({ ...base, width: 720, plots: [...plots, plots[0], plots[2]] }));
  assert.ok(five[4].width > five[0].width * 1.8);
  const rows = [1, 2, 3, 4].flatMap((g) => [1, 2, 3].map((x) => ({ g: `g${g}`, x, y: x * g })));
  const svg = plot({ type: 'scatter', data: rows, x: 'x', y: 'y', facet: 'g', xLabel: 'EQUIS', yLabel: 'IGRIEGA', width: 720 });
  assert.equal((svg.match(/EQUIS</g) || []).length, 1); // una vez por grilla
  assert.equal((svg.match(/IGRIEGA</g) || []).length, 1);
});

test('subplots: un árbol pinta sus hojas con el color de su rama, no con el de otro panel', () => {
  const rows = ['N', 'S'].flatMap((r, i) => ['Web', 'Fono'].map((c, j) => ({ r, c, v: 10 + i * 7 + j })));
  const svg = plot({ data: rows, colors: { Web: '#111111', Fono: '#222222' }, plots: [{ type: 'donut', label: 'c', value: 'v' }, { type: 'treemap', path: ['r', 'c'], value: 'v' }] });
  const leaf = [...svg.matchAll(/<g class="pa-m" data-tip="([NS]) › [^"]*">\s*<rect[^>]*fill="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.equal(leaf.length, 4);
  for (const k of ['N', 'S']) assert.equal(new Set(leaf.filter((l) => l[0] === k).map((l) => l[1])).size, 1, k);
  assert.equal(new Set(leaf.map((l) => l[1])).size, 2);
});

const REG = ['Biobío', 'Ñuble', 'Maule'];
const ventas = REG.flatMap((r, i) => Array.from({ length: 12 }, (_, m) => ({ r, mes: `2024-${String(m + 1).padStart(2, '0')}`, v: 1200 - i * 350 + m * 30, c: 700 - i * 180 + m * 20 })));
// Los paneles y, en cada uno, la línea base (la única de 1,5 px en tinta) en px de la figura.
const bases = (svg) => svg.split(/(?=<svg x=)/).slice(1).map((p) => +/ y="([\d.]+)"/.exec(p)[1] + Math.max(...[...p.matchAll(/<line x1="[\d.]+" x2="[\d.]+" y1="([\d.]+)" y2="\1" stroke="#082959" stroke-width="1.5"/g)].map((m) => +m[1])));

test('subplots: las bases de una fila coinciden aunque un panel titule su eje x', () => {
  const b = bases(plot({ data: ventas, x: 'mes', series: 'r', width: 900, plots: [{ type: 'line', y: 'v' }, { type: 'bar', x: 'r', y: 'c' }, { type: 'scatter', x: 'v', y: 'c' }] }));
  assert.equal(b.length, 3);
  assert.ok(Math.max(...b) - Math.min(...b) <= 1.5, String(b));
  const d = bases(plot({ data: ventas, x: 'mes', series: 'r', width: 900, plots: [{ type: 'line', y: 'v' }, { type: 'bar', x: 'r', y: 'c' }, { type: 'donut', label: 'r', value: 'c' }] }));
  assert.ok(Math.abs(d[0] - d[1]) <= 1.5, String(d));
});

test('subplots: la serie heredada que ya es el eje x no adelgaza las barras', () => {
  const plotsOf = (o) => plot({ data: ventas, x: 'mes', series: 'r', width: 900, plots: [{ type: 'line', y: 'v' }, { type: 'bar', x: 'r', y: 'c', ...o }] });
  assert.equal(plotsOf({}), plotsOf({ series: undefined, hue: undefined }));
});

test('subplots: junto a cuarenta barras, una línea no se estira; una sparkline lleva su nombre', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ n: `Fila ${i}`, v: i }));
  const [t, l] = panels(plot({ width: 900, plots: [{ type: 'bar', data: rows, x: 'n', y: 'v', horizontal: true }, { type: 'line', data: ventas, x: 'mes', y: 'v', series: 'r' }] }));
  assert.ok(t.height > 900 && l.height < 700, `${t.height} ${l.height}`);
  assert.match(plot({ plots: [{ type: 'spark', data: [1, 3, 2].map((v, i) => ({ i, v })), x: 'i', y: 'v', title: 'Pulso' }, plots[0]], data, x: 'y' }), />Pulso</);
});

test('facet: los nombres de fila van una vez y todas las barras miden con la misma regla', () => {
  const d = ['Norte', 'Centro', 'Sur'].flatMap((z) => ['Retraso en la entrega', 'Cobro duplicado'].map((c) => ({ z, c, v: 100 })));
  const svg = plot({ type: 'bar', horizontal: true, data: d, x: 'c', y: 'v', facet: 'z', width: 720 });
  assert.equal((svg.match(/>Cobro/g) || []).length, 1);
  const w = [...svg.matchAll(/<path d="M([\d.]+),[\d.]+H([\d.]+)Q/g)].map((m) => Math.round(+m[2] - +m[1]));
  assert.ok(w.length >= 6 && Math.max(...w) - Math.min(...w) <= 1, String(w));
});

test('facet: un solo formato de cifras en todos los paneles', () => {
  const d = [1400, 6000, 14000].flatMap((k, j) => Array.from({ length: 12 }, (_, m) => ({ g: 'g' + j, m, v: Math.round(k * (0.7 + 0.3 * Math.sin(m))) })));
  for (const type of ['line', 'area', 'bar', 'box']) for (const sharey of [true, false]) {
    const own = type === 'box' ? {} : { x: 'm' };
    assert.doesNotMatch(plot({ type, data: d, ...own, y: 'v', facet: 'g', sharey, width: 900 }), /\d mil</, `${type} ${sharey}`);
    const big = plot({ type, data: d.map((r) => ({ ...r, v: r.v * 10 })), ...own, y: 'v', facet: 'g', sharey, width: 900 });
    assert.doesNotMatch(big, />\d+\.\d{3}</, `${type} ${sharey} x10`);
  }
});

// El centro de cada barra y cada punto de línea, en px del panel.
const centers = (p) => [...p.matchAll(/<g class="pa-m"[^>]*><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="[\d.]+" fill="transparent"\/><path d="M/g)].map((m) => +m[1] + m[2] / 2);
const dots = (p) => [...new Set([...p.matchAll(/<circle cx="([\d.]+)"/g)].map((m) => +m[1]))].sort((a, b) => a - b);
const split = (svg) => svg.split(/(?=<svg x=)/).slice(1);
const near = (a, b, msg) => assert.ok(a.length > 0 && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.6), `${msg}: ${a} / ${b}`);
const col = (o) => split(plot({ type: 'subplots', columns: 1, sharex: true, width: 560, ...o }));

test('sharex: la línea pasa por el centro de las barras de su mismo periodo', () => {
  const yr = Array.from({ length: 9 }, (_, i) => ({ a: 2015 + i, v: 100 + i * 30, w: 5 + i }));
  const iso = (m, end) => new Date(Date.UTC(2023, m + (end ? 1 : 0), end ? 0 : 1)).toISOString().slice(0, 10);
  const months = (end) => Array.from({ length: 12 }, (_, i) => ({ a: iso(i, end), v: 1000 + i * 130, w: 10 + (i % 5) }));
  for (const [name, data] of [['años', yr], ['meses', months()], ['fin de mes', months(true)]]) {
    const [line, bar] = col({ data, x: 'a', plots: [{ type: 'line', y: 'v' }, { type: 'bar', y: 'w' }] });
    near(dots(line), centers(bar), name);
  }
  // Un año que falta en las barras deja su lugar, sin decir «sin dato»; las barras de años salteados quedan en su fecha.
  const gap = col({ x: 'a', plots: [{ type: 'bar', y: 'v', data: yr.filter((r) => r.a !== 2017) }, { type: 'line', y: 'w', data: yr }] });
  near(centers(gap[0]), dots(gap[1]).filter((_, i) => i !== 2), 'año ausente');
  assert.doesNotMatch(gap[0].replace(/<desc[^]*?<\/desc>/g, ''), />sin dato</);
  const some = col({ x: 'a', plots: [{ type: 'line', y: 'w', data: yr }, { type: 'bar', y: 'v', data: yr.filter((r) => [2015, 2020, 2022].includes(r.a)) }] });
  near(centers(some[1]), [0, 5, 7].map((i) => dots(some[0])[i]), 'años salteados');
});

test('sharex: dos paneles de barras comparten casillas; días sobre meses, cada mes ocupa su barra', () => {
  const yr = Array.from({ length: 9 }, (_, i) => ({ a: 2015 + i, v: 100 + i * 30 }));
  const [p, q] = col({ x: 'a', y: 'v', plots: [{ type: 'bar', data: yr.slice(2) }, { type: 'bar', data: yr.slice(0, 6) }] });
  near(centers(p).slice(0, 4), centers(q).slice(2), 'barras');
  const day = Array.from({ length: 365 }, (_, i) => ({ d: new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10), t: 40 + (i % 9) }));
  const month = Array.from({ length: 12 }, (_, i) => ({ d: `2023-${String(i + 1).padStart(2, '0')}-01`, v: 5 + i }));
  const [line, bar] = col({ x: 'd', plots: [{ type: 'line', y: 't', data: day }, { type: 'bar', y: 'v', data: month }] });
  const at = JSON.parse(line.match(/data-cross='([^']*)'/)[1]).map((c) => c.x), c = centers(bar), step = c[1] - c[0];
  assert.equal(c.length, 12);
  assert.ok(Math.abs(at[0] - (c[0] - step / 2)) < 1 && Math.abs(at[181] - (c[6] - step / 2)) < 1, `1 de enero y 1 de julio: ${at[0]}, ${at[181]}`);
  // Un orden pedido por valor no es un eje de tiempo: no se toca.
  assert.ok(plot({ type: 'subplots', columns: 1, sharex: true, x: 'a', y: 'v', data: yr, plots: [{ type: 'line' }, { type: 'bar', sort: 'desc' }] }));
});
