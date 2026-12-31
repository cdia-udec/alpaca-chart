// Temas de alpaca-chart: las normas gráficas de la marca.
//
// El estilo se llama Cantaria; antes se llamaba Alpaca, y cada nombre viejo de
// tema, paleta y rampa sigue valiendo y da lo mismo que el nuevo.
//
// Lana sin teñir para el contexto y un tinte para lo que importa: fondo blanco,
// navy #082959 como tinta, grises de lana en cuadrícula y contexto, y la
// cochinilla #DC008D sólo para destacar (`highlight`): nunca en ejes, texto ni
// controles. La única línea con peso es la base del gráfico (`baseline`).
// Tipografía Archivo, con su eje de ancho: títulos al 104%, rótulos al 90%.
//
// Las paletas categóricas están validadas (no a ojo) con validatePalette():
// banda de luminosidad, piso de croma 0,10, separación bajo daltonismo
// (protan/deutan) entre vecinos y piso de visión normal.
//   alpaca · adyacentes ΔE CVD 11,2 · visión normal 20,4 · primeros 4 distinguibles entre todos los pares
//   noche  · adyacentes ΔE CVD 10,3 · visión normal 19,9 · primeros 4 distinguibles entre todos los pares,
//            y cada color ≥ 3:1 contra el navy de noche
// Ocho colores, del índigo al cobre, con luz y tono alternados: desde la 9ª
// serie, grises de lana (`others`) que se turnan entre tres luces, para que dos
// series vecinas nunca sean el mismo gris. El ORDEN de los colores es parte de
// la seguridad: no lo cambies sin volver a validar.

export const FONT = "'Archivo', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const MONO = "'Chivo Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace";
export const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@75..125,400..700&family=Chivo+Mono:wght@400;500&display=swap';

/** Colores de la marca Alpaca (guía "Alpaca low-poly brand"). */
export const ALPACA = {
  navy: '#082959', eye: '#051D4A', ground: '#F4F8F7', inkSoft: '#55657D',
  facetLit: '#DFECF3', facetLight: '#D0E2EE', facet: '#BAD3E7', facetShade: '#97BAD9',
  accent: '#DC008D',
};

import { resolveColorScale, interpolate, sample, registerScales, byName } from './colorscales.js';
import { parseRgb, isColor, unit, rgbToHex, luminance, contrast, toOklab, fromOklab, isMixable, liftContrast } from './rgb.js';
import { FAMILIES as RAW_FAMILIES, RAMPS, DIVERGING_RAMPS } from './families.js';
import { colorLiteral } from './data.js';
export { parseRgb };

// Tokens no cromáticos, compartidos por ambos temas y configurables por JSON.
const STRUCT = {
  // `stretch` y `titleStretch`: ancho de la letra (%) en rótulos y título; sólo cambia en fuentes con ese eje.
  font: { family: FONT, mono: MONO, import: FONT_CSS, stretch: 90, titleStretch: 104 },
  type: { title: 22, subtitle: 15, label: 12.5, axis: 12, legend: 13, source: 11.5, titleWeight: 600 },
  marks: { barRadius: 1.5, barMax: 44, barMaxH: 24, lineWidth: 2.25, pointRadius: 4, gap: 2, ring: 2, areaOpacity: 0.14, bandOpacity: 0.16, dotOpacity: 0.85 },
  axisStyle: { width: 1.5 }, // la línea base
  axes: { inside: true, grid: true },
  layout: {},
};

