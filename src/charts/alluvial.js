// Aluvial: cómo cambia la composición de un todo de un periodo al siguiente.
//
// Una columna por periodo, partida en sus series apiladas; entre dos columnas
// vecinas, cada serie es una cinta que va de su tamaño en una a su tamaño en la
// otra. Una cinta nunca cambia de serie: el aluvial no afirma que alguien pasó
// de una categoría a otra (eso es un `sankey`, con flujos medidos), sólo que la
// misma categoría creció o se achicó. Por eso el orden de apilado es uno solo
// para todas las columnas y las cintas no se cruzan.
//
// `scale: "share"` lleva cada columna al 100 % (cómo se repartía cada periodo);
// por defecto, el alto es el valor en una escala común. `breaks: [{ before,
// label }]` corta las cintas antes de un periodo, con una línea punteada y su
// texto: dos conteos que no se comparan (cambió la definición, el registro) no
// se unen. `orientation: "vertical"` pone el tiempo hacia abajo, para el teléfono.
//
// Un valor ausente o 0 deja la serie en cero en esa columna: la cinta llega o
// sale en punta, sin inventar nada entre medio.
import { tipper } from '../tooltip.js';
import { el, g, text, r2, esc } from '../svg.js';
import { measure, truncate, wrap } from '../text.js';
import { makeFormat, parseDate, dateNames } from '../format.js';
import { seriesColors } from '../theme.js';
import { ensureData, requireField, uniq, num, numAsc, fieldKind, inferXY, PlotError, highlightSet, seriesField } from '../data.js';
import { createFrame } from '../frame.js';
import { xLabels } from '../axes.js';
import { esEn as T, say } from '../i18n.js';
import { spreadLabels } from '../labels.js';

