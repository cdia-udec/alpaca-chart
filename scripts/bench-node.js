// Benchmark solo en Node (sin navegador): cuánto tarda plot() y cuánto pesa el SVG.
//   npm run bench:node                  galería completa + entradas grandes
//   npm run bench:node -- gallery       solo la galería
//   npm run bench:node -- big scatter100k,network   solo esas entradas grandes
//   npm run bench:node -- --runs 10     más pasadas (se informa la mejor)
// El tiempo es el mejor de N pasadas tras calentar: con la máquina ocupada, la
// mejor pasada es la que menos ruido trae. Para comparar dos ramas, córrelo en ambas.
import { plot } from '../src/index.js';
import { gallery } from '../examples/gallery.js';

const args = process.argv.slice(2);
const flag = (name, d) => { const i = args.indexOf(name); return i >= 0 ? +args.splice(i, 2)[1] || d : d; };
const runs = flag('--runs', 5);
const what = args[0] || 'all';
const only = args[1] ? new Set(args[1].split(',')) : null;

const best = (fn, n = runs) => { let b = Infinity; for (let i = 0; i < n; i++) { const t = performance.now(); fn(); b = Math.min(b, performance.now() - t); } return b; };
const kB = (s) => Math.round(s.length / 1024);

// Datos al azar pero deterministas (mismo generador que scripts/bench.js).
let seed = 1;
const u = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const BIG = {
  scatter100k: () => ({ type: 'scatter', data: Array.from({ length: 100000 }, () => ({ x: u() * 100, y: u() * 100, g: u() < 0.5 ? 'A' : 'B' })), x: 'x', y: 'y', series: 'g', title: 't' }),
  line100k: () => ({ type: 'line', data: Array.from({ length: 100000 }, (_, i) => ({ x: i, y: Math.sin(i / 500) * 50 + u() * 10, g: i % 2 ? 'A' : 'B' })), x: 'x', y: 'y', series: 'g', title: 't' }),
  lineDate20k: () => ({ type: 'line', data: Array.from({ length: 20000 }, (_, i) => ({ d: new Date(Date.UTC(2000, 0, 1) + i * 864e5).toISOString().slice(0, 10), y: u() * 100 })), x: 'd', y: 'y', title: 't' }),
  table2k: () => ({ type: 'table', data: Array.from({ length: 2000 }, (_, i) => ({ name: 'Item ' + i, region: 'R' + (i % 16), v: u() * 1e6, pct: u() - 0.5, n: Math.round(u() * 1000) })), title: 't' }),
  world: () => ({ type: 'choropleth', geo: 'world', data: [{ iso3: 'CHL', v: 1 }, { iso3: 'USA', v: 3 }, { iso3: 'CHN', v: 5 }, { iso3: 'BRA', v: 2 }], key: 'iso3', value: 'v', title: 't' }),
  network600: () => {
    const links = [];
    for (let i = 1; i < 600; i++) { links.push({ from: 'n' + i, to: 'n' + Math.floor(u() * i) }); if (u() < 0.5) links.push({ from: 'n' + i, to: 'n' + Math.floor(u() * 600) }); }
    return { type: 'network', data: links, from: 'from', to: 'to', title: 't' };
  },
  bar5k: () => ({ type: 'bar', data: Array.from({ length: 5000 }, (_, i) => ({ c: 'C' + (i % 40), s: 'S' + (i % 5), v: u() * 100 })), x: 'c', y: 'v', series: 's', title: 't' }),
  heatmap10k: () => ({ type: 'heatmap', data: Array.from({ length: 10000 }, (_, i) => ({ a: 'A' + (i % 100), b: 'B' + Math.floor(i / 100), v: u() })), x: 'a', y: 'b', value: 'v', title: 't' }),
};

if (what === 'all' || what === 'gallery') {
  for (const ex of gallery) plot(ex.spec); // calentar
  const rows = gallery.map((ex) => {
    let svg = '';
    const ms = best(() => { svg = plot(ex.spec); });
    return { id: ex.id, type: ex.spec.type || 'auto', ms: +ms.toFixed(2), kB: +(svg.length / 1024).toFixed(1) };
  });
  const total = rows.reduce((a, r) => a + r.ms, 0), size = rows.reduce((a, r) => a + r.kB, 0);
  const byType = new Map();
  for (const r of rows) { const t = byType.get(r.type) || { type: r.type, charts: 0, ms: 0, kB: 0 }; t.charts++; t.ms += r.ms; t.kB += r.kB; byType.set(r.type, t); }
  console.log(`Galería: ${rows.length} gráficos · ${total.toFixed(1)} ms por pasada · ${Math.round(size)} KB de SVG (mejor de ${runs})`);
  console.table([...byType.values()].sort((a, b) => b.ms - a.ms).slice(0, 12).map((t) => ({ ...t, ms: +t.ms.toFixed(1), share: `${((100 * t.ms) / total).toFixed(0)}%`, kB: Math.round(t.kB) })));
  console.table(rows.sort((a, b) => b.ms - a.ms).slice(0, 10));
}

if (what === 'all' || what === 'big') {
  const rows = [];
  for (const [name, make] of Object.entries(BIG)) {
    if (only && !only.has(name)) continue;
    seed = 1;
    const spec = make();
    let svg = '';
    const first = best(() => { svg = plot(spec); }, 1);
    const ms = best(() => { svg = plot(spec); });
    rows.push({ input: name, first_ms: Math.round(first), best_ms: Math.round(ms), kB: kB(svg) });
  }
  console.log(`Entradas grandes (mejor de ${runs}, tras la primera):`);
  console.table(rows);
}
