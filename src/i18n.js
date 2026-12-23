// Idioma: reconocimiento a partir del texto del spec y las pocas palabras que
// la biblioteca escribe por su cuenta (fuente, total, buscar…). Lo demás
// (paginación, flechas, ✓) se dibuja con símbolos que no dependen del idioma.
//
//   detectLocale(['Ventas por región, 2025', 'Biobío'])  → 'es'
//   detectLocale(['Sales grew 12% in the South'])          → 'en'
//   locale: 'auto' en cualquier spec (y por defecto en `table`) lo usa.

import { formatNumber } from './format.js';

export const LANGS = ['es', 'en', 'pt', 'fr', 'de'];

const WORDS = {
  es: { source: 'Fuente: ', total: 'Total', search: 'Buscar', none: 'Sin resultados', clear: 'Borrar', page: 'Página', prev: 'Anterior', next: 'Siguiente', sort: 'Ordenar por', yes: 'Sí', no: 'No', rows: 'filas', table: 'Tabla', of: 'de', play: 'Reproducir', pause: 'Pausar', from: 'Desde', to: 'Hasta' },
  en: { source: 'Source: ', total: 'Total', search: 'Search', none: 'No results', clear: 'Clear', page: 'Page', prev: 'Previous', next: 'Next', sort: 'Sort by', yes: 'Yes', no: 'No', rows: 'rows', table: 'Table', of: 'of', play: 'Play', pause: 'Pause', from: 'From', to: 'To' },
  pt: { source: 'Fonte: ', total: 'Total', search: 'Buscar', none: 'Sem resultados', clear: 'Limpar', page: 'Página', prev: 'Anterior', next: 'Próxima', sort: 'Ordenar por', yes: 'Sim', no: 'Não', rows: 'linhas', table: 'Tabela', of: 'de', play: 'Reproduzir', pause: 'Pausar', from: 'De', to: 'Até' },
  fr: { source: 'Source : ', total: 'Total', search: 'Rechercher', none: 'Aucun résultat', clear: 'Effacer', page: 'Page', prev: 'Précédente', next: 'Suivante', sort: 'Trier par', yes: 'Oui', no: 'Non', rows: 'lignes', table: 'Tableau', of: 'sur', play: 'Lecture', pause: 'Pause', from: 'De', to: 'À' },
  de: { source: 'Quelle: ', total: 'Gesamt', search: 'Suchen', none: 'Keine Treffer', clear: 'Löschen', page: 'Seite', prev: 'Zurück', next: 'Weiter', sort: 'Sortieren nach', yes: 'Ja', no: 'Nein', rows: 'Zeilen', table: 'Tabelle', of: 'von', play: 'Abspielen', pause: 'Pause', from: 'Von', to: 'Bis' },
};

/** Código de idioma soportado ('es', 'en', 'pt', 'fr', 'de') a partir de cualquier etiqueta ('pt-BR', 'en_US'…). */
export function langOf(locale) {
  const k = String(locale || 'es').toLowerCase().slice(0, 2);
  return LANGS.includes(k) ? k : 'es';
}

/** Palabras de interfaz en el idioma del gráfico. */
export const words = (locale) => WORDS[langOf(locale)];

/** ¿Se escribe en inglés? Castellano solo con `es`: pt, fr y de caen al inglés donde no hay traducción. */
export const isEn = (locale) => langOf(locale) !== 'es';

