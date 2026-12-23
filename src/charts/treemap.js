// Treemap de varios niveles. Cada grupo de primer nivel es un bloque de un
// solo color sólido (sus teselas lo comparten, sin degradé ni transparencia),
// separado del resto por un canal ancho del color del fondo;
// dentro, canales finos. Título del grupo arriba del bloque cuando hay lugar,
// etiquetas que sólo aparecen si caben. Drill-down: data-drill + spec.focus.
import { tipper } from '../tooltip.js';
import { el, g, text, linkWrap, json, r2 } from '../svg.js';
import { measure, wrap, truncate } from '../text.js';
import { makeFormat, formatNumber, signed, deltaPct } from '../format.js';
import { textOn, ramp } from '../theme.js';
import { ensureData, highlightSet, blank } from '../data.js';
import { createFrame } from '../frame.js';
import { binnedScale } from '../colorscales.js';
import { ctx } from '../context.js';
import { buildHierarchy, focusNode, assignColors, shareFmt, breadcrumb, height, familyLegend, skippedNote, skippedText, SEP } from '../hierarchy.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName } from '../meta.js';

/** Algoritmo squarified (Bruls, Huizing & van Wijk, 2000). */
export function squarify(items, x, y, w, h) {
  const out = [];
  const total = items.reduce((a, b) => a + b.value, 0);
  if (total <= 0 || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  const nodes = items.map((it) => ({ it, area: it.value * scale })).filter((n) => n.area > 0);
  let rect = { x, y, w, h };
  let row = [];
  // La fila en curso, resumida: suma, mayor y menor (recorrerla entera por cada tesela era cuadrático).
  let sm = 0, mx = 0, mn = Infinity;
  const worst = (s, hi, lo, side) => Math.max((side * side * hi) / (s * s), (s * s) / (side * side * lo));
  const layoutRow = (r, last) => {
    const s = r.reduce((a, b) => a + b.area, 0);
    if (rect.w >= rect.h) {
      const cw = last ? rect.w : s / rect.h;
      let cy = rect.y;
      r.forEach((n, i) => { const ch = i === r.length - 1 ? rect.y + rect.h - cy : n.area / cw; out.push({ ...n.it, x: rect.x, y: cy, w: cw, h: ch }); cy += ch; });
      rect = { x: rect.x + cw, y: rect.y, w: rect.w - cw, h: rect.h };
    } else {
      const ch = last ? rect.h : s / rect.w;
      let cx = rect.x;
      r.forEach((n, i) => { const cw = i === r.length - 1 ? rect.x + rect.w - cx : n.area / ch; out.push({ ...n.it, x: cx, y: rect.y, w: cw, h: ch }); cx += cw; });
      rect = { x: rect.x, y: rect.y + ch, w: rect.w, h: rect.h - ch };
    }
  };
  nodes.forEach((n, idx) => {
    const side = Math.min(rect.w, rect.h);
    const s2 = sm + n.area, hi = Math.max(mx, n.area), lo = Math.min(mn, n.area);
    if (!row.length || worst(s2, hi, lo, side) <= worst(sm, mx, mn, side)) { row.push(n); sm = s2; mx = hi; mn = lo; }
    else { layoutRow(row, false); row = [n]; sm = mx = mn = n.area; }
    if (idx === nodes.length - 1) layoutRow(row, true);
  });
  return out;
}

// Separación entre hermanos: un canal ancho entre grupos de primer nivel
// (el fondo hace de borde, sin trazos), uno fino entre subgrupos y casi nada
// entre las teselas de un mismo grupo; así el grupo se lee como un bloque.
// Un treemap de un solo nivel conserva sus 4 px.
const gapFor = (kids, d, narrow) => (!kids.some((c) => c.children.length) ? (d <= 1 ? 4 : 1.5) : d <= 1 ? (narrow ? 4 : 6) : 2);

// `groupTitles`: la franja con el nombre de un grupo. Alto por profundidad
// visible (1 = primer nivel). Se dibuja sólo si el grupo es bastante más alto
// que ella (la franja no se come el grupo): si no, el nombre va dentro del
// grupo cuando sus teselas no tienen etiqueta, o queda en el tooltip.
const BAND = (d) => (d <= 1 ? 20 : 17);
const bandFits = (w, h, bh) => w >= 56 && h >= bh * 3;

/**
 * Squarify de grupos que llevan una franja de título arriba. La franja no se le
 * resta a sus teselas: su área se suma al peso del grupo, así el interior de
 * cada grupo sigue midiendo su valor a la misma escala que el resto (las áreas
 * siguen siendo exactas). El ancho de la franja depende del rectángulo que el
 * grupo recibe y el rectángulo, del peso: unas pocas pasadas bastan.
 */
function squarifyBanded(items, x, y, w, h, bh, gap) {
  if (!bh) return squarify(items, x, y, w, h);
  const extra = new Map(items.map((c) => [c, 0]));
  let rects = [];
  for (let pass = 0; pass < 6; pass++) {
    const weighted = items.map((c) => ({ node: c, value: c.value + extra.get(c) }));
    const tot = weighted.reduce((a, b) => a + b.value, 0);
    if (!(tot > 0)) return [];
    // escala del interior: el área sin franjas sobre la suma de los valores
    rects = squarify(weighted, x, y, w, h);
    const bandArea = rects.reduce((a, r) => a + (bandFits(r.w - gap, r.h - gap, bh) ? (r.w - gap) * bh : 0), 0);
    const k = (w * h - bandArea) / items.reduce((a, c) => a + c.value, 0);
    let moved = 0;
    for (const r of rects) {
      const e = bandFits(r.w - gap, r.h - gap, bh) && k > 0 ? ((r.w - gap) * bh) / k : 0;
      moved = Math.max(moved, Math.abs(e - extra.get(r.node)));
      extra.set(r.node, e);
    }
    if (moved < 1e-6 * tot) break;
  }
  return rects.map((r) => ({ ...r.node, x: r.x, y: r.y, w: r.w, h: r.h }));
}

export function treemap(spec, theme) {
  const locale = spec.locale || 'es';
  const { root, fields, valueField, skipped } = buildHierarchy(spec, { rest: true });
  const focus = focusNode(root, spec.focus);
  // El color sigue a la entidad: se asigna sobre el árbol completo, así al
  // entrar a un grupo sus elementos conservan la familia de color del padre.
  const single = height(root) <= 1 && spec.colorBy !== 'label';
  assignColors(root, theme, spec, { single });
  const allValues = [];
  (function walk(n) { allValues.push(n.value); n.children.forEach(walk); })(root);
  const fmt = makeFormat(spec.format, locale, allValues);
  const share = shareFmt(locale);
  const hl = highlightSet(spec);
  const dim = (n) => !!hl && !n.path.some((p) => hl.has(p));

  // Variación vs. el periodo anterior (con `time`) o vs. `compareData`.
  const prevRows = spec.compareData ?? spec._prev?.data;
  const prevLabel = spec.compareLabel ?? spec._prev?.label;
  const prevMap = new Map();
  if (prevRows && prevRows.length) {
    const pr = buildHierarchy({ ...spec, data: prevRows, time: undefined }, { rest: true, allowEmpty: true }).root;
    (function walk(n) { prevMap.set(n.path.join('\u0000'), n.value); n.children.forEach(walk); })(pr);
  }
  const changeOf = (n) => { const pv = prevMap.get(n.path.join('\u0000')); return pv > 0 ? n.value / pv - 1 : null; };
  const showChange = prevMap.size > 0 && spec.change !== false;
  const byChange = showChange && spec.colorBy === 'change';
  const pctTxt = (c) => (c === null ? '' : `${c > 0 ? '▲' : c < 0 ? '▼' : '■'} ${deltaPct(c, locale)}`);
  let cMax = 0;
  if (byChange) (function walk(n) { if (!n.children.length) { const c = changeOf(n); if (c !== null) cMax = Math.max(cMax, Math.abs(c)); } n.children.forEach(walk); })(focus);
  cMax = spec.changeDomain ?? (Math.ceil(Math.min(1, cMax || 0.1) * 20) / 20);
  // Crecimiento en el tono frío, caída en el cálido; gris neutro sin cambio.
  // Con una colormap propia (cmap) se respeta su orientación: bajo → alto.
  const divRamp = theme.cmap ? [...theme.diverging] : [...theme.diverging].reverse();
  // Con `colorScale: { colors, breaks }` la variación va por clases (cortes en fracción: 0,1 = 10 %).
  const bins = byChange ? binnedScale(spec) : null;
  const changeColor = (c) => (c === null ? theme.tint : bins ? bins.color(c) : ramp(divRamp, 0.5 + Math.max(-1, Math.min(1, c / cMax)) / 2));

  // Leyenda del primer nivel visible, con su participación: la leyenda también informa.
  let legend = [];
  if (byChange) {
    const lab = signed((v) => formatNumber(v * 100, 0, locale) + '%');
    const ttl = T(locale, 'Variación', 'Change') + (prevLabel ? ' vs ' + prevLabel : '');
    legend = bins
      ? [{ type: 'steps', colors: bins.colors, labels: bins.breaks.map(lab), title: ttl }]
      : [{ type: 'ramp', stops: divRamp, min: lab(-cMax), max: lab(cMax), domain: [-cMax, cMax], format: lab, title: ttl }];
  } else if (height(root) > 1 && root.children.length > 1) {
    // Leyenda del primer nivel, también al entrar a un grupo: clic = ver solo
    // esa categoría en todo el plano; shift + clic = quitarla (en el navegador).
    legend = familyLegend(root, theme, spec, { dim, active: focus.path[0], label: (c) => `${c.name} ${share(c.value, root.value)}` });
  }

  // En pantallas angostas el treemap crece hacia abajo: rectángulos legibles.
  const W = spec.width || 720;
  const frame = createFrame(spec, theme, { height: W < 560 ? Math.round(Math.min(560, W * 1.35)) : Math.round(Math.max(460, Math.min(640, W * 0.64))) });
  let area = frame.layout(legend);
  const body = [];
  const bc = breadcrumb(focus, area.x, area.y, area.w, theme, locale);
  if (bc.h) { body.push(bc.svg); area = { ...area, y: area.y + bc.h, h: area.h - bc.h }; }
  const note = skippedNote(skipped, area, theme, locale);
  body.push(note.svg);
  area = note.area;

  const total = focus.value;
  const grand = root.value;
  const R = theme.marks?.barRadius ?? 4;

  const TT = tipper(spec, ensureData(spec), locale);
  const tipFor = (n) => {
    const parentShare = n.parent && n.parent.value ? share(n.value, n.parent.value) : '';
    const ch = showChange ? changeOf(n) : null;
    return TT(Object.fromEntries(n.path.map((v, i) => [fields[i], v])),
      n.path.join(SEP),
      `${fmt(n.value)} · ${share(n.value, grand)} ${T(locale, 'del total', 'of total')}`,
      n.parent && n.parent.depth > 0 ? `${parentShare} ${T(locale, 'de', 'of')} ${n.parent.name}` : '',
      ch !== null ? `${pctTxt(ch)} ${prevLabel ? 'vs ' + prevLabel : ''}`.trim() : ''
    );
  };
  // `href: "campo"`: cada hoja enlaza a la URL de su fila.
  const hrefs = new Map();
  if (spec.href) for (const r of ensureData(spec)) {
    let last = fields.length;
    while (last > 1 && blank(r[fields[last - 1]])) last--; // una rama corta termina en su padre
    const k = fields.slice(0, last).map((f) => String(r[f])).join('\u0000');
    if (!hrefs.has(k)) hrefs.set(k, r[spec.href]);
  }
  const hrefOf = (n) => hrefs.get(n.path.join('\u0000'));

  // `shareOf`: dentro de un grupo (`focus`), la participación que escribe cada
  // tesela: la del grupo (por defecto), la del total, o las dos.
  const shareOf = spec.shareOf ?? 'group';
  const ofTotal = T(locale, 'del total', 'of total');
  // Si la cifra larga no cabe, una más corta antes que ninguna: con "both", la
  // del grupo; con "total", la cifra sola (el tooltip dice de qué).
  const shareText = (n) => {
    if (!focus.path.length || shareOf === 'group') return share(n.value, total);
    if (shareOf === 'total') return [`${share(n.value, grand)} ${ofTotal}`, share(n.value, grand)];
    return [`${share(n.value, total)} · ${share(n.value, grand)} ${ofTotal}`, share(n.value, total)];
  };
  // `tileLabels: "wrap"`: el nombre en dos o tres líneas aunque la cifra no
  // quepa, y si ni así, recortado con «…»; por defecto, sólo si cabe entero.
  const wrapMode = spec.tileLabels === 'wrap';
  // `groupTitles`: true = el primer nivel visible; una lista = esas
  // profundidades (1 = primer nivel); false = nunca. Por omisión ("auto"), el
  // primer nivel lleva título cuando el color no basta para reconocer a los
  // grupos: color por variación, `highlight` (el resto va en gris), grupos que
  // caen en el gris de «Otros», sin leyenda, o dentro de un grupo (`focus`),
  // donde todos sus subgrupos comparten el color del padre. Con tres niveles o
  // más, el segundo siempre: ni el color ni la leyenda lo nombran, y sus hojas
  // suelen repetirse de un grupo a otro («Asia» bajo cada producto).
  const gt = spec.groupTitles ?? 'auto';
  const colorBlind = byChange || !!hl || root.children.some((c) => c.folded) || spec.legend === false || focus.path.length > 0;
  const bandDepths = new Set(gt === 'auto' ? [colorBlind && 1, height(focus) >= 3 && 2].filter(Boolean) : gt === true ? [1] : Array.isArray(gt) ? gt.map(Number) : []);
  const bandOf = (d) => (bandDepths.has(d) ? BAND(d) : 0);
  const narrow = area.w < 560;
  const leafFill = (n) => (dim(n) ? theme.dim : byChange ? changeColor(changeOf(n)) : n.color);
  /** La hoja más grande bajo un nodo: la que squarify deja arriba a la izquierda. */
  const firstLeaf = (n) => (n.children.length ? firstLeaf(n.children[0]) : n);
  // Título: nombre y participación (y el valor con `showValues`); la cifra se
  // cae antes que el nombre y el nombre se recorta con «…» sólo si no cabe solo.
  const titleText = (n) => [share(n.value, total), spec.showValues ? fmt(n.value) : null].filter(Boolean).join(' · ');

  function drawLeaf(n, x, y, w, h, relDepth) {
    if (w < 0.6 || h < 0.6) return '';
    const ch = showChange ? changeOf(n) : null;
    const fill = leafFill(n);
    const rx = Math.max(0, Math.min(R - 1, w / 6, h / 6));
    const parts = [el('rect', { x, y, width: w, height: h, rx, fill })];
    const extra = [spec.showValues ? fmt(n.value) : null, ch !== null ? pctTxt(ch) : null].filter(Boolean).join(' · ');
    parts.push(...tileLabel(n.name, shareText(n), x, y, w, h, textOn(fill, theme), extra || null, relDepth, wrapMode));
    const drill = relDepth === 1 && n.children.length ? json(n.path) : undefined;
    return linkWrap(hrefOf(n), g({ class: 'pa-m', 'data-tip': tipFor(n), 'data-drill': drill }, parts));
  }

  function drawNode(n, x, y, w, h, relDepth) {
    // Hoja visible (sin hijos o al fondo de la jerarquía mostrada).
    if (!n.children.length) return drawLeaf(n, x, y, w, h, relDepth);
    // Con título, la franja se suma al área del grupo (squarifyBanded): el
    // área de sus teselas sigue siendo su valor.
    const parts = [];
    let iy = y, ih = h;
    const bh = bandOf(relDepth);
    const banded = bh && bandFits(w, h, bh);
    if (banded) {
      // El título, sobre el fondo y no sobre una tesela.
      // Un bloque ancho lleva el título un poco más grande.
      const fs0 = relDepth <= 1 ? (w >= 220 ? 14 : 12.5) : 11.5;
      const sub = titleText(n);
      const room = w - 4;
      // Un nombre que no cabe baja hasta dos puntos y medio antes de recortarse con «…».
      const fs = [fs0, fs0 - 1.5, fs0 - 2.5].find((f) => measure(n.name, f, 600) <= room) ?? fs0;
      const full = measure(`${n.name}  ${sub}`, fs, 600) <= room;
      const name = full ? n.name : truncate(n.name, room, fs, 600);
      const muted = dim(n);
      const label = [text(x + 1, y + bh - 6, name, { fill: muted ? theme.muted : theme.ink, fontSize: fs, fontWeight: 600 })];
      if (full) label.push(text(x + 1 + measure(n.name, fs, 600) + 6, y + bh - 6, sub, { fill: theme.muted, fontSize: fs - 1 }));
      parts.push(g({ class: 'pa-band', 'data-tip': relDepth === 1 ? undefined : tipFor(n) }, label));
      iy += bh; ih -= bh;
    }
    const gap = gapFor(n.children, relDepth + 1, narrow);
    const childBand = n.children.some((c) => c.children.length) ? bandOf(relDepth + 1) : 0;
    const rects = squarifyBanded(n.children, x, iy, w, ih, childBand, gap);
    const inner = rects.map((c) => drawNode(c, c.x + gap / 2, c.y + gap / 2, c.w - gap, c.h - gap, relDepth + 1));
    parts.push(...inner);
    // Grupo con título pedido pero sin lugar para la franja: si ninguna de sus
    // teselas lleva nombre, el del grupo va dentro, sobre ellas (sin capturar
    // el puntero, así cada tesela conserva su tooltip).
    // En un segundo nivel titulado por omisión no: cruzaría los canales de sus teselas.
    if (bh && !banded && (relDepth === 1 || gt !== 'auto') && !inner.some((s) => s.includes('<text'))) {
      const lab = tileLabel(n.name, titleText(n), x, y, w, h, textOn(leafFill(firstLeaf(n)), theme), null, relDepth);
      if (lab.length) parts.push(g({ class: 'pa-glabel', 'pointer-events': 'none' }, lab));
    }
    const drill = relDepth === 1 ? json(n.path) : undefined;
    return g({ class: relDepth === 1 ? 'pa-group' : undefined, 'data-tip': relDepth === 1 ? tipFor(n) : undefined, 'data-drill': drill }, parts);
  }

  const g1 = gapFor(focus.children, 1, narrow);
  const topBand = focus.children.some((c) => c.children.length) ? bandOf(1) : 0;
  const rects = squarifyBanded(focus.children, area.x - g1 / 2, area.y - g1 / 2, area.w + g1, area.h + g1, topBand, g1);
  const blocks = rects.map((r) => drawNode(r, r.x + g1 / 2, r.y + g1 / 2, r.w - g1, r.h - g1, 1));
  // Con grupos, al pasar el puntero por uno los demás se atenúan (sólo CSS).
  const grouped = focus.children.some((c) => c.children.length) && focus.children.length > 1;
  body.push(grouped ? g({ class: 'pa-groups' }, blocks) : blocks.join(''));

  const leaves = [];
  (function walk(n) { if (!n.children.length) leaves.push(n); n.children.forEach(walk); })(focus);
  const top3 = leaves.sort((a, b) => b.value - a.value).slice(0, 3).map((l) => `${l.name} ${share(l.value, total)}`).join(', ');
  const what = fieldName(null, valueField, locale) || T(locale, 'número de filas', 'number of rows');
  const where = focus.path.length ? ` (${focus.path.join(SEP)})` : '';
  const desc = say(locale, [
    'Treemap de {0} en {1 nivel|niveles}, total {2}. Mayores: {3}.',
    'Treemap of {0} across {1 level|levels}, total {2}. Largest: {3}.',
    'Treemap de {0} em {1 nível|níveis}, total {2}. Maiores: {3}.',
    'Treemap : {0}, {1 niveau|niveaux}, total {2}. Les plus grands : {3}.',
    'Treemap: {0}, {1 Ebene|Ebenen}, Summe {2}. Größte: {3}.',
  ], what + where, fields.length, fmt(total), top3);
  return frame.finish(body, { desc: `${desc} ${skippedText(skipped, locale)}`.trim(), type: 'treemap' });
}

/**
 * Etiqueta dentro del rectángulo solo si cabe; tamaño según el área. `pct` es
 * la cifra o una lista de cifras de la más larga a la más corta: se escribe la
 * primera que cabe bajo el nombre. Con `wrapMode`, el nombre toma las líneas
 * que quepan a lo alto (más de tres si hay lugar) y la cifra va debajo siempre
 * que quepa a algún tamaño; sólo si no, el nombre solo. Una tesela angosta y
 * alta donde nada cabe a lo ancho lleva el nombre girado, de abajo hacia arriba.
 */
export function tileLabel(name, pct, x, y, w, h, fill, value, depth, wrapMode = false) {
  // Ni el nombre más corto cabe: miles de teselas ínfimas no se miden.
  if (w < 15 * Math.min(1, ctx.textScale) || h < 15 * Math.min(1, ctx.textScale)) return [];
  const out = flatLabel(name, pct, x, y, w, h, fill, value, depth, wrapMode);
  if (out.length || h < w * 1.3) return out;
  const X = ctx.textScale;
  const sub = [].concat(pct)[0] ?? '';
  for (let size = Math.min(12, (w - 6) / X); size >= 9.5; size -= 0.5) {
    const nw = measure(name, size, 600);
    if (nw > h - 12) continue;
    const at = (dy) => `translate(${r2(x + w / 2 + size * X * 0.35)},${r2(y + dy)}) rotate(-90)`;
    out.push(text(0, 0, name, { transform: at(6), fill, fontSize: size, fontWeight: 600, textAnchor: 'end' }));
    if (sub && nw + 8 + measure(sub, size * 0.85) <= h - 12) out.push(text(0, 0, sub, { transform: at(6 + nw + 8), fill, fontSize: size * 0.85, textAnchor: 'end' }));
    return out;
  }
  return out;
}

function flatLabel(name, pct, x, y, w, h, fill, value, depth, wrapMode) {
  const out = [];
  const pad = w < 60 || h < 40 ? 5 : 8;
  const maxSize = depth <= 1 ? 24 : depth === 2 ? 18 : 15;
  const subs = [].concat(pct).map((p) => (value ? `${p} · ${value}` : p));
  const X = ctx.textScale;
  const room = w - pad * 2;
  const sizes = [];
  for (let size = Math.min(maxSize, Math.max(10, Math.sqrt(w * h) / 8.5)); size >= 9.5; size -= 1) sizes.push(size);
  // Líneas del nombre: tres como máximo, o en `wrap` las que quepan a lo alto.
  const linesAt = (size, lh, below) => wrap(name, room, size, 600, wrapMode ? Math.max(3, Math.floor((h - pad * 1.5 - below) / lh)) : 3);
  const put = (lines, size, lh, sub, pctSize) => {
    lines.forEach((l, i) => out.push(text(x + pad, y + pad + size * X * 0.88 + i * lh, l, { fill, fontSize: size, fontWeight: 600 })));
    if (sub !== undefined) out.push(text(x + pad, y + pad + size * X * 0.88 + (lines.length - 1) * lh + pctSize * X + 4, sub, { fill, fontSize: pctSize }));
    return out;
  };
  const fitsWidth = (lines, size) => lines.every((l) => measure(l, size, 600) <= room) && !/…$/.test(lines[lines.length - 1]);
  /** El nombre con su cifra (la primera que quepa), o null. */
  const withShare = (size, cands = subs) => {
    const lh = size * X * 1.14;
    const pctSize = Math.max(9.5, size * 0.78);
    const lines = linesAt(size, lh, pctSize * X + 3);
    const need = pad + lines.length * lh + 3 + pctSize * X + pad * 0.5;
    if (!fitsWidth(lines, size) || need > h) return null;
    const names = Math.max(...lines.map((l) => measure(l, size, 600)));
    for (const sub of cands) if (Math.max(names, measure(sub, pctSize)) <= room) return put(lines, size, lh, sub, pctSize);
    return null;
  };
  /** Sólo el nombre: en una línea, o (en `wrap`) en las que quepan a lo alto. */
  const nameOnly = (size) => {
    const lh = size * X * 1.14;
    const lines = linesAt(size, lh, 0);
    const fitsW = fitsWidth(lines, size);
    if (lines.length === 1 && fitsW && pad + lh <= h) return put(lines, size, lh);
    if (wrapMode && fitsW && pad + lines.length * lh <= h) return put(lines, size, lh);
    return null;
  };
  // Cada cifra, de la más larga a la más corta, a cualquier tamaño: la larga
  // a un tamaño menor antes que la corta a uno mayor.
  if (wrapMode || subs.length > 1) {
    for (const sub of subs) for (const size of sizes) if (withShare(size, [sub])) return out;
    for (const size of sizes) if (nameOnly(size)) return out;
    if (!wrapMode) return out;
  } else {
    for (const size of sizes) if (withShare(size) || nameOnly(size)) return out;
    // Una tesela grande pero angosta (una columna alta) no se queda muda: el
    // nombre va recortado al tamaño mínimo, como en `wrap`.
    if (w * h < 3600 || h < 48) return out;
  }
  // Ni entero cabe: al tamaño mínimo, en las líneas que quepan, la última
  // (o una palabra más ancha que la tesela) recortada con «…»; con la cifra
  // debajo si queda lugar para ella.
  const size = 9.5, lh = size * X * 1.14, pctSize = 9.5;
  if (room < measure('Abc…', size, 600)) return out;
  const cut = (rows) => wrap(name, room, size, 600, rows).map((l) => truncate(l, room, size, 600));
  // Un muñón («Molibde…», «Aliment… procesa…») se ve peor que la tesela sin
  // nombre (que igual lo tiene en el tooltip): sólo palabras enteras, salvo con `tileLabels: "wrap"`.
  const empty = (lines) => lines.every((l) => l === '…' || l.length < 2) || (!wrapMode && lines.some((l) => /…/.test(l)));
  const rows = Math.floor((h - pad) / lh);
  if (rows < 1) return out;
  const lines = cut(rows);
  if (empty(lines)) return out;
  // La cifra, sólo si no le quita líneas al nombre.
  const rowsS = Math.floor((h - pad - pctSize * X - 4 - pad * 0.5) / lh);
  const sub = subs.find((t) => measure(t, pctSize) <= room);
  if (rowsS >= 1 && sub !== undefined) {
    const withSub = cut(rowsS);
    if (withSub.length >= lines.length && !empty(withSub)) return put(withSub, size, lh, sub, pctSize);
  }
  return put(lines, size, lh);
}
