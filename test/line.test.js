// Líneas, áreas, dispersión (recortes y tendencias), marcas sueltas y spark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint, themes } from '../src/index.js';
import { measure } from '../src/text.js';
import { texts, tips, count, clean } from './helpers.js';

const circles = (svg) => [...svg.matchAll(/<circle[^>]*cx="([\d.-]+)" cy="([\d.-]+)"/g)].map((m) => [+m[1], +m[2]]);
const cross = (svg) => JSON.parse(svg.match(/data-cross='([^']*)'/)[1]);
const crossRect = (svg) => svg.match(/class="pa-cross" x="(-?[\d.]+)" y="[\d.]+" width="([\d.]+)"/).slice(1).map(Number);
const svgH = (svg) => +svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];
const years = (from, to, f) => Array.from({ length: to - from + 1 }, (_, i) => f(from + i, i));

// ── dominios, escalas log, intervalos ───────────────────────────────────────

test('xDomain/yDomain recortan: la línea con clipPath, los puntos fuera no se dibujan', () => {
  const line = plot({ type: 'line', xDomain: [2021, 2022], yDomain: [0, 5], data: [2019, 2020, 2021, 2022, 2023].map((x, i) => ({ x, y: i * 3 })), x: 'x', y: 'y' });
  assert.match(line, /<clipPath id="pa-clip-[^"]+"/);
  assert.match(line, /clip-path="url\(#pa-clip-/);
  const sc = circles(plot({ type: 'scatter', xDomain: [2, 3], yDomain: [0, 5], data: [{ a: 1, b: 2 }, { a: 2.5, b: 3 }, { a: 9, b: 30 }], x: 'a', y: 'b' }));
  assert.equal(sc.length, 1);
  const rows = [...Array(40)].map((_, i) => ({ a: i, b: i * 2 + ((i * 7) % 11) }));
  for (const type of ['regplot', 'jointplot']) {
    const c = circles(plot({ type, xDomain: [10, 20], yDomain: [0, 50], data: rows, x: 'a', y: 'b' }));
    assert.ok(c.every(([x, y]) => x >= 0 && x <= 720 && y >= 0 && y <= 520), type);
  }
});

test('regplot: ci true y 0.95 son el nivel 95 %, no 1 %', () => {
  const rows = [...Array(40)].map((_, i) => ({ a: i, b: i * 2 + ((i * 7) % 11) }));
  const bandH = (ci) => {
    const m = plot({ type: 'regplot', data: rows, x: 'a', y: 'b', ci }).match(/<path d="(M[^"]+)" fill="[^"]+" fill-opacity="0.16"/);
    const ys = [...m[1].matchAll(/,(-?[\d.]+)/g)].map((x) => +x[1]);
    return Math.max(...ys) - Math.min(...ys);
  };
  const ref = bandH(95);
  assert.equal(bandH(true), ref);
  assert.equal(bandH(0.95), ref);
});

test('yScale log: un cero queda como hueco, con ci no hay NaN; dispersión log con ceros', () => {
  const s = plot({ type: 'line', yScale: 'log', data: [{ x: 1, y: 0 }, { x: 2, y: 10 }, { x: 3, y: 1000 }], x: 'x', y: 'y' });
  assert.ok(clean(s) && texts(s).includes('10') && texts(s).includes('100'));
  const ci = [...Array(20)].map((_, i) => ({ x: 2000 + (i % 5), y: i % 7 === 0 ? 0.01 : 1 + (i % 4) }));
  assert.ok(clean(plot({ type: 'line', yScale: 'log', ci: true, data: ci, x: 'x', y: 'y' })));
  const spec = { type: 'scatter', data: [{ a: 0, b: 1 }, { a: 10, b: 20 }, { a: 100, b: 300 }], x: 'a', y: 'b', xScale: 'log', _domains: {} };
  const svg = plot(spec);
  assert.ok(clean(svg) && spec._domains.x[0] >= 1);
  assert.equal(count(svg, /class="pa-m"/g), 2, 'x = 0 no tiene posición en log');
  const xl = plot({ type: 'line', xScale: 'log', data: [1, 10, 100, 1000].map((x, i) => ({ x, y: i })), x: 'x', y: 'y' });
  assert.ok(clean(xl) && texts(xl).includes('100'));
});

test('band dibuja un intervalo dado tal cual, con su rótulo; campo inexistente es error', () => {
  const data = [2020, 2021, 2022].map((t, i) => ({ t, v: 10 + i, lo: 8 + i, hi: 13 + i }));
  const svg = plot({ type: 'line', data, x: 't', y: 'v', band: { lower: 'lo', upper: 'hi', label: '80% interval' }, crosshair: false, locale: 'en' });
  assert.match(svg, /80% interval/);
  assert.match(svg, /data-tip="2020\n10 \(8–13\)"/);
  assert.equal(safePlot({ type: 'line', data, x: 't', y: 'v', band: { lower: 'nope', upper: 'hi' } }).ok, false);
});

