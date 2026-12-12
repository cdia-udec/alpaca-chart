// JSON en atributos (data-cross, data-drill, data-near): comillas simples,
// sin &quot;, y < > & ' escapados como \u00XX dentro de las cadenas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot } from '../src/index.js';
import { el, json, jsonAttr } from '../src/svg.js';

const NASTY = [
  `'><script>alert(1)</script>`,
  `"' onmouseover='alert(1)`,
  'a & b &amp; c &#39; d',
  '</svg><img src=x onerror=alert(1)>',
  'línea\nnueva\ttab   \u0000 ￾￿',
  'suelto \uD800 y \uDC00 · par 😀',
  '\\u0027 ya escapado',
];

// Lo que haría el navegador: tomar el valor entre comillas simples y decodificar entidades.
const decode = (s) => s.replace(/&(#\d+|#x[\da-f]+|quot|amp|lt|gt|apos);/gi, (m, e) => {
  const named = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" }[e.toLowerCase()];
  if (named) return named;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1));
});
const valueOf = (attr, name) => {
  const m = new RegExp(` ${name}='([^']*)'`).exec(attr);
  assert.ok(m, `falta ${name}`);
  return JSON.parse(decode(m[1]));
};

test('jsonAttr: ida y vuelta exacta con cadenas maliciosas', () => {
  for (const s of NASTY) {
    const obj = { s, list: [s, 1, null, true], [s]: s };
    const a = jsonAttr('data-x', obj);
    assert.doesNotMatch(a.slice(9, -1), /[<>&'￾￿]/, a);
    // XML válido: sin controles ni sustitutos sueltos.
    assert.doesNotMatch(a, /[\x00-\x08\x0B\x0C\x0E-\x1F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    assert.deepEqual(valueOf(a, 'data-x'), obj);
  }
  // Sin nada que escapar, el JSON sale tal cual.
  assert.equal(jsonAttr('data-x', ['Agro', 'Fruta fresca']), ` data-x='["Agro","Fruta fresca"]'`);
});

test('json() dentro de el(): mismo atributo con comillas simples', () => {
  const s = el('g', { 'data-drill': json(NASTY), class: 'k' });
  assert.ok(s.startsWith(`<g data-drill='`));
  assert.deepEqual(valueOf(s, 'data-drill'), NASTY);
});

test('data-drill y data-cross sobreviven a nombres maliciosos', () => {
  const data = NASTY.flatMap((s, i) => [{ a: s, b: 'h' + i, v: 10 + i }, { a: s, b: s + '2', v: 5 }]);
  const tm = plot({ type: 'treemap', data, path: ['a', 'b'], value: 'v' });
  const drills = [...tm.matchAll(/data-drill='([^']*)'/g)].map((m) => JSON.parse(decode(m[1]))[0]);
  for (const s of NASTY) assert.ok(drills.includes(s.replace(/[\x00￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')) || drills.includes(s), s);
  const sb = plot({ type: 'sunburst', data, path: ['a', 'b'], value: 'v' });
  assert.ok(/data-drill='/.test(sb));
  assert.doesNotMatch(sb, /data-drill="/);
  const lines = plot({ type: 'line', data: NASTY.flatMap((s) => [2020, 2021, 2022].map((x, i) => ({ x, y: i + s.length, s }))), x: 'x', y: 'y', series: 's' });
  const m = /data-cross='([^']*)'/.exec(lines);
  assert.ok(m, 'falta data-cross');
  assert.doesNotMatch(m[1], /[<>&']/);
  assert.ok(JSON.stringify(JSON.parse(decode(m[1]))).includes('script'));
});
