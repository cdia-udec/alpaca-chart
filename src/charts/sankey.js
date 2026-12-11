// Sankey: flujos entre etapas (presupuesto → áreas, origen → destino).
// El grosor es proporcional al valor; el color sigue al origen.
//
// `nodes: [{ id, label, sub, color, column, tip }]` separa el id del rótulo: el
// mismo lugar puede estar en dos etapas («Antofagasta» región y «Antofagasta»
// aduana) sin fundirse ni formar un ciclo. `column` fija la etapa, `order:
// "given"` respeta el orden de `nodes`, `stages` rotula las columnas y
// `linkColor` decide si un flujo lleva el color de su origen o de su destino.
//
// `relax: true` (o un número de px) separa los rótulos de cada columna: muchos
// nodos chicos apilados dejan sus nombres uno encima del otro. Cada rótulo se
// corre lo mínimo (regresión isotónica: la menor suma de desplazamientos al
// cuadrado que deja `gap` px entre centros, dentro del área), todos llevan
// nombre y segunda línea, y el que se movió lleva una guía hasta su nodo. Sin
// `height`, el gráfico crece hasta que caben.
//
// `midLabels: "center"` es la composición angosta: en 358 px una etapa del
// medio tiene ~40 px a su derecha y «Productos minerales» quedaba en «Produ…».
// Centrado sobre su nodo, el rótulo dispone del espacio entre las dos etapas
// vecinas, parte un nombre largo en dos líneas y lleva halo sobre los flujos.
import { el, g, text, tip, f1 } from '../svg.js';
import { halo } from '../theme.js';
import { tipper } from '../tooltip.js';
import { measure, truncate, wrap } from '../text.js';
import { makeFormat } from '../format.js';
import { ensureData, requireField, num, fieldsOf, fieldKind, PlotError } from '../data.js';
import { createFrame } from '../frame.js';
import { isEn } from '../i18n.js';

