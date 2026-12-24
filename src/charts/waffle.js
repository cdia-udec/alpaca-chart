// Waffle: una cuenta hecha cuadros. Cada cuadro es una unidad (una fila, o
// `unit` unidades de `value`), así que la parte se lee como un número de cosas y
// no sólo como una proporción. Los cuadros se llenan por filas, de izquierda a
// derecha, la serie más grande primero; con `facet`, una pared por valor.
//
// Si el total no cabe (más de `maxSquares` cuadros), cada cuadro pasa a valer
// una cantidad redonda (`unit`) y la leyenda lo dice; los cuadros por serie se
// reparten por restos mayores, así que siempre suman el total redondeado.
import { tipper } from '../tooltip.js';
import { sum } from '../stats.js';
import { el, g, pd, text } from '../svg.js';
import { makeFormat, pct } from '../format.js';
import { seriesColors } from '../theme.js';
import { ensureData, requireField, num, fieldsOf, fieldKind, PlotError, highlightSet, seriesField } from '../data.js';
import { createFrame } from '../frame.js';
import { skippedText } from '../hierarchy.js';
import { esEn as T, say } from '../i18n.js';

const NICE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];

export function waffle(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const TT = tipper(spec, data, locale);
  const fields = fieldsOf(data);
  const series = seriesField(spec) ?? spec.label ?? spec.x ?? fields.find((f) => fieldKind(data, f) === 'category');
  requireField(data, series, 'series');
  const valueF = spec.value ?? (typeof spec.y === 'string' ? spec.y : null);
  if (valueF) requireField(data, valueF, 'value');

  // Cuenta por serie: suma de `value`, o una unidad por fila.
  const tot = new Map();
  let skipped = 0;
  for (const r of data) {
    const k = String(r[series]);
    const v = valueF ? num(r[valueF]) : 1;
    if (!Number.isFinite(v) || v < 0) { if (v < 0 || v === Infinity) skipped++; continue; }
    tot.set(k, (tot.get(k) || 0) + v);
  }
  let keys = [...tot.keys()];
  if (Array.isArray(spec.order)) keys = [...spec.order.map(String).filter((k) => tot.has(k)), ...keys.filter((k) => !spec.order.map(String).includes(k))];
  else if (spec.sort !== 'none') keys.sort((a, b) => tot.get(b) - tot.get(a) || (a < b ? -1 : 1));
  const total = keys.reduce((s, k) => s + tot.get(k), 0);
  if (!(total > 0)) throw new PlotError(T(locale, 'El waffle no tiene nada que contar.', 'The waffle has nothing to count.'), T(locale, 'Pasa filas, o un campo `value` con números positivos.', 'Pass rows, or a `value` field with positive numbers.'));

  // Valor de cada cuadro. En una grilla de paneles, el del panel con el total
  // mayor: mismo cuadro, mismo tamaño y mismas columnas en todos.
  if (spec._domains) spec._domains.v = [0, total];
  const ref = Math.max(total, spec._vDomain?.[1] ?? 0);
  // Tope de cuadros: un `unit` diminuto (1e-6) o `maxSquares` enorme no deben agotar la memoria.
  const maxSq = Math.min(10000, Math.max(1, +spec.maxSquares || 400));
  // Fracciones que suman 1 (o cantidades chicas con decimales): cuadros de 0,1 · 0,01 · 0,001, hasta cien.
  const tiny = ref < 10 && [...tot.values()].some((v) => !Number.isInteger(v)) ? [0.001, 0.01, 0.1].find((u) => ref / u <= Math.min(100, maxSq) + 1e-9) : undefined;
  const unit0 = spec.unit ?? tiny ?? NICE.find((u) => ref / u <= maxSq) ?? Math.ceil(ref / maxSq);
  const unit = +unit0 > 0 ? Math.max(+unit0, ref / 10000) : NICE.find((u) => ref / u <= maxSq) ?? Math.ceil(ref / maxSq);
  const exact = keys.map((k) => tot.get(k) / unit);
  const squares = exact.map(Math.floor);
  let left = Math.round(total / unit) - sum(squares);
  exact.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { squares[i]++; left--; } });
  const n = sum(squares), nRef = Math.max(n, Math.round(ref / unit));

  const fmt = makeFormat(spec.format ?? 'number', locale, [...tot.values()]);
  const share = (v) => pct((v / total) * 100, locale, { decimals: 1, trim: true });
  const hl = highlightSet(spec);
  const { colorOf } = seriesColors({ spec, theme, keys, hl, single: false });
  const unitTxt = unit === 1 ? '' : T(locale, `1 cuadro = ${fmt(unit)}`, `1 square = ${fmt(unit)}`);
  const legend = [
    // Una categoría que no llega a un cuadro lo dice: no tiene marca que buscar.
    ...keys.map((k, i) => ({ label: `${k} · ${fmt(tot.get(k))}${!squares[i] && tot.get(k) > 0 ? T(locale, ' (menos de 1 cuadro)', ' (under 1 square)') : ''}`, color: colorOf(k), shape: squares[i] ? 'square' : 'none', value: k })),
    ...(unitTxt ? [{ label: unitTxt, color: theme.muted, shape: 'none' }] : []),
  ];

  const frame = createFrame(spec, theme, { height: 300 });
  let area = frame.layout(legend);
  // Columnas: 10 por fila (100 cuadros = 10 × 10); en un lienzo ancho, las
  // que hagan falta para que la pared use al menos ~60% del ancho (20 × 5, 25 × 4)
  // en vez de quedar en una esquina.
  const maxCell = spec.cellSize ?? (spec._aspect ? Infinity : 40);
  let cols = Math.max(1, Math.round(+spec.columns || (nRef <= 100 ? 10 : nRef <= 200 ? 20 : 25)));
  if (!spec.columns && !spec._aspect && spec.height === undefined && !spec.cellSize) {
    for (const c of [10, 20, 25, 50]) {
      if (c < cols || c > nRef) continue;
      cols = c;
      if (Math.min(40, area.w / c) * c >= area.w * 0.6) break;
    }
  }
  const rowsN = Math.ceil(n / cols);
  const gap = theme.marks?.gap ?? 2;
  // Con `aspect` los cuadros crecen hasta llenar el formato y la grilla va al centro.
  const cell = Math.max(3, Math.min(maxCell, area.w / cols, spec.height !== undefined ? area.h / rowsN : Infinity));
  if (spec._aspect) area = { ...area, x: area.x + (area.w - cols * cell) / 2, y: area.y + (area.h - rowsN * cell) / 2 };
  const s = cell - gap;
  // `cellRadius`: el radio de las esquinas en px (0 = cuadros rectos); por
  // omisión el de las barras del tema, con un tope de un cuarto del cuadro.
  const cr = spec.cellRadius;
  const rad = cr !== undefined && cr !== null && Number.isFinite(+cr) ? Math.max(0, Math.min(+cr, s / 2)) : Math.min(theme.marks?.barRadius ?? 4, s / 4);
  const bottom = area.y + rowsN * cell;
  // Sin leyenda propia (un panel, `legend: false`) lo que vale un cuadro se dice al pie.
  const foot = [spec.legend === false && unitTxt, skippedText(skipped, locale)].filter(Boolean).join(' · ');
  frame.fit(bottom + (foot ? 20 : 0));

  // Un path por serie (una corrida de cuadros), con su tooltip.
  const body = [];
  if (foot) body.push(text(area.x, bottom + 14, foot, { fill: theme.muted, fontSize: 11.5 }));
  let idx = 0;
  // `perSquare`: cada cuadro es su propia marca, con el tooltip de su fila (una
  // verificación, una persona). Sólo cuando un cuadro es una unidad: con
  // `unit` > 1 un cuadro no es una fila y se vuelve a un path por serie.
  if (spec.perSquare && unit === 1) {
    const rowsOf = new Map(keys.map((k) => [k, []]));
    for (const r of data) {
      const k = String(r[series]);
      const v = valueF ? num(r[valueF]) : 1;
      if (!rowsOf.has(k) || !Number.isFinite(v) || v < 0) continue;
      for (let j = 0; j < Math.round(v); j++) rowsOf.get(k).push(r);
    }
    keys.forEach((k, i) => {
      const list = rowsOf.get(k);
      for (let j = 0; j < squares[i]; j++, idx++) {
        const cx = area.x + (idx % cols) * cell, cy = area.y + Math.floor(idx / cols) * cell;
        // Un <rect> por cuadro (con rx si va redondeado): la misma figura que
        // el path de arcos, en la mitad de bytes, y `rect:hover` lo alcanza.
        const sq = el('rect', { x: cx, y: cy, width: s, height: s, rx: rad > 0.5 ? rad : undefined, fill: colorOf(k) });
        const row = list[Math.min(j, list.length - 1)];
        body.push(g({ class: 'pa-m', 'data-tip': TT(row ? [row] : { [series]: k }, k, `${fmt(tot.get(k))} (${share(tot.get(k))})`), 'data-color': colorOf(k) }, [sq]));
      }
    });
  } else keys.forEach((k, i) => {
    const d = [];
    for (let j = 0; j < squares[i]; j++, idx++) {
      const cx = area.x + (idx % cols) * cell, cy = area.y + Math.floor(idx / cols) * cell;
      d.push(rad > 0.5
        ? pd`M${cx + rad},${cy}h${s - 2 * rad}a${rad},${rad} 0 0 1 ${rad},${rad}v${s - 2 * rad}a${rad},${rad} 0 0 1 ${-rad},${rad}h${2 * rad - s}a${rad},${rad} 0 0 1 ${-rad},${-rad}v${2 * rad - s}a${rad},${rad} 0 0 1 ${rad},${-rad}Z`
        : pd`M${cx},${cy}h${s}v${s}h${-s}Z`);
    }
    if (!d.length) return;
    body.push(g({ class: 'pa-m', 'data-tip': TT({ [series]: k }, k, `${fmt(tot.get(k))} (${share(tot.get(k))})`, unitTxt ? `${squares[i]} × ${fmt(unit)}` : '') }, [el('path', { d: d.join(''), fill: colorOf(k) })]));
  });

  const big = keys[0];
  const desc = say(locale, [
    'Waffle de {0} en {1 grupo|grupos}{2}. Mayor: {3}, {4} ({5}).',
    'Waffle of {0} in {1 group|groups}{2}. Largest: {3}, {4} ({5}).',
    'Waffle de {0} em {1 grupo|grupos}{2}. Maior: {3}, {4} ({5}).',
    'Gaufre : {0} en {1 groupe|groupes}{2}. Maximum : {3}, {4} ({5}).',
    'Waffeldiagramm: {0} in {1 Gruppe|Gruppen}{2}. Größte: {3}, {4} ({5}).',
  ], fmt(total), keys.length, unitTxt ? ` (${unitTxt})` : '', big, fmt(tot.get(big)), share(tot.get(big)));
  return frame.finish(body, { desc: `${desc} ${skippedText(skipped, locale)}`.trim(), type: 'waffle' });
}
