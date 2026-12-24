// Preparación de datos: validación con mensajes útiles para agentes,
// inferencia de campos, formato ancho → largo y agregación.
import { isDateLike, parseDate, dmyParts, monthOf } from './format.js';
import { ctx } from './context.js';
import { esEn, langOf } from './i18n.js';
export { aggregate } from './stats.js';

export class PlotError extends Error {
  constructor(message, hint) {
    super(hint ? `${message}\n→ ${hint}` : message);
    this.name = 'PlotError';
    this.hint = hint;
  }
}

const CODES = 'USD|EUR|GBP|CHF|MXN|ARS|PEN|BRL|UYU';
// Signo escrito como raya, monedas (símbolo o código aparte), "%", el "'" de miles y el ".-" final.
const NOISE = new RegExp(`\\b(${CODES})\\s|\\s(${CODES})$|\\b(US|MX|AR|R)\\$|^S/\\.?(?=\\s*\\d)|CLP|UF|[\\s$€£%]`, 'g');
const bareNum = (v) => {
  const s = String(v).trim();
  if (!/\d/.test(s) || /^-?[\d.,]+$/.test(s)) return s;
  return s.replace(/^[−–](?=[\s\d.,$€£])/, '-').replace(NOISE, '').replace(/(\d)[.,]-$/, '$1').replace(/(\d)['’](?=\d{3}(?!\d))/g, '$1').replace('−', '-');
};
// Solo símbolos ("%", "$", " ") no es el 0; y nada de "0x10" ni "Infinity".
const NUMERIC = /^[+-]?(\d[\d.,]*|[.,]\d[\d.,]*)(e[+-]?\d+)?$/i;

/** Convierte a número de forma tolerante ("1.234,5", "12%", "$ 3.000"). NaN si no lo es (tampoco Infinity). */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return NaN;
  let s = bareNum(v);
  if (!NUMERIC.test(s)) return NaN;
  const hasC = s.includes(','), hasD = s.includes('.');
  if (hasC && hasD) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (hasC) s = !/^[+-]?0?,/.test(s) && /,\d{3}(?!\d)/.test(s) && !/,\d{1,2}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (hasD && /^[+-]?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Una coordenada en texto: su único separador es decimal ("-70.648" no son setenta mil grados). */
export function coord(v) {
  const s = typeof v === 'string' ? bareNum(v).replace(',', '.') : '';
  return /^[+-]?\d{1,3}\.\d+$/.test(s) ? Number(s) : num(v);
}

/**
 * Separador decimal de una columna de textos ('.' o ','), o null si nada lo
 * dice. "1.234" solo es ambiguo; junto a "1.5" o "0.125" el punto es decimal.
 */
function decimalOf(texts) {
  const dec = {}, group = {};
  for (const t of texts) {
    if (!t.includes('.') && !t.includes(',')) continue;
    // Lo común (solo dígitos y separadores) no pasa por el resto de la limpieza.
    const s = /^[\d.,]+$/.test(t) ? t : bareNum(t);
    if (s !== t && !NUMERIC.test(s)) continue;
    const d = s.lastIndexOf('.'), c = s.lastIndexOf(','), last = d > c ? '.' : ',', other = d > c ? ',' : '.';
    if (d >= 0 && c >= 0) { dec[last] = group[other] = true; continue; }
    const at = d > c ? d : c, sign = s[0] === '-' || s[0] === '+' ? 1 : 0;
    if (s.indexOf(last) !== at) group[last] = true;
    else if (s.length - at !== 4 || at - sign > 3 || at === sign || s[sign] === '0') dec[last] = true;
  }
  const D = dec['.'] || (group[','] && !group['.']), C = dec[','] || (group['.'] && !group[',']);
  return D && !C ? '.' : C && !D ? ',' : null;
}

/** El número de `v` con el decimal de su columna, solo si num() lo leería distinto ("1.234" con decimal "."); si no, undefined. */
function misread(v, dec) {
  if (typeof v !== 'string') return undefined;
  const at = dec ? v.indexOf(dec) : -1;
  if (at < 0 || v.length - at < 4) return undefined;
  const s = bareNum(v), n = NUMERIC.test(s) ? Number(s.replace(dec === '.' ? /,/g : /\./g, '').replace(dec, '.')) : NaN;
  return Number.isFinite(n) && n !== num(v) ? n : undefined;
}

// ── Lectura por columna ────────────────────────────────────────────────────
// Un valor suelto no dice si "1.234" es mil o uno coma dos, si 01/02/2024 es
// enero o febrero, ni si una medianoche es la local. La columna sí: aquí se
// reescriben sólo los valores que num() y parseDate() leerían mal.
let TIDY = new WeakMap();
const SNIFF = 20;

/** Cómo escribe el idioma: 2, mes/día y punto decimal (inglés de EE. UU.); 1, día/mes y punto decimal (en-GB…); 0, los demás. */
export const readsEn = (locale) => (langOf(locale) !== 'en' ? 0 : /^en[-_](?!us)/i.test(String(locale)) ? 1 : 2);

function tidy(rows, en) {
  const hit = TIDY.get(rows);
  if (hit && hit.en === en) return hit.out;
  const fix = new Map();
  for (const f of fieldsOf(rows)) {
    let texts = 0, seen = null;
    for (const r of rows) {
      const v = r[f];
      if (typeof v === 'string') {
        // "2024-…" ya es ISO; lo que no parte como número ni fecha con números no se toca.
        if (/^\s*[-+−$€£(]*\s*[\d.,]/.test(v) && v[4] !== '-') { seen = 'text'; break; }
        if (++texts > SNIFF) break;
      } else if (v instanceof Date) { seen = 'date'; break; }
    }
    if (!seen) continue;
    const vals = rows.map((r) => r[f]);
    if (seen === 'date') {
      const ds = vals.filter((v) => v instanceof Date && !Number.isNaN(+v));
      // Medianoche local, también el día en que el cambio de hora se la salta (Chile: 00:00 → 01:00).
      const local = (d) => +new Date(d.getFullYear(), d.getMonth(), d.getDate()) === +d;
      const shift = ds.every(local) && ds.some((d) => +d % 864e5);
      const ms = (d) => (shift ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : +d);
      const cut = ds.every((d) => ms(d) % 864e5 === 0) ? 10 : 24;
      // Texto ISO, que todos los tipos leen y rotulan; una fecha inválida es un dato que falta.
      fix.set(f, (v) => (!(v instanceof Date) ? v : Number.isNaN(+v) ? null : new Date(ms(v)).toISOString().slice(0, cut)));
      continue;
    }
    const strs = vals.filter((v) => typeof v === 'string');
    const order = dayMonthOrder(strs, en === 2);
    if (order === 'mdy') {
      const p2 = (n) => String(n).padStart(2, '0');
      fix.set(f, (v) => { const p = typeof v === 'string' && dmyParts(v.trim()); return p ? `${p[2]}-${p2(p[0])}-${p2(p[1])}${p[3] || p[4] || p[5] ? ` ${p2(p[3])}:${p2(p[4])}:${p2(p[5])}` : ''}` : v; });
    } else if (!order) {
      const paren = (v) => (typeof v === 'string' ? /^\s*[$€£]?\s*\(([^()-]+)\)\s*$/.exec(v)?.[1] : undefined);
      if (strs.some((v) => Number.isFinite(num(paren(v)))) && vals.some((v) => Number.isFinite(num(v)))) {
        const dec = decimalOf(strs.map((v) => paren(v) ?? v)) ?? (en ? '.' : null);
        fix.set(f, (v) => { const p = paren(v), n = p === undefined ? NaN : misread(p, dec) ?? num(p); return Number.isFinite(n) ? -n : misread(v, dec) ?? v; });
        continue;
      }
      const dec = decimalOf(strs) ?? (en ? '.' : null); // en inglés el punto nunca separa miles
      if (dec && strs.some((v) => misread(v, dec) !== undefined)) fix.set(f, (v) => misread(v, dec) ?? v);
    }
  }
  const out = fix.size ? rows.map((r) => { const o = { ...r }; for (const [f, fn] of fix) if (f in o) o[f] = fn(o[f]); return o; }) : rows;
  TIDY.set(rows, { en, out, fix });
  if (out !== rows) TIDY.set(out, { en, out, fix });
  return out;
}

/** Un valor del campo `f` escrito en el spec (xDomain, annotations, dashedFrom…), leído como su columna. */
export const asColumn = (rows, f, v) => { const fn = TIDY.get(rows)?.fix.get(f); return fn ? fn(v) : v; };

/** Un valor de x escrito en el spec, en la unidad del eje. En un eje de fechas, un año suelto (2025, "2025") es su 1 de enero. */
export function optionX(v, kind) {
  if (kind === 'year' && typeof v === 'string' && !Number.isFinite(num(v))) { const t = parseDate(v); return Number.isFinite(t) ? new Date(t).getUTCFullYear() : NaN; }
  if (kind !== 'date') return num(v);
  if (typeof v === 'number') return Math.abs(v) < 1e5 ? Date.UTC(v, 0, 1) : v;
  return /^\s*\d{4}\s*$/.test(v) ? Date.UTC(+v, 0, 1) : parseDate(v);
}

/**
 * Orden de una columna de fechas con barras: 'dmy', 'mdy' o null si no lo son.
 * Lo decide una parte sobre 12; si ninguna lo dice, el idioma (inglés: mes primero).
 */
export function dayMonthOrder(texts, en, onAmbiguous) {
  let n = 0, a = false, b = false, slash = true;
  for (const t of texts) {
    const p = /^\s*\d\d?[/.-]\d\d?[/.-]/.test(t) ? dmyParts(t.trim()) : null;
    if (!p) continue;
    n++; if (p[0] > 12) a = true; if (p[1] > 12) b = true; if (p[6] !== '/') slash = false;
  }
  if (!n) return null;
  if (a === b) onAmbiguous?.();
  return b && !a ? 'mdy' : a || b ? 'dmy' : en && slash ? 'mdy' : 'dmy';
}

/** Campos de la tabla, según sus primeras 50 filas (ver también hasField). */
export function fieldsOf(data) {
  const set = new Set();
  for (const row of data.slice(0, 50)) if (row && typeof row === 'object') Object.keys(row).forEach((k) => set.add(k));
  return [...set];
}

/** ¿Existe el campo? Recorre todas las filas solo si no está en las primeras. */
export const hasField = (data, f) => fieldsOf(data).includes(f) || data.some((r) => r && typeof r === 'object' && Object.hasOwn(r, f));

// ── Formas compactas de `data` ─────────────────────────────────────────────
// Filas como objetos repiten cada nombre de campo en cada fila. Para tablas
// grandes (y para el costo en tokens de un agente) se aceptan también:
//   columnas:          { region: ["Biobío", "Ñuble"], ventas: [1240, 830] }
//   encabezado + filas: [["region", "ventas"], ["Biobío", 1240], ["Ñuble", 830]]
//                      { columns: ["region", "ventas"], rows: [["Biobío", 1240], …] }
//   texto CSV / TSV:   "region,ventas\nBiobío,1240\nÑuble,830"
// Todas se convierten a filas una sola vez (se recuerda por objeto).
let ROWS = new WeakMap();
/** Un Date suelto del spec (el periodo de un KPI) → 'AAAA-MM-DD' si es medianoche, o ISO con hora: como queda su columna. */
export function dayOf(v) {
  if (!(v instanceof Date)) return v;
  if (Number.isNaN(+v)) return null;
  if (+v % 864e5 === 0) return v.toISOString().slice(0, 10);
  if (+new Date(v.getFullYear(), v.getMonth(), v.getDate()) !== +v) return v.toISOString();
  return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())).toISOString().slice(0, 10);
}
// `r["__proto__"] = v` cambiaría el prototipo de la fila: ese nombre de campo se descarta.
const safeKey = (k) => k !== '__proto__';
let lastText = null, lastTextRows = null;

/** Convierte cualquier forma aceptada de `data` a filas; lo demás vuelve tal cual. */
export function toRows(data) {
  if (data === null || data === undefined) return data;
  if (typeof data === 'string') {
    if (data === lastText) return lastTextRows;
    const rows = parseJSON(data) ?? parseDelimited(data);
    if (!rows) return data;
    // Se guarda sólo un texto chico (lint, plot y describe leen el mismo
    // spec): uno grande quedaría retenido después del último gráfico.
    if (data.length <= 1 << 20) { lastText = data; lastTextRows = rows; }
    return rows;
  }
  if (typeof data !== 'object') return data;
  const hit = ROWS.get(data);
  if (hit) return hit;
  let out = null;
  const isHeader = (h) => Array.isArray(h) && h.length > 0 && h.every((c) => typeof c === 'string');
  if (Array.isArray(data)) {
    if (data.length && isHeader(data[0]) && data.every(Array.isArray)) out = fromMatrix(data[0], data, 1);
  } else {
    const cols = data.columns ?? data.fields ?? data.header;
    const body = data.rows ?? data.values ?? data.data;
    if (isHeader(cols) && Array.isArray(body) && body.every(Array.isArray)) out = fromMatrix(cols, body, 0);
    // { columns: ["a", "b"], rows: [{ a, b }, …] }: las filas ya traen sus nombres.
    else if (isHeader(cols) && Array.isArray(body) && body.length && body.every((r) => r && typeof r === 'object' && cols.some((c) => c in r))) out = body;
    // { values: [{…}, …] }: las filas, envueltas.
    else if (Array.isArray(body) && body.length && Object.keys(data).length === 1 && body.every((r) => r && typeof r === 'object' && !Array.isArray(r))) out = body;
    // { labels: […], datasets: [{ label, data: […] }] }: con dos conjuntos o más, uno por serie.
    else if (Array.isArray(data.labels) && Array.isArray(data.datasets) && data.datasets.every((d) => Array.isArray(d?.data))) {
      const many = data.datasets.length > 1;
      out = data.datasets.flatMap((d, k) => data.labels.map((label, i) => ({ label, value: d.data[i], ...(many ? { series: String(d.label ?? k + 1) } : {}) })));
    }
    else {
      const keys = Object.keys(data);
      if (keys.length && keys.every((k) => Array.isArray(data[k]))) {
        let n = 0;
        const ks = keys.filter(safeKey);
        for (const k of ks) if (data[k].length > n) n = data[k].length;
        out = new Array(n);
        for (let i = 0; i < n; i++) {
          const r = {};
          for (const k of ks) { const v = data[k][i]; if (v !== undefined) r[k] = v; }
          out[i] = r;
        }
      }
    }
  }
  if (out) ROWS.set(data, out);
  return out ?? data;
}

function fromMatrix(head, body, from) {
  const out = new Array(Math.max(0, body.length - from));
  for (let i = from; i < body.length; i++) {
    const row = body[i], r = {};
    for (let j = 0; j < head.length; j++) { const v = row[j]; if (v !== undefined && safeKey(head[j])) r[head[j]] = v; }
    out[i - from] = r;
  }
  return out;
}

/** Datos que llegan como texto JSON (un agente los codifica dos veces): filas, o null si no lo es. */
function parseJSON(text) {
  if (!/^\s*[[{]/.test(text)) return null;
  try { const v = JSON.parse(text), rows = toRows(v); return rows && typeof rows === 'object' ? rows : null; } catch { return null; }
}

const DOT3 = /^-?[1-9]\d{0,2}\.\d{3}$/; // "2.300": dos mil trescientos o dos coma tres
const PLAIN_NUM = /^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/;

/** CSV / TSV / «;» con comillas dobles. Devuelve null si no parece una tabla. */
function parseDelimited(text) {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^\s*\n/, '').replace(/\n+$/, '');
  const nl = src.indexOf('\n');
  if (nl < 0) return null;
  const first = src.slice(0, nl).replace(/"[^"]*"/g, '');
  const count = (c) => first.split(c).length - 1;
  const delim = ['\t', ';', ',', '|'].map((c) => [c, count(c)]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { q = true; cell = ''; }
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  const head = rows[0].map((h) => h.trim());
  if (head.every((h) => h === '')) return null;
  // Una columna sin nombre: la del índice (0, 1, 2…) o la que deja un separador al final sobran; otra se llama por su lugar.
  head.forEach((h, j) => {
    if (h) return;
    const vs = rows.slice(1).map((r) => (r[j] ?? '').trim());
    head[j] = vs.every((v, i) => v === '' || +v === i + +vs[0]) ? '__proto__' : `col${j + 1}`;
  });
  // Si la columna usa coma decimal ("1.240,5"), su "2.300" es dos mil trescientos: queda como texto para num().
  // También si trae "1.234.567". Con "1.240" y nada más que lo diga, queda como texto y se lee igual que en filas
  // (tidy, por idioma), salvo entre comas, donde el punto es el decimal.
  const dots = head.map((_, j) => {
    if (!rows.some((r, i) => i && DOT3.test(r[j]?.trim()))) return false;
    const dec = decimalOf(rows.slice(1).map((r) => (r[j] ?? '').trim()));
    return dec === ',' || (dec === null && delim !== ',');
  });
  const cellValue = (v, j) => {
    const t = v.trim();
    if (t === '') return null;
    return PLAIN_NUM.test(t) && !(dots[j] && DOT3.test(t)) ? Number(t) : t;
  };
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    if (cells.length === 1 && cells[0].trim() === '') continue;
    const r = {};
    for (let j = 0; j < head.length; j++) if (safeKey(head[j])) r[head[j]] = j < cells.length ? cellValue(cells[j], j) : null;
    out.push(r);
  }
  return out;
}

/**
 * Filas → encabezado + filas ([["campo", …], [v, …], …]) para incrustar datos en
 * una página: los nombres de campo van una vez. Solo si todas las filas tienen
 * los mismos campos (si no, vuelven tal cual).
 */
export function packTable(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return rows;
  const r0 = rows[0];
  if (!r0 || typeof r0 !== 'object' || Array.isArray(r0)) return rows;
  const keys = Object.keys(r0);
  if (!keys.length) return rows;
  const out = [keys];
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return rows;
    let n = 0;
    for (const k in r) { n++; if (!(k in r0)) return rows; }
    if (n !== keys.length) return rows;
    const vals = new Array(keys.length);
    for (let j = 0; j < keys.length; j++) { const v = r[keys[j]]; if (v === undefined) return rows; vals[j] = v; }
    out.push(vals);
  }
  return out;
}

/** Lo que `highlight` destaca, como Set de textos (null si no hay). */
export const highlightSet = (spec) => (spec.highlight == null ? null : new Set([].concat(spec.highlight).map(String)));

/** ¿Falta el valor? (undefined, null o texto vacío; el 0 y el false no faltan). */
export const blank = (v) => v === undefined || v === null || v === '';

/** `color` como campo (para agrupar por color) y no como un color literal (#hex, rgb(), hsl()). */
const LITERAL_COLOR = /^\s*(#|(rgb|hsl)a?\()/i;
export const colorField = (spec) => (typeof spec.color === 'string' && !LITERAL_COLOR.test(spec.color) ? spec.color : undefined);

/** `color` como color literal (#hex, rgb(), hsl()): el color de la serie única. */
export const colorLiteral = (spec) => (typeof spec.color === 'string' && LITERAL_COLOR.test(spec.color) ? spec.color.trim() : undefined);

/** Añade `v` a la lista de `k` en un Map de listas (la crea si falta). */
export const push = (m, k, v) => {
  if (!m.has(k)) m.set(k, []);
  m.get(k).push(v);
};

/** Primer candidato que existe entre los campos. */
export const pick = (fields, cands) => cands.find((c) => fields.includes(c));

export function ensureData(spec) {
  let data = toRows(spec.data);
  const en = readsEn(spec.locale), hit = TIDY.get(data);
  if (hit && hit.en === en) return hit.out; // ya revisada en este gráfico
  if (!Array.isArray(data)) {
    if (data && typeof data === 'object') {
      // { "Biobío": 10, "Ñuble": 5 } → filas
      data = Object.entries(data).map(([k, v]) => ({ label: k, value: v }));
    } else throw new PlotError(esEn(spec.locale, '`data` debe ser una tabla: filas, columnas o CSV.', '`data` must be a table: rows, columns or CSV.'), esEn(spec.locale, 'Ejemplos', 'Examples') + ': [{ region: "Biobío", ventas: 120 }] · { region: ["Biobío"], ventas: [120] } · [["region", "ventas"], ["Biobío", 120]] · "region,ventas\\nBiobío,120"');
  }
  if (data.length && typeof data[0] !== 'object') {
    data = data.map((v, i) => ({ index: i + 1, value: v }));
  }
  const okRow = (r) => r && typeof r === 'object';
  return tidy(data.every(okRow) ? data : data.filter(okRow), en);
}

/** Lanza si el campo no está en los datos. El idioma es el del gráfico que se dibuja (contexto). */
export function requireField(data, field, role, locale = ctx.locale) {
  if (field === undefined || field === null || hasField(data, field)) return;
  const list = fieldsOf(data).map((f) => `"${f}"`).join(', ');
  throw new PlotError(
    esEn(locale, `El campo "${field}" (${role}) no existe en los datos.`, `The field "${field}" (${role}) is not in the data.`),
    esEn(locale, `Campos disponibles: ${list || '(ninguno)'}`, `Available fields: ${list || '(none)'}`)
  );
}

// Textos que dicen "sin dato": no cambian el tipo de una columna de fechas o números.
const NA_TEXT = /^\s*(n\/[ad]|n\.[ad]\.?|#n\/a|nan?|null|s\/[id]|-+|–|—|\.{2,3})\s*$/i;
const NO_DATA = /^\((sin dato|no data|sem dados|sans données|keine daten)\)$/i;
/** ¿Es el rótulo que la biblioteca da a una categoría vacía ("(sin dato)", en sus cinco idiomas)? */
export const isNoData = (v) => typeof v === 'string' && NO_DATA.test(v);
const skip = (v) => blank(v) || (typeof v === 'string' && (NA_TEXT.test(v) || NO_DATA.test(v)));
/** Orden de años o números; lo que no se lee como número ("(sin dato)") va al final. */
export const numAsc = (a, b) => { const x = num(a), y = num(b); return Number.isNaN(x) || Number.isNaN(y) ? Number.isNaN(x) - Number.isNaN(y) : x - y; };

const isNumericField = (data, f) => {
  let n = 0, ok = 0;
  for (const r of data.slice(0, 200)) {
    const v = r[f];
    if (skip(v)) continue;
    n++;
    if (typeof v === 'number' || (typeof v === 'string' && !isDateLike(v) && Number.isFinite(num(v)))) ok++;
  }
  return n > 0 && ok / n > 0.9;
};

let KINDS = new WeakMap();
let YEAR_ROLE = new Set();
/** Antes de cada gráfico: los datos pudieron cambiar en su sitio. */
export const resetKinds = () => { KINDS = new WeakMap(); TIDY = new WeakMap(); ROWS = new WeakMap(); YEAR_ROLE = new Set(); };
/** Campos que el spec pone en el tiempo (`x` de una línea, `time`…): con enteros de 1800 a 2100, son años. */
export const yearRole = (...fields) => { for (const f of fields) if (typeof f === 'string') YEAR_ROLE.add(f); };

// Una venta de 1.500 no es el año 1500. Un campo es de años si su nombre lo
// dice, o si sus valores (1800–2100) van en pasos iguales, como años.
const YEAR_WORDS = new Set('ano anos anio anios year years yr annee annees an jahr jahre periodo periodos periode period temporada season cohorte cohort'.split(' '));
const YEAR_HINTS = new Set('de del of fecha date time tiempo censo census eleccion election edicion edition ola wave inicio start desde since hasta fin end nacimiento birth fundacion founded fiscal calendar academico academic'.split(' '));
function isYears(f, distinct) {
  const w = humanize(f).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/);
  const named = w.some((t) => YEAR_WORDS.has(t));
  if (named && w.every((t) => YEAR_WORDS.has(t) || YEAR_HINTS.has(t))) return true;
  const v = [...distinct].sort((a, b) => a - b), n = v.length;
  if (v[0] < 1800 || v[n - 1] > 2100) return false;
  if (named || YEAR_ROLE.has(f) || w.every((t) => YEAR_HINTS.has(t))) return true;
  const step = v[1] - v[0];
  return n > 2 && step <= 10 && v.every((x, i) => !i || x - v[i - 1] === step);
}

const AGGREGATES = { sum: 'sum suma soma total', mean: 'mean avg average promedio media moyenne mittelwert', median: 'median mediana mediane', max: 'max maximo maximum', min: 'min minimo minimum', count: 'count n conteo cuenta', first: 'first primero', last: 'last ultimo' };
/** Nombre canónico de `aggregate` ("promedio" → "mean"). Lanza si no se conoce: antes se sumaba en silencio. */
export function aggregateName(how, locale) {
  const k = plain(how), hit = Object.keys(AGGREGATES).find((a) => AGGREGATES[a].split(' ').includes(k));
  if (hit) return hit;
  throw new PlotError(esEn(locale, `\`aggregate: "${how}"\` no es un resumen conocido.`, `\`aggregate: "${how}"\` is not a known summary.`), esEn(locale, 'Usa', 'Use') + `: ${Object.keys(AGGREGATES).map((a) => `"${a}"`).join(', ')}.`);
}

/** Nombre corto de cada resumen, para ejes, leyendas y tooltips. */
export const howName = (how, locale) => ({
  sum: esEn(locale, 'suma', 'sum'), mean: esEn(locale, 'promedio', 'mean'), avg: esEn(locale, 'promedio', 'mean'), median: esEn(locale, 'mediana', 'median'), count: esEn(locale, 'conteo', 'count'),
  max: esEn(locale, 'máximo', 'max'), min: esEn(locale, 'mínimo', 'min'), first: esEn(locale, 'primero', 'first'), last: esEn(locale, 'último', 'last'),
}[how] ?? how);

/** `format` para un campo de años (sin separador de miles); undefined si no lo es. */
export const yearFormat = (data, f) => (typeof f === 'string' && fieldKind(data, f) === 'year' ? 'year' : undefined);

export const fieldKind = (data, f) => {
  let m = KINDS.get(data);
  if (!m) KINDS.set(data, (m = new Map()));
  let k = m.get(f);
  if (k === undefined) m.set(f, (k = kindOf(data, f)));
  return k;
};
const kindOf = (data, f) => {
  // Una columna es de fechas con 90% de fechas: un "pendiente" suelto no vuelve el eje categórico.
  let any = false, dates = 0, bad = 0;
  for (const r of data) {
    const v = r[f];
    if (blank(v)) continue;
    any = true;
    if (isDateLike(v)) dates++;
    else if (!skip(v) && (++bad > 0.1 * data.length || (!dates && bad > SNIFF))) break;
  }
  if (!any) return 'empty';
  if (dates && bad <= 0.1 * (dates + bad)) return 'date';
  if (!isNumericField(data, f)) return 'category';
  const distinct = new Set();
  for (const r of data) { const v = r[f]; if (skip(v)) continue; const n = num(v); if (!(Number.isInteger(n) && n >= 1000 && n <= 2999)) return 'number'; distinct.add(n); }
  return isYears(f, distinct) ? 'year' : 'number';
};

/** Elige x / y si el agente no los indicó. `kinds` sólo trae lo que hizo falta mirar. */
export function inferXY(spec, data) {
  if (spec.x && spec.y) return { x: spec.x, y: spec.y, kinds: {} };
  const fields = fieldsOf(data);
  const kinds = Object.fromEntries(fields.map((f) => [f, fieldKind(data, f)]));
  let { x, y } = spec;
  const nums = fields.filter((f) => kinds[f] === 'number');
  if (!x) x = fields.find((f) => kinds[f] === 'date' || kinds[f] === 'year') || fields.find((f) => kinds[f] === 'category') || fields.find((f) => f !== y);
  if (!y) y = nums.find((f) => f !== x) || fields.find((f) => f !== x);
  return { x, y, kinds };
}

/**
 * y: ['ventas', 'costos'] → formato largo con un campo de serie.
 * Así los agentes pueden pasar tablas anchas sin transformarlas.
 */
export function melt(data, x, ys, seriesName = '__series', valueName = '__value', labels = {}) {
  const out = [];
  const names = ys.map((f) => labels[f] || humanize(f));
  for (const r of data) ys.forEach((f, i) => out.push({ ...r, [x]: r[x], [seriesName]: names[i], [valueName]: r[f] }));
  return out;
}

/**
 * Filas, campo de serie y campo y de un spec que puede traer `y` como lista
 * (tabla ancha): con dos o más, se funden en `__series` / `__value`.
 */
export function wideRows(spec) {
  const data = ensureData(spec), y = spec.y;
  if (!Array.isArray(y)) return { data, series: seriesField(spec), y };
  if (y.length < 2) return { data, series: seriesField(spec), y: y[0] };
  return { data: melt(data, spec.x, y, '__series', '__value', spec.labelsFor || {}), series: '__series', y: '__value' };
}

export function uniq(arr) {
  const seen = new Set();
  const out = [];
  for (const v of arr) {
    const k = v instanceof Date ? v.getTime() : v;
    if (!seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out;
}

/** Valor de x normalizado: fecha → ms, año → número, si no, texto. */
export function xValue(v, kind) {
  if (kind === 'date') return parseDate(v);
  if (kind === 'year' || kind === 'number') return num(v);
  return v === null || v === undefined ? '' : String(v);
}

export const humanize = (f) =>
  String(f ?? '')
    .replace(/^__.*/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());

// ── Nombres de campo reconocidos ───────────────────────────────────────────

// Palabras enteras: "registrations" no es una ratio, ni "messages" una edad.
const wordIn = (list) => { const re = new RegExp(`(^|[^a-z])(${list})(e?s)?([^a-z]|$)`); return (f) => re.test(plain(humanize(f))); };
const PCT_WORDS = 'rate|tasa|taxa|taux|pct|percent|percentage|porcentaje|share|anteil|ratio|margin|margen|proporcion|proportion|participacion';
/** ¿El nombre dice que es un porcentaje o una proporción? */
export const isPctName = (f) => /%/.test(String(f)) || wordIsPct(f);
const wordIsPct = wordIn(PCT_WORDS);
const wordIsMean = wordIn('avg|average|mean|promedio|media|median|mediana|price|precio|preco|prix|preis|score|puntaje|puntuacion|rating|nota|indice|index|edad|age|temp|temperature|temperatura');
/** ¿Es una medida que se promedia (tasa, precio, nota, edad…)? Sumarla no dice nada. */
export const isRateName = (f) => isPctName(f) || wordIsMean(f);

/** Nombres de longitud y latitud que se reconocen solos (sin distinguir mayúsculas). */
export const LON_NAMES = ['lon', 'lng', 'long', 'longitude', 'longitud'];
export const LAT_NAMES = ['lat', 'latitude', 'latitud'];

/** Primer campo cuyo nombre, en minúsculas, está en `names`. */
export const findField = (fields, names) => fields.find((f) => names.includes(String(f).toLowerCase()));

/** Campo de serie: `series`, su alias `hue` (seaborn) o `color` cuando nombra un campo. */
export const seriesField = (spec) => spec.series ?? spec.hue ?? colorField(spec) ?? null;

/**
 * Campo que identifica las entidades con color propio y entrada de leyenda:
 * la serie, el primer nivel de `path`, el grupo o, en donas y mapas de árbol, la etiqueta.
 */
export function entityField(spec) {
  const piece = ['donut', 'pie', 'treemap', 'sunburst'].includes(spec.type) ? spec.label ?? spec.x : null;
  return seriesField(spec) ?? (Array.isArray(spec.path) && spec.path.length ? spec.path[0] : null) ?? spec.group ?? piece;
}

// ── Orden natural de categorías ────────────────────────────────────────────

const plain = (v) => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const WEEK = ['lunes monday segunda lundi montag', 'martes tuesday terca mardi dienstag', 'miercoles wednesday quarta mercredi mittwoch', 'jueves thursday quinta jeudi donnerstag', 'viernes friday sexta vendredi freitag', 'sabado saturday sabado samedi samstag', 'domingo sunday domingo dimanche sonntag'].map((l) => l.split(' '));
// Cada idioma aparte: "mar" es martes, mardi o marzo según los que lo acompañan.
const dayRank = (lang) => (t) => WEEK.findIndex((d) => { const n = d[lang] ?? d[0], k = t.replace(/\.$/, '').replace(/-feira$/, ''); return k.length >= (lang === 4 ? 2 : 3) && n.startsWith(k); });
// Edades y otros tramos: "0-14", "15 a 29", "<18", "menos de 18", "65+", "80 y más".
const bound = (s) => num(s.replace(/\s/g, ''));
function rangeRank(t) {
  const s = t.replace(/\s*(anos|anios|years( old)?|ans|jahre|yrs?)\b\.?/g, '').trim();
  let m = /^(\d[\d.,]*)\s*(?:[-–—]|a|to|ate|bis|al)\s*(\d[\d.,]*)$/.exec(s);
  if (m) return bound(m[1]);
  m = /^(?:<|≤|<=|menos de|menor(?:es)? (?:de|a)|hasta|under|less than|up to|moins de|unter|menos que)\s*(\d[\d.,]*)$/.exec(s);
  if (m) return bound(m[1]) - 1e9;
  m = /^(?:>|≥|>=|mas de|mayor(?:es)? (?:de|a)|over|more than|plus de|uber|mais de)?\s*(\d[\d.,]*)\s*(?:\+|y mas|o mas|e mais|ou mais|and over|and older|or more|et plus|ou plus|und alter|und mehr)?$/.exec(s);
  return m ? bound(m[1]) : NaN;
}

/**
 * Las categorías en su orden natural: meses, días de la semana, trimestres,
 * tramos de edad y nombres numerados ("Semana 2", "Q3", "3.º") en es, en, pt,
 * fr y de. null si no son claramente ordinales. "(sin dato)" va al final.
 */
export function ordinalOrder(values) {
  const all = uniq(values), missing = all.filter((v) => isNoData(String(v)));
  const vals = all.filter((v) => !missing.includes(v)), keys = vals.map(plain);
  if (vals.length < 2 || vals.length > 400 || keys.every((k) => Number.isFinite(num(k)))) return null;
  const by = (rank) => {
    const r = [];
    for (const k of keys) { const v = rank(k); if (v === null || !Number.isFinite(v) || v === -1) return null; r.push(v); }
    if (new Set(r).size < r.length) return null;
    return [...vals.map((v, i) => [v, r[i]]).sort((a, b) => a[1] - b[1]).map(([v]) => v), ...missing];
  };
  // Nombre + número: el mismo texto alrededor de un solo número.
  const shape = keys[0].replace(/\d+/, '#');
  const numbered = shape.includes('#') && !/\d/.test(shape) && keys.every((k) => k.replace(/\d+/, '#') === shape);
  return by((k) => monthOf(k) || NaN)
    ?? [0, 1, 2, 3, 4].reduce((hit, l) => hit ?? by(dayRank(l)), null)
    ?? (numbered ? by((k) => +/\d+/.exec(k)[0]) : null)
    ?? (keys.some((k) => /\d.*\D+\d|[<>≤≥+]|\p{L}/u.test(k)) ? by(rangeRank) : null)
    ?? by((k) => parseDate(k));
}
