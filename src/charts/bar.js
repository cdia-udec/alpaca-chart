// Barras y columnas: simples, agrupadas, apiladas y apiladas al 100%.
// Orientación automática: columnas para pocas categorías cortas o tiempo,
// barras horizontales cuando las etiquetas son largas o hay muchas.
// Variantes: `mark: "lollipop"`, `line` (una línea sobre las columnas, mismo
// eje), `pareto`, `stack: "diverging"` (escalas de acuerdo) y `target`; las de
// geometría propia (`mark: "funnel"`, `stack: "marimekko"`), en bar-extra.js.
import { el, g, text, barPath, linkWrap, pd, polyline, hitsAny } from '../svg.js';
import { tipper } from '../tooltip.js';
import { measure, truncate, wrapBalanced } from '../text.js';
import { makeFormat, parseDate, formatDate, pct } from '../format.js';
import { niceDomain, niceStep, linear, band, dateUnit } from '../scale.js';
import { colorMap, scaleMap, textOn, halo, mix, readable } from '../theme.js';
import { wideRows, inferXY, requireField, uniq, aggregate, num, numAsc, fieldKind, humanize, highlightSet, push, colorLiteral, ordinalOrder, optionX, blank } from '../data.js';
import { objList, gridY, gridX, xLabels, catLabels, stripRows, calendarSteps, ticksWidth, refLinesY, groupRuns, groupBandX, groupBandY, groupBandWidth, GROUP_BAND } from '../axes.js';
import { estimate, sum } from '../stats.js';
import { createFrame, SIZES, chartId } from '../frame.js';
import { dashedMatcher, fromTest, hatcher, dashedAttrs, dashedDefaultLabel } from '../dashed.js';
import { ctx } from '../context.js';
import { esEn as T, say } from '../i18n.js';
import { rankText, fieldName, listText, extremesText, dashedText, refsText } from '../meta.js';
import { aspectTicks } from '../aspect.js';
import { funnel, marimekko, sideLegend } from './bar-extra.js';

function prepareBar(spec) {
  const { data, series, y: wy } = wideRows(spec);
  const inf = inferXY({ ...spec, y: wy }, data);
  const x = inf.x;
  const counting = spec.aggregate === 'count';
  const y = wy || (counting ? null : inf.y);
  requireField(data, x, 'x');
  if (!counting) requireField(data, y, 'y');
  if (series) requireField(data, series, 'series');
  const kind = fieldKind(data, x);
  // Estimador: suma por defecto; con `ci`/`errorbar` → media ± intervalo (seaborn barplot).
  // `band: { lower, upper }`: el intervalo ya viene calculado en dos campos.
  const given = [spec.band, spec.errorbar].find((b) => b && typeof b === 'object' && !Array.isArray(b) && b.lower && b.upper);
  if (given) { requireField(data, given.lower, 'band.lower'); requireField(data, given.upper, 'band.upper'); }
  const errorbar = given ? 'band' : spec.errorbar ?? (spec.ci === true || typeof spec.ci === 'number' ? 'ci' : null);
  const showErr = !!errorbar && errorbar !== 'none';
  const how = spec.aggregate ?? (showErr ? 'mean' : 'sum');
  const additive = how === 'sum' || how === 'count';
  const level = typeof spec.ci === 'number' ? (spec.ci > 1 ? spec.ci / 100 : spec.ci) : spec.level ?? 0.95;
  const key = (c, s) => c + '\u0000' + s;
  const catOf = (r) => (r[x] === null || r[x] === undefined ? '' : String(r[x]));
  const buckets = new Map(), rowsOf = new Map();
  for (const r of data) {
    const k = key(catOf(r), series ? String(r[series]) : '');
    push(buckets, k, how === 'count' ? (y && blank(r[y]) ? NaN : 1) : num(r[y]));
    if (given) push(rowsOf, k, r);
  }
  let cats = uniq(data.map(catOf));
  // Un «Otros» que ya viene en los datos: siempre al final, y ahí se suma la cola plegada.
  const own = cats.find((c) => c === 'Otros' || c === 'Other');
  const otherName = own ?? T(spec.locale, 'Otros', 'Other');
  // Un panel de un facet: las categorías y el orden de todos (`_cats`); la que falta queda en su lugar, sin barra.
  const shared = Array.isArray(spec._cats) ? spec._cats : null;
  if (shared) cats = uniq([...cats, ...shared.filter((c) => c !== otherName)]);
  let seriesKeys = series ? uniq(data.map((r) => String(r[series]))) : [''];
  // `order`: las series (las respuestas de una encuesta) o las categorías, en ese orden.
  const order = Array.isArray(spec.order) ? spec.order.map(String) : null;
  const ordersSeries = !!order && !!series && order.some((o) => seriesKeys.includes(o));
  const inOrder = (list) => { const at = (c) => { const i = order.indexOf(c); return i < 0 ? order.length : i; }; return [...list].sort((a, b) => at(a) - at(b)); };
  if (ordersSeries) seriesKeys = inOrder(seriesKeys);
  else if (spec.stack === 'diverging' && series) seriesKeys = ordinalOrder(seriesKeys) ?? seriesKeys;
  const val = (c, s) => {
    const v = buckets.get(key(c, s));
    return v ? aggregate(v, how === 'count' ? 'sum' : how) : 0;
  };
  const values = new Map(cats.map((c) => [c, seriesKeys.map((s) => val(c, s) || 0)]));
  const total = (c) => sum(values.get(c));
  if (kind === 'year' || kind === 'number') cats.sort(numAsc);
  else if (kind === 'date') cats.sort((a, b) => parseDate(a) - parseDate(b));
  const nominal = kind === 'category';
  // Meses, días, tramos de edad: su orden, no el del valor (salvo `sort` o `top` pedidos).
  const natural = nominal && !shared ? ordinalOrder(cats.filter((c) => c !== own)) : null;
  const ordered = !!order && !ordersSeries;
  const sort = spec.sort ?? (nominal && !ordered && (!natural || spec.top) ? 'desc' : 'none');
  if (ordered) cats = inOrder(cats);
  else if (natural && spec.sort === undefined && !spec.top) cats = own ? [...natural, own] : natural;
  if (sort === 'desc') cats.sort((a, b) => total(b) - total(a));
  else if (sort === 'asc') cats.sort((a, b) => total(a) - total(b));
  else if (sort === 'alpha') cats.sort((a, b) => a.localeCompare(b, 'es'));
  const none = (c) => how !== 'count' && !seriesKeys.some((s) => buckets.get(key(c, s))?.some(Number.isFinite));
  if (sort === 'desc' || sort === 'asc') {
    // Sin ningún dato no hay valor que ordenar: al final, no entre los positivos y los negativos.
    cats.sort((a, b) => (a === own) - (b === own) || none(a) - none(b));
  }
  if (shared) { const at = (c) => { const i = shared.indexOf(c); return i < 0 ? Infinity : i; }; cats.sort((a, b) => at(a) - at(b) || 0); }

  // Cola larga → "Otros" (nunca 40 barras ilegibles).
  // Solo categorías nominales: los periodos (años, meses) nunca se pliegan en "Otros".
  const topN = Math.floor(+spec.top); // top ≤ 0 o no numérico: se ignora
  const rank = cats.filter((c) => c !== otherName);
  const top = shared ? (shared.includes(otherName) ? rank.filter((c) => shared.includes(c)).length : null) : topN >= 1 ? topN : spec.top === false ? null : nominal && !natural && cats.length > 40 ? 25 : null;
  let folded = 0, hidden = 0;
  const foldedSet = new Set();
  if (top && rank.length > top) {
    // Las N mayores, en el orden pedido (`sort: "asc"`, "none", años): no las N primeras.
    const big = shared ? null : new Set([...rank].sort((a, b) => none(a) - none(b) || total(b) - total(a)).slice(0, top));
    const kept = big ? rank.filter((c) => big.has(c)) : rank.slice(0, top), rest = big ? rank.filter((c) => !big.has(c)) : rank.slice(top);
    // Un promedio de promedios no es nada: sin `top` pedido, la cola se corta y se dice cuántas faltan.
    if (!additive && !(topN >= 1) && !shared) { hidden = rest.length; cats = cats.filter((c) => !rest.includes(c)); }
    else {
      folded = rest.length;
      for (const c of rest) foldedSet.add(c);
      if (own) rest.push(own);
      // «Otros» se calcula sobre sus filas, con el mismo estimador que las demás.
      for (const b of [buckets, rowsOf]) for (const s of seriesKeys) { const all = rest.flatMap((c) => b.get(key(c, s)) || []); if (all.length) b.set(key(otherName, s), all); }
      values.set(otherName, seriesKeys.map((s) => val(otherName, s) || 0));
      cats = [...kept, otherName];
    }
  }
  // Un dato que falta no es un cero: la barra no se dibuja y el tooltip lo dice.
  const missingSet = new Set();
  if (how !== 'count') for (const c of cats) seriesKeys.forEach((s, i) => {
    const v = buckets.get(key(c, s));
    if (!v || !v.some(Number.isFinite)) missingSet.add(c + '\u0000' + i);
  });
  const isMissing = (c, i) => missingSet.has(c + '\u0000' + i);
  const errs = new Map();
  if (showErr) for (const c of cats) errs.set(c, seriesKeys.map((s) => {
    const k = key(c, s);
    const e = given
      ? { lo: aggregate((rowsOf.get(k) || []).map((r) => num(r[given.lower])), how), hi: aggregate((rowsOf.get(k) || []).map((r) => num(r[given.upper])), how) }
      : estimate(buckets.get(k) || [], { estimator: how, errorbar, level, locale: spec.locale });
    return Number.isFinite(e.lo) && Number.isFinite(e.hi) && e.lo !== e.hi ? [e.lo, e.hi] : null;
  }));
  if (![...errs.values()].some((e) => e.some(Boolean))) errs.clear();
  const errName = given ? (given.label ? String(given.label) : T(spec.locale, 'intervalo', 'interval')) : errorbar === 'sd' ? T(spec.locale, '± DE', '± SD') : errorbar === 'se' ? T(spec.locale, '± EE', '± SE') : errorbar === 'pi' ? T(spec.locale, 'rango 95%', '95% range') : T(spec.locale, `IC ${Math.round(level * 100)}%`, `${Math.round(level * 100)}% CI`);
  /** Otro campo por categoría (`line`, `target`): con series, un valor repetido en cada fila cuenta una vez. */
  const perCat = (f) => {
    const by = new Map();
    for (const r of data) { const c = catOf(r), v = num(r[f]); if (Number.isFinite(v)) push(by, foldedSet.has(c) ? otherName : c, v); }
    return cats.map((c) => { const v = by.get(c); return !v ? NaN : series && uniq(v).length === 1 ? v[0] : aggregate(v, how === 'count' ? 'sum' : how); });
  };
  return { ranked: nominal && !natural && !ordered, data, x, y, series, seriesKeys, cats, values, kind, nominal, natural, folded, hidden, otherName, additive, total, errs, errorbar, errName, isMissing, perCat, byValue: nominal && !shared && (sort === 'desc' || sort === 'asc') ? sort : null };
}

