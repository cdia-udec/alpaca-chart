// Nube de palabras, hecha con cuidado.
//
//   plot({ type: 'wordcloud', data, text: 'palabra', value: 'menciones' })
//   plot({ type: 'wordcloud', text: 'respuestas abiertas de una encuesta…' })
//
// Decisiones de diseño (lo que suele salir mal en una nube):
// · Todas las palabras horizontales: girarlas obliga a torcer el cuello.
// · El tamaño de letra crece con la raíz de la frecuencia, para que el ÁREA
//   de la palabra (no su altura) sea proporcional al conteo.
// · Colocación determinista en espiral desde el centro, la más frecuente
//   primero; sin choques, con aire entre palabras. Mismo spec, misma nube.
// · Color con significado: por grupo (`series`) con leyenda, o un solo tono
//   que se oscurece con la frecuencia. Nunca colores al azar.
// · Si una palabra no cabe, se achica toda la nube; una más ancha que el panel
//   va en dos líneas (si es una frase) o a su tamaño máximo. Las que igual no
//   caben se informan en la descripción, nunca se cortan.
// · Con texto crudo, cuenta palabras quitando las vacías (es/en).
import { g, text } from '../svg.js';
import { tipper } from '../tooltip.js';
import { measure } from '../text.js';
import { makeFormat, pct } from '../format.js';
import { colorMap, ramp, readable } from '../theme.js';
import { ensureData, requireField, num, fieldsOf, fieldKind, humanize, PlotError, colorField } from '../data.js';
import { createFrame } from '../frame.js';
import { ctx } from '../context.js';
import { skippedText } from '../hierarchy.js';
import { esEn as T, say } from '../i18n.js';
import { fieldName, listText } from '../meta.js';


const STOP = new Set((
  // Español
  'a al algo algún alguna algunas alguno algunos ante antes aquel aquella aquellas aquellos aquí así aun aún bajo bien cada casi como cómo con contra cual cuál cuales cuando cuándo de del desde donde dónde dos el él ella ellas ellos en entre era eran es esa esas ese eso esos esta está están estar este esto estos fue fueron ha había han hasta hay la las le les lo los más me mi mis mismo mucho muy nada ni no nos nosotros nuestra nuestro o os otra otras otro otros para pero poco por porque qué que quien quién se sea ser si sí sin sobre son su sus también tan tanto te tiene tienen todo todos tu tus un una uno unos usted ustedes ya yo estoy estamos fue sido ser hacer hace cosa cosas solo sólo vez veces etc pues entonces luego'
  // English
  + ' a about above after again all am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours also get got really much many one two'
).split(/\s+/));

// Palabras vacías extra por idioma (se suman a es/en solo si el locale las pide).
const STOP_BY = {
  pt: 'não uma uns umas dos das nas nos pelo pela pelos pelas com para por que mas como mais muito já também são foi era tem têm ele ela eles elas isso isto esse essa este esta aos àquele seu sua seus suas meu minha nós você vocês ser estar ter há então quando onde',
  fr: 'les des une dans pour que qui est sont mais comme plus par sur pas avec ces cette cet aux ils elles nous vous ont été être avoir fait très aussi donc ainsi sans sous entre leur leurs son ses mes tes notre votre',
  de: 'der die das den dem des ein eine einer einem einen und oder aber nicht mit von zu für auf ist sind war waren wird werden hat haben auch als wie bei nach aus über sich es sie wir ihr ich du er an im am zum zur dass noch nur sehr',
};
// Compara sin tildes: "tambien" y "también" son la misma palabra vacía.
const plain = (w) => w.normalize('NFD').replace(/\p{M}/gu, '');
const STOP_PLAIN = new Set([...STOP].map(plain));

