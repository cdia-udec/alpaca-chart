// Cinta: cada fila es un todo partido en sus partes, en orden, con el nombre
// de cada parte escrito adentro cuando cabe.
//
// Es la barra apilada de una sola serie por fila, pero pensada para lo que la
// barra apilada no hace bien: muchas partes distintas en cada fila (las
// provincias de un censo, los departamentos de una provincia), que no se
// repiten de una fila a otra y por eso no tienen leyenda ni un color cada una.
// Las partes se distinguen por un tono que se alterna y una ranura entre ellas;
// el nombre va adentro si cabe, y si no, en el tooltip.
//
// Escala: `scale: "shared"` (por omisión) da a cada fila el largo de su total
// en una misma escala, así que se comparan los todos; `scale: "share"` lleva
// cada fila al 100 % y se comparan las partes. El orden de las partes es el
// de los datos (no se ordena: una cinta de norte a sur sigue de norte a sur).
//
// `rows: [{ id, label, note, href }]` da el orden de las filas, su rótulo, una
// nota que va tras el total y un enlace para el rótulo. `breaks: [{ before,
// label }]` deja una línea punteada con su texto antes de una fila (un
// acontecimiento entre dos conteos). `highlight` nombra filas (las demás van
// en tenue) o partes (en cada fila, las demás en gris). `href` (un campo) hace de cada parte un enlace; `detail` (un
// campo) suma líneas a su tooltip.
import { tipper } from '../tooltip.js';
import { el, g, text, linkWrap, esc } from '../svg.js';
import { measure, truncate } from '../text.js';
import { makeFormat, pct, shareFmt } from '../format.js';
import { niceDomain } from '../scale.js';
import { ensureData, requireField, uniq, num, fieldsOf, fieldKind, PlotError, highlightSet, push } from '../data.js';
import { createFrame } from '../frame.js';
import { gridX } from '../axes.js';
import { esEn as T, say } from '../i18n.js';
import { textOn, mix } from '../theme.js';
import { skippedText } from '../hierarchy.js';

const F = Number.isFinite;

