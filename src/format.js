// Formato de números y fechas. Por defecto en español de Chile:
// punto de miles, coma decimal y porcentaje pegado al número (56,1%).

const SEP = {
  es: { group: '.', dec: ',' },
  en: { group: ',', dec: '.' },
  pt: { group: '.', dec: ',' },
  de: { group: '.', dec: ',' },
  fr: { group: '\u202F', dec: ',' }, // espacio fino: 1 234,5
};

const COMPACT = {
  es: [[1e12, ' B'], [1e6, ' M'], [1e3, ' mil']],
  en: [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']],
  pt: [[1e12, ' tri'], [1e9, ' bi'], [1e6, ' mi'], [1e3, ' mil']],
  fr: [[1e12, ' Bn'], [1e9, ' Md'], [1e6, ' M'], [1e3, ' k']],
  de: [[1e12, ' Bio.'], [1e9, ' Mrd.'], [1e6, ' Mio.'], [1e3, ' Tsd.']],
};

export const MONTHS = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
  de: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'],
};

/** Idioma de formato: es, en, pt, fr o de ("pt-BR" → pt); cualquier otro, es. */
const loc = (l) => { const k = String(l || 'es').toLowerCase().slice(0, 2); return k in SEP ? k : 'es'; };

/** Número con separadores. `decimals` fijo; `trim` quita ceros finales. */
export function formatNumber(v, decimals = 0, locale = 'es', trim = false) {
  if (v === null || v === undefined || Number.isNaN(v)) return '';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '-∞';
  const { group, dec } = SEP[loc(locale)];
  const neg = v < 0;
  const fixed = Math.abs(v) >= 1e21 ? BigInt(Math.abs(v)).toString() : Math.abs(v).toFixed(Math.max(0, Math.min(20, Math.round(+decimals) || 0))); // toFixed pasa a "1e+21"
  let [int, frac = ''] = fixed.split('.');
  int = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  if (trim) frac = frac.replace(/0+$/, '');
  const out = frac ? int + dec + frac : int;
  return (neg && /[1-9]/.test(out) ? '−' : '') + out;
}

/** Decimales "inteligentes" según la magnitud. */
export function smartDecimals(v) {
  const a = Math.abs(v);
  if (a === 0 || !Number.isFinite(a) || a >= 100) return 0;
  if (a >= 10) return 1;
  if (a >= 1) return 2;
  // Bajo 1: tres cifras significativas (0,123 · 0,00012), nunca "0".
  return Math.min(20, 2 - Math.floor(Math.log10(a)));
}

export function formatCompact(v, locale = 'es', decimals) {
  const l = loc(locale);
  const a = Math.abs(v);
  const tbl = COMPACT[l];
  for (let i = 0; i < tbl.length; i++) {
    let [n, suf] = tbl[i];
    if (a >= n) {
      let s = v / n;
      let d = decimals ?? (Math.abs(s) < 10 ? 1 : 0);
      // 999.999 → "1.000 mil" no: al redondear llega a 1000, sube a la unidad siguiente (1 M).
      if (i > 0 && tbl[i - 1][0] / n === 1000 && Math.abs(+Math.abs(s).toFixed(d)) >= 1000) {
        [n, suf] = tbl[i - 1]; s = v / n; d = decimals ?? (Math.abs(s) < 10 ? 1 : 0);
      }
      return formatNumber(s, d, l, decimals === undefined) + suf;
    }
  }
  return formatNumber(v, decimals ?? smartDecimals(v), l, decimals === undefined);
}

/** Formato de una cifra grande y sola (KPI): la compacta lleva tres cifras, "18,5 M" y no "18 M". */
export function statFormat(fmt, locale, values = []) {
  const o = typeof fmt === 'string' ? { type: fmt } : { ...(fmt || {}) };
  const f = makeFormat(o, locale, values);
  if (o.decimals !== undefined || !['compact', 'currency'].includes(f.type)) return f;
  const g = makeFormat({ ...o, type: f.type, decimals: 1 }, locale, values);
  const big = f.type === 'compact' || values.some((v) => Math.abs(v) >= 1e6);
  const out = (v) => { const s = big && Math.abs(v) >= 1e3 ? g(v) : ''; return s.replace(/\D/g, '').length === 3 && /[.,][1-9]/.test(s) ? s : f(v); };
  return Object.assign(out, { type: f.type, tick: f.tick });
}