export function sankey(spec, theme) {
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const from = spec.from ?? spec.source_field ?? (fields.includes('source') ? 'source' : fields.includes('from') ? 'from' : fields[0]);
  const to = spec.to ?? (fields.includes('target') ? 'target' : fields.includes('to') ? 'to' : fields[1]);
  const valueF = spec.value ?? fields.find((f) => f !== from && f !== to && fieldKind(data, f) === 'number');
  requireField(data, from, 'from');
  requireField(data, to, 'to');
  requireField(data, valueF, 'value');
  const locale = spec.locale || 'es';
  const en = isEn(locale);

  // Enlaces agregados (valores no finitos o ≤ 0 se ignoran).
  const lmap = new Map();
  for (const r of data) {
    const v = num(r[valueF]);
    if (!(v > 0) || !Number.isFinite(v)) continue;
    const s = String(r[from]), t = String(r[to]);
    if (s === t) continue;
    const k = s + '\u0000' + t;
    lmap.set(k, (lmap.get(k) || 0) + v);
  }
  const links = [...lmap.entries()].map(([k, v]) => { const [s, t] = k.split('\u0000'); return { s, t, v }; });
  if (!links.length) {
    throw en
      ? new PlotError('The sankey has no positive flows between different nodes.', `Check \`${valueF}\`: it needs values > 0, and \`${from}\` must differ from \`${to}\` (self-loops are dropped).`)
      : new PlotError('El sankey no tiene flujos positivos entre nodos distintos.', `Revisa \`${valueF}\`: necesita valores > 0, y \`${from}\` debe ser distinto de \`${to}\` (los bucles se omiten).`);
  }
  const meta = new Map((Array.isArray(spec.nodes) ? spec.nodes : []).filter((n) => n && n.id !== undefined).map((n) => [String(n.id), n]));
  const given = [...meta.keys()];
  const seen = [...new Set(links.flatMap((l) => [l.s, l.t]))];
  const names = [...given.filter((n) => seen.includes(n)), ...seen.filter((n) => !meta.has(n))];
  const nodes = new Map(names.map((n, i) => [n, { id: n, name: String(meta.get(n)?.label ?? n), sub: meta.get(n)?.sub, tipText: meta.get(n)?.tip, column: meta.get(n)?.column, rank: i, in: [], out: [], depth: 0 }]));
  for (const l of links) { l.sn = nodes.get(l.s); l.tn = nodes.get(l.t); l.sn.out.push(l); l.tn.in.push(l); }
  for (const n of nodes.values()) n.value = Math.max(sum(n.in), sum(n.out));

  // Un sankey fluye en una dirección: un ciclo (a → b → a) no tiene etapas.
  const cycle = findCycle(nodes);
  if (cycle) {
    const path = cycle.join(' → ');
    throw en
      ? new PlotError(`The sankey has a cycle (${path}): flows must go one way, stage by stage.`, 'Name each stage apart ("Chile (origin)" → "Chile (destination)"), drop the return flows, or use `type: "chord"` for two-way exchanges.')
      : new PlotError(`El sankey tiene un ciclo (${path}): los flujos deben ir en una sola dirección, etapa por etapa.`, 'Distingue las etapas ("Chile (origen)" → "Chile (destino)"), quita los flujos de vuelta o usa `type: "chord"` para intercambios en ambos sentidos.');
  }

  // Profundidad = camino más largo desde un origen.
  for (let it = 0; it < names.length; it++) {
    let changed = false;
    for (const l of links) if (l.tn.depth < l.sn.depth + 1) { l.tn.depth = l.sn.depth + 1; changed = true; }
    if (!changed) break;
  }
  let maxDepth = Math.max(...[...nodes.values()].map((n) => n.depth));
  for (const n of nodes.values()) if (!n.out.length) n.depth = maxDepth; // sumideros a la derecha
  // Etapa fijada a mano: manda sobre la calculada.
  if ([...nodes.values()].some((n) => Number.isInteger(n.column))) {
    for (const n of nodes.values()) if (Number.isInteger(n.column)) n.depth = n.column;
    maxDepth = Math.max(...[...nodes.values()].map((n) => n.depth));
  }
  const cols = Array.from({ length: maxDepth + 1 }, () => []);
  for (const n of nodes.values()) cols[n.depth].push(n);
  const givenOrder = spec.order === 'given';
  cols.forEach((c) => c.sort(givenOrder ? (a, b) => a.rank - b.rank : (a, b) => b.value - a.value));

  const fmt = makeFormat(spec.format, locale, links.map((l) => l.v));
  const frame = createFrame(spec, theme, { height: 440 });
  const area0 = frame.layout([]);
  // Encabezados de columna (`stages`): una línea sobre cada etapa.
  const stages = Array.isArray(spec.stages) ? spec.stages.map(String) : null;
  const area = stages ? { ...area0, y: area0.y + 22, h: area0.h - 22 } : area0;
  // `relax`: distancia mínima entre centros de rótulo (31 px: dos líneas).
  const relaxGap = spec.relax === true ? 31 : typeof spec.relax === 'number' && spec.relax > 0 ? spec.relax : 0;
  const LAB_TOP = 11, LAB_BOTTOM = 15;
  // Con guías, el rótulo se aparta 6 px más del nodo.
  const leadW = relaxGap ? 6 : 0;
  const label = (n) => n.name;
  const second = (n) => (n.sub !== undefined && n.sub !== null ? String(n.sub) : fmt(n.value));
  // `labelWidth`: el tope de cada columna de rótulos de los extremos, en px
  // (> 1) o como fracción del ancho (≤ 1); un número para los dos lados, o
  // [izquierda, derecha] / { left, right }. 22 % por defecto.
  const lwOf = (side) => {
    const v = spec.labelWidth;
    const raw = Array.isArray(v) ? v[side === 'left' ? 0 : 1] : v && typeof v === 'object' ? v[side] : v;
    const n = +raw;
    return raw !== undefined && raw !== null && raw !== '' && Number.isFinite(n) && n > 0 ? (n <= 1 ? area.w * n : n) : area.w * 0.22;
  };
  const leftW = Math.min(lwOf('left'), Math.max(...cols[0].map((n) => Math.max(measure(label(n), 12.5, 500), measure(second(n), 12))))) + 10 + leadW;
  const last = cols[cols.length - 1];
  const rightW = Math.min(lwOf('right'), Math.max(...last.map((n) => Math.max(measure(label(n), 12.5, 500), measure(second(n), 12))))) + 10 + leadW;
  const NW = 10;
  // `midLabels: "center"`: las etapas del medio llevan su rótulo centrado sobre
  // el nodo, hasta 6 px de las barras vecinas, en una o dos líneas.
  const isMid = (ci) => ci > 0 && ci < cols.length - 1;
  const midCenter = spec.midLabels === 'center' && cols.length > 2;
  const midW = Math.max(40, (2 * (area.w - leftW - rightW - NW)) / Math.max(1, cols.length - 1) - NW - 12);
  const midLines = (n) => wrap(label(n), midW, 12, 500, 2);
  // Un nombre en dos líneas más su segunda línea pide 13 px más entre centros.
  const colGap = (ci, c) => relaxGap + (midCenter && isMid(ci) && c.some((n) => midLines(n).length > 1) ? 13 : 0);
  if (relaxGap && (spec.height === undefined || spec.height === null)) {
    const need = Math.max(...cols.map((c, ci) => (c.length - 1) * colGap(ci, c))) + LAB_TOP + LAB_BOTTOM;
    if (need > area.h) { frame.setHeight(frame.height + (need - area.h)); area.h = need; }
  }
  const inner = { x: area.x + leftW, y: area.y + 4, w: area.w - leftW - rightW, h: area.h - 8 };
  const pad = Math.max(6, Math.min(18, inner.h / Math.max(...cols.map((c) => c.length)) / 4));
  const ky = Math.min(...cols.map((c) => (inner.h - (c.length - 1) * pad) / (sum(c.map((n) => ({ v: n.value }))) || 1)));
  const colX = (i) => inner.x + (cols.length === 1 ? 0 : (i * (inner.w - NW)) / (cols.length - 1));

  const place = () => {
    cols.forEach((c, i) => {
      const H = sum(c.map((n) => ({ v: n.value }))) * ky + (c.length - 1) * pad;
      let y = inner.y + (inner.h - H) / 2;
      for (const n of c) { n.x = colX(i); n.y = y; n.h = Math.max(1, n.value * ky); y += n.h + pad; }
    });
  };
  place();
  // Baricentros para reducir cruces.
  const center = (n) => n.y + n.h / 2;
  for (let it = 0; it < (givenOrder ? 0 : 6); it++) {
    for (let i = 1; i < cols.length; i++) cols[i].sort((a, b) => bary(a.in, 'sn') - bary(b.in, 'sn'));
    place();
    for (let i = cols.length - 2; i >= 0; i--) cols[i].sort((a, b) => bary(a.out, 'tn') - bary(b.out, 'tn'));
    place();
  }
  function bary(ls, key) {
    const w = sum(ls);
    return w ? ls.reduce((a, l) => a + center(l[key]) * l.v, 0) / w : Infinity;
  }

  // Color: orígenes en orden fijo; los demás heredan su mayor flujo de entrada.
  // Si hay un solo origen, el color nace en la primera etapa con 2+ nodos.
  const cc = Math.max(0, cols.findIndex((c) => c.length > 1));
  const fixed = (n) => (spec.colors && (spec.colors[n.id] ?? spec.colors[n.name])) || meta.get(n.id)?.color;
  for (let i = 0; i < cc; i++) for (const n of cols[i]) n.color = fixed(n) || theme.ink;
  [...cols[cc]].sort((a, b) => b.value - a.value).forEach((n, i) => { n.color = fixed(n) || (i < theme.categorical.length ? theme.categorical[i] : theme.other); });
  for (let i = cc + 1; i < cols.length; i++) for (const n of cols[i]) {
    const big = [...n.in].sort((a, b) => b.v - a.v)[0];
    n.color = fixed(n) || (n.in.length ? big.sn.color : theme.categorical[0]);
  }
  // `linkColor`: "source" | "target", o uno por etapa (["source", "target"]).
  // `colors["origen→destino"]` fija un flujo.
  const lcOf = (l) => (Array.isArray(spec.linkColor) ? spec.linkColor[l.sn.depth] : spec.linkColor);
  const linkColor = (l) => {
    const pin = spec.colors && spec.colors[`${l.s}→${l.t}`];
    if (pin) return pin;
    const how = lcOf(l);
    if (how === 'target') return l.tn.color;
    if (how === 'source') return l.sn.color;
    return l.sn.depth < cc ? l.tn.color : l.sn.color;
  };

  // Posición de cada enlace dentro de sus nodos.
  for (const n of nodes.values()) {
    let sy = n.y;
    for (const l of [...n.out].sort((a, b) => center(a.tn) - center(b.tn))) { l.y0 = sy; sy += l.v * ky; }
    let ty = n.y;
    for (const l of [...n.in].sort((a, b) => center(a.sn) - center(b.sn))) { l.y1 = ty; ty += l.v * ky; }
  }

  const body = [];
  const linkG = [];
  const T = tipper(spec, data, locale);
  if (stages) cols.forEach((c, i) => {
    if (!stages[i]) return;
    const x = i === 0 ? colX(0) + NW : i === cols.length - 1 ? colX(i) : colX(i) + NW / 2;
    const anchor = i === 0 ? 'end' : i === cols.length - 1 ? 'start' : 'middle';
    body.push(text(x, area0.y + 12, stages[i], { fill: theme.muted, fontSize: 11.5, fontWeight: 600, textAnchor: anchor, letterSpacing: '0.04em' }));
  });
  const pp = Number.isInteger(spec.pathPrecision) ? Math.max(0, Math.min(3, spec.pathPrecision)) : 2;
  const PREC = 10 ** pp;
  for (const l of [...links].sort((a, b) => b.v - a.v)) {
    // Coordenadas redondeadas como en el resto de la biblioteca (2 decimales;
    // `pathPrecision` 0–3 para menos): sin esto, cada número lleva 15 cifras.
    const R = (v) => +(Math.round(v * PREC) / PREC);
    const x0 = R(l.sn.x + NW), x1 = R(l.tn.x), xm = R((l.sn.x + NW + l.tn.x) / 2), w = l.v * ky;
    const ya = R(l.y0), yb = R(l.y1), yc = R(l.y1 + w), yd = R(l.y0 + w);
    const d = `M${x0},${ya}C${xm},${ya} ${xm},${yb} ${x1},${yb}L${x1},${yc}C${xm},${yc} ${xm},${yd} ${x0},${yd}Z`;
    const share = l.sn.value ? Math.round((l.v / l.sn.value) * 100) : 0;
    linkG.push(el('path', { class: 'pa-m', d, fill: linkColor(l), fillOpacity: theme.link, 'data-key': `${l.s}→${l.t}`, 'data-tip': T({ [from]: l.s, [to]: l.t }, `${l.sn.name} → ${l.tn.name}`, `${fmt(l.v)} · ${share}% ${en ? 'of' : 'de'} ${l.sn.name}`) }));
  }
  body.push(g({ class: 'pa-links' }, linkG));
  // Rótulos separados (`relax`): una posición por nodo, columna por columna.
  const lab = new Map();
  if (relaxGap) {
    const top = area.y + LAB_TOP, bottom = area.y + area.h - LAB_BOTTOM;
    for (const [ci, c] of cols.entries()) {
      const want = c.map(center);
      // Dos líneas de nombre sólo si la columna las aguanta; si no, una y recortada.
      let gap = colGap(ci, c);
      let wrapped = gap > relaxGap;
      if (wrapped && (c.length - 1) * gap > bottom - top) { wrapped = false; gap = relaxGap; }
      if ((c.length - 1) * gap > bottom - top) gap = Math.min(gap, 16);
      if ((c.length - 1) * gap > bottom - top) gap = (bottom - top) / Math.max(1, c.length - 1);
      const at = spreadLabels(want, gap, top, bottom);
      const two = gap >= 28;
      // Un rótulo que quedó junto a su nodo (aunque no en su centro) no necesita
      // guía; el que se fue lejos la lleva desde el punto más cercano del nodo.
      const info = c.map((n, i) => {
        const ny = two ? at[i] - 6 : at[i];
        const from = Math.max(n.y + Math.min(1, n.h / 2), Math.min(n.y + n.h - Math.min(1, n.h / 2), ny));
        return { ly: at[i], ny, from, two, wrapped, moved: Math.abs(ny - from) > 2 };
      });
      const any = info.some((x) => x.moved);
      c.forEach((n, i) => lab.set(n, { ...info[i], any }));
    }
  }
  for (const [ci, c] of cols.entries()) for (const n of c) {
    const parts = [el('rect', { x: n.x, y: n.y, width: NW, height: n.h, rx: 2, fill: n.color })];
    const isLeft = ci === 0 && cols.length > 1;
    const centered = midCenter && isMid(ci);
    const lx = centered ? n.x + NW / 2 : isLeft ? n.x - 8 : n.x + NW + 8;
    const anchor = centered ? 'middle' : isLeft ? 'end' : 'start';
    const maxW = centered ? midW : isLeft ? leftW - 10 - leadW : ci === cols.length - 1 ? rightW - 10 - leadW : (inner.w / Math.max(1, cols.length - 1)) * 0.55;
    const hl = ci > 0 && ci < cols.length - 1 ? halo(theme) : {};
    const cy = n.y + n.h / 2;
    const L = lab.get(n);
    if (L && centered) {
      // Centrado sobre el nodo: sin guía (el rótulo no sale de su columna) y,
      // si la columna lo aguanta, el nombre en dos líneas.
      if (L.two) {
        const lines = L.wrapped ? midLines(n) : [truncate(label(n), maxW, 12, 500)];
        const y0 = lines.length > 1 ? L.ly - 9 : L.ly - 2;
        lines.forEach((s, i) => parts.push(text(lx, y0 + i * 13, s, { fill: theme.ink, fontSize: 12, fontWeight: 500, textAnchor: anchor, ...hl })));
        parts.push(text(lx, y0 + lines.length * 13 + 1, truncate(second(n), maxW, 11.5), { fill: theme.lede, fontSize: 11.5, textAnchor: anchor, ...hl }));
      } else {
        parts.push(text(lx, L.ly + 4, truncate(label(n), maxW, 12, 500), { fill: theme.ink, fontSize: 12, fontWeight: 500, textAnchor: anchor, ...hl }));
      }
    } else if (L) {
      // Guía: del borde del nodo al centro del nombre, sólo si el rótulo se movió.
      const sgn = isLeft ? -1 : 1, edge = isLeft ? n.x : n.x + NW, off = L.any ? 8 + leadW : 8;
      const tx = edge + sgn * off;
      if (L.moved) parts.push(el('path', { class: 'pa-leader', d: `M${f1(edge + sgn * 2)},${f1(L.from)}L${f1(tx - sgn * 3)},${f1(L.ny)}`, fill: 'none', stroke: theme.muted, strokeWidth: 0.75 }));
      if (L.two) {
        parts.push(text(tx, L.ly - 2, truncate(label(n), maxW, 12.5, 500), { fill: theme.ink, fontSize: 12.5, fontWeight: 500, textAnchor: anchor, ...hl }));
        parts.push(text(tx, L.ly + 13, truncate(second(n), maxW, 12), { fill: theme.lede, fontSize: 12, textAnchor: anchor, ...hl }));
      } else {
        parts.push(text(tx, L.ly + 4, truncate(label(n), maxW, 12, 500), { fill: theme.ink, fontSize: 12, fontWeight: 500, textAnchor: anchor, ...hl }));
      }
    } else if (n.h >= 30) {
      parts.push(text(lx, cy - 2, truncate(label(n), maxW, 12.5, 500), { fill: theme.ink, fontSize: 12.5, fontWeight: 500, textAnchor: anchor, ...hl }));
      parts.push(text(lx, cy + 13, truncate(second(n), maxW, 12), { fill: theme.lede, fontSize: 12, textAnchor: anchor, ...hl }));
    } else if (n.h >= 8 || c.length < 12) {
      parts.push(text(lx, cy + 4, truncate(label(n), maxW, 12, 500), { fill: theme.ink, fontSize: 12, fontWeight: 500, textAnchor: anchor, ...hl }));
    }
    body.push(g({ 'data-key': n.id, 'data-tip': T([], n.name, fmt(n.value), n.sub !== undefined && n.sub !== null && String(n.sub) !== fmt(n.value) ? String(n.sub) : '', n.tipText ? String(n.tipText) : '') }, parts));
  }
  const top = [...links].sort((a, b) => b.v - a.v).slice(0, 3).map((l) => `${l.sn.name} → ${l.tn.name} (${fmt(l.v)})`).join('; ');
  const desc = en ? `Sankey diagram with ${nodes.size} nodes and ${links.length} flows. Largest flows: ${top}.` : `Diagrama de Sankey con ${nodes.size} nodos y ${links.length} flujos. Mayores flujos: ${top}.`;
  return frame.finish(body, { desc, type: 'sankey' });
}

