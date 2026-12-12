import { test } from 'node:test';
import assert from 'node:assert/strict';
import { num } from '../src/data.js';
import { formatCompact, formatNumber, isDateLike, parseDate, makeFormat } from '../src/format.js';
import { esc } from '../src/svg.js';

test('num: solo símbolos o hexadecimal no son números', () => {
  for (const s of [' ', '%', '$', '0x10', 'Infinity', '-', '']) assert.ok(Number.isNaN(num(s)), JSON.stringify(s));
  assert.equal(num('-$ 3.000'), -3000);
  assert.equal(num('12,5%'), 12.5);
  assert.equal(num('1.234,5'), 1234.5);
  assert.equal(num('1e3'), 1000);
});

test('formatCompact: el redondeo sube a la unidad siguiente', () => {
  assert.equal(formatCompact(999999), '1 M');
  assert.equal(formatCompact(-999999, 'en'), '−1M');
  assert.equal(formatCompact(1500), '1,5 mil');
});

test('formatNumber: magnitudes sobre 1e21 sin notación científica', () => {
  assert.ok(!/e/.test(formatNumber(1e21)));
});

test('fechas: rangos inválidos no son fechas', () => {
  for (const s of ['2020-21', '2024-13', '2024-02-31', '2024-00']) assert.equal(isDateLike(s), false, s);
  assert.equal(isDateLike('2024-02-29'), true);
  assert.equal(parseDate('2024-03'), Date.UTC(2024, 2, 1));
});

test('ticks: pasos minúsculos no colapsan en 0', () => {
  const f = makeFormat(undefined, 'en', [0, 2e-7]).tick(1e-7, [0, 1e-7, 2e-7]);
  assert.equal(f(1e-7), '0.0000001');
});

test('esc: quita caracteres prohibidos en XML', () => {
  assert.equal(esc('a\x00b\x0B<&>'), 'ab&lt;&amp;&gt;');
  assert.equal(esc('😀'), '😀');
});

test('parseDate: días del mes por aritmética, bisiestos y memo por texto', () => {
  assert.equal(parseDate('2024-02-29'), Date.UTC(2024, 1, 29));
  assert.ok(Number.isNaN(parseDate('2023-02-29')));
  assert.ok(Number.isNaN(parseDate('1900-02-29')));
  assert.equal(parseDate('2000-02-29'), Date.UTC(2000, 1, 29));
  assert.ok(Number.isNaN(parseDate('2024-04-31')));
  assert.equal(parseDate('2024-12-31'), Date.UTC(2024, 11, 31));
  // Años 0–99 se comportan como antes (Date.UTC los lleva a 19xx).
  assert.ok(Number.isNaN(parseDate('0000-02-29')));
  // La segunda lectura (desde el memo) da lo mismo, también para lo que no es fecha.
  for (const s of ['2024-02-29', '2024-13', '2024-03-01T10:00-03:00']) assert.ok(Object.is(parseDate(s), parseDate(s)));
});
