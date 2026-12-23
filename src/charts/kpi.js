// Indicadores (stat tiles): cuando la historia es un número, el número es
// el gráfico. Valor, variación con flecha y texto, tendencia y meta.
import { el, g, text, polyline } from '../svg.js';
import { truncate, measure, wrap } from '../text.js';
import { statFormat, formatNumber, deltaPct } from '../format.js';
import { num } from '../data.js';
import { createFrame } from '../frame.js';
import { ctx } from '../context.js';
import { esEn as T } from '../i18n.js';
import { tipper } from '../tooltip.js';

export function kpi(spec, theme) {
  // Un solo indicador como objeto también vale: items: { label, value }.
  const items = [].concat(spec.items || spec.data || []).filter((it) => it && typeof it === 'object').map((it) => ({ ...it }));
  const locale = spec.locale || 'es';
  const TT = tipper(spec, items, locale);
  const frame = createFrame(spec, theme, { height: 200 });
  const area = frame.layout([]);
  const n = Math.max(1, items.length);
  const fit = Math.max(1, Math.floor((area.w + 12) / 180));
  // Filas parejas: 4 tarjetas donde caben 3 → 2×2, no 3+1.
  const wantCols = Math.round(+spec.columns);
  const cols = wantCols >= 1 ? Math.min(wantCols, n) : n <= fit ? n : Math.ceil(n / Math.ceil(n / fit));
  const gap = 12;
  const tw = (area.w - gap * (cols - 1)) / cols;
  const hasTrend = items.some((it) => Array.isArray(it.trend) && it.trend.length > 1);
  const hasTarget = items.some((it) => it.target !== undefined);
  const X = ctx.textScale;
  // Un rótulo largo salta a una segunda línea (en todas las tarjetas, para que las cifras calcen).
  const labels = items.map((it) => wrap(String(it.label ?? ''), tw - 36, 13, 400, 2));
  const LL = Math.max(0, ...labels.map((l) => l.length - 1)) * Math.round(16 * X);
  const th = LL + Math.round(118 * (0.35 + 0.65 * X) + (hasTrend ? 40 : 0) + (hasTarget ? 30 * X : 0));
  const rows = Math.ceil(n / cols);
  frame.fit(area.y + rows * th + (rows - 1) * gap);
  frame.contain(area.y + rows * th + (rows - 1) * gap);

  const body = [];
  // Mismo tamaño de cifra en todas las tarjetas (se ajusta a la más ancha).
  const trendOf = (it) => (Array.isArray(it.trend) ? it.trend.map(num).filter(Number.isFinite) : []);
  // Un valor que no es número («$1.250.000.000 M», «N/D») se muestra tal cual; vacío, «—».
  // Un indicador es una medida: 1250 se escribe con separador de miles, como sus
  // vecinos, y sólo es un año si el rótulo lo dice (el 0 evita que se lea como uno).
  const fmtOf = (it, vals) => statFormat(it.format ?? spec.format ?? (/(^|[^\p{L}])(año|year|ano|année|jahr)([^\p{L}]|$)/iu.test(it.label ?? '') && vals.every((v) => Number.isInteger(v) && v >= 1000 && v < 3000) ? 'year' : undefined), locale, vals);
  const show = (it, extra = trendOf(it)) => it.display ?? (Number.isFinite(num(it.value)) ? fmtOf(it, [num(it.value), ...extra])(num(it.value)) : typeof it.value === 'string' && it.value.trim() ? it.value.trim() : '—');
  const shown = items.map((it) => show(it));
  let vSize = 34;
  while (vSize > 16 && shown.some((s) => measure(s, vSize, 600) > tw - 36)) vSize -= 2;
  const said = [...shown]; // la descripción: cifra, variación y meta (en el dibujo la variación va además con flecha y color)
  items.forEach((it, i) => {
    const cx = area.x + (i % cols) * (tw + gap);
    const cy = area.y + Math.floor(i / cols) * (th + gap);
    const value = num(it.value);
    const fmt = fmtOf(it, [value, ...trendOf(it)].filter(Number.isFinite));
    const parts = [el('rect', { x: cx, y: cy, width: tw, height: th, rx: 12, fill: theme.tint })];
    const P = 18;
    labels[i].forEach((l, k) => parts.push(text(cx + P, cy + P + 12 * X + k * 16 * X, l, { fill: theme.lede, fontSize: 13 })));
    const valStr = shown[i];
    parts.push(text(cx + P, cy + P + LL + 12 * X + 10 + vSize * X * 0.92, truncate(valStr, tw - P * 2, vSize, 600), { fill: theme.ink, fontSize: vSize, fontWeight: 600, letterSpacing: '-0.015em' }));

    // Variación: signo × si subir es bueno. Flecha + texto, nunca solo color.
    let delta = it.delta !== undefined ? num(it.delta) : it.previous !== undefined && num(it.previous) ? (value - num(it.previous)) / Math.abs(num(it.previous)) : NaN;
    let y = cy + P + LL + 12 * X + 10 + vSize * X + 20 * X;
    if (Number.isFinite(delta)) {
      const isPct = (it.deltaFormat ?? 'percent') === 'percent';
      // "points": una tasa cambia en puntos (0,23 → 0,234 = +0,4 pts), no en %.
      const pts = it.deltaFormat === 'points';
      if (isPct && Math.abs(delta) > 1.5 && it.delta !== undefined) delta = delta / 100; // 12 → 12%
      const up = delta > 0, flat = delta === 0;
      const goodUp = (it.good ?? spec.good ?? 'up') === 'up';
      const good = flat ? null : up === goodUp;
      const color = good === null ? theme.lede : good ? theme.status.good : theme.status.critical;
      const arrow = flat ? '■' : up ? '▲' : '▼';
      const dstr = isPct
        ? deltaPct(delta, locale, { signed: true })
        : pts ? `${up ? '+' : flat ? '' : '−'}${formatNumber(Math.abs(delta) * (Math.abs(value) <= 1.5 ? 100 : 1), 1, locale, true)} pts`
        : (up ? '+' : flat ? '' : '−') + fmt(Math.abs(delta));
      parts.push(text(cx + P, y, `${arrow} ${dstr}`, { fill: color, fontSize: 13, fontWeight: 600 }));
      const period = it.period ?? it.deltaLabel;
      said[i] += ` (${dstr}${period ? ' ' + period : ''})`;
      const dw = measure(`${arrow} ${dstr}`, 13, 600) + 8;
      if (period && dw + measure(period, 12.5) <= tw - P * 2) parts.push(text(cx + P + dw, y, period, { fill: theme.lede, fontSize: 12.5 }));
      else if (period) { y += 17 * X; parts.push(text(cx + P, y, truncate(period, tw - P * 2, 12.5), { fill: theme.lede, fontSize: 12.5 })); }
    } else if (it.note) {
      parts.push(text(cx + P, y, truncate(it.note, tw - P * 2, 12.5), { fill: theme.lede, fontSize: 12.5 }));
    }

    // Abajo de la tarjeta, de abajo hacia arriba: la tendencia y, sobre ella, la meta.
    const hasT = trendOf(it).length > 1;
    const trendY = cy + th - P - 26;
    // Meta: medidor con riel del mismo tono, más claro; al pie (no pegado a la variación).
    if (it.target !== undefined) {
      y = Math.max(y + 24 * X, (hasT ? trendY - 12 : cy + th - P) - 6);
      const t = num(it.target);
      const f = Number.isFinite(value) ? Math.max(0, Math.min(1, value / (t || 1))) : 0; // valor no numérico: riel vacío, nunca NaN
      const w = tw - P * 2;
      const upGood = (it.good ?? 'up') === 'up';
      const ratio = upGood ? value / (t || 1) : (t || 1) / (value || 1);
      const fill = ratio >= 1 ? theme.status.good : ratio >= 0.8 ? theme.categorical[0] : theme.status.critical;
      parts.push(el('rect', { x: cx + P, y, width: w, height: 6, rx: 3, fill: theme.tint2 }));
      parts.push(el('rect', { x: cx + P, y, width: Math.max(6, w * f), height: 6, rx: 3, fill }));
      const lab = T(locale, 'Meta ', 'Target ') + fmt(t) + ' · ' + (Number.isFinite(value) ? formatNumber((value / (t || 1)) * 100, 0, locale) + '%' : '—');
      said[i] += ', ' + lab;
      parts.push(text(cx + P, y - 7, lab, { fill: theme.lede, fontSize: 11.5 }));
    }

    // Tendencia: línea recesiva, último punto en el acento.
    if (hasT) {
      const vals = trendOf(it);
      const mn = Math.min(...vals), mx = Math.max(...vals);
      const sx = cx + P, sw = tw - P * 2, sy = trendY, sh = 26;
      const pts = vals.map((v, k) => [sx + (k / (vals.length - 1)) * sw, sy + sh - ((v - mn) / (mx - mn || 1)) * sh]);
      parts.push(el('path', { d: polyline(pts, 1), fill: 'none', stroke: theme.muted, strokeWidth: 1.75, strokeLinejoin: 'round', strokeLinecap: 'round' }));
      const [lx, ly] = pts[pts.length - 1];
      parts.push(el('circle', { cx: lx, cy: ly, r: 3.5, fill: theme.categorical[0], stroke: theme.tint, strokeWidth: 2 }));
    }
    body.push(g({ 'data-tip': TT([it], it.label, valStr, it.period ? `${it.period}` : '') }, parts));
  });
  const desc = items.map((it, i) => `${it.label ? it.label + ': ' : ''}${said[i]}.`).join(' ');
  return frame.finish(body, { desc, type: 'kpi' });
}