// Palabras sueltas que se ven en el dibujo o el tooltip: inglés → [pt, fr, de].
const SHORT = {
  'No data': ['Sem dados', 'Pas de données', 'Keine Daten'], 'no data': ['sem dados', 'pas de données', 'keine Daten'],
  Median: ['Mediana', 'Médiane', 'Median'], Mean: ['Média', 'Moyenne', 'Mittelwert'], Sum: ['Soma', 'Somme', 'Summe'],
  Value: ['Valor', 'Valeur', 'Wert'], Total: ['Total', 'Total', 'Gesamt'], All: ['Todos', 'Tous', 'Alle'], Today: ['Hoje', "Aujourd'hui", 'Heute'],
  Estimate: ['Estimativa', 'Estimation', 'Schätzung'], Share: ['Proporção', 'Proportion', 'Anteil'], Density: ['Densidade', 'Densité', 'Dichte'],
  Count: ['Frequência', 'Effectif', 'Anzahl'], Difference: ['Diferença', 'Différence', 'Differenz'], Series: ['Série', 'Série', 'Reihe'], Other: ['Outros', 'Autres', 'Andere'],
  '(no data)': ['(sem dados)', '(sans données)', '(keine Daten)'], 'number of rows': ['número de linhas', 'nombre de lignes', 'Anzahl der Zeilen'], value: ['valor', 'valeur', 'Wert'], values: ['valores', 'valeurs', 'Werte'],
  Interval: ['Intervalo', 'Intervalle', 'Intervall'], interval: ['intervalo', 'intervalle', 'Intervall'], Range: ['Intervalo', 'Étendue', 'Spanne'], Whiskers: ['Bigodes', 'Moustaches', 'Antennen'], Outliers: ['Atípicos', 'Valeurs extrêmes', 'Ausreißer'], 'Middle half': ['Metade central', 'Moitié centrale', 'Mittlere Hälfte'],
  Change: ['Mudança', 'Variation', 'Veränderung'], Increase: ['Aumento', 'Hausse', 'Anstieg'], Decrease: ['Queda', 'Baisse', 'Rückgang'], 'Running total': ['Acumulado', 'Cumul', 'Laufende Summe'], Start: ['Início', 'Début', 'Start'], End: ['Fim', 'Fin', 'Ende'],
  Percent: ['Porcentagem', 'Pourcentage', 'Prozent'], Proportion: ['Proporção', 'Proportion', 'Anteil'], 'Cumulative share': ['Proporção acumulada', 'Part cumulée', 'Kumulierter Anteil'], Residual: ['Resíduo', 'Résidu', 'Residuum'], 'Linear fit': ['Ajuste linear', 'Ajustement linéaire', 'Lineare Anpassung'],
  Connections: ['Conexões', 'Liens', 'Verbindungen'], 'Weighted degree': ['Grau ponderado', 'Degré pondéré', 'Gewichteter Grad'], 'Points per cell': ['Pontos por célula', 'Points par cellule', 'Punkte je Zelle'], mentions: ['menções', 'mentions', 'Erwähnungen'],
  Progress: ['Avanço', 'Avancement', 'Fortschritt'], 'Critical path': ['Caminho crítico', 'Chemin critique', 'Kritischer Pfad'], 'Target ': ['Meta ', 'Objectif ', 'Ziel '], Reference: ['Referência', 'Référence', 'Referenz'], Highest: ['Máximo', 'Maximum', 'Maximum'], Lowest: ['Mínimo', 'Minimum', 'Minimum'],
  of: ['de', 'de', 'von'], 'of total': ['do total', 'du total', 'der Summe'], 'of first': ['do início', 'du début', 'der ersten'], 'of previous': ['da anterior', 'de la précédente', 'der vorigen'], ' a year': [' ao ano', ' par an', ' pro Jahr'], 'from ': ['desde ', 'à partir de ', 'ab '],
};

/** El texto en el idioma del gráfico: castellano, o inglés en los demás (salvo las palabras de SHORT). */
export const esEn = (locale, es, en) => {
  const l = langOf(locale);
  return l === 'es' ? es : (l !== 'en' && Object.hasOwn(SHORT, en) && SHORT[en][LANGS.indexOf(l) - 2]) || en;
};

/**
 * Una frase en el idioma del gráfico: `forms` son [es, en, pt, fr, de] y los
 * huecos se llenan con `v` en una sola pasada (un nombre con llaves no se toca):
 *   {0}                    el valor; un número, con los separadores del idioma
 *   {1 fila|filas}         la cantidad y su palabra: «1 fila», «1.240 filas»
 *   {1|suma|suman}         sólo la palabra que concuerda con la cantidad
 */
export const say = (locale, forms, ...v) => {
  const l = langOf(locale);
  const show = (x) => (typeof x === 'number' ? formatNumber(x, 0, l) : String(x ?? ''));
  return (forms[LANGS.indexOf(l)] ?? forms[1]).replace(/\{(\d)(?:([ |])([^|}]*)\|([^}]*))?\}/g, (_, i, sep, one, many) => {
    const x = v[i];
    if (!sep) return show(x);
    return (sep === ' ' ? show(x) + ' ' : '') + (x === 1 || (l === 'fr' && x < 2) ? one : many);
  }).replace(/([^.])\.\.(?= |$)/g, '$1.'); // «8,4 Mio.» y «Acme Inc.» ya traen su punto
};

/** Un nombre de campo en medio de una frase: «Ventas netas» → «ventas netas»; «PIB per cápita» y los sustantivos alemanes, tal cual. */
export const noun = (s, locale) => (langOf(locale) === 'de' ? String(s ?? '') : String(s ?? '').replace(/^\p{Lu}(?=\p{Ll}*(?:\P{L}|$))/u, (c) => c.toLowerCase()));