/**
 * ¿Los porcentajes vienen como fracción (0,25 → ×100) o ya en puntos (25 → ×1)?
 * Un valor suelto sobre 1,5 no cambia la escala: 0,5 y 2,4 son 50% y 240%.
 */
export function percentScale(nums) {
  const a = nums.map(Math.abs).sort((x, y) => x - y);
  const max = a.length ? a[a.length - 1] : 0;
  return max > 1.5 && (max > 10 || a[(a.length - 1) >> 1] > 1) ? 1 : 100;
}

/**
 * Crea un formateador de valores a partir de la opción `format` del spec.
 *   'number' | 'compact' | 'percent' | 'currency' | 'integer' | 'year'
 *   { type, prefix, suffix, decimals, currency }
 * `values` permite autodetectar (p. ej. porcentajes ya multiplicados por 100).
 * Los años no se adivinan por el valor (2.010 puede ser una venta): 'year' lo
 * pide quien conoce el campo (yearFormat() de data.js).
 */
export function makeFormat(fmt, locale = 'es', values = []) {
  // Desde JS, una función: el sitio que ya tiene sus reglas para escribir cifras
  // las usa en etiquetas, tooltips y marcas del eje (no viaja en el JSON).
  if (typeof fmt === 'function') {
    const f = (v) => (v === null || v === undefined || Number.isNaN(v) ? '' : String(fmt(v)));
    f.type = 'custom';
    f.tick = () => f;
    return f;
  }
  const o = typeof fmt === 'string' ? { type: fmt } : { ...(fmt || {}) };
  const l = loc(locale);
  const nums = values.filter((v) => Number.isFinite(v));
  // `_peak`, `_unit`: los pone un facet, para que todos sus paneles escriban igual (facet.js).
  const max = nums.reduce((m, v) => Math.max(m, Math.abs(v)), o._peak || 0);
  let type = o.type;
  if (!type) type = max >= 1e5 ? 'compact' : 'number';
  const pre = o.prefix ?? (type === 'currency' ? currencyPrefix(o.currency, l) : '');
  const suf = o.suffix ?? '';
  const d = o.decimals;
  // Valores muy parecidos (1,521 M y 1,551 M): los decimales que hagan falta para distinguirlos.
  const near = d === undefined && nums.length > 1 ? closeDecimals(nums, max, l) : 0;
  const compact = (v) => formatCompact(v, l, d ?? (near && Math.abs(v) >= max / 10 ? near : undefined));

  let core;
  switch (type) {
    case 'year':
      core = (v) => String(Math.round(v));
      break;
    case 'integer':
      core = (v) => formatNumber(v, 0, l);
      break;
    case 'percent': {
      const scale = (o.scale ??= percentScale(nums)); // la marca del eje usa la misma
      core = (v) => formatNumber(v * scale, d ?? smartDecimals(v * scale), l, d === undefined) + '%';
      break;
    }
    case 'compact':
      core = compact;
      break;
    case 'currency':
      if (max >= 1e6) core = compact;
      else {
        const dec = max >= 100 || nums.every(Number.isInteger) ? 0 : 2;
        // Bajo diez centavos (precio por token, por kWh) dos decimales dirían «$0,00».
        core = (v) => (d === undefined && v && Math.abs(v) < (dec ? 0.1 : 0.5) ? formatNumber(v, smartDecimals(v), l, true) : formatNumber(v, d ?? dec, l));
      }
      break;
    default:
      core = (v) => formatNumber(v, d ?? smartDecimals(v), l, d === undefined);
  }
  const f = (v) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '';
    const s = core(v);
    if (pre && s.startsWith('−')) return '−' + pre + s.slice(1) + suf;
    return pre + s + suf;
  };
  f.type = type;
  // `ticks` (opcional): las marcas del eje, o la mayor |marca|. Fija una sola
  // unidad compacta para todo el eje (sin "500 M" junto a "1.000,0 M").
  f.tick = (step, ticks) => tickFormat(step, o, type, l, pre, suf, max, d, ticks);
  return f;
}

