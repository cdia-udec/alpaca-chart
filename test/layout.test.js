// Composición: facetas, formatos (aspect), refLines/annotations/xBands y lienzos extremos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, lint, safePlot } from '../src/index.js';
import { parseAspect, fitAspect } from '../src/aspect.js';
import { measure } from '../src/text.js';
import { clean } from './helpers.js';

const panelsOf = (svg) => svg.split('<svg x=').slice(1).map((p) => '<svg x=' + p);
const attr = (tag, name) => +(new RegExp(`\\s${name}="([\\d.-]+)"`).exec(tag) || [])[1];
const rootTag = (svg) => svg.slice(0, svg.indexOf('>'));
const gridYs = (p) => [...p.matchAll(/<line x1="[\d.]+" x2="[\d.]+" y1="([\d.]+)" y2="\1"/g)].map((m) => +m[1]);
const noNegative = (svg) => assert.ok(!/ (width|height)="-/.test(svg));

// Tres tasas laborales mensuales 2010–2026: niveles distintos y un shock.
function rates() {
  const rows = [], level = { Participación: 59, Ocupación: 54, Desocupación: 8 };
  for (let t = 2010 * 12, i = 0; t <= 2026 * 12 + 1; t++, i++) {
    const d = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
    for (const [s, b] of Object.entries(level)) {
      let v = b + Math.sin(i * 1.7 + b) * 0.6;
      if (d >= '2020-04' && d <= '2020-09') v += s === 'Desocupación' ? 5 : -10;
      rows.push({ d, s, v: +v.toFixed(1), note: s === 'Desocupación' ? '8,9 % · +0,2 pts' : '61,2 % · −0,4 pts en un año, la cifra más baja desde que hay registro' });
    }
  }
  return rows;
}
// Balanza por región: magnitudes distintas, una negativa, un año sin dato.
function balances() {
  const rows = [], mag = { Antofagasta: 4000, Biobío: 300, Metropolitana: -2500 };
  for (const [region, b] of Object.entries(mag)) for (let year = 2015; year <= 2024; year++)
    rows.push({ region, year, v: region === 'Biobío' && year === 2019 ? null : Math.round(b * (1 + Math.sin(year) * 0.3)) });
  return rows;
}

// ── facetas ─────────────────────────────────────────────────────────────────

test('facet: legend false oculta la leyenda común; los paneles con varias series no llevan rótulos finales', () => {
  const data = rates().map((r) => ({ ...r, g: r.d < '2018' ? 'Antes' : 'Después' }));
  const spec = { type: 'line', data, x: 'd', y: 'v', series: 's', facet: 'g', width: 720 };
  assert.match(plot(spec), /class="pa-legend"/);
  const off = plot({ ...spec, legend: false });
  assert.doesNotMatch(off, /class="pa-legend"|>Participación</);
});

test('facet: los paneles nunca bajan del mínimo de un gráfico ni se salen del ancho', () => {
  const data = [];
  for (const r of 'ABCDE') for (let y = 2020; y < 2024; y++) data.push({ r, y, v: y % 7 + r.charCodeAt(0) % 5 });
  for (const width of [720, 320]) {
    const panels = [...plot({ type: 'line', data, x: 'y', y: 'v', facet: 'r', columns: 5, width }).matchAll(/<svg x="([\d.]+)" y="[\d.]+" [^>]*?width="(\d+)"/g)];
    assert.ok(panels.length >= 5);
    for (const [, x, w] of panels) assert.ok(+x + +w <= width, `${x}+${w} > ${width}`);
  }
});

test('facet: panelNote nunca superpone paneles y deja los gráficos del mismo alto', () => {
  for (const width of [900, 358]) for (const columns of [1, 3]) {
    const svg = plot({ type: 'line', data: rates(), x: 'd', y: 'v', facet: 's', columns, width, panelNote: 'note', panelHeight: 128 });
    const ps = panelsOf(svg).map((p) => ({ y: attr(rootTag(p), 'y'), h: attr(rootTag(p), 'height'), top: attr(rootTag(p), 'data-pa-top') }));
    const ys = [...new Set(ps.map((p) => p.y))].sort((a, b) => a - b);
    for (const p of ps) {
      const below = ys.find((y) => y > p.y);
      if (below !== undefined) assert.ok(p.y + p.h <= below, `${width}/${columns}: panel en ${p.y} invade ${below}`);
    }
    assert.equal(new Set(ps.map((p) => p.top)).size, 1, 'misma cabecera en todos');
    assert.ok(Math.max(...ps.map((p) => p.y + p.h)) <= attr(rootTag(svg), 'height'));
  }
  // Una nota solo en algunos paneles no achica sus gráficos.
  const some = plot({ type: 'line', data: balances().map((r) => ({ ...r, n: r.region === 'Biobío' ? 'Sin dato en 2019' : null })), x: 'year', y: 'v', facet: 'region', panelNote: 'n', width: 900 });
  assert.equal(new Set(panelsOf(some).map((p) => { const g = gridYs(p); return Math.max(...g) - Math.min(...g); })).size, 1);
  assert.match(some, />Sin dato en 2019</);
});

test('facet sharey span (regresión): mismo intervalo en unidades y píxeles, cada panel con su piso', () => {
  for (const width of [900, 358]) {
    const svg = plot({ type: 'column', data: balances(), x: 'year', y: 'v', facet: 'region', sharey: 'span', width, columns: width < 400 ? 1 : 3 });
    const heights = panelsOf(svg).map((p) => +/<rect x="[\d.-]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)" fill="transparent"/.exec(p)[1]);
    assert.equal(new Set(heights).size, 1, `${width}: ${heights}`);
    assert.match(svg, />sin dato</, 'el faltante se escribe, no es una barra en cero');
  }
  const bars = plot({ type: 'column', data: balances(), x: 'year', y: 'v', facet: 'region', sharey: 'span', labels: false, width: 900 });
  const pxPerUnit = panelsOf(bars).map((p) => {
    const ticks = [...new Set(gridYs(p))].sort((a, b) => a - b);
    const labels = [...p.matchAll(/text-anchor="end">([^<]+)</g)].map((m) => +m[1].replace(/\./g, '').replace('−', '-'));
    return Math.round(((ticks.at(-1) - ticks[0]) / (Math.max(...labels) - Math.min(...labels))) * 1e4);
  });
  assert.equal(new Set(pxPerUnit).size, 1, `${pxPerUnit}`);
  // Líneas: una sola escala x, mismo intervalo y; un panel todo nulo no apaga span.
  const lines = plot({ type: 'line', data: rates(), x: 'd', y: 'v', facet: 's', columns: 1, sharey: 'span', width: 900, panelNote: 'note' });
  const widths = panelsOf(lines).map((p) => { const m = /<line x1="([\d.]+)" x2="([\d.]+)" y1="([\d.]+)" y2="\3"/.exec(p); return +m[2] - +m[1]; });
  assert.equal(new Set(widths).size, 1);
  const spans = panelsOf(lines).map((p) => { const t = [...p.matchAll(/paint-order="stroke" stroke-linejoin="round">(\d+)</g)].map((m) => +m[1]); return Math.max(...t) - Math.min(...t); });
  assert.equal(new Set(spans).size, 1);
  const withEmpty = [...balances(), { region: 'Ñuble', year: 2015, v: null }, { region: 'Ñuble', year: 2016, v: null }];
  const lows = panelsOf(plot({ type: 'line', data: withEmpty, x: 'year', y: 'v', facet: 'region', sharey: 'span', width: 900, columns: 4 }))
    .slice(0, 3).map((p) => /paint-order="stroke" stroke-linejoin="round">([^<]+)</.exec(p)[1]);
  assert.notEqual(lows[0], lows[2]);
});

test('facet: anotaciones de un panel; filas sin valor van a "(sin dato)", nunca "null"', () => {
  const data = [];
  for (const [k, b] of [['A', 8], ['B', 60]]) for (let t = 2010; t < 2020; t++) data.push({ k, t, v: b + Math.sin(t) * 2 });
  assert.equal((plot({ type: 'line', data, x: 't', y: 'v', facet: 'k', annotations: [{ x: 2015, label: 'Change', panel: 'B' }] }).match(/>Change</g) || []).length, 1);
  const svg = plot({ type: 'bar', data: [{ a: 'x', v: 1, f: null }, { a: 'y', v: 2 }, { a: 'z', v: 3, f: 'q' }], x: 'a', y: 'v', facet: 'f' });
  assert.ok(svg.includes('(sin dato)') && !/>(null|undefined)</.test(svg));
  assert.ok(!/: null|undefined/.test(svg.match(/<desc[^<]*/)[0]));
});

// ── refLines, annotations y xBands ──────────────────────────────────────────

test('refLines y annotations malformadas no lanzan ni dibujan NaN', () => {
  const rows = [{ a: 'x', v: 5 }, { a: 'y', v: 3 }];
  for (const refLines of [[{ y: 'abc' }, { y: 4, label: 'Meta' }], [{ x: 'abc', y: 'abc' }]])
    assert.ok(clean(plot({ type: 'bar', data: rows, x: 'a', y: 'v', refLines }).replace(/<style[\s\S]*?<\/style>/g, '')));
  const d = [{ a: '2020', v: 1 }, { a: '2021', v: 3 }];
  for (const type of ['bar', 'line', 'area', 'countplot']) for (const k of ['refLines', 'annotations'])
    for (const v of ['x', true, 5, [null], [{ x: '2020' }, null]])
      assert.doesNotThrow(() => plot({ type, data: d, x: 'a', y: 'v', [k]: v }), `${type} ${k} ${JSON.stringify(v)}`);
  assert.doesNotThrow(() => plot({ type: 'gantt', data: [{ task: 'a', start: '2020-01-01', end: '2020-02-01' }], refLines: [null, 5] }));
  assert.doesNotThrow(() => plot({ type: 'line', data: [{ a: 1, v: 1, f: 'p' }, { a: 2, v: 2, f: 'p' }], x: 'a', y: 'v', facet: 'f', annotations: [null, { x: 1 }] }));
});

test('xBands sombrea rangos en barras y líneas', () => {
  const bar = plot({ type: 'bar', data: ['Jan', 'Feb', 'Mar'].map((r, i) => ({ r, v: i + 1 })), x: 'r', y: 'v', sort: 'none', xBands: [{ from: 'Feb', to: 'Mar', label: 'Read' }] });
  assert.match(bar, /class="pa-xband"/);
  assert.match(bar, />Read</);
  assert.match(plot({ type: 'line', data: [2018, 2019, 2020].map((t, i) => ({ t, v: i })), x: 't', y: 'v', xBands: { from: 2019, to: 2020 } }), /class="pa-xband"/);
});

test('lienzo diminuto o textos larguísimos: ningún ancho o alto negativo', () => {
  noNegative(plot({ type: 'box', data: [{ c: 'a', v: 1, s: 'x' }, { c: 'b', v: 2, s: 'y' }], x: 'c', y: 'v', series: 's', width: 60, height: 40, title: 'Un título bastante largo', subtitle: 'sub', source: 'src' }));
});

// ── aspect ──────────────────────────────────────────────────────────────────

const regiones = ['Biobío', 'Araucanía', 'Ñuble', 'Maule', 'Los Ríos', 'Los Lagos'];
const ventas = regiones.map((region, i) => ({ region, ventas: 1240 - i * 150 }));
const canal = regiones.flatMap((region, i) => ['Tienda', 'Online', 'Mayorista'].map((c, j) => ({ region, canal: c, ventas: 300 + ((i * 37 + j * 91) % 260) })));
const serie = Array.from({ length: 24 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`)
  .flatMap((mes, i) => regiones.slice(0, 3).map((region, j) => ({ mes, region, ventas: 80 + j * 20 + Math.round(15 * Math.sin(i / 2 + j)) })));
const reclamos = [
  ['Retraso en la entrega del pedido', 412], ['Cobro duplicado en la tarjeta', 268], ['Producto distinto al solicitado', 201],
  ['Problemas para acceder a la cuenta', 176], ['Atención telefónica sin respuesta', 154], ['Devolución no procesada', 120], ['Boleta o factura con errores', 86],
].map(([motivo, casos]) => ({ motivo, casos }));
const SPECS = {
  bar: { type: 'bar', data: ventas, x: 'region', y: 'ventas', title: 'Biobío concentra el 30% de las ventas', source: 'datos ilustrativos' },
  barStack: { type: 'bar', data: canal, x: 'region', y: 'ventas', series: 'canal', stack: 'percent', horizontal: true, title: 'Composición por canal' },
  barLong: { type: 'bar', data: reclamos, x: 'motivo', y: 'casos', title: 'Casi tres de cada diez reclamos son por retrasos', highlight: 'Retraso en la entrega del pedido' },
  line: { type: 'line', data: serie, x: 'mes', y: 'ventas', series: 'region', title: 'Ventas mensuales', subtitle: 'Millones de pesos' },
  areaFacet: { type: 'area', data: serie, x: 'mes', y: 'ventas', facet: 'region', title: 'Tres regiones' },
  scatter: { type: 'scatter', data: Array.from({ length: 40 }, (_, i) => ({ x: i, y: (i * 7919) % 97, g: i % 2 ? 'A' : 'B' })), x: 'x', y: 'y', hue: 'g', title: 'Dispersión' },
  donut: { type: 'donut', data: ventas, label: 'region', value: 'ventas', title: 'Partes' },
  halfDonut: { type: 'donut', half: true, data: ventas.slice(0, 3), label: 'region', value: 'ventas', title: 'Media dona' },
  treemap: { type: 'treemap', data: canal, path: ['region', 'canal'], value: 'ventas', title: 'Treemap' },
  heatmap: { type: 'heatmap', data: ['Lun', 'Mar', 'Mié'].flatMap((d, i) => ['08', '10', '12'].map((h, j) => ({ dia: d, hora: h, n: 20 + ((i * 13 + j * 7) % 40) }))), x: 'hora', y: 'dia', value: 'n', title: 'Calor' },
  waffle: { type: 'waffle', data: ventas, series: 'region', value: 'ventas', title: 'Waffle' },
  choropleth: { type: 'choropleth', geo: 'chile', data: ventas, key: 'region', value: 'ventas', title: 'Mapa' },
};
const sizeOf = (svg) => {
  const m = /^<svg\b[^>]*?viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/.exec(svg);
  return { vx: +m[1], vy: +m[2], vw: +m[3], vh: +m[4], w: +m[5], h: +m[6] };
};

test('aspect: nombres, "W:H", números y valores inválidos', () => {
  const cases = [['16:9', 16 / 9], ['reel', 9 / 16], ['story', 9 / 16], ['4x5', 4 / 5], ['3/2', 1.5], [2, 2], ['1.5', 1.5], ['banana', null], [0, null], [1000, 4]];
  for (const [v, want] of cases) assert.equal(parseAspect(v), want, String(v));
});

test('aspect: proporción exacta del SVG en cada formato y tipo; los que respetan el alto no se encuadran', () => {
  const MODES = { '16:9': [960, 540], '4:3': [800, 600], '1:1': [720, 720], '4:5': [640, 800], reel: [540, 960] };
  for (const [mode, [W, H]] of Object.entries(MODES)) for (const [name, spec] of Object.entries(SPECS)) {
    const s = sizeOf(plot({ ...spec, aspect: mode }));
    assert.deepEqual([s.w, s.h], [W, H], `${name} ${mode}`);
    assert.ok(Math.abs(s.vw / s.vh - W / H) < 0.005, `${name} ${mode}: viewBox ${s.vw}×${s.vh}`);
    if (name !== 'choropleth' && name !== 'halfDonut') assert.deepEqual([s.vx, s.vy, s.vw, s.vh], [0, 0, W, H], `${name} ${mode}: encuadrado`);
  }
});

test('aspect: width o height solos escalan el formato; ambos mandan', () => {
  const size = (extra) => { const s = sizeOf(plot({ ...SPECS.bar, ...extra })); return [s.w, s.h]; };
  assert.deepEqual(size({ aspect: '16:9', width: 1280 }), [1280, 720]);
  assert.deepEqual(size({ aspect: '4:5', height: 1000 }), [800, 1000]);
  assert.deepEqual(size({ aspect: '16:9', width: 500, height: 500 }), [500, 500]);
  assert.deepEqual(size({ aspect: 2 }), [960, 480]);
  assert.deepEqual(size({ aspect: '21:9' }), [960, Math.round(960 / (21 / 9))]);
});

test('aspect: tablas y KPI lo ignoran y lint lo dice', () => {
  const t = { type: 'table', data: ventas };
  assert.equal(plot({ ...t, aspect: 'reel' }), plot(t));
  const k = { type: 'kpi', items: [{ label: 'Ventas', value: 1250 }] };
  assert.equal(plot({ ...k, aspect: '16:9' }), plot(k));
  const codes = (spec) => lint(spec).warnings.map((w) => w.code);
  assert.ok(codes({ ...t, aspect: 'reel' }).includes('aspect-ignored'));
  assert.ok(codes({ ...SPECS.bar, aspect: '16:9', width: 500, height: 400 }).includes('aspect-ignored'));
  assert.ok(codes({ ...SPECS.bar, aspect: 'banana' }).includes('aspect'));
  assert.deepEqual(codes({ ...SPECS.bar, aspect: 'reel' }).filter((c) => /aspect|unknown/.test(c)), []);
});

test('aspect: los formatos verticales se adaptan al teléfono (texto, etiquetas, leyenda, aluvial)', () => {
  const fs = (svg) => Math.max(...[...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]));
  assert.ok(fs(plot({ ...SPECS.bar, aspect: 'reel' })) > fs(plot({ ...SPECS.bar, aspect: '16:9' })));
  assert.equal(fs(plot({ ...SPECS.bar, aspect: 'reel', textScale: 1 })), fs(plot({ ...SPECS.bar, width: 540, height: 960 })));
  const reel = plot({ ...SPECS.barLong, aspect: 'reel' });
  assert.match(reel, />Atención telefónica sin respuesta</);
  assert.doesNotMatch(reel, /…</);
  assert.equal(plot({ ...SPECS.line, aspect: 'reel', legend: 'right', labels: false }), plot({ ...SPECS.line, aspect: 'reel', legend: 'bottom', labels: false }));
  const many = plot({ type: 'bar', data: Array.from({ length: 8 }, (_, i) => ({ c: 'C' + i, v: 10 + i })), x: 'c', y: 'v', aspect: 'reel' });
  assert.equal(new Set([...many.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*>C\d</g)].map((m) => +m[1])).size, 8, 'una fila por categoría');
  const al = { type: 'alluvial', data: ['2010', '2015', '2020'].flatMap((x, i) => ['A', 'B', 'C'].map((s, j) => ({ x, s, v: 10 + i * j }))), x: 'x', y: 'v', series: 's' };
  assert.equal(plot({ ...al, aspect: 'reel' }), plot({ ...al, width: 540, height: 960, orientation: 'vertical', textScale: 1.3 }));
});

test('aspect: en un reel ningún texto ni rectángulo se sale del lienzo', () => {
  for (const name of ['bar', 'barStack', 'barLong', 'line', 'scatter', 'donut', 'halfDonut', 'treemap', 'heatmap', 'waffle']) {
    const svg = plot({ ...SPECS[name], aspect: 'reel' });
    const { w: W, h: H } = sizeOf(svg);
    for (const m of svg.matchAll(/<text\b([^>]*)>([^<]*)</g)) {
      const at = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
      if (at.transform || at.x === undefined) continue;
      const x = +at.x, y = +at.y, size = +(at['font-size'] || 12);
      const tw = measure(m[2].replace(/&amp;/g, '&'), size, +(at['font-weight'] || 400)) / 1.05;
      const anchor = at['text-anchor'] || 'start';
      const x0 = anchor === 'end' ? x - tw : anchor === 'middle' ? x - tw / 2 : x;
      assert.ok(x0 >= -1 && x0 + tw <= W + 1 && y - size * 0.8 >= -1 && y <= H + 1, `${name}: «${m[2]}» se sale`);
    }
    for (const m of svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*>/g)) {
      if (/fill="transparent"/.test(m[0])) continue; // las áreas de tooltip pueden pasarse un poco
      const [x, y, w, h] = m.slice(1).map(Number);
      assert.ok(x >= -1 && y >= -1 && x + w <= W + 1 && y + h <= H + 1, `${name}: ${m[0]}`);
    }
  }
});

test('fitAspect: encuadra un SVG que no cupo, centrado y con el fondo cubierto', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300"><rect width="400" height="300" fill="#fff"/><circle cx="1" cy="1" r="1"/></svg>';
  const out = fitAspect(svg, 400, 400);
  assert.match(out, /viewBox="0 -50 400 400" width="400" height="400"/);
  assert.match(out, /<rect x="0" y="-50" width="400" height="400" fill="#fff"/);
  assert.match(fitAspect(svg, 600, 300), /viewBox="-100 0 600 300"/);
  assert.match(fitAspect(svg, 200, 300), /viewBox="0 -150 400 600" width="200" height="300"/);
  assert.match(fitAspect(svg, 400, 301), /viewBox="0 0 400 301"/); // medio píxel: se completa abajo
  assert.equal(fitAspect(svg, 400, 300), svg);
});

// const rows = [{ region: 'Biobío', sales: 1240 }, { region: 'Ñuble', sales: 830 }, { region: 'Maule', sales: 610 }];
const regiones2 = [];
for (const r of ['Arica', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo', 'Valparaíso', 'Maule', 'Biobío'])
  for (let y = 2018; y <= 2025; y++) regiones2.push({ region: r, año: y, pib: 10 + r.length * (y - 2017) });

test('facet: un panel por valor, con dominio compartido', () => {
  const svg = plot({ type: 'line', data: regiones2, x: 'año', y: 'pib', facet: 'region', columns: 4 });
  assert.equal((svg.match(/<svg /g) || []).length, 9); // raíz + 8 paneles
  assert.match(svg, /data-pa-type="facet"/);
});

test('títulos largos nunca se cortan y el margen se achica en móvil', () => {
  const title = 'Los usuarios de la aplicación móvil se multiplicaron por ciento setenta y seis en apenas cuatro años de operación';
  const svg = plot({ data: [{ a: 'x', b: 1 }, { a: 'y', b: 2 }], title, width: 360 });
  assert.ok(!svg.includes('…'));
  for (const w of title.split(' ')) assert.ok(svg.includes(w));
});

test('padding: 0 at the sides and 8 top/bottom by default; number, list or per side', () => {
  const svg = (p) => plot({ type: 'bar', data: [{ region: 'Biobío', sales: 1240 }, { region: 'Ñuble', sales: 610 }], x: 'region', y: 'sales', title: 'Biobío lidera', source: 'INE', ...(p === undefined ? {} : { padding: p }) });
  const titleX = (s) => +s.match(/<g class="pa-header"><text x="([\d.]+)" y="([\d.]+)"/)[1];
  const titleY = (s) => +s.match(/<g class="pa-header"><text x="([\d.]+)" y="([\d.]+)"/)[2];
  const srcX = (s) => +s.match(/<text x="([\d.]+)" y="[\d.]+"[^>]*text-anchor="end"[^>]*>Fuente/)[1];
  const d = svg();
  assert.equal(titleX(d), 0);
  assert.equal(srcX(d), 720);
  assert.equal(titleX(svg(24)), 24);
  assert.equal(srcX(svg(24)), 696);
  assert.equal(titleX(svg([10, 30])), 30);
  assert.equal(titleY(svg([10, 30])) - titleY(svg([0, 30])), 10);
  assert.equal(srcX(svg({ right: 12 })), 708);
  assert.equal(titleX(svg([0, 5, 0, 40])), 40);
});

test('dodge1D: guarda la separación, respeta el fondo y, si no cabe, parte desde arriba', async () => {
  const { dodge1D } = await import('../src/labels.js');
  const ys = (a) => a.map((it) => it.y);
  assert.deepEqual(ys(dodge1D([{ y: 10 }, { y: 50 }, { y: 90 }], 20, 0, 100)), [10, 50, 90]);
  assert.deepEqual(ys(dodge1D([{ y: 95 }, { y: 96 }, { y: 97 }], 20, 0, 100)), [60, 80, 100]);
  // No caben: ninguno queda sobre `top` (los mapas con rótulos al costado se salían por arriba).
  assert.deepEqual(ys(dodge1D([{ y: 5 }, { y: 6 }, { y: 7 }], 20, 10, 40)), [10, 30, 50]);
});

// ── facets: etiquetas del eje y y color del nombre de cada panel ──
const quarters = [];
const LEVEL = { Unemployment: 10.4, Participation: 50.4, Employment: 55.4 };
for (const s of Object.keys(LEVEL)) for (let y = 2010; y < 2026; y++) for (let m = 1; m <= 12; m++) quarters.push({ s, d: `${y}-${String(m).padStart(2, '0')}`, v: LEVEL[s] + 2 * Math.sin((y * 12 + m - 24121) / 9) });
const fl = { type: 'line', data: quarters, x: 'd', y: 'v', series: 's', facet: 's', columns: 1, legend: false, panelHeight: 140, width: 820, yFormat: (v) => `${Math.round(v)}%` };

test('facet: un panel deja espacio para sus etiquetas interiores del eje y, como un gráfico solo', () => {
  for (const sharey of ['span', false]) {
    const panels = plot({ ...fl, sharey }).split(/<svg x="/).slice(1);
    const starts = panels.map((p) => +/<path d="M([\d.]+),/.exec(p.slice(p.indexOf('pa-body')))[1]);
    panels.forEach((p, i) => {
      const labels = [...p.matchAll(/<g class="pa-axis pa-axis-y">(.*?)<\/g>/g)].flatMap((m) => [...m[1].matchAll(/<text x="([\d.]+)"[^>]*>([^<]+)</g)]);
      const right = Math.max(...labels.map((m) => +m[1] + measure(m[2], 12)));
      assert.ok(starts[i] > right, `sharey ${sharey}, panel ${i}: line at ${starts[i]}, labels end at ${right}`);
    });
    assert.equal(new Set(starts).size, 1, 'misma escala x en todos los paneles');
  }
});

test('facet: panelColor escribe el nombre de cada panel en el color de su serie (true, objeto o función)', () => {
  const titleFill = (svg) => [...svg.matchAll(/<g class="pa-header"><text [^>]*fill="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]]);
  const plain = titleFill(plot(fl));
  assert.equal(new Set(plain.map((t) => t[1])).size, 1, 'por defecto una tinta');
  const colors = { Unemployment: '#c0463c', Participation: '#2f6f4e', Employment: '#3a47b8' };
  const on = Object.fromEntries(titleFill(plot({ ...fl, colors, panelColor: true })));
  for (const k of Object.keys(colors)) assert.equal(on[k].toLowerCase(), colors[k], k);
  const fn = Object.fromEntries(titleFill(plot({ ...fl, panelColor: (k) => (k === 'Employment' ? '#111111' : null) })));
  assert.equal(fn.Employment, '#111111');
  assert.equal(fn.Unemployment, plain[0][1]);
  assert.match(Object.fromEntries(titleFill(plot({ ...fl, panelColor: { Participation: 'var(--rojo, #c0463c)' } }))).Participation, /#c0463c|var\(--rojo/);
  assert.ok(!lint({ ...fl, panelColor: true }).warnings.some((w) => w.code === 'unknown-option'));
});

test('lienzos muy bajos: el dibujo crece y ningún texto se sale ni se pisa', () => {
  const inside = (svg, id) => {
    const [x0, y0, w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number);
    const ys = [...svg.matchAll(/<text x="[-\d.]+" y="([-\d.]+)"/g)].map((m) => +m[1]);
    assert.ok(ys.length > 3 && ys.every((y) => y > y0 && y < y0 + h), `${id}: ${Math.max(...ys)} de ${y0 + h}`);
    return ys;
  };
  const E = [['Norte', 'Centro', 50], ['Centro', 'Sur', 40], ['Sur', 'Austral', 20], ['Norte', 'Sur', 15]].map(([from, to, value]) => ({ from, to, value }));
  for (const width of [720, 360]) inside(plot({ type: 'chord', data: E, title: 'Traslados', height: 120, width }), `chord ${width}`);
  const bar = plot({ ...SPECS.barLong, subtitle: 'Reclamos recibidos por motivo', source: 'datos ilustrativos', aspect: '16:9', width: 200 });
  inside(bar, 'bar 16:9');
  const { w, h } = sizeOf(bar);
  assert.deepEqual([w, h], [200, 113], 'la proporción pedida se mantiene');
  const names = [...bar.matchAll(/<text x="[-\d.]+" y="([\d.]+)"[^>]*text-anchor="end"[^>]*>/g)].map((m) => +m[1]).slice(0, 7);
  assert.ok(names.every((y, i) => !i || y - names[i - 1] >= 10.5), `filas: ${names}`);
});

test('barras horizontales: el nombre destacado, en negrita, cabe entero o se corta a tiempo', () => {
  for (const o of [{ width: 400, height: 150 }, { width: 720, highlight: 'Problemas para acceder a la cuenta' }]) {
    const svg = plot({ ...SPECS.barLong, ...o });
    const m = /<text x="([\d.]+)"[^>]*font-size="([\d.]+)" font-weight="600" text-anchor="end"[^>]*>([^<]+)</.exec(svg.slice(svg.indexOf('pa-body')));
    assert.ok(+m[1] - measure(m[3], +m[2], 600) >= -0.6, `${m[3]}: parte en ${+m[1] - measure(m[3], +m[2], 600)}`);
  }
});

test('empty: a title and one sentence instead of an error when there are no rows', () => {
  const spec = { type: 'bar', data: [], x: 'region', y: 'v', title: 'Regions over 2,000', locale: 'en' };
  assert.equal(safePlot(spec).ok, false);
  const r = safePlot({ ...spec, empty: 'No region passes 2,000' });
  assert.equal(r.ok, true);
  assert.match(r.svg, /Regions over 2,000/);
  assert.match(r.svg, /No region passes 2,000/);
  assert.equal(r.description, 'No region passes 2,000');
});

test('context: facet panels draw the other lines behind, false removes them', () => {
  const data = ['a', 'b', 'c'].flatMap((s, k) => [2021, 2022, 2023].map((year, i) => ({ s, year, v: (i + 1) * (k + 2) })));
  const spec = { type: 'line', data, x: 'year', y: 'v', facet: 's' };
  const paths = (svg) => (svg.match(/<path/g) || []).length;
  assert.ok(paths(plot(spec)) > paths(plot({ ...spec, context: false })));
});

test('foldSmall: tiles with no room for a name share one "+n" tile', () => {
  const data = [['A', 'x', 50], ['A', 'y', 30], ...Array.from({ length: 14 }, (_, i) => ['A', `n${i}`, 1]), ['B', 'z', 40]].map(([g, p, v]) => ({ g, p, v }));
  const spec = { type: 'treemap', data, path: ['g', 'p'], value: 'v', width: 400, height: 260 };
  assert.match(plot(spec), />\+\d+</);
  assert.doesNotMatch(plot({ ...spec, foldSmall: false }), />\+\d+</);
});
