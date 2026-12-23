// Datos grandes: sin desborde de pila, SVG dentro de su presupuesto de tamaño, y las marcas
// y los tooltips siguen ahí.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';
import { dotLayer } from '../src/svg.js';
import { count } from './helpers.js';
import { extent, lowess, kde } from '../src/stats.js';
import { lttb } from '../src/charts/line.js';

let s = 1;
const u = () => (s = (s * 16807) % 2147483647) / 2147483647;
const rows = (n) => Array.from({ length: n }, (_, i) => ({ x: u() * 100, y: u() * 100, v: u() * 1000, g: 'ABCD'[i % 4] }));
const kB = (str) => str.length / 1024;
const near = (svg) => {
  const m = /data-near='([^']*)'/.exec(svg);
  assert.ok(m, 'falta data-near');
  return JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
};
const dots = (n) => Array.from({ length: n }, (_, i) => ({ class: 'pa-m', cx: 10 + u() * 500, cy: 10 + u() * 300, r: 3, fill: i % 2 ? '#111111' : '#222222', fillOpacity: 0.9, stroke: '#fff', strokeWidth: 1, 'data-tip': `p${i}\nX: ${i}` }));

// `Math.min(...vs)` y `push(...marks)` desbordan la pila hacia los 150 mil valores.
test('200 mil filas en strip, violin y dotplot: sin desbordar la pila', () => {
  const big = Array.from({ length: 200000 }, (_, i) => ({ g: 'ABCD'[i % 4], v: Math.sin(i) * 100 + i / 1000 }));
  for (const spec of [{ type: 'strip', x: 'g', y: 'v' }, { type: 'violin', x: 'g', y: 'v' }, { type: 'dotplot', x: 'v' }]) {
    assert.match(plot({ ...spec, data: big, locale: 'en' }), /^<svg/, spec.type);
  }
});

test('200 mil filas en table y residplot: sin desbordar la pila', () => {
  const big = Array.from({ length: 200000 }, (_, i) => ({ a: i % 977, v: Math.sin(i) * 100 + (i % 977) / 10 }));
  for (const spec of [{ type: 'table' }, { type: 'residplot', x: 'a', y: 'v' }]) assert.match(plot({ ...spec, data: big, locale: 'en' }), /^<svg/, spec.type);
});

test('strip con más de 1.500 puntos en total: capa densa en todas las categorías; con menos, círculos', () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ g: 'ABCD'[i % 4], v: Math.sin(i) * 100 }));
  const n = (s) => (s.match(/<circle/g) || []).length;
  const big = plot({ type: 'strip', data: rows(2000), x: 'g', y: 'v' });
  assert.equal(n(big), 0);
  assert.match(big, /data-near=/);
  assert.ok(n(plot({ type: 'strip', data: rows(400), x: 'g', y: 'v' })) >= 400);
});

test('dotLayer: el path relativo cae a ≤ 0.1 px de cada centro y data-near conserva el tooltip', () => {
  const cs = dots(2000);
  const out = dotLayer(cs.map((c) => ({ ...c })), { caps: false }); // el camino de arcos
  const paths = [...out.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 2); // un path por estilo
  // Lee los centros: M/m con (dx dy) y luego dos arcos que vuelven al punto de partida.
  const centers = [];
  for (const d of paths) {
    let px = 0, py = 0;
    for (const m of d.matchAll(/([Mm])(-?[\d.]+)[ ,]?(-?[\d.]+)/g)) {
      if (m[1] === 'M') { px = +m[2]; py = +m[3]; } else { px += +m[2]; py += +m[3]; }
      centers.push([px + 3, py]);
    }
  }
  assert.equal(centers.length, 2000);
  for (const c of cs) assert.ok(centers.some(([x, y]) => Math.abs(x - c.cx) <= 0.1 && Math.abs(y - c.cy) <= 0.1));
  const n = near(out);
  assert.equal(n.p.length, 2000);
  assert.equal(n.c.length, 2);
  assert.match(n.p[5][2], /^p5\nX: 5$/);
  assert.equal(n.c[n.p[5][3]], cs[5].fill);
});