/**
 * Los rótulos de un gráfico, todos con los mismos decimales: los que pide el
 * mayor, sin más de los que traen los datos (47 · 3 · 19,8 → 47,0 · 3,0 · 19,8).
 */
function evenFormat(opt, locale, raw, f) {
  const o = typeof opt === 'string' ? { type: opt } : opt || {};
  if (typeof opt === 'function' || (o.decimals !== undefined && o.decimals !== null) || !['number', 'percent'].includes(f.type)) return f;
  const k = f.type === 'percent' && /^\D*100/.test(f(1)) ? 100 : 1;
  const vs = raw.filter((v) => Number.isFinite(v) && v).map((v) => Math.abs(v * k));
  if (!vs.length) return f;
  const max = Math.max(...vs), min = Math.min(...vs);
  const cap = max < 1 ? Math.min(12, 2 - Math.floor(Math.log10(max))) : max < 10 ? 2 : max < 100 || min < 10 ? 1 : 0;
  const own = (v) => { let d = 0; while (d < cap && Math.abs(Math.round(v * 10 ** d) - v * 10 ** d) > 1e-6) d++; return d; };
  const even = makeFormat({ ...o, type: f.type, decimals: Math.max(...vs.map(own)) }, locale, raw);
  return (v) => { const s = even(v); return v && !/[1-9]/.test(s) ? f(v) : s; };
}