// ── series y datos vacíos ───────────────────────────────────────────────────

test('una serie sin datos no rompe; todo nulo o sin puntos válidos es PlotError con pista', () => {
  const data = [{ t: 2020, s: 'A', v: 1 }, { t: 2021, s: 'A', v: 2 }, { t: 2020, s: 'B', v: null }, { t: 2021, s: 'B', v: null }];
  assert.equal(count(plot({ type: 'line', data, x: 't', y: 'v', series: 's' }), /class="pa-endlabel"/g), 1);
  const t0 = Date.now();
  assert.throws(() => plot({ type: 'line', data: [{ t: '2024-01', v: null }], x: 't', y: 'v' }), (e) => e.name === 'PlotError' && /`v`/.test(e.message) && !!e.hint);
  assert.throws(() => plot({ type: 'scatter', data: [{ a: 'x', v: 'y' }], x: 'a', y: 'v' }), (e) => e.name === 'PlotError' && !!e.hint);
  for (const type of ['hist', 'ecdf']) assert.throws(() => plot({ type, data: [{ v: null }, { v: 'n/a' }], x: 'v' }), (e) => e.name === 'PlotError', type);
  assert.ok(Date.now() - t0 < 1000, 'sin bucle infinito');
});

test('área apilada con negativos: positivos y negativos se apilan por separado', () => {
  const data = ['A', 'B', 'C'].flatMap((s) => years(2018, 2021, (y) => ({ y, s, v: s === 'C' ? -20 : 30 })));
  const spec = { type: 'area', data, x: 'y', y: 'v', series: 's', _domains: {} };
  const svg = plot(spec);
  assert.ok(spec._domains.y[0] <= -20 && spec._domains.y[1] >= 60);
  assert.match(svg, /−20</);
  assert.ok(clean(plot({ ...spec, stack: 'percent' })));
});

test('un solo x queda centrado; el área de un x tiene ancho', () => {
  const svg = plot({ type: 'line', data: [{ m: '2024-03', a: 5 }], x: 'm', y: 'a' });
  const [rx, rw] = crossRect(svg);
  assert.ok(Math.abs(cross(svg)[0].x - (rx + rw / 2)) < 2);
  assert.ok(svg.includes('>mar 2024<'));
  const ar = plot({ type: 'area', data: [{ m: 2024, s: 'A', a: 5 }, { m: 2024, s: 'B', a: 3 }], x: 'm', y: 'a', series: 's' });
  const xs = ar.match(/<path d="(M[^"]*Z)"/)[1].match(/[MLH]([\d.]+)/g).map((t) => +t.slice(1));
  assert.ok(Math.max(...xs) - Math.min(...xs) > 20);
});

test('un punto aislado entre vacíos se dibuja aunque haya > 12 puntos', () => {
  const data = years(2000, 2019, (x, i) => ({ x, v: i === 9 || i === 11 ? null : 10 + i }));
  data[10].v = 50;
  assert.equal(count(plot({ type: 'line', data, x: 'x', y: 'v' }), /<circle/g), 2, 'el aislado + el final');
});

// ── etiquetas, anotaciones y muchas series ──────────────────────────────────

test('el primer punto no queda bajo una etiqueta interior del eje y; sin choque arranca en el borde, entero', () => {
  const data = ['A', 'B'].flatMap((s) => years(2018, 2025, (y) => ({ y, s, v: 100 + (y - 2018) * (s === 'A' ? 10 : 3) })));
  const svg = plot({ type: 'line', data, x: 'y', y: 'v', series: 's', index: true });
  assert.ok(cross(svg)[0].x > crossRect(svg)[0] + 19);
  const free = plot({ type: 'line', data: data.map((r) => ({ ...r, v: r.v + 7 })), x: 'y', y: 'v', series: 's' });
  const first = circles(free)[0][0];
  assert.ok(first >= 4.5 && first < 6, `el punto cabe en el dibujo: ${first}`);
  const bare = plot({ type: 'line', data: data.map((r) => ({ ...r, v: r.v + 7 })), x: 'y', y: 'v', series: 's', points: false });
  assert.ok(Math.abs(cross(bare)[0].x - (crossRect(bare)[0] + 4)) < 0.2, 'sin puntos, la línea parte en el borde');
});

test('una serie que termina antes lleva línea guía a su etiqueta', () => {
  const data = ['Full', 'Early'].flatMap((s) => years(2010, 2024, (y) => ({ y, s, v: (s === 'Full' ? 50 : 20) + y - 2010 }))).filter((r) => r.s === 'Full' || r.y <= 2016);
  const early = plot({ type: 'line', data, x: 'y', y: 'v', series: 's' }).match(/<g class="pa-endlabel">.*?<\/g>/g).find((g) => g.includes('>Early<'));
  assert.ok(early.includes('<path'));
});

