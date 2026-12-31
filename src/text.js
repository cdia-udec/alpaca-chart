// Medición aproximada de texto sin DOM (Node, workers, SSR).
// Calibrada para sans neogrotescas y humanistas (Archivo, Inter, system-ui).
// Respeta la escala de texto global (textScale): el layout se calcula con el
// tamaño real con que se dibuja el texto.
import { ctx } from './context.js';

const W = {};
const set = (chars, w) => { for (const c of chars) W[c] = w; };
set('abcdeghknopqsuvxyzáéóúñü', 0.54);
set('ijlíï', 0.27);
set('frt', 0.375);
set('mw', 0.82);
set('ABCDEFGHKNOPQRSTUVXYZÁÉÍÓÚÑ', 0.64);
set('CDGHNOQUÑÓÚ', 0.69);
set('IÍ', 0.29);
set('J', 0.58);
set('M', 0.86);
set('W', 0.92);
// Dígitos con holgura: el 0 es el más ancho, el 1 el más angosto.
set('2345689', 0.6);
set('0', 0.64);
set('1', 0.45);
set('7', 0.55);
set(' ', 0.27);
set('.,:;\'!|', 0.26);
set('()[]', 0.36);
set('-', 0.4);
set('/', 0.46);
set('–', 0.57); // la raya corta de los rangos ("25–34") es casi tan ancha como un dígito
set('%', 0.82);
set('$', 0.6);
set('€', 0.7);
set('@', 0.87);
set('+=<>±×', 0.58);
set('—', 0.9);
set('▲▼■●', 0.9);
set('·', 0.3);
set('→', 0.9);
set('\u202F', 0.17); // espacio fino (miles en francés)
set('\u00A0', 0.27);
set('✓✗', 0.7);
set('‹›', 0.32);
set('#', 0.6);

export function measure(str, size = 12, weight = 400) {
  let w = 0;
  for (const c of String(str ?? '')) w += W[c] ?? (c >= '\u2E80' ? 1 : 0.56); // ideogramas, kana, hangul y emoji: un em
  const bold = weight >= 600 ? 1.06 : weight >= 500 ? 1.03 : 1;
  return w * size * ctx.textScale * bold * 0.95; // Archivo al 90% de ancho, con margen para la letra de respaldo
}

/** Recorta con elipsis para caber en `max` px. */
export function truncate(str, max, size = 12, weight = 400) {
  str = String(str ?? '');
  // Con holgura de redondeo: un ancho calculado como suma y resta de medidas
  // (rightW − 10 − leadW) puede quedar 1e-14 bajo la medida del mismo texto.
  if (measure(str, size, weight) <= max + 1e-9) return str;
  // Un solo recorrido (el ancho es aditivo): cortar de a una letra desde el final era cuadrático y un texto de 100 000 letras tardaba minutos.
  const room = max + 1e-9 - measure('…', size, weight);
  let s = '', w = 0;
  for (const c of str) {
    const cw = measure(c, size, weight);
    if (s && w + cw > room) break;
    s += c; w += cw;
  }
  return s.trimEnd() + '…';
}

/**
 * Las líneas de ancho `max` de unas palabras ya medidas ([texto, ancho]). El
 * ancho es aditivo: cada palabra se mide una vez. Se detiene al pasar `stop` líneas.
 */
function fill(words, space, max, stop = Infinity) {
  const lines = [];
  let from = 0, w = 0;
  for (let i = 0; i < words.length; i++) {
    const next = i > from ? w + space + words[i][1] : words[i][1];
    if (i === from || next <= max + 1e-9) { w = next; continue; }
    lines.push([from, i]);
    if (lines.length >= stop) return lines;
    from = i; w = words[i][1];
  }
  if (words.length) lines.push([from, words.length]);
  return lines;
}
const sized = (str, size, weight) => String(str ?? '').split(/\s+/).filter(Boolean).map((w) => [w, measure(w, size, weight)]);
const joined = (words, [a, b]) => { let s = words[a][0]; for (let i = a + 1; i < b; i++) s += ' ' + words[i][0]; return s; };

function layout(words, max, size, weight, maxLines) {
  const lines = fill(words, measure(' ', size, weight), max, maxLines + 1);
  if (lines.length <= maxLines) return lines.map((l) => joined(words, l));
  const kept = lines.slice(0, maxLines).map((l) => joined(words, l));
  // La última y la que sigue ya no caben juntas: basta con ellas para recortar.
  kept[maxLines - 1] = truncate(joined(words, [lines[maxLines - 1][0], lines[maxLines][1]]), max, size, weight);
  return kept;
}

/** Ajusta texto en líneas de ancho `max`. Devuelve un arreglo de líneas. */
export function wrap(str, max, size = 12, weight = 400, maxLines = Infinity) {
  return layout(sized(str, size, weight), max, size, weight, maxLines);
}

/**
 * Como `wrap`, pero con líneas parejas: el ancho más angosto que no agrega una
 * línea (un título en dos líneas no deja una palabra sola en la segunda).
 */
export function wrapBalanced(str, max, size = 12, weight = 400, maxLines = Infinity) {
  const words = sized(str, size, weight), space = measure(' ', size, weight);
  const n = fill(words, space, max, maxLines + 1).length;
  // Una línea, o más de las permitidas (se recorta igual que `wrap`): nada que equilibrar.
  if (n < 2 || n > maxLines) return layout(words, max, size, weight, maxLines);
  let lo = 0, hi = max;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (fill(words, space, mid, n + 1).length > n) lo = mid; else hi = mid;
  }
  return fill(words, space, hi).map((l) => joined(words, l));
}