/** Decimales de la unidad compacta para que valores cercanos no se escriban iguales (0: basta con lo de siempre). */
function closeDecimals(nums, max, l) {
  const span = max - nums.reduce((m, v) => Math.min(m, Math.abs(v)), Infinity);
  const unit = (COMPACT[l].find(([n]) => max >= n) || [0])[0];
  if (!unit || !(span > 0) || span > max * 0.1) return 0;
  const need = Math.min(4, Math.ceil(-Math.log10(span / unit) - 1e-9) + 1);
  return need > (max / unit < 10 ? 1 : 0) ? need : 0;
}

export function currencyPrefix(cur, l) {
  if (!cur) return '$';
  const c = String(cur).toUpperCase();
  return { USD: 'US$', CLP: '$', EUR: '€', UF: 'UF ', GBP: '£', PEN: 'S/ ', MXN: 'MX$', BRL: 'R$' }[c] || c + ' ';
}

/** La unidad compacta de las marcas de varios ejes, dados sus topes: la del mayor, si el menor llega a una décima de ella; si no, la del menor. */
export function sharedUnit(tops, locale, compact) {
  const lo = Math.min(...tops), hi = Math.max(...tops);
  if (!compact && hi <= 1e5) return 1; // 5.000 · 15.000
  const unitOf = (v) => (COMPACT[loc(locale)].find(([n]) => v >= n) || [1])[0];
  return lo >= unitOf(hi) / 10 ? unitOf(hi) : unitOf(lo);
}

/** Formateador de marcas de eje: decimales según el paso, nunca ruido. */
function tickFormat(step, o, type, l, pre, suf, max, dFixed, ticks) {
  // Decimales mínimos para escribir el paso exacto (2,5 → 1; 0,25 → 2).
  const decFor = (s) => {
    const a = Math.abs(s) || 1;
    let d = Math.max(0, -Math.floor(Math.log10(a) + 1e-9));
    while (d < 12 && Math.abs(Math.round(a * 10 ** d) - a * 10 ** d) > 1e-6 * 10 ** d) d++;
    return Math.min(12, d);
  };
  let core;
  if (type === 'year') core = (v) => String(Math.round(v));
  else if (type === 'percent') {
    const { scale } = o;
    core = (v) => formatNumber(v * scale, decFor(step * scale), l) + '%';
  } else if (type === 'compact' || max >= 1e4 && type !== 'integer') {
    // Una sola unidad por eje, la de la mayor marca, entre las que tiene el idioma
    // (en español no hay "mil millones": 1.000 M). Sin ceros finales.
    let top;
    if (Array.isArray(ticks)) top = ticks.reduce((m, t) => (Number.isFinite(t) ? Math.max(m, Math.abs(t)) : m), 0);
    else if (Number.isFinite(ticks)) top = Math.abs(ticks);
    else top = step > 0 ? Math.ceil(max / step - 1e-9) * step : max;
    const at = COMPACT[l].findIndex(([n]) => (o._unit ? n === o._unit : top >= n));
    let [unit, sufx] = COMPACT[l][at] || [1, ''];
    // Una marca se lee de un vistazo: «750» y no «0,75 mil»; «1.234,56 mil» y no «1,23456 M».
    if (o._unit) { /* la unidad ya la eligió la grilla de paneles */ } else if (unit === 1e3 ? decFor(step / unit) > 1 : unit > 1 && decFor(step / unit) > 4) [unit, sufx] = COMPACT[l][at + 1] || [1, ''];
    core = unit === 1
      ? (v) => formatNumber(v, decFor(step), l)
      : (v) => formatNumber(v / unit, decFor(step / unit), l, true) + sufx;
  } else core = (v) => formatNumber(v, Math.max(dFixed ?? 0, decFor(step)), l); // nunca menos que el paso: dos marcas no dicen lo mismo
  // Una marca entera se escribe sin ",0" (600, no 600,0); las fraccionarias
  // conservan sus decimales (0 · 0,5 · 1 · 1,5).
  const zeroFrac = new RegExp('\\' + SEP[l].dec + '0+(?!\\d)');
  return (v) => {
    if (v === 0 && type !== 'year') return pre + '0' + (type === 'percent' ? '%' : '') + suf;
    const s = core(v).replace(zeroFrac, '');
    if (pre && s.startsWith('−')) return '−' + pre + s.slice(1) + suf;
    return pre + s + suf;
  };
}