const sum = (ls) => ls.reduce((a, l) => a + l.v, 0);

/**
 * Posiciones de rótulos en una columna: lo más cerca de `want` (ascendente) con
 * al menos `gap` entre vecinos, dentro de [top, bottom]. Con z_i = y_i − i·gap la
 * condición es z no decreciente: regresión isotónica (pool adjacent violators),
 * que minimiza la suma de desplazamientos al cuadrado, y luego el tope común.
 */
export function spreadLabels(want, gap, top, bottom) {
  const n = want.length;
  const blocks = [];
  for (let i = 0; i < n; i++) {
    let b = { s: want[i] - i * gap, c: 1 };
    while (blocks.length && blocks[blocks.length - 1].s / blocks[blocks.length - 1].c > b.s / b.c) {
      const p = blocks.pop();
      b = { s: p.s + b.s, c: p.c + b.c };
    }
    blocks.push(b);
  }
  const z = [];
  for (const b of blocks) for (let k = 0; k < b.c; k++) z.push(b.s / b.c);
  const lo = top, hi = bottom - (n - 1) * gap;
  return z.map((v, i) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v))) + i * gap);
}

/** Primer ciclo encontrado (lista de nombres, cerrada) o null. DFS iterativo. */
function findCycle(nodes) {
  const state = new Map(); // 1 = en la pila, 2 = terminado
  for (const start of nodes.values()) {
    if (state.has(start)) continue;
    const stack = [[start, 0]];
    const trail = [start];
    state.set(start, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [n, i] = top;
      if (i < n.out.length) {
        top[1]++;
        const m = n.out[i].tn;
        if (state.get(m) === 1) return [...trail.slice(trail.indexOf(m)), m].map((x) => x.name);
        if (!state.has(m)) { state.set(m, 1); stack.push([m, 0]); trail.push(m); }
      } else { state.set(n, 2); stack.pop(); trail.pop(); }
    }
  }
  return null;
}