/** Texto crudo → [{ text, value }] por frecuencia. */
export function countWords(input, { locale, minLength = 3, stopwords = [] } = {}) {
  const extra = new Set([].concat(stopwords).map((w) => plain(String(w).toLowerCase())));
  for (const w of (STOP_BY[String(locale || '').slice(0, 2)] || '').split(' ')) if (w) extra.add(plain(w));
  const counts = new Map(), shown = new Map();
  const docs = [].concat(input).filter((d) => typeof d === 'string');
  for (const d of docs) for (const m of d.normalize('NFC').matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)) {
    const raw = m[0].replace(/['’-]+$/, '');
    const k = raw.toLowerCase();
    if (k.length < minLength || STOP.has(k) || STOP_PLAIN.has(plain(k)) || extra.has(plain(k)) || /^\d+$/.test(k)) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
    // Se muestra la forma más común (respeta "Biobío", "IA", "ChatGPT").
    const f = shown.get(k) || new Map();
    f.set(raw, (f.get(raw) || 0) + 1);
    shown.set(k, f);
  }
  return [...counts].map(([k, v]) => ({ text: [...shown.get(k)].sort((a, b) => b[1] - a[1])[0][0], value: v }));
}

export function wordcloud(spec, theme) {
  const locale = spec.locale || 'es';
  // ── Palabras ────────────────────────────────────────────────────────────
  let words, groupF = null, valueF = 'value', skipped = 0;
  // `text` es un campo de los datos, o el texto mismo a contar (string o lista de strings).
  const isField = typeof spec.text === 'string' && Array.isArray(spec.data) && spec.data.length > 0 && fieldsOf(spec.data).includes(spec.text);
  const rawText = !isField && (typeof spec.text === 'string' || (Array.isArray(spec.text) && spec.text.length > 0 && spec.text.every((t) => typeof t === 'string')));
  if (rawText || (spec.textField && spec.data)) {
    const docs = rawText ? spec.text : ensureData(spec).map((r) => r[spec.textField]);
    words = countWords(docs, { locale, minLength: spec.minLength ?? 3, stopwords: spec.stopwords });
    valueF = T(locale, 'menciones', 'mentions');
  } else {
    const data = ensureData(spec);
    const fields = fieldsOf(data);
    const textF = spec.text ?? spec.word ?? spec.label ?? spec.x ?? fields.find((f) => /^(word|palabra|term|término|termino|text|texto|tag|keyword)$/i.test(f)) ?? fields.find((f) => fieldKind(data, f) === 'category');
    valueF = spec.value ?? spec.size ?? spec.y ?? fields.find((f) => f !== textF && fieldKind(data, f) === 'number');
    groupF = spec.series ?? spec.group ?? (colorField(spec) ?? null);
    requireField(data, textF, 'text');
    if (valueF) requireField(data, valueF, 'value');
    if (groupF) requireField(data, groupF, 'series');
    const acc = new Map();
    for (const r of data) {
      const t = String(r[textF] ?? '').trim();
      if (!t) continue;
      const v = valueF ? num(r[valueF]) : 1;
      if (!Number.isFinite(v) || v <= 0) { if (v < 0) skipped++; continue; }
      // Con `series`, la misma palabra en dos grupos son dos entradas (no se funde con el primero).
      const gk = groupF ? String(r[groupF]) : null;
      const key = gk === null ? t : gk + '\u0000' + t;
      const e = acc.get(key) || { text: t, value: 0, group: gk, rows: [] };
      e.value += v;
      e.rows.push(r);
      acc.set(key, e);
    }
    words = [...acc.values()];
  }
  if (!words.length) throw new PlotError(T(locale, 'La nube no tiene palabras.', 'The word cloud has no words.'), T(locale, 'Pasa filas { palabra, valor } o `text: "…"` con el texto a contar.', 'Pass rows { word, value } or `text: "…"` with the text to count.'));
  words.sort((a, b) => b.value - a.value || a.text.localeCompare(b.text));
  const total = words.reduce((a, w) => a + w.value, 0);
  const top = Math.floor(+spec.top) >= 1 ? Math.floor(+spec.top) : 80;
  const dropped = Math.max(0, words.length - top);
  words = words.slice(0, top);

  // ── Marco y color ───────────────────────────────────────────────────────
  const groups = groupF ? [...new Set(words.map((w) => w.group))] : [];
  const cmap = groups.length ? colorMap(groups, theme, spec.colors) : null;
  const legend = groups.map((gname) => ({ label: gname, color: cmap.get(gname), shape: 'square' }));
  const frame = createFrame(spec, theme, { plot: 440 });
  const area = frame.layout(legend);
  const vmax = words[0].value, vmin = words[words.length - 1].value;
  const asked = spec.highlight == null ? null : new Set([].concat(spec.highlight).map((s) => String(s).toLowerCase()));
  const lit = (w) => asked.has(w.text.toLowerCase()) || (w.group != null && asked.has(w.group.toLowerCase()));
  const hl = asked && words.some(lit) ? lit : null;
  const colorOf = (w, t) => {
    if (cmap) return cmap.get(w.group);
    if (spec.colors && spec.colors[w.text]) return spec.colors[w.text];
    // Un solo tono: más frecuente, más oscuro (en tema oscuro, más claro).
    return ramp(theme.sequential, 0.5 + 0.5 * t);
  };

  // ── Colocación: espiral, de la más frecuente a la menos ─────────────────
  const XS = ctx.textScale;
  const minF = spec.minFont ?? 11;
  const maxF0 = spec.maxFont ?? Math.max(26, Math.min(80, Math.sqrt(area.w * area.h) / 6.2));
  const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
  const pad = 3;
  // Lo que no depende de la escala k se calcula una vez por palabra.
  const ratio = area.w / Math.max(1, area.h), sr = Math.sqrt(ratio);
  const rMax = Math.hypot(area.w, area.h);
  const ax0 = area.x, ax1 = area.x + area.w, ay0 = area.y, ay1 = area.y + area.h;
  const prep = words.map((w) => {
    const t = vmax === vmin ? 0.6 : Math.sqrt((w.value - vmin) / (vmax - vmin));
    const weight = t > 0.55 ? 600 : t > 0.2 ? 500 : 400;
    // Anchos a 1 px de letra (el ancho es proporcional al tamaño) y, para una
    // frase, el corte en dos líneas más parejo.
    const one = { lines: [w.text], u: measure(w.text, 100, weight) / 100 };
    const parts = w.text.split(/\s+/);
    let two = null;
    for (let i = 1; i < parts.length; i++) {
      const lines = [parts.slice(0, i).join(' '), parts.slice(i).join(' ')];
      const u = Math.max(...lines.map((l) => measure(l, 100, weight))) / 100;
      if (!two || u < two.u) two = { lines, u };
    }
    // El lado de la letra ∝ √valor (desde 0, no desde el menor): así el área de la palabra es su cuenta.
    return { t, weight, one, two, side: vmax === vmin ? 0.6 : Math.sqrt(w.value / vmax) };
  });
  // Grilla densa de celdas de 40 px sobre el panel (las cajas siempre caen dentro).
  const cell = 40;
  const ci0 = Math.floor(ax0 / cell), cj0 = Math.floor(ay0 / cell);
  const ni = Math.floor(ax1 / cell) - ci0 + 1, nj = Math.floor(ay1 / cell) - cj0 + 1;
  const vital = Math.max(5, words.length / 4); // las que no pueden faltar
  const tryLayout = (k, last) => {
    const maxF = Math.max(minF + 4, maxF0 * k);
    const placed = [], miss = [];
    let mw = Infinity, mh = Infinity; // la menor caja que ya no encontró lugar: una igual o mayor tampoco
    let firstMiss = Infinity; // rango de la palabra más importante que no cupo
    const grid = new Array(ni * nj);
    // ¿Choca la caja [x0, y0, x1, y1] con alguna ya puesta? Sin crear arreglos.
    const hit = (x0, y0, x1, y1) => {
      const i1 = Math.floor(x1 / cell) - ci0, j0 = Math.floor(y0 / cell) - cj0, j1 = Math.floor(y1 / cell) - cj0;
      for (let i = Math.floor(x0 / cell) - ci0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const list = grid[i * nj + j];
          if (list) for (let q = 0; q < list.length; q++) { const o = list[q]; if (!(x1 <= o[0] || x0 >= o[2] || y1 <= o[1] || y0 >= o[3])) return true; }
        }
      return false;
    };
    const add = (b) => {
      for (let i = Math.floor(b[0] / cell) - ci0; i <= Math.floor(b[2] / cell) - ci0; i++)
        for (let j = Math.floor(b[1] / cell) - cj0; j <= Math.floor(b[3] / cell) - cj0; j++) (grid[i * nj + j] ||= []).push(b);
    };
    for (let idx = 0; idx < words.length; idx++) {
      const w = words[idx], { t, weight, one, two, side } = prep[idx];
      let size = Math.max(minF, maxF * side);
      const room = area.w - 2 * pad - 1;
      const { lines, u } = two && one.u * size > room ? two : one;
      // Más ancha que el panel: el mayor tamaño que cabe (nunca bajo 8 px).
      if (u * size > room) size = Math.max(Math.min(8, size), room / u);
      const bw = u * size, bh = size * XS * (1.02 + (lines.length - 1) * 1.08);
      if (firstMiss < vital && !last) break; // este tamaño ya se descartó
      if (bw > area.w || bh > area.h || (bw >= mw && bh >= mh)) { miss.push(w); if (idx < firstMiss) firstMiss = idx; continue; }
      const hw = bw / 2, hh = bh / 2;
      let ok = null;
      // Espiral de Arquímedes, achatada según la forma del panel.
      for (let s = 0, r = 0; r < rMax; s += 0.12) {
        r = 1.6 * s;
        const x = cx + r * Math.cos(s + idx * 0.7) * sr, y = cy + r * Math.sin(s + idx * 0.7) / sr;
        const x0 = x - hw - pad, y0 = y - hh - pad, x1 = x + hw + pad, y1 = y + hh + pad;
        if (x0 < ax0 || x1 > ax1 || y0 < ay0 || y1 > ay1) continue;
        if (!hit(x0, y0, x1, y1)) { ok = { x, y, b: [x0, y0, x1, y1] }; break; }
      }
      if (!ok) { if (bw * bh < mw * mh) { mw = bw; mh = bh; } miss.push(w); if (idx < firstMiss) firstMiss = idx; continue; }
      add(ok.b);
      placed.push({ ...w, x: ok.x, y: ok.y, size, weight, t, bh, lines });
    }
    return { placed, miss, firstMiss };
  };
  let L = tryLayout(1);
  // Si no caben las importantes (el primer cuarto), se achica la nube entera.
  for (let k = 0.88, n = 0; n < 7 && L.firstMiss < vital; k *= 0.88, n++) L = tryLayout(k, n === 6);
  // Pocas palabras: el alto, el de la nube, sin un marco vacío alrededor.
  if (spec.height === undefined && !spec._aspect && L.placed.length) {
    const y0 = Math.min(...L.placed.map((w) => w.y - w.bh / 2)) - pad, y1 = Math.max(...L.placed.map((w) => w.y + w.bh / 2)) + pad;
    if (y1 - y0 < area.h * 0.75) {
      for (const w of L.placed) w.y -= y0 - area.y;
      frame.fit(area.y + y1 - y0);
    }
  }
  const fmt = makeFormat(spec.format, locale, words.map((w) => w.value));
  const TT = tipper(spec, null, locale);
  // Las palabras apagadas se siguen leyendo: el gris de una marca es muy claro para un texto.
  const faint = hl ? readable(theme.dim, theme, 2.8) : null;
  const body = L.placed.map((w) => {
    const color = colorOf(w, w.t);
    const dim = hl && !hl(w);
    const share = total ? ` · ${pct((100 * w.value) / total, locale, { decimals: (100 * w.value) / total < 10 ? 1 : 0 })}` : '';
    const attrs = {
      class: 'pa-m', fill: dim ? faint : color, fontSize: w.size, fontWeight: w.weight, textAnchor: 'middle',
      letterSpacing: w.size > 30 ? '-0.02em' : null, 'data-color': color, 'data-tip': TT(w.rows || [], w.text, `${fmt(w.value)} ${valueF ? humanize(valueF).toLowerCase() : ''}${share}`.trim(), w.group),
    };
    if (w.lines.length === 1) return text(w.x, w.y + w.bh * 0.3, w.text, attrs);
    const lh = w.size * XS * 1.08, y0 = w.y - lh / 2 + w.size * XS * 0.31;
    const { class: cls, 'data-color': dc, 'data-tip': dt, ...look } = attrs;
    return g({ class: cls, 'data-color': dc, 'data-tip': dt }, w.lines.map((l, i) => text(w.x, y0 + i * lh, l, look)));
  });
  // ── Descripción ─────────────────────────────────────────────────────────
  const head = words.slice(0, 5).map((w) => `${w.text} (${fmt(w.value)})`).join(', ');
  let desc = say(locale, ['Nube de {0 palabra|palabras}, con tamaño según {1}. {2|Más frecuente|Más frecuentes}: {3}.', 'Word cloud of {0 word|words}, sized by {1}. Most frequent: {3}.', 'Nuvem de {0 palavra|palavras}, com tamanho por {1}. {2|Mais frequente|Mais frequentes}: {3}.', 'Nuage de {0 mot|mots}, taille selon {1}. {2|Le plus fréquent|Les plus fréquents} : {3}.', 'Wortwolke mit {0 Wort|Wörtern}, Größe nach {1}. Am häufigsten: {3}.'],
    L.placed.length, valueF ? fieldName(null, valueF, locale) : say(locale, ['frecuencia', 'frequency', 'frequência', 'fréquence', 'Häufigkeit']), Math.min(5, words.length), head);
  // Las que faltan: «menos frecuentes» sólo si de verdad lo son; una importante se nombra.
  const least = L.placed.reduce((a, w) => Math.min(a, w.value), Infinity);
  const big = L.miss.filter((w) => w.value > least), lost = L.miss.length + dropped - big.length;
  if (big.length) desc += say(locale, [' No {1|cabe|caben}: {0}.', ' No room for: {0}.', ' Não {1|cabe|cabem}: {0}.', ' Pas de place pour : {0}.', ' Kein Platz für: {0}.'], listText(big.map((w) => w.text), 5, locale), big.length);
  if (lost) desc += say(locale, [' No se {0|muestra|muestran} {0 palabra menos frecuente|palabras menos frecuentes}.', ' {0 less frequent word is|less frequent words are} not shown.', ' {0 palavra menos frequente não aparece|palavras menos frequentes não aparecem}.', ' {0 mot moins fréquent n’est pas affiché|mots moins fréquents ne sont pas affichés}.', ' {0 selteneres Wort fehlt|seltenere Wörter fehlen}.'], lost);
  if (skipped) desc += ' ' + skippedText(skipped, locale);
  return frame.finish([g({ class: 'pa-words' }, body)], { desc, type: 'wordcloud' });
}

