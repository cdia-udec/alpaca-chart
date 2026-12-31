// Dona y torta: parte-todo de un vistazo, con 6 segmentos como máximo (el
// resto se agrupa en "Otros"). Etiquetas dentro cuando caben, afuera con
// líneas guía sin choques, o como tabla-leyenda al lado. Media dona opcional.
import { tipper } from '../tooltip.js';
import { el, g, text, arcPath, circlePath, r2 } from '../svg.js';
import { measure, truncate, wrap } from '../text.js';
import { makeFormat, shareFmt } from '../format.js';
import { textOn, halo, seriesColors } from '../theme.js';
import { ensureData, requireField, num, fieldsOf, fieldKind, PlotError, highlightSet } from '../data.js';
import { createFrame, chartId, legendAsked, legendPosition } from '../frame.js';
import { dashedMatcher, hatcher, dashedDefaultLabel, DASH } from '../dashed.js';
import { ctx } from '../context.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName } from '../meta.js';
import { spreadLabels } from '../labels.js';

// El resto que ya viene en los datos: va al final y, al agrupar, se suma a «Otros».
const REST = /^(otros|otras|other|others)$/i;
const arc = (cx, cy, R, r, a0, a1) => arcPath(cx, cy, r, R, a0, a1);

export function donut(spec, theme) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const labelF = spec.label ?? spec.x ?? fields.find((k) => fieldKind(data, k) === 'category') ?? fields[0];
  const valueF = spec.value ?? spec.y ?? fields.find((k) => k !== labelF && fieldKind(data, k) === 'number');
  requireField(data, labelF, 'label');
  requireField(data, valueF, 'value');
  const locale = spec.locale || 'es';
  const isPie = spec.thickness !== undefined && spec.thickness >= 1;
  const half = !!spec.half;

  const sums = new Map();
  let skipped = 0;
  for (const r of data) {
    const v = num(r[valueF]);
    if (!(v > 0) || !Number.isFinite(v)) { skipped++; continue; } // ≤ 0, vacíos e Infinity no tienen ángulo
    const k = String(r[labelF]);
    sums.set(k, (sums.get(k) || 0) + v);
  }
  // Sin ningún valor positivo no hay nada que repartir: error claro en vez de un anillo vacío con "0".
  if (!sums.size) throw new PlotError(valueF ? T(locale, `No hay valores positivos en \`${valueF}\`.`, `No positive values in \`${valueF}\`.`) : T(locale, 'La tabla no tiene ninguna columna de números (`value`).', 'The table has no column of numbers (`value`).'), T(locale, 'La dona o torta necesita al menos un valor mayor que 0 (se omiten ceros, negativos y vacíos).', 'A donut or pie needs at least one value greater than 0 (zero, negative and empty values are skipped).'));
  let slices = [...sums.entries()].map(([k, v]) => ({ k, v }));
  if ((spec.sort ?? 'desc') === 'desc') slices.sort((a, b) => b.v - a.v);
  if ((spec.sort ?? 'desc') === 'desc') slices = [...slices.filter((s) => !REST.test(s.k)), ...slices.filter((s) => REST.test(s.k))];
  const max = spec.maxSlices ?? 6;
  if (slices.length > max) {
    // Lo destacado no se pliega: quedaría todo en gris.
    const asked = highlightSet(spec), up = (s) => (asked && asked.has(s.k) ? 1 : 0);
    const sorted = slices.filter((s) => !REST.test(s.k)).sort((a, b) => up(b) - up(a) || b.v - a.v);
    const keep = new Set(sorted.slice(0, max - 1).map((s) => s.k));
    const rest = slices.filter((s) => !keep.has(s.k));
    slices = slices.filter((s) => keep.has(s.k));
    slices.push({ k: T(locale, 'Otros', 'Other'), v: rest.reduce((a, b) => a + b.v, 0), other: true });
  }
  const total = slices.reduce((a, b) => a + b.v, 0);
  const fmt = makeFormat(spec.format, locale, slices.map((s) => s.v));
  const hl = highlightSet(spec);
  const sc = seriesColors({ spec, theme, keys: slices.filter((s) => !s.other).map((s) => s.k), hl, single: false });
  const colorOf = (s) => (s.other ? theme.other : sc.colorOf(s.k));
  const share = shareFmt(locale);
  const pct = (v) => share(v, total);
  // Segmentos punteados: rayado del mismo color (p. ej. una parte estimada).
  const dm = dashedMatcher(spec, data, labelF, null);
  const isDashed = (s) => !!(dm && !s.other && dm(s.k));
  const dashedLabel = spec.dashedLabel ?? dashedDefaultLabel(locale);
  const H = hatcher(theme, chartId(spec, 'hatch'));
  const paint = (s) => (isDashed(s) ? { fill: H.fill(colorOf(s)), 'data-dashed': '1', 'data-color': colorOf(s) } : { fill: colorOf(s) });
  const TT = tipper(spec, data, locale);
  const tipOf = (s) => TT({ [labelF]: s.k }, s.k, `${fmt(s.v)} · ${pct(s.v)}`, isDashed(s) ? dashedLabel : '');

  // Modo de etiquetas
  let mode = spec.labels === false ? 'none' : spec.labels ?? 'auto';
  if (mode === true) mode = 'auto';
  // `legend`: el lugar de la tabla (a la derecha por omisión); `false` la quita
  // y los nombres van junto a cada segmento.
  const noTable = spec._noTable || spec.legend === false;
  if (spec.legend === false && !spec._noTable && mode === 'auto') mode = 'outside';
  const pos = legendAsked(spec) ? legendPosition(spec) : 'right';

  const frame = createFrame(spec, theme, { height: half ? 320 : 390 });
  const area = frame.layout([]);
  // Con `aspect` en un formato alto (reel, 4:5; o una media dona en uno
  // cuadrado) la tabla va bajo la dona: al lado la dejaría chica.
  // Cuadrado (1:1) también: al lado, la dona dejaba medio lienzo vacío arriba y abajo.
  const tall = !!spec._aspect && (spec._aspect.vertical || area.h > area.w * (half ? 0.6 : 0.8));
  let narrow = area.w < 470 || tall || pos === 'top' || pos === 'bottom';
  // Etiquetas exteriores solo si dejan un radio digno; si no, tabla-leyenda.
  // Si no caben en una línea, el nombre va en dos y la cifra debajo.
  let outLabW = 0, stacked = null;
  if (mode === 'outside') {
    const pctMax = Math.max(...slices.map((s) => measure(pct(s.v), 12.5, 600)));
    // En un formato alto, rótulos afuera dejarían una dona chica en medio del aire.
    const enough = (lw) => { const r = (area.w - 2 * (lw + 34)) / 2; return r >= Math.min(90, area.h / 2 - 10) && !(tall && r < area.w * 0.3); };
    outLabW = Math.min(area.w * 0.3, Math.max(...slices.map((s) => measure(s.k, 12.5) + 6 + measure(pct(s.v), 12.5, 600))));
    if (!enough(outLabW)) {
      stacked = new Map(slices.map((s) => [s, wrap(s.k, Math.max(60, area.w * 0.21), 12, 400, area.h / slices.length >= 65 ? 3 : 2)]));
      outLabW = Math.max(pctMax, ...[...stacked.values()].flat().map((l) => measure(l, 12)));
      if (!enough(outLabW)) { mode = noTable ? 'inside' : 'auto'; stacked = null; }
    }
  }
  const outside = mode === 'outside';
  // `_noTable`: en un panel la leyenda es la de la grilla.
  const table = !noTable && (mode === 'auto' || mode === 'legend' || mode === 'inside');
  const inner = mode === 'auto' || mode === 'inside';
  const body = [];

  // Geometría
  const n = slices.length;
  let rowH = Math.round(28 * Math.max(1, ctx.textScale * 0.9));
  const noteH = skipped ? 20 : 0;
  // La tabla mide lo justo para nombre, % y valor (mín. 200 px): con pocas partes cortas el % no queda lejos de su nombre.
  const valW = Math.max(...slices.map((s) => measure(fmt(s.v), 12.5)));
  const pctW = Math.max(...slices.map((s) => measure(pct(s.v), 13, 600)));
  const natW = Math.max(200, 18 + Math.max(...slices.map((s) => measure(s.k, 13))) + 28 + pctW + 14 + valW);
  const sideW = Math.min(natW, 340, area.w * 0.5);
  // Con `height` dado, dona y tabla se reparten el alto: si la dona queda
  // chica, la tabla va en dos columnas, en filas más bajas o al lado.
  let tcols = 1;
  const gapT = half ? 50 : 22;
  const rows = () => Math.ceil(n / tcols);
  const stackR = () => Math.min(area.w / 2 - 4, (area.h - rows() * rowH - noteH - gapT - 12) / (half ? 1 : 2));
  const fixed = spec.height !== undefined || !!spec._aspect;
  // Al lado, en un ancho medio, la dona quedaba chica, los nombres cortados y
  // medio alto vacío: si nadie pidió el lugar, la tabla va debajo.
  if (table && !fixed && !legendAsked(spec) && (area.w - sideW - 32) / 2 < 125) narrow = true;
  if (table && narrow && fixed) {
    const row0 = rowH, tight = Math.round(20 * Math.max(1, ctx.textScale));
    let best = null;
    for (const [c, h] of [[1, row0], [2, row0], [2, tight]]) {
      if (c > 1 && (n < 3 || area.w < 260)) continue;
      tcols = c; rowH = h;
      const r = stackR();
      if (!best || r > best.r) best = { r, c, h };
      if (r >= 70) break;
    }
    const beside = Math.min((area.w - sideW - 24) / 2, area.h / (half ? 1 : 2));
    if (best.r < 60 && beside > best.r && n * tight <= area.h) { narrow = false; tcols = 1; rowH = row0; } else { tcols = best.c; rowH = best.h; }
  }
  if (table && !narrow && fixed) rowH = Math.max(18, Math.min(rowH, (area.h - noteH) / n));
  let cx, cy, R;
  let tx = 0, ty = 0;
  if (outside) {
    const availW = (area.w - 2 * (outLabW + 34)) / 2;
    R = half ? Math.min(availW, area.h - 46) : Math.min(availW, area.h / 2 - 16);
    R = Math.max(50, R);
    cx = area.x + area.w / 2;
    cy = half ? area.y + Math.min(area.h - 40, R + 14) : area.y + area.h / 2;
  } else if (table && narrow) {
    // Con el alto dado (`height`, `aspect`), la dona crece hasta lo que deja la
    // tabla y el conjunto (dona + tabla) va centrado en el alto.
    const tableH = rows() * rowH + noteH;
    R = fixed ? Math.max(24, stackR()) : Math.min(area.w / 2 - 4, half ? 170 : 150);
    const off = fixed ? Math.max(0, (area.h - ((half ? R : 2 * R) + 4 + gapT + tableH)) / 2) : 0;
    cx = area.x + area.w / 2;
    // `legend: "top"`: la tabla primero.
    ty = pos === 'top' ? area.y + off : area.y + off + 4 + (half ? R : 2 * R) + gapT;
    cy = (pos === 'top' ? ty + tableH + 14 : area.y + off + 4) + R;
    frame.fit(Math.max(ty + tableH, cy + (half ? 12 : R + 4)));
  } else if (table) {
    // Dona y tabla, juntas y centradas en el ancho.
    const chartW = area.w - sideW - 32;
    R = half ? Math.min(chartW / 2, area.h - 48) : Math.min(chartW / 2, area.h / 2);
    const x0 = area.x + (area.w - 2 * R - 32 - sideW) / 2, left = pos === 'left';
    cx = x0 + R + (left ? sideW + 32 : 0);
    cy = half ? area.y + Math.max(R + 6, (area.h + R) / 2 - 10) : area.y + area.h / 2;
    tx = left ? x0 : x0 + 2 * R + 32;
    const tableH = n * rowH + noteH;
    // El alto, el de lo que hay: una dona limitada por el ancho no deja aire arriba y abajo.
    const need = Math.max(2 * R, tableH);
    if (!half && !fixed && need < area.h) { cy = area.y + need / 2; frame.fit(area.y + need); }
    ty = Math.max(area.y, (half ? cy - R / 2 : cy) - tableH / 2);
    if (!half && !fixed && tableH > area.h) frame.fit(ty + tableH + 4);
  } else {
    R = half ? Math.min(area.w / 2, area.h - 48) : Math.min(area.w, area.h) / 2;
    cx = area.x + area.w / 2;
    cy = half ? area.y + Math.min(area.h - 40, R + 8) : area.y + area.h / 2;
  }
  const r0 = isPie ? 0 : R * (1 - (spec.thickness ?? (half ? 0.32 : 0.38)));
  // Media dona: el alto se ajusta al semicírculo (o a la tabla, si es más alta).
  if (half && spec.height === undefined && !(table && narrow)) {
    const tableBottom = table ? ty + n * rowH + noteH : 0;
    frame.setHeight(Math.max(cy + 12, tableBottom) + frame.chrome);
  }

  // Arcos
  const start = half ? Math.PI : -Math.PI / 2;
  const span = half ? Math.PI : Math.PI * 2;
  let a = start;
  const geo = [];
  for (const s of slices) {
    const a1 = a + (s.v / total) * span;
    geo.push({ s, a0: a, a1, mid: (a + a1) / 2 });
    a = a1;
  }
  const sep = theme.marks?.gap ?? 2;
  // Un segmento más fino que su propio borde se borraría: borde proporcional, y encima del de sus vecinos.
  const edge = (q) => Math.min(sep, (q.a1 - q.a0) * R * 0.3), thin = (q) => edge(q) < sep;
  if (geo.length === 1 && !half && !isDashed(geo[0].s)) {
    body.push(el('path', { class: 'pa-m', d: circlePath(cx, cy, R) + (r0 > 0 ? circlePath(cx, cy, r0) : ''), fillRule: 'evenodd', ...paint(geo[0].s), 'data-tip': tipOf(geo[0].s) }));
  } else for (const q of [...geo.filter((q) => !thin(q)), ...geo.filter(thin)]) {
    body.push(el('path', { class: 'pa-m', d: arc(cx, cy, R, r0, q.a0, q.a1), ...paint(q.s), stroke: theme.surface, strokeWidth: r2(edge(q)), strokeLinejoin: 'round', 'data-tip': tipOf(q.s) }));
    // Borde discontinuo por dentro del segmento punteado (el borde exterior separa segmentos).
    if (isDashed(q.s) && !thin(q)) body.push(el('path', { d: arc(cx, cy, R - sep, r0 > 0 ? r0 + sep : 0, q.a0 + sep / R, q.a1 - sep / R), fill: 'none', stroke: H.stroke(colorOf(q.s)), strokeWidth: 1.2, strokeDasharray: DASH.outline, 'pointer-events': 'none' }));
  }

  // Porcentajes dentro de los segmentos que tienen espacio.
  if (inner) {
    const rl = isPie ? R * 0.64 : (R + r0) / 2;
    const thick = R - r0;
    for (const q of geo) {
      const fill = colorOf(q.s);
      const ink = isDashed(q.s) ? theme.ink : textOn(fill, theme);
      const hl = isDashed(q.s) ? halo(theme) : {};
      const p = pct(q.s.v);
      const size = isPie ? 13 : 12;
      const chord = (q.a1 - q.a0) * rl;
      const x = cx + rl * Math.cos(q.mid), y = cy + rl * Math.sin(q.mid);
      // El nombre, en una línea o en dos, sólo si su caja entera cae dentro del segmento.
      const inBox = (w, h) => [[-w, -h], [w, -h], [-w, h], [w, h], [0, -h], [0, h], [-w, 0], [w, 0]].every(([dx, dy]) => {
        const px = x + dx / 2 - cx, py = y + dy / 2 - cy, d = Math.hypot(px, py);
        const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(py, px) - q.mid), Math.cos(Math.atan2(py, px) - q.mid)));
        return d <= R - 3 && d >= r0 + 3 && turn <= (q.a1 - q.a0) / 2;
      });
      const nameLines = mode !== 'inside' ? null : [[q.s.k], wrap(q.s.k, measure(q.s.k, 11.5) * 0.65, 11.5, 400, 2)].find((ls) => !/…$/.test(ls[ls.length - 1]) && inBox(Math.max(...ls.map((l) => measure(l, 11.5))), (size + ls.length * 14) * ctx.textScale));
      if (chord >= measure(p, size, 600) + 10 && (isPie || thick >= size + 8)) {
        const up = nameLines ? nameLines.length * 7 * ctx.textScale : 0;
        body.push(text(x, y + size * 0.35 - up, p, { fill: ink, fontSize: size, fontWeight: 600, textAnchor: 'middle', pointerEvents: 'none', ...hl }));
        if (nameLines) nameLines.forEach((l, i) => body.push(text(x, y + size * 0.35 - up + (i + 1) * 14 * ctx.textScale, l, { fill: ink, fontSize: 11.5, textAnchor: 'middle', pointerEvents: 'none', ...hl })));
      }
    }
  }

  // Etiquetas exteriores con líneas guía, sin choques (una columna por lado).
  if (outside) {
    const rowsL = stacked ? 1 + Math.max(...[...stacked.values()].map((l) => l.length)) : 1;
    const lh = stacked ? (rowsL * 14 + 4) * ctx.textScale : 17;
    const items = geo.map((q) => ({ q, side: Math.cos(q.mid) >= 0 ? 1 : -1, y: cy + (R + 14) * Math.sin(q.mid) }));
    const yMin = area.y + (stacked ? lh / 2 : 8), yMax = half ? cy - 4 : area.y + area.h - (stacked ? lh / 2 : 4);
    for (const side of [1, -1]) {
      const col = items.filter((it) => it.side === side).sort((p, q) => p.y - q.y);
      spreadLabels(col.map((it) => it.y), lh, yMin, yMax).forEach((y, i) => { col[i].y0 = col[i].y; col[i].y = y; });
      // La guía recta que cruzaría la dona va en escuadra: horizontal hacia
      // afuera y luego vertical; las que bajan (o suben) juntas, escalonadas.
      for (const it of col) {
        const x1 = (R + 14) * Math.cos(it.q.mid), y1 = it.y0 - cy, x2 = side * (R + 26), y2 = it.y - cy;
        const t = Math.max(0, Math.min(1, -(x1 * (x2 - x1) + y1 * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2 || 1)));
        it.bent = Math.hypot(x1 + t * (x2 - x1), y1 + t * (y2 - y1)) < R + 8;
      }
      for (const down of [true, false]) {
        const bent = col.filter((it) => it.bent && (it.y > it.y0) === down);
        if (!down) bent.reverse();
        bent.forEach((it, i) => { it.vx = cx + side * (R + 23 - i * Math.min(4, 9 / bent.length)); });
      }
    }
    for (const it of items) {
      const { q, side } = it;
      const p1x = cx + (R + 3) * Math.cos(q.mid), p1y = cy + (R + 3) * Math.sin(q.mid);
      const ex = cx + (R + 14) * Math.cos(q.mid);
      const lx = cx + side * (R + 30);
      const strong = !hl || hl.has(q.s.k);
      body.push(el('path', { d: `M${r2(p1x)},${r2(p1y)}L${r2(ex)},${r2(it.y0)}${it.bent ? `L${r2(it.vx)},${r2(it.y0)}L${r2(it.vx)},${r2(it.y)}` : ''}L${r2(lx - side * 4)},${r2(it.y)}`, fill: 'none', stroke: theme.muted, strokeWidth: 1, opacity: 0.7 }));
      if (stacked) {
        const lines = stacked.get(q.s), step = 14 * ctx.textScale, y0 = it.y + 4 - (lines.length / 2) * step;
        const at = { textAnchor: side > 0 ? 'start' : 'end' };
        body.push(g({ 'data-tip': tipOf(q.s) }, [
          ...lines.map((l, i) => text(lx, y0 + i * step, l, { fill: strong ? theme.ink : theme.muted, fontSize: 12, ...at })),
          text(lx, y0 + lines.length * step, pct(q.s.v), { fill: theme.ink, fontSize: 12.5, fontWeight: 600, ...at }),
        ]));
        continue;
      }
      const name = truncate(q.s.k, outLabW - measure(pct(q.s.v), 12.5, 600) - 5, 12.5);
      const nameW = measure(name, 12.5);
      const anchor = side > 0 ? 'start' : 'end';
      const parts = side > 0
        ? [text(lx, it.y + 4, name, { fill: strong ? theme.ink : theme.muted, fontSize: 12.5 }), text(lx + nameW + 6, it.y + 4, pct(q.s.v), { fill: theme.ink, fontSize: 12.5, fontWeight: 600 })]
        : [text(lx, it.y + 4, pct(q.s.v), { fill: theme.ink, fontSize: 12.5, fontWeight: 600, textAnchor: anchor }), text(lx - measure(pct(q.s.v), 12.5, 600) - 6, it.y + 4, name, { fill: strong ? theme.ink : theme.muted, fontSize: 12.5, textAnchor: anchor })];
      body.push(g({ 'data-tip': tipOf(q.s) }, parts));
    }
  }

  // Centro: total o segmento destacado (solo dona).
  if (!isPie) {
    const focusSlice = hl ? slices.find((s) => hl.has(s.k)) : null;
    const big = spec.centerValue ?? (focusSlice ? pct(focusSlice.v) : fmt(total));
    const small = spec.centerLabel ?? (focusSlice ? focusSlice.k : 'Total');
    let bigSize = Math.min(half ? 38 : 34, r0 * (half ? 0.55 : 0.5));
    while (bigSize > 12 && measure(big, bigSize, 600) > r0 * 1.7) bigSize -= 1;
    if (half) {
      body.push(text(cx, cy - 6, big, { fill: theme.ink, fontSize: bigSize, fontWeight: 600, textAnchor: 'middle' }));
      body.push(text(cx, cy - 6 - bigSize * ctx.textScale - 2, truncate(small, r0 * 1.6, 12), { fill: theme.lede, fontSize: 12, textAnchor: 'middle' }));
    } else {
      body.push(text(cx, cy + bigSize * ctx.textScale * 0.32 - 4 * (ctx.textScale - 1), big, { fill: theme.ink, fontSize: bigSize, fontWeight: 600, textAnchor: 'middle' }));
      body.push(text(cx, cy + bigSize * ctx.textScale * 0.32 + 18 * ctx.textScale, truncate(small, r0 * 1.6, 12), { fill: theme.lede, fontSize: 12, textAnchor: 'middle' }));
    }
  }

  // Tabla-leyenda: nombre, % y valor. La identidad nunca depende solo del color.
  if (table) {
    const colGap = 20;
    const lw = narrow ? Math.min(natW, (area.w - colGap * (tcols - 1)) / tcols) : sideW;
    if (narrow) tx = area.x + (area.w - lw * tcols - colGap * (tcols - 1)) / 2;
    const tx0 = tx;
    // En dos columnas angostas el valor cede su lugar al nombre (queda en el tooltip).
    // Si el dato ya es un porcentaje, la segunda columna sólo lo repetiría.
    const digits = (s) => s.replace(/[^\d.,]/g, '');
    const twice = Math.abs(total - 100) < 0.5 && slices.every((s) => digits(fmt(s.v)) === digits(pct(s.v)));
    const showVal = !twice && (tcols === 1 || lw >= natW);
    const vw = showVal ? valW + 14 : 0;
    slices.forEach((s, i) => {
      const y = ty + (i % rows()) * rowH + rowH / 2;
      tx = tx0 + Math.floor(i / rows()) * (lw + colGap);
      const strong = !hl || hl.has(s.k);
      const parts = [
        el('rect', { x: tx, y: y - rowH / 2, width: lw, height: rowH, fill: 'transparent' }),
        isDashed(s)
          ? el('rect', { x: tx + 0.6, y: y - 4.4, width: 8.8, height: 8.8, rx: 2, fill: H.fill(colorOf(s)), stroke: H.stroke(colorOf(s)), strokeWidth: 1.1, strokeDasharray: DASH.legend })
          : el('rect', { x: tx, y: y - 5, width: 10, height: 10, rx: 2.5, fill: colorOf(s) }),
        text(tx + 18, y + 4.5, truncate(s.k, lw - 18 - vw - pctW - (showVal ? 14 : 8), 13), { fill: strong ? theme.ink : theme.muted, fontSize: 13 }),
        text(tx + lw - vw, y + 4.5, pct(s.v), { fill: theme.ink, fontSize: 13, fontWeight: 600, textAnchor: 'end' }),
        !showVal ? '' : text(tx + lw, y + 4.5, fmt(s.v), { fill: theme.lede, fontSize: 12.5, textAnchor: 'end' }),
      ];
      body.push(g({ 'data-tip': tipOf(s) }, parts));
    });
    // Lo que no entra en la dona (≤ 0 o vacío) se dice, no se pierde en silencio.
    if (skipped) {
      const ny = ty + rows() * rowH + 14;
      body.push(text(tx0 + 18, ny, T(locale, `Se omite${skipped > 1 ? 'n' : ''} ${skipped} valor${skipped > 1 ? 'es' : ''} vacío${skipped > 1 ? 's' : ''}, cero o negativo${skipped > 1 ? 's' : ''}.`, `${skipped} empty, zero or negative value${skipped > 1 ? 's' : ''} left out.`), { fill: theme.muted, fontSize: 11.5 }));
    }
  }

  const kind = say(locale, isPie ? ['Gráfico de torta', 'Pie chart', 'Gráfico de pizza', 'Camembert', 'Kreisdiagramm'] : ['Gráfico de dona', 'Donut chart', 'Gráfico de rosca', 'Anneau', 'Ringdiagramm']);
  const desc = say(locale, ['{0} de {1}, {2 parte|partes}.', '{0} of {1}, {2 part|parts}.', '{0} de {1}, {2 parte|partes}.', '{0} : {1}, {2 part|parts}.', '{0}: {1}, {2 Teil|Teile}.'], kind, fieldName(null, valueF, locale) || T(locale, 'número de filas', 'number of rows'), slices.length)
    + ' ' + slices.map((s) => `${s.k} ${pct(s.v)}`).join(', ') + '.'
    + (skipped ? say(locale, [' Se {0|omite|omiten} {0 valor vacío|valores vacíos}, cero o {0|negativo|negativos}.', ' {0 empty, zero or negative value|empty, zero or negative values} left out.', ' {0 valor vazio, zero ou negativo omitido|valores vazios, zero ou negativos omitidos}.', ' {0 valeur vide, nulle ou négative omise|valeurs vides, nulles ou négatives omises}.', ' {0 leerer, negativer oder Nullwert|leere, negative oder Nullwerte} ausgelassen.'], skipped) : '');
  return frame.finish(body, { desc, type: isPie ? 'pie' : 'donut', defs: H.defs() });
}

/** Torta: dona sin agujero, con porcentajes dentro. */
export function pie(spec, theme) {
  return donut({ ...spec, thickness: 1 }, theme);
}
