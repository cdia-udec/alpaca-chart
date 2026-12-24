// Sparkline: la forma de una serie, en su propia escala.
//
// Una línea de palabra: no responde «cuánto» (eso lo dice la cifra que va al
// lado) sino «cómo se movió». Por eso la escala va del mínimo al máximo de la
// serie, sin cero, sin ejes, sin grilla ni rótulos; cabe en una celda de tabla
// (108 × 26) y no tiene tamaño mínimo. Un punto marca el último valor. Con
// `series`, hasta unas pocas líneas comparten la misma escala. La línea llena
// la caja: sólo se descuenta medio trazo y el punto final donde cae.
import { tipper } from '../tooltip.js';
import { el, g, rd } from '../svg.js';
import { makeFormat, formatDate } from '../format.js';
import { dateUnit } from '../scale.js';
import { colorMap } from '../theme.js';
import { extent } from '../stats.js';
import { ensureData, requireField, uniq, num, fieldKind, xValue, inferXY, aggregate, push, PlotError } from '../data.js';
import { createFrame } from '../frame.js';
import { lttb } from './line.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName } from '../meta.js';

export function spark(spec, theme) {
  const locale = spec.locale || 'es';
  const data = ensureData(spec);
  const TT = tipper(spec, data, locale);
  const inf = inferXY(spec, data);
  const x = spec.x ?? inf.x;
  const y = (Array.isArray(spec.y) ? spec.y[0] : spec.y) ?? spec.value ?? inf.y;
  requireField(data, x, 'x');
  requireField(data, y, 'y');
  const series = spec.series ?? null;
  if (series) requireField(data, series, 'series');
  const kind = fieldKind(data, x);
  const cats = kind === 'category' ? uniq(data.map((r) => String(r[x]))) : null;
  const catPos = cats ? new Map(cats.map((c, i) => [c, i])) : null;
  const xv = (v) => (cats ? catPos.get(String(v)) ?? -1 : xValue(v, kind));
  const keys = series ? uniq(data.map((r) => String(r[series]))) : [String(y)];

  // Puntos por serie, ordenados por x; un y que no es número es un hueco.
  const xs = new Map(); // x numérico → rótulo original
  const lines = keys.map((k) => ({ key: k, pts: [] }));
  const byKey = new Map(lines.map((l) => [l.key, l]));
  for (const r of data) {
    const xn = xv(r[x]);
    if (!Number.isFinite(xn)) continue;
    xs.set(xn, xs.has(xn) ? xs.get(xn) : String(r[x]));
    byKey.get(series ? String(r[series]) : keys[0]).pts.push({ x: xn, y: num(r[y]) });
  }
  // Varias filas en un mismo x: un punto, como en `line` (la suma, o `aggregate`).
  for (const l of lines) {
    const at = new Map();
    for (const p of l.pts) push(at, p.x, p.y);
    l.pts = [...at].map(([xn, vs]) => ({ x: xn, y: aggregate(vs, spec.aggregate ?? 'sum') })).sort((a, b) => a.x - b.x);
  }
  const ys = lines.flatMap((l) => l.pts.map((p) => p.y)).filter(Number.isFinite);
  if (!ys.length) throw new PlotError(T(locale, 'La sparkline no tiene valores numéricos.', 'The sparkline has no numeric values.'), T(locale, `Revisa que "${y}" tenga números.`, `Check that "${y}" holds numbers.`));
  const xKeys = [...xs.keys()].sort((a, b) => a - b);

  const lw = spec.lineWidth ?? Math.min(theme.marks?.lineWidth ?? 2.25, 1.75);
  const dotR = spec.dot === false ? 0 : spec.dotRadius ?? lw + 0.9;
  // Sin margen propio: `padding` (si se da) es el aire alrededor del dibujo, y
  // adentro sólo se descuenta lo que la marca necesita para no cortarse.
  const frame = createFrame(spec, theme, { chrome: false, width: 120, height: 32, minWidth: 16, minHeight: 8, padding: 0 });
  const P = frame.padding;
  const box = { x: P.left, y: P.top, w: frame.width - P.left - P.right, h: frame.height - P.top - P.bottom };

  let [lo, hi] = extent(ys);
  if (spec.yDomain) [lo, hi] = spec.yDomain;
  // `zero: true`: el 0 entra en la escala (y el relleno llega hasta él).
  if (spec.zero === true) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const flat = hi === lo;
  const x0 = xKeys[0], x1 = xKeys[xKeys.length - 1];

  // El área de la línea: la caja entera menos medio trazo (la punta redonda)
  // y, sólo donde cae, el radio del punto final. A la izquierda nunca hay
  // punto; arriba y abajo, el punto pide aire sólo si el último valor está
  // cerca del borde: así la línea llega a ambos bordes y no queda una franja
  // muerta del ancho del punto.
  const half = lw / 2;
  const tOf = (v) => (flat ? 0.5 : (v - lo) / (hi - lo));
  const lastOf = (l) => l.pts.findLast((p) => Number.isFinite(p.y));
  const ends = dotR ? lines.map(lastOf).filter(Boolean) : [];
  const insL = half;
  const insR = Math.max(half, ...ends.map((p) => {
    const f = x1 === x0 ? 0 : (p.x - x0) / (x1 - x0);
    return f > 0 ? (dotR - (1 - f) * (box.w - insL)) / f : 0;
  }));
  let insT = half, insB = half;
  for (let k = 0; k < 2; k++) {
    for (const p of ends) {
      const t = Math.min(1, Math.max(0, tOf(p.y)));
      // y del punto = insT + (1 − t)·(alto − insT − insB); debe quedar a dotR de cada borde.
      if (t > 0) insT = Math.max(insT, (dotR - (1 - t) * (box.h - insB)) / t);
      if (t < 1) insB = Math.max(insB, (dotR - t * (box.h - insT)) / (1 - t));
    }
  }
  insT = Math.min(insT, box.h / 2); insB = Math.min(insB, box.h / 2);
  const area = { x: box.x + insL, y: box.y + insT, w: Math.max(0, box.w - insL - insR), h: Math.max(0, box.h - insT - insB) };
  const px = (v) => area.x + (x1 === x0 ? area.w / 2 : ((v - x0) / (x1 - x0)) * area.w);
  const py = (v) => (flat ? area.y + area.h / 2 : area.y + area.h - ((v - lo) / (hi - lo)) * area.h);
  // Base del relleno: el 0 si cae dentro de la escala; si no, el borde de la
  // caja del lado del 0 (abajo, salvo series negativas con `zero`), sin dejar
  // la franja de medio trazo sin pintar.
  const fillBase = lo < 0 && hi > 0 ? py(0) : spec.zero === true && hi <= 0 && lo < 0 ? box.y : box.y + box.h;

  const fmt = makeFormat(spec.format, locale, ys);
  const cmap = colorMap(keys, theme, spec.colors);
  const colorOf = (k) => (series ? cmap.get(k) : spec.colors?.[k] ?? (typeof spec.color === 'string' && spec.color.startsWith('#') ? spec.color : theme.categorical[0]));

  // `pathPrecision`: decimales del trazo (2 por omisión; 1 basta en una celda de tabla).
  const dp = Number.isInteger(spec.pathPrecision) ? Math.max(0, Math.min(3, spec.pathPrecision)) : 2;
  const r2 = (v) => rd(v, dp);
  const body = [];
  for (const l of lines) {
    const c = colorOf(l.key);
    // Tramos sin huecos.
    let segs = [];
    let cur = [];
    for (const p of l.pts) {
      if (Number.isFinite(p.y)) cur.push([px(p.x), py(p.y)]);
      else if (cur.length) { segs.push(cur); cur = []; }
    }
    if (cur.length) segs.push(cur);
    // Más de 2 puntos por píxel no se ven: misma forma, menos bytes.
    const most = Math.max(64, Math.round(2 * area.w));
    segs = segs.map((s) => (s.length > most ? lttb(s, most) : s));
    const d = segs.map((s) => 'M' + s.map(([a, b]) => `${r2(a)},${r2(b)}`).join('L')).join('');
    if (spec.fill && !series) {
      const base = fillBase;
      const fillD = segs.filter((s) => s.length > 1).map((s) => `M${r2(s[0][0])},${r2(base)}L` + s.map(([a, b]) => `${r2(a)},${r2(b)}`).join('L') + `L${r2(s[s.length - 1][0])},${r2(base)}Z`).join('');
      if (fillD) body.push(el('path', { d: fillD, fill: c, fillOpacity: typeof spec.fill === 'number' ? spec.fill : theme.marks?.areaOpacity ?? 0.12, stroke: 'none' }));
    }
    if (d) body.push(el('path', { d, fill: 'none', stroke: c, strokeWidth: lw, strokeLinejoin: 'round', strokeLinecap: 'round' }));
    const last = lastOf(l);
    if (last && dotR) body.push(el('circle', { cx: px(last.x), cy: py(last.y), r: dotR, fill: c }));
  }

  // Capa de tooltip: una franja invisible por x, con el valor de cada serie.
  // Con más x que píxeles, una por columna de píxel (la última).
  const tipXs = xKeys.length > area.w ? [...new Map(xKeys.map((v) => [Math.round(px(v)), v])).values()] : xKeys;
  const yAt = lines.map((l) => { const at = new Map(); for (const p of l.pts) if (!at.has(p.x)) at.set(p.x, p.y); return at; });
  // Cada franja va hasta la mitad de camino de sus vecinas (con fechas irregulares, una de ancho fijo taparía a la otra).
  tipXs.forEach((xn, i) => {
    const vals = lines.map((l, i) => [l.key, yAt[i].get(xn)]);
    const lineTxt = vals.map(([k, v]) => (series ? `${k}: ` : '') + (Number.isFinite(v) ? fmt(v) : '—'));
    const cx = px(xn);
    const x0r = i ? (px(tipXs[i - 1]) + cx) / 2 : 0, x1r = i < tipXs.length - 1 ? (cx + px(tipXs[i + 1])) / 2 : frame.width;
    // Sin tooltip (`tooltip: false`), sin franja: no habría nada que mostrar.
    const tipText = TT({ [x]: xs.get(xn) }, xs.get(xn), ...lineTxt);
    if (tipText === undefined || tipText === null || tipText === '') return;
    // `bare`: sin la clase del runtime ni los ceros por omisión.
    body.push(g({ class: spec.bare ? null : 'pa-m', 'data-tip': tipText }, [
      el('rect', { x: spec.bare && !x0r ? null : x0r, y: spec.bare ? null : 0, width: Math.max(0.5, x1r - x0r), height: frame.height, fill: 'transparent' }),
    ]));
  });

  // Descripción
  const l0 = lines[0];
  const firstP = l0.pts.find((p) => Number.isFinite(p.y));
  const lastP = lastOf(l0);
  const unit = kind === 'date' ? dateUnit([...xs.keys()]) : null, at = (p) => (unit ? formatDate(p.x, unit, locale) : xs.get(p.x));
  const desc = !(firstP && lastP) ? '' : say(locale, ['Sparkline de {0}: de {1} ({2}) a {3} ({4}); rango {5}–{6}.', 'Sparkline of {0}: from {1} ({2}) to {3} ({4}); range {5}–{6}.', 'Sparkline de {0}: de {1} ({2}) a {3} ({4}); intervalo {5}–{6}.', 'Sparkline : {0}, de {1} ({2}) à {3} ({4}) ; étendue {5}–{6}.', 'Sparkline: {0}, von {1} ({2}) auf {3} ({4}); Spanne {5}–{6}.'],
    fieldName(null, y, locale), fmt(firstP.y), at(firstP), fmt(lastP.y), at(lastP), ...extent(ys).map(fmt));
  return frame.finish(body, { desc, type: 'spark' });
}
