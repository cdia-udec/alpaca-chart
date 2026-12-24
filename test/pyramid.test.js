// Pirámide de población: dos lados, tramos de edad irregulares (perYear), vistas por censo y desbordes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot } from '../src/index.js';
import { parseAge } from '../src/charts/pyramid.js';
import { currentView } from '../src/views-client.js';
import { flowGallery, poblacion2024 } from '../examples/specs-flow.js';
import { clean } from './helpers.js';

test('pyramid: two sides, ages in the middle (oldest on top), compare outline, percents; exactly 2 sexes', () => {
  const svg = plot({ type: 'pyramid', data: poblacion2024, age: 'edad', sex: 'sexo', value: 'personas' });
  assert.ok(svg.indexOf('>80+<') > 0 && svg.indexOf('>80+<') < svg.indexOf('>0-4<'), 'los mayores van arriba');
  const cmp = plot(flowGallery.find((g) => g.id === 'piramide-comparada').spec);
  assert.equal((cmp.match(/class="pa-compare"/g) || []).length, 2);
  assert.match(cmp, /%</);
  assert.throws(() => plot({ type: 'pyramid', data: [{ e: '0-4', s: 'A', v: 1 }, { e: '0-4', s: 'B', v: 1 }, { e: '0-4', s: 'C', v: 1 }], age: 'e', sex: 's', value: 'v' }), /exactamente 2/);
  const en = plot({ type: 'pyramid', data: poblacion2024, age: 'edad', sex: 'sexo', value: 'personas', labels: true, locale: 'en' });
  assert.match(en, /Population pyramid/);
  assert.ok(clean(en));
});

// Two censuses with different brackets: decennial with an open «70 y más» and
// an unknown-age row; quinquennial up to «80 y más».
const rows = (brackets, k = 1) => brackets.flatMap(([edad, n]) => [{ edad, sexo: 'H', n: n * k }, { edad, sexo: 'M', n: n * k * 1.02 }]);
const old = rows([['0-9', 2000], ['10-19', 1600], ['20-29', 1200], ['30-49', 1400], ['50-69', 600], ['70 y más', 100], ['Ignorada', 50]]);
const recent = rows([['0-4', 500], ['5-9', 520], ['10-14', 540], ['15-19', 560], ['20-39', 2300], ['40-59', 2100], ['60-79', 1200], ['80 y más', 300]]);
const base = { type: 'pyramid', age: 'edad', sex: 'sexo', value: 'n', percent: true, perYear: true, width: 720, locale: 'es' };

test('parseAge reads the usual bracket labels, months, «de … a …», «hasta» and touching ends', () => {
  const cases = [
    ['0-4', {}, { lo: 0, hi: 5 }], ['0 a 4 años', {}, { lo: 0, hi: 5 }], ['7–14', {}, { lo: 7, hi: 15 }],
    ['80 y más', {}, { lo: 80, open: true }], ['65 años y más', {}, { lo: 65, open: true }], ['80+', {}, { lo: 80, open: true }],
    ['Menos de 1', {}, { lo: 0, hi: 1 }], ['5', {}, { lo: 5, hi: 6 }], ['Ignorada', {}, { unknown: true }],
    ['de 7 a 15', {}, { lo: 7, hi: 16 }], ['de 7 a 15', { touching: true }, { lo: 7, hi: 15 }], ['0-4', { touching: true }, { lo: 0, hi: 4 }],
    ['Hasta 1 mes', { touching: true }, { lo: 0, hi: 1 / 12 }], ['De 1 a 3 meses', { touching: true }, { lo: 1 / 12, hi: 3 / 12 }],
    ['De 6 meses a 1 año', { touching: true }, { lo: 0.5, hi: 1 }], ['Menores de 6 meses', {}, { lo: 0, hi: 0.5 }], ['De 100 adelante', {}, { lo: 100, open: true }],
  ];
  for (const [label, opt, want] of cases) assert.deepEqual(parseAge(label, opt), want, label);
  assert.equal(parseAge('niños'), null);
  assert.equal(parseAge('de 15 a 15', { touching: true }), null);
});

test('perYear: bar height follows the bracket width, length the value per year of age', () => {
  const svg = plot({ ...base, data: old });
  // A right-side bar (barPath "right", radius 2): M x,y H x1−2 Q… V y1−2 Q… — read its box from its tooltip.
  const box = (age) => {
    const m = new RegExp(`data-tip="${age} · M[^"]*"><rect[^>]*/><path d="M([\\d.]+),([\\d.]+)H([\\d.]+)Q[^V]*V([\\d.]+)`).exec(svg);
    return { w: +m[3] + 2 - +m[1], h: +m[4] + 2 - +m[2] };
  };
  const a = box('0-9'), b = box('30-49');
  // 30-49 covers 20 years, 0-9 ten: twice as tall (each bar loses 1 px to the gap).
  assert.ok(Math.abs((b.h + 1) / (a.h + 1) - 2) < 0.02, `${a.h} vs ${b.h}`);
  // Per year of age: 2000 / 10 = 200 vs 1400 / 20 = 70.
  assert.ok(Math.abs(a.w / b.w - 200 / 70) < 0.05, `${a.w} vs ${b.w}`);
  assert.match(svg, /por año de edad/);
});

