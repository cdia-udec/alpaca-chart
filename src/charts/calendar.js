// Calendario: un valor por día, en celdas de semana × día. En ancho, una tira por
// año con los meses alineados; angosto (o con pocos meses), un bloque por mes,
// como un calendario de pared. Lo que falta queda en contorno: un hueco es un dato.
import { tipper } from '../tooltip.js';
import { el, text, pd, g } from '../svg.js';
import { measure } from '../text.js';
import { makeFormat, parseDate, formatDate, MONTHS } from '../format.js';
import { ensureData, requireField, fieldsOf, fieldKind, num, humanize, highlightSet, PlotError, howName } from '../data.js';
import { colorAxis } from '../axes.js';
import { textOn } from '../theme.js';
import { extent } from '../stats.js';
import { createFrame } from '../frame.js';
import { ctx } from '../context.js';
import { esEn as T, isEn, langOf, say, noun } from '../i18n.js';
import { extremesText } from '../meta.js';
import { reduceBy } from './hexbin.js';

const DAY = 864e5, MAX_YEARS = 40;
// Desde el domingo. La inicial no siempre es la primera letra: en español, X es miércoles.
const WEEKDAYS = {
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  pt: ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'],
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  de: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
};
const INITIALS = { es: 'DLMXJVS', en: 'SMTWTFS', pt: 'DSTQQSS', fr: 'DLMMJVS', de: 'SMDMDFS' };

const dayOf = (y, m, d = 1) => Math.round(Date.UTC(y, m, d) / DAY);
const ym = (d) => { const t = new Date(d * DAY); return t.getUTCFullYear() * 12 + t.getUTCMonth(); };
const mStart = (k) => dayOf(Math.floor(k / 12), ((k % 12) + 12) % 12);

