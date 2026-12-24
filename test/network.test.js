// Redes: preparación, disposiciones (layout), posiciones dadas (preset), aristas, etiquetas, foco y opciones de estilo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot } from '../src/index.js';
import { prepareNetwork, NETWORK_LAYOUTS, layoutName } from '../src/charts/network.js';
import { escenas, nodosElenco } from '../examples/specs-network.js';
import { measure } from '../src/text.js';
import { gallery } from '../examples/gallery.js';
import { clean, texts, tips } from './helpers.js';

const elenco = { type: 'network', title: 't', data: escenas, nodes: nodosElenco, value: 'escenas', group: 'circulo' };
const circles = (svg) => [...svg.matchAll(/<circle class="pa-m" cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.]+)"[^>]*data-node="([^"]+)"/g)].map((m) => ({ cx: +m[1], cy: +m[2], r: +m[3], id: m[4] }));
const pos = (svg) => Object.fromEntries(circles(svg).map((c) => [c.id, [c.cx, c.cy]]));
const viewBox = (svg) => /viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);
const inside = (svg, tag) => {
  const [, , W, H] = viewBox(svg);
  for (const c of circles(svg)) assert.ok(c.cx - c.r >= 0 && c.cx + c.r <= W && c.cy - c.r >= 0 && c.cy + c.r <= H, `${tag}: ${c.id} fuera`);
};

test('network: nodes from the edges, weight by weighted degree, groups with a legend in the node colors', () => {
  const { nodes, edges } = prepareNetwork({ data: [{ from: 'A', to: 'B', value: 2 }, { from: 'B', to: 'A', value: 3 }, { from: 'B', to: 'C', value: 1 }] });
  assert.equal(nodes.length, 3);
  assert.equal(edges.length, 2); // A–B se agrega en un solo par
  assert.equal(nodes.find((n) => n.id === 'B').w, 6);
  const svg = plot({ type: 'network', data: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }], nodes: [{ id: 'a', g: 'X' }, { id: 'b', g: 'Y' }, { id: 'c', g: 'Y' }], group: 'g' });
  assert.match(svg, /class="pa-legend"/);
  const legend = [...svg.matchAll(/<circle cx="[\d.]+" cy="[\d.]+" r="5" fill="(#[0-9A-F]{6})"/gi)].map((m) => m[1]);
  assert.equal(legend.length, 2);
  for (const c of legend) assert.match(svg, new RegExp(`class="pa-m"[^>]*fill="${c}"`, 'i'), `nodo sin el color de la leyenda ${c}`);
});

test('network: a highlight that matches no node is ignored (it does not mute everything)', () => {
  const data = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }];
  assert.equal(plot({ type: 'network', data, highlight: 'zzz' }), plot({ type: 'network', data }));
});

// Regresión: el árbol de expansión (compartido por tree y radial) recorría en recursión y una
// cadena de ~5 000 niveles desbordaba la pila. 8 000 nodos la protegen con margen; radial es la
// más barata de las dos (≈0,4 s; 20 000 nodos en ambas tardaban ~7 s).
test('network: a long chain does not overflow the stack (spanning tree is iterative)', () => {
  const data = Array.from({ length: 8000 }, (_, i) => ({ from: 'n' + i, to: 'n' + (i + 1) }));
  assert.ok(clean(plot({ type: 'network', layout: 'radial', data })));
});

test('layout: each one draws every node inside the area, deterministic, also on a phone and with focus', () => {
  for (const layout of NETWORK_LAYOUTS) for (const extra of [{}, { width: 390, focus: 'Andrés' }]) {
    const spec = { ...elenco, layout, ...extra };
    const svg = plot(spec), tag = `${layout} ${JSON.stringify(extra)}`;
    assert.ok(clean(svg), tag);
    assert.equal(svg, plot(spec), `no determinista: ${tag}`);
    assert.match(svg, new RegExp(`<g class="pa-net" data-layout="${layout}">`), tag);
    assert.equal(circles(svg).length, nodosElenco.length, tag);
    inside(svg, tag);
  }
});

test('layout: names and aliases (unknown → force); tiny networks, loose components and isolated nodes', () => {
  assert.deepEqual(NETWORK_LAYOUTS, ['force', 'circular', 'radial', 'concentric', 'clusters', 'tree', 'grid']);
  assert.deepEqual(['circle', 'CLUSTER', 'nope', undefined].map(layoutName), ['circular', 'clusters', 'force', 'force']);
  for (const layout of NETWORK_LAYOUTS) for (const spec of [
    { data: [{ from: 'a', to: 'b' }] },
    { data: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }], nodes: [{ id: 'e' }], focus: 'c' },
  ]) assert.ok(clean(plot({ type: 'network', layout, ...spec })), `${layout} ${JSON.stringify(spec)}`);
});

