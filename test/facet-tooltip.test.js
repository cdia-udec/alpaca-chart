// Tooltips en paneles (facet), bloque de claves al pie del tooltip y barra de
// color abajo por omisión.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';
import { attach } from '../src/interact.js';

// ── Un DOM mínimo: lo justo para que attach() corra y responda al puntero ──

/** Matriz de pantalla de un <svg> corrido en (ox, oy), sin escala. */
const ctm = (ox, oy) => ({ a: 1, d: 1, e: ox, f: oy, inverse: () => ({ a: 1, d: 1, e: -ox, f: -oy }) });

function mockNode(tag, { attrs = {}, classes = [], parent = null, keys = [] } = {}) {
  const n = {
    tagName: tag, attrs: { ...attrs }, parentNode: parent, parentElement: parent, children: [], style: {}, innerHTML: '', textContent: '',
    classList: { set: new Set(classes), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); }, toggle() {} },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    querySelector() { return null; },
    querySelectorAll(sel) { return sel === '.pa-key[data-color]' || sel === '.pa-key' ? keys : []; },
    closest() { return null; },
    addEventListener(type, fn) { (this.handlers ||= {})[type] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 }),
    get offsetWidth() { return 150; },
    get offsetHeight() { return 60; },
  };
  return n;
}

function setup({ keys = [] } = {}) {
  globalThis.document = { createElement: (t) => mockNode(t), createElementNS: (_, t) => mockNode(t) };
  globalThis.getComputedStyle = () => ({ position: 'relative', getPropertyValue: () => '' });
  const root = mockNode('figure');
  const svg = mockNode('svg', { attrs: { 'data-pa-type': 'facet' }, classes: ['pa-chart'], keys });
  svg.getScreenCTM = () => ctm(0, 0);
  svg.createSVGPoint = () => ({ x: 0, y: 0, matrixTransform(m) { return { x: this.x * m.a + m.e, y: this.y * m.d + m.f }; } });
  root.querySelector = (sel) => (sel === 'svg.pa-chart' ? svg : null);
  attach(root);
  const tipEl = root.children.find((c) => c.getAttribute('role') === 'tooltip');
  return { root, svg, tipEl };
}

test('facet: el crosshair de un panel corrido lee la x de ese panel y dibuja en él', () => {
  const { svg, tipEl } = setup();
  // Un panel (svg anidado) corrido 400 px a la derecha y 100 hacia abajo.
  const panel = mockNode('svg', { parent: svg });
  panel.getScreenCTM = () => ctm(400, 100);
  const cross = [
    { x: 10, t: 'Enero', v: [['Ventas', '#2F5597', 50, '10']] },
    { x: 100, t: 'Febrero', v: [['Ventas', '#2F5597', 60, '20']] },
    { x: 200, t: 'Marzo', v: [['Ventas', '#2F5597', 70, '30']] },
  ];
  const rect = mockNode('rect', { attrs: { 'data-cross': JSON.stringify(cross), 'data-y0': '0', 'data-y1': '120' }, classes: ['pa-cross'], parent: panel });
  rect.ownerSVGElement = panel;
  // El puntero en x = 500 de la página es x = 100 del panel: «Febrero».
  // (Con las coordenadas del SVG raíz caía en x = 500 → «Marzo», el último).
  svg.handlers.pointermove({ target: rect, clientX: 500, clientY: 150 });
  assert.match(tipEl.innerHTML, /Febrero/);
  assert.doesNotMatch(tipEl.innerHTML, /Marzo/);
  // El realce (línea vertical y puntos) va dentro del panel, en su x.
  const overlay = panel.children.find((c) => c.tagName === 'g');
  assert.ok(overlay, 'el overlay se mueve al panel');
  assert.match(overlay.innerHTML, /x1="100"/);
  // Las series del crosshair forman el bloque de claves.
  assert.match(tipEl.innerHTML, /pa-tip-key/);
});

test('facet: la capa densa (pa-near) busca el punto en las coordenadas de su panel', () => {
  const { svg, tipEl } = setup();
  const panel = mockNode('svg', { parent: svg });
  panel.getScreenCTM = () => ctm(300, 0);
  const pts = [[20, 20, 'Uno', '#2F5597'], [120, 40, 'Dos', '#2F5597']];
  const rect = mockNode('rect', { attrs: { 'data-near': JSON.stringify(pts) }, classes: ['pa-near'], parent: panel });
  rect.ownerSVGElement = panel;
  svg.handlers.pointermove({ target: rect, clientX: 421, clientY: 41 });
  assert.match(tipEl.innerHTML, /Dos/);
  assert.equal(panel.children.find((c) => c.tagName === 'g')?.innerHTML.includes('cx="120"'), true);
});

