// Medición aproximada de texto sin DOM (Node, workers, SSR).
// Calibrada para sans neogrotescas y humanistas (Geist, Inter, system-ui).
// Respeta la escala de texto global (textScale): el layout se calcula con el
// tamaño real con que se dibuja el texto.
import { ctx } from './context.js';

const W = {};
const set = (chars, w) => { for (const c of chars) W[c] = w; };
set('abcdeghknopqsuvxyzáéóúñü', 0.54);
set('ijlíï', 0.25);
set('frt', 0.36);
set('mw', 0.82);
set('ABCDEFGHKNOPQRSTUVXYZÁÉÍÓÚÑ', 0.64);
set('IJ', 0.3);
set('MW', 0.86);
set('0123456789', 0.56);
set(' ', 0.27);
set('.,:;\'!|', 0.26);
set('()[]', 0.36);
set('-', 0.4);
set('/', 0.46);
set('–', 0.57); // la raya corta de los rangos ("25–34") es casi tan ancha como un dígito
set('%', 0.82);
set('$€', 0.58);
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
  for (const c of String(str ?? '')) w += W[c] ?? 0.56;
  const bold = weight >= 600 ? 1.06 : weight >= 500 ? 1.03 : 1;
  return w * size * ctx.textScale * bold * 1.05; // margen para fuentes un poco más anchas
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

/** Ajusta texto en líneas de ancho `max`. Devuelve un arreglo de líneas. */
export function wrap(str, max, size = 12, weight = 400, maxLines = Infinity) {
  const words = String(str ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (measure(next, size, weight) <= max || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncate(lines.slice(maxLines - 1).join(' '), max, size, weight);
    return kept;
  }
  return lines;
}

/**
 * Como `wrap`, pero con líneas parejas: el ancho más angosto que no agrega una
 * línea (un título en dos líneas no deja una palabra sola en la segunda).
 */
export function wrapBalanced(str, max, size = 12, weight = 400, maxLines = Infinity) {
  const lines = wrap(str, max, size, weight);
  // Una línea, o más de las permitidas (se recorta igual que `wrap`): nada que equilibrar.
  if (lines.length < 2 || lines.length > maxLines) return wrap(str, max, size, weight, maxLines);
  let lo = 0, hi = max;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (wrap(str, mid, size, weight).length > lines.length) lo = mid; else hi = mid;
  }
  const out = wrap(str, hi, size, weight);
  return out.length === lines.length ? out : lines;
}
