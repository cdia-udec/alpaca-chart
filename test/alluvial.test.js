import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, safePlot, lint } from '../src/index.js';

const rows = [
  ['1907', 'Europa', 60], ['1907', 'América', 35], ['1907', 'Asia', 5],
  ['1920', 'Europa', 50], ['1920', 'América', 45], ['1920', 'Asia', 5],
  ['1970', 'Europa', 30], ['1970', 'América', 60], ['1970', 'Asia', 10],
  ['2024', 'Europa', 5], ['2024', 'América', 90], ['2024', 'Asia', 0],
];
const data = rows.map(([y, s, v]) => ({ y, s, v }));
const spec = { type: 'alluvial', data, x: 'y', y: 'v', series: 's', scale: 'share', width: 640, locale: 'en' };

test('alluvial: one ribbon per series between neighbours, never across a break', () => {
  const svg = plot(spec);
  assert.equal((svg.match(/data-key="Europa:\d{4}→\d{4}"/g) || []).length, 3);
  const cut = plot({ ...spec, breaks: [{ before: '1970', label: 'New definition' }] });
  assert.equal((cut.match(/data-key="Europa:\d{4}→\d{4}"/g) || []).length, 2);
  assert.doesNotMatch(cut, /data-key="Europa:1920→1970"/);
  assert.match(cut, />New definition</);
  // a series at 0 arrives in a point: ribbon drawn, no node
  assert.match(svg, /data-key="Asia:1970→2024"/);
  assert.doesNotMatch(svg, /data-key="Asia:2024"/);
});

test('alluvial: shares in tooltips and end labels; vertical; deterministic', () => {
  const svg = plot(spec);
  assert.match(svg, /data-tip="Europa\n1907 → 1920: 60(\.0)?% → 50(\.0)?%/);
  assert.match(svg, />América</);
  const v = plot({ ...spec, width: 358, orientation: 'vertical' });
  assert.match(v, />2024</);
  assert.equal(plot(spec), plot(spec));
  assert.equal(safePlot({ type: 'alluvial', data, x: 'y', y: 'v' }).ok, false);
});

test('alluvial: var() colours change only colours', () => {
  const s = { ...spec, colors: { Europa: 'var(--eu, #19a17d)', América: 'var(--am, #6e86c8)' }, theme: { surface: 'var(--paper, #ffffff)', ink: 'var(--ink, #10202f)' } };
  for (const o of [{}, { orientation: 'vertical', width: 358 }, { scale: undefined }]) {
    const out = safePlot({ ...s, ...o });
    assert.equal(out.ok, true, JSON.stringify(out.errors));
  }
});