// ---------------------------------------------------------------------------
// Fechas

const ISO = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?!\d)(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?)?/i;

// Memo texto → ms de parseDate (con tope: un proceso largo no lo hace crecer sin fin).
const DATE_MEMO = new Map();
const DATE_MEMO_MAX = 50000;

/**
 * Convierte Date | 'YYYY-MM' | 'YYYY-MM-DD' | ISO a milisegundos (UTC). También
 * '2024/03/05', '15/03/2024' (día primero salvo que no pueda ser; ensureData()
 * lo decide por columna), 'Q1 2024', '2024-W05', 'ene 2024', '15 de marzo de 2024'.
 * Sin zona horaria, la hora se toma tal cual (como UTC); con `Z` o `±hh:mm`
 * se respeta el desfase, así datos con zonas distintas se ordenan bien.
 */
export function parseDate(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') {
    // Una misma fecha se lee varias veces por gráfico (tipo de campo, valor de x):
    // el texto es inmutable, así que el resultado se guarda por texto.
    const hit = DATE_MEMO.get(v);
    if (hit !== undefined) return hit;
    const s = v.trim(), m = ISO.exec(s);
    const t = m ? isoToMs(m) : looseDate(s);
    if (v.length <= 40) {
      if (DATE_MEMO.size >= DATE_MEMO_MAX) DATE_MEMO.clear();
      DATE_MEMO.set(v, t);
    }
    return t;
  }
  return NaN;
}

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
// Días del mes por aritmética. Date.UTC lleva los años 0–99 a 1900–1999; se
// replica para que "0000-02-29" siga sin ser fecha, como antes.
const daysIn = (y, mo) => {
  if (mo !== 2) return DAYS[mo - 1];
  const Y = y >= 0 && y <= 99 ? y + 1900 : y;
  return (Y % 4 === 0 && Y % 100 !== 0) || Y % 400 === 0 ? 29 : 28;
};

function isoToMs(m) {
  const y = +m[1], mo = +m[2], d = m[3] ? +m[3] : 1, h = m[4] ? +m[4] : 0, mi = m[5] ? +m[5] : 0, se = m[6] ? +m[6] : 0;
  // Rangos válidos: "2020-21" (temporada) o "2024-13" no son fechas.
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo) && h < 24 && mi < 60 && se < 60)) return NaN;
  const ms = m[7] ? Math.round(+('0.' + m[7]) * 1000) : 0;
  let t = Date.UTC(y, mo - 1, d, h, mi, se, ms);
  const z = m[8];
  if (z && z.toUpperCase() !== 'Z') {
    const sign = z[0] === '-' ? -1 : 1;
    const hh = +z.slice(1, 3), mm = +(z.slice(1).replace(':', '').slice(2, 4) || 0);
    t -= sign * (hh * 60 + mm) * 6e4;
  }
  return t;
}

const fullYear = (y) => (y.length > 2 ? +y : +y + (+y < 70 ? 2000 : 1900));
const DMY = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
/** '15/03/2024 10:30' → [15, 3, 2024, 10, 30, 0, '/']; null si no tiene esa forma. Año de dos cifras, solo con /. */
export function dmyParts(s) {
  const m = DMY.exec(s);
  return m && (m[4].length > 2 || m[2] === '/') ? [+m[1], +m[3], fullYear(m[4]), +(m[5] ?? 0), +(m[6] ?? 0), +(m[7] ?? 0), m[2]] : null;
}

