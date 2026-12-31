// Diagrama de cuerdas: flujos entre grupos alrededor de un círculo. El largo
// de cada arco es el total del grupo; cada cinta une dos grupos y su ancho es
// el flujo. Útil para migraciones, comercio entre bloques o transferencias.
import { el, g, text, esc, r2, hitsAny } from '../svg.js';
import { measure, truncate, wrap } from '../text.js';
import { makeFormat, shareFmt } from '../format.js';
import { colorMap, readable, halo } from '../theme.js';
import { ensureData, requireField, num, fieldsOf, fieldKind, PlotError, pick } from '../data.js';
import { createFrame } from '../frame.js';
import { esEn as T, say } from '../i18n.js';
import { tipper } from '../tooltip.js';

const TAU = Math.PI * 2;

/** Matriz de flujos m[i][j] (de i hacia j) y nombres. */
export function prepareChord(spec) {
  if (Array.isArray(spec.matrix)) {
    const names = (spec.names || spec.matrix.map((_, i) => String(i + 1))).map(String);
    if (spec.matrix.length !== names.length) throw new PlotError(T(spec.locale, '`matrix` y `names` deben tener el mismo largo.', '`matrix` and `names` must have the same length.'), 'matrix: [[0, 5], [3, 0]], names: ["A", "B"]');
    return { names, m: spec.matrix.map((row) => names.map((_, j) => { const v = num(row[j]); return Number.isFinite(v) && v > 0 ? v : 0; })) };
  }
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const from = spec.from ?? pick(fields, ['from', 'source', 'origen', 'desde']) ?? fields[0];
  const to = spec.to ?? pick(fields, ['to', 'target', 'destino', 'hasta']) ?? fields[1];
  requireField(data, from, 'from');
  requireField(data, to, 'to');
  const vf = spec.value ?? pick(fields, ['value', 'valor', 'weight', 'flujo']) ?? fields.find((f) => f !== from && f !== to && fieldKind(data, f) === 'number');
  if (vf) requireField(data, vf, 'value');
  const names = [];
  const idx = new Map();
  const at = (k) => { if (!idx.has(k)) { idx.set(k, names.length); names.push(k); } return idx.get(k); };
  const flows = [];
  for (const r of data) {
    if (r[from] === null || r[from] === undefined || r[to] === null || r[to] === undefined) continue;
    const v = vf ? num(r[vf]) : 1;
    if (!(v > 0) || !Number.isFinite(v)) continue;
    flows.push([at(String(r[from])), at(String(r[to])), v]);
  }
  const m = names.map(() => names.map(() => 0));
  for (const [i, j, v] of flows) m[i][j] += v;
  return { names, m, data, from, to };
}