test('rótulos de anotaciones cercanas no se superponen ni quedan cruzados por la línea de otro evento si hay lugar', () => {
  const data = years(2000, 2019, (y, i) => ({ y, v: 100 + i }));
  const svg = plot({ type: 'line', data, x: 'y', y: 'v', annotations: [{ x: 2007, label: 'Crisis' }, { x: 2008, label: 'Stimulus' }, { x: 2009, label: 'Recovery' }] });
  const box = (l, s = svg) => {
    const [, x, y, rest] = s.match(new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"([^>]*)>${l}<`)), w = measure(l, 11.5, 500);
    return { x0: /"end"/.test(rest) ? +x - w : +x, x1: /"end"/.test(rest) ? +x : +x + w, y: +y };
  };
  const b = ['Crisis', 'Stimulus', 'Recovery'].map((l) => box(l));
  for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.ok(b[i].x0 >= b[j].x1 || b[j].x0 >= b[i].x1 || Math.abs(b[i].y - b[j].y) >= 13);
  // Dos eventos pegados: el primero se escribe a la izquierda de su línea; el segundo, a la derecha.
  const two = plot({ type: 'line', data, x: 'y', y: 'v', annotations: [{ x: 2007, label: 'Nueva sucursal' }, { x: 2008, label: 'Cambio de ley' }] });
  assert.ok(box('Nueva sucursal', two).x1 < box('Cambio de ley', two).x0);
});

test('12 series largas a 260 px: el trazado no colapsa, las etiquetas no se salen y los grises van debajo', () => {
  const data = [];
  for (let k = 0; k < 12; k++) for (let y = 2015; y <= 2024; y++) data.push({ y, s: `A rather long series name number ${k + 1}`, v: k * 3 + y - 2015 });
  const svg = plot({ type: 'line', data, x: 'y', y: 'v', series: 's', height: 260 });
  const y0 = +svg.match(/class="pa-cross"[^>]*data-y0="([\d.]+)"/)[1], y1 = +svg.match(/class="pa-cross"[^>]*data-y1="([\d.]+)"/)[1];
  assert.ok(y1 - y0 >= 89);
  const ys = [...svg.matchAll(/<g class="pa-endlabel">.*?<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1]);
  assert.ok(ys.length > 0 && ys.every((y) => y <= y1 + 12 && y <= svgH(svg)));
  // Las series grises de desborde se dibujan primero (debajo de las de color).
  const at = (k) => svg.indexOf(`data-series="A rather long series name number ${k}"`);
  assert.ok(at(11) < at(1) && at(12) < at(1));
});

// ── opciones por serie y tooltips ───────────────────────────────────────────

test('lineWidths y points por serie; crosshair false escribe una columna de tooltip por x', () => {
  const data = years(1991, 2024, (y) => ({ y, s: 'Anual', v: 14 + Math.sin(y) }));
  for (const [s, a, b, v] of [['1991–2020', 1991, 2020, 14.1], ['2015–2024', 2015, 2024, 14.6]]) for (const y of [a, b]) data.push({ y, s, v });
  const spec = { type: 'line', data, x: 'y', y: 'v', series: 's', width: 640, crosshair: false };
  const group = (svg, s) => new RegExp(`<g class="pa-m" data-series="${s}"[^>]*>([\\s\\S]*?)</g>`).exec(svg)[1];
  const base = plot(spec);
  const wide = plot({ ...spec, lineWidths: { '1991–2020': 4, '2015–2024': 6 } });
  assert.match(group(wide, '1991–2020'), /stroke-width="4"/);
  assert.match(group(wide, '2015–2024'), /stroke-width="6"/);
  assert.equal(group(wide, 'Anual'), group(base, 'Anual'));
  assert.ok(lint({ ...spec, lineWidths: { Anual: -1 } }).errors.length > 0);
  const dots = (svg, s) => count(group(svg, s), /<circle/g);
  const listed = plot({ ...spec, points: ['Anual'] });
  assert.ok(dots(listed, 'Anual') > 30);
  assert.equal(dots(listed, '1991–2020'), 1, 'solo el marcador final');
  assert.equal(dots(plot({ ...spec, points: { '1991–2020': true } }), '1991–2020'), 3);
  assert.equal(plot({ ...spec, points: true }), plot({ ...spec, points: ['Anual', '1991–2020', '2015–2024'] }));
  // crosshair: false → un data-tip por x con todas las series.
  const two = plot({ type: 'line', data: [{ t: 2020, s: 'A', v: 1 }, { t: 2021, s: 'A', v: 2 }, { t: 2020, s: 'B', v: 2 }, { t: 2021, s: 'B', v: 1 }], x: 't', y: 'v', series: 's', crosshair: false });
  assert.deepEqual(tips(two), ['2020\nA: 1\nB: 2', '2021\nA: 2\nB: 1']);
  assert.doesNotMatch(two, /data-cross=/);
});

test('scatter: la tendencia usa un clipPath de id único; puntos huecos con filled; clave de tamaños en burbujas', () => {
  const d = [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 5 }];
  const id = (s) => s.match(/<clipPath id="(pa-clip-trend[^"]*)"/)[1];
  const a = plot({ type: 'scatter', data: d, x: 'x', y: 'y', trend: true, title: 'A' });
  const b = plot({ type: 'scatter', data: d, x: 'x', y: 'y', trend: true, title: 'B' });
  assert.ok(id(a) !== 'pa-clip-trend' && id(a) !== id(b) && a.includes(`url(#${id(a)})`));
  const hollow = plot({ type: 'scatter', data: [{ x: 1, y: 1, f: true }, { x: 2, y: 3, f: false }], x: 'x', y: 'y', filled: 'f' });
  assert.ok(hollow.match(/<circle[^>]*class="pa-m"[^>]*>/g).some((c) => c.includes(`fill="${themes.papel.surface}"`) && c.includes(`stroke="${themes.papel.categorical[0]}"`)));
  const bub = [10, 40, 90, 160, 330].map((p, i) => ({ x: i, y: i * i, p }));
  const n = count(plot({ type: 'bubble', data: bub, x: 'x', y: 'y', size: 'p' }).match(/<g class="pa-sizekey">.*?<\/g>/)[0], /<circle/g);
  assert.ok(n >= 2 && n <= 3);
  assert.ok(!plot({ type: 'bubble', data: bub, x: 'x', y: 'y', size: 'p', sizeKey: false }).includes('pa-sizekey'));
});