export function calendar(spec, theme) {
  const data = ensureData(spec);
  const locale = spec.locale || 'es', lang = langOf(locale), en = isEn(locale);
  const fields = fieldsOf(data);
  const x = spec.x ?? fields.find((f) => fieldKind(data, f) === 'date');
  const bad = () => new PlotError(T(locale, `No hay fechas en \`${x ?? 'x'}\`.`, `No dates in \`${x ?? 'x'}\`.`), T(locale, 'El calendario necesita un día por fila: { fecha: "2025-03-14", valor: 12 }.', 'A calendar needs one day per row: { date: "2025-03-14", value: 12 }.'));
  if (x === undefined) throw bad();
  requireField(data, x, 'x');
  const given = spec.value ?? (Array.isArray(spec.y) ? spec.y[0] : spec.y) ?? fields.find((f) => f !== x && fieldKind(data, f) === 'number');
  const how = spec.aggregate ?? (given === undefined ? 'count' : 'sum');
  const value = how === 'count' ? null : given;
  if (value) requireField(data, value, 'value');

  // Un valor por día (UTC); varias filas del mismo día se resumen con `aggregate`.
  const buckets = new Map();
  let anyDate = false;
  for (const r of data) {
    const t = parseDate(r[x]);
    if (!Number.isFinite(t)) continue;
    anyDate = true;
    const v = value ? num(r[value]) : 1;
    if (!Number.isFinite(v)) continue;
    const d = Math.floor(t / DAY);
    const b = buckets.get(d);
    if (b) b.vs.push(v); else buckets.set(d, { vs: [v], key: r[x] });
  }
  if (!anyDate) throw bad();
  if (!buckets.size) throw new PlotError(T(locale, `No hay valores numéricos en \`${value}\`.`, `No numeric values in \`${value}\`.`), T(locale, 'Indica la medida con value: "campo", o quítala para contar filas por día.', 'Name the measure with value: "field", or drop it to count rows per day.'));
  const val = new Map([...buckets].map(([d, b]) => [d, value ? reduceBy(b.vs, how) : b.vs.length]));
  const days = [...val.keys()].sort((a, b) => a - b), vs = [...val.values()];

  // Meses que se dibujan (los de todos los paneles, en un facet).
  const [m0, m1] = spec._months ?? [ym(days[0]), ym(days[days.length - 1])];
  if (Math.floor(m1 / 12) - Math.floor(m0 / 12) >= MAX_YEARS) throw new PlotError(T(locale, `Son más de ${MAX_YEARS} años de días.`, `More than ${MAX_YEARS} years of days.`), T(locale, 'Filtra los años, o usa una línea con un valor por mes.', 'Filter the years, or use a line with one value per month.'));
  const vDom = spec._vDomain ?? extent(vs);
  if (spec._domains) { spec._domains.v = extent(vs); spec._domains.share = { _months: [m0, m1] }; }
  const fmt = makeFormat(spec.format, locale, vs);
  const title = spec.legendTitle ?? (value ? humanize(value) + (buckets.size < data.length && [...buckets.values()].some((b) => b.vs.length > 1) ? ` (${howName(how, locale)})` : '') : T(locale, 'Registros por día', 'Rows per day'));
  const { color, legend } = colorAxis(spec, theme, vDom, { fmt, title, auto: true });

  // Tramos: hasta 12 meses seguidos son uno solo (oct–mar no se parte en dos años).
  const single = m1 - m0 < 12;
  const blocks = [];
  if (single) blocks.push({ from: m0, to: m1, name: Math.floor(m0 / 12) === Math.floor(m1 / 12) ? String(Math.floor(m0 / 12)) : `${Math.floor(m0 / 12)}–${Math.floor(m1 / 12)}` });
  else for (let yr = Math.floor(m0 / 12); yr <= Math.floor(m1 / 12); yr++) blocks.push({ from: yr * 12, to: yr * 12 + 11, name: String(yr) });

  // Lunes primero; domingo sólo si el idioma lo pide ("en-US").
  const sunday = /^en[-_]us$/i.test(String(locale));
  const wd = (d) => { const s = (((d + 4) % 7) + 7) % 7; return sunday ? s : (s + 6) % 7; };
  const initial = (i) => INITIALS[lang][sunday ? i : (i + 1) % 7];

  const Z = ctx.textScale, FS = 11, YS = 13;
  const frame = createFrame(spec, theme, { height: 160 });
  let area = frame.layout(legend);
  const fixed = spec.height !== undefined;
  const iniW = 16 * Z, yearW = Math.max(...blocks.map((b) => measure(b.name, YS, 600))) + 10;
  const headH = 18 * Z;

  // Dos disposiciones; manda `layout`, o la que deje la celda legible.
  const weeksOf = (b) => { const s = mStart(b.from), e = mStart(b.to + 1) - 1; return Math.floor((e - (s - wd(s))) / 7) + 1; };
  const weeks = Math.max(...blocks.map(weeksOf));
  const stripW = (area.w - yearW - iniW) / weeks;
  const stripH = fixed ? (area.h - headH - (blocks.length - 1) * 12) / (blocks.length * 7) : Infinity;
  const strip = Math.min(34 * Z, stripW, stripH);
  const count = Math.max(...blocks.map((b) => b.to - b.from + 1));
  const GX = 18 * Z, GY = 14 * Z, yearH = blocks.length > 1 ? 24 * Z : 0, monthH = 34 * Z;
  const gridOf = (c) => {
    const rows = Math.ceil(count / c);
    const byW = (area.w - GX * (c - 1)) / (7 * c);
    const byH = fixed ? ((area.h - (blocks.length - 1) * GY) / blocks.length - yearH - rows * monthH - (rows - 1) * GY) / (rows * 6) : Infinity;
    return Math.min(36 * Z, byW, byH);
  };
  const options = [1, 2, 3, 4, 6, 12].filter((c) => c <= count || c === 1).concat(count === 5 ? [5] : []).sort((a, b) => a - b);
  // Con alto libre, las más columnas que dejen celdas cómodas; con alto dado, las que den la celda más grande.
  const perRow = fixed ? options.reduce((a, c) => (gridOf(c) > gridOf(a) + 0.2 ? c : a), options[0]) : options.findLast((c) => gridOf(c) >= (blocks.length > 1 ? 10.5 : 13) * Z) ?? 1;
  const months = gridOf(perRow);
  const want = /^(year|strip|weeks|año)$/i.test(spec.layout ?? '') ? 'strip' : /^(months?|meses|mes)$/i.test(spec.layout ?? '') ? 'months' : null;
  const byMonth = want ? want === 'months' : count <= 3 || (fixed ? months > strip * 1.15 : strip < 10);

  const cell = Math.max(2, byMonth ? months : strip);
  const gap = cell > 9 ? 2 : cell > 5 ? 1 : 0.5;
  const rx = cell > 9 ? 2.5 : 1;
  const TT = tipper(spec, data, locale);
  const none = spec.missingLabel ?? T(locale, 'sin dato', 'no data');
  const body = [], marks = [];
  const showDay = spec.labels !== false && cell >= 21 * Z;
  const rings = highlighted(spec, days);
  const first = days[0], last = days[days.length - 1];

  /** Los días [a, b] en posición (px, py) por día: celdas, contornos de lo que falta y el destacado. */
  const draw = (a, b, at) => {
    let out = '', gaps = [];
    // Los días sin dato seguidos comparten su contorno en un grupo.
    const flush = () => { if (gaps.length) marks.push(g({ fill: 'transparent', stroke: theme.axis, strokeWidth: 1 }, gaps)); gaps = []; };
    for (let d = a; d <= b; d++) {
      const [px, py] = at(d);
      const v = val.get(d);
      const box = { x: px + gap / 2, y: py + gap / 2, width: cell - gap, height: cell - gap, rx };
      const fill = v === undefined ? null : color(v);
      if (v === undefined && (d < first || d > last)) { out += pd`M${box.x + 0.5},${box.y + 0.5}h${box.width - 1}v${box.width - 1}h${1 - box.width}z`; } else {
        const tipTxt = TT(v === undefined ? [] : { [x]: buckets.get(d).key }, `${WEEKDAYS[lang][(((d + 4) % 7) + 7) % 7]}, ${formatDate(d * DAY, 'day', locale)}`, v === undefined ? none : value ? fmt(v) : `${fmt(v)} ${v === 1 ? T(locale, 'registro', 'row') : T(locale, 'registros', 'rows')}`);
        if (v === undefined) gaps.push(el('rect', { class: 'pa-m', ...box, x: box.x + 0.5, y: box.y + 0.5, width: box.width - 1, height: box.height - 1, 'data-tip': tipTxt }));
        else { flush(); marks.push(el('rect', { class: 'pa-m', ...box, fill, 'data-tip': tipTxt })); }
      }
      if (showDay) { flush(); marks.push(text(px + cell / 2, py + cell / 2 + 3.6 * Z, String(new Date(d * DAY).getUTCDate()), { fill: fill ? textOn(fill, theme) : theme.muted, fontSize: 10.5, textAnchor: 'middle', pointerEvents: 'none' })); }
    }
    flush();
    // Días fuera de los datos (antes del primero, después del último): sólo la silueta.
    if (out) body.push(el('path', { d: out, fill: 'none', stroke: theme.grid, strokeWidth: 1 }));
  };
  /** Contorno de un conjunto de días: los lados que no tocan a otro día del conjunto. */
  const outline = (set, a, b, at) => {
    let d = '';
    const pos = new Map();
    for (const q of set) if (q >= a && q <= b) { const [px, py] = at(q); pos.set(`${Math.round(px / cell * 2)},${Math.round(py / cell * 2)}`, [px, py]); }
    for (const [px, py] of pos.values()) {
      const has = (i, j) => pos.has(`${Math.round((px + i * cell) / cell * 2)},${Math.round((py + j * cell) / cell * 2)}`);
      if (!has(-1, 0)) d += pd`M${px},${py}v${cell}`;
      if (!has(1, 0)) d += pd`M${px + cell},${py}v${cell}`;
      if (!has(0, -1)) d += pd`M${px},${py}h${cell}`;
      if (!has(0, 1)) d += pd`M${px},${py + cell}h${cell}`;
    }
    return d;
  };
  const over = [];
  const ring = (a, b, at) => { if (!rings) return; const d = outline(rings, a, b, at); if (d) over.push(el('path', { d, fill: 'none', stroke: spec.highlightColor ?? theme.accent ?? theme.ink, strokeWidth: 2, strokeLinecap: 'square', pointerEvents: 'none' })); };
  const nameOf = (k, long) => MONTHS[lang][((k % 12) + 12) % 12] + (long ? ` ${Math.floor(k / 12)}` : '');
  const ini = (px, py, i) => text(px, py, initial(i), { fill: theme.muted, fontSize: 10, textAnchor: 'middle' });

  if (!byMonth) {
    const H = 7 * cell, BG = 12;
    const need = headH + blocks.length * H + (blocks.length - 1) * BG + 4;
    area = frame.fit(area.y + need, area);
    const gx = area.x + yearW + iniW;
    blocks.forEach((b, q) => {
      const y0 = area.y + headH + q * (H + BG);
      const s = mStart(b.from), e = mStart(b.to + 1) - 1, base = s - wd(s);
      const at = (d) => [gx + Math.floor((d - base) / 7) * cell, y0 + wd(d) * cell];
      body.push(text(area.x, y0 + YS * 0.85 * Z, b.name, { fill: theme.ink, fontSize: YS, fontWeight: 600 }));
      for (let i = 0; i < 7; i += cell >= 11 * Z ? 1 : 2) body.push(ini(gx - 9 * Z, y0 + (i + 0.5) * cell + 3.5 * Z, i));
      draw(s, e, at);
      let sep = '', lastX = -Infinity;
      for (let k = b.from; k <= b.to; k++) {
        const [px, py] = at(mStart(k));
        // Entre un mes y otro, una línea escalonada por los huecos.
        if (k > b.from) sep += py > y0 + 0.1 ? pd`M${px + cell},${y0}V${py}H${px}V${y0 + H}` : pd`M${px},${y0}V${y0 + H}`;
        if (q === 0) {
          const lx = py > y0 + 0.1 ? px + cell : px;
          const lab = nameOf(k, !single ? false : Math.floor(m0 / 12) !== Math.floor(m1 / 12) && (k === b.from || k % 12 === 0));
          if (lx >= lastX && lx + measure(lab, FS) <= area.x + area.w + 1) { body.push(text(lx + 1, y0 - 6, lab, { fill: theme.lede, fontSize: FS })); lastX = lx + measure(lab, FS) + 5; }
        }
      }
      marks.push(el('path', { d: sep, fill: 'none', stroke: theme.muted, strokeWidth: 1, strokeOpacity: 0.7, pointerEvents: 'none' }));
      ring(s, e, at);
    });
  } else {
    const rowsIn = (k) => { const s = mStart(k), e = mStart(k + 1) - 1; return Math.floor((e - (s - wd(s))) / 7) + 1; };
    let y0 = area.y;
    const mw = 7 * cell;
    for (const b of blocks) {
      if (yearH) { body.push(text(area.x, y0 + 14 * Z, b.name, { fill: theme.ink, fontSize: YS + 0.5, fontWeight: 600 })); y0 += yearH; }
      // Un mes entero antes del primer dato o después del último no se dibuja.
      const k0 = Math.max(b.from, m0), k1 = Math.min(b.to, m1);
      for (let k = k0; k <= k1; k += perRow) {
        let tall = 0;
        for (let j = 0; j < perRow && k + j <= k1; j++) {
          const mo = k + j, px0 = area.x + j * (mw + (perRow > 1 ? Math.min(GX * 2, (area.w - perRow * mw) / (perRow - 1)) : 0));
          const s = mStart(mo), e = mStart(mo + 1) - 1, base = s - wd(s), top = y0 + monthH;
          const at = (d) => [px0 + wd(d) * cell, top + Math.floor((d - base) / 7) * cell];
          body.push(text(px0 + gap / 2, y0 + 11 * Z, nameOf(mo, single && (mo === b.from || mo % 12 === 0)), { fill: theme.lede, fontSize: FS + 0.5, fontWeight: 500 }));
          for (let i = 0; i < 7; i++) body.push(ini(px0 + (i + 0.5) * cell, y0 + 27 * Z, i));
          draw(s, e, at);
          ring(s, e, at);
          tall = Math.max(tall, rowsIn(mo));
        }
        y0 += monthH + tall * cell + GY;
      }
      y0 += blocks.length > 1 ? 4 : 0;
    }
    area = frame.fit(y0 - GY + 4, area);
  }
  body.push(...marks, ...over);

  const D = (d) => formatDate(d * DAY, 'day', locale), missing = last - first + 1 - days.length;
  const gaps = missing ? say(locale, [' y {0} sin dato', ', {0} without', ' e {0} sem dados', ', {0} sans', ', {0} ohne'], missing) : '';
  const desc = say(locale, ['Calendario de {0}, del {1} al {2}: {3 día|días} con dato{4}.', 'Calendar of {0}, {1} to {2}: {3 day|days} with data{4}.', 'Calendário de {0}, de {1} a {2}: {3 dia|dias} com dados{4}.', 'Calendrier : {0}, du {1} au {2} : {3 jour|jours} avec données{4}.', 'Kalender: {0}, {1} bis {2}: {3 Tag|Tage} mit Daten{4}.'], noun(title, locale), D(first), D(last), days.length, gaps)
    + extremesText(days.map((d) => [D(d), val.get(d)]), fmt, locale);
  return frame.finish(body, { desc, type: 'calendar' });
}

/** Los días que nombra `highlight`: "2025-03-14", un mes "2025-03" o un año "2025". */
function highlighted(spec, days) {
  const hl = highlightSet(spec);
  if (!hl) return null;
  const out = new Set();
  for (const h of hl) {
    const p = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(h);
    if (!p) continue;
    if (p[3]) { out.add(dayOf(+p[1], +p[2] - 1, +p[3])); continue; }
    const a = dayOf(+p[1], p[2] ? +p[2] - 1 : 0), b = p[2] ? dayOf(+p[1], +p[2]) : dayOf(+p[1] + 1, 0);
    for (let d = Math.max(a, days[0] - 366); d < b && d < days[days.length - 1] + 366; d++) out.add(d);
  }
  return out.size ? out : null;
}