export function bar(spec, theme) {
  // Un embudo es una sola serie en su orden; un pareto, una sola de mayor a menor.
  const isFunnel = spec.mark === 'funnel', pareto = !isFunnel && !!spec.pareto;
  if (isFunnel || pareto) spec = { ...spec, series: undefined, hue: undefined, stack: undefined, baseline: undefined, sort: isFunnel ? spec.sort ?? 'none' : 'desc', horizontal: isFunnel, ...(Array.isArray(spec.y) ? { y: spec.y[0] } : {}) };
  const m = prepareBar(spec);
  const locale = spec.locale || 'es';
  const { cats, values, seriesKeys } = m;
  const multi = !!m.series && seriesKeys.length > 1;
  const stack = multi ? spec.stack ?? false : false;
  if (isFunnel) return funnel(spec, theme, m);
  if (stack === 'marimekko') return marimekko(spec, theme, m);
  // Respuestas en escala: a la izquierda del cero las de un lado, a la derecha
  // las del otro y la neutra partida en el medio. En porcentajes de cada fila,
  // salvo `normalize: false`.
  const div = stack === 'diverging';
  if (div && Array.isArray(spec.order)) {
    const ord = spec.order.map(String), keep = seriesKeys.map((k) => ord.includes(k));
    if (keep.some(Boolean) && !keep.every(Boolean)) { for (const c of cats) values.set(c, values.get(c).filter((_, i) => keep[i])); seriesKeys.splice(0, Infinity, ...seriesKeys.filter((_, i) => keep[i])); }
  }
  const mid = (seriesKeys.length - 1) / 2; // con un número impar de respuestas, la del medio es la neutra
  const pct = stack === 'percent' || stack === 'normalize' || (div && spec.normalize !== false);
  const lolli = spec.mark === 'lollipop' && !stack;
  // `stackGap`: px entre segmentos apilados (2 por defecto; 0 los junta: con
  // muchas series, el blanco entre segmentos finos los lava).
  const SG = Number.isFinite(+spec.stackGap) && spec.stackGap !== null && spec.stackGap !== '' && +spec.stackGap >= 0 ? +spec.stackGap : 2;
  const k = seriesKeys.length;

  // `baseline: 100`: barras divergentes desde ese valor (un índice con Chile =
  // 100). Se dibuja sobre valor − base, y todo lo que se escribe (eje, rótulos,
  // tooltip, líneas de referencia) vuelve a la escala original: 112, no +12.
  // Sin sentido en barras apiladas (una suma no diverge de un valor), que la ignoran.
  const B = !stack && spec.baseline !== undefined && spec.baseline !== null && spec.baseline !== '' && Number.isFinite(+spec.baseline) && +spec.baseline !== 0 ? +spec.baseline : null;
  if (B !== null) {
    for (const c of cats) values.set(c, values.get(c).map((v, i) => (m.isMissing(c, i) ? 0 : v - B)));
    for (const [c, e] of m.errs) m.errs.set(c, e.map((r) => (r ? [r[0] - B, r[1] - B] : r)));
  }
  const unshift = (f) => {
    if (B === null) return f;
    const out = (v) => f(v + B);
    out.type = f.type;
    out.tick = (step, ticks) => { const t = f.tick(step, Array.isArray(ticks) ? ticks.map((x) => x + B) : ticks); return (v) => t(v + B); };
    return out;
  };

  // Valores apilados: { from, to, v, vv: parte dibujada, side: 1 | -1, outer, gap }.
  // El lado negativo se apila en orden inverso, para que la leyenda se lea de
  // izquierda a derecha también ahí.
  const segs = new Map(), sums = new Map();
  if (stack) for (const c of cats) {
    const vs = values.get(c);
    const tot = vs.reduce((a, b) => a + Math.abs(b), 0) || 1;
    const vvs = vs.map((v) => (pct ? v / tot : v));
    let list;
    if (div) {
      const part = (f) => vvs.reduce((a, v, i) => a + (f(i) ? Math.abs(v) : 0), 0);
      const neg = part((i) => i < mid), pos = part((i) => i > mid);
      let at = -neg - (Number.isInteger(mid) ? Math.abs(vvs[mid]) / 2 : 0);
      list = vvs.map((w, i) => { const vv = Math.abs(w), from = at; at += vv; return { from, to: at, v: vs[i], vv, side: 1, gap: true }; });
      const first = list.find((q) => q.vv), last = list.findLast((q) => q.vv);
      if (last) last.outer = true;
      if (first) { first.outer = true; first.gap = false; if (first !== last) first.side = -1; }
      sums.set(c, [pos, neg]);
    } else {
      let pos = 0, neg = 0;
      list = vvs.map((vv, i) => { if (!(vv >= 0)) return null; const q = { from: pos, to: pos + vv, v: vs[i], vv, side: 1, gap: pos !== 0 }; pos += vv; return q; });
      for (let i = vvs.length - 1; i >= 0; i--) if (!list[i]) { const vv = vvs[i]; list[i] = { from: neg, to: neg + vv, v: vs[i], vv, side: -1, gap: neg !== 0 }; neg += vv; }
      const up = list.findLast((q) => q.vv > 0), down = list.find((q) => q.vv < 0);
      if (up) up.outer = true;
      if (down) down.outer = true;
      sums.set(c, [pos, neg]);
    }
    segs.set(c, list);
  }
  const net = (c) => sums.get(c)[0] - sums.get(c)[1];
  if (div && m.byValue) cats.sort((a, b) => (a === m.otherName) - (b === m.otherName) || (m.byValue === 'asc' ? net(a) - net(b) : net(b) - net(a)));
  const all = stack
    ? cats.flatMap((c) => segs.get(c).flatMap((q) => [q.from, q.to]))
    : cats.flatMap((c) => values.get(c));
  if (m.errs.size) for (const e of m.errs.values()) for (const r of e) if (r) all.push(...r);

  // Orientación pedida: una línea o un acumulado sobre las barras van en columnas.
  const askH = spec.horizontal ?? (spec.orientation ? spec.orientation === 'horizontal' : undefined);
  const nameOf = (f) => spec.labelsFor?.[f] ?? humanize(f);
  const fieldsOn = (v) => [].concat(v ?? []).filter((f) => typeof f === 'string' && f);
  // `target`: una marca por barra (un campo). `line`: campos dibujados como línea
  // sobre las columnas, en el mismo eje; en barras horizontales, como marca.
  const lineF = pareto || stack === 'percent' || div ? [] : fieldsOn(spec.line);
  const targetF = pareto || (stack && (pct || div)) ? null : fieldsOn(spec.target)[0] ?? (askH ? lineF[0] : null) ?? null;
  const own = (f, role) => { requireField(m.data, f, role); return m.perCat(f).map((v) => (B === null ? v : v - B)); };
  const targets = targetF ? own(targetF, 'target') : null;
  const free = theme.categorical.filter((c) => !(multi ? seriesKeys.length < theme.categorical.length && [...colorMap(seriesKeys, theme, spec.colors).values()].includes(c) : c === (colorLiteral(spec) ?? theme.categorical[0])));
  const lines = askH ? [] : lineF.map((f, j) => ({ name: nameOf(f), color: spec.colors?.[f] ?? spec.colors?.[nameOf(f)] ?? free[j % free.length], key: f, vals: own(f, 'line') }));
  const grand = pareto ? sum(cats.map((c) => Math.max(0, m.total(c)))) || 1 : 0;
  // `pareto: 80`: además, la línea del 80 % y las categorías que llegan a él, en primer plano.
  const cut = typeof spec.pareto === 'number' ? (spec.pareto > 1 ? spec.pareto / 100 : spec.pareto) : null;
  let vital = null;
  if (pareto) {
    for (const c of cats) values.set(c, values.get(c).map((v) => Math.max(0, v)));
    let run = 0;
    const cum = cats.map((c) => (run += values.get(c)[0]));
    lines.push({ name: T(locale, '% acumulado', 'Cumulative %'), color: free[0], vals: cum, share: true });
    if (cut) vital = new Set(cats.slice(0, cum.findIndex((v) => v / grand >= cut - 1e-9) + 1));
  }
  const refs0 = objList(spec.refLines).map((r) => ({ ...r, x: undefined, value: undefined, y: num(r.value ?? r.y ?? (m.nominal ? r.x : undefined)) })).filter((r) => Number.isFinite(r.y));
  for (const l of lines) for (const v of l.vals) if (Number.isFinite(v)) all.push(v);
  if (targets) for (const v of targets) if (Number.isFinite(v)) all.push(v);
  // Una meta sobre la barra más alta también se ve: entra en la escala.
  const refVs = refs0.map((r) => num(r.value ?? r.y)).filter(Number.isFinite).map((v) => (B === null ? v : v - B));
  let vmin = Math.min(0, ...all, ...refVs), vmax = Math.max(0, ...all, ...refVs);
  if (pct && !div) { vmin = Math.min(0, vmin); vmax = vmin < 0 ? vmax : Math.max(vmax, 1); }
  if (pareto) vmax = grand;
  // Conteos y enteros: marcas enteras (nunca 0,5 personas).
  const allInt = !pct && all.length > 0 && all.every((v) => Number.isInteger(v));
  // Una función de formato manda también al 100 % (recibe la fracción, 0–1).
  const allRaw = B === null ? all : all.map((v) => v + B);
  const P0 = (o) => makeFormat({ type: 'percent', scale: 100, decimals: 0, ...o }, locale);
  const fmt = pct && typeof spec.format !== 'function' ? makeFormat({ type: 'percent', scale: 100, decimals: spec.format?.decimals }, locale) : unshift(makeFormat(spec.format, locale, allRaw));
  // `yFormat`: las marcas del eje de valores, aparte de `format` (rótulos y tooltip).
  // Rótulos: las partes, en porcentajes enteros; lo demás, con decimales parejos (el tooltip los lleva todos).
  const lfmt = pct && fmt.type === 'percent' ? (spec.format?.decimals !== undefined ? fmt : P0()) : B === null ? evenFormat(spec.format, locale, stack ? [...sums.values()].flat() : all, fmt) : fmt;
  const axisFmt = pareto ? (() => { const f = P0(), q = (v) => f(v / grand); q.tick = () => q; return q; })() : spec.yFormat !== undefined ? unshift(makeFormat(spec.yFormat, locale, allRaw)) : fmt;
  const missingLabel = spec.missingLabel ?? T(locale, 'sin dato', 'no data');
  const vf = (c, i, v) => (m.isMissing(c, i) ? missingLabel : fmt(v));
  const lf = (c, i, v) => (m.isMissing(c, i) ? missingLabel : lfmt(v));

  // Orientación
  const frame = createFrame(spec, theme, { plot: 440 });
  const labelSize = 12.5;
  const maxCatW = Math.max(...cats.map((c) => measure(c, labelSize)));
  let horizontal = pareto ? false : askH ?? div;
  if (askH === undefined && !pareto && !div && !lines.length) {
    const slot = (frame.width - frame.padding.left - frame.padding.right) / Math.max(1, cats.length);
    // En un formato vertical (reel, 4:5), más de 6 categorías van en filas.
    horizontal = m.nominal && (cats.length > (spec._aspect?.vertical ? 6 : 12) || maxCatW > slot - 10);
  }

  // Doce categorías con orden (meses) se ralean como un eje de tiempo; las demás se nombran todas.
  const nameAll = m.nominal && (!m.natural || cats.length <= 12);

  if (spec._domains) {
    spec._domains.share = { horizontal, _cats: cats, _neg: vmin < 0 };
    // Columnas por periodo, en su orden: `sharex` las alinea con las de otro panel, o con su línea.
    const at = horizontal || m.nominal ? [] : cats.map((c) => (c === '' ? NaN : m.kind === 'date' ? +parseDate(c) : Number(c)));
    if (at.length && at.every((v, i) => Number.isFinite(v) && !(v <= at[i - 1]))) spec._domains.slots = { kind: m.kind, cats, at };
  }

  // Color: identidad por serie; una sola serie → un solo color (o highlight).
  const cmap = div ? scaleMap(seriesKeys, theme, spec) : colorMap(seriesKeys, theme, spec.colors);
  const hl = highlightSet(spec);
  // Una fecha destacada se reconoce aunque se escriba de otra forma ("2024-02" y "2024-02-01").
  if (hl && m.kind === 'date') for (const h of [...hl]) { const t = optionX(h, 'date'), c = cats.find((q) => parseDate(q) === t); if (c !== undefined) hl.add(c); }
  const hlSeries = hl && seriesKeys.some((s) => hl.has(s));
  const colorFor = (c, si) => {
    if (multi) {
      // highlight sobre series: se atenúan las demás; si nombra categorías, las otras categorías.
      // En una escala de acuerdo, las otras filas palidecen sin perder sus respuestas.
      if (hl && div && !hlSeries && !hl.has(c)) return mix(theme.surface, cmap.get(seriesKeys[si]), 0.35);
      if (hl && (hlSeries ? !hl.has(seriesKeys[si]) : !hl.has(c))) return theme.dim;
      return cmap.get(seriesKeys[si]);
    }
    // highlight atenúa aunque la categoría traiga color fijo (p. ej. los comunes de un dashboard).
    if (hl && !hl.has(c)) return theme.dim;
    if (spec.colors && spec.colors[c]) return spec.colors[c];
    const one = colorLiteral(spec) ?? theme.categorical[0];
    if (hl) return one;
    if (vital && !vital.has(c)) return mix(theme.surface, one, 0.4);
    return c === m.otherName ? theme.other : one;
  };
  const legend = multi ? seriesKeys.map((s) => ({ label: s, color: hlSeries && !hl.has(s) ? theme.dim : cmap.get(s), shape: 'square' })) : [];
  // Al costado de columnas apiladas, la leyenda va de arriba a abajo como las partes.
  if (stack && !horizontal && sideLegend(frame)) legend.reverse();
  // Con otra medida sobre las barras, la leyenda dice cuál es cuál.
  const lineColor = (l) => (hl && [...hl].some((h) => lines.some((o) => o.key === h || o.name === h)) && !hl.has(l.key) && !hl.has(l.name) ? theme.dim : l.color);
  // Barras cada una con su color (el de su panel vecino): ningún color solo las representa.
  const ownColors = !multi && cats.some((c) => spec.colors?.[c]) && !hl;
  if (!multi && (lines.length || targets) && !ownColors) legend.push({ label: m.y ? nameOf(m.y) : T(locale, 'Cantidad', 'Count'), color: colorLiteral(spec) ?? theme.categorical[0], shape: 'square' });
  for (const l of lines) legend.push({ label: l.share ? `${l.name} (100% = ${fmt(grand)})` : l.name, value: l.key, color: lineColor(l), shape: 'line' });
  if (targets) legend.push({ label: nameOf(targetF), key: 'target', color: theme.ink, shape: 'line' });
  if (m.hidden) legend.push({ label: T(locale, `y ${m.hidden} categorías más`, `and ${m.hidden} more categories`), key: 'more', color: theme.muted, shape: 'none' });
  /** Lo que el tooltip agrega de cada categoría: las líneas y la meta. */
  const extraTip = (j) => [...lines.map((l) => (Number.isFinite(l.vals[j]) ? `${l.name}: ${l.share ? axisFmt(l.vals[j]) : fmt(l.vals[j])}` : '')),
    targets && Number.isFinite(targets[j]) ? `${nameOf(targetF)}: ${fmt(targets[j])}${targets[j] > 0 && !multi && B === null ? ` (${P0()(values.get(cats[j])[0] / targets[j])})` : ''}` : ''];

  // Barras punteadas (estimaciones, cifras provisorias): relleno rayado + borde discontinuo.
  const H = hatcher(theme, chartId(spec, 'hatch'));
  const dm = dashedMatcher(spec, m.data, m.x, m.series);
  // Tooltip: las filas de la marca (su categoría y, si hay, su serie).
  const TT = tipper(spec, m.data, locale);
  // El lugar entre todas («2.º de 6»), sólo si dice algo: una medida, cuatro
  // categorías o más y sin orden propio (fechas, niveles, un `order` pedido).
  const rivals = m.ranked && !multi && cats.length + (m.hidden || 0) >= 4 ? cats.filter((c) => c !== m.otherName && Number.isFinite(values.get(c)?.[0])) : [];
  const rankOf = (c) => {
    if (!rivals.includes(c)) return '';
    const v = values.get(c)[0], N = rivals.length + (m.hidden || 0);
    return ` · ${rankText(rivals.filter((o) => values.get(o)[0] > v).length + 1, N, locale)}`;
  };
  // `href: "campo"` (barras horizontales): el nombre de cada categoría enlaza.
  const hrefOf = (c) => (spec.href ? (m.data.find((r) => String(r[m.x]) === c) || {})[spec.href] : undefined);
  const key = (c, i) => ({ [m.x]: c, ...(m.series && i !== undefined ? { [m.series]: seriesKeys[i] } : {}) });
  const xNum = (c) => optionX(c, m.kind);
  // Con categorías («Q1»…), desde esa en adelante, en el orden de los datos.
  const names = m.nominal && !blank(spec.dashedFrom) ? uniq(m.data.map((r) => String(r[m.x] ?? ''))) : [], at0 = names.indexOf(String(spec.dashedFrom));
  const later = new Set(at0 < 0 ? [] : names.slice(at0));
  const from = m.nominal ? null : fromTest(spec, xNum);
  const isBlank = (c) => seriesKeys.every((_, i) => m.isMissing(c, i));
  // Un periodo que sólo está en otro panel (`sharex`) deja su hueco, sin decir «sin dato».
  const ownX = spec._xShared ? new Set(m.data.map((r) => String(r[m.x]))) : null;
  const absent = (c) => !!ownX && !ownX.has(c);
  const isDashed = (c, si) => !!((dm && dm(c, multi ? seriesKeys[si] : m.series ? seriesKeys[0] : undefined)) || (from && from(xNum(c))) || later.has(c));
  const anyDashed = (dm || from || later.size) && cats.some((c) => seriesKeys.some((_, i) => isDashed(c, i)));
  const dashedLabel = spec.dashedLabel ?? dashedDefaultLabel(locale);
  const dl = (c, si) => (isDashed(c, si) ? dashedLabel : '');
  const paint = (c, si) => (isDashed(c, si) ? dashedAttrs(H, colorFor(c, si)) : { fill: colorFor(c, si) });
  if (anyDashed && spec.legend !== false) legend.push({ label: dashedLabel, key: 'dashed', color: theme.muted, shape: 'square', dashed: true, fill: H.fill(theme.muted), stroke: H.stroke(theme.muted) });

  // Etiquetas de valor
  const labelMode = spec.labels ?? 'auto';
  const labelOf = (c) => (isBlank(c) && stack && !pct ? missingLabel : div ? sums.get(c).map(lfmt).sort((a, b) => b.length - a.length)[0] : stack ? (pct ? '' : lfmt(m.total(c))) : seriesKeys.map((_, i) => lf(c, i, values.get(c)[i])).sort((a, b) => measure(b, SIZES.label, 600) - measure(a, SIZES.label, 600))[0]);
  const few = labelMode === 'auto' && !m.errs.size && (!multi || stack) && cats.length <= (horizontal ? 40 : 16);
  const widest = labelMode === true || few ? Math.max(0, ...cats.filter((c) => horizontal || !isBlank(c)).map((c) => measure(labelOf(c), SIZES.label, 600))) : 0;
  // Cifras más anchas que su columna se pisarían: en su lugar, el eje. (Con una línea encima van adentro, cada una si cabe.)
  // En un facet la decisión es una para todos los paneles (`_labelsFit`).
  const labelsFit = spec._labelsFit ?? (horizontal || (lines.length > 0 && !pareto)
    || widest + 4 <= (frame.width - frame.padding.left - frame.padding.right - (multi || pareto || refs0.length ? 40 : 0)) / Math.max(1, cats.length));
  if (spec._domains) spec._domains.share._labelsFit = labelsFit;
  const showLabels = labelMode === true || (few && labelsFit);
  const valueLabelW = showLabels ? widest : 0;
  const hideAxis = spec.axis === false || (div && spec.axis !== true) || (showLabels && !multi && !refs0.length && !lines.length && spec.axis !== true);
  const maxBar = spec.barWidth || (horizontal ? (div ? 1.25 : 1) * (theme.marks?.barMaxH ?? 22) : theme.marks?.barMax ?? 36);

  // Con más de 24 filas el pie queda lejos de las primeras: la leyenda va arriba.
  let area = frame.layout(legend, { tall: horizontal && spec.height === undefined && cats.length > 24 });
  const RAD = theme.marks?.barRadius ?? 4;
  // Grupos del eje de categorías (xGroup / yGroup: en barras, cualquiera de los dos
  // agrupa las categorías, sea cual sea la orientación). Sin reordenar.
  const groupF = spec.xGroup ?? spec.yGroup;
  if (groupF) requireField(m.data, groupF, spec.xGroup ? 'xGroup' : 'yGroup');
  const runs = groupF ? groupRuns(cats, m.data, m.x, groupF) : null;
  const tickEvery = Math.max(1, Math.floor((spec.xTicks ?? spec.yTicks)?.every ?? 1));
  const body = [];
  // Con `baseline`, las líneas de referencia vienen en la escala original, y la
  // base lleva la suya (con `baselineLabel`, rotulada): sin eje, igual se ve desde dónde divergen.
  const refs = refs0.map((r) => ({ ...r, y: B !== null && (r.value ?? r.y) !== undefined ? (r.value ?? r.y) - B : r.value ?? r.y }));
  if (B !== null && spec.baselineLabel !== false) refs.unshift({ y: 0, label: spec.baselineLabel, color: theme.ink, _base: true });
  if (cut) refs.push({ y: cut * grand, label: P0()(cut), color: theme.muted, showValue: false });
  // Con líneas encima, los rótulos de valor se escriben después de ellas y con
  // contorno; sus cajas les dicen a los rótulos de las líneas dónde no ponerse.
  const over = [], avoid = [];
  const busy = lines.length > 0 || refs.some((r) => !r._base) || !!targets;
  const put = (parts, x, y, str, a) => {
    if (!busy) { parts.push(text(x, y, str, a)); return; }
    const w = measure(str, a.fontSize, a.fontWeight), x0 = a.textAnchor === 'middle' ? x - w / 2 : a.textAnchor === 'end' ? x - w : x;
    avoid.push([x0, y - 11, x0 + w, y + 3, 3]);
    over.push(text(x, y, str, { ...a, ...(a.stroke ? {} : a.inside ? {} : halo(theme)), inside: undefined, pointerEvents: 'none' }));
  };
  // Rótulos pedidos (`labels: true`) donde no caben todos: el que pisaría a otro se omite.
  const written = [];
  const room = (x0, y, w) => { const b = [x0, y - 10, x0 + w, y + 2]; return !hitsAny(b, written) && written.push(b); };
  /** Hasta dónde llega la marca de un valor, con su barra de error: el rótulo va después. */
  const tipOfMark = (v, e) => (!e ? v : v >= 0 ? Math.max(v, e[1]) : Math.min(v, e[0]));
  /** La marca de un valor: una barra, o un tallo con su punto (`mark: "lollipop"`). */
  const mark = (x, y, w, h, dir, c, i) => {
    if (!lolli) return el('path', { d: barPath(x, y, w, h, dir, RAD), ...paint(c, i) });
    if (m.isMissing(c, i)) return '';
    const color = colorFor(c, i), dash = isDashed(c, i), v = dir === 'up' || dir === 'down', r = dotR(v ? w : h);
    const cx = v ? x + w / 2 : dir === 'right' ? x + w : x, cy = v ? (dir === 'up' ? y : y + h) : y + h / 2;
    const [bx, by] = v ? [cx, dir === 'up' ? y + h : y] : [dir === 'right' ? x : x + w, cy];
    return [
      el('line', { x1: bx, y1: by, x2: cx, y2: cy, stroke: color, strokeWidth: 2.5, strokeOpacity: 0.55, strokeDasharray: dash ? '3 3' : null }),
      el('circle', { cx, cy, r, fill: dash ? theme.surface : color, stroke: dash ? color : theme.surface, strokeWidth: dash ? 2 : 1.5 }),
    ].join('');
  };
  // Con una sola respuesta por lado, su cifra ya va en el extremo de la barra.
  const segLabel = (s, i) => ((pct || div) && labelMode !== false && !(div && showLabels && seriesKeys.length < 4 && i !== mid) ? lfmt(div ? Math.abs(s.vv) : s.vv) : '');
  /** Rótulo dentro de un segmento apilado (rayado: tinta con contorno). */
  const segText = (x, y, str, c, i, anchor) => {
    const hatched = isDashed(c, i);
    return text(x, y, str, { fill: hatched ? theme.ink : textOn(colorFor(c, i), theme), fontSize: 11, fontWeight: 600, textAnchor: anchor, ...(hatched ? { stroke: theme.surface, strokeWidth: 3, paintOrder: 'stroke' } : {}) });
  };
  /** La meta de una barra (`target`): un trazo corto que la cruza, con aire a los lados. */
  const tick = (a, b, at, vertical) => {
    const line = (stroke, w) => el('line', { ...(vertical ? { x1: a, x2: b, y1: at, y2: at } : { x1: at, x2: at, y1: a, y2: b }), stroke, strokeWidth: w });
    return line(theme.surface, 5) + line(theme.ink, 2.5);
  };
  /** Dónde cruzan la fila j su meta y las líneas de referencia, en px de la escala `f`. */
  const marksAt = (j, f) => [targets ? f(targets[j]) : NaN, ...refs.map((r) => (r._base ? NaN : f(num(r.y))))].filter(Number.isFinite);
  const dotR = (w) => Math.max(2.5, Math.min(6.5, w / 2));
  const lolliPad = lolli ? 5 : 0;
  // Notas sobre una categoría o un tramo de ellas.
  const catAt = (v) => { const i = cats.indexOf(String(v)); if (i >= 0 || m.nominal) return i; const t = xNum(v); return Number.isFinite(t) ? cats.findLastIndex((c) => xNum(c) <= t) : -1; };
  const notes = objList(spec.annotations).filter((a) => a.label || a.to !== undefined).map((a) => ({ ...a, i: catAt(a.x), i1: a.to === undefined || a.to === null ? undefined : catAt(a.to) })).filter((a) => a.i >= 0 && a.i1 !== -1);

  // `xBands` y las notas con `to`: tramos de categorías. Uno que empieza antes del primer dato parte en él.
  const spans = [...objList(spec.xBands), ...notes.filter((a) => a.i1 !== undefined).map((a) => ({ ...a, from: cats[a.i], to: cats[a.i1] }))].map((q) => {
    let i0 = catAt(q.from), i1 = catAt(q.to ?? q.from);
    if (i0 < 0 && i1 >= 0 && !m.nominal && Number.isFinite(xNum(q.from))) i0 = 0;
    return { q, i0: Math.min(i0, i1), i1: Math.max(i0, i1) };
  }).filter((s) => s.i0 >= 0);

  if (!horizontal) {
    // ── Columnas
    const ticksCount = aspectTicks(spec, Math.max(3, Math.round(area.h / 76)));
    const nd = pareto ? { min: 0, max: grand, step: grand * (area.h < 200 ? 0.5 : 0.2) } : spec.yDomain ? { min: spec.yDomain[0], max: spec.yDomain[1], step: niceStep(spec.yDomain[1] - spec.yDomain[0], ticksCount) } : niceDomain(vmin, vmax, ticksCount, { integer: allInt });
    const dom = hideAxis && !spec.yDomain ? { min: vmin, max: vmax > vmin ? vmax : 1 } : nd;
    const ndTicks = linear(nd.min, nd.max, 0, 1).ticks(nd.step);
    let leftM = hideAxis || ctx.noY ? 0 : ticksWidth(ndTicks, axisFmt.tick(nd.step, ndTicks)) + 10;
    // Nombres que no caben en una línea: en varias, o girados (y ahí se hace sitio a la izquierda).
    // Con el eje x compartido, casillas iguales de borde a borde: el centro cae en el mismo lugar en todos los paneles.
    const pad = multi && !stack ? 0.2 : 0.3;
    const mkBand = () => band(cats, area.x + leftM + (spec._xPad || 0), area.x + area.w, { inner: pad, outer: spec._xShared ? pad / 2 : 0.1 });
    const mkNames = () => (nameAll ? catLabels(cats, mkBand().step, { size: 12, every: tickEvery }) : null);
    let names = mkNames();
    for (let i = 0; names && i < 3; i++) { const lean = names.reach(mkBand().center(cats[0]) - area.x); if (!(lean > 0.5)) break; leftM += lean; names = mkNames(); }
    // Las notas van sobre el trazado, en las filas que pidan para no chocar.
    const pins = notes.filter((a) => a.label && a.i1 === undefined).map((a) => { const t = truncate(String(a.label), area.w * 0.6, 11.5, 500); return { ...a, t, w: measure(t, 11.5, 500), x: mkBand().center(cats[a.i]) }; });
    const pinRows = pins.length ? stripRows(pins, area.x, area.x + area.w) : 0;
    const top = (showLabels || (hl && !multi && labelMode !== false) ? 16 : 6) + lolliPad + pinRows * 16 + (lines.length ? 12 : 0);
    // Etiquetas bajo barras negativas: reserva espacio para que no pisen las categorías.
    const negPad = (showLabels && (vmin < 0 || spec._neg) ? 16 + lolliPad : 0) + (names ? names.extra : 0);
    const gH = runs ? GROUP_BAND : 0;
    const padT = top * ctx.textScale, padB = 26 * ctx.textScale + negPad + gH;
    if (spec._domains) { spec._domains.y = [dom.min, dom.max]; }
    const inner = { x: area.x + leftM, y: area.y + padT, w: area.w - leftM, h: area.h - padT - padB };
    frame.plotArea(inner);
    if (spec._measure) return frame.outline();
    // Con `yDomain`, lo de fuera se corta en el borde del trazado: no tapa nombres ni se sale del dibujo.
    const yL = linear(dom.min, dom.max, inner.y + inner.h, inner.y), yS = spec.yDomain ? (v) => yL(Math.max(dom.min, Math.min(dom.max, v))) : yL;
    const xb = mkBand();
    if (!hideAxis) body.push(gridY(ndTicks, yS, inner, theme, axisFmt.tick(nd.step, ndTicks)));
    const y0 = yS(0);
    // `xBands: [{ from, to, label }]`: tramos de categorías sombreados detrás.
    const xbands = [];
    for (const { q, i0, i1 } of spans) {
      const pad = (xb.step - xb.bandwidth) / 2;
      const px0 = xb(cats[i0]) - pad, px1 = xb(cats[i1]) + xb.bandwidth + pad;
      const parts = [el('rect', { x: +px0.toFixed(2), y: inner.y, width: +(px1 - px0).toFixed(2), height: inner.h, fill: q.color || theme.tint, opacity: q.color ? 0.18 : 0.7 })];
      if (q.label) parts.push(text(Math.max(px0, area.x) + 4, inner.y + 12, truncate(String(q.label), Math.max(40, px1 - px0 - 8), 11), { fill: theme.muted, fontSize: 11 }));
      xbands.push(g({ class: 'pa-xband' }, parts));
    }
    body.unshift(...xbands);
    // Ancho de barra relativo a la banda (≈ 60 % del paso): con pocas categorías las barras no quedan como palitos entre
    // grandes huecos. `barWidth` lo fija; theme.marks.barMax es el piso.
    const capW = spec.barWidth || (stack ? Math.min(120, Math.max(maxBar * 1.4, xb.step * 0.6))
      : k === 1 ? Math.min(120, Math.max(maxBar, xb.step * 0.6)) : Math.max(maxBar, Math.min(56, (xb.step * 0.7) / k)));
    // «sin dato» más ancho que su columna: de pie, en el lugar de la barra.
    const upright = measure(missingLabel, SIZES.label, 600) + 4 > xb.step;
    const noData = (x) => text(x + 4, y0 - 6, missingLabel, { fill: theme.muted, fontSize: 11, transform: `rotate(-90 ${+(x + 4).toFixed(2)} ${+(y0 - 6).toFixed(2)})` });
    cats.forEach((c, j) => {
      const bx = xb(c);
      const bw = xb.bandwidth;
      const vs = values.get(c);
      const parts = [];
      const hit = el('rect', { x: bx - xb.step * 0.12, y: inner.y, width: bw + xb.step * 0.24, height: inner.h, fill: 'transparent' });
      if (stack) {
        const w = Math.min(capW, bw);
        const x0 = bx + (bw - w) / 2;
        const sg = segs.get(c);
        sg.forEach((s, i) => {
          if (!s.vv) return;
          const ya = yS(s.from), yb = yS(s.to);
          let top = Math.min(ya, yb), h = Math.abs(yb - ya);
          const gap = s.gap ? SG : 0;
          if (s.side > 0) h -= gap; else { top += gap; h -= gap; }
          const d = barPath(x0, top, w, Math.max(0, h), s.side > 0 ? 'up' : 'down', s.outer ? RAD : 0);
          const lab = segLabel(s, i);
          parts.push(g({ class: 'pa-m', 'data-tip': TT(key(c, i), c, `${seriesKeys[i]}: ${vf(c, i, pct ? s.vv : s.v)}`, dl(c, i)) }, [
            el('path', { d, ...paint(c, i) }),
            lab && h >= 17 * ctx.textScale && measure(lab, 11, 600) + 6 < w ? segText(x0 + w / 2, top + h / 2 + 4, lab, c, i, 'middle') : '',
          ]));
        });
        if (few && upright && isBlank(c) && !absent(c)) parts.push(noData(bx + bw / 2));
        else if (showLabels && !absent(c) && (div ? sg.some((s) => s.vv) : !pct)) {
          const t = m.total(c), [pos, neg] = sums.get(c);
          const yTop = yS(Math.max(0, ...sg.map((s) => s.to))) - 7, yBot = yS(Math.min(0, ...sg.map((s) => s.from), ...sg.map((s) => s.to))) + 15;
          const end = (y, v) => put(parts, bx + bw / 2, y, Number.isFinite(v) ? lfmt(v) : missingLabel, { fill: theme.ink, fontSize: SIZES.label, fontWeight: 600, textAnchor: 'middle' });
          // Con partes de los dos signos, cada extremo lleva su suma (el neto, en el tooltip): un «2» sobre +5 −3 se leía como error.
          if (div || (pos > 0 && neg < 0)) { end(yTop, pos); end(yBot, neg); } else end(t >= 0 ? yTop : yBot, isBlank(c) ? NaN : t);
        }
        body.push(g({ 'data-tip': TT(key(c), c, ...sg.map((s, i) => `${seriesKeys[i]}: ${vf(c, i, pct ? s.vv : s.v)}` + (isDashed(c, i) && dm ? ` (${dashedLabel})` : '')), pct ? '' : `Total: ${fmt(m.total(c))}`, ...extraTip(j), from && from(xNum(c)) ? dashedLabel : '') }, [hit, ...parts]));
      } else {
        const w = Math.min(lolli ? 14 : capW, (bw - 2 * (k - 1)) / k);
        const groupW = w * k + 2 * (k - 1);
        const x0 = bx + (bw - groupW) / 2;
        // Un tooltip igual en todas las barras del grupo (una tarjeta del mes
        // entero, por ejemplo) va una vez, en el grupo.
        const tipsOf = vs.map((v, i) => {
          const er0 = m.errs.get(c)?.[i];
          const label = (multi ? `${seriesKeys[i]}: ${vf(c, i, v)}` : vf(c, i, v) + (er0 ? '' : rankOf(c))) + (er0 ? ` (${m.errName}: ${fmt(er0[0])}–${fmt(er0[1])})` : '');
          return TT(key(c, i), c, label, ...extraTip(j), dl(c, i));
        });
        const shared = vs.length > 1 && tipsOf.every((t) => t === tipsOf[0]) ? tipsOf[0] : null;
        vs.forEach((v, i) => {
          const bxI = x0 + i * (w + 2);
          const yv = yS(v);
          const top = Math.min(yv, y0), h = Math.abs(yv - y0);
          const er0 = m.errs.get(c)?.[i];
          parts.push(g({ class: 'pa-m', 'data-tip': shared === null ? tipsOf[i] : null }, [
            el('rect', { x: bxI - 1, y: inner.y, width: w + 2, height: inner.h, fill: 'transparent' }),
            mark(bxI, top, w, h, v >= 0 ? 'up' : 'down', c, i),
            errBar(m.errs.get(c)?.[i], (e) => [bxI + w / 2, yS(e)], true, theme),
          ]));
          // `missingMark: "s/d"`: lo que falta se escribe en la base, no se dibuja.
          if (spec.missingMark && m.isMissing(c, i) && (multi || !showLabels)) parts.push(text(bxI + w / 2, y0 - 5, String(spec.missingMark), { fill: theme.muted, fontSize: 10.5, textAnchor: 'middle' }));
          // Sin rótulos (muchas barras), la destacada igual lleva su cifra.
          if (multi && showLabels && !m.isMissing(c, i)) {
            const t = lf(c, i, v), tw = measure(t, 11, 600), cx = bxI + w / 2, ty = yS(tipOfMark(v, er0)) + (v >= 0 ? -6 - lolliPad : 14 + lolliPad);
            if (room(cx - tw / 2 - 1, ty, tw + 2)) put(parts, cx, ty, t, { fill: colorFor(c, i) === theme.dim ? theme.muted : theme.ink, fontSize: 11, fontWeight: 600, textAnchor: 'middle', ...halo(theme) });
          }
          if (!multi && (few || showLabels) && upright && m.isMissing(c, i) && !absent(c)) { if (!spec.missingMark || showLabels) parts.push(noData(bxI + w / 2)); }
          else if (!multi && !absent(c) && (showLabels || (labelMode !== false && hl && hl.has(c) && !m.errs.size))) {
            const strong = (!hl || hl.has(c)) && (!vital || vital.has(c)), t = lf(c, i, v);
            const a = { fill: strong ? theme.ink : theme.muted, fontSize: SIZES.label, fontWeight: strong ? 600 : 400, textAnchor: 'middle' };
            // Con una línea encima, la cifra va al pie de su barra, donde la línea no pasa.
            if (lines.length && !pareto && !lolli) { if (h >= 24 && measure(t, SIZES.label, 600) + 4 < w && !isDashed(c, i)) put(parts, bxI + w / 2, v >= 0 ? y0 - 8 : y0 + 16, t, { ...a, fill: textOn(colorFor(c, i), theme), inside: true }); }
            // En un pareto la línea parte de la primera barra: su cifra va adentro.
            // (o arriba y a la izquierda del punto, si es más ancha que la barra).
            else if (pareto && j === 0 && measure(t, SIZES.label, 600) + 4 > w) put(parts, bxI + w / 2 + 3, yv - 10, t, { ...a, textAnchor: 'end' });
            else if (pareto && j === 0 && h >= 24 && !isDashed(c, i)) put(parts, bxI + w / 2, yv + 18, t, { ...a, fill: textOn(colorFor(c, i), theme), inside: true });
            else {
              const s = v >= 0 ? -1 : 1;
              const ye = yS(tipOfMark(v, er0)), tw = measure(t, SIZES.label, a.fontWeight);
              let ty = v >= 0 ? ye - 7 - lolliPad : ye + 15 + lolliPad;
              // Una meta o referencia que cruzaría la cifra: la cifra pasa al otro lado.
              for (const ly of marksAt(j, yS).sort((p, q) => (p - q) * s)) if (ly > ty - 13 && ly < ty + 4) ty = v >= 0 ? ly - 5 : ly + 14;
              // La de una columna del borde no se sale del dibujo.
              const tx = Math.max(area.x + tw / 2, Math.min(area.x + area.w - tw / 2, bxI + w / 2));
              if (labelsFit || room(tx - tw / 2 - 2, ty, tw + 4)) put(parts, tx, ty, t, labelsFit ? a : { ...a, ...halo(theme) });
            }
          }
        });
        body.push(g({ 'data-tip': shared }, [hit, ...parts]));
      }
      if (targets && Number.isFinite(targets[j])) body.push(tick(xb.center(c) - Math.min(bw, capW * k) / 2 - 3, xb.center(c) + Math.min(bw, capW * k) / 2 + 3, yS(targets[j]), true));
    });
    // Línea base (en una escala de acuerdo, detrás: no tacha la respuesta neutra)
    body[div ? 'unshift' : 'push'](el('line', { x1: inner.x, x2: inner.x + inner.w, y1: Math.round(y0) + 0.5, y2: Math.round(y0) + 0.5, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    // Categorías
    const dUnit = m.kind === 'date' ? dateUnit(cats.map((c) => parseDate(c))) : null;
    // `full`: el nombre entero, para cuando se muestra uno de cada k (cabe en k pasos).
    if (names) body.push(names.draw((i) => xb.center(cats[i]), inner.y + inner.h + 18 + negPad - names.extra, theme, { color: theme.lede }));
    const items = names ? [] : cats.map((c) => ({ pos: xb.center(c), label: m.nominal ? truncate(c, Math.max(xb.step - 6, 40), 12) : dUnit ? formatDate(parseDate(c), dUnit, locale) : c, full: m.nominal ? c : undefined }));
    // Si la última categoría es la destacada (el año en curso), su rótulo no se ralea.
    body.push(xLabels(items, inner, theme, { y: inner.y + inner.h + 18 + negPad, size: 12, color: theme.lede, every: tickEvery, step: xb.step, steps: calendarSteps(dUnit), keepLast: !!hl && hl.has(cats[cats.length - 1]) }));
    if (runs) body.push(groupBandX(runs, (i) => [xb.center(cats[i]) - xb.step / 2 + 1, xb.center(cats[i]) + xb.step / 2 - 1], inner.y + inner.h + 26 * ctx.textScale + negPad, theme, inner.y));
    // Notas: sobre el trazado, con una guía fina hasta su barra.
    for (const p of pins) {
      const ty = inner.y - (top - pinRows * 16) * ctx.textScale - 4 - p.row * 16 * ctx.textScale, c = cats[p.i];
      const yb = Math.min(yS(0), ...(stack ? segs.get(c).map((s) => yS(s.to)) : values.get(c).map(yS)), ...(m.errs.get(c) || []).filter(Boolean).map((e) => yS(e[1]))) - (showLabels ? 20 + lolliPad : 4 + lolliPad);
      if (yb > ty + 6) body.push(el('line', { x1: p.x, x2: p.x, y1: ty + 4, y2: yb, stroke: p.color || theme.muted, strokeWidth: 1 }));
      over.push(text(p.tx, ty, p.t, { fill: p.color || theme.ink, fontSize: 11.5, fontWeight: 500, textAnchor: 'middle', ...halo(theme) }));
    }
    // Líneas sobre las columnas, en el mismo eje.
    const barTop = (c) => yS(Math.max(0, ...(stack ? segs.get(c).map((s) => s.to) : values.get(c))));
    const cross = refs.map((r) => yS(num(r.y))).filter(Number.isFinite).map((y) => [inner.x, y - 1, inner.x + inner.w, y + 1]);
    for (const l of lines) {
      const color = lineColor(l), pts = l.vals.map((v, j) => (Number.isFinite(v) ? [xb.center(cats[j]), yS(v), v, j] : null));
      const runsOf = []; let cur = null;
      for (const p of pts) { if (!p) { cur = null; continue; } if (!cur) runsOf.push((cur = [])); cur.push(p); }
      const w = theme.marks?.lineWidth ?? 2.25, r = (theme.marks?.pointRadius ?? 4) * (xb.step < 18 ? 0.6 : 1);
      const parts = runsOf.filter((q) => q.length > 1).flatMap((q) => [
        el('path', { d: polyline(q), fill: 'none', stroke: theme.surface, strokeWidth: w + 2.5, strokeOpacity: 0.7, strokeLinejoin: 'round' }),
        el('path', { d: polyline(q), fill: 'none', stroke: color, strokeWidth: w, strokeLinejoin: 'round', strokeLinecap: 'round' }),
      ]);
      // Rótulos: con una sola línea, si caben con aire en su columna (más anchos taparían la barra); en un acumulado, sólo donde cruza la marca.
      const txt = (p) => (l.share ? axisFmt(p[2]) : lfmt(p[2]));
      const wide = Math.max(0, ...pts.filter(Boolean).map((p) => measure(txt(p), 11.5, 600)));
      const every = labelMode === true || (labelMode === 'auto' && lines.length === 1 && !multi && xb.step >= wide + 10 && (l.share || lolli || Math.min(capW, xb.bandwidth) >= wide + 12));
      for (const p of pts) if (p) {
        parts.push(el('circle', { cx: p[0], cy: p[1], r, fill: color, stroke: theme.surface, strokeWidth: 1.5 }));
        if (l.share ? labelMode !== false && p[3] > 0 && p[3] < cats.length - 1 && (every || (vital && p[3] === vital.size - 1)) : every) {
          const tw = measure(txt(p), 11.5, 600), above = [p[0] - tw / 2, p[1] - 21, p[0] + tw / 2, p[1] - 6], under = [p[0] - tw / 2, p[1] + 6, p[0] + tw / 2, p[1] + 21];
          const taken = [...avoid, ...cross], edge = barTop(cats[p[3]]), cuts = !lolli && edge > above[1] && edge < above[3] && edge < p[1],
            low = (cuts || hitsAny(above, taken)) && !hitsAny(under, taken), box = low ? under : above;
          avoid.push([...box, 3]);
          // Sobre una barra, el contorno de las letras no basta: un fondo las separa del relleno.
          if (!lolli && box[3] > edge && box[1] < y0) over.push(el('rect', { x: +(box[0] - 3).toFixed(1), y: +(box[1] + 1).toFixed(1), width: +(tw + 6).toFixed(1), height: 14, rx: 3, fill: theme.surface, pointerEvents: 'none' }));
          over.push(text(p[0], low ? p[1] + 18 : p[1] - 9, txt(p), { fill: readable(color, theme), fontSize: 11.5, fontWeight: 600, textAnchor: 'middle', ...halo(theme), pointerEvents: 'none' }));
        }
      }
      body.push(g({ class: 'pa-m', 'data-series': l.name, pointerEvents: 'none' }, parts));
    }
    if (refs.length && !lines.length) for (const c of cats) if (!stack) values.get(c).forEach((v) => avoid.push([xb(c), Math.min(yS(v), y0), xb(c) + xb.bandwidth, Math.max(yS(v), y0)]));
    body.push(refLinesY(refs, yL, inner, theme, fmt, { avoid }), ...over);
  } else {
    // ── Barras horizontales
    // Una etiqueta más larga que su columna (38% del ancho) va en dos líneas antes de cortarse,
    // si la fila (con un alto dado, puede quedar baja) tiene lugar para ellas.
    // El nombre destacado va en negrita, y es más ancho.
    const capW = Math.min(Math.max(maxCatW, ...cats.filter((c) => hl && hl.has(c)).map((c) => measure(c, labelSize, 600))), area.w * 0.38);
    const lh2 = labelSize * ctx.textScale * 1.2;
    const hasNeg = vmin < 0;
    // Formato vertical (`aspect: "reel"`, "4:5"): una etiqueta larga no se
    // corta a la izquierda; va sobre su barra, con todo el ancho para ella.
    // Igual en una escala de acuerdo angosta (las respuestas necesitan el
    // ancho) y en un teléfono, si el nombre no cabe ni en dos líneas.
    const nameH = Math.round(labelSize * ctx.textScale * 1.55);
    const cutsName = () => !ctx.noCats && !hasNeg && area.w < 480 && (spec.height === undefined || area.h / cats.length >= nameH + 14) && cats.some((c) => wrapBalanced(c, capW + 0.5, labelSize, 400, 2).some((l) => l.endsWith('…')));
    const above = !runs && (div ? area.w < 600 && maxCatW > area.w * 0.25 : (!!(spec._aspect && spec._aspect.vertical) && !hasNeg && maxCatW > area.w * 0.3) || cutsName());
    const labH = above ? nameH : 0;
    const twoLines = !above && !(spec._aspect && spec._aspect.vertical) && maxCatW > capW + 1;
    const step = Math.max(multi && !stack ? Math.min(maxBar, 16) * k + 2 * (k - 1) + 10 : maxBar + 9, 12.5 * ctx.textScale * 1.45, twoLines ? 2 * lh2 + 8 : 0);
    const catW = above || ctx.noCats ? 0 : capW + 12;
    const gW = runs ? groupBandWidth(runs, area.w * 0.22) : 0;
    if (gW) area = { ...area, x: area.x + gW, w: area.w - gW };
    // Sin rótulos de valor, la última marca del eje (p. ej. «100%») va
    // centrada en el borde: se le deja la mitad de su ancho.
    const yStart = area.y; // el ancho no depende del alto: primero x, después cuántas filas de rótulos van arriba
    const lastTickHalf = hideAxis ? 0 : measure(axisFmt(pct ? 1 : vmax), SIZES.axis) / 2 + 2;
    const valueW = showLabels ? valueLabelW + 10 + lolliPad : 8;
    let rightM = Math.max(valueW, lastTickHalf);
    // Notas (`annotations`): después del valor de su barra; la derecha crece lo que pidan, hasta un tercio.
    const pins = notes.filter((a) => a.label && a.i1 === undefined).map((a) => ({ ...a, w: measure(a.label, 11.5, 500) }));
    for (const p of pins) {
      const w0 = area.w - catW - rightM, end = Math.max(0, ...(stack ? sums.get(cats[p.i]) : values.get(cats[p.i])));
      rightM = Math.max(rightM, Math.min(area.w * 0.36, valueW + 14 + p.w - (1 - end / (vmax || 1)) * w0));
    }
    const spanW = Math.max(0, ...spans.map(({ q }) => (q.label ? Math.min(area.w * 0.25, measure(String(q.label), 11)) + 10 : 0)));
    rightM += spanW;
    const inner = { x: area.x + catW, y: 0, w: area.w - catW - rightM - (hasNeg && showLabels ? valueLabelW + 10 : 0), h: 0 };
    if (hasNeg && showLabels) inner.x += valueLabelW + 10;
    // Cuántas marcas caben según el ancho real de sus rótulos (en un teléfono,
    // «7.500.000» no entra cada 50 px): así no hay que ralearlas después.
    const tickW = measure(axisFmt(Math.max(Math.abs(vmin), Math.abs(vmax))), SIZES.axis) + 18;
    const nTicks = Math.max(2, Math.min(Math.round(inner.w / 110), Math.floor(inner.w / tickW)));
    const nd = spec.yDomain ? { min: spec.yDomain[0], max: spec.yDomain[1], step: niceStep(spec.yDomain[1] - spec.yDomain[0], Math.max(2, nTicks)) } : niceDomain(vmin, vmax, nTicks, { integer: allInt });
    const dom = hideAxis && !spec.yDomain ? { min: vmin, max: vmax > vmin ? vmax : 1 } : nd;
    if (spec._domains) spec._domains.y = [dom.min, dom.max];
    // Los rótulos de la base y de las líneas de referencia van sobre las barras,
    // en su propia franja (no encima de la primera).
    const xL = linear(dom.min, dom.max, inner.x, inner.x + inner.w), xS = spec.yDomain ? (v) => xL(Math.max(dom.min, Math.min(dom.max, v))) : xL;
    const caps = refs.map((r) => ({ r, v: num(r.y), x: Math.round(xL(num(r.y))) + 0.5 })).filter((q) => Number.isFinite(q.x) && q.x >= inner.x - 1 && q.x <= inner.x + inner.w + 1);
    for (const q of caps) { q.t = q.r.showValue === false && q.r.label ? String(q.r.label) : q.r.label ? `${q.r.label} · ${fmt(q.v)}` : fmt(q.v); q.w = measure(q.t, 11.5, 500); }
    const capRows = caps.length ? stripRows(caps, area.x, area.x + area.w) : 0;
    const capTop = capRows * 16 * ctx.textScale;
    area = frame.fit(yStart + cats.length * (step + labH) + 30 + capTop, area);
    // Con un alto fijo que no da ni una línea de texto por fila, el dibujo crece: los nombres no se pisan.
    const least = cats.length * (11 * ctx.textScale + labH) + (hideAxis ? 8 : 28) + capTop, h0 = frame.height;
    if (area.h < least) frame.contain(area.y + least);
    if (frame.height > h0) area = { ...area, h: least };
    inner.y = area.y + 4 + capTop;
    inner.h = area.h - (hideAxis ? 8 : 28) - capTop;
    frame.plotArea(inner);
    if (spec._measure) return frame.outline();
    const yb = band(cats, inner.y, inner.y + inner.h, { inner: above ? 0.2 : 0.32, outer: 0.1 });
    // Con `aspect` el alto lo pone el formato: las barras engrosan con su banda
    // (hasta 48 px) en vez de quedar como hilos entre franjas vacías.
    const barH = spec._aspect && !spec.barWidth ? Math.max(maxBar, Math.min(48 * ctx.textScale, (yb.bandwidth - labH) * 0.72)) : maxBar;
    if (!hideAxis) body.push(gridX(xL.ticks(nd.step), xL, inner, theme, axisFmt.tick(nd.step, xL.ticks(nd.step))));
    for (const { q, i0, i1 } of spans) {
      const pad = (yb.step - yb.bandwidth) / 2, py0 = yb(cats[i0]) - pad, py1 = yb(cats[i1]) + yb.bandwidth + pad;
      body.push(g({ class: 'pa-xband' }, [el('rect', { x: area.x, y: +py0.toFixed(2), width: area.w, height: +(py1 - py0).toFixed(2), fill: q.color || theme.tint, opacity: q.color ? 0.18 : 0.7 }),
        q.label ? text(area.x + area.w - 4, py0 + 14, truncate(String(q.label), spanW - 4, 11), { fill: theme.muted, fontSize: 11, textAnchor: 'end' }) : '']));
    }
    const x0 = xS(0);
    cats.forEach((c, j) => {
      const by0 = yb(c);
      // Etiqueta encima: la barra ocupa lo que queda de la banda bajo ella.
      const by = by0 + labH;
      const bh = above ? (multi && !stack ? yb.bandwidth - labH : Math.min(yb.bandwidth - labH, barH + 4)) : yb.bandwidth;
      const vs = values.get(c);
      const parts = [];
      const strong = !hl || hl.has(c);
      parts.push(el('rect', { x: area.x, y: by0 - yb.step * 0.16, width: area.w, height: yb.step, fill: 'transparent' }));
      const catText = above
        ? text(div ? area.x : inner.x, by0 + labH - 6 * ctx.textScale, truncate(c, div ? area.w : inner.w + rightM, labelSize), { fill: strong ? theme.ink : theme.muted, fontSize: labelSize, fontWeight: hl && strong ? 600 : 400, ...halo(theme) })
        : (twoLines && yb.step >= 2 * lh2 + 2 ? wrapBalanced(c, capW + 0.5, labelSize, hl && strong ? 600 : 400, 2) : [truncate(c, capW + 0.5, labelSize, hl && strong ? 600 : 400)]).map((l, li, ls) =>
          text(inner.x - 10 - (hasNeg && showLabels ? valueLabelW + 10 : 0), by + bh / 2 + 4.5 + (li - (ls.length - 1) / 2) * lh2, l, { fill: strong ? theme.ink : theme.muted, fontSize: labelSize, fontWeight: hl && strong ? 600 : 400, textAnchor: 'end' })).join('');
      if (cats.indexOf(c) % tickEvery === 0 && (above || !ctx.noCats)) parts.push(linkWrap(hrefOf(c), catText));
      if (stack) {
        const h = Math.min(barH, bh);
        const y0b = by + (bh - h) / 2;
        const sg = segs.get(c);
        sg.forEach((s, i) => {
          if (!s.vv) return;
          const xa = xS(s.from), xb2 = xS(s.to);
          let left = Math.min(xa, xb2), w = Math.abs(xb2 - xa);
          if (s.gap) { if (s.side > 0) left += SG; w -= SG; }
          const d = barPath(left, y0b, Math.max(0, w), h, s.side > 0 ? 'right' : 'left', s.outer ? RAD : 0);
          const lab = segLabel(s, i);
          const fits = lab && measure(lab, 11, 600) + (div ? 4 : 8) < w;
          parts.push(g({ class: 'pa-m', 'data-tip': TT(key(c, i), c, `${seriesKeys[i]}: ${vf(c, i, pct ? s.vv : s.v)}`, dl(c, i)) }, [
            el('path', { d, ...paint(c, i) }),
            fits ? (div ? segText(left + w / 2, y0b + h / 2 + 4, lab, c, i, 'middle') : segText(left + 6, y0b + h / 2 + 4, lab, c, i)) : '',
          ]));
        });
        if (showLabels && (div ? sg.some((s) => s.vv) : !pct)) {
          const [pos, neg] = sums.get(c), yy = by + bh / 2 + 4.5;
          const a = { fill: strong ? theme.ink : theme.muted, fontSize: SIZES.label, fontWeight: 600 };
          const x1 = xS(Math.max(0, ...sg.map((s) => s.to))) + 7, x0 = xS(Math.min(0, ...sg.map((s) => s.from), ...sg.map((s) => s.to))) - 7;
          if (div || (pos > 0 && neg < 0)) { put(parts, x1, yy, lfmt(pos), a); put(parts, x0, yy, lfmt(neg), { ...a, textAnchor: 'end' }); }
          else if (neg < 0) put(parts, x0, yy, lfmt(neg), { ...a, textAnchor: 'end' });
          else put(parts, x1, yy, isBlank(c) ? missingLabel : lfmt(m.total(c)), a);
        }
        body.push(g({ 'data-tip': TT(key(c), c, ...sg.map((s, i) => `${seriesKeys[i]}: ${vf(c, i, pct ? s.vv : s.v)}` + (isDashed(c, i) ? ` (${dashedLabel})` : '')), ...extraTip(j)) }, parts));
        if (targets && Number.isFinite(targets[j])) body.push(tick(y0b - 4, y0b + h + 4, xS(targets[j]), false));
      } else {
        const h = Math.min(multi ? Math.max(16, barH / k) : barH, (bh - 2 * (k - 1)) / k);
        const groupH = h * k + 2 * (k - 1);
        const y0b = by + (bh - groupH) / 2;
        vs.forEach((v, i) => {
          const yy = y0b + i * (h + 2);
          const xv = xS(v);
          const er = m.errs.get(c)?.[i];
          const erTxt = er ? ` (${m.errName}: ${fmt(er[0])}–${fmt(er[1])})` : '';
          if (spec.missingMark && m.isMissing(c, i) && (multi || !showLabels)) parts.push(text(x0 + 5, yy + h / 2 + 4, String(spec.missingMark), { fill: theme.muted, fontSize: 10.5 }));
          parts.push(g({ class: 'pa-m', 'data-tip': TT(key(c, i), c, (multi ? `${seriesKeys[i]}: ` : '') + vf(c, i, v) + erTxt + (multi || er ? '' : rankOf(c)), ...extraTip(j), dl(c, i)) }, [mark(Math.min(xv, x0), yy, Math.abs(xv - x0), h, v >= 0 ? 'right' : 'left', c, i), errBar(er, (e) => [xS(e), yy + h / 2], false, theme)]));
          if (showLabels && !(multi && m.isMissing(c, i))) {
            const t = lf(c, i, v), s = v >= 0 ? 1 : -1, size = multi ? 11 : SIZES.label;
            const tw = measure(t, size, 600);
            let tx = xS(tipOfMark(v, er)) + s * (7 + lolliPad);
            for (const lx of marksAt(j, xS).sort((p, q) => (p - q) * s)) if (Math.abs(lx - tx - (s * tw) / 2) < tw / 2 + 5) tx = lx + s * 7;
            if (!multi || h >= 9 * ctx.textScale) put(parts, tx, yy + h / 2 + (multi ? 4 : 4.5), t, { fill: strong && colorFor(c, i) !== theme.dim ? theme.ink : theme.muted, fontSize: size, fontWeight: strong ? 600 : 400, textAnchor: v >= 0 ? 'start' : 'end' });
          }
        });
        body.push(g({}, parts));
        if (targets && Number.isFinite(targets[j])) body.push(tick(y0b - 4, y0b + groupH + 4, xS(targets[j]), false));
      }
      for (const p of pins) if (p.i === j) {
        const px = xS(Math.max(0, ...(stack ? segs.get(c).map((q) => q.to) : values.get(c)))) + valueW + (showLabels ? 6 : 2), room = area.x + area.w - px;
        const ls = wrapBalanced(p.label, room, 11.5, 500, yb.step >= 30 * ctx.textScale ? 2 : 1);
        const node = ls.map((l, li) => text(px, by + bh / 2 + 4 + (li - (ls.length - 1) / 2) * 14 * ctx.textScale, l, { fill: p.color || theme.lede, fontSize: 11.5, fontWeight: 500, ...halo(theme) })).join('');
        over.push(ls.some((l) => l.endsWith('…')) ? g({ 'data-tip': String(p.label) }, node) : node);
      }
    });
    body[div ? 'unshift' : 'push'](el('line', { x1: Math.round(x0) + 0.5, x2: Math.round(x0) + 0.5, y1: inner.y, y2: inner.y + inner.h, stroke: theme.baseline ?? theme.axis, strokeWidth: theme.axisStyle?.width ?? 1 }));
    if (runs) body.push(groupBandY(runs, (i) => [yb.center(cats[i]) - yb.step / 2 + 1, yb.center(cats[i]) + yb.step / 2 - 1], area.x - gW, gW, theme, inner.x + inner.w));
    if (caps.length) {
      const S = ctx.textScale, yOf = (q) => inner.y - 5 - q.row * 16 * S;
      body.push(g({ class: 'pa-refs' }, [
        ...caps.map((q) => el('line', { x1: q.x, x2: q.x, y1: yOf(q) + 3, y2: inner.y + inner.h, stroke: q.r.color || theme.ink, strokeWidth: 1.25, opacity: 0.7 })),
        // Una línea de la segunda fila pasa entre los rótulos de la primera: el fondo la corta.
        ...(capRows > 1 ? caps.map((q) => el('rect', { x: q.tx - q.w / 2 - 3, y: yOf(q) - 11 * S, width: q.w + 6, height: 14 * S, fill: theme.surface })) : []),
        ...caps.map((q) => text(+q.tx.toFixed(1), yOf(q), q.t, { fill: theme.ink, fontSize: 11.5, fontWeight: 500, textAnchor: 'middle' })),
      ]));
    }
    body.push(...over);
  }

  const desc = pareto ? describePareto(m, lines[0].vals, grand, cut ?? 0.8, fmt, locale) : div ? describeDiverging(m, sums, lfmt, locale) : pct ? describeShares(m, locale)
    : describeBar(spec, m, fmt, locale, { stack, lolli, base: B !== null });
  const also = pareto ? [] : [...lines.map((l) => l.name), ...(targets ? [nameOf(targetF)] : [])];
  const dashedOnes = anyDashed ? cats.filter((c) => seriesKeys.some((_, i) => isDashed(c, i))) : [];
  return frame.finish(body, { desc: desc + (also.length ? say(locale, [' Se compara con {0}.', ' Compared with {0}.', ' Comparado com {0}.', ' Comparé à {0}.', ' Verglichen mit {0}.'], also.join(', ')) : '')
    + (pareto ? '' : refsText(refs0.map((r) => ({ ...r, y: r.value ?? r.y })), B === null ? fmt : (v) => fmt(v - B), locale))
    + (dashedOnes.length < cats.length ? dashedText(dashedLabel, dashedOnes.map(xNamer(m, locale)), locale) : ''), type: 'bar', defs: H.defs() });
}

/** Barra de error fina con remates cortos (seaborn). */
function errBar(e, P, vertical, theme) {
  if (!e) return '';
  const [ax, ay] = P(e[0]), [bx, by] = P(e[1]);
  const c = 5;
  const d = vertical
    ? pd`M${ax},${ay}V${by}M${ax - c},${ay}H${ax + c}M${bx - c},${by}H${bx + c}`
    : pd`M${ax},${ay}H${bx}M${ax},${ay - c}V${ay + c}M${bx},${by - c}V${by + c}`;
  // Con un borde del fondo: la mitad que cae sobre la barra se lee igual que la otra.
  return el('path', { d, stroke: theme.surface, strokeWidth: 4, fill: 'none', strokeLinecap: 'round' }) + el('path', { d, stroke: theme.ink, strokeWidth: 1.5, fill: 'none', strokeLinecap: 'round' });
}

// 100 % apilado: cada barra suma 100 %, así que "mayor" y "menor" por total no
// dicen nada. Se describe la parte más grande en promedio: dónde pesa más y menos.
function describeShares(m, locale = 'es') {
  const shares = m.cats.map((c) => {
    const v = m.values.get(c) || [];
    const t = v.reduce((a, x) => a + Math.abs(+x || 0), 0);
    return [c, v.map((x) => (t > 0 ? (+x || 0) / t : 0))];
  });
  if (!shares.length) return '';
  const avg = m.seriesKeys.map((_, i) => shares.reduce((a, [, s]) => a + s[i], 0) / shares.length);
  const k = avg.indexOf(Math.max(...avg));
  const by = [...shares].sort((a, b) => b[1][k] - a[1][k]);
  const P = (v) => pct(v * 100, locale);
  const name = m.seriesKeys[k];
  const [hiC, hiS] = by[0];
  const [loC, loS] = by[by.length - 1];
  const nm = xNamer(m, locale);
  return say(locale, [
    'Gráfico de barras 100% apiladas de {0} en {1 categoría|categorías}. {2} es la mayor parte en promedio; pesa más en {3} ({4}) y menos en {5} ({6}).',
    '100% stacked bar chart of {0} across {1 category|categories}. {2} is the largest share on average; highest in {3} ({4}), lowest in {5} ({6}).',
    'Gráfico de barras 100% empilhadas de {0} em {1 categoria|categorias}. {2} é a maior parte em média; pesa mais em {3} ({4}) e menos em {5} ({6}).',
    'Barres empilées à 100% : {0}, {1 catégorie|catégories}. {2} est la plus grande part en moyenne ; maximum : {3} ({4}), minimum : {5} ({6}).',
    'Gestapeltes 100%-Balkendiagramm: {0}, {1 Kategorie|Kategorien}. {2} hat im Schnitt den größten Anteil; am höchsten bei {3} ({4}), am niedrigsten bei {5} ({6}).',
  ], listText(m.seriesKeys, 8, locale), m.cats.length, name, nm(hiC), P(hiS[k]), nm(loC), P(loS[k]));
}

/** Cómo se dice una categoría: las fechas, como en el eje («ene 2024»), no como vienen («2024-01-01»). */
function xNamer(m, locale) {
  if (m.kind !== 'date') return (c) => c;
  const u = dateUnit(m.cats.map((c) => parseDate(c)));
  return (c) => (Number.isFinite(parseDate(c)) ? formatDate(parseDate(c), u, locale) : c);
}

function describePareto(m, cum, grand, cut, fmt, locale) {
  // Todas suman 100%: no dice nada; van todas menos la menor.
  const at = cum.findIndex((v) => v / grand >= cut - 1e-9) + 1, n = at === cum.length && at > 1 ? at - 1 : at;
  return say(locale, [
    'Gráfico de Pareto en {0 categoría|categorías}: {1 categoría mayor suma|categorías mayores suman} {2} de {3}. Mayor: {4} con {5}.',
    'Pareto chart across {0 category|categories}: the top {1 adds|add} up to {2} of {3}. Highest: {4} with {5}.',
    'Gráfico de Pareto em {0 categoria|categorias}: {1 categoria soma|categorias somam} {2} de {3}. Maior: {4} com {5}.',
    'Diagramme de Pareto, {0 catégorie|catégories} : {1 catégorie fait|catégories font} {2} de {3}. Maximum : {4}, {5}.',
    'Pareto-Diagramm, {0 Kategorie|Kategorien}: {1 Kategorie ergibt|Kategorien ergeben} {2} von {3}. Höchster Wert: {4} mit {5}.',
  ], m.cats.length, n, pct((cum[n - 1] / grand) * 100, locale), fmt(grand), m.cats[0], fmt(m.total(m.cats[0])));
}

function describeDiverging(m, sums, f, locale) {
  const by = [...m.cats].sort((a, b) => sums.get(b)[0] - sums.get(a)[0]), hi = by[0], lo = by[by.length - 1], K = m.seriesKeys, h = K.length >> 1;
  if (!by.length) return '';
  return say(locale, [
    'Barras divergentes de respuestas en {0 categoría|categorías}: a la izquierda {1}; a la derecha {2}. Más a la derecha: {3} ({4}); menos: {5} ({6}).',
    'Diverging stacked bars of answers across {0 category|categories}: {1} on the left; {2} on the right. Highest right side: {3} ({4}); lowest: {5} ({6}).',
    'Barras divergentes de respostas em {0 categoria|categorias}: à esquerda {1}; à direita {2}. Mais à direita: {3} ({4}); menos: {5} ({6}).',
    'Barres divergentes de réponses, {0 catégorie|catégories} : à gauche {1} ; à droite {2}. Le plus à droite : {3} ({4}) ; le moins : {5} ({6}).',
    'Divergierende Balken der Antworten, {0 Kategorie|Kategorien}: links {1}; rechts {2}. Am weitesten rechts: {3} ({4}); am wenigsten: {5} ({6}).',
  ], by.length, K.slice(0, h).join(' + '), K.slice(-h).join(' + '), hi, f(sums.get(hi)[0]), lo, f(sums.get(lo)[0]));
}

function describeBar(spec, m, fmt, locale = 'es', { stack = false, lolli = false, base = false } = {}) {
  if (!m.cats.length) return '';
  const K = m.seriesKeys, multi = !!m.series && K.length > 1, grouped = multi && !stack, nm = xNamer(m, locale);
  // «Otros» no compite: es una suma de categorías, no una de ellas. Una categoría sin dato tampoco vale cero.
  // En una grilla con eje común, las categorías de otros paneles no son de éste.
  const has = (c) => K.some((_, i) => !m.isMissing(c, i)), here = m.cats.every(has) ? null : new Set(m.data.map((r) => String(r[m.x])));
  const cats = m.cats.filter((c) => !(m.folded && c === m.otherName) && (!here || has(c) || here.has(c)));
  if (!cats.length) return '';
  const pairs = grouped ? cats.flatMap((c) => K.flatMap((k, i) => (m.isMissing(c, i) ? [] : [[`${nm(c)} · ${k}`, m.values.get(c)[i]]]))) : cats.filter(has).map((c) => [nm(c), m.total(c)]);
  const time = m.kind === 'date' || m.kind === 'year', n = cats.length, cut = m.folded || m.hidden || 0;
  const label = fieldName(spec.yLabel, m.y === '__value' ? '' : m.y, locale) || (m.y ? T(locale, 'valor', 'value') : T(locale, 'número de filas', 'number of rows'));
  const kind = stack ? 1 : grouped ? 2 : lolli ? 3 : 0;
  const name = say(locale, [
    ['Gráfico de barras', 'Gráfico de barras apiladas', 'Gráfico de barras agrupadas', 'Gráfico de paletas'][kind], ['Bar chart', 'Stacked bar chart', 'Grouped bar chart', 'Lollipop chart'][kind],
    ['Gráfico de barras', 'Gráfico de barras empilhadas', 'Gráfico de barras agrupadas', 'Gráfico de pirulito'][kind], ['Diagramme en barres', 'Barres empilées', 'Barres groupées', 'Diagramme en sucettes'][kind],
    ['Balkendiagramm', 'Gestapeltes Balkendiagramm', 'Gruppiertes Balkendiagramm', 'Lollipop-Diagramm'][kind]]);
  const head = say(locale, time && n > 1
    ? ['{0} de {1}{2}, {3 periodo|periodos} de {4} a {5}.', '{0} of {1}{2} across {3 period|periods}, {4} to {5}.', '{0} de {1}{2}, {3 período|períodos} de {4} a {5}.', '{0} : {1}{2}, {3 période|périodes}, de {4} à {5}.', '{0}: {1}{2}, {3 Zeitraum|Zeiträume}, {4} bis {5}.']
    : ['{0} de {1}{2} en {3 categoría|categorías}.', '{0} of {1}{2} across {3 category|categories}.', '{0} de {1}{2} em {3 categoria|categorias}.', '{0} : {1}{2}, {3 catégorie|catégories}.', '{0}: {1}{2}, {3 Kategorie|Kategorien}.'],
  name, label, multi ? ` (${listText(K, 6, locale)})` : '', n, nm(cats[0]), nm(cats[n - 1]));
  // La participación sólo si las partes suman un todo que se lee: no en el tiempo ni entre barras agrupadas.
  const all = m.cats.map((c) => m.total(c)), sum = all.reduce((a, v) => a + v, 0);
  const share = !grouped && !time && !base && sum > 0 && m.additive && all.length > 1 && all.every((v) => v >= 0) && fmt.type !== 'percent' ? (v) => pct((v / sum) * 100, locale) : null;
  const hl = [].concat(spec.highlight ?? []).map(String).filter((h) => !grouped && cats.includes(h) && has(h) && pairs.length > 1);
  const empty = cats.filter((c) => !has(c));
  return head + extremesText(pairs, fmt, locale, { lowest: !cut, share })
    + (hl.length && hl.length <= 3 ? say(locale, [' Destacado: {0}.', ' Highlighted: {0}.', ' Destaque: {0}.', ' En évidence : {0}.', ' Hervorgehoben: {0}.'], hl.map((h) => `${nm(h)} (${fmt(m.total(h))})`).join(', ')) : '')
    + (cut ? say(locale, m.folded
      ? [' {1} suma {0 categoría menor|categorías menores}.', ' {1} combines {0 smaller category|smaller categories}.', ' {1} soma {0 categoria menor|categorias menores}.', ' {1} regroupe {0 catégorie plus petite|catégories plus petites}.', ' {1} fasst {0 kleinere Kategorie|kleinere Kategorien} zusammen.']
      : [' No se {0|muestra|muestran} {0 categoría menor|categorías menores}.', ' {0 smaller category is|smaller categories are} not shown.', ' {0 categoria menor não aparece|categorias menores não aparecem}.', ' {0 catégorie plus petite n’est pas affichée|catégories plus petites ne sont pas affichées}.', ' {0 kleinere Kategorie fehlt|kleinere Kategorien fehlen}.'], cut, m.otherName) : '')
    + (empty.length ? say(locale, [' Sin dato: {0}.', ' No data: {0}.', ' Sem dados: {0}.', ' Sans données : {0}.', ' Keine Daten: {0}.'], listText(empty.map(nm), 5, locale)) : '');
}