test('layout: the focus sits in the middle of the centred layouts, its name in bold', () => {
  for (const layout of ['force', 'circular', 'radial', 'concentric', 'clusters']) {
    const svg = plot({ ...elenco, layout, focus: 'Andrés', legend: false, title: undefined });
    const f = circles(svg).find((c) => c.id === 'Andrés');
    const mid = viewBox(svg)[2] / 2; // márgenes simétricos: el centro del área es el del lienzo
    assert.ok(Math.abs(f.cx - mid) < 25, `${layout}: foco en x=${f.cx}, centro ${mid}`);
    assert.match(svg, /<text[^>]*font-weight="600"[^>]*data-node="Andrés"/, layout);
  }
});

test('edges: source color, width 1 without a value field, data-s/data-to for hover; straight with curveness 0', () => {
  const plain = plot({ type: 'network', data: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }] });
  const paths = [...plain.matchAll(/<path class="pa-m" d="[^"]+"([^>]*)>/g)].map((m) => m[1]);
  assert.equal(paths.length, 3);
  for (const p of paths) { assert.ok(!/stroke-width/.test(p), 'sin valor: ancho heredado del grupo'); assert.match(p, /data-s="\w" data-to="\w"/); }
  assert.match(plain, /<g class="pa-links"[^>]*stroke-width="1"/);
  const ws = [...plot({ type: 'network', data: [{ from: 'a', to: 'b', value: 1 }, { from: 'b', to: 'c', value: 100 }] }).matchAll(/<path class="pa-m"[^>]*stroke-width="([\d.]+)"/g)].map((m) => +m[1]);
  assert.ok(ws.length && Math.max(...ws) <= 3 && Math.min(...ws) >= 0.6, ws.join());
  // Muchas aristas: opacidad base más baja.
  assert.match(plot(elenco), /<g class="pa-links" [^>]*stroke-opacity="0.3"/);
  assert.doesNotMatch(plot({ type: 'network', data: [{ from: 'a', to: 'b' }], curveness: 0 }), /<path class="pa-m" d="M[\d.,]+Q/);
});