// ── marcas sueltas: censos irregulares ──────────────────────────────────────

const census = [[1854, 1439120], [1865, 1819223], [1875, 2075971], [1895, 2695625], [1907, 3231022], [1920, 3731573], [1930, 4287445], [1940, 5023539]]
  .map(([year, pop]) => ({ year, pop, figure: 'Final' }));
const withPrelim = [...census, { year: 1895, pop: 2712145, figure: 'Preliminary' }];
const loose = { type: 'line', data: census, x: 'year', y: 'pop', locale: 'en', width: 720, height: 360 };
// barPath (techo redondeado): M x0,base V… Q… H x1−r Q x1,…
const cols = (svg) => [...svg.matchAll(/<path d="M([\d.]+),[\d.]+V[\d.]+Q[^H"]*H[\d.]+Q([\d.]+),[^"]*"[^>]*fill="(?!none)/g)].map((m) => ({ x0: +m[1], x1: +m[2] }));

test('connect: false dibuja un punto por valor, sin línea, en su x verdadera', () => {
  const svg = plot({ ...loose, connect: false });
  const g = svg.match(/<g class="pa-m"[^>]*>([\s\S]*?)<\/g>/)[1];
  assert.ok(!/<path[^>]*fill="none"/.test(g));
  assert.equal(count(g, /<circle /g), 8);
  assert.match(svg, /Separate dots at their dates/);
  const xs = circles(svg).slice(0, 8).map((d) => d[0]);
  const per = (i, j) => (xs[j] - xs[i]) / (census[j].year - census[i].year);
  assert.ok(Math.abs(per(1, 2) - per(2, 3)) < 0.05, 'el espaciado sigue a los años');
  assert.ok(/fill="none"/.test(plot(loose)), 'las líneas conectadas no cambian');
});

test('mark: "column" dibuja columnas de ancho fijo en su x, que solo se angostan si se tocarían', () => {
  const svg = plot({ ...loose, mark: 'column', barWidth: 12 });
  const c = cols(svg);
  assert.equal(c.length, 8);
  for (const k of c) assert.ok(Math.abs(k.x1 - k.x0 - 12) < 0.05);
  assert.ok(c[0].x0 > 0 && c[7].x1 < 720);
  assert.match(svg, /Separate columns at their dates/);
  const n = cols(plot({ ...loose, mark: 'column', barWidth: 60, width: 358 }));
  for (let i = 1; i < n.length; i++) assert.ok(n[i].x0 > n[i - 1].x1, 'sin superposición');
  assert.ok(n[0].x1 - n[0].x0 < 60);
});

test('cifra punteada en la misma x: columna rayada al lado, anillo hueco alrededor', () => {
  const spec = { ...loose, data: withPrelim, series: 'figure', dashed: ['Preliminary'], dashedLabel: 'Preliminary' };
  const c = plot({ ...spec, mark: 'column' });
  assert.match(c, /data-dashed="1"/);
  assert.match(c, /fill="url\(#[^"]+-h0\)"/);
  assert.match(plot({ ...spec, connect: false }), /<circle [^>]*fill="none"[^>]*data-dashed="1"|fill="none"[^>]*data-dashed="1"/);
});

test('xTicks: "data" rotula cada censo; las anotaciones aceptan un rango; todo valida', () => {
  const ann = [{ x: 1879, to: 1884, label: 'War of the Pacific' }];
  const svg = plot({ ...loose, connect: false, xTicks: 'data', annotations: ann });
  for (const { year } of census) assert.ok(svg.includes(`>${year}<`), String(year));
  assert.match(svg, /<rect class="pa-xband"/);
  assert.match(svg, />War of the Pacific</);
  const r = safePlot({ ...loose, data: withPrelim, series: 'figure', mark: 'column', spans: true, xTicks: 'data', dashed: ['Preliminary'], annotations: ann });
  assert.ok(r.ok);
  assert.deepEqual(r.warnings.filter((w) => /Unknown option/.test(w.message)), []);
});

test('spans: cambio medio por año, cambio total o rangos propios', () => {
  const svg = plot({ ...loose, connect: false, spans: true });
  assert.equal(count(svg, /class="pa-span"/g), 7);
  assert.match(svg, /data-tip="1854–1865\n\+34,555 a year"/); // (1819223 − 1439120) / 11
  assert.match(plot({ ...loose, connect: false, spans: 'change' }), /data-tip="1854–1865\n\+380,103"/);
  const own = plot({ ...loose, connect: false, spans: [{ from: 1875, to: 1895, label: 'War in between' }] });
  assert.equal(count(own, /class="pa-span"/g), 1);
  assert.match(own, />War in between</);
  // Sin alto fijo, el SVG crece para los tramos.
  const free = { ...loose, height: undefined, connect: false };
  assert.ok(svgH(plot({ ...free, spans: true })) > svgH(plot(free)));
});

test('spans: "growth" escribe la tasa anual compuesta entre fechas exactas', () => {
  const data = [{ d: '1895-11-28', p: 2695625 }, { d: '1907-11-28', p: 3231022 }, { d: '1920-12-15', p: 3731573 }];
  const svg = plot({ type: 'line', data, x: 'd', y: 'p', mark: 'column', spans: 'growth', xFormat: 'year', xTicks: 'data', locale: 'es', width: 720 });
  assert.match(svg, /data-tip="1895–1907\n\+1,5.%.al año"/); // (3231022 / 2695625)^(1/12) − 1
  assert.match(svg, />1895</);
  assert.match(plot({ type: 'line', data, x: 'd', y: 'p', connect: false, spans: 'growth', locale: 'en' }), /\+1\.5% a year/);
});

test('spans en un teléfono: a lo más dos filas, y cada tramo conserva su corchete', () => {
  const data = Array.from({ length: 16 }, (_, i) => ({ y: 1865 + i * 10, p: 1e6 * (1 + i * 0.3) }));
  const svg = plot({ type: 'line', data, x: 'y', y: 'p', mark: 'column', spans: 'growth', width: 358 });
  const spans = [...svg.matchAll(/<g class="pa-span"[^>]*>([\s\S]*?)<\/g>/g)].map((m) => m[1]);
  assert.equal(spans.length, 15);
  const rowsY = new Set(spans.flatMap((s) => [...s.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => +m[1])));
  assert.ok(rowsY.size <= 4);
  for (const s of spans) assert.match(s, /<path d="M/);
});

// El sitio dibuja con dos skins de colores `var(--x, fallback)`: plotWithVars dibuja con
// los fallbacks y con sondas rgba() y exige que solo cambien colores. El patrón rayado
// se armaba distinto para hex y para rgba() y lanzaba.
test('marcas sueltas punteadas con colores var() y dos skins (regresión)', () => {
  const v = (name, fb) => `var(${name}, ${fb})`;
  const theme = (i) => ({ extends: 'papel', surface: v('--paper', ['#fbf7f1', '#ffffff'][i]), ink: v('--ink', ['#2f2a24', '#10202f'][i]), muted: v('--ink-3', ['#9d9284', '#8496a8'][i]), grid: v('--line-soft', ['#ebe2d3', '#eaeff5'][i]) });
  const skins = [
    { theme: theme(0), colors: { Final: v('--accent', '#5a6fae'), Preliminary: v('--accent', '#5a6fae') } },
    { when: 'html:not(.painted)', theme: theme(1), colors: { Final: v('--accent', '#0b3f8c'), Preliminary: v('--accent', '#0b3f8c') } },
  ];
  const spec = { ...loose, data: withPrelim, series: 'figure', dashed: ['Preliminary'], dashedLabel: 'Preliminary', crosshair: false, skins };
  for (const extra of [{ mark: 'column' }, { connect: false }, { mark: 'column', skins: skins.map(({ colors, ...s }) => s) }]) {
    const svg = plot({ ...spec, ...extra });
    assert.match(svg, extra.mark ? /<pattern / : /fill="none"[^>]*data-dashed="1"/);
  }
  assert.doesNotThrow(() => plot({ type: 'bar', data: [{ c: 'a', v: 1 }, { c: 'b', v: 2 }], x: 'c', y: 'v', dashed: ['b'], skins: skins.map(({ colors, ...s }) => s) }));
});

// ── spark ───────────────────────────────────────────────────────────────────

const sdata = [2019, 2020, 2021, 2022, 2023].map((y, i) => ({ y, v: [10, 12, null, 11, 15][i] }));
const pts = (d) => [...d.matchAll(/([\d.-]+),([\d.-]+)/g)].map((m) => [+m[1], +m[2]]);
const strokeD = (svg) => /<path d="([^"]+)" fill="none"/.exec(svg)[1];

