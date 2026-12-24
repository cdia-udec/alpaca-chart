// Pirámide de población: barras horizontales espalda con espalda desde un eje
// central, con los tramos de edad en la columna del medio (sin ejes repetidos).
// Opcional: comparación con otro periodo como contorno escalonado.
import { tipper } from '../tooltip.js';
import { sum } from '../stats.js';
import { el, g, text, barPath } from '../svg.js';
import { measure, truncate } from '../text.js';
import { makeFormat, shareFmt } from '../format.js';
import { niceStep, linear } from '../scale.js';
import { colorMap, readable, halo } from '../theme.js';
import { ensureData, requireField, num, uniq, fieldsOf, fieldKind, PlotError, seriesField } from '../data.js';
import { createFrame, chartId } from '../frame.js';
import { esEn as T, say } from '../i18n.js';
import { hatcher, dashedAttrs } from '../dashed.js';
import { viewSelectorOf, viewCSS, checkViews } from '../viewcss.js';

const lead = (s) => { const m = /^\s*(\d+)/.exec(String(s)); return m ? +m[1] : NaN; };

/** Los campos de edad, lado (sexo) y valor: los dados o los que se adivinan; `skip` no puede ser el valor. */
function pyramidFields(s, data, skip = []) {
  const fields = fieldsOf(data);
  const cats = fields.filter((f) => fieldKind(data, f) !== 'number' || /edad|age|grupo|tramo/i.test(f));
  const nums = fields.filter((f) => fieldKind(data, f) === 'number');
  const ageF = s.age ?? s.y ?? cats.find((f) => /edad|age|tramo|grupo/i.test(f)) ?? cats[0];
  const sideF = s.sex ?? seriesField(s) ?? cats.find((f) => f !== ageF && /sexo|sex|gender|género|genero/i.test(f)) ?? cats.find((f) => f !== ageF);
  const valF = s.value ?? s.x ?? nums.find((f) => f !== ageF && f !== sideF && !skip.includes(f));
  if (!sideF) throw new PlotError(T(s.locale, 'La pirámide necesita un campo con el sexo (`sex`).', 'The pyramid needs a field with the sex (`sex`).'), T(s.locale, 'Una fila por tramo de edad y sexo: [{ edad: "0–4", sexo: "Hombres", poblacion: 510 }, …].', 'One row per age band and sex: [{ age: "0–4", sex: "Men", population: 510 }, …].'));
  requireField(data, ageF, 'age');
  requireField(data, sideF, 'series');
  requireField(data, valF, 'value');
  return { fields, ageF, sideF, valF };
}

/** Una pirámide compara exactamente dos lados. */
function twoSides(sides, sideF, locale) {
  if (sides.length !== 2) throw new PlotError(T(locale, `La pirámide necesita exactamente 2 grupos en "${sideF}" (hay ${sides.length}).`, `A population pyramid needs exactly 2 groups in "${sideF}" (found ${sides.length}).`), T(locale, 'Filtra los datos a dos grupos, por ejemplo hombres y mujeres.', 'Filter the data to two groups, e.g. men and women.'));
}