test('labels: no two collide; hidden names stay in the tooltip; circular turns them outwards; tree dims extra edges', () => {
  for (const layout of ['force', 'radial', 'concentric', 'clusters', 'tree', 'grid']) {
    const svg = plot({ ...elenco, layout });
    const boxes = [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)" fill="[^"]+" font-size="([\d.]+)" font-weight="(\d+)"[^>]*data-node="([^"]+)">([^<]*)<\/text>/g)]
      .map((m) => { const [x, y, a, fs, fw, id, t] = [+m[1], +m[2], m[3], +m[4], +m[5], m[6], m[7]]; const w = measure(t, fs, fw); const x0 = a === 'start' ? x : a === 'end' ? x - w : x - w / 2; return { id, b: [x0, y - fs * 0.85, x0 + w, y + fs * 0.25] }; });
    assert.ok(boxes.length >= 3, `${layout}: ${boxes.length} etiquetas`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].b, b = boxes[j].b;
      assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], `${layout}: ${boxes[i].id} pisa ${boxes[j].id}`);
    }
    for (const n of nodosElenco) assert.ok(svg.includes(`data-tip="${n.id}&#10;`) || svg.includes(`data-tip="${n.id}\n`), `${n.id} sin tooltip`);
  }
  const rot = [...plot({ ...elenco, layout: 'circular' }).matchAll(/text-anchor="(start|end)" transform="rotate\(/g)];
  assert.ok(rot.length > 30 && rot.some((m) => m[1] === 'end') && rot.some((m) => m[1] === 'start'));
  const tree = plot({ ...elenco, layout: 'tree' });
  assert.match(tree, /<path class="pa-m" d="M[\d.,]+C/); // conectores en S
  assert.match(tree, /stroke-opacity="0.15"/);
});

test('performance: a large network (Barnes–Hut + grid) stays clean and inside the area', () => {
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const data = [];
  for (let i = 1; i < 400; i++) { data.push({ from: 'n' + i, to: 'n' + Math.floor(Math.pow(r(), 2) * i) }); if (r() < 0.4) data.push({ from: 'n' + i, to: 'n' + Math.floor(r() * 400) }); }
  const t = Date.now();
  const svg = plot({ type: 'network', data });
  assert.ok(Date.now() - t < 3000);
  assert.ok(clean(svg));
  inside(svg, 'grande');
});

// ── layout: "preset" ────────────────────────────────────────────────────────
const pNodes = [
  { id: 'oeste', x: -10, y: 0, group: 'a', size: 4 }, { id: 'este', x: 10, y: 0, group: 'b', size: 2 },
  { id: 'norte', x: 0, y: -5, group: 'a', size: 1 }, { id: 'sur', x: 0, y: 5, group: 'b', size: 1 },
];
const preset = { type: 'network', layout: 'preset', nodes: pNodes, width: 600, height: 400 };

test('preset: nodes keep their own positions, one scale for both axes; flipY, custom fields, edges', () => {
  const p = pos(plot({ ...preset, legend: false }));
  assert.equal(Object.keys(p).length, 4);
  assert.ok(p.oeste[0] < p.norte[0] && p.norte[0] < p.este[0]);
  assert.ok(p.norte[1] < p.oeste[1] && p.oeste[1] < p.sur[1]); // y hacia abajo, como en SVG
  // Misma escala: 20 unidades en x valen el doble que 10 en y.
  const sx = (p.este[0] - p.oeste[0]) / 20, sy = (p.sur[1] - p.norte[1]) / 10;
  assert.ok(Math.abs(sx - sy) / sx < 0.08, `${sx} vs ${sy}`);
  const up = pos(plot({ ...preset, flipY: true }));
  assert.ok(up.norte[1] > up.sur[1]);
  const custom = pNodes.map(({ x, y, ...n }) => ({ ...n, px: x, py: y }));
  assert.deepEqual(pos(plot({ ...preset, nodes: custom, nodeX: 'px', nodeY: 'py' })), pos(plot(preset)));
  const withEdges = plot({ ...preset, data: [{ from: 'oeste', to: 'este', value: 3 }] });
  assert.match(withEdges, /<path/);
  assert.ok(clean(withEdges));
});

test('preset: a node without x, y is an error naming it', () => {
  const r = safePlot({ ...preset, nodes: [...pNodes, { id: 'suelto' }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /suelto/);
  assert.equal(safePlot({ ...preset, title: 'Mapa' }).ok, true);
});

// Una red de conocimiento: posiciones de un MDS en 0–1 por eje, peso por grupo.
const kn = [
  { id: 'agro', label: 'Agronomy', x: 0.40, y: 0.11, n: 478, area: 'agri', held: true, url: '/g/agro' },
  { id: 'bio1', label: 'Biology 1', x: 0.30, y: 0.40, n: 900, area: 'nat', held: true, url: '/g/bio1' },
  { id: 'chem', label: 'Chemistry', x: 1.00, y: 0.55, n: 1200, area: 'nat', held: false, url: '/g/chem' },
  { id: 'math', label: 'Mathematics', x: 0.70, y: 1.00, n: 700, area: 'nat', held: false },
  { id: 'hist', label: 'History', x: 0.00, y: 0.70, n: 300, area: 'hum', held: false },
];
const ke = [{ from: 'agro', to: 'bio1', value: 0.77 }, { from: 'bio1', to: 'chem', value: 0.5 }, { from: 'chem', to: 'math', value: 0.69 }, { from: 'hist', to: 'bio1', value: 0.4 }];
const knSpec = { type: 'network', layout: 'preset', flipY: true, nodes: kn, data: ke, group: 'area', size: 'n', width: 800, height: 400, legend: false, locale: 'en' };

test('preset: positions in any unit fill the area; stretch fills each axis', () => {
  const one = pos(plot(knSpec)), two = pos(plot({ ...knSpec, stretch: true }));
  // Una escala: el cuadrado 0–1 llena los 400 px de alto (antes se encogía: radios en px se sumaban a posiciones en sus unidades).
  assert.ok(one.agro[1] - one.math[1] > 250, `${one.agro[1] - one.math[1]}`);
  assert.ok(one.chem[0] - one.hist[0] < 400);
  assert.ok(two.chem[0] - two.hist[0] > 650);
  assert.ok(two.math[1] < two.agro[1]); // flipY: y = 1 arriba
  const big = pos(plot({ ...knSpec, nodes: kn.map((n) => ({ ...n, x: n.x * 20 - 10, y: n.y * 20 - 10 })) }));
  for (const id of Object.keys(one)) assert.ok(Math.abs(big[id][0] - one[id][0]) < 0.6 && Math.abs(big[id][1] - one[id][1]) < 0.6, id);
});

test('filled/hollow: a field or a list of ids; hollow nodes are rings of their group color, named lighter', () => {
  const svg = plot({ ...knSpec, filled: 'held' });
  const c = Object.fromEntries([...svg.matchAll(/<circle class="pa-m"[^>]*data-node="([^"]+)"[^>]*>/g)].map((m) => [m[1], m[0]]));
  const fill = (s) => s.match(/ fill="([^"]+)"/)[1];
  const surface = svg.match(/<rect width="800" height="400" fill="([^"]+)"/)[1];
  assert.equal(fill(c.chem), surface);
  assert.notEqual(fill(c.agro), surface);
  assert.equal(c.chem.match(/ stroke="([^"]+)"/)[1], fill(c.bio1)); // el anillo conserva el color del área
  assert.equal(svg, plot({ ...knSpec, hollow: ['chem', 'math', 'hist'] }));
  assert.match(svg, /<text[^>]*font-weight="500"[^>]*data-node="agro"/);
  assert.match(svg, /<text[^>]*font-weight="400"[^>]*data-node="chem"/);
  assert.doesNotMatch(plot(knSpec), /font-weight="400"/);
});

test('edges: neutral or one ink, opacity and width fixed or by value, pinned edges on top', () => {
  const paths = (svg) => [...svg.matchAll(/<path class="pa-m"[^>]*data-s="([^"]+)" data-to="([^"]+)"[^>]*>/g)].map((m) => m[0]);
  const neutral = paths(plot({ ...knSpec, edgeColor: 'neutral', curveness: 0 }));
  assert.equal(new Set(neutral.map((p) => p.match(/stroke="([^"]+)"/)[1])).size, 1);
  const ink = paths(plot({ ...knSpec, edgeColor: '#e0d6c4', edgeOpacity: [0.35, 0.95], edgeWidth: 1.1 }));
  for (const p of ink) assert.match(p, /stroke="#e0d6c4"[^>]*stroke-width="1.1"|stroke-width="1.1"[^>]*stroke="#e0d6c4"/);
  const ops = ink.map((p) => +p.match(/stroke-opacity="([\d.]+)"/)[1]);
  assert.equal(Math.max(...ops), 0.95);
  assert.ok(Math.min(...ops) > 0.35 && Math.min(...ops) < 0.7);
  assert.equal(Math.max(...paths(plot({ ...knSpec, edgeWidth: [0.5, 4] })).map((p) => +p.match(/stroke-width="([\d.]+)"/)[1])), 4);
  // Una arista fijada (en cualquier sentido) conserva su color y va al final.
  const last = paths(plot({ ...knSpec, edgeColor: 'neutral', colors: { 'bio1→hist': '#d52b1e' } })).at(-1);
  assert.match(last, /data-s="hist" data-to="bio1"/);
  assert.match(last, /stroke="#d52b1e"/);
});

test('href: each node links to its page (only those with one); minRadius', () => {
  const svg = plot({ ...knSpec, href: 'url' });
  assert.match(svg, /<a href="\/g\/chem" class="pa-link"><circle class="pa-m"[^>]*data-node="chem"/);
  assert.doesNotMatch(svg, /<a href="[^"]*" class="pa-link"><circle[^>]*data-node="math"/);
  const r = +plot({ ...knSpec, minRadius: 9 }).match(/<circle[^>]*r="([\d.]+)"[^>]*data-node="hist"/)[1];
  assert.ok(r >= 9);
});

test('network: the style options under skins and CSS-variable colors; lint knows them', () => {
  const spec = { ...knSpec, filled: 'held', stretch: true, edgeOpacity: [0.35, 0.95], tooltip: { title: 'label', fields: ['n'], replace: true } };
  const svg = plot({ ...spec, skins: [{ edgeColor: 'var(--line, #e0d6c4)', colors: { nat: '#6e86c8' } }, { when: 'html.classic', edgeColor: 'var(--line, #dfe5ed)', colors: { nat: '#0b3f8c' } }] });
  assert.match(svg, /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#0b3f8c/);
  assert.match(svg, /stroke:var\(--line, #e0d6c4\)|stroke:var\(--pa-s\d+\)/);
  assert.match(svg, /data-tip="Chemistry\nN: 1,200"/);
  const r = safePlot({ ...spec, title: 'Map', source: 'ANID' });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.ok(!r.warnings.some((w) => w.code === 'unknown-option'), JSON.stringify(r.warnings));
  assert.equal(safePlot({ ...spec, filled: 'nope' }).ok, false);
});

// (de g3-grid2 y g4-misc) tooltips de aristas y labelWidth

test('network: el tooltip de una arista nombra cada nodo por su nombre completo (tooltip.title)', () => {
  const long = 'Ciencias económicas y administrativas';
  const nodes = [{ id: 'psi', label: 'Psicología', full: 'Psicología' }, { id: 'eco', label: 'Ciencias económicas y administrat…', full: long }, { id: 'c', label: 'C', full: 'Ciencia C' }];
  const spec = { type: 'network', data: [{ from: 'psi', to: 'eco', value: 2 }, { from: 'eco', to: 'c', value: 1 }], nodes, width: 600, height: 400, locale: 'en', tooltip: { title: 'full' } };
  assert.ok(tips(plot(spec)).some((s) => s.startsWith(`Psicología — ${long}`) || s.startsWith(`${long} — Psicología`)));
  assert.ok(tips(plot({ ...spec, tooltip: undefined })).some((s) => s.includes('Ciencias económicas y administrat… — ') || s.includes(' — Ciencias económicas y administrat…')));
});

const longName = 'Universidad con un nombre largo que no cabe en ciento cincuenta píxeles';
const net = { type: 'network', data: [{ from: longName, to: 'B', value: 3 }, { from: 'B', to: 'C', value: 1 }, { from: 'C', to: 'A', value: 2 }], width: 700, height: 420, labels: true };

test('network edgeTip: false (y tooltip: false) quitan los tooltips de aristas; los nodos conservan los suyos', () => {
  const edgeTips = (svg) => (svg.match(/data-s="[^"]*" data-to="[^"]*" data-tip=/g) || []).length;
  assert.equal(edgeTips(plot(net)), 3);
  assert.equal(edgeTips(plot({ ...net, edgeTip: false })), 0);
  assert.ok(tips(plot({ ...net, edgeTip: false })).length > 0);
  assert.equal(edgeTips(plot({ ...net, tooltip: false })), 0);
});

test('network labelWidth: cuánto puede correr el nombre de un nodo antes de recortarse', () => {
  const name = (svg) => texts(svg).find((t) => t.startsWith('Univ'));
  assert.match(name(plot(net)), /…$/);
  assert.equal(name(plot({ ...net, labelWidth: 600 })), longName);
  assert.ok(name(plot({ ...net, labelWidth: 60 })).length < name(plot(net)).length);
});

test('red: focus lleva el nodo al centro y lo destaca', async () => {
  const { networkGallery } = await import('../examples/specs-network.js');
  const spec = { ...networkGallery[0].spec, width: 720 };
  const id = 'Agencia de Fomento';
  const svg = plot({ ...spec, focus: id });
  const m = new RegExp(`cx="([\\d.]+)" cy="([\\d.]+)"[^>]*stroke-width="2.5"[^>]*data-node="${id}"`).exec(svg);
  assert.ok(m, 'nodo en foco no encontrado');
  assert.ok(Math.abs(+m[1] - 360) < 2, `cx=${m[1]}`);
  assert.match(svg, new RegExp(`>${id}</text>`));
});

test('valores no finitos o una columna de valor vacía no rompen la red', () => {
  const data = [{ from: 'a', to: 'b', value: 1 }, { from: 'b', to: 'c', value: Infinity }, { from: 'c', to: 'a', value: 2 }];
  assert.doesNotMatch(plot({ type: 'network', data }), /NaN|Infinity/);
  assert.match(plot({ type: 'network', data: data.map((r) => ({ ...r, value: null })) }), /<svg/);
});

test('una red de 3000 nodos queda dentro del lienzo y es determinista', () => {
  const data = Array.from({ length: 3000 }, (_, i) => ({ from: `n${i}`, to: `n${(i * 7 + 1) % 3000}` }));
  const a = plot({ type: 'network', data });
  assert.equal(a.replace(/pa[a-z0-9-]+/g, ''), plot({ type: 'network', data }).replace(/pa[a-z0-9-]+/g, ''));
  for (const m of a.matchAll(/cx="([^"]+)"/g)) assert.ok(+m[1] >= 0 && +m[1] <= 720, m[1]);
});

test('los tres nodos mayores llevan su nombre también en un lienzo angosto, rodeado de otros grandes', () => {
  const { spec } = gallery.find((g) => g.id === 'red');
  for (const width of [360, 560, 640]) {
    const svg = plot({ ...spec, width });
    for (const { id } of circles(svg).sort((a, b) => b.r - a.r).slice(0, 3)) assert.match(svg, new RegExp(`<text[^>]*data-node="${id}"`), `ancho ${width}: ${id}`);
  }
});