test('open bracket hatched and named; unknown age written apart, never spread; an unreadable bracket is an error', () => {
  const svg = plot({ ...base, data: old });
  assert.match(svg, /<pattern /);
  assert.match(svg, /data-dashed="1"/);
  assert.match(svg, />70 y más</);
  assert.match(svg, /Tramo abierto: dibujado de 70 a 100 años/);
  assert.match(svg, /Ignorada: H [\d,]+ ?% · M [\d,]+ ?% \(no se reparte entre los tramos\)/);
  // The unknown row is not an age bracket: no bar or tooltip for it.
  assert.ok(!/data-tip="Ignorada ·/.test(svg));
  // Un tramo ilegible detiene con un arreglo, no se descarta en silencio.
  const r = safePlot({ ...base, data: [...old, { edad: 'niños', sexo: 'H', n: 1 }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /niños/);
});

test('views: one group per census, shared scale, CSS switching, compare outline on top', () => {
  const spec = { ...base, compareData: recent, compareLabel: 'Censo 2024', views: [{ id: 'c1895', label: '1895', data: old }, { id: 'c2024', label: '2024', data: recent }] };
  const r = safePlot(spec);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.warnings, []);
  const svg = r.svg;
  assert.match(svg, /data-view="c1895"[^>]*data-views="c1895 c2024"|data-views="c1895 c2024"[^>]*data-view="c1895"/);
  assert.match(svg, /:not\(\[data-view="c2024"\]\) \.pv1\{display:none\}/);
  // The shared outline is drawn after both view groups (on top) and once.
  assert.equal((svg.match(/class="pa-compare"/g) || []).length, 2); // one path per side
  assert.ok(svg.lastIndexOf('class="pv1"') < svg.indexOf('class="pa-compare"'));
  // The unknown note lives only in the view that has it.
  const pv1 = svg.slice(svg.indexOf('class="pv1"'));
  assert.ok(!/no se reparte/.test(pv1.slice(0, pv1.indexOf('pa-compare'))));
  // Con var() en el tema y dos pieles, el rayado del tramo abierto también se dibuja.
  const v = (n, fb) => `var(${n}, ${fb})`;
  const skins = [{ theme: { surface: v('--paper', '#fbf7f1'), ink: v('--ink', '#2f2a24') } }, { when: 'html.c', theme: { surface: v('--paper', '#ffffff'), ink: v('--ink', '#10202f') } }];
  assert.doesNotThrow(() => plot({ ...spec, skins }));
});

test('viewSelector: rules keyed on an ancestor, readable by currentView', () => {
  const svg = plot({ ...base, views: [{ id: 'a', data: old }, { id: 'b', data: recent }], viewSelector: '#p:has(input[value={id}]:checked)' });
  assert.match(svg, /#p:has\(input\[value=b\]:checked\) \.pa-v-[\w]+ \.pv0\{display:none\}/);
  // currentView with a stub element: the selector matches → view "b".
  const fake = {
    matches: (sel) => sel.startsWith('svg[data-views]') ? true : sel.includes('value=b'),
    getAttribute: (k) => (k === 'data-views' ? 'a b' : k === 'data-view' ? 'a' : null),
    querySelectorAll: () => [{ textContent: svg.match(/<style>([\s\S]*?)<\/style>/)[1] }],
  };
  assert.equal(currentView(fake), 'b');
});

test('views without perYear must share brackets; views cannot change the frame', () => {
  const r = safePlot({ ...base, perYear: false, views: [{ id: 'a', data: old }, { id: 'b', data: recent }] });
  assert.equal(r.ok, false);
  assert.match(r.errors[0].fix, /perYear/);
  const same = plot({ ...base, perYear: false, views: [{ id: 'a', data: old }, { id: 'b', data: rows([['0-9', 1], ['10-19', 2], ['20-29', 3], ['30-49', 4], ['50-69', 5], ['70 y más', 6]]) }] });
  assert.match(same, />0-9</);
  // Una vista no puede cambiar el marco.
  assert.equal(safePlot({ ...base, views: [{ id: 'a', data: old }, { id: 'b', data: recent, perYear: false }] }).ok, false);
});

test('facet shares the value scale across pyramids (_domains)', () => {
  const data = [...old.map((r) => ({ ...r, yr: 'A' })), ...old.map((r) => ({ ...r, yr: 'B', n: r.n * 3 }))];
  const svg = plot({ type: 'pyramid', facet: 'yr', data, age: 'edad', sex: 'sexo', value: 'n', ageUnknown: 'Ignorada', width: 720 });
  const widest = (p) => Math.max(...[...p.matchAll(/<path d="M([\d.]+),[\d.]+H([\d.]+)/g)].map((m) => Math.abs(+m[2] - +m[1])));
  const [a, b] = svg.split('<svg x=').slice(1).map(widest);
  assert.ok(b > a * 2.5, `${a} vs ${b}`);
});

// A book of 1895: months under one year, brackets that touch, and an open end.
const book = [['Hasta 1 mes', 0, 1 / 12, 60], ['De 1 a 3 meses', 1 / 12, 3 / 12, 90], ['De 3 a 6 meses', 3 / 12, 6 / 12, 105], ['De 6 meses a 1 año', 0.5, 1, 200],
  ['De 1 a 7', 1, 7, 1500], ['De 7 a 15', 7, 15, 1600], ['De 15 a 25', 15, 25, 1700], ['De 25 a 50', 25, 50, 2600], ['De 50 a 80', 50, 80, 900], ['De 80 adelante', 80, null, 60]];
const bookRows = (f) => book.flatMap(([edad, d, h, n]) => ['H', 'M'].map((sexo) => ({ edad, sexo, n, d, ...f(d, h) })));
const tipBox = (svg, age, side = 'M') => {
  const m = new RegExp(`data-tip="${age} · ${side}[^"]*"><rect x="[\\d.]+" y="([\\d.]+)" width="[\\d.]+" height="([\\d.]+)"`).exec(svg);
  return { y: +m[1], h: +m[2] };
};

test('ageBounds "touching", "auto" and ageEnd draw the same brackets, with no subtraction', () => {
  const s = { ...base, ageFrom: 'd', ageMax: 100, height: 560 };
  const a = plot({ ...s, data: bookRows(() => ({})), ageFrom: undefined, ageBounds: 'touching' });
  const b = plot({ ...s, data: bookRows((d, h) => ({ t: h })), ageTo: 't', ageBounds: 'auto' });
  const c = plot({ ...s, data: bookRows((d, h) => ({ e: h })), ageEnd: 'e' });
  for (const age of ['De 7 a 15', 'De 15 a 25', 'Hasta 1 mes']) {
    assert.deepEqual(tipBox(a, age), tipBox(b, age), age);
    assert.deepEqual(tipBox(a, age), tipBox(c, age), age);
  }
  // 7 to 15 is 8 years: 8/10 of 15 to 25.
  const x = tipBox(a, 'De 7 a 15'), y = tipBox(a, 'De 15 a 25');
  assert.ok(Math.abs(x.h / y.h - 0.8) < 0.01, `${x.h} vs ${y.h}`);
  // An end past the next start still overlaps under "touching": an error, not a silent drawing.
  assert.throws(() => plot({ ...s, data: bookRows((d, h) => ({ t: h === null ? null : h + 1 })), ageTo: 't', ageBounds: 'touching' }), /se pisan/);
});

test('ageBounds "auto" reads a mixed table: inclusive unless it would overlap the next bracket', () => {
  const mixed = [['Menores de 1 año', 0, 1, 100], ['De 1 a 5 años', 1, 5, 400], ['De 6 a 9 años', 6, 9, 380], ['De 10 y más', 10, null, 2000]];
  const data = mixed.flatMap(([edad, d, t, n]) => ['H', 'M'].map((sexo) => ({ edad, sexo, n, d, t })));
  const svg = plot({ ...base, data, ageFrom: 'd', ageTo: 't', ageBounds: 'auto', ageMax: 40, height: 400 });
  // «Menores de 1» covers one year (0 to 1), «De 1 a 5» five (1 to 6).
  const a = tipBox(svg, 'Menores de 1 año'), b = tipBox(svg, 'De 1 a 5 años');
  assert.ok(Math.abs(b.h / a.h - 5) < 0.05, `${a.h} vs ${b.h}`);
  assert.throws(() => plot({ ...base, data, ageBounds: 'between' }), /ageBounds/);
});

test('overflow "mark": months do not set the common scale; the bar beyond is cut, tipped and labelled', () => {
  const data = bookRows(() => ({}));
  const s = { ...base, ageBounds: 'touching', ageMax: 100, height: 560, width: 720 };
  const fit = plot({ ...s, data });
  const mark = plot({ ...s, data, overflow: 'mark' });
  assert.doesNotMatch(fit, /pa-over/);
  assert.match(mark, /class="pa-over"/);
  // One tip per side for the four contiguous month bars, and the largest value written once per side.
  assert.equal((mark.match(/<path[^>]*class="pa-over"/g) || []).length, 2);
  assert.match(mark, /Se sale de la escala: dibujada hasta/);
  // Year-wide bars are longer under "mark" (the scale is no longer set by months).
  const w = (svg) => { const m = /data-tip="De 1 a 7 · M[^"]*"><rect[^>]*\/><path d="M([\d.]+),[\d.]+H([\d.]+)/.exec(svg); return +m[2] - +m[1]; };
  assert.ok(w(mark) > 2 * w(fit), `${w(fit)} vs ${w(mark)}`);
  // No bar crosses the frame.
  for (const m of mark.matchAll(/<path d="M([\d.]+),[\d.]+H([\d.]+)/g)) assert.ok(+m[2] <= 720, m[0]);
  // The marks take the skin colours like the bars (var() theme and sides, two skins).
  const v = (n, fb) => `var(${n}, ${fb})`;
  const skins = [{ theme: { surface: v('--paper', '#fbf7f1'), ink: v('--ink', '#2f2a24') }, colors: { H: v('--h', '#3344aa'), M: v('--m', '#cc2255') } }, { when: 'html.c', theme: { surface: v('--paper', '#ffffff'), ink: v('--ink', '#10202f') }, colors: { H: v('--h', '#112266'), M: v('--m', '#aa0033') } }];
  const sk = plot({ ...s, data, overflow: 'mark', skins, views: [{ id: 'a', data }] });
  assert.match(sk, /<path[^>]*class="pa-over"[^>]*style="fill:var\(--pa-s\d+\)"/);
});

test('a bar beyond a fixed xDomain is marked; views share one scale', () => {
  const v1 = bookRows(() => ({})), v2 = rows([['0-14', 3000], ['15-64', 6000], ['65 y más', 900]]);
  const svg = plot({ ...base, ageBounds: 'touching', views: [{ id: 'a', data: v1 }, { id: 'b', data: v2, ageBounds: 'inclusive' }], xDomain: [0, 0.01], height: 560 });
  assert.match(svg, /class="pa-over"/);
  const r = safePlot({ ...base, ageBounds: 'touching', overflow: 'mark', ageFrom: 'd', ageEnd: 'e', views: [{ id: 'a', data: bookRows((d, h) => ({ e: h })) }] });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.warnings, []);
});

// (de bugs-0.11.test.js, F1)

test('pirámide: edades y grupos larguísimos se recortan, sin barras de ancho negativo', () => {
  const long = 'x'.repeat(300);
  const svg = plot({ type: 'pyramid', data: [{ age: long, sex: 'M', v: 5 }, { age: long, sex: 'F', v: 4 }, { age: 'y', sex: 'M', v: 1 }], age: 'age', sex: 'sex', value: 'v' });
  assert.ok(!/ (width|height)="-/.test(svg) && svg.includes('…'));
  const g = plot({ type: 'pyramid', data: [{ age: '0-4', sex: 'Hombres ' + 'z'.repeat(200), v: 5 }, { age: '0-4', sex: 'Mujeres', v: 4 }], age: 'age', sex: 'sex', value: 'v' });
  assert.ok(!/<text[^>]*>[^<]*z{50}/.test(g));
});

test('pirámide: los errores no nombran un campo «undefined»', () => {
  const r = safePlot({ type: 'pyramid', data: [{ edad: '0-4', hombres: 5, mujeres: 6 }, { edad: '5-9', hombres: 7, mujeres: 8 }], age: 'edad' });
  assert.ok(!r.ok && !/undefined/.test(JSON.stringify(r.errors)), JSON.stringify(r.errors));
  for (const type of ['donut', 'treemap']) assert.ok(!/undefined/.test(JSON.stringify(safePlot({ type, data: [{ a: 'x', b: 'y' }, { a: 'z', b: 'w' }], label: 'a' }).errors)), type);
});

test('lint: avisa si los dos periodos no usan los mismos tramos de edad', () => {
  const mk = (ages, y) => ages.flatMap((e, i) => ['H', 'M'].map((s) => ({ e, s, y, n: 100 - i * 10 })));
  const now = mk(['0-4', '5-9', '10-14', 'Ignorada'], 2024), old = mk(['0-9', '10-14'], 1992), same = mk(['0-4', '5-9', '10-14'], 1992);
  const warn = (o) => (safePlot({ type: 'pyramid', age: 'e', sex: 's', value: 'n', data: now, ...o }).warnings || []).find((w) => w.code === 'pyramid-ages');
  assert.match(warn({ compareData: old }).message, /0-4, 5-9, 0-9/);
  assert.ok(warn({ data: [...now, ...old], time: 'y', compare: 1992 }));
  assert.ok(warn({ data: [...now, ...old], compareField: 'y', compare: 1992 }));
  assert.equal(warn({ compareData: same }), undefined, 'la edad ignorada no cuenta');
  assert.equal(warn({ compareData: old, perYear: true }), undefined, 'por año de edad sí se comparan');
});