export function pyramid(spec, theme) {
  // Vistas (varios censos en un SVG) o tramos irregulares por año de edad: otro camino.
  if ((spec.views !== undefined && spec.views !== null) || spec.perYear === true) return pyramidLayers(spec, theme);
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const { fields, ageF, sideF, valF } = pyramidFields(spec, data);

  // Comparación: otra tabla (compareData) o un valor de un campo (compare + compareField).
  // Con `time` el núcleo ya filtró los datos y entrega el periodo de comparación en _prev.
  let rows = data, cmpRows = spec.compareData ? ensureData({ data: spec.compareData }) : spec._prev && spec.compare !== undefined && spec.compare !== false ? spec._prev.data : null;
  const cmpField = spec.compareField ?? spec.time;
  if (!cmpRows && spec.compare !== undefined && cmpField && fields.includes(cmpField)) {
    cmpRows = data.filter((r) => String(r[cmpField]) === String(spec.compare));
    rows = data.filter((r) => String(r[cmpField]) !== String(spec.compare));
    const periods = uniq(rows.map((r) => String(r[cmpField])));
    if (periods.length > 1) { const last = spec.current ?? periods.sort().at(-1); rows = rows.filter((r) => String(r[cmpField]) === String(last)); }
  }

  const sides = spec.sides ?? uniq(rows.map((r) => String(r[sideF])));
  twoSides(sides, sideF, locale);
  if (spec.sides) { const on = new Set(sides.map(String)), keep = (r) => on.has(String(r[sideF])); rows = rows.filter(keep); if (cmpRows) cmpRows = cmpRows.filter(keep); }
  let ages = uniq([...rows, ...(cmpRows || [])].map((r) => String(r[ageF])));
  // Lint pregunta (`_ageGap`) qué tramos están en un solo periodo: su barra y su contorno quedan en filas distintas.
  if (spec._ageGap && cmpRows) { const [a, b] = [rows, cmpRows].map((rs) => new Set(rs.map((r) => String(r[ageF])))); spec._ageGap.push(...ages.filter((k) => a.has(k) !== b.has(k) && !parseAge(k)?.unknown)); }
  // «Menos de 5», «80 y más»: el comienzo del tramo; la edad ignorada, al final.
  const from = new Map(ages.map((a) => { const p = parseAge(a); return [a, !p ? lead(a) : p.unknown ? Infinity : p.lo]; }));
  if (ages.every((a) => !Number.isNaN(from.get(a)))) ages.sort((a, b) => (from.get(a) === from.get(b) ? 0 : from.get(a) - from.get(b)));
  if (spec.ageOrder) ages = spec.ageOrder.map(String);
  const top = [...ages].reverse(); // los mayores arriba

  const sumBy = (rs) => {
    const m = new Map();
    for (const r of rs) {
      const k = String(r[ageF]) + '\u0000' + String(r[sideF]);
      const v = num(r[valF]);
      if (Number.isFinite(v)) m.set(k, (m.get(k) || 0) + Math.abs(v));
    }
    return m;
  };
  const cur = sumBy(rows), cmp = cmpRows ? sumBy(cmpRows) : null;
  const total = sum([...cur.values()]) || 1;
  const cmpTotal = cmp ? sum([...cmp.values()]) || 1 : 1;
  const pct = spec.percent === true || spec.format === 'percent' || spec.format?.type === 'percent';
  const val = (m, a, s, tot) => { const v = m.get(a + '\u0000' + s) || 0; return pct ? v / tot : v; };
  const V = (a, s) => val(cur, a, s, total);
  const has = (m, a, s) => m.has(a + '\u0000' + s); // un tramo sin dato no es un 0
  const C = (a, s) => (cmp && has(cmp, a, s) ? val(cmp, a, s, cmpTotal) : NaN);

  const allV = ages.flatMap((a) => sides.flatMap((s) => [V(a, s), C(a, s)])).filter(Number.isFinite);
  const vmax = Math.max(...allV, 1e-9);
  // Facet: el largo de las barras se comparte entre paneles (facet lee `_domains.x` y devuelve `xDomain`).
  if (spec._domains) { spec._domains.x = [0, vmax]; spec._domains.share = { sides }; spec._domains.xBand = 10; } // el mismo lado (y color) en todos los paneles
  // Una función de formato manda también en porcentajes (recibe la fracción, 0–1).
  const fmt = pct && typeof spec.format !== 'function' ? makeFormat({ type: 'percent', scale: 100, decimals: spec.format?.decimals }, locale) : makeFormat(spec.format, locale, allV);
  const TT = tipper(spec, rows, locale);
  const shareOf = shareFmt(locale);
  const share = (v) => shareOf(v, total);

  const cmap = colorMap(sides, theme, spec.colors);
  const colorOf = (s) => cmap.get(s);
  const cmpLabel = spec.compareLabel ?? spec._prev?.label ?? (spec.compare !== undefined ? String(spec.compare) : T(locale, 'Comparación', 'Comparison'));
  const legend = cmp ? [{ label: cmpLabel, color: theme.ink, shape: 'line' }] : [];

  const frame = createFrame(spec, theme, { height: 420 });
  let area = frame.layout(legend);
  const n = ages.length;
  const headerH = 24, axisH = 24;
  const step = spec.barHeight ? spec.barHeight + 2 : Math.max(14, Math.min(26, frame.width < 480 ? 17 : 21), Math.min(44, 300 / n)); // pocos tramos: filas más altas
  area = frame.fit(area.y + headerH + n * step + axisH, area);
  if (spec._measure) return frame.outline();
  const ageSize = theme.type?.axis ?? 11.5;
  // Etiquetas de edad larguísimas se recortan para que las barras no queden con ancho negativo.
  const centerMax = Math.max(40, area.w * 0.4);
  const centerW = Math.min(Math.max(...ages.map((a) => measure(a, ageSize, 500))) + 18, centerMax);
  const labelsOn = spec.labels === true;
  const sample = fmt(vmax);
  const endPad = labelsOn ? measure(sample, 11, 600) + 8 : 4;
  const halfW = (area.w - centerW) / 2;
  const cx0 = area.x + halfW, cx1 = cx0 + centerW; // bordes de la columna central
  const plotTop = area.y + headerH;
  const plotH = area.h - headerH - axisH;
  const st = plotH / n;
  const bh = Math.max(4, Math.min(spec.barHeight ?? 36, st - 2));
  // Escala ajustada al dato (sin aire vacío), marcas "bonitas" dentro de ella.
  const nd = { step: niceStep(vmax, Math.max(2, Math.round((halfW - endPad) / 55))) };
  const dmax = spec.xDomain ? spec.xDomain[1] : vmax * 1.02;
  const len = linear(0, dmax, 0, halfW - endPad);
  const yOf = (i) => plotTop + i * st + (st - bh) / 2;

  const body = [];
  // Grilla vertical simétrica y marcas absolutas abajo.
  const tf = fmt.tick(nd.step);
  const tsize = theme.type?.axis ?? 11.5;
  const ticks = len.ticks(nd.step).filter((t) => t <= dmax + 1e-9 && len(t) + measure(tf(t), tsize) / 2 <= halfW + 2);
  body.push(g({ class: 'pa-grid' }, mirrorGrid(ticks, len, cx0, cx1, plotTop, plotH, tf, tsize, theme)));

  // Encabezados: nombre de cada lado en su color (legible) y su participación.
  const sideTot = (s) => ages.reduce((a, ag) => a + (cur.get(ag + '\u0000' + s) || 0), 0);
  body.push(...sideHeaders(sides, (s) => readable(colorOf(s), theme), (s) => share(sideTot(s)), cx0, cx1, area.y + 14, halfW, theme));

  // Barras
  top.forEach((a, i) => {
    const y = yOf(i);
    // Etiqueta de edad en la columna central.
    body.push(text((cx0 + cx1) / 2, y + bh / 2 + ageSize * 0.36, truncate(a, centerW - 12, ageSize, 500), { fill: theme.lede, fontSize: ageSize, fontWeight: 500, textAnchor: 'middle' }));
    sides.forEach((s, k) => {
      const v = V(a, s);
      const w = len(Math.min(v, dmax));
      const c = colorOf(s);
      const x = k === 0 ? cx0 - w : cx1;
      const d = barPath(x, y, w, bh, k === 0 ? 'left' : 'right', Math.min(3.5, bh / 2));
      const cv = C(a, s);
      const lines = [`${a} · ${s}`, !has(cur, a, s) ? T(locale, 'sin dato', 'no data') : fmt(v) + (pct ? '' : ` · ${share(v)}`)];
      if (Number.isFinite(cv)) lines.push(`${cmpLabel}: ${fmt(cv)}`);
      const parts = [el('rect', { x: k === 0 ? area.x : cx1, y: plotTop + i * st, width: halfW, height: st, fill: 'transparent' })];
      if (d) parts.push(el('path', { d, fill: c }));
      if (labelsOn && v > 0) {
        const lab = fmt(v);
        parts.push(text(k === 0 ? x - 5 : x + w + 5, y + bh / 2 + 4, lab, { fill: theme.lede, fontSize: 11, fontWeight: 500, textAnchor: k === 0 ? 'end' : 'start' }));
      }
      body.push(g({ class: 'pa-m', 'data-tip': TT({ [ageF]: a, [sideF]: s }, ...lines) }, parts));
    });
  });

  // Comparación: contorno escalonado por lado.
  if (cmp) {
    sides.forEach((s, k) => {
      let d = '', last = null;
      const c0 = (k === 0 ? cx0 : cx1).toFixed(1);
      top.forEach((a, i) => {
        const cv = C(a, s);
        if (!Number.isFinite(cv)) return;
        const x = k === 0 ? cx0 - len(Math.min(cv, dmax)) : cx1 + len(Math.min(cv, dmax));
        const y0 = plotTop + i * st, y1 = y0 + st;
        if (last === null) d = `M${c0},${y0.toFixed(1)}`;
        else if (y0 - last > 0.5) d += `L${c0},${last.toFixed(1)}M${c0},${y0.toFixed(1)}`;
        d += `L${x.toFixed(1)},${y0.toFixed(1)}L${x.toFixed(1)},${y1.toFixed(1)}`;
        last = y1;
      });
      if (d) {
        d += `L${c0},${last.toFixed(1)}`;
        body.push(el('path', { d, fill: 'none', stroke: theme.ink, strokeWidth: 1.5, strokeLinejoin: 'round', opacity: 0.85, class: 'pa-compare' }));
      }
    });
  }

  // Descripción
  let big = null;
  for (const a of ages) for (const s of sides) { const v = cur.get(a + '\u0000' + s) || 0; if (!big || v > big[2]) big = [a, s, v]; }
  const desc = say(locale, ['Pirámide de población. {0}.', 'Population pyramid. {0}.', 'Pirâmide populacional. {0}.', 'Pyramide des âges. {0}.', 'Bevölkerungspyramide. {0}.'], sides.map((s) => `${s} ${share(sideTot(s))}`).join(', '))
    + (big ? say(locale, [' Grupo más numeroso: {0} ({1}), {2}.', ' Largest group: {0} ({1}), {2}.', ' Grupo mais numeroso: {0} ({1}), {2}.', ' Groupe le plus nombreux : {0} ({1}), {2}.', ' Größte Gruppe: {0} ({1}), {2}.'], big[0], big[1], fmt(pct ? big[2] / total : big[2])) : '');
  return frame.finish(body, { desc, type: 'pyramid' });
}