// Claro: fondo blanco, tinta navy y grises de lana.
const papel = {
  name: 'papel',
  mode: 'light',
  surface: '#FFFFFF', // vellón
  ink: ALPACA.navy,
  lede: '#4A5975', // pizarra
  muted: '#66718A', // humo
  grid: '#E8E6E2', // hebra
  axis: '#CFCBC4',
  baseline: ALPACA.navy, // la línea base: la única con peso
  tint: '#F4F3F1', // vellón claro
  tint2: '#E5E2DD',
  dim: '#D2CEC7', // lana: marcas fuera de foco (highlight)
  other: '#A9A39A', // lana gris: "Otros"
  others: ['#A9A39A', '#7D776E', '#928C82'], // grises más allá de la paleta
  accent: ALPACA.accent, // lo destacado con `highlight`
  link: 0.32,
  // índigo, coral, lila, turquesa, ámbar, ciruela, verde agua, cobre
  categorical: ['#3A3DC1', '#F37255', '#B094E2', '#009399', '#E3A638', '#763E7F', '#5CBE96', '#AD5B33'],
  // Secuencial: de lana cruda a índigo profundo, con pasos parejos.
  sequential: ['#EFF0F4', '#CBD1FD', '#A9B1F6', '#8A90E5', '#6C70CB', '#5153AC', '#383688', '#221D64'],
  // Divergente: índigo ↔ lana ↔ coral, con la misma luz a cada lado. Con signo,
  // lo que sube va en índigo y lo que baja en coral (ver signRamp).
  diverging: ['#494DAD', '#7782DE', '#AFB9F9', '#ECEDEF', '#F2A995', '#D1694D', '#9D300F'],
  status: { good: '#1B7A4B', warning: '#A86A00', critical: '#B3192B' },
  ...STRUCT,
};

// Oscuro: navy de noche, texto vellón. No es el claro invertido: cada color se midió contra el fondo.
const noche = {
  name: 'noche',
  mode: 'dark',
  surface: '#071D40',
  ink: '#F2F0EC',
  lede: '#B3BED0',
  muted: '#8D9CB6',
  grid: '#18315B',
  axis: '#33507A',
  baseline: '#C6D0DF',
  tint: '#0E2850',
  tint2: '#183762',
  // Sobre navy toda marca llega a 3:1 (WCAG, objetos gráficos): las series,
  // lo atenuado, "Otros" y el extremo bajo de las rampas. Más oscuro que eso
  // se funde con el fondo.
  dim: '#67758C', // 3,6:1
  other: '#8790A0', // 5,2:1
  others: ['#8790A0', '#A3AAB6', '#727C8D'], // grises más allá de la paleta (5,2 · 7,1 · 4,0:1)
  accent: '#FF45AE',
  link: 0.4,
  // Cada uno ≥ 3:1 contra el fondo.
  categorical: ['#515FD5', '#E36445', '#A781CC', '#008F88', '#BE8A1D', '#91529B', '#3BA17B', '#A75A2F'],
  // Rellenos (celdas, regiones, teselas): del 2:1 a la lana con pasos parejos
  // (ΔE OKLab ≈ 7 entre clases vecinas). Un relleno no necesita 3:1: lo
  // separa el hueco del fondo; subirlo más aplasta la escala.
  sequential: ['#4443A2', '#585ABD', '#6E73D2', '#868CE3', '#9EA6EF', '#B8BFF7', '#D4D8FA', '#F0F1FA'],
  // Centro gris neutro (2,4:1); a cada lado un tono propio (azul / arcilla)
  // con croma desde el primer paso, así ±poco ya se distinguen (ΔE ≥ 11).
  diverging: ['#B7C2FF', '#8691E3', '#5D66AB', '#4D4E54', '#A25150', '#DA7B6B', '#FEB29B'],
  status: { good: '#5FD08A', warning: '#F2C14E', critical: '#FF8A7A' },
  ...STRUCT,
};

export const themes = { papel, noche, light: papel, dark: noche, alpaca: papel, 'alpaca-noche': noche, cantaria: papel, 'cantaria-noche': noche };

/**
 * Las mismas paradas repartidas para que cada tramo cambie lo mismo a la vista
 * (distancia OKLab): un paso del dato, un paso del color. Los extremos no se
 * mueven y, en una divergente (`split`), tampoco el centro.
 */
export function evenStops(stops, split = false) {
  if (split && stops.length % 2) {
    const m = (stops.length - 1) / 2;
    return [...evenStops(stops.slice(0, m + 1)), ...evenStops(stops.slice(m)).slice(1)];
  }
  const SUB = 32, N = (stops.length - 1) * SUB;
  const labs = stops.map(toOklab);
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const p = i / SUB, k = Math.min(stops.length - 2, Math.floor(p)), f = p - k;
    return labs[k].map((v, c) => v + (labs[k + 1][c] - v) * f);
  });
  const run = [0]; // distancia recorrida hasta cada punto
  for (let i = 1; i <= N; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  let j = 0;
  return stops.map((c, i) => {
    if (!i || i === stops.length - 1) return c;
    const want = (run[N] * i) / (stops.length - 1);
    while (run[j + 1] < want) j++;
    const f = (want - run[j]) / (run[j + 1] - run[j] || 1);
    return fromOklab(pts[j].map((v, k) => v + (pts[j + 1][k] - v) * f));
  });
}
const evenFamily = (f) => ({ ...f, sequential: evenStops(f.sequential), sequentialDark: evenStops(f.sequentialDark), diverging: evenStops(f.diverging, true), divergingDark: evenStops(f.divergingDark, true) });
const FAMILIES = Object.fromEntries(Object.entries(RAW_FAMILIES).map(([k, f]) => [k, evenFamily(f)]));

