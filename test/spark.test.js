import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot } from '../src/index.js';

const data = [2019, 2020, 2021, 2022, 2023].map((y, i) => ({ y, v: [10, 12, null, 11, 15][i] }));
const skins = [{ palette: ['#6e86c8'] }, { when: 'html.classic', palette: ['#0b3f8c'] }];

test('spark: any size, no chrome, own min–max scale', () => {
  const svg = plot({ type: 'spark', data, x: 'y', y: 'v', width: 108, height: 26, title: 'Sube', source: 'X' });
  assert.match(svg, /viewBox="0 0 108 26"/);
  assert.doesNotMatch(svg, /<text/); // no title, axes, labels or source drawn
  assert.match(svg, /aria-label="Sube"/); // the title stays for screen readers
  assert.ok(!/<title/.test(svg), 'no <title>: it would show a native tooltip over ours');
  // Min–max: the lowest point sits at the bottom edge of the plot area, the highest at the top.
  const ys = [...svg.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map((m) => +m[2]);
  assert.ok(Math.max(...ys) > 20 && Math.min(...ys) < 6);
});

test('spark: a null is a gap, the end dot marks the last value', () => {
  const svg = plot({ type: 'spark', data, x: 'y', y: 'v', width: 120, height: 30 });
  assert.equal((svg.match(/<path d="M[^"]*"[^>]*stroke=/g) || [])[0].split('M').length - 1, 2);
  assert.equal((svg.match(/<circle/g) || []).length, 1);
});

test('spark: one tooltip per x, shared scale for series', () => {
  const svg = plot({ type: 'spark', data, x: 'y', y: 'v', width: 120, height: 30, locale: 'en' });
  assert.equal((svg.match(/class="pa-m"/g) || []).length, 5);
  assert.match(svg, /data-tip="2021\n—"/);
  const two = plot({ type: 'spark', width: 120, height: 30, data: [1, 2, 3].flatMap((x) => [{ x, s: 'a', v: x }, { x, s: 'b', v: 4 - x }]), x: 'x', y: 'v', series: 's' });
  assert.equal((two.match(/stroke-linecap="round"/g) || []).length, 2);
  assert.match(two, /data-tip="1\na: 1\nb: 3"/);
});

test('spark: fill, aliases, skins, determinism', () => {
  assert.match(plot({ type: 'sparkline', data, x: 'y', y: 'v', fill: true }), /fill-opacity/);
  assert.match(plot({ type: 'spark', data, x: 'y', y: 'v', skins }), /html\.classic \.pa-skin-[a-z0-9]+\{[^}]*#0b3f8c/);
  assert.equal(plot({ type: 'spark', data, x: 'y', y: 'v' }), plot({ type: 'spark', data, x: 'y', y: 'v' }));
  assert.equal(safePlot({ type: 'spark', data, x: 'y', y: 'v' }).ok, true);
});

// Los números de un atributo `d` (sólo M/L absolutos) como pares [x, y].
const pts = (d) => [...d.matchAll(/([\d.-]+),([\d.-]+)/g)].map((m) => [+m[1], +m[2]]);
const strokeD = (svg) => /<path d="([^"]+)" fill="none"/.exec(svg)[1];

test('spark: the line fills the box, inset only by half the stroke and the end dot', () => {
  const rising = [1, 2, 3, 4, 5, 6].map((x) => ({ x, v: x * x }));
  for (const [width, height] of [[60, 16], [108, 26], [200, 40], [320, 60]]) {
    const svg = plot({ type: 'spark', data: rising, x: 'x', y: 'v', width, height });
    const p = pts(strokeD(svg));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const lw = 1.75, r = lw + 0.9;
    assert.ok(Math.abs(Math.min(...xs) - lw / 2) < 0.02, `left edge at half the stroke (${width}×${height})`);
    assert.ok(Math.abs(Math.max(...xs) - (width - r)) < 0.02, 'right: the end dot just fits');
    assert.ok(Math.abs(Math.max(...ys) - (height - lw / 2)) < 0.02, 'the minimum sits on the bottom edge');
    assert.ok(Math.abs(Math.min(...ys) - r) < 0.02, 'the maximum (the last value) leaves room for the dot');
  }
  // A last value in the middle: the dot needs no room above or below, the line touches both edges.
  const mid = [3, 9, 1, 8, 5].map((v, x) => ({ x, v }));
  const ys = pts(strokeD(plot({ type: 'spark', data: mid, x: 'x', y: 'v', width: 108, height: 26 }))).map((q) => q[1]);
  assert.ok(Math.abs(Math.min(...ys) - 0.875) < 0.02 && Math.abs(Math.max(...ys) - 25.125) < 0.02);
  // `padding` is air around the drawing.
  const padded = pts(strokeD(plot({ type: 'spark', data: mid, x: 'x', y: 'v', width: 108, height: 26, padding: 4 })));
  assert.ok(Math.abs(padded[0][0] - 4.875) < 0.02);
});

test('spark: the fill reaches the bottom edge, or the zero line when the series crosses 0', () => {
  const pos = [3, 9, 1, 8, 5].map((v, x) => ({ x, v }));
  const fillD = (svg) => /<path d="([^"]+)" fill="[^"]+" fill-opacity/.exec(svg)[1];
  const a = pts(fillD(plot({ type: 'spark', data: pos, x: 'x', y: 'v', fill: true, width: 108, height: 26 })));
  assert.equal(Math.max(...a.map((q) => q[1])), 26, 'no blank band under the wash');
  const neg = [3, -2, -5, 1, 4].map((v, x) => ({ x, v }));
  const svgN = plot({ type: 'spark', data: neg, x: 'x', y: 'v', fill: true, width: 108, height: 26 });
  const base = pts(fillD(svgN))[0][1];
  assert.ok(base > 6 && base < 20, 'the base is the zero line, inside the box');
  // `zero: true`: 0 enters the scale, and the base is the bottom.
  const z = plot({ type: 'spark', data: pos, x: 'x', y: 'v', fill: true, zero: true, width: 108, height: 26 });
  const zs = pts(strokeD(z)).map((q) => q[1]);
  assert.ok(Math.max(...zs) < 23.5, 'the minimum (1) no longer sits on the floor');
  assert.match(z, /aria-describedby/);
});