// ── Vistas y tramos irregulares ────────────────────────────────────────────
//
// Los censos antiguos agrupan la edad de otro modo (quinquenios, decenios,
// 0-6 y 7-14…). Con `perYear: true` el eje vertical es la edad en años: cada
// barra mide de alto lo que mide su tramo y de largo su valor dividido por los
// años que cubre (personas, o % de la población, por año de edad), así dos
// tramos de distinto ancho se comparan y otro censo se superpone como
// contorno. Un tramo abierto («80 y más») no tiene tope: se dibuja rayado hasta
// `ageMax` y se rotula; la edad ignorada no se reparte entre los tramos: va
// aparte, bajo la pirámide.
//
// `views: [{ id, label, data, compareData, … }]` pone varias pirámides en un
// SVG con un mismo marco y una misma escala; cada una dibuja sus barras en su
// grupo `.pv<i>` y un <style> interno muestra la que diga `data-view` en la
// raíz o `viewSelector` (un radio :checked). El contorno de `compareData` en
// el spec es uno solo, encima de todas; el de una vista, sólo en la suya.

const UNKNOWN_AGE = /ignor|sin dato|no sabe|no declar|no respond|desconoc|unknown|not stated|no data|n\/a/i;

const NUM = '(\\d+(?:[.,]\\d+)?)';
const UNIT = '(meses|mes|months?|años?|anos?|years?)';
const isMonth = (u) => !!u && /^m/.test(u);
const yrs = (n, u) => { const x = +String(n).replace(',', '.'); return isMonth(u) ? x / 12 : x; };
const unitOf = (u) => (isMonth(u) ? 1 / 12 : 1);
const RE_UNDER = new RegExp(`^(?:menos de|menores de|under|less than|<)\\s*${NUM}\\s*${UNIT}?`);
const RE_UPTO = new RegExp(`^(?:hasta|up to)\\s*${NUM}\\s*${UNIT}?`);
const RE_OPEN = new RegExp(`^${NUM}\\s*${UNIT}?\\s*(?:\\+|y m[aá]s|o m[aá]s|(?:en )?adelante|and over|and older|or more|or older)`);
const RE_RANGE = new RegExp(`^${NUM}\\s*${UNIT}?\\s*(?:-|–|—|a|al|to|hasta)\\s*${NUM}\\s*${UNIT}?`);
const RE_ONE = new RegExp(`^${NUM}\\s*${UNIT}?$`);