// La paleta CDIA (8 colores, croma pleno), como familia alternativa. Color de
// marca: ni ella ni sus rampas se reparten de nuevo.
const CDIA = {
  colors: ['#3A47B8', '#D42A5E', '#E8A33D', '#1E9C89', '#7B5CD6', '#B5562E', '#5BA3E0', '#8E9A2F'],
  dark: ['#6170E0', '#E63369', '#C4851C', '#22A892', '#9780E8', '#D06A3E', '#499BDA', '#909D2D'],
  sequential: ['#EEF0FA', '#D9DDF3', '#B3BAE8', '#8590D8', '#5A66C7', '#3A47B8', '#26307F', '#141A3F'],
  sequentialDark: ['#141A3F', '#1F2862', '#2C3888', '#3A47B8', '#6170E0', '#8E99EA', '#BEC5F3', '#E6E9FB'],
  diverging: ['#26307F', '#5A66C7', '#A9B0E2', '#ECEBE6', '#EFA9BE', '#D9557E', '#9E1D45'],
  divergingDark: ['#BEC5F3', '#7F8BE6', '#3F4CA8', '#2A2E48', '#A3294F', '#E8577F', '#F7B3C7'],
};

// Paletas con nombre (categóricas). Las de fábrica están validadas; las demás
// son conocidas y se pueden revisar con validatePalette().
export const palettes = {
  alpaca: papel.categorical,
  'alpaca-noche': noche.categorical,
  cdia: CDIA.colors,
  'cdia-noche': CDIA.dark,
  'okabe-ito': ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#000000'],
  tableau10: ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7', '#9C755F', '#BAB0AC'],
  udec: ['#223C6A', '#E69B0A', '#D21428', '#5C7DB8'],
};

// Familias: la de fábrica (alpaca), CDIA y las alternativas de families.js.
// Cada una trae su categórica para claro y oscuro y sus rampas a juego;
// `palette: "nordico"` las usa todas, según el modo del tema.
export const paletteFamilies = {
  alpaca: {
    label: { es: 'Alpaca', en: 'Alpaca' },
    colors: papel.categorical, dark: noche.categorical,
    sequential: papel.sequential, sequentialDark: noche.sequential,
    diverging: papel.diverging, divergingDark: noche.diverging,
  },
  cdia: { label: { es: 'CDIA', en: 'CDIA' }, ...CDIA },
  ...FAMILIES,
};
for (const [k, f] of Object.entries(FAMILIES)) { palettes[k] = f.colors; palettes[k + '-noche'] = f.dark; }
palettes.cantaria = palettes.alpaca;
palettes['cantaria-noche'] = palettes['alpaca-noche'];
// No enumerable: `palettes: true` recorre las familias y daría la misma dos veces.
Object.defineProperty(paletteFamilies, 'cantaria', { value: { ...paletteFamilies.alpaca, label: { es: 'Cantaria', en: 'Cantaria' } } });

