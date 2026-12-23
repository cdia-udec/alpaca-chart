// Interacción en el navegador: tooltips y crosshair (también en paneles de facet), oyentes
// que se sueltan, controles de tiempo, la página de toHTML y las vistas de alpaca-chart/views.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, toHTML, timeValues } from '../src/index.js';
import { attach, releaseChart, attachSource } from '../src/interact.js';
import { activeTip, currentView } from '../src/views-client.js';
import { tips } from './helpers.js';
import { controlMode, mergeView, withView } from '../src/runtime.js';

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

test('releaseChart: a redraw drops the previous listeners, and a release without renew drops the last ones', () => {
  const root = new EventTarget();
  const doc = new EventTarget();
  let calls = 0;
  for (let i = 0; i < 5; i++) {
    const { signal } = releaseChart(root, true);
    root.addEventListener('pointerenter', () => calls++, { signal });
    doc.addEventListener('keydown', () => calls++, { signal });
  }
  root.dispatchEvent(new Event('pointerenter'));
  doc.dispatchEvent(new Event('keydown'));
  assert.equal(calls, 2, 'only the last redraw listens');
  releaseChart(root);
  root.dispatchEvent(new Event('pointerenter'));
  doc.dispatchEvent(new Event('keydown'));
  assert.equal(calls, 2, 'nothing listens after update()/destroy()');
  assert.equal(root.__paAbort, null);
  assert.equal(releaseChart(null), null);
});