/**
 * El tramo de un rótulo: { lo, hi } en años (hi exclusivo), { lo, open } o
 * { unknown }; null si no se lee. Lee meses («de 1 a 3 meses» = 1/12 a 3/12).
 * Por defecto el fin impreso es una edad cumplida incluida («0-4» cubre hasta
 * los 5); con `{ touching: true }` es el comienzo del tramo siguiente, como en
 * los libros que imprimen «de 7 a 15», «de 15 a 25» (7-15 cubre de 7 a 15).
 */
export function parseAge(label, opts = {}) {
  const ex = opts.touching === true;
  let s = String(label ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s || UNKNOWN_AGE.test(s)) return { unknown: true };
  s = s.replace(/^(?:de|desde|from)\s+(?=\d)/, '');
  let m;
  if ((m = RE_UNDER.exec(s))) return { lo: 0, hi: yrs(m[1], m[2]) };
  if ((m = RE_UPTO.exec(s))) return { lo: 0, hi: yrs(m[1], m[2]) + (ex ? 0 : unitOf(m[2])) };
  if ((m = RE_OPEN.exec(s))) return { lo: yrs(m[1], m[2]), open: true };
  if ((m = RE_RANGE.exec(s))) {
    const lo = yrs(m[1], m[2] || m[4]), end = yrs(m[3], m[4]);
    const hi = end + (ex ? 0 : unitOf(m[4]));
    return (ex ? end > lo : end >= lo) ? { lo, hi } : null;
  }
  if ((m = RE_ONE.exec(s))) { const lo = yrs(m[1], m[2]); return { lo, hi: lo + unitOf(m[2]) }; }
  return null;
}

const VIEW_FIXED_PYR = ['type', 'width', 'height', 'title', 'subtitle', 'source', 'views', 'viewSelector', 'skins', 'facet', 'perYear', 'percent', 'xDomain', 'ageMax', 'sides', 'colors', 'format', 'legend', 'compareLabel', 'idPrefix', 'ageFrom', 'ageTo', 'ageEnd', 'overflow'];

function layerModel(s, locale) {
  const data = ensureData(s);
  const { ageF, sideF, valF } = pyramidFields(s, data, [s.ageFrom, s.ageTo, s.ageEnd]);
  const unknownSet = new Set([].concat(s.ageUnknown ?? []).map(String));
  // `ageBounds`: "inclusive" (por defecto, el fin impreso es la última edad cumplida),
  // "touching" (el fin impreso es el comienzo del siguiente) o "auto" (inclusivo,
  // salvo donde así pisaría al siguiente: ahí el fin impreso es ese comienzo).
  const bounds = s.ageBounds ?? 'inclusive';
  if (!['inclusive', 'touching', 'auto'].includes(bounds)) throw new PlotError(T(locale, `ageBounds "${bounds}" no existe.`, `Unknown ageBounds "${bounds}".`), T(locale, 'Usa "inclusive", "touching" o "auto".', 'Use "inclusive", "touching" or "auto".'));
  const touching = bounds === 'touching';
  const ageOf = (r, lab, touching) => {
    if (unknownSet.has(lab)) return { unknown: true };
    if (s.ageFrom) {
      const lo = num(r[s.ageFrom]);
      if (!Number.isFinite(lo)) return { unknown: true };
      // `ageEnd` es exclusivo (el comienzo del siguiente); `ageTo`, la última edad incluida.
      const end = s.ageEnd ? num(r[s.ageEnd]) : NaN;
      if (Number.isFinite(end)) return end > lo ? { lo, hi: end } : null;
      const to = s.ageTo ? num(r[s.ageTo]) : NaN;
      if (!Number.isFinite(to)) return { lo, open: true };
      return touching ? (to > lo ? { lo, hi: to } : null) : { lo, hi: to + 1 };
    }
    return parseAge(lab, { touching });
  };
  const map = new Map();
  for (const r of data) {
    const lab = String(r[ageF]);
    let b = map.get(lab);
    if (!b) {
      let a = ageOf(r, lab, touching);
      // Con "auto" se guarda también la lectura exclusiva, por si la inclusiva pisa al siguiente.
      if (a && bounds === 'auto' && !a.unknown && !a.open) { const x = ageOf(r, lab, true); if (x && !x.open && !x.unknown) a = { ...a, hiEx: x.hi }; }
      if (!a) throw new PlotError(T(locale, `No se entiende el tramo de edad "${lab}".`, `Cannot read the age bracket "${lab}".`), T(locale, 'Escríbelo como "0-4", "80 y más", "menos de 1", "de 1 a 3 meses" o una edad sola, o da `ageFrom` con `ageTo` (última edad incluida) o `ageEnd` (comienzo del tramo siguiente), mayor que `ageFrom`; vacío = tramo abierto. `ageUnknown: ["…"]` nombra la fila de edad ignorada.', 'Write it as "0-4", "80 and over", "under 1", "1 to 3 months" or a single age, or give `ageFrom` with `ageTo` (last age included) or `ageEnd` (next bracket\'s start), larger than `ageFrom`; empty = open bracket. `ageUnknown: ["…"]` names an unknown-age row.'));
      b = { label: lab, ...a, v: new Map() };
      map.set(lab, b);
    }
    const v = num(r[valF]);
    if (Number.isFinite(v)) b.v.set(String(r[sideF]), (b.v.get(String(r[sideF])) || 0) + Math.abs(v));
  }
  const list = [...map.values()];
  const total = list.reduce((a, b) => a + [...b.v.values()].reduce((x, y) => x + y, 0), 0) || 1;
  const known = list.filter((b) => !b.unknown).sort((a, b) => a.lo - b.lo || (a.hi ?? Infinity) - (b.hi ?? Infinity));
  // Tramos que se tocan: uno sin fin termina donde empieza el siguiente; con "auto", el
  // que pisaría al siguiente termina donde éste empieza; dos que aún se pisan son un error.
  if (bounds !== 'inclusive') known.forEach((b, i) => {
    const nx = known[i + 1];
    if (b.hiEx !== undefined) { if (nx && b.hi > nx.lo + 1e-3 && Math.abs(b.hiEx - nx.lo) <= 1e-3) b.hi = nx.lo; delete b.hiEx; }
    if (!nx) return;
    if (b.open) { delete b.open; b.hi = nx.lo; }
    if (b.hi > nx.lo + 1e-3) throw new PlotError(T(locale, `Los tramos "${b.label}" y "${nx.label}" se pisan.`, `Age brackets "${b.label}" and "${nx.label}" overlap.`), T(locale, `Con \`ageBounds: "${bounds}"\` cada tramo termina a lo más donde empieza el siguiente; revisa los fines.`, `With \`ageBounds: "${bounds}"\` each bracket ends at most where the next one starts; check the ends.`));
  });
  return { data, ageF, sideF, valF, total, known, unknown: list.filter((b) => b.unknown), sides: s.sides ?? uniq(data.map((r) => String(r[sideF]))) };
}