// Rampas secuenciales (claro → oscuro; en fondo oscuro, al revés: lo alto es
// lo que más resalta) y divergentes, por nombre: { light, dark, kind }.
const back = (a) => [...a].reverse();
const RAMP_BOOK = {
  alpaca: { light: papel.sequential, dark: noche.sequential },
  indigo: { light: CDIA.sequential, dark: CDIA.sequentialDark },
  ...Object.fromEntries(Object.entries({
    magenta: ['#FBEAF0', '#F4BFD2', '#EC93B3', '#E2658E', '#D52D60', '#A61F49', '#781635', '#4D0E22'],
    teal: ['#E6F5F2', '#AFE0D7', '#78CABB', '#43B09D', '#1C9381', '#157466', '#0E574C', '#093B34'],
    amber: ['#FDF3E1', '#F7D7A2', '#F1B864', '#DD9935', '#BE7E1F', '#9C6717', '#7B5111', '#5C3C0C'],
  }).map(([k, light]) => [k, { light, dark: back(light) }])),
  ...RAMPS,
  'alpaca-diverging': { light: papel.diverging, dark: noche.diverging, kind: 'diverging' },
  'indigo-magenta': { light: CDIA.diverging, dark: CDIA.divergingDark, kind: 'diverging' },
  'teal-rust': { light: ['#0F5A4F', '#1E9C89', '#8CD3C6', '#ECEBE6', '#E8B49A', '#C46A3F', '#7F3A1B'], dark: ['#8CD3C6', '#52BBA8', '#1E9C89', '#5C646D', '#C46A3F', '#E8946A', '#F5C3A8'], kind: 'diverging' },
};
for (const [k, r] of Object.entries(DIVERGING_RAMPS)) RAMP_BOOK[k] = { ...r, kind: 'diverging' };
for (const [k, f] of Object.entries(FAMILIES)) {
  RAMP_BOOK[k] = { light: f.sequential, dark: f.sequentialDark };
  RAMP_BOOK[k + '-diverging'] = { light: f.diverging, dark: f.divergingDark, kind: 'diverging' };
}
for (const r of Object.values(RAMP_BOOK)) for (const m of ['light', 'dark']) if (r[m]) r[m] = evenStops(r[m], r.kind === 'diverging');
RAMP_BOOK.cantaria = RAMP_BOOK.alpaca;
RAMP_BOOK['cantaria-diverging'] = RAMP_BOOK['alpaca-diverging'];
export const ramps = Object.fromEntries(Object.entries(RAMP_BOOK).map(([k, r]) => [k, r.light]));
// `colorScale: "laguna"` vale igual que `ramp: "laguna"`.
registerScales(RAMP_BOOK);

// Colores claros de las familias propias (ver `thin` en seriesColors).
const HOUSE = new Set(Object.values(paletteFamilies).flatMap((f) => f.colors));

/** La familia de paletas con ese nombre (sin importar mayúsculas ni tildes), o null. */
export const familyOf = (name) => byName(paletteFamilies, name) ?? null;

/** Nombres de las familias de paletas (la de fábrica primero). */
export const familyNames = () => Object.keys(paletteFamilies);

/**
 * Los colores de una familia para un modo: { categorical, sequential, diverging }.
 * null si el nombre no es una familia.
 */