// ── Periodos, página y navegación ───────────────────────────────────────────
const regiones = [];
for (const r of ['Arica', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo', 'Valparaíso', 'Maule', 'Biobío'])
  for (let y = 2018; y <= 2025; y++) regiones.push({ region: r, año: y, pib: 10 + r.length * (y - 2017) });

test('time: un periodo a la vez, el último por defecto', () => {
  const spec = { type: 'bar', data: regiones, x: 'region', y: 'pib', time: 'año' };
  assert.deepEqual(timeValues(spec).slice(0, 2), [2018, 2019]);
  assert.match(plot(spec), />2025</);
  assert.match(plot({ ...spec, timeValue: 2019 }), />2019</);
});

test('toHTML incluye la biblioteca para sliders y navegación', () => {
  const html = toHTML({ type: 'treemap', data: regiones, path: ['region'], value: 'pib', time: 'año' });
  assert.match(html, /alpacaChart\.render/);
});

test('el color sigue a la entidad: entre periodos y al navegar por niveles', async () => {
  const { exportacionesAnuales: d } = await import('../examples/specs-more.js');
  const fillOf = (svg, name) => (new RegExp(`data-tip="${name}[^"]*"><rect[^>]*fill="(#[0-9A-F]{6})"`, 'i').exec(svg) || [])[1];
  const base = { type: 'treemap', data: d, path: ['sector', 'producto'], value: 'valor', time: 'año' };
  const a = fillOf(plot({ ...base, timeValue: 2018 }), 'Agro › Cerezas');
  const b = fillOf(plot({ ...base, timeValue: 2025 }), 'Agro › Cerezas');
  const top = fillOf(plot({ ...base, timeValue: 2025 }), 'Pesca y acuicultura › Salmón');
  const focused = fillOf(plot({ ...base, focus: ['Pesca y acuicultura'] }), 'Pesca y acuicultura › Salmón');
  assert.ok(a && a === b, `Agro cambió de color: ${a} → ${b}`);
  assert.ok(top && top === focused, `Pesca cambió de color al entrar: ${top} → ${focused}`);
});

// ── alpaca-chart/views: activeTip ───────────────────────────────────────────
function dom({ style = '', views = 'a b c', view = 'a', active = null }) {
  const mk = (attrs, parent) => {
    const a = new Map(Object.entries(attrs));
    const n = {
      parentNode: parent, getAttribute: (k) => (a.has(k) ? a.get(k) : null), hasAttribute: (k) => a.has(k), getAttributeNames: () => [...a.keys()],
      closest: (sel) => { for (let x = n; x; x = x.parentNode) if (x.matches && x.matches(sel)) return x; return null; },
    };
    return n;
  };
  const svg = mk({ 'data-views': views, 'data-view': view }, null);
  svg.matches = (sel) => (sel === 'svg[data-views]' ? true : active !== null && sel.includes(`value=${active}`));
  svg.querySelectorAll = (sel) => (sel === 'style' ? [{ textContent: style }] : []);
  const mark = mk({ 'data-tip': 'Arica\nA: 1', 'data-vtip-b': 'Arica\nB: 2', 'data-vtip-c': '' }, svg);
  mark.matches = () => false;
  const child = mk({}, mark);
  child.matches = () => false;
  return { svg, mark, child };
}
const selCss = '.pa-m{}.pa-vx .pv1,.pa-vx .pv2{display:none}#blk:has(input[value=b]:checked) .pa-vx .pv0{display:none}#blk:has(input[value=b]:checked) .pa-vx .pv1{display:inline}#blk:has(input[value=c]:checked) .pa-vx .pv0{display:none}';

test('alpaca-chart/views activeTip: the tooltip of the view shown, with viewSelector or data-view', () => {
  // CSS-only switching: the checked radio decides, data-view stays at the first view.
  assert.equal(activeTip(dom({ style: selCss, active: 'b' }).child), 'Arica\nB: 2');
  assert.equal(currentView(dom({ style: selCss, active: 'b' }).svg), 'b');
  assert.equal(activeTip(dom({ style: selCss, active: null }).mark), 'Arica\nA: 1');
  assert.equal(activeTip(dom({ style: selCss, active: 'c' }).mark), null); // no tip in that view
  // data-view switching (setView / bindViews).
  const dv = '.pa-vx:not([data-view="a"]) .pv0{display:none}';
  assert.equal(activeTip(dom({ style: dv, view: 'b' }).mark), 'Arica\nB: 2');
  assert.equal(activeTip(dom({ style: dv, view: 'a' }).mark), 'Arica\nA: 1');
  assert.equal(activeTip(null), null);
});

test('alpaca-chart/views activeTip on a real map with viewSelector: the selectors come from its <style>', () => {
  const geo = { paths: { a: 'M0,0L9,0L9,9Z', b: 'M10,0L19,0L19,9Z' } };
  const svg = plot({ type: 'choropleth', geo, data: [{ id: 'a', p: 1, q: 5 }, { id: 'b', p: 2, q: 6 }], key: 'id', value: 'p', views: [{ id: 'p' }, { id: 'q', value: 'q' }], viewSelector: '#m:has(input[value={id}]:checked)', labels: false, locale: 'en' });
  const style = /<style>(.*?)<\/style>/s.exec(svg)[1];
  const sels = [...style.matchAll(/(?:^|\})([^{}]+?) \.pv0\{display:none\}/g)].map((m) => m[1]);
  assert.equal(sels.length, 1);
  assert.match(sels[0], /input\[value=q\]:checked/);
});

// (de details.test.js, F1)

test('tooltip: fields y text desde las filas; replace, title, función y false', () => {
  const bar = (tooltip, data) => plot({ type: 'bar', x: 'r', y: 'v', locale: 'en', data, tooltip });
  assert.match(bar({ fields: ['rank', { field: 'share', label: 'Share', format: 'percent' }], text: 'note' }, [{ r: 'X', v: 3, share: 0.25, rank: 1, note: 'Line one\nLine two' }]), /data-tip="X\n3\nRank: 1\nShare: 25%\nLine one\nLine two"/);
  const data = [{ r: 'X', v: 3, name: 'Long name X' }];
  assert.match(bar({ title: 'name', replace: true, fields: ['v'] }, data), /data-tip="Long name X\nV: 3"/);
  assert.match(bar((d) => ({ title: d.row.name, lines: [...d.lines, 'extra'] }), data), /data-tip="Long name X\n3\nextra"/);
  assert.doesNotMatch(bar(false, data), /data-tip=/);
});

test('tooltip: un grupo muestra un campo solo si sus filas coinciden; sirve en scatter, pirámide, dona y sankey', () => {
  const t = tips(plot({ type: 'treemap', path: ['g', 'k'], value: 'v', tooltip: { text: 'd' }, data: [{ g: 'A', k: 'a1', v: 3, d: 'one' }, { g: 'A', k: 'a2', v: 2, d: 'two' }, { g: 'B', k: 'b1', v: 4, d: 'three' }] }));
  assert.ok(t.some((x) => /^A\n/.test(x) && !/one|two/.test(x)));
  assert.ok(t.some((x) => /A › a1[^]*one/.test(x)));
  assert.match(plot({ type: 'scatter', data: [{ x: 1, y: 2, n: 'P', a: 'x1.4' }], x: 'x', y: 'y', label: 'n', tooltip: { text: 'a' } }), /x1\.4/);
  assert.match(plot({ type: 'pyramid', data: [{ a: '0-4', s: 'M', v: 10, n: '10 people' }, { a: '0-4', s: 'F', v: 12, n: '12 people' }], age: 'a', sex: 's', value: 'v', tooltip: { text: 'n' } }), /10 people/);
  assert.match(plot({ type: 'donut', data: [{ l: 'a', v: 1, e: 'extra a' }, { l: 'b', v: 2 }], label: 'l', value: 'v', tooltip: { text: 'e' } }), /extra a/);
  assert.match(plot({ type: 'sankey', data: [{ f: 'a', t: 'b', v: 2, why: 'because' }], from: 'f', to: 't', value: 'v', tooltip: { text: 'why' } }), /because/);
});

test('tooltip: false y tooltip: [campos] valen en todos los tipos (cajas, dist, regresión, radar, cuerdas, gantt, flujo, kpi, nube)', () => {
  const rows = [{ g: 'A', a: 'x', v: 3, w: 1, note: 'hi' }, { g: 'A', a: 'y', v: 5, w: 2, note: 'hi' }, { g: 'B', a: 'x', v: 4, w: 3, note: 'hi' }, { g: 'B', a: 'y', v: 2, w: 5, note: 'hi' }];
  const specs = [
    { type: 'box', data: rows, x: 'g', y: 'v' }, { type: 'violin', data: rows, x: 'g', y: 'v' }, { type: 'point', data: rows, x: 'g', y: 'v' },
    { type: 'kde', data: rows, x: 'v', hue: 'g' }, { type: 'ecdf', data: rows, x: 'v', hue: 'g' },
    { type: 'regplot', data: rows, x: 'v', y: 'w' }, { type: 'residplot', data: rows, x: 'v', y: 'w' }, { type: 'jointplot', data: rows, x: 'v', y: 'w' }, { type: 'pairplot', data: rows, vars: ['v', 'w'] },
    { type: 'radar', data: rows, axis: 'a', value: 'v', series: 'g' }, { type: 'dumbbell', data: rows, x: 'a', y: 'v', series: 'g' },
    { type: 'chord', data: rows.map((r) => ({ from: r.g, to: r.a, value: r.v, note: r.note })), directed: true },
    { type: 'gantt', data: [{ task: 'T1', start: '2026-01-01', end: '2026-01-05', note: 'hi' }] },
    { type: 'flowchart', nodes: [{ id: 'a', label: 'A', note: 'hi' }, { id: 'b', label: 'B', note: 'hi' }], edges: [{ from: 'a', to: 'b' }] },
    { type: 'kpi', items: [{ label: 'Sales', value: 3, note: 'hi' }] },
    { type: 'wordcloud', data: rows.map((r, i) => ({ word: 'word' + i, n: r.v, note: r.note })), text: 'word', value: 'n' },
  ];
  for (const s of specs) {
    assert.ok(tips(plot(s)).length > 0, s.type);
    assert.equal(tips(plot({ ...s, tooltip: false })).length, 0, s.type);
    assert.ok(tips(plot({ ...s, tooltip: ['note'] })).some((t) => t.includes('Note: hi')), s.type);
  }
});

test('href: enlaces en treemap, nombres de barra y puntos; solo URLs seguras', () => {
  assert.match(plot({ type: 'treemap', data: [{ g: 'A', k: 'a', v: 1, u: '/a/' }], path: ['g', 'k'], value: 'v', href: 'u' }), /<a href="\/a\/"/);
  const bar = plot({ type: 'bar', horizontal: true, data: [{ r: 'Ok', v: 2, u: '/ok/' }, { r: 'Bad', v: 1, u: 'javascript:alert(1)' }], x: 'r', y: 'v', href: 'u' });
  assert.match(bar, /<a href="\/ok\/"/);
  assert.doesNotMatch(bar, /javascript:/);
  assert.match(plot({ type: 'scatter', data: [{ x: 1, y: 1, u: 'https://x.org/' }], x: 'x', y: 'y', href: 'u' }), /<a href="https:\/\/x\.org\/"/);
});

test('controles de tiempo: apagados salvo que se pidan (slider true/buttons/slider; controls: false)', () => {
  const cases = [[{ time: 'año' }, null], [{ type: 'line' }, null], [{ slider: true }, 'auto'], [{ slider: 'buttons' }, 'buttons'], [{ slider: 'slider' }, 'slider']];
  for (const [spec, want] of cases) assert.equal(controlMode(spec), want, JSON.stringify(spec));
  assert.equal(controlMode({ slider: true }, { controls: false }), null);
});

test('attachSource es una función autocontenida (toHTML sin bundle)', () => {
  assert.equal(typeof new Function(`return ${attachSource}`)(), 'function');
});

test('attachSource trae releaseChart; la vista del lector se junta y se aplica por panel', () => {
  assert.match(attachSource, /function releaseChart/);
  assert.deepEqual(mergeView({ sort: 'a', plots: [{ page: 2 }, {}] }, { plots: [{ sort: 'b' }, { page: 3 }] }), { sort: 'a', plots: [{ page: 2, sort: 'b' }, { page: 3 }] });
  assert.deepEqual(withView({ type: 'subplots', plots: [{ type: 'table' }, { type: 'bar' }] }, { plots: [{ page: 2 }, {}] }).plots, [{ type: 'table', page: 2 }, { type: 'bar' }]);
});

test('una marca chica se toma a unos px de distancia; una grande, no', () => {
  const { svg, tipEl } = setup();
  let size = 8;
  const dot = mockNode('circle', { attrs: { 'data-tip': 'Talca\nx: 3', fill: '#123456' }, classes: ['pa-m'], parent: svg });
  dot.getBoundingClientRect = () => ({ left: 100, top: 100, right: 100 + size, bottom: 100 + size, width: size, height: size });
  dot.closest = (q) => (q.includes('[data-tip]') ? dot : null);
  dot.querySelectorAll = () => [];
  dot.ownerSVGElement = svg;
  svg.contains = (n) => n === dot;
  globalThis.document.elementFromPoint = (x, y) => (Math.hypot(x - 104, y - 104) <= size / 2 ? dot : svg);
  const at = (x, y) => svg.handlers.pointermove({ target: svg, clientX: x, clientY: y });
  at(113, 104);
  assert.equal(tipEl.style.opacity, '1');
  at(140, 104);
  assert.equal(tipEl.style.opacity, '0');
  size = 60;
  at(136, 104);
  assert.equal(tipEl.style.opacity, '0');
});

test('leyenda: una clave fija se anuncia, sobrevive a un redibujo y Esc la suelta', () => {
  const key = () => mockNode('g', { attrs: { 'data-color': '#123456', 'data-value': 'A' }, classes: ['pa-key'] });
  const k = key(), { root, svg } = setup({ keys: [k] });
  assert.equal(k.getAttribute('aria-pressed'), 'false');
  k.handlers.click({});
  assert.equal(k.getAttribute('aria-pressed'), 'true');
  // Un redibujo: claves nuevas en el mismo contenedor.
  const k2 = key(), all = svg.querySelectorAll;
  svg.querySelectorAll = (sel) => (all(sel).length ? [k2] : []);
  root.__pa = false;
  attach(root);
  assert.equal(k2.getAttribute('aria-pressed'), 'true');
  let stopped = false;
  svg.handlers.keydown({ key: 'Escape', target: k2, stopPropagation() { stopped = true; } });
  assert.equal(k2.getAttribute('aria-pressed'), 'false');
  assert.ok(stopped);
});