function pyramidLayers(spec, theme) {
  const locale = spec.locale || 'es';
  const hasViews = spec.views !== undefined && spec.views !== null;
  const vs = hasViews ? checkViews(spec.views, VIEW_FIXED_PYR, locale, 'views: [{ id: "c1895", label: "1895", data: rows1895 }, { id: "c2024", label: "2024", data: rows2024 }]') : [{ id: '0', label: null, patch: {} }];
  const layers = vs.map((v) => {
    const s = { ...spec, views: undefined, ...v.patch };
    const own = 'compareData' in v.patch;
    return { ...v, s, m: layerModel(s, locale), cm: own && v.patch.compareData ? layerModel({ ...s, data: v.patch.compareData }, locale) : null, own };
  });
  const shared = spec.compareData ? layerModel({ ...spec, views: undefined, data: spec.compareData }, locale) : null;
  const sides = layers[0].m.sides;
  twoSides(sides, layers[0].m.sideF, locale);
  const perYear = spec.perYear === true;
  const pct = spec.percent === true || spec.format === 'percent' || spec.format?.type === 'percent';
  const models = [...layers.flatMap((L) => [L.m, L.cm]), shared].filter(Boolean);

  // Sin `perYear` las filas son los tramos, y todas las vistas deben traer los mismos.
  let rows = null;
  if (!perYear) {
    rows = layers[0].m.known.map((b) => b.label);
    const sig = (m) => m.known.map((b) => b.label).join('\u0000');
    const odd = layers.find((L) => sig(L.m) !== sig(layers[0].m));
    if (odd) throw new PlotError(T(locale, `La vista "${odd.id}" trae otros tramos de edad que "${layers[0].id}".`, `View "${odd.id}" has other age brackets than "${layers[0].id}".`), T(locale, 'Usa `perYear: true`: el eje de edad pasa a años y cada tramo mide de alto lo que cubre.', 'Use `perYear: true`: the age axis becomes years and each bracket is as tall as it is wide.'));
    if (spec.ageOrder) rows = spec.ageOrder.map(String).filter((a) => rows.includes(a));
  }
  const topHi = Math.max(0, ...models.flatMap((m) => m.known.map((b) => (b.open ? b.lo + 5 : b.hi))));
  const ageMax = spec.yDomain?.[1] ?? spec.ageMax ?? Math.max(100, topHi);
  const span = (b) => (b.open ? Math.max(1, ageMax - b.lo) : b.hi - b.lo);
  const raw = (m, b, side) => { const v = b.v.get(side) || 0; return pct ? v / m.total : v; };
  const shown = (m, b, side) => (perYear ? raw(m, b, side) / span(b) : raw(m, b, side));
  // `overflow: "mark"`: con `perYear`, los tramos de menos de un año (meses) no fijan la
  // escala común; la barra que se pasa del marco se corta en el borde y se marca.
  const sets = (b) => !(spec.overflow === 'mark' && perYear && !b.open && span(b) < 1 - 1e-6);
  const vmax = Math.max(1e-9, ...models.flatMap((m) => m.known.filter(sets).flatMap((b) => sides.map((sd) => shown(m, b, sd)))));
  if (spec._domains) { spec._domains.x = [0, vmax]; if (perYear) spec._domains.y = [0, ageMax]; }

  const fmt = pct && typeof spec.format !== 'function' ? makeFormat({ type: 'percent', scale: 100, decimals: spec.format?.decimals }, locale) : makeFormat(spec.format, locale, [vmax]);
  const fmtRaw = pct && typeof spec.format !== 'function' ? fmt : makeFormat(spec.format, locale, models.map((m) => m.total));
  const pctTxt = shareFmt(locale);
  const cmap = colorMap(sides, theme, spec.colors);
  const H = hatcher(theme, chartId(spec, 'dash'));
  const cmpLabel = spec.compareLabel ?? T(locale, 'Comparación', 'Comparison');
  const anyCmp = !!shared || layers.some((L) => L.cm);
  const legend = anyCmp ? [{ label: cmpLabel, color: theme.ink, shape: 'line' }] : [];

  const frame = createFrame(spec, theme, { height: 420 });
  let area = frame.layout(legend);
  const narrow = frame.width < 480;
  const headerH = 24, axisH = 24;
  const capH = perYear ? 16 : 0;
  const noteH = layers.some((L) => L.m.unknown.length) ? (narrow ? 32 : 18) : 0;
  const step = spec.barHeight ? spec.barHeight + 2 : Math.max(14, Math.min(26, narrow ? 17 : 21), rows ? Math.min(44, 300 / rows.length) : 0);
  const ph = perYear ? Math.round(ageMax * (narrow ? 2.6 : 3.4)) : rows.length * step;
  area = frame.fit(area.y + headerH + ph + axisH + capH + noteH, area);
  const plotTop = area.y + headerH;
  const plotH = area.h - headerH - axisH - capH - noteH;
  if (spec._measure) return frame.outline();
  const ageSize = theme.type?.axis ?? 11.5;
  const yAge = (a) => plotTop + plotH * (1 - Math.min(a, ageMax) / ageMax);
  const ageStep = plotH / ageMax * 10 < 24 ? 20 : 10;
  const ageTicks = [];
  for (let a = 0; a <= ageMax + 1e-9; a += ageStep) ageTicks.push(a);
  const centerW = perYear ? Math.max(...ageTicks.map((a) => measure(String(a), ageSize, 500))) + 18 : Math.max(...rows.map((a) => measure(a, ageSize, 500))) + 18;
  const halfW = (area.w - centerW) / 2;
  const cx0 = area.x + halfW, cx1 = cx0 + centerW;
  const n = rows ? rows.length : 0;
  const st = rows ? plotH / n : 0;
  const bh = rows ? Math.max(4, Math.min(spec.barHeight ?? 36, st - 2)) : 0;
  const nd = { step: niceStep(vmax, Math.max(2, Math.round((halfW - 4) / 55))) };
  const dmax = spec.xDomain ? spec.xDomain[1] : vmax * 1.02;
  const len = linear(0, dmax, 0, halfW - 4);
  // La banda de un tramo: con `perYear`, de su edad inicial a la final; si no, su fila.
  const band = (b) => {
    if (perYear) {
      const y0 = yAge(b.open ? ageMax : b.hi), y1 = yAge(b.lo);
      const gap = y1 - y0 > 3 ? 0.5 : 0;
      return { y0, y1, by: y0 + gap, bh: Math.max(0.5, y1 - y0 - 2 * gap) };
    }
    const i = rows.length - 1 - rows.indexOf(b.label);
    return { y0: plotTop + i * st, y1: plotTop + (i + 1) * st, by: plotTop + i * st + (st - bh) / 2, bh };
  };

  const body = [];
  // Grilla y marcas del valor (comunes a todas las vistas); edades al medio.
  const tf = fmt.tick(nd.step);
  const ticks = len.ticks(nd.step).filter((t) => t <= dmax + 1e-9 && len(t) + measure(tf(t), ageSize) / 2 <= halfW + 2);
  const gridParts = mirrorGrid(ticks, len, cx0, cx1, plotTop, plotH, tf, ageSize, theme);
  if (perYear) for (const a of ageTicks) gridParts.push(text((cx0 + cx1) / 2, +(yAge(a) + ageSize * 0.36).toFixed(1), String(a), { fill: theme.lede, fontSize: ageSize, fontWeight: 500, textAnchor: 'middle' }));
  else rows.forEach((a) => { const b = { label: a }; const { by } = band(b); gridParts.push(text((cx0 + cx1) / 2, by + bh / 2 + ageSize * 0.36, a, { fill: theme.lede, fontSize: ageSize, fontWeight: 500, textAnchor: 'middle' })); });
  if (perYear && spec.xLabel !== false) {
    const cap = spec.xLabel ?? (pct ? T(locale, '% de la población por año de edad', '% of the population per year of age') : T(locale, 'personas por año de edad', 'people per year of age'));
    gridParts.push(text((cx0 + cx1) / 2, plotTop + plotH + axisH + 10, cap, { fill: theme.muted, fontSize: ageSize - 0.5, textAnchor: 'middle' }));
  }
  body.push(g({ class: 'pa-grid' }, gridParts));

  // Contorno escalonado de otro conteo, por lado, sobre sus propios tramos.
  const contour = (cm) => sides.map((sd, k) => {
    const segs = cm.known.filter((b) => perYear || rows.includes(b.label)).map((b) => ({ ...band(b), x: k === 0 ? cx0 - len(Math.min(shown(cm, b, sd), dmax)) : cx1 + len(Math.min(shown(cm, b, sd), dmax)) })).sort((a, b) => a.y0 - b.y0);
    const c0 = k === 0 ? cx0 : cx1;
    let d = '', last = null;
    for (const sg of segs) {
      if (!d) d = `M${c0.toFixed(1)},${sg.y0.toFixed(1)}`;
      else if (Math.abs(last - sg.y0) > 0.5) d += `L${c0.toFixed(1)},${last.toFixed(1)}M${c0.toFixed(1)},${sg.y0.toFixed(1)}`;
      d += `L${sg.x.toFixed(1)},${sg.y0.toFixed(1)}L${sg.x.toFixed(1)},${sg.y1.toFixed(1)}`;
      last = sg.y1;
    }
    if (d) d += `L${c0.toFixed(1)},${last.toFixed(1)}`;
    return d ? el('path', { d, fill: 'none', stroke: theme.ink, strokeWidth: 1.5, strokeLinejoin: 'round', opacity: 0.85, class: 'pa-compare', 'pointer-events': 'none' }) : '';
  }).join('');

  const unitTxt = T(locale, 'por año de edad', 'per year of age');
  // Una barra que se pasa de la escala: punta hacia afuera en el borde y su valor encima.
  // Las contiguas (meses) van juntas: una punta y la mayor cifra; cada una dice la suya al pasar.
  const overMarks = (over, k) => {
    const out = [];
    const xe = k === 0 ? cx0 - len(dmax) : cx1 + len(dmax);
    const dir = k === 0 ? -1 : 1;
    const runs = [];
    for (const o of over.sort((a, b) => a.y0 - b.y0)) {
      const r = runs[runs.length - 1];
      if (r && o.y0 - r.y1 <= 1) { r.y1 = Math.max(r.y1, o.y1); r.v = Math.max(r.v, o.v); } else runs.push({ ...o });
    }
    for (const r of runs) {
      const mid = (r.y0 + r.y1) / 2, hh = Math.max(3.5, (r.y1 - r.y0) / 2);
      const d = `M${xe.toFixed(1)},${(mid - hh).toFixed(1)}L${(xe + dir * 5).toFixed(1)},${mid.toFixed(1)}L${xe.toFixed(1)},${(mid + hh).toFixed(1)}Z`;
      out.push(el('path', { d, fill: r.c, class: 'pa-over', 'pointer-events': 'none' }));
      out.push(text(+(xe - dir * 1).toFixed(1), +(mid - hh - 4).toFixed(1), fmt(r.v), { fill: readable(r.c, theme), fontSize: ageSize - 1, fontWeight: 600, textAnchor: k === 0 ? 'start' : 'end', ...halo(theme), class: 'pa-over', 'pointer-events': 'none' }));
    }
    return out.join('');
  };
  layers.forEach((L, li) => {
    const { m } = L;
    const TT = tipper(L.s, m.data, locale);
    const parts = [];
    const sideTot = (sd) => m.known.concat(m.unknown).reduce((a, b) => a + (b.v.get(sd) || 0), 0);
    parts.push(...sideHeaders(sides, (sd) => readable(cmap.get(sd), theme), (sd) => pctTxt(sideTot(sd), m.total), cx0, cx1, area.y + 14, halfW, theme));
    const over = [[], []];
    for (const b of m.known) {
      if (!perYear && !rows.includes(b.label)) continue;
      const bd = band(b);
      sides.forEach((sd, k) => {
        const v = shown(m, b, sd);
        if (v > dmax * (1 + 1e-9)) over[k].push({ y0: bd.by, y1: bd.by + bd.bh, v, c: cmap.get(sd) });
        const w = len(Math.min(v, dmax));
        const c = cmap.get(sd);
        const x = k === 0 ? cx0 - w : cx1;
        const d = barPath(x, bd.by, w, bd.bh, k === 0 ? 'left' : 'right', Math.min(perYear ? 2 : 3.5, bd.bh / 2));
        const r = raw(m, b, sd);
        const lines = [`${b.label} · ${sd}`, fmtRaw(r) + (pct ? '' : ` · ${pctTxt(r, m.total)}`)];
        if (perYear) lines.push(`${fmt(v)} ${unitTxt}`);
        if (b.open) lines.push(perYear ? T(locale, `Tramo abierto: dibujado de ${b.lo} a ${ageMax} años`, `Open bracket: drawn from ${b.lo} to ${ageMax}`) : T(locale, 'Tramo abierto', 'Open bracket'));
        if (v > dmax * (1 + 1e-9)) lines.push(T(locale, `Se sale de la escala: dibujada hasta ${fmt(dmax)}`, `Off the scale: drawn up to ${fmt(dmax)}`));
        const kids = [el('rect', { x: k === 0 ? area.x : cx1, y: +bd.y0.toFixed(2), width: halfW, height: +Math.max(1, bd.y1 - bd.y0).toFixed(2), fill: 'transparent' })];
        if (d) kids.push(el('path', { d, ...(b.open ? dashedAttrs(H, c) : { fill: c }) }));
        parts.push(g({ class: 'pa-m', 'data-tip': TT({ [m.ageF]: b.label, [m.sideF]: sd }, ...lines) }, kids));
      });
      // El tramo abierto se nombra (con `perYear` el medio lleva edades, no tramos).
      if (b.open && perYear) {
        const w = len(Math.min(shown(m, b, sides[1]), dmax));
        parts.push(text(cx1 + w + 6, +((bd.y0 + bd.y1) / 2 + 4).toFixed(1), b.label, { fill: theme.muted, fontSize: ageSize - 1, fontStyle: 'italic', ...halo(theme) }));
      }
    }
    over.forEach((o, k) => { if (o.length) parts.push(overMarks(o, k)); });
    if (m.unknown.length) {
      const lab = m.unknown.map((b) => b.label).join(', ');
      const rs = sides.map((sd) => m.unknown.reduce((a, b) => a + raw(m, b, sd), 0));
      // Mismos decimales en las dos cifras (no «0,25% · 0,225%»).
      const decOf = (t) => { const mm = /[.,](\d+)\D*$/.exec(t); return mm ? mm[1].length : 0; };
      const fu = pct && typeof spec.format !== 'function' ? makeFormat({ type: 'percent', scale: 100, decimals: spec.format?.decimals ?? Math.max(...rs.map((r) => decOf(fmtRaw(r)))) }, locale, rs) : fmtRaw;
      const vals = sides.map((sd, i) => `${sd} ${fu(rs[i])}`).join(' · ');
      const why = `(${T(locale, 'no se reparte entre los tramos', 'not spread over the brackets')})`;
      const ny = plotTop + plotH + axisH + capH + 13;
      // En un teléfono, en dos líneas: la cifra y por qué va aparte.
      const lines = narrow ? [`${lab}: ${vals}`, why] : [`${lab}: ${vals} ${why}`];
      lines.forEach((t, i) => parts.push(text((cx0 + cx1) / 2, ny + i * 14, t, { fill: theme.muted, fontSize: ageSize - 0.5, textAnchor: 'middle' })));
    }
    if (L.cm) parts.push(contour(L.cm));
    body.push(hasViews ? g({ class: `pv${li}` }, parts) : parts.join(''));
  });
  // El contorno común va una vez, encima de todas las vistas.
  if (shared) body.push(contour(shared));

  const names = layers.map((L) => L.label ?? L.id);
  let desc = (perYear ? say(locale, ['Pirámide de población, por año de edad. ', 'Population pyramid, per year of age. ', 'Pirâmide populacional, por ano de idade. ', 'Pyramide des âges, par année d’âge. ', 'Bevölkerungspyramide nach Altersjahren. '])
    : say(locale, ['Pirámide de población. ', 'Population pyramid. ', 'Pirâmide populacional. ', 'Pyramide des âges. ', 'Bevölkerungspyramide. ']));
  if (hasViews) desc += say(locale, ['{0 vista|vistas}: {1}.', '{0 view|views}: {1}.', '{0 vista|vistas}: {1}.', '{0 vue|vues} : {1}.', '{0 Ansicht|Ansichten}: {1}.'], layers.length, names.join(', '));
  else desc += sides.map((sd) => `${sd} ${pctTxt(layers[0].m.known.concat(layers[0].m.unknown).reduce((a, b) => a + (b.v.get(sd) || 0), 0), layers[0].m.total)}`).join(', ') + '.';
  if (!hasViews) return frame.finish(body, { desc, type: 'pyramid', defs: H.defs() });
  const ids = layers.map((L) => L.id);
  const scope = chartId(spec, 'v');
  const css = viewCSS(scope, ids, viewSelectorOf(spec, locale));
  return frame.finish(body, { desc, type: 'pyramid', defs: H.defs(), css, root: { class: `pa-views ${scope}`, 'data-view': ids[0], 'data-views': ids.join(' ') } });
}