test('dotLayer: más de `caps` puntos van como trazos de punta redonda; caps: false los deja en arcos', () => {
  const cs = dots(20001);
  const capped = dotLayer(cs.map((c) => ({ ...c })), { caps: 20000 });
  const arcs = dotLayer(cs.map((c) => ({ ...c })), { caps: false });
  const len = (svg) => svg.replace(/data-near='[^']*'/, '').length; // sin la capa de tooltips, igual en ambos
  assert.ok(len(capped) < len(arcs) / 3, `${len(capped)} vs ${len(arcs)}`);
  assert.match(capped, /stroke-linecap="round"/);
  assert.match(capped, /data-near='/);
  assert.doesNotMatch(arcs, /h0/);
  // Cada estilo: un trazo definido una vez y dos <use> (aro con el borde debajo, relleno encima).
  const ids = [...capped.matchAll(/<path id="(pa-dd[a-z0-9]+)" d="M[\d.]+ [\d.]+h0m/g)].map((m) => m[1]);
  assert.equal(ids.length, 2);
  for (const id of ids) assert.equal(count(capped, new RegExp(`<use href="#${id}"`, 'g')), 2);
  // Cada centro dibujado es el de un punto, a ≤ 0,1 px: se recorre el trazo relativo del primer estilo.
  const d = capped.match(/<path id="pa-dd[a-z0-9]+" d="([^"]+)"/)[1];
  const steps = d.split('h0').filter(Boolean).map((t) => t.slice(1).replace(/(\d)-/g, '$1 -').trim().split(/[ ,]+/).map(Number));
  let x = 0, y = 0;
  const at = (px, py) => `${Math.round(px * 10)},${Math.round(py * 10)}`;
  const first = new Set(cs.filter((c, i) => i % 2 === 0).map((c) => at(c.cx, c.cy)));
  assert.ok(steps.length > 1000);
  steps.forEach(([dx, dy], i) => { x += dx; y += dy; assert.ok(first.has(at(x, y)), `punto ${i}`); });
});

test('presupuestos: scatter 20 mil < 1700 kB, regplot 5 mil < 450 kB, pairplot 3 mil < 850 kB, con tooltip por punto', () => {
  const sc = plot({ type: 'scatter', data: rows(20000), x: 'x', y: 'y', series: 'g' });
  assert.ok(kB(sc) < 1700, `${kB(sc)} kB`);
  assert.ok(count(sc, /<circle/g) <= 4); // solo la leyenda: los puntos van en paths por color
  const n = near(sc);
  assert.equal(n.p.length, 20000);
  assert.match(n.p[0][2], /X: /);
  const rg = plot({ type: 'regplot', data: rows(5000), x: 'x', y: 'y' });
  assert.ok(kB(rg) < 450, `${kB(rg)} kB`);
  assert.equal(near(rg).p.length, 5000);
  const pp = plot({ type: 'pairplot', data: rows(3000), vars: ['x', 'y', 'v'] });
  assert.ok(kB(pp) < 850, `${kB(pp)} kB`);
});

test('ecdf: 20 mil valores en 4 grupos bajo 80 kB con el tooltip de cuantiles; el trazo sube en escalones', () => {
  const svg = plot({ type: 'ecdf', data: rows(20000), x: 'x', hue: 'g' });
  assert.ok(kB(svg) < 80, `${kB(svg)} kB`);
  assert.equal(count(svg, /data-tip="/g), 4);
  assert.match(svg, /P25: /);
  const small = plot({ type: 'ecdf', data: [{ x: 1 }, { x: 2 }, { x: 3 }, { x: 4 }], x: 'x' });
  const d = [...small.matchAll(/<path d="([^"]+)" fill="none" stroke="(?!transparent)/g)][0][1];
  let y = 0; const ys = new Set();
  for (const m of d.matchAll(/([Mhv])(-?[\d.]+)(?:,(-?[\d.]+))?/g)) {
    if (m[1] === 'M') y = +m[3]; else if (m[1] === 'v') { y += +m[2]; ys.add(y.toFixed(1)); }
  }
  assert.ok(ys.size >= 4);
});

// (de axes-line-fixes.test.js, F1)

test('50 mil puntos en línea: rápido y liviano (LTTB + crosshair por píxel); LTTB conserva extremos y picos', () => {
  const data = Array.from({ length: 50000 }, (_, i) => ({ t: i, v: Math.sin(i / 500) * 100 + (i % 37) }));
  const t0 = Date.now();
  const svg = plot({ type: 'line', data, x: 't', y: 'v' });
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  assert.ok(svg.length < 500e3, `${svg.length} bytes`);
  assert.ok(JSON.parse(svg.match(/data-cross='([^']*)'/)[1]).length <= 760);
  const pts = Array.from({ length: 1000 }, (_, i) => [i, i === 500 ? 999 : Math.sin(i / 10), null]);
  const r = lttb(pts, 100);
  assert.equal(r.length, 100);
  assert.ok(r[0] === pts[0] && r[99] === pts[999] && r.some((p) => p[1] === 999));
});

test('150 mil filas: sin desborde de pila en dispersión, histograma, kde y ecdf; ecdf grande se funde por píxel', () => {
  const data = Array.from({ length: 150000 }, (_, i) => ({ x: (i * 7919) % 10007, y: (i * 104729) % 1009 }));
  for (const type of ['scatter', 'hist', 'kde', 'ecdf']) {
    const svg = plot({ type, data, x: 'x', ...(type === 'scatter' ? { y: 'y' } : {}) });
    assert.ok(svg.startsWith('<svg') && !/NaN/.test(svg), type);
    if (type === 'ecdf') assert.ok(svg.length < 200e3, `ecdf ${svg.length} bytes`);
  }
  assert.deepEqual(extent([3, NaN, -1, 7, null]), [-1, 7]);
  assert.deepEqual(extent([]), [Infinity, -Infinity]);
});

test('lowess: igual al método exacto con pocos puntos y rápido con 2 mil', () => {
  const xs = Array.from({ length: 60 }, (_, i) => i), ys = xs.map((x) => Math.sin(x / 8) + ((x * 7) % 5) / 10);
  // Valores del método original (ordenaba todas las distancias por punto).
  const ref = { 0: 0.9806052777058902, 13: 0.7692517130323275, 29: -0.0852507844632026, 46: -0.022922490821239934, 59: 0.8565089223314405 };
  const got = lowess(xs, ys);
  for (const [i, v] of Object.entries(ref)) assert.ok(Math.abs(got[i][1] - v) < 1e-12, `i=${i}`);
  const X = Array.from({ length: 2000 }, (_, i) => i), Y = X.map((x) => Math.sin(x / 100));
  const t0 = Date.now();
  const big = lowess(X, Y);
  assert.ok(Date.now() - t0 < 1000, `${Date.now() - t0} ms`);
  const exact = lowess(X, Y, { delta: 0 });
  assert.ok(big.every(([, y], i) => Math.abs(y - exact[i][1]) < 1e-3), 'anclas + interpolación ≈ ajuste exacto');
});

test('kde con binning lineal ≈ kde exacta', () => {
  const v = Array.from({ length: 5000 }, (_, i) => Math.sin(i) * 3 + (i % 17));
  const bw = 0.8, k = 1 / (v.length * bw * Math.sqrt(2 * Math.PI));
  let worst = 0, peak = 0;
  for (const [x, d] of kde(v, { bandwidth: bw, gridSize: 120 })) {
    let e = 0;
    for (const xi of v) { const u = (x - xi) / bw; if (u > -6 && u < 6) e += Math.exp(-0.5 * u * u); }
    worst = Math.max(worst, Math.abs(d - e * k)); peak = Math.max(peak, e * k);
  }
  assert.ok(worst / peak < 1e-3, `error relativo ${worst / peak}`);
});

test('pointmap: cientos de miles de puntos no desbordan la pila', () => {
  const data = Array.from({ length: 140000 }, (_, i) => ({ lon: -75 + (i % 1000) / 100, lat: -40 + (i % 777) / 100, s: i % 9, v: i % 5 }));
  const svg = plot({ type: 'pointmap', title: 't', source: 's', data, size: 's', value: 'v', tiles: false });
  assert.ok(!/NaN|undefined/.test(svg.slice(0, 5000)));
});

test('dotLayer denso: por defecto, un subtrazo `h0` de punta redonda por punto (< 25 B/punto sin borde); ≤ umbral sigue en <circle>', () => {
  const plain = (n) => dots(n).map((c) => ({ ...c, stroke: 'none', fill: '#123456' }));
  const out = dotLayer(plain(5000));
  assert.equal(count(out, /h0/g), 5000);
  assert.match(out, /<path d="M[^"]+" fill="none" stroke="#123456" stroke-opacity="0.9" stroke-width="6" stroke-linecap="round"\/>/);
  assert.doesNotMatch(out, / fill="#123456"/); // el color va en el trazo
  const bare = out.replace(/data-near='[^']*'/, '');
  assert.ok(bare.length / 5000 < 25, `${bare.length / 5000} B/punto`);
  assert.ok(bare.length < dotLayer(plain(5000), { caps: false }).replace(/data-near='[^']*'/, '').length / 3);
  // En el umbral exacto no cambia: círculos.
  const sparse = dotLayer(dots(1500));
  assert.equal(count(sparse, /<circle /g), 1500);
  assert.doesNotMatch(sparse, /h0/);
  assert.match(dotLayer(dots(1501)), /h0/);
});

test('pointmap: 5 000 puntos densos dibujan a < 25 B por punto (sin el índice de tooltips) y `denseDots: false` vuelve a los arcos', () => {
  const data = Array.from({ length: 5000 }, () => ({ lon: -70.75 + u() * 0.35, lat: -33.6 + u() * 0.25 }));
  const spec = { type: 'pointmap', data, lon: 'lon', lat: 'lat', tiles: false, basemap: false };
  const svg = plot(spec);
  assert.equal(count(svg, /h0/g), 5000);
  const drawn = svg.replace(/data-near='[^']*'/, '');
  assert.ok(drawn.length / 5000 < 25, `${drawn.length / 5000} B/punto dibujado`); // el índice data-near (~40 B/punto) es el tooltip
  const arcs = plot({ ...spec, denseDots: false }).replace(/data-near='[^']*'/, '');
  assert.doesNotMatch(arcs, /h0/);
  assert.ok(arcs.length > drawn.length * 3, `${arcs.length} vs ${drawn.length}`);
});

test('capa densa: el índice cubre todas las series y sólo arma los textos que guarda', () => {
  let built = 0;
  const circles = Array.from({ length: 40000 }, (_, i) => ({ cx: u() * 600, cy: u() * 300, r: 2, fill: i < 20000 ? '#111111' : '#222222', 'data-tip': () => { built++; return i < 20000 ? 'uno' : 'dos'; } }));
  const out = String(dotLayer(circles));
  assert.ok(out.includes('uno') && out.includes('dos'));
  assert.ok(built <= 20000, `${built} textos`);
});