test('tooltip: las líneas «Serie: valor» de una clave de la leyenda van al pie, con su color', () => {
  const key = mockNode('g', { attrs: { 'data-color': '#2F5597', 'data-value': 'Hombres' }, classes: ['pa-key'] });
  const { svg, tipEl } = setup({ keys: [key] });
  const mark = mockNode('rect', { attrs: { 'data-tip': '2012\nHombres: 76,1\nDiferencia: +5,5' }, classes: ['pa-m'] });
  mark.closest = (sel) => (sel === '[data-tip]' ? mark : null);
  svg.handlers.pointermove({ target: mark, clientX: 100, clientY: 100 });
  const html = tipEl.innerHTML;
  assert.ok(html.indexOf('Diferencia') < html.indexOf('pa-tip-key'), 'la línea común va antes');
  assert.ok(html.indexOf('pa-tip-key') < html.indexOf('Hombres'), 'la clave va al pie');
  assert.match(html, /background:#2F5597/);
  // Más ancho que antes: un mínimo cómodo y un tope mayor.
  assert.match(tipEl.style.cssText, /min-width:min\(180px/);
  assert.match(tipEl.style.cssText, /max-width:min\(340px/);
});

test('facet: cada panel lleva su propio crosshair, en coordenadas de su panel', () => {
  const data = [];
  for (const r of ['A', 'B', 'C']) for (let m = 1; m <= 6; m++) data.push({ mes: `2024-0${m}`, v: m * (r.charCodeAt(0) - 60), r });
  for (const type of ['line', 'area']) {
    const svg = plot({ type, data, x: 'mes', y: 'v', facet: 'r', columns: 3 });
    const panels = svg.match(/<svg x="[\d.]+" y="[\d.]+"/g) || [];
    assert.equal(panels.length, 3, type);
    const crosses = [...svg.matchAll(/class="pa-cross" x="(-?[\d.]+)"/g)].map((m) => +m[1]);
    assert.equal(crosses.length, 3, type);
    // Las tres capas empiezan en el mismo x: cada una mide desde el origen de su panel.
    assert.ok(crosses.every((x) => x === crosses[0]), type);
  }
});

// ── Barra de color ─────────────────────────────────────────────────────────

const cells = [];
for (const d of ['Lun', 'Mar', 'Mié']) for (const h of ['08', '10', '12']) cells.push({ d, h, v: d.length * +h + (h === '12' ? 40 : 0) });
const legendY = (svg) => +/<g class="pa-legend">[\s\S]*?<rect x="[\d.]+" y="([\d.]+)" width="([\d.]+)" height="10" rx="3" fill="url\(#/.exec(svg)[1];
const rampW = (svg) => +/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="10" rx="3" fill="url\(#/.exec(svg)[1];
const cellsTop = (svg) => Math.min(...[...svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="[\d.]+" rx="3" fill="#/g)].map((m) => +m[1]));

test('heatmap: la barra de color va abajo por omisión, ancha y con marcas', () => {
  const svg = plot({ type: 'heatmap', data: cells, x: 'h', y: 'd', value: 'v', source: 'datos' });
  assert.ok(legendY(svg) > cellsTop(svg), 'la barra queda bajo las celdas');
  assert.ok(rampW(svg) >= 200, `ancha: ${rampW(svg)}`);
  // Más marcas que los dos extremos.
  const legend = /<g class="pa-legend">([\s\S]*?)<\/g>\s*(<text|<\/svg|<g)/.exec(svg)?.[1] ?? svg;
  const ticks = (legend.match(/<line /g) || []).length;
  assert.ok(ticks >= 3, `marcas: ${ticks}`);
  // No choca con la fuente: la barra termina antes de la línea de fuente.
  const srcY = +/<text x="[\d.]+" y="([\d.]+)"[^>]*text-anchor="end"[^>]*>Fuente/.exec(svg)[1];
  assert.ok(legendY(svg) + 10 + 15 < srcY, 'la barra y sus marcas quedan sobre la fuente');
});

test('heatmap y corr: `legend: "top"` sigue dejando la barra arriba', () => {
  const top = plot({ type: 'heatmap', data: cells, x: 'h', y: 'd', value: 'v', legend: 'top' });
  assert.ok(legendY(top) < cellsTop(top));
  const rows = Array.from({ length: 30 }, (_, i) => ({ a: i, b: i * 2 + (i % 3), c: 30 - i }));
  const corr = plot({ type: 'corr', data: rows });
  const corrTop = plot({ type: 'corr', data: rows, legend: 'top' });
  assert.ok(legendY(corr) > legendY(corrTop));
});

test('choropleth: la barra de una escala numérica va bajo el mapa; `legend: "top"` la sube', () => {
  const data = [{ region: 'Biobío', v: 8.3 }, { region: 'Ñuble', v: 9.1 }, { region: 'Maule', v: 7.2 }, { region: 'Araucanía', v: 7.7 }, { region: 'Los Lagos', v: 4.6 }];
  const mapLegendY = (svg) => {
    const m = /<g transform="translate\(0,([\d.]+)\)"><g class="pa-legend pa-map-legend">/.exec(svg);
    return m ? +m[1] : 0;
  };
  const down = plot({ type: 'choropleth', geo: 'chile', data, key: 'region', value: 'v' });
  assert.ok(mapLegendY(down) > 300, 'la barra baja bajo el mapa');
  const up = plot({ type: 'choropleth', geo: 'chile', data, key: 'region', value: 'v', legend: 'top' });
  assert.equal(mapLegendY(up), 0);
  assert.match(up, /pa-map-legend/);
});