export function ribbon(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const rowF = spec.row ?? spec.y ?? 'row';
  const labelF = spec.label ?? spec.x ?? fields.find((f) => f !== rowF && fieldKind(data, f) === 'category');
  const valueF = spec.value ?? fields.find((f) => fieldKind(data, f) === 'number');
  requireField(data, rowF, 'row');
  requireField(data, labelF, 'label');
  requireField(data, valueF, 'value');
  const hrefF = typeof spec.href === 'string' ? spec.href : null;
  const noteF = typeof spec.detail === 'string' ? spec.detail : null;
  const share = spec.scale === 'share' || spec.scale === 'percent';

  // Las filas: en el orden de `rows`, y después las que sólo traen los datos.
  const meta = new Map((Array.isArray(spec.rows) ? spec.rows : []).map((r) => [String(r.id), r]));
  const byRow = new Map();
  for (const r of data) push(byRow, String(r[rowF]), r);
  const ids = uniq([...meta.keys(), ...byRow.keys()]).filter((id) => byRow.has(id));
  const noRows = () => new PlotError(T(locale, 'La cinta no tiene filas.', 'The ribbon has no rows.'), T(locale, 'Pasa filas con `row`, `label` y un `value` positivo.', 'Pass rows with a `row`, a `label` and a positive `value`.'));
  let skipped = 0;
  const rows = ids.map((id) => {
    // Las filas repetidas de una misma parte se suman, en el orden en que aparece.
    const byPart = new Map();
    for (const r of byRow.get(id)) {
      const v = num(r[valueF]), name = String(r[labelF]);
      if (!F(v) || v <= 0) { if (v < 0 || v === Infinity) skipped++; continue; }
      const p = byPart.get(name);
      if (p) { p.v += v; p.rows.push(r); } else byPart.set(name, { name, v, rows: [r] });
    }
    const parts = [...byPart.values()];
    const total = parts.reduce((s, p) => s + p.v, 0);
    const m = meta.get(id) || {};
    return { id, parts, total, label: m.label ?? id, note: m.note ?? '', href: m.href };
  }).filter((r) => r.total > 0); // un todo de 0 no se puede partir
  if (!rows.length) throw noRows();
  const fmt = makeFormat(spec.format ?? 'number', locale, rows.map((r) => r.total));
  const least = shareFmt(locale);
  // Una parte que no es cero no se escribe «0%».
  const pctOf = (v, t) => (v / t < 0.0005 ? least(v, t) : pct((100 * v) / t, locale, { decimals: 1, trim: true }));

  const frame = createFrame(spec, theme, { height: 200 });
  const W = frame.width;
  const small = W < 480;
  const RH = Math.max(8, +spec.rowHeight || (small ? 22 : 28));
  const GAP = Math.max(2, +spec.rowGap || (small ? 10 : 12));
  const SG = F(+spec.gap) ? Math.max(0, +spec.gap) : 1.5;
  const labelSize = small ? 11.5 : 12.5;
  const noteSize = small ? 10.5 : 11.5;
  const partSize = small ? 10 : 11;
  const fill = typeof spec.color === 'string' && spec.color ? spec.color : theme.categorical[0];
  // `highlight` puede nombrar filas o partes: con partes, los rótulos y totales quedan en tinta plena.
  const hl = highlightSet(spec);
  const hlRows = hl && rows.some((r) => hl.has(r.id)) ? hl : null;
  const hlParts = hl && !hlRows && rows.some((r) => r.parts.some((p) => hl.has(p.name))) ? hl : null;

  // La parte destacada se nombra arriba: en una caja angosta su nombre no cabe.
  const area = frame.layout(hlParts ? uniq(rows.flatMap((r) => r.parts.map((p) => p.name))).filter((k) => hlParts.has(k)).map((k) => ({ label: k, color: spec.colors?.[k] ?? fill, shape: 'square' })) : []);

  // Medianil izquierdo: el rótulo más largo (con tope); derecho: el total y su
  // nota, que van pegados al final de cada fila.
  const leftW = spec.rowLabels === false ? 0 : Math.min(area.w * (small ? 0.3 : 0.24), Math.max(...rows.map((r) => measure(r.label, labelSize, 600))) + 12);
  const showTotal = spec.total !== false;
  const tailOf = (r) => (showTotal ? measure(fmt(r.total), noteSize, 600) + (r.note ? measure('  ' + r.note, noteSize) : 0) + 10 : 4);
  const x0 = area.x + leftW;
  const full = area.w - leftW;
  // La escala común: la fila que pide más lugar fija el largo por unidad.
  const unit = share ? null : Math.min(...rows.map((r) => (full - tailOf(r)) / r.total));
  const lenOf = (r) => Math.max(0, share ? full - Math.max(...rows.map(tailOf)) : unit * r.total);

  // Cortes: una línea punteada con su texto antes de la fila que se nombra.
  const breaks = new Map((Array.isArray(spec.breaks) ? spec.breaks : []).map((b) => [String(b.before), b]));
  const BR = small ? 22 : 24;
  let y = area.y + 2;
  const body = [];
  const tops = [];
  for (const r of rows) {
    if (breaks.has(r.id) && tops.length) {
      const b = breaks.get(r.id);
      // La línea al medio del hueco, con su texto encima de ella al comienzo:
      // el texto corta la línea en vez de pisar la fila de arriba.
      const ly = y - GAP + (GAP + BR) / 2;
      const tw = b.label ? measure(b.label, noteSize) + 10 : 0;
      body.push(g({ class: 'pa-break' }, [
        el('line', { x1: x0 + tw, x2: area.x + area.w, y1: ly, y2: ly, stroke: theme.muted, strokeWidth: 1, strokeDasharray: '3 3' }),
        b.label ? text(x0, ly + noteSize * 0.36, b.label, { fill: theme.muted, fontSize: noteSize, fontStyle: 'italic' }) : '',
      ]));
      y += BR;
    }
    tops.push(y);
    y += RH + GAP;
  }
  const bottom = y - GAP;

  // Eje: sólo con escala común, una grilla tenue bajo las cintas.
  const axisOn = spec.axis ?? !share;
  if (axisOn && !share) {
    const maxV = Math.max(...rows.map((r) => r.total));
    const nd = niceDomain(0, maxV, small ? 3 : 5);
    const ticks = [];
    for (let t = 0; t <= nd.max + nd.step / 2; t += nd.step) if (x0 + unit * t <= area.x + area.w) ticks.push(t);
    const yFmt = makeFormat(spec.xFormat ?? spec.format ?? 'compact', locale, ticks);
    body.unshift(gridX(ticks, (t) => x0 + unit * t, { x: x0, y: area.y, w: full, h: bottom - area.y + 4 }, theme, yFmt, { labelY: bottom + 18 }));
  }

  const TT = tipper(spec, data, locale);
  // El texto de cada parte se elige contra su relleno real (las impares van al
  // 74% sobre el fondo): el color del fondo como tinta se pierde en tema oscuro.
  // Las partes alternan tono; en oscuro, a 0,74 casi no se distinguían del navy: 0,58.
  const alt = theme.mode === 'dark' ? 0.58 : 0.74;
  const inkOn = (c, i) => spec.labelColor ?? textOn(i % 2 ? mix(theme.surface, c, alt) : c, theme);
  rows.forEach((r, ri) => {
    const top = tops[ri];
    const len = lenOf(r);
    const dim = hlRows ? !hlRows.has(r.id) : hl && !hlParts;
    const out = [];
    if (leftW) out.push(linkWrap(r.href, text(x0 - 10, top + RH / 2 + labelSize * 0.36, truncate(r.label, leftW - 10, labelSize, 600), {
      fill: theme.ink, fontSize: labelSize, fontWeight: 600, textAnchor: 'end' })));
    let cx = x0;
    r.parts.forEach((p, i) => {
      const { v, name } = p;
      const w = (len * v) / r.total;
      const sw = Math.max(0.5, w - (i < r.parts.length - 1 ? SG : 0));
      const on = hlParts && hlParts.has(name);
      const pc = hlParts && !on ? theme.dim : spec.colors?.[name] ?? fill;
      const k = on ? 0 : i; // la destacada, siempre a pleno color
      const ink = inkOn(pc, k);
      const kids = [el('rect', { x: +cx.toFixed(2), y: top, width: +sw.toFixed(2), height: RH, fill: pc, 'fill-opacity': k % 2 ? alt : 1 })];
      // El nombre adentro si cabe entero (o recortado, si quedan al menos
      // cinco letras: «Bio…» no dice nada); con alto, la cifra debajo.
      const nameW = measure(name, partSize, 600), pad = nameW + 10 <= sw ? 5 : 3;
      const shown = nameW + pad * 2 <= sw ? name : truncate(name, sw - pad * 2, partSize, 600);
      if (spec.labels !== false && RH >= 14 && shown && (shown === name || shown.length > 5)) {
        const two = RH >= 32;
        const sub = share || spec.partValue === 'share' ? pctOf(v, r.total) : fmt(v);
        const subFits = two && measure(sub, partSize - 1) + pad * 2 <= sw;
        const by = subFits ? top + RH / 2 - 1.5 : top + RH / 2 + partSize * 0.36;
        kids.push(text(+(cx + pad).toFixed(2), +by.toFixed(2), shown, { fill: ink, fontSize: partSize, fontWeight: 600 }));
        if (subFits) kids.push(text(+(cx + pad).toFixed(2), +(by + partSize + 1).toFixed(2), sub, { fill: ink, fontSize: partSize - 1 }));
      }
      const extra = noteF ? uniq(p.rows.map((r) => r[noteF]).filter((x) => x !== undefined && x !== null && x !== '').flatMap((x) => String(x).split('\n'))).slice(0, 8) : [];
      const dt = TT(p.rows, name, `${fmt(v)} · ${pctOf(v, r.total)} ${T(locale, 'de', 'of')} ${r.label}`, ...extra);
      out.push(linkWrap(hrefF ? p.rows[0][hrefF] : undefined, g({ class: 'pa-m', 'data-tip': dt }, kids)));
      cx += w;
    });
    if (showTotal) {
      const tx = x0 + len + 8;
      const ty = top + RH / 2 + noteSize * 0.36;
      out.push(el('text', { x: +tx.toFixed(2), y: +ty.toFixed(2), fontSize: noteSize, fill: theme.ink, 'xml:space': 'preserve' },
        el('tspan', { fontWeight: 600 }, esc(fmt(r.total))) + (r.note ? el('tspan', { fill: theme.muted }, esc('  ' + r.note)) : '')));
    }
    body.push(g({ class: 'pa-ribbon-row', opacity: dim ? 0.32 : undefined }, out));
  });

  const foot = bottom + (axisOn && !share ? 26 : 6);
  if (skipped) body.push(text(x0, foot + 14, skippedText(skipped, locale), { fill: theme.muted, fontSize: noteSize }));
  frame.fit(foot + (skipped ? 20 : 0));
  const big = rows.reduce((a, b) => (b.total > a.total ? b : a));
  const desc = say(locale, [
    'Cintas: {0 fila partida|filas, cada una partida} en sus partes, en orden. La mayor: {1}, {2} en {3 parte|partes}.',
    'Ribbons: {0 row|rows, each} split into its parts in order. Largest: {1}, {2} in {3 part|parts}.',
    'Fitas: {0 linha dividida|linhas, cada uma dividida} em suas partes, em ordem. A maior: {1}, {2} em {3 parte|partes}.',
    'Rubans : {0 ligne divisée|lignes, chacune divisée} en ses parts, dans l’ordre. La plus grande : {1}, {2} en {3 part|parts}.',
    'Bänder: {0 Zeile|Zeilen}, der Reihe nach in Teile zerlegt. Größte: {1}, {2} in {3 Teil|Teilen}.',
  ], rows.length, big.label, fmt(big.total), big.parts.length);
  return frame.finish(body, { desc: `${desc} ${skippedText(skipped, locale)}`.trim(), type: 'ribbon' });
}
