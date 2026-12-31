// Cascada: cómo se llega de un valor a otro. Cada paso sube o baja desde donde
// quedó el anterior; los totales se paran en cero. El color dice la dirección
// (dos tonos del tema), pero la cifra con signo también: nunca sólo el color.
import { tipper } from '../tooltip.js';
import { el, g, text, barPath, pd } from '../svg.js';
import { measure, truncate, wrap, wrapBalanced } from '../text.js';
import { makeFormat, signed, parseDate, formatDate } from '../format.js';
import { niceDomain, niceStep, linear, band, dateUnit } from '../scale.js';
import { ensureData, inferXY, requireField, uniq, num, blank, fieldKind, aggregate, highlightSet, push, PlotError } from '../data.js';
import { gridY, gridX, catLabels, ticksWidth, refLinesY, refLinesX, objList } from '../axes.js';
import { createFrame, SIZES } from '../frame.js';
import { ctx } from '../context.js';
import { esEn as T, words, say } from '../i18n.js';
import { fieldName } from '../meta.js';
import { aspectTicks } from '../aspect.js';

const OPENING = /^(saldo |valor |total )?(inicio|inicial|apertura|start|starting|opening|beginning)\b/i;
const CLOSING = /\b(total|neto|net|resultado|saldo|final|closing|ending|balance|gesamt)\b/i;
const yes = (v) => !blank(v) && v !== false && !/^(0|false|no|n)$/i.test(String(v).trim());

/** Los pasos en orden: { name, label, kind: 'total' | 'step', v, from, to, missing, off }. */
function prepare(spec) {
  const data = ensureData(spec);
  const locale = spec.locale || 'es';
  const inf = inferXY({ ...spec, y: Array.isArray(spec.y) ? spec.y[0] : spec.y ?? spec.value }, data);
  const { x, y } = inf;
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  // `total`: un campo que marca filas, nombres de filas, o false (sin total al final).
  const t = spec.total;
  const field = typeof t === 'string' && data.some((r) => t in r) ? t : null;
  const list = field || typeof t === 'boolean' || t == null || (typeof t === 'object' && !Array.isArray(t)) ? [] : [].concat(t).map(String);
  const kind = fieldKind(data, x);
  // «Costos» antes y después de un subtotal son dos pasos, no uno sumado (si el subtotal mismo se repite, la tabla trae varias filas por paso: se suman).
  const raw = new Map(), name0 = (r) => (blank(r[x]) ? '' : String(r[x])), marks = data.map((r) => (field ? yes(r[field]) : list.includes(name0(r))));
  const totals = data.filter((_, i) => marks[i]).map(name0), split = kind !== 'date' && kind !== 'year' && new Set(totals).size === totals.length;
  let part = 0;
  const last = new Map(), keys = new Map(data.map((r, i) => {
    const n = name0(r), was = last.get(n), k = split && was !== undefined && was !== part ? `${n}\u0000${part}` : raw.has(n) && was === part && last.has(`${n}\u0000${part}`) ? `${n}\u0000${part}` : n;
    raw.set(k, n); last.set(n, part); last.set(k, part);
    if (marks[i]) part++;
    return [r, k];
  }));
  const nameOf = (r) => keys.get(r);
  const buckets = new Map(), rowOf = new Map();
  for (const r of data) { push(buckets, nameOf(r), num(r[y])); if (!rowOf.has(nameOf(r))) rowOf.set(nameOf(r), r); }
  const names = [...buckets.keys()];
  if (!names.some((n) => buckets.get(n).some(Number.isFinite))) {
    throw new PlotError(T(locale, `No hay valores numéricos en \`${y}\`.`, `No numeric values in \`${y}\`.`),
      T(locale, 'Cada fila es un paso: { paso: "Ventas", monto: 120 }, { paso: "Costos", monto: -45 }.', 'Each row is a step: { step: "Sales", amount: 120 }, { step: "Costs", amount: -45 }.'));
  }
  if (kind === 'date') names.sort((a, b) => parseDate(a) - parseDate(b));
  else if (kind === 'year') names.sort((a, b) => num(a) - num(b));
  const unit = kind === 'date' ? dateUnit(names.map(parseDate)) : null;
  const labelOf = (n) => (unit ? formatDate(parseDate(n), unit, locale) : raw.get(n));

  const val = (n) => aggregate(buckets.get(n), spec.aggregate || 'sum');
  const open = Number.isFinite(spec.start) ? spec.start : null;
  const isTotal = (n, i, level) => {
    if (field) return yes(rowOf.get(n)[field]);
    if (list.length) return list.includes(raw.get(n));
    if (t !== undefined && t !== true) return false;
    // Sin `total`, una tabla que ya trae su saldo inicial o su total no los cuenta dos veces.
    if (i === 0) return names.length > 1 && open === null && OPENING.test(n);
    const v = val(n);
    return i === names.length - 1 && i > 1 && CLOSING.test(n) && Math.abs(v - level) <= 1e-6 * Math.max(1, Math.abs(level));
  };
  const steps = [];
  let level = 0;
  if (open !== null) { level = open; const n = spec.startLabel ?? T(locale, 'Inicio', 'Start'); steps.push({ name: n, label: n, kind: 'total', v: open, from: 0, to: open, own: true }); }
  // Al excluir pasos, los totales escritos ya no valen: se vuelven a sumar.
  const recount = [].concat(spec.exclude ?? []).length > 0;
  names.forEach((n, i) => {
    const v = val(n), ok = Number.isFinite(v);
    if (isTotal(n, i, level)) {
      const sum = level;
      const given = ok && !(recount && steps.length);
      if (given) level = v;
      steps.push({ name: raw.get(n), label: labelOf(n), kind: 'total', v: level, from: 0, to: level, off: given && steps.length && Math.abs(v - sum) > 1e-6 * Math.max(1, Math.abs(sum)) ? sum : undefined });
      return;
    }
    steps.push({ name: raw.get(n), label: labelOf(n), kind: 'step', v: ok ? v : 0, from: level, to: level + (ok ? v : 0), missing: !ok });
    if (ok) level += v;
  });
  if (t !== false && steps[steps.length - 1].kind !== 'total') {
    const n = spec.totalLabel ?? words(locale).total;
    steps.push({ name: n, label: n, kind: 'total', v: level, from: 0, to: level, own: true });
  }
  return { data, x, y, steps, locale };
}

