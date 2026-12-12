// Regresiones de la revisión de código: `color` literal, títulos de eje en
// false, leyenda de la nube y nombres de lat/lon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';

const data = [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 1 }];

for (const type of ['scatter', 'line', 'bar', 'area']) {
  test(`${type}: \`color\` literal (#hex, rgb()) es el color de la serie única, no un campo`, () => {
    const hex = plot({ type, data, x: 'x', y: 'y', color: '#ff0000' });
    assert.ok(hex.includes('#ff0000'), 'usa el #hex');
    const rgb = plot({ type, data, x: 'x', y: 'y', color: 'rgb(255,0,0)' });
    assert.ok(rgb.includes('rgb(255,0,0)'), 'usa el rgb()');
  });
}

test('scatter: xLabel/yLabel false no dibujan "false"', () => {
  const svg = plot({ type: 'scatter', data, x: 'x', y: 'y', xLabel: false, yLabel: false });
  assert.ok(!/>false</.test(svg));
});

test('scatter: los rótulos de punto se escapan', () => {
  const svg = plot({ type: 'scatter', data: [{ x: 1, y: 2, n: 'A & "B" <c>' }, { x: 2, y: 1, n: 'd' }], x: 'x', y: 'y', label: 'n' });
  assert.ok(svg.includes('A &amp; &quot;B&quot; &lt;c&gt;'));
});

test('wordcloud: legend false quita la leyenda de grupos', () => {
  const words = [{ w: 'uno', v: 5, g: 'a' }, { w: 'dos', v: 3, g: 'b' }, { w: 'tres', v: 2, g: 'a' }];
  const a = plot({ type: 'wordcloud', data: words, text: 'w', value: 'v', series: 'g' });
  const b = plot({ type: 'wordcloud', data: words, text: 'w', value: 'v', series: 'g', legend: false });
  assert.ok(a.includes('class="pa-key'));
  assert.ok(!b.includes('class="pa-key'));
});