test('spark: cualquier tamaño, sin adornos, un nulo es un hueco y un punto marca el último valor', () => {
  const svg = plot({ type: 'spark', data: sdata, x: 'y', y: 'v', width: 108, height: 26, title: 'Sube', source: 'X', locale: 'en' });
  assert.match(svg, /viewBox="0 0 108 26"/);
  assert.doesNotMatch(svg, /<text|<title/); // sin título visible ni <title> (taparía nuestro tooltip)
  assert.match(svg, /aria-label="Sube"/);
  assert.equal(strokeD(svg).split('M').length - 1, 2, 'el nulo corta la línea');
  assert.equal(count(svg, /<circle/g), 1);
  assert.equal(count(svg, /class="pa-m"/g), 5, 'un tooltip por x');
  assert.match(svg, /data-tip="2021\n—"/);
  const two = plot({ type: 'spark', width: 120, height: 30, data: [1, 2, 3].flatMap((x) => [{ x, s: 'a', v: x }, { x, s: 'b', v: 4 - x }]), x: 'x', y: 'v', series: 's' });
  assert.equal(count(two, /stroke-linecap="round"/g), 2);
  assert.match(two, /data-tip="1\na: 1\nb: 3"/);
});

test('spark: fill, alias sparkline y skins', () => {
  assert.match(plot({ type: 'sparkline', data: sdata, x: 'y', y: 'v', fill: true }), /fill-opacity/);
  const skins = [{ palette: ['#6e86c8'] }, { when: 'html.classic', palette: ['#0b3f8c'] }];
  assert.match(plot({ type: 'spark', data: sdata, x: 'y', y: 'v', skins }), /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#0b3f8c/);
});

test('spark: la línea llena la caja, con margen solo de medio trazo y del punto final; padding agrega aire', () => {
  const rising = [1, 2, 3, 4, 5, 6].map((x) => ({ x, v: x * x }));
  const lw = 1.75, r = lw + 0.9;
  for (const [width, height] of [[60, 16], [320, 60]]) {
    const p = pts(strokeD(plot({ type: 'spark', data: rising, x: 'x', y: 'v', width, height })));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    assert.ok(Math.abs(Math.min(...xs) - lw / 2) < 0.02 && Math.abs(Math.max(...xs) - (width - r)) < 0.02, `${width}×${height} x`);
    assert.ok(Math.abs(Math.max(...ys) - (height - lw / 2)) < 0.02 && Math.abs(Math.min(...ys) - r) < 0.02, `${width}×${height} y`);
  }
  const mid = [3, 9, 1, 8, 5].map((v, x) => ({ x, v }));
  const ys = pts(strokeD(plot({ type: 'spark', data: mid, x: 'x', y: 'v', width: 108, height: 26 }))).map((q) => q[1]);
  assert.ok(Math.abs(Math.min(...ys) - 0.875) < 0.02 && Math.abs(Math.max(...ys) - 25.125) < 0.02);
  assert.ok(Math.abs(pts(strokeD(plot({ type: 'spark', data: mid, x: 'x', y: 'v', width: 108, height: 26, padding: 4 })))[0][0] - 4.875) < 0.02);
});

test('spark: el relleno llega al borde inferior, o a la línea del cero si la serie lo cruza; zero: true', () => {
  const fillD = (svg) => /<path d="([^"]+)" fill="[^"]+" fill-opacity/.exec(svg)[1];
  const pos = [3, 9, 1, 8, 5].map((v, x) => ({ x, v }));
  const sp = { type: 'spark', x: 'x', y: 'v', fill: true, width: 108, height: 26 };
  assert.equal(Math.max(...pts(fillD(plot({ ...sp, data: pos }))).map((q) => q[1])), 26);
  const base = pts(fillD(plot({ ...sp, data: [3, -2, -5, 1, 4].map((v, x) => ({ x, v })) })))[0][1];
  assert.ok(base > 6 && base < 20, 'la base es el cero, dentro de la caja');
  const z = plot({ ...sp, data: pos, zero: true });
  assert.ok(Math.max(...pts(strokeD(z)).map((q) => q[1])) < 23.5);
});

