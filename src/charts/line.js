// Líneas y áreas: series de tiempo, índices base 100, bandas de confianza
// (seaborn lineplot), escala log y áreas apiladas.
// Etiquetas SIEMPRE al final de cada línea: si chocan se separan y una línea
// guía fina las une con su punto. El eje y va por dentro para ganar ancho.
import { tipper } from '../tooltip.js';
import { el, g, text, polyline, barPath, json, r1 } from '../svg.js';
import { measure, truncate } from '../text.js';
import { makeFormat, formatDate, parseDate, formatNumber, deltaPct } from '../format.js';
import { niceDomain, linear, log, logDomain, timeTicks, dateUnit, niceStep, intStep, halfUnit, slotScale } from '../scale.js';
import { readable, halo, seriesColors } from '../theme.js';
import { wideRows, inferXY, requireField, uniq, aggregate, num, ordinalOrder, fieldKind, xValue, optionX, humanize, PlotError, highlightSet, push, blank } from '../data.js';
import { objList, xLabels, catLabels, calendarSteps, refLinesY, yAxisMargin, yAxisTop, yGrid, yTickLabels, isInside } from '../axes.js';
import { createFrame, chartId, SIZES } from '../frame.js';
import { ctx } from '../context.js';
import { estimate, median, sum, extent } from '../stats.js';
import { dashedMatcher, dashedRow, fromTest, hatcher, dashedAttrs, dashedDefaultLabel, DASH } from '../dashed.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName, dashedText, refsText } from '../meta.js';
import { dodge1D, shortNames, tickBoxes, hitsTicks, statRefs } from '../labels.js';
import { aspectTicks } from '../aspect.js';

function prepareLine(spec) {
  const { data, series, y: wy } = wideRows(spec);
  const inf = inferXY({ ...spec, y: wy }, data);
  const x = inf.x;
  const y = wy || inf.y;
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  if (series) requireField(data, series, 'series');
  // inferXY ya clasificó cada campo: no se vuelve a recorrer (ni a leer fechas).
  const kind = inf.kinds[x] ?? fieldKind(data, x);
  const cats = kind === 'category' ? uniq(data.map((r) => String(r[x]))) : null;
  // Posición de cada categoría en un Map: `indexOf` por fila era cuadrático.
  const catPos = cats ? new Map(cats.map((c, i) => [c, i])) : null;
  const catIndex = (v) => catPos.get(String(v)) ?? -1;
  const seriesKeys = series ? uniq(data.map((r) => String(r[series]))) : [humanize(y) || 'Serie'];

  // Rango visible (slider temporal): filtra antes de calcular escalas.
  const range = spec.xRange;
  const rv = (v) => (v === undefined || v === null ? null : kind === 'category' ? catIndex(v) : optionX(v, kind));
  const [r0, r1] = range ? [rv(range[0]), rv(range[1])] : [null, null];

  const map = new Map(seriesKeys.map((s) => [s, new Map()]));
  // `band: { lower, upper }`: un intervalo que ya viene calculado (una proyección,
  // un modelo publicado). Se dibuja tal cual, sin estimador.
  const band = spec.band && typeof spec.band === 'object' && spec.band.lower && spec.band.upper ? spec.band : null;
  if (band) { requireField(data, band.lower, 'band.lower'); requireField(data, band.upper, 'band.upper'); }
  const bands = new Map();
  const xOf = (r) => (kind === 'category' ? catIndex(r[x]) : xValue(r[x], kind));
  const keep = (xv) => Number.isFinite(xv) && !(r0 !== null && Number.isFinite(r0) && xv < r0) && !(r1 !== null && Number.isFinite(r1) && xv > r1);
  // x → filas: solo lo pide la capa de tooltips sin runtime, así que se arma al leerlo.
  let rowsAt = null;
  const rowsAtFor = () => {
    if (!rowsAt) { rowsAt = new Map(); for (const r of data) { const xv = xOf(r); if (keep(xv)) push(rowsAt, xv, r); } }
    return rowsAt;
  };
  for (const r of data) {
    const s = series ? String(r[series]) : seriesKeys[0];
    const xv = xOf(r);
    if (!keep(xv)) continue;
    const m = map.get(s);
    push(m, xv, num(r[y]));
    if (band) {
      const k = s + '\u0000' + xv;
      if (!bands.has(k)) bands.set(k, { lo: [], hi: [] });
      bands.get(k).lo.push(num(r[band.lower]));
      bands.get(k).hi.push(num(r[band.upper]));
    }
  }
  // Estimador: suma por defecto; con `ci`/`errorbar` → media ± intervalo (seaborn).
  const errorbar = (spec.errorbar === 'none' ? null : spec.errorbar) ?? (spec.ci === true || typeof spec.ci === 'number' ? 'ci' : band ? 'band' : null);
  const how = spec.aggregate ?? (errorbar ? 'mean' : 'sum');
  const level = typeof spec.ci === 'number' ? (spec.ci > 1 ? spec.ci / 100 : spec.ci) : 0.95;
  let lines = seriesKeys.map((s) => ({
    key: s,
    points: [...map.get(s).entries()]
      .map(([xv, ys]) => {
        const v = ys.filter(Number.isFinite);
        const p = { x: xv, y: how === 'median' ? median(v) : aggregate(v, how), n: v.length };
        if (errorbar === 'band') {
          const b = bands.get(s + '\u0000' + xv);
          const lo = b ? b.lo.filter(Number.isFinite) : [];
          const hi = b ? b.hi.filter(Number.isFinite) : [];
          if (lo.length && hi.length) { p.lo = aggregate(lo, how); p.hi = aggregate(hi, how); }
        } else if (errorbar) {
          // El intervalo de ese estimador: una suma o una mediana no llevan el de la media.
          const e = estimate(v, { estimator: how, errorbar, level, locale: spec.locale });
          if (e.lo !== null) { p.lo = e.lo; p.hi = e.hi; }
        }
        return p;
      })
      .sort((a, b) => a.x - b.x),
  }));
  if (spec.index) {
    lines = lines.map((l) => {
      const base = l.points.find((p) => Number.isFinite(p.y) && p.y !== 0)?.y;
      const k = base ? 100 / base : NaN;
      return { ...l, points: l.points.map((p) => ({ ...p, raw: p.y, y: p.y * k, lo: p.lo * k, hi: p.hi * k })) };
    });
  }
  return { data, x, y, series, seriesKeys, lines, kind, cats, catIndex, errorbar, get rowsAt() { return rowsAtFor(); } };
}