export function alluvial(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const TT = tipper(spec, data, locale);
  const inf = inferXY(spec, data);
  const x = spec.x ?? inf.x;
  const series = seriesField(spec);
  const y = (Array.isArray(spec.y) ? spec.y[0] : spec.y) ?? spec.value ?? inf.y;
  requireField(data, x, 'x');
  if (!series) throw new PlotError(T(locale, 'Un aluvial necesita `series`: en qué se parte cada columna.', 'An alluvial chart needs `series`: what each column is split into.'), 'series: "continent"');
  requireField(data, series, 'series');
  requireField(data, y, 'y');

  // Periodos en orden.
  const kind = fieldKind(data, x);
  const periods = uniq(data.map((r) => String(r[x])));
  if (kind === 'date') periods.sort((a, b) => parseDate(a) - parseDate(b));
  else if (kind === 'year' || kind === 'number') periods.sort(numAsc);
  if (periods.length < 2) throw new PlotError(T(locale, 'Un aluvial necesita al menos dos periodos.', 'An alluvial chart needs at least two periods.'), T(locale, 'Para un solo periodo, `type: "bar"` con `stack: "percent"`.', 'Use `type: "bar"` with `stack: "percent"` for a single period.'));

  // Valor por (serie, periodo); negativos y no numéricos no entran.
  const K = (s, p) => s + '\u0000' + p;
  const val = new Map();
  for (const r of data) {
    const v = num(r[y]);
    if (!Number.isFinite(v) || v < 0) continue;
    const k = K(String(r[series]), String(r[x]));
    val.set(k, (val.get(k) || 0) + v);
  }
  const V = (s, p) => val.get(K(s, p)) || 0;
  const total = Object.fromEntries(periods.map((p) => [p, 0]));
  const all = uniq(data.map((r) => String(r[series])));
  for (const s of all) for (const p of periods) total[p] += V(s, p);
  if (!periods.some((p) => total[p] > 0)) throw new PlotError(T(locale, `No hay valores positivos en \`${y ?? 'y'}\`.`, `No positive values in \`${y ?? 'y'}\`.`), T(locale, 'Un aluvial reparte un total por periodo: indica en `y` un campo con números mayores que 0.', 'An alluvial splits a total per period: set `y` to a field with numbers above 0.'));
  const share = spec.scale === 'share' || spec.scale === 'percent';
  const sh = (s, p) => (total[p] ? V(s, p) / total[p] : 0);

  // Un solo orden de apilado: el dado (`order`), y después el resto por su peso
  // medio entre periodos; empate por nombre (misma entrada, mismo dibujo).
  const weight = (s) => periods.reduce((a, p) => a + sh(s, p), 0);
  const given = Array.isArray(spec.order) ? spec.order.map(String).filter((s) => all.includes(s)) : [];
  const order = [...given, ...all.filter((s) => !given.includes(s)).sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1))];
  const hl = highlightSet(spec);
  const { cmap, colorOf } = seriesColors({ spec, theme, keys: order, hl, single: false });

  const fmt = makeFormat(spec.format, locale, [...val.values()]);
  const pctF = typeof spec.shareFormat === 'function' ? spec.shareFormat : null;
  const pct = (v) => (pctF ? String(pctF(v * 100)) : makeFormat({ type: 'percent', scale: 100, decimals: 1 }, locale)(v));
  const breaks = new Map((Array.isArray(spec.breaks) ? spec.breaks : []).map((b) => [String(b.before), b]));
  const broken = (i) => i > 0 && breaks.has(periods[i]);

  // Pasos: un periodo por paso; un corte suma medio paso de aire.
  const BREAK = 0.6;
  const steps = [];
  let st = 0;
  periods.forEach((p, i) => { if (i > 0) st += broken(i) ? 1 + BREAK : 1; steps.push(st); });
  const span = st;

  // Un periodo con fecha se nombra como en los demás gráficos («ene 2024»).
  const nameP = dateNames(periods, locale);
  const vertical = spec.orientation === 'vertical';
  const fs = 12;
  const frame = createFrame(spec, theme, { plot: 440 });
  const area = frame.layout([]);
  const narrow = frame.width < 520;
  const NW = spec.nodeWidth ?? (narrow ? 6 : 8);
  const P = spec.nodeGap ?? 2;
  const hasBreakLabel = [...breaks.values()].some((b) => b.label);
  const second = (s, p) => (share ? pct(sh(s, p)) : fmt(V(s, p)));
  const lastP = periods[periods.length - 1];

  // Medidas por orientación: `along` es el eje en que se apilan las series,
  // `step` el del tiempo.
  let A0, AL, S0, SL, labW = 0, leftW = 0, twoLines = true;
  if (vertical) {
    leftW = Math.max(...periods.map((p) => measure(nameP(p), 11.5, 600))) + 10;
    const rowStep = spec.rowStep ?? 34;
    const top = area.y + 4;
    A0 = area.x + leftW; AL = area.w - leftW;
    S0 = top; SL = span * rowStep;
    if (spec.height === undefined) frame.setHeight(S0 + SL + NW + 30 + frame.chrome);
    else SL = Math.max(40, area.h - NW - 34);
  } else {
    const lw = spec.labelWidth ?? area.w * 0.3;
    const live = order.filter((s) => V(s, lastP) > 0);
    const top = area.y + (hasBreakLabel ? 20 : 4);
    // Con poco alto, nombre y cifra van en una línea: la columna mide los dos juntos.
    twoLines = (live.length - 1) * 34 <= area.h - 26 - 22;
    labW = Math.min(lw, Math.max(0, ...live.map((s) => (twoLines ? Math.max(measure(s, 12.5, 500), measure(second(s, lastP), fs)) : measure(s, 12, 500) + measure(` ${second(s, lastP)}`, 12))))) + 18;
    // La primera columna se aparta del borde lo justo para que su año (centrado) no se corte.
    const lead = Math.max(4, measure(nameP(periods[0]), 11.5, 500) / 2 - NW / 2 + 2);
    S0 = area.x + lead; SL = area.w - labW - NW - lead;
    A0 = top; AL = area.h - (top - area.y) - 26;
  }
  const stepPos = (i) => S0 + (span ? (steps[i] / span) * SL : 0);

  // Nodos: cada columna llena su largo (share) o comparte la escala.
  const kOf = (p) => order.filter((s) => V(s, p) > 0).length;
  const room = (p) => AL - Math.max(0, kOf(p) - 1) * P;
  const kCommon = Math.min(...periods.filter((p) => total[p] > 0).map((p) => room(p) / total[p]));
  const node = new Map();
  for (const p of periods) {
    const k = share ? (total[p] ? room(p) / total[p] : 0) : kCommon;
    const used = total[p] * k + Math.max(0, kOf(p) - 1) * P;
    let a = A0 + (AL - used) / 2;
    let first = true;
    for (const s of order) {
      const v = V(s, p);
      if (v > 0) { if (!first) a += P; first = false; }
      const h = v > 0 ? Math.max(0.75, v * k) : 0;
      node.set(K(s, p), { a, h });
      a += h;
    }
  }

  // Un rectángulo / una cinta en coordenadas (along, step).
  const rect = (a, h, s0, w, attrs) => (vertical
    ? el('rect', { x: r2(a), y: r2(s0), width: r2(h), height: w, ...attrs })
    : el('rect', { x: r2(s0), y: r2(a), width: w, height: r2(h), ...attrs }));
  const ribbon = (a0, a1, b0, b1, s0, s1) => {
    const sm = r2((s0 + s1) / 2);
    [a0, a1, b0, b1, s0, s1] = [a0, a1, b0, b1, s0, s1].map(r2);
    return vertical
      ? `M${a0},${s0}C${a0},${sm} ${a1},${sm} ${a1},${s1}L${b1},${s1}C${b1},${sm} ${b0},${sm} ${b0},${s0}Z`
      : `M${s0},${a0}C${sm},${a0} ${sm},${a1} ${s1},${a1}L${s1},${b1}C${sm},${b1} ${sm},${b0} ${s0},${b0}Z`;
  };

  const body = [];
  // Periodos: al pie (horizontal) o a la izquierda (vertical).
  if (vertical) {
    periods.forEach((p, i) => body.push(text(A0 - 8, r2(stepPos(i) + NW / 2 + 4), nameP(p), { fill: theme.lede, fontSize: 11.5, fontWeight: 600, textAnchor: 'end' })));
  } else {
    body.push(xLabels(periods.map((p, i) => ({ pos: stepPos(i) + NW / 2, label: nameP(p) })), { x: S0, y: A0, w: SL + NW, h: AL }, theme, { y: A0 + AL + 20, keepLast: true }));
  }

  // Cortes: una línea punteada al medio del hueco, con su texto.
  periods.forEach((p, i) => {
    if (!broken(i)) return;
    const b = breaks.get(p);
    const mid = r2((stepPos(i - 1) + NW + stepPos(i)) / 2);
    const noteSize = 11;
    if (vertical) {
      const tw = b.label ? measure(b.label, noteSize) + 8 : 0;
      body.push(g({ class: 'pa-break' }, [
        el('line', { x1: r2(area.x + tw), x2: r2(A0 + AL), y1: mid, y2: mid, stroke: theme.muted, strokeWidth: 1, strokeDasharray: '3 3' }),
        b.label ? text(area.x, r2(mid + noteSize * 0.36), truncate(b.label, AL + leftW - 40, noteSize), { fill: theme.muted, fontSize: noteSize, fontStyle: 'italic' }) : '',
      ]));
    } else {
      const lab = b.label ? truncate(b.label, area.w * 0.6, noteSize) : '';
      const tw = lab ? measure(lab, noteSize) : 0;
      const tx = Math.max(area.x + tw / 2, Math.min(S0 + SL + NW - tw / 2, mid));
      body.push(g({ class: 'pa-break' }, [
        el('line', { x1: mid, x2: mid, y1: r2(A0 - (lab ? 6 : 0)), y2: r2(A0 + AL), stroke: theme.muted, strokeWidth: 1, strokeDasharray: '3 3' }),
        lab ? text(r2(tx), r2(A0 - 10), lab, { fill: theme.muted, fontSize: noteSize, fontStyle: 'italic', textAnchor: 'middle' }) : '',
      ]));
    }
  });

  // Cintas, de la serie de abajo a la de arriba; las atenuadas primero.
  const drawOrder = hl ? [...order.filter((s) => !hl.has(s)), ...order.filter((s) => hl.has(s))] : order;
  const ribbons = [];
  for (const s of drawOrder) {
    for (let i = 1; i < periods.length; i++) {
      if (broken(i)) continue;
      const p0 = periods[i - 1], p1 = periods[i];
      const n0 = node.get(K(s, p0)), n1 = node.get(K(s, p1));
      if (!(n0.h > 0 || n1.h > 0)) continue;
      const d = ribbon(n0.a, n1.a, n0.a + n0.h, n1.a + n1.h, stepPos(i - 1) + NW, stepPos(i));
      const line = share
        ? `${nameP(p0)} → ${nameP(p1)}: ${pct(sh(s, p0))} → ${pct(sh(s, p1))}`
        : `${nameP(p0)} → ${nameP(p1)}: ${fmt(V(s, p0))} → ${fmt(V(s, p1))}`;
      const extra = share ? `${fmt(V(s, p0))} → ${fmt(V(s, p1))}` : '';
      ribbons.push(el('path', { class: 'pa-m', d, fill: colorOf(s), fillOpacity: theme.link, 'data-key': `${s}:${p0}→${p1}`, 'data-tip': TT({ [series]: s, [x]: p1 }, s, line, extra) }));
    }
  }
  body.push(g({ class: 'pa-links' }, ribbons));

  // Nodos.
  for (const s of drawOrder) {
    const parts = [];
    periods.forEach((p, i) => {
      const n = node.get(K(s, p));
      if (!(n.h > 0)) return;
      const tipLine = share ? `${nameP(p)}: ${pct(sh(s, p))}` : `${nameP(p)}: ${fmt(V(s, p))}`;
      const extra = share ? fmt(V(s, p)) : total[p] ? pct(sh(s, p)) : '';
      parts.push(rect(n.a, n.h, stepPos(i), NW, { class: 'pa-m', fill: colorOf(s), 'data-key': `${s}:${p}`, 'data-tip': TT({ [series]: s, [x]: p }, s, tipLine, extra) }));
    });
    body.push(g({ class: 'pa-alluvial-s', 'data-color': cmap.get(s) }, parts));
  }

  // Nombres al final: a la derecha de la última columna (separados como en el
  // sankey, con guía si se movieron) o, en vertical, bajo ella si caben.
  let live = order.filter((s) => V(s, lastP) > 0);
  const lastI = periods.length - 1;
  if (vertical) {
    const ly = r2(stepPos(lastI) + NW + 15);
    let right = -Infinity;
    for (const s of live) {
      const n = node.get(K(s, lastP));
      const lab = s;
      const w = measure(lab, 11, 500);
      const cx = Math.max(A0 + w / 2, Math.min(A0 + AL - w / 2, n.a + n.h / 2));
      if (cx - w / 2 < right + 6) continue;
      right = cx + w / 2;
      body.push(text(r2(cx), ly, lab, { fill: hl && !hl.has(s) ? theme.muted : theme.ink, fontSize: 11, fontWeight: 500, textAnchor: 'middle' }));
    }
  } else {
    const xL = stepPos(lastI) + NW + 8;
    // Más series que renglones: se nombran las mayores (las demás, en la tarjeta), sin salirse del lienzo.
    const slots = Math.max(1, Math.floor((A0 + AL - (twoLines ? 14 : 4) - (area.y + 8)) / (twoLines ? 34 : 16)) + 1);
    if (live.length > slots) { const keep = new Set([...live].sort((a, b) => V(b, lastP) - V(a, lastP)).slice(0, slots)); live = live.filter((s) => keep.has(s)); }
    const want = live.map((s) => { const n = node.get(K(s, lastP)); return n.a + n.h / 2; });
    const top = area.y + 8, bottom = A0 + AL - (twoLines ? 14 : 4);
    const gap = twoLines ? 34 : 16;
    const at = spreadLabels(want, gap, top, bottom);
    const two = twoLines;
    live.forEach((s, i) => {
      const n = node.get(K(s, lastP));
      const ny = two ? at[i] - 6 : at[i];
      const from = Math.max(n.a, Math.min(n.a + n.h, ny));
      const moved = Math.abs(ny - from) > 2;
      const ink = hl && !hl.has(s) ? theme.muted : theme.ink;
      const parts = [];
      if (moved) parts.push(el('path', { class: 'pa-leader', d: `M${r2(xL - 6)},${r2(from)}L${r2(xL - 1)},${r2(ny)}`, fill: 'none', stroke: theme.muted, strokeWidth: 0.75 }));
      if (two) {
        // Un nombre largo va en dos líneas si los vecinos le dejan alto.
        const hi = at[i] - (i ? at[i - 1] : top - 24), lo = (i < live.length - 1 ? at[i + 1] : bottom + 24) - at[i];
        const lines = Math.min(hi, lo) >= 48 || hi >= 55 ? wrap(s, labW - 14, 12.5, 500, 2) : [s];
        // Sin lugar abajo (el último), la línea de más sube entera.
        const more = (lines.length - 1) * 14, dn = lo >= 48 ? more / 2 : 0, up = more - dn;
        lines.forEach((l, j) => parts.push(text(r2(xL + 2), r2(at[i] - 2 - up + j * 14), truncate(l, labW - 14, 12.5, 500), { fill: ink, fontSize: 12.5, fontWeight: 500 })));
        parts.push(text(r2(xL + 2), r2(at[i] + 13 + dn), truncate(second(s, lastP), labW - 14, 12), { fill: theme.lede, fontSize: 12 }));
      } else {
        // Si no caben los dos, queda el nombre (la cifra está en la tarjeta).
        const v = ` ${second(s, lastP)}`, room = labW - 14;
        const fit = measure(s, 12, 500) + measure(v, 12) <= room;
        parts.push(el('text', { x: r2(xL + 2), y: r2(at[i] + 4), fill: ink, fontSize: 12, fontWeight: 500 }, [esc(truncate(s, room, 12, 500)), fit ? el('tspan', { fill: theme.lede, fontWeight: 400 }, esc(v)) : '']));
      }
      body.push(g({}, parts));
    });
  }

  // Descripción
  const firstP = periods[0];
  const big = (p) => [...order].sort((a, b) => V(b, p) - V(a, p))[0];
  const b0 = big(firstP), b1 = big(lastP);
  const desc = say(locale, [
    'Aluvial de {0 serie|series} en {1 periodo|periodos}, de {2} a {3}. Mayor en {2}: {4} ({5}); en {3}: {6} ({7}).',
    'Alluvial chart of {0 series|series} across {1 period|periods}, from {2} to {3}. Largest in {2}: {4} ({5}); in {3}: {6} ({7}).',
    'Aluvial de {0 série|séries} em {1 período|períodos}, de {2} a {3}. Maior em {2}: {4} ({5}); em {3}: {6} ({7}).',
    'Alluvial, {0 série|séries} sur {1 période|périodes}, de {2} à {3}. Maximum en {2} : {4} ({5}) ; en {3} : {6} ({7}).',
    'Alluvialdiagramm, {0 Reihe|Reihen} in {1 Zeitraum|Zeiträumen}, {2} bis {3}. Größte {2}: {4} ({5}); {3}: {6} ({7}).',
  ], order.length, periods.length, nameP(firstP), nameP(lastP), b0, pct(sh(b0, firstP)), b1, pct(sh(b1, lastP)));
  return frame.finish(body, { desc, type: 'alluvial' });
}