const regiones = [];
for (const r of ['Arica', 'Tarapacá', 'Antofagasta', 'Atacama', 'Coquimbo', 'Valparaíso', 'Maule', 'Biobío'])
  for (let y = 2018; y <= 2025; y++) regiones.push({ region: r, año: y, pib: 10 + r.length * (y - 2017) });

test('etiquetas al final de TODAS las líneas, sin leyenda redundante', () => {
  const svg = plot({ type: 'line', data: regiones, x: 'año', y: 'pib', series: 'region', height: 460 });
  assert.equal((svg.match(/class="pa-endlabel"/g) || []).length, 8);
  assert.ok(!svg.includes('class="pa-legend"'));
});

test('spark tooltip: false writes no hover strips; bare stays minimal', () => {
  const d = Array.from({ length: 12 }, (_, i) => ({ x: 2010 + i, y: (i * i) % 7 }));
  const s = { type: 'spark', data: d, x: 'x', y: 'y', width: 108, height: 26 };
  assert.equal(count(plot(s), /fill="transparent"/g), 12);
  assert.equal(count(plot({ ...s, tooltip: false }), /fill="transparent"/g), 0);
  const bare = plot({ ...s, tooltip: false, bare: true });
  assert.doesNotMatch(bare, /<g\b|transparent|data-tip/);
  assert.ok(bare.length < 450, String(bare.length));
});