export function line(spec, theme, variant = 'line') {
  const m = prepareLine(spec);
  const locale = spec.locale || 'es';
  const M = theme.marks || {};
  const isArea = variant === 'area' || spec.area === true;
  const multi = m.lines.length > 1;
  const stack = isArea && multi && spec.stack !== false;
  // `stack: "center"`: un río, apilado alrededor de un eje central. No hay nivel que leer en y: sólo grosores.
  const stream = stack && spec.stack === 'center';
  const pct = stack && (spec.stack === 'percent' || spec.normalize);
  // `connect: false`: cada valor es una marca suelta en su x verdadero, sin
  // línea entre ellas. Entre dos conteos irregulares (censos) nadie contó: una
  // línea se leería como interpolación. La marca es un punto o, con
  // `mark: "column"`, una columna de ancho fijo (`barWidth`) que parte de cero.
  const loose = !isArea && (spec.connect === false || spec.mark === 'column');
  const cols = loose && spec.mark === 'column';
  const xsAll = uniq(m.lines.flatMap((l) => l.points.map((p) => p.x))).sort((a, b) => a - b);
  if (!xsAll.length) return createFrame(spec, theme).finish([], { desc: '', type: variant });
  if (!m.lines.some((l) => l.points.some((p) => Number.isFinite(p.y))))
    throw new PlotError(
      T(locale, `No hay valores numéricos en \`${m.y}\` para graficar.`, `No numeric values in \`${m.y}\` to plot.`),
      T(locale, `Revisa que "${m.y}" tenga números (no vacíos ni texto), o elige otro campo con y: "campo".`, `Check that "${m.y}" holds numbers (not empty or text), or pick another field with y: "field".`)
    );

  if (stream) {
    // Las series más grandes al centro: los bordes ondulan menos.
    const size = new Map(m.lines.map((l) => [l.key, sum(l.points.map((p) => Math.abs(p.y)).filter(Number.isFinite))]));
    const out = [];
    [...m.lines].sort((a, b) => size.get(b.key) - size.get(a.key)).forEach((l, i) => (i % 2 ? out.push(l) : out.unshift(l)));
    m.lines = out;
  }
  // Apilado (áreas), opcionalmente al 100%. Positivos y negativos se apilan por
  // separado desde cero.
  if (stack) {
    const tot = new Map(xsAll.map((xv) => [xv, 0]));
    // Un dato que falta no es un cero: entre dos datos la capa sigue recta; antes del primero y después del último, no hay capa.
    const fill = new Map(m.lines.map((l) => {
      const own = l.points.filter((p) => Number.isFinite(p.y)), at = new Map(own.map((p) => [p.x, p.y]));
      let j = 0;
      for (const xv of xsAll) {
        while (j < own.length && own[j].x < xv) j++;
        const a = own[j - 1], b = own[j];
        if (!at.has(xv)) at.set(xv, a && b ? a.y + ((b.y - a.y) * (xv - a.x)) / (b.x - a.x) : 0);
      }
      return [l, { at, own: new Set(own.map((p) => p.x)) }];
    }));
    for (const l of m.lines) for (const xv of xsAll) tot.set(xv, tot.get(xv) + Math.abs(fill.get(l).at.get(xv)));
    const pos = new Map(xsAll.map((xv) => [xv, 0]));
    const neg = new Map(xsAll.map((xv) => [xv, 0]));
    const sumPos = new Map(stream ? xsAll.map((xv) => [xv, 0]) : []);
    if (stream) for (const l of m.lines) for (const [xv, v] of fill.get(l).at) if (v > 0) sumPos.set(xv, sumPos.get(xv) + v);
    for (const l of m.lines) {
      const { at, own } = fill.get(l);
      l.points = xsAll.map((xv) => {
        let v = at.get(xv);
        if (pct) v = tot.get(xv) ? v / tot.get(xv) : 0;
        const base = v < 0 && !stream ? neg : pos;
        if (stream) v = Math.max(0, v);
        const y0 = base.get(xv);
        base.set(xv, y0 + v);
        const c = stream ? sumPos.get(xv) / 2 : 0;
        return { x: xv, y: y0 + v - c, y0: y0 - c, v: own.has(xv) ? v : NaN };
      });
    }
  }

  // Escala log: un valor ≤ 0 no tiene posición; es un hueco, no razón para volver a lineal.
  if (spec.yScale === 'log' && !stack && !cols && m.lines.some((l) => l.points.some((p) => p.y > 0))) {
    for (const l of m.lines) for (const p of l.points) {
      if (!(p.y > 0)) p.y = NaN;
      if (!(p.lo > 0)) p.lo = NaN;
      if (!(p.hi > 0)) p.hi = NaN;
    }
  }
  // Con `xDomain`, lo que queda fuera no estira el eje y ni da la cifra final.
  const xDom = spec.xDomain ? spec.xDomain.map((v) => optionX(v, m.kind)) : null;
  const inX = (p) => !(p.x < xDom[0] || p.x > xDom[1]);
  const seenX = !!xDom && m.lines.some((l) => l.points.some((p) => Number.isFinite(p.y) && inX(p)));
  const allY = [], rawY = [];
  for (const l of m.lines) for (const p of l.points) {
    if (seenX && !inX(p)) continue;
    if (Number.isFinite(p.y)) allY.push(p.y);
    if (stream) allY.push(p.y0);
    if (Number.isFinite(p.lo)) allY.push(p.lo);
    if (Number.isFinite(p.hi)) allY.push(p.hi);
    const r = p.v ?? p.y;
    if (Number.isFinite(r)) rawY.push(r);
  }
  const fmt = pct
    ? makeFormat({ type: 'percent', scale: 100, decimals: spec.format?.decimals }, locale)
    : spec.index ? makeFormat({ type: 'number', decimals: spec.format?.decimals ?? 0 }, locale) : makeFormat(spec.format, locale, rawY);
  let [ymin, ymax] = extent(allY);
  const yLo = ymin; // el menor dato (antes de refLines y yDomain)
  // "mean", "median" y "10" valen como en los demás tipos; lo que no es un número no toca la escala. En log, un ≤ 0 no tiene lugar.
  const refs = statRefs(spec.refLines, { y: rawY }, locale).filter((r) => r.y !== undefined && r.y !== null && Number.isFinite(+r.y) && !(spec.yScale === 'log' && r.y <= 0));
  for (const r of refs) { ymin = Math.min(ymin, r.y); ymax = Math.max(ymax, r.y); }
  // Una columna mide desde cero: sin escala log ni piso recortado.
  const yLog = spec.yScale === 'log' && ymin > 0 && !cols;
  const zero = !yLog && (cols || (spec.zero ?? (isArea || (ymin >= 0 && ymin <= ymax * 0.45) || (ymax <= 0 && ymax >= ymin * 0.45))));
  if (zero) { ymin = Math.min(0, ymin); ymax = Math.max(0, ymax); }
  // En log, un piso ≤ 0 no existe: queda el menor dato.
  if (spec.yDomain) [ymin, ymax] = yLog && !(spec.yDomain[0] > 0) ? [logDomain(ymin, ymax).min, spec.yDomain[1]] : spec.yDomain;

  // Colores y foco
  const hl = highlightSet(spec);
  const focus = (k) => !hl || hl.has(k);
  const { cmap, colorOf } = seriesColors({ spec, theme, keys: m.seriesKeys, hl, single: !multi, thin: !cols && !stack });

  // Trazo discontinuo: series enteras (`dashed`) o el tramo desde `dashedFrom` (proyección).
  const dm = dashedMatcher(spec, [], null, null);
  // Por campo: una serie con todas sus filas marcadas va entera; si no, desde la primera x en que todas lo están.
  const hit = dashedRow(spec, m.data), firm = new Set();
  let lastFirm = -Infinity, firstHit = Infinity;
  if (hit) {
    const keyOfRow = (r) => (m.series ? String(r[m.series]) : m.seriesKeys[0]), xOf = (r) => (m.kind === 'category' ? m.catIndex(r[m.x]) : xValue(r[m.x], m.kind));
    for (const r of m.data) if (!hit(r)) { firm.add(keyOfRow(r)); lastFirm = Math.max(lastFirm, xOf(r)); }
    for (const r of m.data) if (hit(r) && firm.has(keyOfRow(r))) firstHit = Math.min(firstHit, xOf(r));
  }
  const dashedSeries = (k) => (hit ? !firm.has(k) : !!(dm && dm(k)));
  const fromT = hit && firstHit > lastFirm && Number.isFinite(firstHit) ? (xv) => xv >= firstHit : fromTest(spec, (v) => (m.kind === 'category' ? m.catIndex(v) : optionX(v, m.kind)));
  const dashedLabel = spec.dashedLabel ?? dashedDefaultLabel(locale);

  // Etiquetas al final: siempre, salvo `labels: false`. Si hay demasiadas para
  // el alto disponible, se rotulan las de mayor valor final y la leyenda cubre el resto.
  // Marcas sueltas: sin rótulo al final (la última no es «el final de una línea»);
  // con series, la leyenda las nombra.
  const labelMode = spec.labels ?? (loose || spec.endLabels === false ? false : 'auto');
  const lastOf = (l) => l.points.findLast((p) => Number.isFinite(stack ? p.v : p.y) && (!seenX || inX(p)));
  const labelSize = theme.type?.label ?? 12;
  let nameMax = 132, names1 = null;
  let valuesOnly = false; // gráfico angosto: al final sólo la cifra; la leyenda nombra
  const endText = (l) => {
    const last = lastOf(l);
    if (!last) return null;
    const val = fmt(stack ? last.v : last.y);
    return multi && !valuesOnly ? { name: (names1 ??= shortNames(m.seriesKeys, nameMax, labelSize)).get(l.key), val } : { name: '', val };
  };

  const frame = createFrame(spec, theme, { plot: 440 });
  const want = labelMode !== false;
  // Leyenda solo si alguna serie queda sin etiqueta final.
  const lh = labelSize * ctx.textScale * (ctx.textScale > 1 ? 1.4 : 1.25); // 15 px a escala 1; más aire con textScale
  const provisionalH = frame.bottom - frame.top - 40;
  const maxLabels = Math.max(1, Math.floor(provisionalH / lh));
  // Series sin ningún dato válido no llevan etiqueta (ni rompen el cálculo).
  // Con `highlight`, las atenuadas también se nombran (en gris): si no, quedan
  // líneas sin nombre. Si no caben todas, las destacadas primero.
  const labelable = m.lines.filter((l) => lastOf(l));
  let labeled = want ? [...labelable].sort((a, b) => focus(b.key) - focus(a.key) || lastOf(b).y - lastOf(a).y).slice(0, maxLabels) : [];
  // En un gráfico angosto (móvil), nombres largos al final se comen el trazado:
  // pasado el 30 % del ancho, una leyenda arriba los reemplaza.
  if (multi && labeled.length && labelMode === 'auto') {
    const w0 = Math.max(...labeled.map((l) => { const t = endText(l); return t ? measure(t.val, labelSize, 600) + measure(t.name, labelSize, 500) * 1.04 + 6 * ctx.textScale + 22 : 0; }));
    if (w0 > frame.width * 0.3) {
      // Con más series que colores una leyenda no distingue los grises: ahí el
      // nombre sigue junto a su línea, recortado si aun así se reconoce.
      const vw = Math.max(...labeled.map((l) => measure(endText(l).val, labelSize, 600)));
      const room = frame.width * 0.36 - vw - 6 * ctx.textScale - 22;
      const few = new Set(labelable.map((l) => colorOf(l.key))).size < labelable.length;
      // Lo que falte de alto para rotularlas todas es menos que lo que ocuparía esa leyenda.
      const lack = Math.ceil((labelable.length + 1) * lh - provisionalH);
      const grows = lack <= 0 || (spec.height === undefined && !spec.aspect && labelable.length <= 40);
      if (few && !hl && grows && room > 0 && uniq(labelable.map((l) => truncate(l.key, room, labelSize))).length === labelable.length) {
        nameMax = Math.min(132, room);
        names1 = null;
        labeled = [...labelable];
        if (lack > 0) frame.setHeight(frame.height + lack);
      }
      else valuesOnly = true;
    }
  }
  const allLabeled = labeled.length === labelable.length;
  const needLegend = multi && (!want || !allLabeled || valuesOnly || spec.legend === true || (spec.legend && typeof spec.legend !== 'boolean')) && spec.legend !== false;
  const gidD = chartId(spec, 'dash');
  const H = hatcher(theme, gidD);
  const keyOf = (s) => (cols ? { shape: 'square', ...(dashedSeries(s) ? { fill: H.fill(colorOf(s)), stroke: H.stroke(colorOf(s)) } : {}) } : loose ? { shape: dashedSeries(s) ? 'ring' : 'circle' } : { shape: isArea ? 'square' : 'line' });
  const legend = needLegend ? m.seriesKeys.map((s) => ({ label: s, color: colorOf(s), ...keyOf(s), dashed: dashedSeries(s) })) : [];
  // Lo que significa la banda explícita, en la leyenda: un intervalo dibujado se rotula.
  if (m.errorbar === 'band' && spec.band.label) legend.push({ label: String(spec.band.label), key: 'band', color: colorOf(m.seriesKeys[0]), shape: 'square', opacity: 0.3 });
  const area = frame.layout(legend);
  const inside = stack ? false : spec.axisInside;
  // Alto vertical fijo alrededor del área de trazado (marca superior, eje x, títulos).
  const yChrome = yAxisTop(theme, inside) + (spec.yLabel ? 16 : 0) + 24 * ctx.textScale + (spec.xLabel ? 16 * ctx.textScale : 0);
  // Una leyenda larga en un gráfico bajo no aplasta el trazado: el SVG crece lo justo.
  const MIN_INNER_H = 90 * ctx.textScale;
  if (area.h - yChrome < MIN_INNER_H) {
    const grow = Math.ceil(MIN_INNER_H - (area.h - yChrome));
    frame.setHeight(frame.height + grow);
    area.h += grow;
  }
  // Con el alto real, rotular solo las que caben (la leyenda cubre al resto).
  const capacity = Math.max(1, Math.floor((area.h - yChrome + 8 - lh / 2) / lh) + 1);
  if (labeled.length > capacity) labeled = labeled.slice(0, capacity);

  let endW = labeled.length
    ? Math.max(...labeled.map((l) => { const t = endText(l); return t ? measure(t.val, labelSize, 600) + (t.name ? measure(t.name, labelSize, 500) * 1.04 + 6 * ctx.textScale : 0) : 0; })) + 22
    : 10;

  // Escala y
  // Valores enteros (conteos): nunca marcas en 0,5.
  const intY = !pct && !spec.index && rawY.length > 0 && rawY.every(Number.isInteger);
  const nd = stream && !spec.yDomain ? { min: ymin, max: ymax, step: niceStep(ymax - ymin, 4) } : yLog ? (spec.yDomain ? { min: ymin, max: ymax } : logDomain(ymin, ymax)) : spec.yDomain ? { min: ymin, max: ymax, step: niceStep(ymax - ymin, aspectTicks(spec, Math.max(3, Math.round(area.h / 76)))) } : niceDomain(ymin, ymax, aspectTicks(spec, Math.max(3, Math.round(area.h / 76))), { integer: intY });
  const yTicksArr = stream ? [] : (yLog ? log(nd.min, nd.max, 0, 1) : linear(nd.min, nd.max, 0, 1)).ticks(nd.step);
  // `yFormat`: las marcas del eje y, aparte de `format` (rótulos finales y tooltip).
  const axisFmt = spec.yFormat !== undefined ? makeFormat(spec.yFormat, locale, rawY) : fmt;
  const tickF = yLog ? (v) => axisFmt.tick(v, v)(v) : axisFmt.tick(nd.step, yTicksArr);
  let leftM = yAxisMargin(yTicksArr, tickF, theme, inside);
  let yTop = area.y + yAxisTop(theme, inside) + (spec.yLabel ? 16 : 0);
  let padB = 24 * ctx.textScale + (spec.xLabel ? 16 * ctx.textScale : 0);
  // Escala x
  let x0 = xsAll[0], x1 = xsAll[xsAll.length - 1];
  if (xDom) [x0, x1] = xDom;
  // Un solo x: centrado, con media unidad a cada lado (media unidad de tiempo en fechas).
  const du = m.kind === 'date' ? dateUnit(xsAll) : null;
  const singleX = x0 === x1;
  if (singleX) { const hw = m.kind === 'date' ? halfUnit(du) : 0.5; x0 -= hw; x1 += hw; }
  const xLog = spec.xScale === 'log' && x0 > 0;

  // Marcas sueltas: las columnas tienen un ancho fijo (`barWidth`, achicado sólo
  // si dos vecinas se tocarían) y las series de un mismo x van lado a lado
  // alrededor de él. El trazado se encoge lo justo para que la primera y la
  // última no se salgan.
  const CG = 1.5;
  const innerW0 = Math.max(80, area.w - leftM - endW);
  const groupAt = new Map();
  if (loose) for (const l of m.lines) for (const p of l.points) if (Number.isFinite(p.y)) push(groupAt, p.x, l.key);
  const dotR = loose && !cols ? (+spec.dotRadius > 0 ? +spec.dotRadius : (M.pointRadius ?? 4) + 0.5) : 0;
  let barW = 0, half = 0;
  if (cols) {
    const maxG = Math.max(1, ...[...groupAt.values()].map((a) => a.length));
    let minDx = Infinity;
    for (let i = 1; i < xsAll.length; i++) minDx = Math.min(minDx, xsAll[i] - xsAll[i - 1]);
    const gapPx = Number.isFinite(minDx) && x1 > x0 ? (minDx * innerW0) / (x1 - x0) : innerW0 * 0.3;
    const want = +spec.barWidth > 0 ? +spec.barWidth : innerW0 < 420 ? 14 : 18;
    barW = Math.max(2, Math.min(want, (gapPx * 0.8 - (maxG - 1) * CG) / maxG));
    half = (maxG * barW + (maxG - 1) * CG) / 2;
  } else if (loose) half = dotR + 1;
  const inset = loose ? Math.ceil(half + 1) : 0;
  // Un panel que comparte x con barras (`_xSlots`): cada punto, sobre el centro de su barra.
  const slots = spec._xSlots && !singleX && !xLog ? spec._xSlots : null;
  const xScale = (a, b) => (slots ? slotScale(slots, a, b) : (xLog ? log : linear)(x0, x1, a + inset, b - inset));
  const halfAt = (xv) => { const n = groupAt.get(xv)?.length || 1; return cols ? (n * barW + (n - 1) * CG) / 2 : dotR; };

  // `spans`: un rótulo por tramo entre dos marcas seguidas (el promedio del
  // tramo, no un valor en algún año), bajo el eje: un corchete de marca a
  // marca y su texto, en filas si no caben lado a lado.
  const spanList = stack ? [] : spansOf(spec, m, focus, dashedSeries, locale);
  const spanSize = (theme.type?.axis ?? 12) - 0.5;
  const spanLH = spanSize * ctx.textScale + 2;
  const spanEdge = (xv) => (loose ? halfAt(xv) + 2 : 3);
  const layoutSpans = (xs, maxRows = Infinity) => {
    const ends = [];
    return spanList.map((sp) => {
      const a = xs(sp.from) + spanEdge(sp.from), b = Math.max(a + 1, xs(sp.to) - spanEdge(sp.to));
      let lines = String(sp.label).split('\n');
      if (lines.length === 1 && measure(lines[0], spanSize) > b - a && lines[0].includes(' ')) {
        const t = lines[0], mid = t.length / 2;
        let cut = -1;
        for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
        lines = [t.slice(0, cut), t.slice(cut + 1)];
      }
      const w = Math.max(...lines.map((t) => measure(t, spanSize)));
      const lx = Math.max(area.x, Math.min((a + b) / 2 - w / 2, area.x + area.w - w));
      // La primera fila libre (en un teléfono, con dos filas, se alternan);
      // si ninguna lo está, el texto no se escribe: quedan el corchete y su tooltip.
      let row = ends.findIndex((e) => lx >= e + 8);
      if (row < 0 && ends.length < maxRows) row = ends.length;
      if (row < 0) return { ...sp, a, b, lines, w, lx, row: -1 };
      ends[row] = Math.max(ends[row] ?? -Infinity, lx + w);
      return { ...sp, a, b, lines, w, lx, row };
    });
  };
  let spanRows = 0, spanRowH = 0, stripH = 0;
  const spanCap = area.w < 420 ? 2 : 3;
  if (spanList.length) {
    const approx = (xLog ? log : linear)(x0, x1, area.x + leftM + inset, area.x + leftM + innerW0 - inset);
    const est = layoutSpans(approx, spanCap);
    spanRows = Math.max(1, ...est.map((e) => e.row + 1));
    spanRowH = Math.max(...est.map((e) => e.lines.length)) * spanLH + 3;
    stripH = 12 + spanRows * spanRowH;
    // Sin alto fijo, el SVG crece lo que pide la franja: el trazado no se achica.
    if (spec.height === undefined) { frame.setHeight(frame.height + stripH); area.h += stripH; }
    padB += stripH;
  }

  // Categorías nominales: cada punto con su nombre, en varias líneas o girado,
  // y los puntos de los extremos entran lo justo para que quepan los suyos.
  let names = null, nameL = 0, nameR = 0;
  if (m.kind === 'category' && !singleX && !ordinalOrder(m.cats)) {
    const w = Math.max(80, area.w - leftM - endW), n = m.cats.length, size = theme.type?.axis ?? SIZES.axis;
    const st = w / Math.max(1, x1 - x0);
    if ((names = catLabels(m.cats, st, { size }))) {
      // Como en una banda: media distancia a la izquierda, y a la derecha lo que no cubra el rótulo final.
      const s = endW >= w / (n - 0.5) / 2 ? w / (n - 0.5) : (w + endW) / n;
      names = catLabels(m.cats, s, { size }) ?? names;
      nameL = Math.max(0, s / 2 - leftM);
      nameL += names.reach(nameL + leftM) * 1.15; // al entrar los puntos, el paso se angosta
      nameR = Math.max(0, s / 2 - endW);
      stripH += names.extra;
      if (spec.height === undefined) { frame.setHeight(frame.height + names.extra); area.h += names.extra; }
      padB += names.extra;
    }
  }

  const inner = { x: area.x + leftM, y: yTop, w: Math.max(80, area.w - leftM - endW), h: area.y + area.h - yTop - padB };
  frame.plotArea(inner);
  const yS = (yLog ? log : linear)(nd.min, nd.max, inner.y + inner.h, inner.y);
  if (spec._domains) { spec._domains.y = [nd.min, nd.max]; spec._domains.x = [x0, x1]; spec._domains.xs = { kind: m.kind, at: xsAll }; spec._domains.xBand = spanList.length ? 0 : (spec.xLabel ? 42 : 26); }

  // Con el eje y por dentro, si el primer punto choca con una etiqueta de marca,
  // el trazado arranca pasado la etiqueta más ancha.
  // Puntos: `points` sí/no para todas, o sólo para algunas series (una lista
  // de nombres o { serie: true }). `lineWidths: { serie: px }`: el grosor de
  // cada una (una media de período más gruesa que la serie anual).
  const autoDots = m.lines.every((l) => l.points.length <= 12) && m.lines.length <= 3 && !isArea;
  const pointsOpt = spec.points ?? spec.markers;
  const dotsOf = (k) => (Array.isArray(pointsOpt) ? pointsOpt.map(String).includes(k)
    : pointsOpt && typeof pointsOpt === 'object' ? !!pointsOpt[k] : pointsOpt ?? autoDots);
  const widthOf = (k, w) => { const v = spec.lineWidths && typeof spec.lineWidths === 'object' ? +spec.lineWidths[k] : NaN; return Number.isFinite(v) && v > 0 ? v : w; };
  let xPad = 0;
  // Un facet comparte el dominio x (`_xShared`): el eje y por dentro igual
  // reserva su lugar, y el facet iguala ese margen entre paneles (`_xPad`).
  if (isInside(theme, inside) && !singleX && (!spec.xDomain || spec._xShared)) {
    const boxes = tickBoxes(yTicksArr, yS, tickF, theme);
    const wMax = Math.max(0, ...boxes.map((b) => b.w));
    const xS0 = slots ? xScale(inner.x, inner.x + inner.w) : (xLog ? log : linear)(x0, x1, inner.x + nameL, inner.x + inner.w);
    const px0 = slots ? xS0(xsAll[0]) - inner.x : 0;
    for (const l of m.lines) {
      const r = loose ? half : dotsOf(l.key) ? (M.pointRadius ?? 4) : widthOf(l.key, M.lineWidth ?? 2.25) / 2 + 0.5;
      // Todo lo que la línea recorre bajo la columna de marcas: cada punto, el tramo que lo une al anterior y su banda.
      let prev = null, hit = false;
      for (const p of l.points) {
        if (hit) break;
        if (!Number.isFinite(p.y)) { prev = null; continue; }
        const px = xS0(p.x) + (slots ? 0 : inset), py = yS(p.y);
        const at = (qx, qy) => {
          // Una columna ocupa de su tope a la base: choca con cualquier etiqueta en ese alto.
          const [t0, t1] = cols ? [Math.min(qy, yS(0)), Math.max(qy, yS(0))] : [qy - r, qy + r];
          return hitsTicks(boxes, inner.x, qx - r, t0, t1);
        };
        hit = at(px, py) || (Number.isFinite(p.lo) && Number.isFinite(p.hi) && hitsTicks(boxes, inner.x, px, yS(p.hi), yS(p.lo)));
        if (prev && !loose) for (let i = 1, n = Math.min(60, Math.ceil((px - prev[0]) / 3)); i < n && !hit; i++) hit = at(prev[0] + ((px - prev[0]) * i) / n, prev[1] + ((py - prev[1]) * i) / n);
        if (px - r > inner.x + wMax + 1) break;
        prev = [px, py];
      }
      if (hit) xPad = Math.max(xPad, Math.min(wMax + 8 - px0, inner.w * 0.25));
    }
  }
  // El primer punto cabe entero: sin margen a la izquierda, el borde del dibujo lo cortaría.
  if (!loose && !singleX && !slots && m.lines.some((l) => dotsOf(l.key))) xPad = Math.max(xPad, (M.pointRadius ?? 4) + 1 - leftM - Math.max(0, area.x - (spec._inset?.[3] || 0)));
  if (spec._xPad > xPad) xPad = Math.min(spec._xPad, inner.w * 0.25);
  if (spec._domains) spec._domains.xPad = xPad;
  if (spec._measure) return frame.outline();
  const xS = xScale(inner.x + Math.max(xPad, nameL), inner.x + inner.w - nameR);
  // Formateadores creados una vez (no por punto).
  const xNumFmt = m.kind === 'number' ? makeFormat(spec.xFormat, locale, xsAll) : null;
  const xFmt = (xv) => {
    // `xFormat: "year"` en fechas: sólo el año (censos con fecha exacta, rotulados por su año).
    if (m.kind === 'date' && (spec.xFormat === 'year' || spec.xFormat?.type === 'year')) return String(new Date(xv).getUTCFullYear());
    if (m.kind === 'date') return formatDate(xv, du, locale);
    if (m.kind === 'category') return m.cats[xv];
    if (m.kind === 'year') return String(xv);
    return xNumFmt(xv);
  };
  let xItems, xSteps;
  if (singleX) {
    xItems = [{ pos: xS(xsAll[0]), label: xFmt(xsAll[0]) }];
  } else if (m.kind === 'date') {
    const tt = timeTicks(x0, x1, Math.max(2, Math.floor(inner.w / 86)), locale);
    xItems = tt.ticks.map((t) => ({ pos: xS(t.value), label: t.label }));
    xSteps = calendarSteps(tt.unit, tt.every);
  } else if (m.kind === 'category') {
    xItems = m.cats.map((c, i) => ({ pos: xS(i), label: c })).filter((it, i) => xsAll.includes(i) && i >= x0 && i <= x1);
  } else if (xLog) {
    const lf = makeFormat(spec.xFormat, locale, xsAll);
    xItems = xS.ticks().map((t) => ({ pos: xS(t), label: lf.tick(t, t)(t) }));
  } else {
    let st = niceStep(x1 - x0, Math.max(2, Math.floor(inner.w / 78)));
    const ints = xsAll.every(Number.isInteger);
    // Pasos 1/2/5/10 (2,5 → 2, no 3: sin años impares 2001, 2004…).
    if (m.kind === 'year' || ints) st = intStep(st);
    const xMaxAbs = Math.max(Math.abs(xsAll[0]), Math.abs(xsAll[xsAll.length - 1]));
    const tf = m.kind === 'year' ? (v) => String(v) : makeFormat(spec.xFormat ?? (ints && xMaxAbs < 1e4 ? 'integer' : undefined), locale, xsAll).tick(st);
    xItems = xS.ticks(st).map((t) => ({ pos: xS(t), label: tf(t) }));
  }
  // `xTicks: "data"`: una marca en cada x con dato (los años de los censos), no
  // pasos redondos; xLabels ralea igual si chocan.
  if (spec.xTicks === 'data' && !singleX && m.kind !== 'category') xItems = xsAll.filter((xv) => xv >= x0 && xv <= x1).map((xv) => ({ pos: xS(xv), label: xFmt(xv) }));

  const body = [];
  const yTicks = stream ? [] : yS.ticks(nd.step);
  body.push(yGrid(yTicks, yS, inner, theme, { baseline: zero && !stream ? 0 : NaN }));
  if (spec.yLabel && !ctx.noY) body.push(text(area.x, area.y + 10, spec.yLabel, { fill: theme.lede, fontSize: theme.type?.axis ?? 12, fontWeight: 500 }));
  body.push(names ? names.draw((i) => xS(i), inner.y + inner.h + 18, theme) : xLabels(xItems, inner, theme, { y: inner.y + inner.h + 18, size: theme.type?.axis, steps: xSteps }));
  if (spec.xLabel && !ctx.noX) body.push(text(inner.x + inner.w, inner.y + inner.h + 36 + (names?.extra ?? 0), spec.xLabel, { fill: theme.lede, fontSize: theme.type?.axis ?? 12, fontWeight: 500, textAnchor: 'end' }));
  if (spanList.length) {
    // Corchetes de marca a marca bajo el eje, y el texto de cada tramo debajo.
    const sy = inner.y + inner.h + (names?.extra ?? 0) + 24 * ctx.textScale + (spec.xLabel ? 16 * ctx.textScale : 0) + 4;
    for (const sp of layoutSpans(xS, spanRows)) {
      const top = sy + 7 + sp.row * spanRowH;
      const parts = [el('path', { d: `M${sp.a.toFixed(1)},${sy}V${sy + 4}H${sp.b.toFixed(1)}V${sy}`, fill: 'none', stroke: theme.muted, strokeWidth: 1 })];
      if (sp.row < 0) { body.push(g({ class: 'pa-span', 'data-tip': `${xFmt(sp.from)}–${xFmt(sp.to)}\n${sp.lines.join(' ')}` }, parts)); continue; }
      if (sp.row) { const lxm = Math.max(sp.lx + 2, Math.min((sp.a + sp.b) / 2, sp.lx + sp.w - 2)); parts.push(el('line', { x1: +lxm.toFixed(1), x2: +lxm.toFixed(1), y1: sy + 4, y2: top - 1, stroke: theme.muted, strokeWidth: 0.75, opacity: 0.7 })); }
      sp.lines.forEach((t, i) => parts.push(text(+sp.lx.toFixed(1), +(top + spanSize * 0.8 * ctx.textScale + i * spanLH).toFixed(1), t, { fill: theme.lede, fontSize: spanSize })));
      body.push(g({ class: 'pa-span', 'data-tip': `${xFmt(sp.from)}–${xFmt(sp.to)}\n${sp.lines.join(' ')}` }, parts));
    }
  }

  // Por dónde pasan las líneas (puntos en pantalla, con intermedios cada ~6 px):
  // los rótulos de anotaciones y líneas de referencia buscan un lugar libre.
  let occCache = null;
  const occ = () => {
    if (occCache) return occCache;
    occCache = [];
    const total = m.lines.reduce((a, l) => a + l.points.length, 0);
    const stride = Math.max(1, Math.ceil(total / 20000));
    for (const l of m.lines) {
      let prev = null;
      for (let i = 0; i < l.points.length; i += stride) {
        const p = l.points[i];
        if (!Number.isFinite(p.y)) { prev = null; continue; }
        const q = [xS(p.x), yS(p.y)];
        if (prev) {
          const n = Math.min(24, Math.floor(Math.hypot(q[0] - prev[0], q[1] - prev[1]) / 6));
          for (let j = 1; j < n; j++) occCache.push([prev[0] + ((q[0] - prev[0]) * j) / n, prev[1] + ((q[1] - prev[1]) * j) / n]);
        }
        occCache.push(q);
        prev = q;
      }
    }
    return occCache;
  };

  // Anotaciones verticales (eventos). Los rótulos que chocarían bajan a la
  // fila siguiente (14 px) y no tapan la etiqueta de la marca superior.
  const placedAnn = [];
  if (isInside(theme, inside) && yTicks.length) {
    const tTop = yTicks.reduce((a, b) => (yS(b) < yS(a) ? b : a));
    const ty = Math.round(yS(tTop)) + 0.5 - 5 * Math.max(1, ctx.textScale * 0.8);
    placedAnn.push([inner.x, ty - (theme.type?.axis ?? 12) * ctx.textScale, inner.x + measure(tickF(tTop), theme.type?.axis ?? 12) + 2, ty + 2]);
  }
  // `xBands: [{ from, to, label }]`: tramos del eje sombreados detrás de todo
  // (los meses sobre los que se lee una cifra, un período de gobierno).
  const atX = (q) => (m.kind === 'category' ? m.catIndex(q) : optionX(q, m.kind));
  const xBands = [].concat(spec.xBands || []);
  const starts = xBands.map((b) => { const a = atX(b.from), z = atX(b.to ?? b.from); return xS(Math.max(x0, Math.min(a, z))); });
  for (const xb of [...xBands].reverse()) {
    const v = atX;
    let a0 = v(xb.from), a1 = v(xb.to ?? xb.from);
    if (!Number.isFinite(a0) || !Number.isFinite(a1)) continue;
    if (a1 < a0) [a0, a1] = [a1, a0];
    a0 = Math.max(a0, x0); a1 = Math.min(a1, x1);
    if (a1 < a0) continue;
    const px0 = xS(a0), px1 = Math.max(xS(a1), px0 + 2);
    const parts = [el('rect', { x: +px0.toFixed(2), y: inner.y, width: +(px1 - px0).toFixed(2), height: inner.h, fill: xb.color || theme.tint, opacity: xb.color ? 0.18 : 0.7 })];
    if (xb.label) {
      // Un tramo angosto deja seguir su rótulo hasta el tramo siguiente o el borde.
      const stop = Math.min(inner.x + inner.w, ...starts.filter((s) => s > px0 + 1));
      const lab = truncate(String(xb.label), Math.max(40, px1 - px0 - 8, stop - px0 - 8), 11);
      parts.push(text(px0 + 4, inner.y + 12, lab, { fill: theme.muted, fontSize: 11 }));
      placedAnn.push([px0 + 2, inner.y + 2, px0 + 6 + measure(lab, 11), inner.y + 15]);
    }
    body.unshift(g({ class: 'pa-xband' }, parts));
  }
  // Una línea de referencia sólo con `x` (la ley de 2020) es un evento más.
  const annots = [...objList(spec.annotations), ...objList(spec.refLines).filter((r) => !blank(r.x) && blank(r.y) && blank(r.value))];
  // Las líneas de los otros eventos: un rótulo no debe quedar cruzado por ellas.
  const annotX = annots.filter((a) => blank(a.to)).map((a) => Math.round(xS(atX(a.x))) + 0.5);
  let occTop = null; // los rótulos sólo van en las seis filas de arriba
  for (const a of annots) {
    const av = atX;
    let xv = av(a.x);
    // `to`: un tramo (una guerra entre dos censos), sombreado y con su rótulo al
    // comienzo, sin truncar; sin `to`, una línea en ese x.
    const ranged = a.to !== undefined && a.to !== null;
    if (ranged) {
      let xe = av(a.to);
      if (!Number.isFinite(xv) || !Number.isFinite(xe)) continue;
      if (xe < xv) [xv, xe] = [xe, xv];
      xv = Math.max(xv, x0); xe = Math.min(xe, x1);
      if (xe < xv) continue;
      const pa = xS(xv), pb = Math.max(xS(xe), pa + 2);
      body.unshift(el('rect', { class: 'pa-xband', x: +pa.toFixed(2), y: inner.y, width: +(pb - pa).toFixed(2), height: inner.h, fill: a.color || theme.tint, opacity: a.color ? 0.18 : 0.7 }));
    } else if (!Number.isFinite(xv) || xv < x0 || xv > x1) continue;
    const px = Math.round(xS(xv)) + 0.5;
    if (!ranged) body.push(el('line', { x1: px, x2: px, y1: inner.y, y2: inner.y + inner.h, stroke: theme.muted, strokeWidth: 1, opacity: 0.8 }));
    if (a.label) {
      const w = measure(a.label, 11.5, 500);
      // Candidatos: a la derecha de la línea (o a la izquierda si no cabe), en
      // filas de 14 px desde arriba. Gana el que no choca con otro rótulo y
      // tapa menos línea de datos; a igualdad, el más alto y a la derecha.
      const sides = [];
      if (px + 5 + w <= inner.x + inner.w) sides.push(false);
      if (px - 5 - w >= area.x) sides.push(true);
      if (!sides.length) sides.push(true);
      const pts = occTop ??= occ().filter((q) => q[1] <= inner.y + 80);
      let best = null;
      for (let row = 0; row < 6; row++) {
        const ay = inner.y + 4 + row * 14;
        if (ay + 3 > inner.y + inner.h) break;
        for (const right of sides) {
          const ax = right ? Math.max(px - 5, area.x + w) : px + 5;
          const box = [(right ? ax - w : ax) - 2, ay - 10, (right ? ax : ax + w) + 2, ay + 3];
          if (placedAnn.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
          let hits = 0;
          for (const ox of annotX) if (ox !== px && ox > box[0] && ox < box[2]) hits += 3;
          for (const [qx, qy] of pts) if (qx >= box[0] && qx <= box[2] && qy >= box[1] - 2 && qy <= box[3] + 2) hits++;
          const score = hits * 10 + row + (right ? 0.5 : 0);
          if (!best || score < best.score) best = { score, ax, ay, right, box };
        }
        if (best && best.score < 1) break;
      }
      if (!best) { const right = sides[0]; const ax = right ? Math.max(px - 5, area.x + w) : px + 5; best = { ax, ay: inner.y + 4, right, box: [ax, 0, ax, 0] }; }
      placedAnn.push(best.box);
      body.push(text(best.ax, best.ay, a.label, { fill: theme.lede, fontSize: 11.5, fontWeight: 500, textAnchor: best.right ? 'end' : 'start', ...halo(theme) }));
    }
  }

  // Tramo proyectado: banda suave de fondo con su rótulo, desde el último dato firme.
  let cutX = null;
  if (fromT) {
    const firm = xsAll.filter((xv) => !fromT(xv));
    const startX = firm.length ? firm[firm.length - 1] : xsAll.find((xv) => fromT(xv));
    if (startX !== undefined && xsAll.some((xv) => fromT(xv)) && startX <= x1) {
      cutX = Math.max(inner.x, xS(Math.max(startX, x0)));
      body.push(el('rect', { x: cutX, y: inner.y, width: Math.max(0, inner.x + inner.w - cutX), height: inner.h, fill: theme.tint, opacity: 0.55, 'pointer-events': 'none' }));
      body.push(el('line', { x1: cutX, x2: cutX, y1: inner.y, y2: inner.y + inner.h, stroke: theme.muted, strokeWidth: 1, strokeDasharray: '2 3', opacity: 0.8 }));
      const dw = measure(dashedLabel, 11.5, 500), dy = [0, 14, 28].find((q) => !placedAnn.some((b) => cutX + 4 < b[2] && cutX + 8 + dw > b[0] && inner.y + q < b[3] && inner.y + 13 + q > b[1])) ?? 0;
      if (spec.dashedLabel !== false) body.push(text(cutX + 6, inner.y + 11 + dy, dashedLabel, { fill: theme.muted, fontSize: 11.5, fontWeight: 500, ...halo(theme) }));
    }
  }
  // Con xDomain/yDomain los datos fuera del rango no se salen del área de trazado.
  const clipD = spec.xDomain || spec.yDomain ? chartId(spec, 'clip') : null;
  // Recortes para pintar áreas: firme a la izquierda de cutX, rayado a la derecha.
  const clipL = `${gidD}-l`, clipR = `${gidD}-r`;

  // Trazos
  // Orden de dibujo: atenuadas, luego las grises de desborde (9.ª en adelante), luego las de color.
  const grays = new Set([theme.other, ...(Array.isArray(theme.others) ? theme.others : [])]);
  const rank = (l) => (!focus(l.key) ? 0 : multi && grays.has(cmap.get(l.key)) && !spec.colors?.[l.key] ? 1 : 2);
  const ordered = [...m.lines].sort((a, b) => rank(a) - rank(b));
  const curve = (spec.curve ?? (stream ? 'smooth' : null)) === 'smooth' ? monotonePath : spec.curve === 'step' ? stepPath : linearPath;
  // El mismo trazo de derecha a izquierda, para cerrar una banda o la base de una capa.
  const back = curve === stepPath ? (pts) => pts.map(([x, y], i) => (i ? `V${r1(y)}H${r1(x)}` : `M${r1(x)},${r1(y)}`)).join('') : curve === monotonePath ? monotonePath : (pts) => polyline(pts);
  const drawOrder = stack ? [...m.lines].reverse() : ordered;
  // Detrás de un panel, las líneas de los demás, en lana (facet.js).
  if (spec._ghosts && m.kind !== 'category' && !stack && !loose) {
    const others = spec._ghosts.flatMap((data) => prepareLine({ ...spec, data, _ghosts: undefined }).lines)
      .flatMap((l) => splitGaps(l.points.filter((p) => p.x >= x0 && p.x <= x1), xS, yS)).filter((sg) => sg.length > 1)
      .map((sg) => el('path', { d: curve(sg.map(([x, y]) => [x, y])), fill: 'none', stroke: theme.dim, strokeWidth: 1.25, strokeLinejoin: 'round' }));
    body.push(g({ class: 'pa-ghosts', 'pointer-events': 'none', ...(spec.xDomain || spec.yDomain ? { 'clip-path': `url(#${chartId(spec, 'clip')})` } : {}) }, others));
  }
  const lw = M.lineWidth ?? 2.25;
  const maxPts = Math.max(64, Math.round(2 * inner.w));
  const gid = chartId(spec, 'grad');
  let defs = '';
  // Con dominio dado (paneles con escala compartida) cuenta el dominio, no los datos del panel.
  const washSingle = !multi && !isArea && !loose && spec.fill !== false && !m.errorbar && (zero || (nd.min <= 0 && yLo >= 0));
  for (const l of drawOrder) {
    const c = colorOf(l.key);
    // Más de 2 puntos por píxel: LTTB (mantiene la forma, picos incluidos).
    const segs = splitGaps(l.points, xS, yS).map((sg) => (sg.length > maxPts ? lttb(sg, maxPts) : sg));
    if (!segs.length) continue;
    // Un solo x en un área: una columna centrada (si no, el área no tendría ancho).
    const aw = Math.min(inner.w * 0.2, 40);
    const segsA = singleX ? segs.map((sg) => (sg.length === 1 ? [[sg[0][0] - aw, sg[0][1], sg[0][2]], [sg[0][0] + aw, sg[0][1], sg[0][2]]] : sg)) : segs;
    const parts = [];
    // Banda de confianza (seaborn): antes de la línea, mismo tono.
    if (m.errorbar && !stack) {
      let bpts = l.points.filter((p) => Number.isFinite(p.lo) && Number.isFinite(p.hi));
      if (bpts.length > maxPts) bpts = lttb(bpts.map((p) => [xS(p.x), yS(p.y), p]), maxPts).map((q) => q[2]);
      // Donde la línea se corta, la banda también.
      const cuts = l.points.filter((p) => !Number.isFinite(p.y)).map((p) => p.x), runs = [];
      bpts.forEach((p, i) => { if (!i || cuts.some((c) => c > bpts[i - 1].x && c < p.x)) runs.push([]); runs[runs.length - 1].push(p); });
      for (const run of runs) if (run.length > 1) {
        const up = run.map((p) => [xS(p.x), yS(p.hi)]);
        const dn = run.map((p) => [xS(p.x), yS(p.lo)]).reverse();
        parts.push(el('path', { d: curve(up) + 'L' + back(dn).slice(1) + 'Z', fill: c, fillOpacity: focus(l.key) ? M.bandOpacity ?? 0.16 : 0.06, stroke: 'none' }));
      }
    }
    if (isArea || washSingle) {
      if (washSingle) {
        defs += el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, [el('stop', { offset: '0%', stopColor: c, stopOpacity: 0.22 }), el('stop', { offset: '100%', stopColor: c, stopOpacity: 0 })]);
      }
      for (const sgm of segsA) {
        const top = curve(sgm.map(([a, b]) => [a, b]));
        const base0 = yS(Math.max(nd.min, 0));
        const bottom = stack ? sgm.map(([a, , p]) => [a, yS(p.y0)]).reverse() : [[sgm[sgm.length - 1][0], base0], [sgm[0][0], base0]];
        // La base de un tramo apilado sigue la misma curva que el tope del de abajo.
        const d = top + 'L' + (stack ? back(bottom) : polyline(bottom)).slice(1) + 'Z';
        const areaAttrs = { d, fill: washSingle ? `url(#${gid})` : c, fillOpacity: washSingle ? 1 : stack ? 0.9 : M.areaOpacity ?? 0.12, stroke: stack ? theme.surface : 'none', strokeWidth: stack ? 1.5 : 0 };
        const hatchedArea = stack || dashedSeries(l.key);
        if (cutX !== null && hatchedArea) {
          // Área apilada o serie punteada: el tramo proyectado va rayado en su color.
          parts.push(el('path', { ...areaAttrs, 'clip-path': `url(#${clipL})` }));
          parts.push(el('path', { ...areaAttrs, fill: H.fill(c), fillOpacity: stack ? 0.95 : 0.5, 'clip-path': `url(#${clipR})` }));
        } else if (dashedSeries(l.key) && !washSingle) parts.push(el('path', { ...areaAttrs, fill: H.fill(c), fillOpacity: stack ? 0.95 : 0.5 }));
        else parts.push(el('path', areaAttrs));
      }
    }
    const sw = focus(l.key) ? (hl ? widthOf(l.key, lw) + 0.75 : widthOf(l.key, lw)) : 1.5;
    const lineAttrs = { fill: 'none', stroke: c, strokeWidth: sw, strokeLinejoin: 'round', strokeLinecap: 'round' };
    const dashAttrs = { ...lineAttrs, strokeDasharray: DASH.line };
    if (!stack && !loose) for (const sgm of segs) {
      if (dashedSeries(l.key)) { parts.push(el('path', { d: curve(sgm.map(([a, b]) => [a, b])), ...dashAttrs })); continue; }
      // Tramo firme sólido y tramo proyectado discontinuo, unidos en el último dato firme.
      const k = fromT ? sgm.findIndex(([, , p]) => fromT(p.x)) : -1;
      if (k < 0) parts.push(el('path', { d: curve(sgm.map(([a, b]) => [a, b])), ...lineAttrs }));
      else {
        if (k > 0) parts.push(el('path', { d: curve(sgm.slice(0, k).map(([a, b]) => [a, b])), ...lineAttrs }));
        const rest = sgm.slice(Math.max(0, k - 1));
        if (rest.length > 1) parts.push(el('path', { d: curve(rest.map(([a, b]) => [a, b])), ...dashAttrs }));
      }
    }
    const pts = segs.flat();
    // Puntos proyectados huecos: se ven como "todavía no medidos".
    const hollow = (p) => dashedSeries(l.key) || (fromT && fromT(p.x));
    const dot = ([a, b, p], r) => el('circle', { cx: a, cy: b, r, ...(hollow(p) ? { fill: theme.surface, stroke: c, strokeWidth: 1.75 } : { fill: c, stroke: theme.surface, strokeWidth: M.ring ?? 2 }) });
    if (cols) for (const [a, , p] of pts) {
      // Columna desde cero, de ancho fijo; las series del mismo x, lado a lado.
      const grp = groupAt.get(p.x) || [l.key];
      const cx = a + (grp.indexOf(l.key) - (grp.length - 1) / 2) * (barW + CG);
      const y0 = yS(0), y1 = yS(p.y);
      const attrs = hollow(p) ? dashedAttrs(H, c) : { fill: c };
      parts.push(el('path', { d: barPath(cx - barW / 2, Math.min(y0, y1), barW, Math.abs(y0 - y1), p.y < 0 ? 'down' : 'up', Math.min(M.barRadius ?? 4, barW / 4)), ...attrs }));
    } else if (loose) for (const q of pts) {
      // Hueco y sin relleno, un poco mayor: rodea a la marca firme del mismo x
      // (preliminar y definitiva) en vez de taparla.
      if (hollow(q[2])) parts.push(el('circle', { cx: q[0], cy: q[1], r: dotR + 1.5, fill: 'none', stroke: c, strokeWidth: 1.75, 'data-dashed': '1' }));
      else parts.push(dot(q, dotR));
    }
    else if (focus(l.key) && !stack) {
      if (dotsOf(l.key)) for (const q of pts) parts.push(dot(q, (M.pointRadius ?? 4) - 0.5));
      // Punto aislado entre vacíos: sin marcador sería un trazo de largo cero (invisible).
      else for (const sg of segs) if (sg.length === 1 && sg[0] !== pts[pts.length - 1]) parts.push(dot(sg[0], (M.pointRadius ?? 4) - 0.5));
    }
    if (focus(l.key) && !stack && !loose) { const q = pts.findLast((t) => t[2].x === lastOf(l)?.x) ?? pts[pts.length - 1]; parts.push(dot(q, (M.pointRadius ?? 4) + 0.5)); }
    body.push(g({ class: 'pa-m', 'data-series': l.key, ...(clipD ? { 'clip-path': `url(#${clipD})` } : {}), ...(dashedSeries(l.key) ? { 'data-dashed': '1' } : {}) }, parts));
  }

  body.push(refLinesY(refs, yS, inner, theme, fmt, { avoid: refs.length ? occ() : null }));
  body.push(yTickLabels(yTicks, yS, inner, theme, tickF, { inside }));

  // Etiquetas finales con separación vertical y líneas guía.
  if (labeled.length) {
    let labs = labeled.map((l) => {
      const last = lastOf(l);
      const t = endText(l);
      const yy0 = stack ? yS((last.y + last.y0) / 2) : yS(last.y);
      const yy = Math.min(inner.y + inner.h, Math.max(inner.y, yy0)); // fuera del dominio y: pegada al borde
      // Un solo x en área: la guía parte del borde derecho de la columna, no la cruza.
      const px = xS(last.x) + (singleX && isArea ? Math.min(inner.w * 0.2, 40) : 0);
      return { ...t, key: l.key, y: yy, y0: yy, px, color: colorOf(l.key), dim: !focus(l.key) };
    }).sort((a, b) => a.y0 - b.y0);
    const lbBottom = inner.y + inner.h + 4;
    dodge1D(labs, lh, inner.y + lh / 2 - 4, lbBottom);
    // Si aun así no caben, se omiten antes que salirse del SVG.
    labs = labs.filter((lb) => lb.y <= lbBottom + 0.5);
    // Guía también si la serie termina antes del borde derecho (si no, la etiqueta queda suelta).
    // Sobre casillas (`_xSlots`), el borde es el último punto: medio casillero más allá no hay línea.
    const edge = slots ? xS(xsAll[xsAll.length - 1]) : inner.x + inner.w;
    const early = (lb) => lb.px < edge - 2;
    const anyMoved = labs.some((lb) => Math.abs(lb.y - lb.y0) > 1.5 || early(lb));
    // Un solo x (sin área): el rótulo va junto al punto, sin una guía hasta el borde.
    const beside = singleX && !isArea;
    const lx = beside ? labs[0].px + (labs.some((lb) => Math.abs(lb.y - lb.y0) > 1.5) ? 16 : 9) : edge + (anyMoved || stack ? 16 : 9);
    for (const lb of labs) {
      const tparts = [];
      if (Math.abs(lb.y - lb.y0) > 1.5 || stack || (early(lb) && !beside)) {
        const sx = lb.px + (stack ? 2 : 7);
        tparts.push(el('path', { d: `M${sx.toFixed(1)},${lb.y0.toFixed(1)}L${(lx - 9).toFixed(1)},${lb.y0.toFixed(1)}L${(lx - 4).toFixed(1)},${lb.y.toFixed(1)}`, fill: 'none', stroke: stack ? theme.muted : lb.color, strokeWidth: 1, opacity: 0.7,
          // Una serie que terminó antes: guía punteada, para que no parezca que siguió constante.
          ...(!stack && early(lb) && !beside ? { strokeDasharray: '1 4', strokeLinecap: 'round' } : {}) }));
      }
      if (lb.name) {
        // La etiqueta lleva el color de su línea (versión legible), así se conecta sin leyenda.
        // Las atenuadas (`highlight`), en gris y sin negrita: nombradas, pero detrás.
        const tc = lb.dim ? theme.muted : readable(lb.color, theme);
        tparts.push(text(lx, lb.y + 4, lb.name, { fill: tc, fontSize: labelSize, fontWeight: lb.dim ? 400 : 500 }));
        tparts.push(text(lx + measure(lb.name, labelSize, 500) * 1.04 + 6 * ctx.textScale, lb.y + 4, lb.val, { fill: tc, fontSize: labelSize, fontWeight: lb.dim ? 500 : 700 }));
      } else tparts.push(text(lx, lb.y + 4.5, lb.val, { fill: readable(lb.color, theme), fontSize: labelSize + 0.5, fontWeight: 700 }));
      body.push(g({ class: 'pa-endlabel' }, tparts));
    }
  }

  // Capa de interacción: crosshair con todos los valores en ese x.
  // Con más x que píxeles, una entrada por columna de píxel (la última).
  let crossXs = xsAll.filter((xv) => xv >= x0 && xv <= x1);
  if (crossXs.length > inner.w) {
    const byCol = new Map();
    for (const xv of crossXs) byCol.set(Math.round(xS(xv)), xv);
    crossXs = [...byCol.values()];
  }
  const focusLines = m.lines.filter((l) => focus(l.key)).map((l) => ({ l, at: new Map(l.points.map((q) => [q.x, q])) }));
  // El cambio desde el punto anterior, que el tooltip pone junto a cada valor.
  const steps = !spec.compact && crossXs.length > 1 && crossXs.length <= 400;
  const change = (now, was) => (Number.isFinite(now) && Number.isFinite(was) ? (Math.abs(now - was) < 1e-9 ? '=' : (now > was ? '+' : '') + fmt(now - was)) : undefined);
  const cross = crossXs.map((xv, i) => ({
    x: +xS(xv).toFixed(1),
    t: xFmt(xv) + (fromT && fromT(xv) ? ` · ${dashedLabel}` : ''),
    ...(steps && i ? { p: xFmt(crossXs[i - 1]) } : {}),
    v: focusLines.map(({ l, at }) => {
      const p = at.get(xv);
      if (!p || !Number.isFinite(stack ? p.v : p.y)) return null;
      const extra = Number.isFinite(p.lo) ? ` (${fmt(p.lo)}–${fmt(p.hi)})` : '';
      const q = steps && i ? at.get(crossXs[i - 1]) : null;
      const ch = q ? change(stack ? p.v : p.y, stack ? q.v : q.y) : undefined;
      return [multi ? l.key : m.seriesKeys[0], colorOf(l.key), +yS(p.y).toFixed(1), fmt(stack ? p.v : p.y) + extra, ...(ch === undefined ? [] : [ch])];
    }).filter(Boolean),
  }));
  if (spec.crosshair === false || spec.tooltip !== undefined) {
    // Sin runtime (una página con su propia capa de tooltips): una columna por x,
    // cada una con su `data-tip` — el x de encabezado y el valor de cada serie.
    const TT = tipper(spec, m.data, locale);
    // `compact`: las columnas en un grupo que lleva el relleno transparente
    // (se hereda) y la clase; cada <rect> sólo su posición y su tooltip.
    const lean = !!spec.compact;
    const cols = [];
    cross.forEach((c, j) => {
      const xa = j ? (cross[j - 1].x + c.x) / 2 : inner.x - 4;
      const xb = j < cross.length - 1 ? (c.x + cross[j + 1].x) / 2 : inner.x + inner.w + 4;
      const lines = c.v.map(([k, , , val]) => (multi || m.series ? `${k}: ${val}` : val));
      const t = TT(m.rowsAt.get(crossXs[j]) || [], c.t, ...lines);
      if (t) cols.push(el('rect', { class: lean ? null : 'pa-col', x: +xa.toFixed(2), y: inner.y, width: +Math.max(0, xb - xa).toFixed(2), height: inner.h, fill: lean ? null : 'transparent', 'data-tip': t }));
    });
    if (lean && cols.length) body.push(g({ class: 'pa-cols', fill: 'transparent' }, cols));
    else body.push(...cols);
  } else {
    body.push(el('rect', { class: 'pa-cross', x: inner.x - 4, y: inner.y, width: inner.w + 8, height: inner.h, fill: 'transparent', 'data-cross': json(cross), 'data-y0': inner.y, 'data-y1': inner.y + inner.h }));
  }

  const desc = describeLine(spec, m, fmt, xFmt, locale, cols ? 'column' : loose ? 'dot' : stream ? 'stream' : pct ? 'percent' : stack ? 'stack' : isArea ? 'area' : 'line')
    + refsText(refs, fmt, locale)
    + dashedText(dashedLabel, [...m.lines.map((l) => l.key).filter(dashedSeries), ...(fromT && xsAll.some(fromT) ? [T(locale, 'desde ', 'from ') + xFmt(xsAll.find(fromT))] : [])], locale);
  if (clipD) defs += el('clipPath', { id: clipD }, el('rect', { x: inner.x - 6, y: inner.y - 6, width: inner.w + 12, height: inner.h + 12 }));
  if (cutX !== null) defs += el('clipPath', { id: clipL }, el('rect', { x: 0, y: 0, width: cutX, height: frame.height })) + el('clipPath', { id: clipR }, el('rect', { x: cutX, y: 0, width: frame.width, height: frame.height }));
  return frame.finish(body, { desc, type: isArea ? 'area' : 'line', defs: defs + H.defs() });
}