const strip = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MONTH_NAMES = ['enero january janeiro janvier januar', 'febrero february fevereiro fevrier februar', 'marzo march marco mars marz maerz', 'abril april avril', 'mayo may maio mai', 'junio june junho juin juni', 'julio july julho juillet juli', 'agosto august aout', 'septiembre setiembre september setembro septembre', 'octubre october outubro octobre oktober', 'noviembre november novembro novembre', 'diciembre december dezembro decembre dezember'].map((l) => l.split(' '));

/** Mes (1–12) de un nombre o abreviatura de 3 o más letras en es, en, pt, fr o de; 0 si no es un mes. */
export function monthOf(name) {
  const k = strip(String(name)).replace(/\.$/, '');
  if (k.length < 3) return 0;
  const hit = MONTH_NAMES.flatMap((names, i) => (names.some((n) => n.startsWith(k)) ? [i + 1] : []));
  return hit.length === 1 ? hit[0] : 0; // "jui" (juin, juillet) no dice cuál
}

const utc = (y, mo, d = 1, h = 0, mi = 0, s = 0) => (mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo) && h < 24 && mi < 60 && s < 60 ? Date.UTC(y, mo - 1, d, h, mi, s) : NaN);

/** Fechas escritas de otra forma que ISO. NaN si no es una. */
function looseDate(s) {
  if (s.length > 32 || !/\d\d/.test(s)) return NaN;
  let m;
  if ((m = /^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})$/.exec(s))) return utc(+m[1], +m[3], +m[4]);
  if ((m = /^(\d{1,2})[/-]((?:1[89]|2[01])\d\d)$/.exec(s))) return utc(+m[2], +m[1]);
  if ((m = dmyParts(s))) return m[1] > 12 ? utc(m[2], m[0], m[1], m[3], m[4], m[5]) : utc(m[2], m[1], m[0], m[3], m[4], m[5]);
  if ((m = /^(?:[QT]([1-4])|([1-4])T)[ \-/]?['’]?(\d{4})$/i.exec(s))) return utc(+m[3], (m[1] ?? m[2]) * 3 - 2);
  if ((m = /^(\d{4})[ \-/]?(?:[QT]([1-4])|([1-4])T)$/i.exec(s))) return utc(+m[1], (m[2] ?? m[3]) * 3 - 2);
  if ((m = /^(\d{4})[ -]?W(\d{1,2})$/i.exec(s))) {
    // Semana ISO: el lunes de la semana 1 es el de la semana del 4 de enero.
    const jan4 = Date.UTC(+m[1], 0, 4), t = jan4 + ((+m[2] - 1) * 7 - ((new Date(jan4).getUTCDay() + 6) % 7)) * 864e5;
    // La semana 53 solo existe si su jueves cae en ese año.
    return +m[2] >= 1 && new Date(t + 3 * 864e5).getUTCFullYear() === +m[1] ? t : NaN;
  }
  // Con el nombre del mes: "ene 2024", "Jan-24", "2024 mars", "15 de marzo de 2024", "Mar 5, 2024".
  const w = s.replace(/['’]/g, ' ').split(/[\s,/-]+/).filter((t) => t && !/^(de|del|of)$/i.test(t));
  if (w.length < 2 || w.length > 3) return NaN;
  const at = w.findIndex((t) => /^\p{L}/u.test(t)), mo = at < 0 ? 0 : monthOf(w[at]);
  if (!mo) return NaN;
  const nums = w.filter((_, i) => i !== at);
  if (!nums.every((t) => /^\d{1,4}(\.|st|nd|rd|th|er|º)?$/i.test(t))) return NaN;
  const yi = nums.findIndex((t) => /^\d{4}$/.test(t));
  if (nums.length === 1) return yi === 0 ? utc(+nums[0], mo) : at === 0 && /[-'’]\d{2}$/.test(s) ? utc(fullYear(nums[0]), mo) : NaN;
  return yi < 0 ? NaN : utc(+nums[yi], mo, parseInt(nums[1 - yi], 10));
}

export const isDateLike = (v) => (v instanceof Date && !Number.isNaN(+v)) || (typeof v === 'string' && Number.isFinite(parseDate(v)));

/**
 * Fecha legible. `unit`: 'year' | 'quarter' | 'month' | 'day' | 'hour' | 'minute' | 'second'.
 * En 'hour'/'minute'/'second', `withYear`: true → fecha completa + "HH:mm";
 * 'day' → fecha sin año + hora; false → solo "HH:mm".
 */
export function formatDate(ms, unit, locale = 'es', withYear = true) {
  const d = new Date(ms);
  const l = loc(locale);
  const y = d.getUTCFullYear();
  const m = MONTHS[l][d.getUTCMonth()];
  if (unit === 'hour' || unit === 'minute' || unit === 'second') {
    const hm = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + (unit === 'second' ? ':' + String(d.getUTCSeconds()).padStart(2, '0') : '');
    if (withYear === false) return hm;
    return formatDate(ms, 'day', l, withYear !== 'day') + ' ' + hm;
  }
  if (unit === 'year') return String(y);
  if (unit === 'quarter') return `T${Math.floor(d.getUTCMonth() / 3) + 1}${withYear ? ' ' + y : ''}`.replace('T', l === 'en' || l === 'de' ? 'Q' : 'T');
  if (unit === 'month') return withYear ? `${m} ${y}` : m;
  const day = d.getUTCDate();
  if (l === 'en') return `${m} ${day}${withYear ? ', ' + y : ''}`;
  if (l === 'de') return `${day}. ${m}${withYear ? ' ' + y : ''}`;
  return `${day} ${m}${withYear ? ' ' + y : ''}`;
}

/** Fechas ISO usadas como nombres (columnas, paneles): «2024-01» → «ene 2024». Si alguna no lo es, todas quedan como vienen. */
export function dateNames(values, locale) {
  const month = values.every((v) => /^\d{4}-\d{2}$/.test(v));
  return month || values.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)) ? (v) => formatDate(parseDate(v), month ? 'month' : 'day', locale) : String;
}

/** Una parte de un total como porcentaje: 1 decimal bajo 10 %, «<0,1%» para una parte que no es cero. */
export function shareFmt(locale) {
  return (v, total) => {
    const p = total > 0 ? (v / total) * 100 : 0;
    // Una parte que no es cero no se escribe «0 %»: se dice que es menos de 0,1 %.
    if (p > 0 && p < 0.05) return '<' + formatNumber(0.1, 1, locale) + '%';
    return formatNumber(p, p < 1 ? 1 : p < 10 ? 1 : 0, locale, true) + '%';
  };
}

/** Con signo: «+3», «−3», «0» (el menos tipográfico). */
export const signed = (f) => (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v));

// ── Porcentajes sueltos ─────────────────────────────────────────────────────

/**
 * Un valor ya en puntos porcentuales (0–100) como «12%» / «12,5%».
 * `signed` antepone «+»/«−»; `space` deja «12 %» (la convención francesa y española en tablas).
 */
export function pct(v, locale = 'es', { decimals = 0, trim = false, signed = false, space = false } = {}) {
  const sign = signed ? (v > 0 ? '+' : v < 0 ? '−' : '') : '';
  return sign + formatNumber(signed ? Math.abs(v) : v, decimals, locale, trim) + (space ? ' %' : '%');
}

/** Una variación (fracción: 0,12 = 12 %) como «12%», con 1 decimal bajo el 10 %; `signed` antepone el signo. */
export const deltaPct = (c, locale = 'es', { signed = false } = {}) => pct(signed ? c * 100 : Math.abs(c) * 100, locale, { decimals: Math.abs(c) < 0.1 ? 1 : 0, trim: true, signed });