// ── Dispersión: rótulos, trayectorias, cuadrantes ───────────────────────────

const cloud = Array.from({ length: 1200 }, (_, i) => ({ a: (i * 37) % 101, b: (i * 53) % 97, g: 'ABC'[Math.floor(i / 400)], n: `n${i % 4}` }));

test('scatter: nombres repetidos no se rotulan solos; una nube densa entremezcla las series y se aclara', () => {
  const few = plot({ type: 'scatter', data: cloud.slice(0, 20), x: 'a', y: 'b' });
  assert.ok(!texts(few).some((t) => /^n\d$/.test(t)));
  const dense = plot({ type: 'scatter', data: cloud, x: 'a', y: 'b', series: 'g' });
  const op = +dense.match(/class="pa-m"[^>]*fill-opacity="([\d.]+)"|fill-opacity="([\d.]+)"/).slice(1).find(Boolean);
  assert.ok(op < 0.9, String(op));
});

test('scatter: `connect` une en el orden del campo y rotula los extremos; `quadrants` y `annotations`', () => {
  const data = [[2002, 3, 1], [2000, 1, 4], [2001, 2, 9]].map(([t, x, y]) => ({ t, x, y }));
  const svg = plot({ type: 'scatter', data, x: 'x', y: 'y', connect: 't' });
  const xs = svg.match(/class="pa-link" d="([^"]+)"/)[1].match(/[\d.]+(?=,)/g).map(Number);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2]);
  assert.ok(texts(svg).includes('2000') && texts(svg).includes('2002'));
  const q = plot({ type: 'scatter', data, x: 'x', y: 'y', quadrants: { labels: ['AI', 'AD', 'BI', 'BD'] }, annotations: [{ x: 2, y: 9, label: 'pico' }], refLines: [{ x: 'mean' }], locale: 'en' });
  for (const t of ['AI', 'AD', 'BI', 'BD', 'pico']) assert.ok(texts(q).includes(t), t);
  assert.match(q, /Mean/);
});

test('area `stack: "center"`: sin eje y, valores reales en el tooltip; mediana sin el intervalo de la media', () => {
  const data = years(2000, 2005, (t, i) => ['A', 'B'].map((s, k) => ({ t, s, v: 10 + i * (k + 1) }))).flat();
  const r = safePlot({ type: 'area', data, x: 't', y: 'v', series: 's', stack: 'center' });
  assert.ok(r.ok);
  assert.equal(cross(r.svg)[0].v[0][3], '10');
  const rep = years(2000, 2003, (t) => [1, 2, 3, 50].map((v) => ({ t, v }))).flat();
  assert.match(JSON.stringify(cross(plot({ type: 'line', data: rep, x: 't', y: 'v', aggregate: 'sum', errorbar: 'ci' }))[0]), /"56"/);
});