/**
 * Largest-Triangle-Three-Buckets: reduce [[px, py, p], ...] a `n` puntos
 * conservando la forma visual (primero y último siempre incluidos).
 */
export function lttb(pts, n) {
  const len = pts.length;
  if (n >= len || n < 3) return pts;
  const out = [pts[0]];
  const every = (len - 2) / (n - 2);
  let a = 0;
  for (let i = 0; i < n - 2; i++) {
    const s0 = Math.floor((i + 1) * every) + 1, s1 = Math.min(len, Math.floor((i + 2) * every) + 1);
    let ax = 0, ay = 0;
    for (let j = s0; j < s1; j++) { ax += pts[j][0]; ay += pts[j][1]; }
    const cnt = Math.max(1, s1 - s0);
    ax /= cnt; ay /= cnt;
    const r0 = Math.floor(i * every) + 1, r1 = Math.floor((i + 1) * every) + 1;
    const [px, py] = pts[a];
    let best = -1, bi = r0;
    for (let j = r0; j < r1; j++) {
      const ar = Math.abs((px - ax) * (pts[j][1] - py) - (px - pts[j][0]) * (ay - py));
      if (ar > best) { best = ar; bi = j; }
    }
    out.push(pts[bi]);
    a = bi;
  }
  out.push(pts[len - 1]);
  return out;
}