export function familyColors(name, mode = 'light') {
  const f = familyOf(name);
  if (!f) return null;
  const dark = mode === 'dark';
  return { categorical: dark ? f.dark : f.colors, sequential: dark ? f.sequentialDark : f.sequential, diverging: dark ? f.divergingDark : f.diverging };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const UNSAFE_KEY = new Set(['__proto__', 'constructor', 'prototype']);
export function deepMerge(base, over) {
  if (!isObj(over)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (UNSAFE_KEY.has(k)) continue;
    out[k] = isObj(v) && isObj(base[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

// Hojas de fuentes: un spec solo puede pedir una de estos servicios (otra URL
// sería una hoja de estilos ajena dentro de la página). Los temas registrados
// con registerTheme() y configure({ fontHosts }) amplían la lista desde el código.
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.bunny.net', 'use.typekit.net', 'fonts.cdnfonts.com']);
export function allowFontHosts(hosts) { for (const h of [].concat(hosts || [])) if (typeof h === 'string' && h) FONT_HOSTS.add(h.toLowerCase()); }
const fontHostOk = (url) => { try { return FONT_HOSTS.has(new URL(url).hostname.toLowerCase()); } catch { return false; } };
const own = (o, k) => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// Colores válidos: hex, rgb()/hsl() y nombres CSS. Cualquier otra cosa se
// descarta: los colores viajan a atributos, CSS y tooltips (sin inyección).
export { isColor };
const COLOR_KEYS = ['surface', 'ink', 'lede', 'muted', 'grid', 'axis', 'baseline', 'tint', 'tint2', 'dim', 'other'];

/** Alias legibles de los tokens (background → surface, text → ink, …). */
function normalizeTokens(t) {
  if (!isObj(t)) return t;
  const o = { ...t };
  if (o.background !== undefined && o.surface === undefined) o.surface = o.background;
  if (o.text !== undefined && o.ink === undefined) o.ink = o.text;
  if (o.textMuted !== undefined && o.muted === undefined) o.muted = o.textMuted;
  // grid: color o { color, dash, width }.
  if (isObj(o.grid)) { o.gridStyle = { ...(o.gridStyle || {}), ...o.grid }; if (o.grid.color) o.grid = o.grid.color; else delete o.grid; }
  if (isObj(o.axis)) { o.axisStyle = { ...(o.axisStyle || {}), ...o.axis }; if (o.axis.color) o.axis = o.axis.color; else delete o.axis; }
  if (o.barRadius !== undefined) o.marks = { ...(o.marks || {}), barRadius: o.barRadius };
  if (o.radius !== undefined) o.marks = { ...(o.marks || {}), barRadius: o.marks?.barRadius ?? o.radius, radius: o.radius };
  if (o.lineWidth !== undefined) o.marks = { ...(o.marks || {}), lineWidth: o.lineWidth };
  if (o.padding !== undefined) o.layout = { ...(o.layout || {}), padding: o.padding };
  if (typeof o.font === 'string') o.font = fontSpec(o.font);
  return o;
}

/** Descarta colores inválidos (vuelve al del tema base). */
function sanitize(theme, base, trusted = false) {
  for (const k of COLOR_KEYS) if (theme[k] !== undefined && !isColor(theme[k])) theme[k] = base[k];
  if (theme.others !== undefined && (!Array.isArray(theme.others) || !theme.others.every(isColor))) theme.others = undefined;
  for (const k of ['categorical', 'sequential', 'diverging']) {
    if (Array.isArray(theme[k])) { const ok = theme[k].filter(isColor); theme[k] = ok.length ? ok : base[k]; }
  }
  if (theme.accent !== undefined && !isColor(theme.accent)) delete theme.accent;
  if (isObj(theme.tooltip)) theme.tooltip = { ...theme.tooltip };
  if (isObj(theme.status)) theme.status = { ...theme.status };
  if (isObj(theme.tooltip)) for (const k of ['bg', 'ink']) if (theme.tooltip[k] !== undefined && !isColor(theme.tooltip[k])) delete theme.tooltip[k];
  if (isObj(theme.status)) for (const k of Object.keys(theme.status)) if (!isColor(theme.status[k])) theme.status[k] = base.status?.[k];
  if (theme.font && typeof theme.font.import === 'string') {
    const u = theme.font.import;
    const inherited = u === base.font?.import;
    if (!/^https:\/\/[^\s'"()<>\\]+$/.test(u) || !(trusted || inherited || fontHostOk(u))) theme.font = { ...theme.font, import: undefined };
  }
  // Familia: letras, números, espacios, comas, comillas, guiones y puntos (nada que cierre CSS).
  if (theme.font && typeof theme.font.family === 'string') theme.font = { ...theme.font, family: theme.font.family.replace(/[^\p{L}\p{N}\s,'"_.-]/gu, '') };
  return theme;
}

/** Paleta categórica por nombre: propias, matplotlib cualitativas o muestras de una colormap. */
function namedPalette(name, n = 8) {
  const p = byName(palettes, name);
  if (p) return p;
  const cs = resolveColorScale(name);
  if (!cs) return null;
  if (cs.kind === 'qualitative') return cs.stops;
  // Escala continua como paleta: n muestras sin los extremos (estilo seaborn).
  return Array.from({ length: n }, (_, i) => interpolate(cs.stops, (i + 1) / (n + 1)));
}

/** Rampa por nombre, propia o colormap: { stops, kind } según el modo del tema, o null. */
function namedRamp(name, mode) {
  const cs = resolveColorScale(name, mode);
  if (!cs || cs.kind === 'qualitative') return null;
  return cs.own ? cs : { ...cs, stops: sample(cs.stops, 17) };
}

/**
 * Registra un tema con nombre (se fusiona sobre `extends`, por defecto papel):
 *   registerTheme('acme', { background: '#FFF', ink: '#111', categorical: 'tab10', grid: { dash: '2 3' } })
 *   configure({ theme: 'acme' })   // todos los gráficos
 */
export function registerTheme(name, theme) {
  if (!name || typeof name !== 'string') throw new TypeError('registerTheme(name, theme): falta el nombre.');
  if (['papel', 'noche', 'light', 'dark', 'alpaca', 'alpaca-noche', 'cantaria', 'cantaria-noche'].includes(name)) throw new TypeError(`"${name}" es un tema de fábrica: usa otro nombre o { extends: "${name}" }.`);
  themes[name] = { ...getTheme(theme || {}, true), name };
  return themes[name];
}

/**
 * Tema = JSON. Acepta un nombre ("papel", "noche" o uno registrado) o un
 * objeto parcial que se fusiona en profundidad sobre `extends` (por defecto
 * "papel"):
 *   { extends: "noche", categorical: ["#..."], type: { title: 24 }, marks: { lineWidth: 3 } }
 * Alias: background, text, accent, grid { color, dash, width }, tooltip { bg, ink }, radius, barRadius, font.
 * `categorical`, `sequential` y `diverging` aceptan también un nombre de paleta o colormap.
 */
export function getTheme(t, trusted = false) {
  if (!t) return papel;
  if (typeof t === 'string') return own(themes, t) || papel;
  const over = normalizeTokens(t);
  const base = (typeof over.extends === 'string' ? own(themes, over.extends) : isObj(over.extends) ? getTheme(over.extends, trusted) : null) || (over.mode === 'dark' ? noche : papel);
  const merged = deepMerge(base, over);
  delete merged.extends;
  if (typeof merged.categorical === 'string') merged.categorical = namedPalette(merged.categorical) || base.categorical;
  if (typeof merged.sequential === 'string') merged.sequential = namedRamp(merged.sequential, merged.mode)?.stops || base.sequential;
  if (typeof merged.diverging === 'string') merged.diverging = namedRamp(merged.diverging, merged.mode)?.stops || base.diverging;
  return sanitize(merged, base, trusted);
}

/** Tema efectivo de un spec: `theme` + atajos `palette`, `ramp` y `colorScale`. */
export function themeFor(spec = {}) {
  let t = getTheme(spec.theme);
  const fam = familyColors(spec.palette, t.mode);
  if (fam) {
    // Una familia trae categórica y rampas a juego. Las rampas sólo reemplazan
    // a las de fábrica: las de un tema propio, `ramp` y `colorScale` mandan.
    const stock = (k) => t[k] === papel[k] || t[k] === noche[k];
    t = { ...t, categorical: fam.categorical };
    if (stock('sequential')) t.sequential = fam.sequential;
    if (stock('diverging')) t.diverging = fam.diverging;
  } else if (spec.palette) {
    const p = Array.isArray(spec.palette) ? spec.palette.filter(isColor) : namedPalette(spec.palette);
    if (p && p.length) t = { ...t, categorical: p };
  }
  if (spec.ramp) {
    const r = Array.isArray(spec.ramp) ? { stops: spec.ramp.filter(isColor) } : namedRamp(spec.ramp, t.mode);
    if (r && r.stops.length >= 2) t = { ...t, [r.kind === 'diverging' ? 'diverging' : 'sequential']: r.stops, ...(r.kind === 'diverging' ? { ownRamp: true } : {}) };
  }
  const cs = resolveColorScale(spec.colorScale ?? spec.cmap ?? spec.colormap, t.mode);
  if (cs && cs.kind !== 'qualitative') {
    const stops = sample(cs.stops, 17);
    // `cmap`: la escala se usa completa (sin recortar el extremo claro como la rampa de fábrica).
    t = cs.kind === 'diverging' ? { ...t, diverging: stops, cmap: cs.name } : { ...t, sequential: [stops[0], ...stops], cmap: cs.name };
  }
  // Fondo oscuro: el extremo bajo de una rampa (familias, colormaps, temas
  // propios) no puede fundirse con el fondo.
  if (t.mode === 'dark') {
    const seq = floorRamp(t.sequential, t.surface), div = floorRamp(t.diverging, t.surface);
    if (seq !== t.sequential || div !== t.diverging) t = { ...t, sequential: seq, diverging: div };
  }
  return t;
}

/**
 * Sube la luz de una rampa para que su color más oscuro llegue a `min`:1 (2:1 por
 * defecto: son rellenos, no trazos)
 * contra un fondo oscuro, reescalando la luminosidad OKLab de todas las
 * paradas (el orden y los tonos se mantienen). Si ya cumple, la devuelve igual.
 */
export function floorRamp(stops, surface, min = 2) {
  if (!Array.isArray(stops) || stops.length < 2 || !stops.every(isColor)) return stops;
  const labs = stops.map(toOklab);
  const Ls = labs.map((l) => l[0]);
  const lo = Math.min(...Ls), hi = Math.max(...Ls);
  const dark = stops[Ls.indexOf(lo)];
  if (contrast(dark, surface) >= min || hi - lo < 1e-3) return stops;
  let target = lo;
  const [, a, b] = labs[Ls.indexOf(lo)];
  while (target < hi && contrast(fromOklab([target, a, b]), surface) < min) target += 0.005;
  const top = Math.max(hi, target + 0.1);
  return labs.map(([L, a2, b2]) => fromOklab([target + ((L - lo) * (top - target)) / (hi - lo), a2, b2]));
}

// ---------------------------------------------------------------------------
// Utilidades de color

export { rgbToHex, luminance, contrast };

/** Mezcla de dos colores: t = 0 → a, t = 1 → b. */
export function mix(a, b, t) {
  const A = parseRgb(a), B = parseRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}


/**
 * Texto blanco o tinta según qué contraste mejor sobre el relleno. En los tonos
 * medios ninguno llega a 4,5:1: ahí la tinta se oscurece lo justo para llegar.
 */
export function textOn(fill, theme) {
  const dark = theme.mode === 'dark' ? theme.surface : theme.ink;
  const w = contrast('#FFFFFF', fill), d = contrast(dark, fill);
  if (Math.max(w, d) >= 4.5 || !isMixable(fill)) return w >= d ? '#FFFFFF' : dark;
  for (let t = 0.2; t < 1; t += 0.2) { const c = mix(dark, '#000000', t); if (contrast(c, fill) >= 4.5) return c; }
  return '#000000';
}

/** Interpola en OKLab (parejo a la vista) a lo largo de una rampa de colores. t ∈ [0,1]. */
export function ramp(stops, t) {
  t = unit(t);
  const p = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  const f = p - i;
  const a = linOf(stops[i]), b = linOf(stops[i + 1]);
  return fromOklab([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
}

// Color → OKLab, guardado por texto: un mapa de calor de 10 000 celdas no
// vuelve a leer el hex de cada parada en cada celda, aunque la rampa llegue como
// un arreglo nuevo (stops.slice(1)). Con tope, porque los colores pueden venir de datos.
const LIN = new Map();
function linOf(c) {
  let v = LIN.get(c);
  if (v === undefined) {
    v = toOklab(c);
    if (LIN.size >= 1000) LIN.clear();
    LIN.set(c, v);
  }
  return v;
}

/**
 * Asigna colores a entidades en orden fijo. El color sigue a la entidad,
 * nunca a su posición: pasar `colors: {"Biobío": "#..."}` fija el color.
 * Más allá de la paleta no se inventan tonos: el resto va en grises que se
 * turnan entre tres luces (dos vecinas nunca comparten gris).
 */
export function colorMap(keys, theme, overrides = {}) {
  const map = new Map();
  // Los colores fijados por el usuario no se repiten en las demás entidades.
  const taken = new Set(Object.values(overrides || {}).map((c) => String(c).toLowerCase()));
  const free = theme.categorical.filter((c) => !taken.has(String(c).toLowerCase()));
  const grays = othersOf(theme);
  let i = 0;
  for (const k of keys) {
    if (overrides && overrides[k]) map.set(k, overrides[k]);
    else { map.set(k, i < free.length ? free[i] : grays[(i - free.length) % grays.length]); i++; }
  }
  return map;
}

/**
 * Colores de respuestas en escala (`stack: "diverging"`), de un extremo al otro:
 * la rampa divergente, con los cálidos en el desacuerdo y la neutra (la del
 * medio, si son impares) en gris. Una `colorScale` pedida va en su propio sentido.
 */
export function scaleMap(keys, theme, spec = {}) {
  const mid = (keys.length - 1) / 2, n = Math.ceil(mid), asked = !!(spec.colorScale ?? spec.ramp);
  return new Map(keys.map((s, i) => {
    if (spec.colors?.[s]) return [s, spec.colors[s]];
    if (i === mid) return [s, theme.dim];
    const k = i < mid ? i : keys.length - 1 - i; // 0 = la más extrema
    const t = n > 1 ? 0.04 + (k * (theme.mode === 'dark' ? 0.2 : 0.29)) / (n - 1) : 0.17;
    return [s, ramp(theme.diverging, (i < mid) === asked ? t : 1 - t)];
  }));
}

/**
 * La rampa divergente de un valor con signo, de lo que baja a lo que sube: coral
 * abajo, índigo arriba, en todos los tipos. Una `colorScale` o `ramp` pedida va
 * en su propio sentido.
 */
export const signRamp = (theme) => (theme.cmap || theme.ownRamp ? [...theme.diverging] : [...theme.diverging].reverse());

/** Los grises más allá de la paleta; un tema que sólo cambia `other` usa ese. */
export const othersOf = (theme) => (Array.isArray(theme.others) && theme.others[0] === theme.other ? theme.others : [theme.other]);

/**
 * Versión legible de un color de serie para usarlo en TEXTO: lo oscurece
 * (o aclara, en tema oscuro) hasta ≥ 4,5:1 contra el fondo. Así una etiqueta
 * puede llevar el color de su línea sin perder legibilidad.
 */
/** Contorno del color de fondo detrás de un texto que cruza marcas. */
export const halo = (theme) => ({ stroke: theme.surface, strokeWidth: 3, paintOrder: 'stroke', strokeLinejoin: 'round' });

export function readable(color, theme, min = 4.5) {
  const target = theme.mode === 'dark' ? '#FFFFFF' : theme.ink;
  let c = color;
  for (let t = 0; t <= 1.0001 && contrast(c, theme.surface) < min; t += 0.05) {
    const A = parseRgb(color), B = parseRgb(target);
    c = rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
  }
  return c;
}

/**
 * Tipografía a partir de un nombre: "Poppins" → pila con respaldo y la URL de
 * Google Fonts para cargarla. Una pila completa ("'Inter', sans-serif") se usa
 * tal cual. También acepta { family, import }.
 */
export function fontSpec(font) {
  if (!font) return null;
  if (typeof font === 'object') return { ...font };
  const f = String(font).trim();
  if (/[,'"]/.test(f)) return { family: f };
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700&display=swap`;
  return { family: `'${f}', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`, import: url };
}

/**
 * Color de cada serie: los `colors` fijados y luego la paleta en orden; con
 * `highlight` (`hl`, un Set) las demás van atenuadas. Una serie única (`single`,
 * por defecto si hay una sola clave) lleva `colors[clave]`, el `color` literal
 * del spec o el primer color. Con `thin` (líneas y puntos), los colores claros de
 * la casa se oscurecen hasta 3:1 contra el fondo: en un trazo fino el ámbar o el
 * cielo de un relleno no se ven. Los que fija el usuario no se tocan.
 * Devuelve { cmap, colorOf(clave) }.
 */
export function seriesColors({ spec, theme, keys, hl = null, single = keys.length <= 1, thin = false }) {
  let pinned = spec.colors;
  if (thin && theme.mode !== 'dark') {
    const lift = (c) => (HOUSE.has(c) ? liftContrast(c, theme.surface) : c);
    // Paneles y dashboards reparten la paleta por `colors`: ahí `_pinned` trae los que fijó la persona, que no cambian.
    if (pinned && spec._pinned) pinned = Object.fromEntries(Object.entries(pinned).map(([k, c]) => [k, k in spec._pinned ? c : lift(c)]));
    theme = { ...theme, categorical: theme.categorical.map(lift) };
  }
  const cmap = colorMap(keys, theme, pinned);
  const one = (k) => (pinned && pinned[k]) || colorLiteral(spec) || theme.categorical[0];
  const colorOf = (k) => (hl && !hl.has(k) ? theme.dim : single ? one(k) : cmap.get(k));
  return { cmap, colorOf };
}
