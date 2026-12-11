// `groupTitles`: la franja de título de un grupo se suma a su área y no se le
// resta a sus teselas, así que cada tesela sigue midiendo su valor a una sola
// escala en todo el gráfico.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';

const data = [];
const groups = { A: [40, 25, 10, 5], B: [30, 12, 8], C: [20, 6, 4, 3], D: [9, 6], E: [3, 2] };
for (const [gname, vals] of Object.entries(groups)) vals.forEach((v, i) => data.push({ g: gname, m: `${gname}${i}`, v }));

const leafRects = (svg) => {
  const out = new Map();
  // cada hoja es un <g class="pa-m" data-tip="…"> con su <rect> primero
  for (const m of svg.matchAll(/<g class="pa-m"[^>]*data-tip="([^"]*)"[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
    const name = m[1].split(/&#10;|\n/)[0].split(' › ').pop();
    out.set(name, (+m[4]) * (+m[5]));
  }
  return out;
};

test('treemap: groupTitles draws one title per group', () => {
  const svg = plot({ type: 'treemap', data, path: ['g', 'm'], value: 'v', width: 720, height: 480, groupTitles: true });
  assert.equal((svg.match(/class="pa-band"/g) || []).length >= 4, true);
  assert.match(svg, />A</);
});

test('treemap: groupTitles keeps areas proportional across groups', () => {
  const svg = plot({ type: 'treemap', data, path: ['g', 'm'], value: 'v', width: 720, height: 480, groupTitles: true });
  const r = leafRects(svg);
  const val = new Map(data.map((d) => [d.m, d.v]));
  // las hojas grandes: los separadores (1–4 px) pesan poco en ellas
  const big = [...r.keys()].filter((k) => val.get(k) >= 10);
  assert.ok(big.length >= 4, `found ${big.length} large leaves`);
  const k = big.map((n) => r.get(n) / val.get(n));
  const spread = Math.max(...k) / Math.min(...k);
  assert.ok(spread < 1.12, `px² per unit varies ${spread.toFixed(3)}× across groups`);
});

test('treemap: no groupTitles, no bands', () => {
  const svg = plot({ type: 'treemap', data, path: ['g', 'm'], value: 'v', width: 720, height: 480 });
  assert.equal(/class="pa-band"/.test(svg), false);
});