export function waterfall(spec, theme) {
  const { data, x, y, steps, locale } = prepare(spec);
  const n = steps.length;
  const hl = highlightSet(spec);
  const cat = theme.categorical;
  const C = {
    up: spec.colors?.up ?? cat[0] ?? theme.diverging[1],
    down: spec.colors?.down ?? cat[1] ?? theme.diverging[theme.diverging.length - 2],
    total: spec.colors?.total ?? theme.ink,
  };
  const role = (s) => (s.kind === 'total' ? 'total' : s.v < 0 ? 'down' : 'up');
  const strong = (s) => !hl || hl.has(s.name) || hl.has(s.label);
  const colorOf = (s) => (!strong(s) ? theme.dim : spec.colors?.[s.name] ?? C[role(s)]);

  const nums = steps.flatMap((s) => (s.kind === 'total' ? [s.to] : [s.v]));
  const fmt = makeFormat(spec.format, locale, nums);
  const plus = signed(fmt);
  const none = spec.missingLabel ?? T(locale, 'sin dato', 'no data');
  const labelOf = (s) => (s.missing ? none : s.kind === 'total' ? fmt(s.to) : plus(s.v));
  const LS = SIZES.label, NS = 12;
  const lw = steps.map((s) => measure(labelOf(s), LS, 600));

  const ends = steps.flatMap((s) => [s.from, s.to]);
  // Una meta fuera de lo que recorren los pasos también entra en la escala.
  const refs = objList(spec.refLines).map((r) => ({ ...r, x: undefined, value: undefined, y: num(r.value ?? r.y ?? r.x) })).filter((r) => Number.isFinite(r.y));
  const vmin = Math.min(0, ...ends, ...refs.map((r) => r.y)), vmax = Math.max(0, ...ends, ...refs.map((r) => r.y));

  // Columnas si cada nombre (en hasta tres líneas) y cada cifra caben en su paso.
  const frame = createFrame(spec, theme, { plot: 440 });
  const slot = (frame.width - frame.padding.left - frame.padding.right) / n;
  const word = Math.max(...steps.flatMap((s) => s.label.split(/\s+/).map((w) => measure(w, NS))));
  const cramped = word > slot - 6 || Math.max(...steps.map((s) => wrap(s.label, slot - 6, NS).length)) > 3;
  const horizontal = spec.horizontal ?? (spec.orientation ? spec.orientation === 'horizontal' : cramped || (spec.labels !== false && Math.max(...lw) > slot - 4));
  const labels = spec.labels === false ? false : spec.labels === true || horizontal || Math.max(...lw) <= slot - 2;
  const hideAxis = spec.axis === false || (labels && spec.axis !== true && !refs.length);
  if (spec._domains) spec._domains.share = { horizontal };

  // La dirección ya la dicen el signo y la forma: leyenda sólo sin cifras, o si se pide.
  const roles = uniq(steps.map(role));
  const names = { up: T(locale, 'Sube', 'Increase'), down: T(locale, 'Baja', 'Decrease'), total: words(locale).total };
  const legend = (labels && (spec.legend === undefined || spec.legend === false)) || roles.length < 2 ? [] : roles.map((r) => ({ label: names[r], color: C[r], shape: 'square', key: C[r] }));
  let area = frame.layout(legend);

  const TT = tipper(spec, data, locale);
  const run = T(locale, 'Acumulado', 'Running total');
  const tipOf = (s) => TT(s.own ? [] : { [x]: s.name }, s.label, labelOf(s), s.kind === 'step' && !s.missing ? `${run}: ${fmt(s.to)}` : '',
    s.off !== undefined ? T(locale, `Los pasos suman ${fmt(s.off)}`, `The steps add up to ${fmt(s.off)}`) : '');
  const RAD = theme.marks?.barRadius ?? 4;
  const body = [], links = [], marks = [];
  const link = (d) => links.push(el('path', { d, fill: 'none', stroke: theme.muted, strokeWidth: 1, strokeOpacity: 0.75, shapeRendering: 'crispEdges' }));
  const domainOf = (count) => {
    const nd = spec.yDomain ? { min: spec.yDomain[0], max: spec.yDomain[1], step: niceStep(spec.yDomain[1] - spec.yDomain[0], count) } : niceDomain(vmin, vmax, count);
    return hideAxis && !spec.yDomain ? { ...nd, min: vmin, max: vmax > vmin ? vmax : 1 } : nd;
  };
  const clampS = (S, d) => (v) => S(Math.max(d.min, Math.min(d.max, v)));

  if (!horizontal) {
    const lh = NS * 1.25 * ctx.textScale;
    // Columnas pedidas a la fuerza donde los nombres no caben: girados, todos.
    const turned = cramped ? catLabels(steps.map((s) => s.label), slot, { size: NS }) : null;
    const lines = steps.map((s) => (cramped ? [] : wrapBalanced(s.label, slot - 6, NS, 400, 3)));
    const padT = (labels ? 18 : 6) * ctx.textScale;
    // Bajo un total negativo va su cifra: se le deja lugar sobre los nombres.
    const foot = labels && steps.some((s) => s.kind === 'total' && s.to < 0) ? 16 * ctx.textScale : 0;
    const padB = 10 + (turned ? lh + turned.extra : Math.max(...lines.map((l) => l.length)) * lh) + foot;
    const d = domainOf(aspectTicks(spec, Math.max(3, Math.round(area.h / 76))));
    const ticks = linear(d.min, d.max, 0, 1).ticks(d.step);
    const tf = fmt.tick(d.step, ticks);
    let left = hideAxis || ctx.noY ? 0 : ticksWidth(ticks, tf) + 10;
    if (turned) left += turned.reach(left + (area.w - left) / n / 2);
    if (spec._domains) { spec._domains.y = [d.min, d.max]; }
    const inner = { x: area.x + left, y: area.y + padT, w: area.w - left, h: Math.max(20, area.h - padT - padB) };
    frame.plotArea(inner);
    const yL = linear(d.min, d.max, inner.y + inner.h, inner.y), yS = clampS(yL, d);
    const xb = band(steps.map((_, i) => i), inner.x, inner.x + inner.w, { inner: 0.28, outer: 0.1 });
    const w = Math.min(spec.barWidth || 120, xb.bandwidth);
    if (!hideAxis) body.push(gridY(ticks, yS, inner, theme, tf));
    steps.forEach((s, i) => {
      const c = xb.center(i), x0 = c - w / 2;
      const a = yS(s.from), b = yS(s.to);
      const top = Math.min(a, b), h = Math.abs(a - b);
      const neg = s.to < s.from;
      const parts = [el('rect', { x: c - xb.step / 2, y: area.y, width: xb.step, height: inner.y + inner.h - area.y, fill: 'transparent' })];
      if (s.missing || h < 1) parts.push(el('rect', { x: x0, y: b - 1, width: w, height: 2, fill: s.missing ? theme.dim : colorOf(s) }));
      else parts.push(el('path', { d: barPath(x0, top, w, h, neg ? 'down' : 'up', RAD), fill: colorOf(s) }));
      if (labels) {
        const below = s.kind === 'total' && s.to < 0;
        parts.push(text(c, below ? top + h + 5 + 10 * ctx.textScale : top - 6, labelOf(s), { fill: strong(s) && !s.missing ? theme.ink : theme.muted, fontSize: LS, fontWeight: strong(s) && !s.missing ? 600 : 400, textAnchor: 'middle' }));
      }
      marks.push(g({ class: 'pa-m', 'data-tip': tipOf(s) }, parts));
      if (i < n - 1) { const ly = Math.round(b) + 0.5; link(pd`M${s.missing ? x0 : x0 + w},${ly}H${xb.center(i + 1) - w / 2}`); }
      lines[i].forEach((l, k) => { const hw = measure(l, NS, 600) / 2; body.push(text(Math.max(area.x + hw, Math.min(area.x + area.w - hw, c)), area.y + area.h - padB + foot + 6 + (k + 0.8) * lh, truncate(l, slot - 2, NS), { fill: strong(s) && (hl || s.kind === 'total') ? theme.ink : theme.lede, fontSize: NS, fontWeight: s.kind === 'total' || (hl && strong(s)) ? 600 : 400, textAnchor: 'middle' })); });
    });
    if (turned) body.push(turned.draw(xb.center, area.y + area.h - padB + foot + 8 + 0.8 * lh, theme, { color: theme.lede }));
    const y0 = Math.round(yS(0)) + 0.5;
    body.push(...links, ...marks, el('line', { x1: inner.x, x2: inner.x + inner.w, y1: y0, y2: y0, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    body.push(refLinesY(refs, yL, inner, theme, fmt));
  } else {
    const maxN = Math.max(...steps.map((s) => measure(s.label, NS, s.kind === 'total' ? 600 : 400)));
    const nameW = Math.min(maxN, area.w * 0.36);
    const lh = NS * 1.2 * ctx.textScale;
    const two = maxN > nameW + 1;
    // Hasta tres líneas: cada fila sube lo que pide el nombre más largo.
    const rowsN = Math.min(3, Math.max(1, ...steps.map((s) => wrap(s.label, nameW + 0.5, NS).length)));
    const step = Math.max((theme.marks?.barMaxH ?? 22) + 9, two ? rowsN * lh + 8 : 0, NS * 1.5 * ctx.textScale);
    area = frame.fit(area.y + n * step + 8 + (hideAxis ? 0 : 24), area);
    const x0 = area.x + nameW + 12;
    const d = domainOf(Math.max(2, Math.round((area.w - nameW) / 110)));
    if (spec._domains) spec._domains.y = [d.min, d.max];
    // La cifra va siempre a la derecha de su barra: la escala cede lo justo para la más larga.
    const R = area.x + area.w;
    let k = (R - x0 - (hideAxis ? 0 : measure(fmt(d.max), SIZES.axis) / 2)) / (d.max - d.min);
    if (labels) steps.forEach((s, i) => { const v = Math.min(d.max, Math.max(s.from, s.to)) - d.min; if (v > 0) k = Math.min(k, Math.max(0.3 * k, (R - x0 - 7 - lw[i]) / v)); });
    const inner = { x: x0, y: area.y + 4, w: k * (d.max - d.min), h: area.h - 8 - (hideAxis ? 0 : 24) };
    const S = linear(d.min, d.max, inner.x, inner.x + inner.w), xS = clampS(S, d);
    const yb = band(steps.map((_, i) => i), inner.y, inner.y + inner.h, { inner: 0.3, outer: 0.1 });
    const h = Math.min(spec.barWidth || (spec._aspect || spec.height !== undefined ? 48 * ctx.textScale : (theme.marks?.barMaxH ?? 22)), yb.bandwidth);
    if (!hideAxis) { const ticks = S.ticks(d.step); body.push(gridX(ticks, xS, inner, theme, fmt.tick(d.step, ticks))); }
    steps.forEach((s, i) => {
      const cy = yb.center(i), top = cy - h / 2;
      const a = xS(s.from), b = xS(s.to), left = Math.min(a, b), w = Math.abs(a - b);
      const bold = s.kind === 'total' || (hl && strong(s)) ? 600 : 400;
      const parts = [el('rect', { x: area.x, y: cy - yb.step / 2, width: area.w, height: yb.step, fill: 'transparent' })];
      const ls = two && yb.step >= 2 * lh + 2 ? wrapBalanced(s.label, nameW + 0.5, NS, bold, Math.min(3, Math.floor((yb.step - 2) / lh))) : [truncate(s.label, nameW + 0.5, NS, bold)];
      ls.forEach((l, q) => parts.push(text(x0 - 10, cy + 4.3 * ctx.textScale + (q - (ls.length - 1) / 2) * lh, l, { fill: strong(s) ? theme.ink : theme.muted, fontSize: NS, fontWeight: bold, textAnchor: 'end' })));
      if (s.missing || w < 1) parts.push(el('rect', { x: b - 1, y: top, width: 2, height: h, fill: s.missing ? theme.dim : colorOf(s) }));
      else parts.push(el('path', { d: barPath(left, top, w, h, s.to < s.from ? 'left' : 'right', RAD), fill: colorOf(s) }));
      if (labels) parts.push(text(left + w + 7, cy + 4.3 * ctx.textScale, labelOf(s), { fill: strong(s) && !s.missing ? theme.ink : theme.muted, fontSize: LS, fontWeight: strong(s) && !s.missing ? 600 : 400 }));
      marks.push(g({ class: 'pa-m', 'data-tip': tipOf(s) }, parts));
      if (i < n - 1) { const lx = Math.round(b) + 0.5; link(pd`M${lx},${s.missing ? top : top + h}V${yb.center(i + 1) - h / 2}`); }
    });
    const zx = Math.round(xS(0)) + 0.5;
    body.push(...links, ...marks, el('line', { x1: zx, x2: zx, y1: inner.y, y2: inner.y + inner.h, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    body.push(refLinesX(refs.map((r) => ({ ...r, x: r.y, y: undefined })), S, inner, theme, fmt));
  }

  // Descripción: de dónde a dónde, y qué movió más.
  const moves = steps.filter((s) => s.kind === 'step' && !s.missing);
  const by = (f) => moves.filter(f).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0];
  const up = by((s) => s.v > 0), down = by((s) => s.v < 0), last = steps[n - 1];
  const what = fieldName(spec.yLabel, y, locale);
  const step = (s) => `${s.label} (${plus(s.v)})`;
  const desc = say(locale, ['Cascada de {0} en {1 paso|pasos}: termina en {2}.', 'Waterfall chart of {0} in {1 step|steps}, ending at {2}.', 'Cascata de {0} em {1 passo|passos}: termina em {2}.', 'Cascade : {0}, {1 étape|étapes}, arrivée à {2}.', 'Wasserfalldiagramm: {0} in {1 Schritt|Schritten}, Endwert {2}.'], what, moves.length, fmt(last.to))
    + (up ? say(locale, [' Mayor alza: {0}.', ' Largest increase: {0}.', ' Maior alta: {0}.', ' Plus forte hausse : {0}.', ' Größter Anstieg: {0}.'], step(up)) : '')
    + (down ? say(locale, [' Mayor baja: {0}.', ' Largest decrease: {0}.', ' Maior queda: {0}.', ' Plus forte baisse : {0}.', ' Größter Rückgang: {0}.'], step(down)) : '');
  return frame.finish(body, { desc, type: 'waterfall' });
}