function splitGaps(points, xS, yS) {
  const segs = [];
  let cur = [];
  for (const p of points) {
    if (Number.isFinite(p.y)) cur.push([xS(p.x), yS(p.y), p]);
    else if (cur.length) { segs.push(cur); cur = []; }
  }
  if (cur.length) segs.push(cur);
  return segs;
}

// Un decimal basta en trazados (0,05 px): SVG más liviano con muchos puntos.
function linearPath(pts) {
  return polyline(pts, 1);
}
function stepPath(pts) {
  return pts.map(([x, y], i) => (i ? `H${r1(x)}V${r1(y)}` : `M${r1(x)},${r1(y)}`)).join('');
}

/** Curva monótona (no inventa máximos ni mínimos entre puntos). */
function monotonePath(pts) {
  const n = pts.length;
  if (n < 3) return linearPath(pts);
  const dx = [], dy = [], s = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    dy.push(pts[i + 1][1] - pts[i][1]);
    s.push(dy[i] / (dx[i] || 1));
  }
  const t = [s[0]];
  for (let i = 1; i < n - 1; i++) t.push(s[i - 1] * s[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / s[i - 1] + (dx[i] + 2 * dx[i - 1]) / s[i]));
  t.push(s[n - 2]);
  let d = 'M' + r1(pts[0][0]) + ',' + r1(pts[0][1]);
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${r1(pts[i][0] + h)},${r1(pts[i][1] + h * t[i])} ${r1(pts[i + 1][0] - h)},${r1(pts[i + 1][1] - h * t[i + 1])} ${r1(pts[i + 1][0])},${r1(pts[i + 1][1])}`;
  }
  return d;
}

/**
 * `spans`: los tramos entre marcas seguidas. Una lista [{ from, to, label }]
 * va tal cual; `true` / "rate" escribe el cambio promedio por unidad de x (por
 * año en años y fechas), "change" la diferencia entera, sobre la primera serie
 * firme (no punteada) en foco.
 */
function spansOf(spec, m, focus, dashedSeries, locale) {
  const sp = spec.spans;
  if (!sp) return [];
  const xv = (q) => (m.kind === 'category' ? m.catIndex(q) : optionX(q, m.kind));
  if (Array.isArray(sp)) return sp.map((s) => {
    let a = xv(s.from), b = xv(s.to);
    if (b < a) [a, b] = [b, a];
    return { from: a, to: b, label: s.label ?? '' };
  }).filter((s) => Number.isFinite(s.from) && Number.isFinite(s.to) && s.to > s.from && s.label !== '');
  const base = m.lines.find((l) => focus(l.key) && !dashedSeries(l.key)) || m.lines[0];
  const pts = base.points.filter((p) => Number.isFinite(p.y));
  const change = sp === 'change';
  const growth = sp === 'growth';
  const perYear = m.kind === 'year' || m.kind === 'date';
  const vals = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = m.kind === 'date' ? (b.x - a.x) / 31557600000 : b.x - a.x;
    // Crecimiento: la tasa media anual compuesta, (b / a)^(1 / años) − 1; sin
    // sentido si un extremo no es positivo (ese tramo queda sin rótulo).
    vals.push(change ? b.y - a.y : growth ? (a.y > 0 && b.y > 0 && dx > 0 ? Math.pow(b.y / a.y, 1 / dx) - 1 : NaN) : (b.y - a.y) / dx);
  }
  if (growth) {
    const unitG = perYear ? T(locale, ' al año', ' a year') : '';
    return vals.map((v, i) => ({ from: pts[i].x, to: pts[i + 1].x, label: Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + formatNumber(Math.abs(v) * 100, 1, locale) + T(locale, '\u00a0%', '%') + unitG : '' })).filter((s) => s.label);
  }
  // Enteros para los grandes; un +0,35 junto a un +120 no se redondea a cero.
  const fi = makeFormat(spec.format ?? 'integer', locale, vals), fn = makeFormat(spec.format ?? 'number', locale, vals), big = vals.some((v) => Math.abs(v) >= 100);
  const f = (v) => (big && (v === 0 || Math.abs(v) >= 1) ? fi : fn)(v);
  const unit = change || !perYear ? '' : T(locale, ' al año', ' a year');
  return vals.map((v, i) => ({ from: pts[i].x, to: pts[i + 1].x, label: (v > 0 ? '+' : '') + f(v) + unit }));
}

const LINE_KIND = {
  line: ['Gráfico de líneas', 'Line chart', 'Gráfico de linhas', 'Courbes', 'Liniendiagramm'],
  area: ['Gráfico de áreas', 'Area chart', 'Gráfico de áreas', 'Aires', 'Flächendiagramm'],
  stack: ['Gráfico de áreas apiladas', 'Stacked area chart', 'Gráfico de áreas empilhadas', 'Aires empilées', 'Gestapeltes Flächendiagramm'],
  percent: ['Gráfico de áreas 100% apiladas', '100% stacked area chart', 'Gráfico de áreas 100% empilhadas', 'Aires empilées à 100%', 'Gestapeltes 100%-Flächendiagramm'],
  stream: ['Gráfico de río', 'Streamgraph', 'Gráfico de fluxo', 'Streamgraph', 'Streamgraph'],
  column: ['Columnas sueltas en sus fechas', 'Separate columns at their dates', 'Colunas soltas em suas datas', 'Colonnes isolées à leurs dates', 'Einzelne Säulen an ihren Daten'],
  dot: ['Puntos sueltos en sus fechas', 'Separate dots at their dates', 'Pontos soltos em suas datas', 'Points isolés à leurs dates', 'Einzelne Punkte an ihren Daten'],
};
const LINES_MAX = 6;

/** El periodo se dice una vez, al comienzo; después, de dónde a dónde va cada serie y su punto más alto (o más bajo) si no está en un extremo. */
function describeLine(spec, m, fmt, xFmt, locale = 'es', mark = 'line') {
  const val = (p) => p.v ?? p.y;
  const all = m.lines.map((l) => ({ key: l.key, pts: l.points.filter((p) => Number.isFinite(val(p))) })).filter((l) => l.pts.length);
  if (!all.length) return '';
  const last = (l) => val(l.pts[l.pts.length - 1]);
  // Muchas series: las destacadas y las que terminan más arriba; del resto, entre qué valores terminan.
  const hl = highlightSet(spec), many = all.length > LINES_MAX;
  const order = many || hl ? [...all].sort((a, b) => (hl ? hl.has(b.key) - hl.has(a.key) : 0) || (many ? last(b) - last(a) : 0)) : all;
  const shown = many ? order.slice(0, LINES_MAX - 1) : order, rest = order.slice(shown.length);
  const [x0, x1] = extent(all.flatMap((l) => [l.pts[0].x, l.pts[l.pts.length - 1].x]));
  const label = fieldName(spec.yLabel, typeof m.y === 'string' ? m.y : '', locale);
  // Una sola serie sin nombre propio ya se nombró en la primera oración.
  const own = all.length === 1 && (!m.series || all[0].key === humanize(m.y));
  const loose = mark === 'column' || mark === 'dot';
  const kind = say(locale, LINE_KIND[mark]) + (!label ? '' : loose ? `: ${label}` : say(locale, [' de {0}', ' of {0}', ' de {0}', ' : {0}', ': {0}'], label))
    + (spec.index ? say(locale, [', con el primer valor igual a 100', ', first value set to 100', ', com o primeiro valor igual a 100', ', premier valeur = 100', ', erster Wert = 100']) : '');
  const head = x0 === x1 ? `${kind}, ${xFmt(x0)}.` : say(locale, ['{0}, de {1} a {2}.', '{0}, {1} to {2}.', '{0}, de {1} a {2}.', '{0}, de {1} à {2}.', '{0}, {1} bis {2}.'], kind, xFmt(x0), xFmt(x1));
  const parts = shown.map(({ key, pts }) => {
    const a = pts[0], b = pts[pts.length - 1], va = val(a), vb = val(b);
    const name = own ? ' ' : ` ${key}: `;
    const at = (p, edge) => fmt(val(p)) + (p.x === edge ? '' : ` (${xFmt(p.x)})`);
    if (pts.length === 1) return ` ${key}: ${at(a, x0 === x1 ? x0 : null)}.`;
    // Desde un valor ≤ 0 la variación en % no dice nada; en porcentajes, sería un % de un %.
    const ch = va > 0 && vb >= 0 && fmt.type !== 'percent' ? ` (${deltaPct((vb - va) / va, locale, { signed: true })})` : '';
    const pick = (f) => pts.reduce((p, q) => (f(val(q), val(p)) ? q : p));
    const top = pick((q, p) => q > p), low = pick((q, p) => q < p);
    const inside = (p) => val(p) !== va && val(p) !== vb;
    const tail = pts.length < 3 ? '' : inside(top) ? say(locale, [', máximo {0} en {1}', ', peak {0} ({1})', ', máximo {0} em {1}', ', maximum {0} ({1})', ', Höchstwert {0} ({1})'], fmt(val(top)), xFmt(top.x))
      : inside(low) ? say(locale, [', mínimo {0} en {1}', ', low {0} ({1})', ', mínimo {0} em {1}', ', minimum {0} ({1})', ', Tiefstwert {0} ({1})'], fmt(val(low)), xFmt(low.x)) : '';
    return name + say(locale, own ? ['De {0} a {1}', 'From {0} to {1}', 'De {0} a {1}', 'De {0} à {1}', 'Von {0} auf {1}'] : ['de {0} a {1}', 'from {0} to {1}', 'de {0} a {1}', 'de {0} à {1}', 'von {0} auf {1}'], at(a, x0), at(b, x1)) + ch + tail + '.';
  });
  const ends = extent(rest.map(last));
  return head + parts.join('') + (rest.length ? say(locale, [
    ' Otras {0} series terminan entre {1} y {2}.', ' The other {0} series end between {1} and {2}.', ' Outras {0} séries terminam entre {1} e {2}.', ' Les {0} autres séries finissent entre {1} et {2}.', ' Die übrigen {0} Reihen enden zwischen {1} und {2}.',
  ], rest.length, fmt(ends[0]), fmt(ends[1])) : '');
}