/** Grilla simétrica de una pirámide: una línea por marca a cada lado del centro, con su cifra abajo (el cero, una vez). */
function mirrorGrid(ticks, len, cx0, cx1, top, h, tf, fontSize, theme) {
  const out = [];
  for (const t of ticks) for (const x of [cx0 - len(t), cx1 + len(t)]) {
    const px = Math.round(x) + 0.5;
    out.push(el('line', { x1: px, x2: px, y1: top - 4, y2: top + h, stroke: t === 0 ? theme.axis : theme.grid, strokeWidth: 1, shapeRendering: 'crispEdges' }));
    out.push(text(px, top + h + 16, tf(t), { fill: theme.muted, fontSize, textAnchor: 'middle' }));
  }
  return out;
}

/** Encabezados: el nombre de cada lado en su color (recortado: un nombre largo no se sale del lienzo) y su participación. */
function sideHeaders(sides, colorOf, shareOf, cx0, cx1, y, halfW, theme) {
  const out = [];
  sides.forEach((s, k) => {
    //: se reserva lo que mide la participación de ese lado, no un ancho fijo:
    //: con 70 px, en un teléfono «Hombres» salía «Hombr…» junto a un «48%» de 25 px
    const lab = truncate(s, Math.max(30, halfW - measure(shareOf(s), 12) - 10), 13, 600);
    const hx = k === 0 ? cx0 - 2 : cx1 + 2;
    const anchor = k === 0 ? 'end' : 'start';
    const tw = measure(lab, 13, 600);
    out.push(text(hx, y, lab, { fill: colorOf(s), fontSize: 13, fontWeight: 600, textAnchor: anchor }));
    out.push(text(k === 0 ? hx - tw - 6 : hx + tw + 6, y, shareOf(s), { fill: theme.muted, fontSize: 12, textAnchor: anchor }));
  });
  return out;
}