// Palabras funcionales frecuentes de cada idioma. Una palabra compartida
// (de, la, que…) reparte su peso entre los idiomas que la usan.
const STOP = {
  es: 'de la el los las y en por con para del que una un se al más es son sus su según entre como año años sin hasta desde ventas región regiones total mil millones porcentaje hogares personas este esta sobre cada ha han fue lidera mayor menor tasa crecimiento meta comuna comunas mes meses semana proyecto estado avance',
  en: 'the of and in by for with to is are from on at than more its as per was were this that which share sales region regions total thousand million percent households people over each has have had leads largest smallest rate growth target month months week project status progress revenue year years',
  pt: 'de da do das dos e em por com para que uma um ao mais é são sua seu entre como ano anos não até desde pelo pela no na nos nas vendas região total mil milhões taxa crescimento meta mês meses projeto estado cada foi tem',
  fr: 'de la le les et en par pour avec du des que une un au aux plus est sont sa son ses entre comme année années sans jusqu depuis sur dans ventes région total mille millions taux croissance objectif mois semaine projet état chaque été',
  de: 'der die das und in von mit für zu ist sind den dem des ein eine einer im am mehr als nach bei auf aus nicht jahr jahre umsatz region gesamt tausend millionen anteil wachstum ziel monat monate woche projekt status jede wurde hat',
};
const INDEX = new Map();
for (const [lang, list] of Object.entries(STOP)) for (const w of list.split(' ')) { if (!INDEX.has(w)) INDEX.set(w, []); INDEX.get(w).push(lang); }

// Letras que delatan un idioma (se suman a las palabras).
const CHARS = [
  [/[ñ¿¡]/g, { es: 3 }],
  [/[ãõ]/g, { pt: 3 }],
  [/ç/g, { pt: 1.5, fr: 1.5 }],
  [/[èêëàâùûœî]/g, { fr: 2 }],
  [/[äöüß]/g, { de: 3 }],
  [/[áíóú]/g, { es: 1, pt: 1 }],
  [/é/g, { es: 0.5, pt: 0.5, fr: 0.8 }],
];

/**
 * Idioma más probable de unos textos (títulos, encabezados, categorías), o
 * null si no hay señal suficiente. Determinista y sin diccionarios grandes.
 */
export function detectLocale(texts) {
  const s = [].concat(texts || []).filter((t) => typeof t === 'string' && t).join(' \n ').toLowerCase().slice(0, 6000);
  if (!s) return null;
  const score = { es: 0, en: 0, pt: 0, fr: 0, de: 0 };
  for (const tok of s.split(/[^\p{L}]+/u)) {
    const langs = tok && INDEX.get(tok);
    if (langs) for (const l of langs) score[l] += 1 / langs.length;
  }
  for (const [re, w] of CHARS) {
    const n = (s.match(re) || []).length;
    if (n) for (const [l, v] of Object.entries(w)) score[l] += Math.min(6, n) * v;
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [[best, a], [, b]] = ranked;
  if (a < 1 || a < b * 1.25 + 0.25) return null;
  return best;
}

/** Idioma del documento en el navegador (`<html lang>` o el del sistema), o null. */
function browserLocale() {
  // Solo en un navegador: Node 21+ también define `navigator`, y el SVG del servidor no debe depender de él.
  if (typeof document === 'undefined') return null;
  try {
    const l = (document.documentElement && document.documentElement.lang) || (typeof navigator !== 'undefined' && navigator.language) || '';
    const k = String(l).toLowerCase().slice(0, 2);
    return LANGS.includes(k) ? k : null;
  } catch { return null; }
}

/**
 * Textos de un spec que delatan su idioma: título, bajada, fuente, nombres de
 * columna y algunas categorías.
 */
function specTexts(spec, data) {
  const out = [spec.title, spec.subtitle, spec.source, spec.dashedLabel];
  for (const c of [].concat(Array.isArray(spec.columns) ? spec.columns : [])) {
    if (typeof c === 'string') out.push(c);
    else if (c && typeof c === 'object') out.push(c.label, c.field);
  }
  if (Array.isArray(data)) {
    const rows = data.slice(0, 40);
    const keys = new Set();
    for (const r of rows) if (r && typeof r === 'object') for (const [k, v] of Object.entries(r)) { keys.add(k); if (typeof v === 'string' && v.length > 2 && !/^[\d\s.,%$€£-]+$/.test(v)) out.push(v); }
    // Nombres de campo con guiones bajos o camelCase: "ventas_region" → "ventas region".
    for (const k of keys) out.push(String(k).replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2'));
  }
  return out;
}

/** Resuelve `locale: "auto"`: idioma del texto, luego el del navegador, luego español. */
export function autoLocale(spec, data) {
  return detectLocale(specTexts(spec, data)) || browserLocale() || 'es';
}