test('más series que colores en angosto: cada línea con su nombre, sin una leyenda de grises', () => {
  const data = Array.from({ length: 25 }, (_, k) => years(2000, 2010, (t, i) => ({ t, s: `Comuna ${k + 1}`, v: k * 20 + i }))).flat();
  const svg = plot({ type: 'line', data, x: 't', y: 'v', series: 's', width: 360 });
  assert.equal(count(svg, /class="pa-key/g), 0);
  assert.equal(count(svg, /class="pa-endlabel"/g), 25);
});

test('una serie que terminó antes lleva guía punteada; `band.label` va con la opacidad de la banda', () => {
  const data = [...years(2000, 2010, (t, i) => ({ t, s: 'A', v: 10 + i })), ...years(2000, 2004, (t) => ({ t, s: 'B', v: 14 }))];
  assert.equal(count(plot({ type: 'line', data, x: 't', y: 'v', series: 's' }), /stroke-dasharray="1 4"/g), 1);
  const svg = plot({ type: 'line', data: years(2000, 2005, (t) => ({ t, v: 5, l: 4, h: 6 })), x: 't', y: 'v', band: { lower: 'l', upper: 'h', label: 'IC' } });
  assert.match(svg.match(/<g class="pa-legend">.*?IC</s)[0], /fill-opacity="0.3"/);
});

test('spark de 5000 puntos: una franja de tooltip por píxel, no por dato', () => {
  const svg = plot({ type: 'spark', data: Array.from({ length: 5000 }, (_, x) => ({ x, y: Math.sin(x / 90) })), x: 'x', y: 'y' });
  assert.ok(count(svg, /class="pa-m"/g) <= 122 && svg.length < 40000);
});

test('nombres largos que se recortan igual conservan el final; con xDomain la cifra final es la última visible', () => {
  const long = Array.from({ length: 6 }, (_, k) => years(2000, 2010, (t, i) => ({ t, s: `Servicio de Salud número ${k + 1}`, v: k * 20 + i }))).flat();
  const names = [...plot({ type: 'line', data: long, x: 't', y: 'v', series: 's', width: 720 }).matchAll(/class="pa-endlabel">(?:<path[^>]*>)?<text[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.equal(new Set(names).size, 6);
  const svg = plot({ type: 'line', data: years(2000, 2010, (t, i) => ({ t, v: 10 + i * i })), x: 't', y: 'v', xDomain: [2000, 2005] });
  assert.match(svg.match(/class="pa-endlabel">.*?<\/g>/)[0], />35</);
  assert.ok(!texts(svg).includes('100'));
});

test('área apilada: una serie que termina antes no cae a cero', () => {
  const data = [2018, 2019, 2020, 2021, 2022].flatMap((a, i) => [{ a, s: 'Larga', v: 10 + i }, ...(i < 3 ? [{ a, s: 'Corta', v: 5 + i }] : [])]);
  const { svg, description } = safePlot({ type: 'area', stack: true, data, x: 'a', y: 'v', series: 's' });
  assert.ok(!/Corta[^.]*\b0\b/.test(description), description);
  assert.ok(!tips(svg).some((t) => /2022[\s\S]*Corta: 0/.test(t)));
});

test('refLines sólo con x: una línea vertical con su rótulo', () => {
  const svg = plot({ type: 'line', data: [2018, 2019, 2020, 2021].map((a, v) => ({ a, v })), x: 'a', y: 'v', refLines: [{ x: 2020, label: 'Ley' }] });
  assert.ok(texts(svg).includes('Ley'));
});

test('tabla ancha: highlight y exclude reciben el nombre del campo', () => {
  const s = { type: 'line', data: [['m', 'revenue', 'costs', 'tax'], [2020, 10, 5, 2], [2021, 12, 6, 3]], x: 'm', y: ['revenue', 'costs', 'tax'] };
  assert.match(plot({ ...s, highlight: 'costs' }), /#DC008D/i);
  assert.ok(texts(plot({ ...s, exclude: ['costs'] })).includes('Revenue'));
});

test('bump y slope: un valor que falta no es un cero, y sin ninguno hay un error, no un dibujo roto', () => {
  const data = [['A', 2020, 10], ['A', 2022, 25], ['B', 2020, 20], ['B', 2022, 15], ['C', 2020, 30], ['C', 2022, null]].map(([p, a, v]) => ({ p, a, v }));
  assert.ok(!/C[^.;,]*\b0\b|−100/.test(safePlot({ type: 'slope', data, x: 'a', y: 'v', series: 'p' }).description));
  for (const type of ['bump', 'slope']) assert.equal(safePlot({ type, data: data.map((r) => ({ ...r, v: null })), x: 'a', y: 'v', series: 'p' }).svg, null);
});

test('lint: un streamgraph no dibuja negativos y lo dice', () => {
  const data = [1, 2, 3].flatMap((a) => [{ a: 2000 + a, s: 'P', v: a }, { a: 2000 + a, s: 'N', v: -a }]);
  assert.ok(lint({ type: 'streamgraph', data, x: 'a', y: 'v', series: 's' }).warnings.some((w) => w.code === 'negative'));
});