export function chord(spec, theme) {
  const locale = spec.locale || 'es';
  const { names, m, data, from, to } = prepareChord(spec);
  const TT = tipper(spec, data, locale);
  const n = names.length;
  if (n < 2) throw new PlotError(T(locale, 'El diagrama de cuerdas necesita al menos dos grupos.', 'A chord diagram needs at least two groups.'), T(locale, 'Entrega filas { from, to, value } entre grupos distintos.', 'Pass rows { from, to, value } between different groups.'));
  const directed = spec.directed === true;

  // Segmentos de cada grupo: lo que sale y (si es dirigido) lo que entra.
  // No dirigido: la cinta i–j mide m[i][j] + m[j][i] en ambos extremos.
  const seg = names.map(() => []);
  const ribbons = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (directed) {
        if (m[i][j] > 0) { const rb = { i, j, v: m[i][j] }; ribbons.push(rb); seg[i].push({ rb, end: 's', partner: j, v: m[i][j] }); seg[j].push({ rb, end: 't', partner: i, v: m[i][j] }); }
      } else if (i < j) {
        const v = m[i][j] + m[j][i];
        if (v > 0) { const rb = { i, j, v, ij: m[i][j], ji: m[j][i] }; ribbons.push(rb); seg[i].push({ rb, end: 's', partner: j, v }); seg[j].push({ rb, end: 't', partner: i, v }); }
      }
    }
  const totals = seg.map((s) => s.reduce((a, b) => a + b.v, 0));
  const out = m.map((row, i) => row.reduce((a, v, j) => a + (j === i ? 0 : v), 0));
  const inn = names.map((_, j) => m.reduce((a, row, i) => a + (i === j ? 0 : row[j]), 0));
  let order = names.map((_, i) => i).filter((i) => totals[i] > 0);
  if (spec.sort !== 'none') order.sort((a, b) => totals[b] - totals[a]);
  const grand = order.reduce((a, i) => a + totals[i], 0);
  if (!(grand > 0)) throw new PlotError(T(locale, 'No hay flujos positivos entre grupos distintos.', 'There are no positive flows between different groups.'), T(locale, 'Revisa el campo de valor.', 'Check the value field.'));

  // Colores en orden de tamaño (estables por entidad); el resto, "otros".
  const sizeOrder = [...order].sort((a, b) => totals[b] - totals[a]);
  const cmap = colorMap(sizeOrder.map((i) => names[i]), theme, spec.colors);
  const colorOf = (i) => cmap.get(names[i]);
  const fmt = makeFormat(spec.format, locale, ribbons.map((r) => r.v).concat(totals));
  const share = shareFmt(locale);
  const pct = (a, b) => (b > 0 ? share(a, b) : '');

  const W = spec.width || 720;
  const narrow = W < 480;
  const labelSize = (theme.type?.label ?? 12) + (narrow ? -1 : 0.5);
  const radial = spec.labelOrientation ? spec.labelOrientation === 'radial' : order.length > 10;
  const small = W < 560;
  const nLines = small ? 3 : 2;
  // Ángulos: arcos proporcionales al total, con separación.
  const pad = Math.min(0.04, (TAU * 0.18) / order.length);
  const k = (TAU - pad * order.length) / grand;
  let a = -Math.PI / 2 + pad / 2;
  const arc = new Map();
  for (const i of order) {
    const a0 = a, a1 = a + totals[i] * k;
    arc.set(i, { a0, a1, mid: (a0 + a1) / 2 });
    a = a1 + pad;
  }
  // Dentro de cada arco, los socios se ordenan para que las cintas no se crucen.
  const pos = new Map(order.map((i, p) => [i, p]));
  for (const i of order) {
    const { a0 } = arc.get(i);
    const p = pos.get(i);
    const list = seg[i].filter((s) => pos.has(s.partner)).sort((x, y) => {
      const dx = (pos.get(x.partner) - p + order.length) % order.length;
      const dy = (pos.get(y.partner) - p + order.length) % order.length;
      return dy - dx || (x.end === 's' ? -1 : 1);
    });
    let c = a0;
    for (const s of list) { s.a0 = c; s.a1 = c + s.v * k; c = s.a1; s.rb[s.end] = s; }
  }

  // Etiquetas: horizontales si son pocas; radiales si son muchas.
  const valueOf = (i) => fmt(totals[i]);
  const gapL = 10;
  const LH = labelSize * 1.15;
  const full = Math.max(...order.map((i) => measure(names[i], labelSize, 600)));
  const asked = spec.legend === true || (spec.legend && typeof spec.legend !== 'boolean');
  const legend = sizeOrder.map((i) => ({ label: names[i], color: colorOf(i) }));
  const size = { height: W < 560 ? Math.round(Math.min(600, W * 1.02)) : 600 };
  let thick, minR, R, linesOf, frame = createFrame(spec, theme, size), area = frame.layout(asked ? legend : []);
  let listed = false; // los nombres, en la leyenda, y alrededor sólo las cifras
  // El radio que dejan los nombres partidos a `maxLabel` px: cada uno pide lugar sólo en su ángulo.
  const radiusAt = (maxLabel) => {
    const arcLen = (i) => (arc.get(i).a1 - arc.get(i).a0) * (minR + thick + gapL);
    // Si no caben en una línea, se parten en dos o tres; los radiales, en dos si su arco lo permite.
    linesOf = (i) => (listed ? [] : wrap(names[i], maxLabel, labelSize, 600, radial ? (arcLen(i) >= 2 * LH ? 2 : 1) : nLines).map((s) => truncate(s, maxLabel, labelSize, 600)));
    const widthOf = (i) => Math.max(0, ...linesOf(i).map((l) => measure(l, labelSize, 600)), radial ? 0 : measure(valueOf(i), labelSize - 1.5));
    if (radial) return Math.min(area.w, area.h) / 2 - thick - gapL - Math.max(...order.map(widthOf)) - 4;
    return Math.min(area.w / 2, area.h / 2, ...order.map((i) => {
      const { mid } = arc.get(i), ca = Math.abs(Math.cos(mid)), sa = Math.abs(Math.sin(mid)), n = linesOf(i).length + 1;
      const side = ca < 0.25 ? Infinity : (area.w / 2 - widthOf(i) - 2) / ca;
      return Math.min(side, (area.h / 2 - LH * n - 2) / Math.max(sa, 0.2));
    })) - thick - gapL;
  };
  const cut = () => order.some((i) => linesOf(i).some((l) => l.endsWith('…') && !names[i].endsWith('…')));
  // Nombres enteros si el círculo conserva un buen tamaño; si no, el corte que lo deja más grande.
  const place = () => {
    thick = Math.max(8, Math.min(14, Math.min(area.w, area.h) * 0.03));
    minR = Math.min(area.w, area.h) * (radial && small ? 0.27 : narrow ? 0.29 : 0.3);
    const tries = radial ? [full, Math.max(48, Math.min(area.w, area.h) / 2 - thick - gapL - 4 - minR)] : [full, full * 0.75, full * 0.6, full * 0.5].map((v) => Math.max(48, v));
    let best = null;
    for (const t of tries) {
      const r = radiusAt(t), c = !listed && cut();
      if (!best || (best.cut && !c) || (best.cut === c && r > best.r + 6)) best = { r, t, cut: c };
      if (!best.cut && best.r >= minR) break;
    }
    R = Math.max(60, radiusAt(best.t));
    return best;
  };
  const got = place();
  // Angosto y sin lugar para los nombres junto al círculo: van a la leyenda, enteros.
  if (small && !radial && spec.legend !== false && (got.r < minR * 0.78 || cut())) {
    listed = true;
    frame = createFrame(spec, theme, size);
    area = frame.layout(legend);
    place();
  }
  // Un `height` más bajo que el círculo mínimo con sus nombres: el SVG crece, no los deja afuera.
  const nl = Math.max(...order.map((i) => linesOf(i).length));
  const lw = radial ? Math.max(0, ...order.flatMap((i) => linesOf(i).map((l) => measure(l, labelSize, 600)))) : 0;
  const need = Math.ceil(2 * (radial ? R + thick + gapL + lw + 4 : R + thick + gapL + LH * (nl + 1) + 2));
  if (need > area.h + 1) { frame.setHeight(frame.height + need - area.h); area.h = need; }
  const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
  const r0 = R, r1 = R + thick;
  const P = (ang, r) => [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];

  // Un `highlight` que no existe entre los grupos se ignora (si no, todo quedaría atenuado).
  const hlNames = spec.highlight === undefined || spec.highlight === null ? [] : [].concat(spec.highlight).map(String).filter((k) => names.includes(k));
  const hl = hlNames.length ? new Set(hlNames) : null;
  const isOn = (rb) => !hl || hl.has(names[rb.i]) || hl.has(names[rb.j]);

  // Cintas: de un arco al otro, curvas por el centro.
  const ribbonG = [];
  const rr = r0 - 1;
  for (const rb of [...ribbons].sort((x, y) => (isOn(x) - isOn(y)) || y.v - x.v)) {
    const s = rb.s, t = rb.t;
    if (!s || !t) continue;
    const [sx0, sy0] = P(s.a0, rr), [sx1, sy1] = P(s.a1, rr), [tx0, ty0] = P(t.a0, rr), [tx1, ty1] = P(t.a1, rr);
    const lg = (x, y) => (y - x > Math.PI ? 1 : 0);
    // Control de cada curva: el centro para grupos opuestos; entre vecinos, un
    // punto hacia el borde (por el centro, dos arcos contiguos dejan una cuña).
    const Q = (a, b) => {
      let da = Math.abs(b - a) % TAU; if (da > Math.PI) da = TAU - da;
      const mid = Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b));
      const [qx, qy] = P(mid, rr * 0.95 * Math.max(0, 1 - da / (Math.PI * 0.75)) ** 1.5);
      return `${r2(qx)},${r2(qy)}`;
    };
    const d = `M${r2(sx0)},${r2(sy0)}A${r2(rr)},${r2(rr)} 0 ${lg(s.a0, s.a1)} 1 ${r2(sx1)},${r2(sy1)}Q${Q(s.a1, t.a0)} ${r2(tx0)},${r2(ty0)}A${r2(rr)},${r2(rr)} 0 ${lg(t.a0, t.a1)} 1 ${r2(tx1)},${r2(ty1)}Q${Q(t.a1, s.a0)} ${r2(sx0)},${r2(sy0)}Z`;
    // Color: dirigido → el origen. No dirigido → por defecto el grupo menor
    // del par (así cada zona muestra su color en su cinta con el centro);
    // ribbonColor: 'larger' usa el lado que más envía.
    const mode = spec.ribbonColor ?? (directed ? 'source' : 'smaller');
    const src = mode === 'source' ? rb.i
      : mode === 'larger' ? (rb.ij >= rb.ji ? rb.i : rb.j)
      : totals[rb.i] <= totals[rb.j] ? rb.i : rb.j;
    const A = names[rb.i], B = names[rb.j];
    const lines = directed
      ? [`${A} → ${B}`, `${fmt(rb.v)} · ${pct(rb.v, out[rb.i])} ${T(locale, 'de lo que', 'of what')} ${A} ${T(locale, 'envía', 'sends')}`]
      : [`${A} ↔ ${B}`, `${A} → ${B}: ${fmt(rb.ij)}`, `${B} → ${A}: ${fmt(rb.ji)}`, `${T(locale, 'Total', 'Total')}: ${fmt(rb.v)} · ${pct(rb.v, totals[rb.i])} ${T(locale, 'de', 'of')} ${A}`];
    ribbonG.push(el('path', {
      class: 'pa-m', d, fill: colorOf(src), fillOpacity: isOn(rb) ? (hl ? 0.75 : 0.62) : 0.1,
      stroke: theme.surface, strokeWidth: 0.75, strokeOpacity: 0.9, 'data-tip': TT(directed ? { [from]: A, [to]: B } : [], ...lines),
    }));
  }

  // Arcos de cada grupo.
  const arcG = [];
  for (const i of order) {
    const { a0, a1 } = arc.get(i);
    const [x0, y0] = P(a0, r0 + 1.5), [x1, y1] = P(a1, r0 + 1.5), [x2, y2] = P(a1, r1), [x3, y3] = P(a0, r1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M${r2(x0)},${r2(y0)}A${r2(r0 + 1.5)},${r2(r0 + 1.5)} 0 ${large} 1 ${r2(x1)},${r2(y1)}L${r2(x2)},${r2(y2)}A${r2(r1)},${r2(r1)} 0 ${large} 0 ${r2(x3)},${r2(y3)}Z`;
    const dim = hl && !hl.has(names[i]);
    const lines = directed
      ? [names[i], `${T(locale, 'Sale', 'Out')}: ${fmt(out[i])}`, `${T(locale, 'Entra', 'In')}: ${fmt(inn[i])}`]
      : [names[i], `${T(locale, 'Flujos totales', 'Total flows')}: ${fmt(totals[i])}`, `${pct(totals[i], grand)} ${T(locale, 'del total', 'of all')}`];
    arcG.push(el('path', { class: 'pa-m', d, fill: dim ? theme.dim : colorOf(i), stroke: theme.surface, strokeWidth: 1, 'data-tip': TT([], ...lines) }));
  }

  // Etiquetas.
  const labG = [];
  const hs = halo(theme);
  const spots = []; // rótulos con lugar: los de grupos grandes primero
  for (const i of sizeOrder) {
    const { mid, a0, a1 } = arc.get(i);
    if ((a1 - a0) * r1 < 6 && order.length > 6) continue; // arco demasiado chico
    const dim = hl && !hl.has(names[i]);
    const fill = dim ? theme.muted : readable(colorOf(i), theme);
    const ca = Math.cos(mid), sa = Math.sin(mid);
    if (radial) {
      const [lx, ly] = P(mid, r1 + gapL);
      let deg = (mid * 180) / Math.PI;
      const flip = ca < 0;
      if (flip) deg += 180;
      const ls = linesOf(i);
      ls.forEach((s, j) => labG.push(el('text', { x: r2(lx), y: r2(ly + (j - (ls.length - 1) / 2) * LH), transform: `rotate(${deg.toFixed(1)} ${r2(lx)} ${r2(ly)})`, textAnchor: flip ? 'end' : 'start', dominantBaseline: 'middle', fill, fontSize: labelSize, fontWeight: 600, ...hs }, esc(s))));
    } else {
      const [lx, ly] = P(mid, r1 + gapL);
      const anchor = Math.abs(ca) < 0.25 ? 'middle' : ca > 0 ? 'start' : 'end';
      const name = linesOf(i).map((s) => ({ s, size: labelSize, bold: true }));
      const put = (block) => {
        const bw = Math.max(...block.map((b) => measure(b.s, b.size, b.bold ? 600 : 400))), bh = block.length * LH;
        // El bloque se corre hacia afuera del círculo según su ángulo: nunca vuelve sobre el arco.
        const yc = ly + (sa * bh) / 2, x0 = anchor === 'start' ? lx : anchor === 'end' ? lx - bw : lx - bw / 2;
        return { block, lx, anchor, fill, top: yc - bh / 2, box: [x0 - 2, yc - bh / 2, x0 + bw + 2, yc + bh / 2] };
      };
      const full = put([...name, { s: valueOf(i), size: labelSize - 1.5 }]), short = name.length ? put(name) : full;
      if (!spots.some((o) => hitsAny(short.box, [o.at.box]))) spots.push({ at: short, full });
    }
  }
  // Primero los nombres; la cifra se suma donde no choca con otro rótulo (si no, la dice la tarjeta).
  for (const o of spots) {
    if (!spots.some((q) => q !== o && hitsAny(o.full.box, [q.at.box]))) o.at = o.full;
    const { block, lx, anchor, fill, top } = o.at;
    block.forEach((b, k) => labG.push(text(lx, top + k * LH + labelSize * 0.88, b.s, { textAnchor: anchor, fill: b.bold ? fill : theme.lede, fontSize: b.size, fontWeight: b.bold ? 600 : null, ...hs })));
  }

  const body = [g({ class: 'pa-ribbons' }, ribbonG), g({ class: 'pa-arcs' }, arcG), g({ class: 'pa-labels' }, labG)];
  const big = [...ribbons].sort((x, y) => y.v - x.v).slice(0, 3);
  const desc = say(locale, [
    'Diagrama de cuerdas con {0 grupo|grupos} y {1 flujo|flujos}. {1|Flujo|Mayores}: {2}.',
    'Chord diagram of {0 group|groups} and {1 flow|flows}. {1|Flow|Largest}: {2}.',
    'Diagrama de cordas com {0 grupo|grupos} e {1 fluxo|fluxos}. {1|Fluxo|Maiores}: {2}.',
    'Diagramme en cordes, {0 groupe|groupes} et {1 flux|flux}. {1|Flux|Les plus grands} : {2}.',
    'Chord-Diagramm mit {0 Gruppe|Gruppen} und {1 Fluss|Flüssen}. {1|Fluss|Größte}: {2}.',
  ], order.length, ribbons.length, big.map((r) => `${names[r.i]} ${directed ? '→' : '↔'} ${names[r.j]} (${fmt(r.v)})`).join('; '));
  return frame.finish(body, { desc, type: 'chord' });
}

