// Mapas: coroplético (color por valor) y de símbolos (círculos proporcionales).
// Geometrías por nombre registrado ('chile', 'usa', 'world') o GeoJSON propio.
// Países alargados como Chile se dibujan a la izquierda con una columna de
// etiquetas (nombre, barra y valor) ordenada de norte a sur; mapas anchos
// usan todo el ancho con etiquetas solo donde importan. Los estados de EE. UU.
// llevan su sigla (y el valor, si cabe); los chicos del noreste, afuera con
// línea guía. En el navegador: zoom con clic, rueda (+ Ctrl/⌘) o pellizco.
import { tipper } from '../tooltip.js';
import { binnedScale } from '../colorscales.js';
import { el, g, text, linkWrap, hitsAny, r1 } from '../svg.js';
import { measure, truncate } from '../text.js';
import { makeFormat } from '../format.js';
import { ramp, textOn, colorMap, themeFor, halo, isColor, contrast } from '../theme.js';
import { resolve } from '../base.js';
import { ensureData, requireField, num, coord, fieldsOf, fieldKind, humanize, aggregate, PlotError, push, pick, findField, LON_NAMES, LAT_NAMES } from '../data.js';
import { createFrame, hash, idBase, chartId, legendAsked, legendPosition } from '../frame.js';
import { quantile } from '../stats.js';
import { niceDown } from '../scale.js';
import { getGeo } from '../geo/registry.js';
import { ISO2, microstateFeatures } from '../geo/iso.js';
import { mercator, equalEarth, planar, projections, makeProjection, pacificCut, chordAt, fit, aspectOf, boxOf, boxOfFeatures, pathD, centroid, rings, polygonsOf, isPointGeom, isLineGeom } from '../geo/projection.js';
import { dashedMatcher, hatcher, dashedAttrs, dashedDefaultLabel, DASH } from '../dashed.js';
import { esEn as T, isEn, say } from '../i18n.js';
import { fieldName, listText, extremesText } from '../meta.js';
import { viewSelectorOf, viewCSS, checkViews } from '../viewcss.js';
import { dodge1D } from '../labels.js';


/**
 * Trazos compactos por omisión: relativos y redondeados a décimas de píxel
 * (`pathPrecision`, 1) y, con `simplify`, simplificados en la pantalla. Cerca
 * de 40 % menos bytes sin diferencia visible. `pathPrecision: null` vuelve a
 * los trazos absolutos de antes.
 */
const compactOf = (spec) => (spec.pathPrecision === null ? null
  : { precision: spec.pathPrecision ?? 1, simplify: Math.max(0, +spec.simplify || 0) });

/** Normaliza nombres para que "Región del Bío-Bío", "Biobio" y "BIOBÍO" coincidan. */
export function normKey(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\s*([ivx]+|\d+)(?:\.?ª|[rdtmnv]?a)?\s+region\s*$/, '$1') // «VIII Región»
    .replace(/^\s*(region|provincia|comuna)\s+(metropolitana\s+de\s+)?(de\s+la\s+|del\s+|de\s+los\s+|de\s+las\s+|de\s+)?/, (m, a, metro) => (metro ? 'metropolitana' : ''))
    .replace(/[^a-z0-9]/g, '')
    .replace(/^0+(?=\d)/, ''); // códigos con cero a la izquierda: "08" = 8, "004" = 4
}

function featureIndex(features, featureKey) {
  const idx = new Map();
  const add = (k, f) => { const n = normKey(k); if (n && !idx.has(n)) idx.set(n, f); };
  for (const f of features) {
    const p = f.properties || {};
    if (featureKey) { add(featureKey === 'id' && p.id === undefined ? f.id : p[featureKey], f); continue; }
    if (f.id !== undefined && f.id !== null) add(f.id, f);
    for (const k of ['code', 'num', 'id', 'iso3', 'iso_a3', 'name', 'nameEn', 'NAME', 'nombre']) if (p[k] !== undefined && p[k] !== null) add(p[k], f);
    for (const a of p.aliases || []) add(a, f);
    // ISO alfa-2 ("CL"): el propio o el que corresponde a su alfa-3.
    const a2 = p.iso2 ?? p.iso_a2 ?? ISO2[p.iso3 ?? p.iso_a3];
    if (a2 !== undefined && a2 !== null) add(a2, f);
  }
  return idx;
}

const nameOf = (f, locale) => {
  const p = f.properties || {};
  return (isEn(locale) ? p.nameEn || p.name : p.name || p.nameEn) || p.NAME || p.nombre || String(p.code ?? p.id ?? f.id ?? '');
};

// Propiedades que suelen traer el nombre en GeoJSON de otras fuentes (INE, IGM, Natural Earth, GADM, censos).
const NAME_PROPS = ['name', 'nameEn', 'NAME', 'nombre', 'Nombre', 'NOMBRE', 'name_en', 'NAME_EN', 'NAME_1', 'NAME_2', 'NAME_3', 'ADMIN', 'admin', 'NOM_REG', 'NOM_REGION', 'Region', 'REGION', 'region', 'NOM_PROV', 'NOM_COM', 'NOM_COMUNA', 'COMUNA', 'Comuna', 'comuna', 'provincia', 'PROVINCIA', 'label', 'title', 'NAMELSAD', 'GEN', 'NUTS_NAME', 'shapeName'];
const primitive = (v) => typeof v === 'string' || typeof v === 'number';

/**
 * GeoJSON ajeno: busca la propiedad cuyos valores calzan con más filas de
 * los datos (p. ej. "CUT_REG", "NOM_COM" o "GEOID"). Devuelve null si
 * ninguna mejora lo que ya calzaba.
 */
function bestProperty(features, keys, already) {
  const want = new Set(keys.map(normKey).filter(Boolean));
  if (!want.size) return null;
  const props = new Set();
  for (const f of features.slice(0, 80)) for (const [k, v] of Object.entries(f.properties || {})) if (primitive(v)) props.add(k);
  let best = null, bestN = already;
  for (const k of props) {
    let n = 0;
    const seen = new Set(features.map((f) => normKey(f.properties?.[k])));
    for (const w of want) if (seen.has(w)) n++;
    if (n > bestN) { best = k; bestN = n; }
  }
  return best;
}

/** El nombre más parecido a una clave que no calzó ("Biobbio" → "Biobío"), a una o dos letras de distancia. */
function closestName(key, idx, locale) {
  const a = normKey(key), max = a.length > 5 ? 2 : a.length > 3 ? 1 : 0;
  let best = null, bestD = max + 1;
  for (const [b, f] of max ? idx : []) {
    if (Math.abs(a.length - b.length) >= bestD || b.length < 4) continue;
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    if (row[b.length] < bestD) { bestD = row[b.length]; best = f; }
  }
  return best && nameOf(best, locale);
}

/** ¿Lo que encuadra `fitTo` tiene partes a ambos lados del antimeridiano (Fiyi, Rusia)? */
function splitBy180(features, fitTo) {
  const want = [].concat(fitTo).map(normKey), b = boxOfFeatures(features.filter((f) => featureIndexHas(f, want)));
  return b[2] - b[0] > 180;
}

/** Copia las features con `name` resuelto (nameKey explícito o adivinado). */
function withNames(features, nameKey) {
  return features.map((f) => {
    const p = f.properties || {};
    const v = p[nameKey];
    return primitive(v) && p.name !== v ? { ...f, properties: { ...p, name: String(v) } } : f;
  });
}

/** Redondeo "bonito" de un corte de clase (2 cifras relativas al rango). */
function niceRound(v, range) {
  if (!range) return v;
  const step = 10 ** (Math.floor(Math.log10(range)) - 1);
  return Math.round(v / step) * step;
}

/** Dos cifras significativas del propio corte (0,00034 → 0,00034; 123.456 → 120.000). */
function sigRound(v) {
  if (!v || !Number.isFinite(v)) return v;
  const step = 10 ** (Math.floor(Math.log10(Math.abs(v))) - 1);
  return +(Math.round(v / step) * step).toPrecision(12);
}

/**
 * Cortes redondeados sin perder clases. Primero, a dos cifras del rango (lo de
 * siempre); si eso funde clases (datos sesgados: de US$ 100 mil a 27.000
 * millones, todo corte bajo 1.000 millones daba 0 y el mapa salía de un color),
 * cada corte a dos cifras de su propia magnitud; si aún se funden, sin redondear.
 */
function roundBreaks(raw, range, min, max) {
  const clean = (bs) => [...new Set(bs)].filter((b) => b > min && b <= max);
  const want = clean(raw).length;
  for (const r of [(b) => niceRound(b, range), sigRound]) {
    const bs = clean(raw.map(r));
    if (bs.length >= want) return bs;
  }
  return clean(raw);
}

/** Los cortes dados en `scale` o `thresholds`: números, en orden y sin repetir. */
const ownBreaks = (spec) => [...new Set([].concat(Array.isArray(spec.scale) ? spec.scale : spec.thresholds).map(num).filter(Number.isFinite))].sort((a, b) => a - b);

/** Escala de color: clases (cuantiles, intervalos iguales o cortes dados) o continua. */
export function colorScale(values, spec, theme) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  const min = v[0], max = v[v.length - 1], range = max - min;
  // `colorScale: { colors, breaks }`: las clases las fija quien llama.
  const bins = binnedScale(spec);
  if (bins) return { mode: 'classes', breaks: bins.breaks, colors: bins.colors, min, max, cls: bins.cls, color: bins.color };
  const mid = spec.midpoint ?? (spec.diverging ? 0 : undefined);
  const mode = Array.isArray(spec.scale) || Array.isArray(spec.thresholds) ? 'thresholds' : spec.scale || 'quantile';
  if (mid !== undefined) {
    const stops = theme.diverging;
    const dev = Math.max(Math.abs(max - mid), Math.abs(min - mid)) || 1;
    if (mode === 'thresholds') {
      // Cortes dados: mandan; el centro sólo decide qué clases van a cada lado (y la que lo contiene, neutra).
      const bs = ownBreaks(spec), c = bs.filter((b) => b <= mid).length, on = bs.includes(mid) ? 0.5 : 0;
      const side = Math.max(c, bs.length - c + (on ? 1 : 0)) + (on ? 0 : 0.5);
      return { ...classed(bs, Array.from({ length: bs.length + 1 }, (_, i) => ramp(stops, 0.5 + (i - c + on) / side / 2)), min, max), mid };
    }
    if (mode === 'continuous') return { mode, min: mid - dev, max: mid + dev, mid, color: (x) => ramp(stops, 0.5 + (x - mid) / dev / 2), stops };
    // Clases simétricas: el paso "bonito" más chico que cubre la desviación
    // con a lo más `classes/2` clases por lado (sin cortes fuera de los datos).
    const perSide = Math.max(2, Math.floor((spec.classes ?? 6) / 2));
    const mag = 10 ** Math.floor(Math.log10(dev / perSide));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((st) => Math.ceil(dev / st - 1e-9) <= perSide) || 10 * mag;
    const k = Math.max(1, Math.ceil(dev / step - 1e-9));
    const breaks = Array.from({ length: 2 * k - 1 }, (_, j) => +(mid + step * (j + 1 - k)).toPrecision(12));
    const n = 2 * k;
    const colors = Array.from({ length: n }, (_, i) => ramp(stops, 0.5 + ((i + 0.5 - k) / k) * 0.5));
    // Extremos simétricos (mid ± k·paso): la leyenda se lee igual hacia ambos lados.
    return { ...classed(breaks, colors, Math.min(min, +(mid - k * step).toPrecision(12)), Math.max(max, +(mid + k * step).toPrecision(12))), mid };
  }
  const stops = theme.sequential;
  if (mode === 'continuous') return { mode, min, max, color: (x) => ramp(stops.slice(1), (x - min) / (range || 1)), stops: stops.slice(1) };
  let breaks;
  if (mode === 'thresholds') breaks = ownBreaks(spec);
  else {
    const n = Math.max(2, Math.min(9, spec.classes ?? Math.min(5, v.length)));
    const raw = Array.from({ length: n - 1 }, (_, k) => (mode === 'equal' ? min + (range * (k + 1)) / n : quantile(v, (k + 1) / n)));
    breaks = roundBreaks(raw, range, min, max);
    // Muchos valores iguales al menor (ceros): los cuantiles caen todos ahí y se
    // pierden clases. El menor queda solo en la suya y los demás se reparten.
    const rest = v.filter((x) => x > min);
    if (mode === 'quantile' && breaks.length < n - 1 && v.length - rest.length > v.length / n && new Set(rest).size > breaks.length) {
      const low = niceDown(rest[0]);
      breaks = [low > min ? low : rest[0], ...(n > 2 ? roundBreaks(Array.from({ length: n - 2 }, (_, k) => quantile(rest, (k + 1) / (n - 1))), max - rest[0], rest[0], max) : [])];
    }
  }
  const n = breaks.length + 1;
  // La clase más baja tiene que distinguirse del fondo (sobre papel, ≥ 1,3:1).
  let t0 = theme.cmap ? 0 : theme.mode === 'dark' ? 0.26 : 0.16;
  if (!theme.cmap && theme.mode !== 'dark') while (t0 < 0.4 && contrast(ramp(stops, t0), theme.surface) < 1.3) t0 += 0.01;
  const colors = Array.from({ length: n }, (_, i) => ramp(stops, n === 1 ? 0.6 : t0 + ((1 - t0) * i) / (n - 1)));
  return classed(breaks, colors, min, max);
}

function classed(breaks, colors, min, max) {
  const cls = (x) => { let i = 0; while (i < breaks.length && x >= breaks[i]) i++; return i; };
  return { mode: 'classes', breaks, colors, min, max, cls, color: (x) => colors[cls(x)] };
}

/** Nueve colores de una escala continua, de su menor a su mayor valor. */
const rampOf = (sc) => Array.from({ length: 9 }, (_, i) => sc.color(sc.min + ((sc.max - sc.min) * i) / 8));

/** La misma escala como leyenda común de una grilla (facet), que la dibuja una vez para todos los paneles. */
function gridLegend(sc, theme, fmt, title, missing, locale) {
  const items = sc.mode === 'categories' ? sc.cats.map((c) => ({ type: 'key', label: c, color: sc.color(c), shape: 'square' }))
    : sc.mode === 'classes' ? [{ type: 'steps', colors: sc.colors, labels: sc.breaks.map((b) => fmt(b)), title }]
      : [{ type: 'ramp', stops: rampOf(sc), min: fmt(sc.min), max: fmt(sc.max), domain: [sc.min, sc.max], format: fmt, title }];
  return missing ? [...items, { type: 'key', label: T(locale, 'Sin dato', 'No data'), shape: 'square', dashed: true, color: theme.axis, fill: theme.tint, stroke: theme.muted }] : items;
}

/** Leyenda escalonada (o degradado), pegada al mapa. Devuelve { svg, h }. */
function legendBar(sc, x, y, maxW, theme, fmt, { title, missing, locale, gid, gradId, dashed }) {
  const out = [];
  let lx = x;
  const size = theme.type?.axis ?? 11.5;
  if (title) {
    const tw = Math.min(measure(title, 12, 500), maxW * 0.4);
    out.push(text(lx, y + 13, truncate(title, tw, 12, 500), { fill: theme.lede, fontSize: 12, fontWeight: 500 }));
    lx += tw + 12;
  }
  // Anchos con su separación: cuadro + texto (+ espacio hasta la siguiente clave).
  const missW = missing ? measure(T(locale, 'Sin dato', 'No data'), size) + 14 + (dashed ? 14 : 0) : 0;
  const dashW = dashed ? measure(dashed.label, size) + 16 : 0;
  // Si "Sin dato" y la clave punteada no caben junto a la escala, bajan a una segunda fila.
  const extra = missW + dashW ? 14 + missW + dashW : 0;
  const wrapX = 140 + extra > x + maxW - lx;
  // Ancha (como un eje): una buena parte del ancho, sin pasar de 460 px.
  const free = x + maxW - lx - (wrapX ? 0 : extra);
  let barW = Math.max(Math.min(120, free), Math.min(free, 460, Math.max(200, free * 0.62)));
  const by = y + 4;
  if (sc.mode === 'classes') {
    const n = sc.colors.length, gap = 2;
    let sw, labels;
    // Etiquetas en los cortes; los extremos (mín. y máx.) en las puntas.
    // Los extremos solo se rotulan si caen fuera de los cortes (con cortes fijos, un año puede no llegar a la última clase).
    const lay = () => {
      sw = (barW - gap * (n - 1)) / n;
      const ends = [
        ...(sc.min < sc.breaks[0] || !sc.breaks.length ? [{ x: lx, v: sc.min, anchor: 'start' }] : []),
        ...(sc.max !== sc.min && (!sc.breaks.length || sc.max >= sc.breaks[sc.breaks.length - 1]) ? [{ x: lx + barW, v: sc.max, anchor: 'end' }] : []),
      ];
      // Si no caben todas, los extremos mandan: dicen de dónde a dónde va la escala.
      const all = [...ends, ...sc.breaks.map((b, i) => ({ x: lx + (i + 1) * (sw + gap) - gap / 2, v: b, anchor: 'middle' }))];
      const boxes = [];
      labels = all.filter((L) => {
        L.s = fmt(L.v);
        const w = measure(L.s, size), a = L.anchor === 'start' ? L.x : L.anchor === 'end' ? L.x - w : L.x - w / 2;
        if (boxes.some(([p, q]) => a < q + 6 && a + w > p - 6)) return false;
        return boxes.push([a, a + w]);
      });
      return labels.length === all.length;
    };
    // Una barra más ancha antes que un corte sin rótulo.
    if (!lay() && free > barW) { barW = Math.min(free, 460); lay(); }
    // Cada clase es una clave conectada: al pasar encima se destacan sus regiones.
    sc.colors.forEach((c, i) => out.push(g({ class: 'pa-key', 'data-color': c }, [
      el('rect', { x: lx + i * (sw + gap), y: by - 4, width: sw + gap, height: 18, fill: 'transparent' }),
      el('rect', { x: lx + i * (sw + gap), y: by, width: sw, height: 10, rx: i === 0 || i === n - 1 ? 3 : 1, fill: c }),
    ])));
    for (const L of labels.sort((a, b) => a.x - b.x)) out.push(text(L.x, by + 24, L.s, { fill: theme.muted, fontSize: size, textAnchor: L.anchor }));
  } else {
    const id = gradId ?? gid + '-grad';
    const stops = rampOf(sc).map((c, i) => el('stop', { offset: `${i * 12.5}%`, stopColor: c }));
    out.push(el('defs', {}, el('linearGradient', { id }, stops)));
    out.push(el('rect', { x: lx, y: by, width: barW, height: 10, rx: 3, fill: `url(#${id})` }));
    out.push(text(lx, by + 24, fmt(sc.min), { fill: theme.muted, fontSize: size }));
    if (sc.mid !== undefined) out.push(text(lx + barW / 2, by + 24, fmt(sc.mid), { fill: theme.muted, fontSize: size, textAnchor: 'middle' }));
    out.push(text(lx + barW, by + 24, fmt(sc.max), { fill: theme.muted, fontSize: size, textAnchor: 'end' }));
  }
  let mx = wrapX ? x : lx + barW + 14;
  const ey = wrapX ? by + 32 : by;
  if (missing) {
    out.push(swatch(mx, ey, `url(#${gid}-nd)`, noDataKey(gid, theme), T(locale, 'Sin dato', 'No data'), theme.muted, size));
    mx += missW;
  }
  if (dashed) {
    out.push(dashedSwatch(mx, ey + 0.6, dashed, theme, size));
  }
  return { svg: g({ class: 'pa-legend pa-map-legend' }, out), h: wrapX && (missing || dashed) ? 50 : 34 };
}

/** Patrón rayado para regiones sin dato. */
const noDataPattern = (id, theme) =>
  `<pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="${theme.tint}"/><line x1="0" y1="0" x2="0" y2="5" stroke="${theme.muted}" stroke-width="1" stroke-opacity="0.35"/></pattern>`;

/** Datos + geometría emparejados. */
function prepare(spec, locale) {
  const fc = getGeo(spec.geo ?? 'chile', spec.geoObject, locale);
  const data = ensureData(spec);
  const fields = fieldsOf(data);
  const asked = spec.key ?? spec.region ?? spec.x ?? spec.label;
  const valueAsked = spec.value ?? spec.y ?? (typeof spec.size === 'string' ? spec.size : null);
  let features = fc.features.filter((f) => f && f.geometry && rings(f.geometry).length);
  const covers = makeProjection(spec.projection)?.covers;
  if (covers) features = features.filter((f) => covers(rings(f.geometry)[0][0]));
  if (!spec.antarctica) features = features.filter((f) => (f.properties || {}).iso3 !== 'ATA');
  // `microstates`: los países sin contorno a esta escala (Singapur, Malta…), como punto.
  if (spec.microstates) features = features.concat(microstateFeatures(features, spec.pointRadius ?? 2.5));
  if (!features.length) throw new PlotError(T(locale, 'El `geo` no tiene geometrías para dibujar.', 'The `geo` has no geometries to draw.'), T(locale, 'Pasa un GeoJSON con al menos un Feature con geometría.', 'Pass a GeoJSON with at least one Feature that has a geometry.'));
  // Nombres: `nameKey` o la primera propiedad conocida (NOMBRE, NAME_1, ADMIN…).
  const hasName = (f) => { const p = f.properties || {}; return primitive(p.name) || primitive(p.nameEn) || primitive(p.NAME) || primitive(p.nombre); };
  const firstText = () => { for (const f of features.slice(0, 20)) for (const [k, v] of Object.entries(f.properties || {})) if (typeof v === 'string' && v.trim()) return k; return null; };
  const nameKey = spec.nameKey ?? (features.length && !features.some(hasName) ? NAME_PROPS.find((k) => features.some((f) => primitive(f.properties?.[k]))) ?? spec.featureKey ?? firstText() : null);
  if (nameKey) features = withNames(features, nameKey);
  let idx = featureIndex(features, spec.featureKey);
  // La clave de los datos: la pedida o, si no, el campo que más calza con el mapa (un CUT o un FIPS es un número, no una categoría).
  const hits = (f) => new Set(data.map((r) => normKey(r[f])).filter((k) => idx.has(k))).size;
  const key = asked ?? fields.filter((f) => f !== valueAsked).map((f) => [f, hits(f), fieldKind(data, f) === 'category']).sort((a, b) => b[1] - a[1] || b[2] - a[2])[0]?.[0];
  const valueF = valueAsked ?? fields.find((f) => f !== key && fieldKind(data, f) === 'number');
  requireField(data, key, 'key');
  requireField(data, valueF, 'value');
  // Valores de texto ("Izquierda", "Derecha"…): un color por categoría.
  const categorical = spec.scale === 'categorical' || (data.length > 0 && fieldKind(data, valueF) === 'category');
  // Sin `featureKey`: si las filas no calzan con las claves de siempre, se busca la propiedad que sí calza.
  let autoKey = null;
  if (!spec.featureKey && data.length) {
    const keys = data.map((r) => r[key]).filter(primitive);
    // Una propiedad con el nombre del campo de los datos (CUT_REG en ambos) manda sobre un `id` correlativo que calza por azar.
    if (features.some((f) => primitive(f.properties?.[key]))) {
      const same = featureIndex(features, key), n = (ix) => new Set(keys.map(normKey).filter((k) => ix.has(k))).size;
      if (n(same) && n(same) >= n(idx)) idx = new Map([...idx, ...same]);
    }
    const matched = keys.filter((k) => idx.has(normKey(k))).length;
    if (matched < new Set(keys.map(normKey)).size) {
      autoKey = bestProperty(features, keys, new Set(keys.filter((k) => idx.has(normKey(k))).map(normKey)).size);
      if (autoKey) for (const [k, f] of featureIndex(features, autoKey)) idx.set(k, f); // la que mejor calza manda: un `id` 0, 1, 2… no se queda con el código 1
      if (autoKey && !nameKey && !features.some(hasName)) features = withNames(features, autoKey), idx = new Map([...featureIndex(features, null), ...featureIndex(features, autoKey)]);
    }
  }
  // Territorios opcionales (Puerto Rico en 'usa'): solo se dibujan si hay datos para ellos.
  if (features.some((f) => f.properties?.optional)) {
    const used = new Set(data.map((r) => idx.get(normKey(r[key]))).filter(Boolean));
    features = features.filter((f) => !f.properties?.optional || used.has(f) || spec.territories === true);
    idx = featureIndex(features, spec.featureKey ?? autoKey);
    if (!spec.featureKey && autoKey) for (const [k, f] of featureIndex(features, null)) if (!idx.has(k)) idx.set(k, f);
  }
  // Con las mismas claves se resuelven highlight, only, fitTo, labels y dashed.
  ownKeys(idx);
  // `only`: dibuja sólo esas regiones (códigos o nombres). Con `sprite`, el
  // encuadre del archivo sigue siendo el de todas: cada <use> cae donde debe.
  // Las filas de las que quedan fuera no cuentan como sin coincidencia.
  let outside = null;
  if (spec.only !== undefined && spec.only !== null) {
    const want = [].concat(spec.only).map(normKey);
    const keep = new Set(features.filter((f) => featureIndexHas(f, want)));
    if (!keep.size) throw new PlotError(T(locale, `\`only\` no calza con ninguna región: ${want.slice(0, 4).join(', ')}.`, `\`only\` matches no region: ${want.slice(0, 4).join(', ')}.`), T(locale, 'Usa los códigos o nombres de las regiones del `geo`.', 'Use the codes or names of the regions in `geo`.'));
    outside = new Set(features.filter((f) => !keep.has(f)).flatMap(featureKeys));
    features = features.filter((f) => keep.has(f));
    idx = new Map([...idx].filter(([, f]) => keep.has(f)));
  }
  const buckets = new Map();
  const unmatched = [];
  // La clave con que los datos nombran cada región (CUT, ISO, sigla…): va al SVG como data-key.
  const keyOf = new Map();
  const rowsOf = new Map(); // región → sus filas (para `tooltip`)
  for (const r of data) {
    const f = idx.get(normKey(r[key]));
    if (!f) { if (r[key] !== undefined && r[key] !== null && r[key] !== '' && !(outside && outside.has(normKey(r[key])))) unmatched.push(String(r[key])); continue; }
    if (!keyOf.has(f)) keyOf.set(f, String(r[key]));
    push(rowsOf, f, r);
    push(buckets, f, categorical ? r[valueF] : num(r[valueF]));
  }
  // Con `microstates: true` sólo se dibujan los que tienen datos; con "all", todos.
  if (spec.microstates && spec.microstates !== 'all') features = features.filter((f) => !f.properties?.microstate || buckets.has(f));
  const values = new Map();
  const mode = (vs) => { const c = new Map(); for (const v of vs) if (primitive(v) && v !== '') c.set(String(v), (c.get(String(v)) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  for (const [f, vs] of buckets) {
    const v = categorical ? mode(vs) : aggregate(vs, spec.aggregate || 'mean');
    if (categorical ? v !== undefined : Number.isFinite(v)) values.set(f, v);
  }
  // Lo que no calzó, con su arreglo: un país sin contorno a esta escala, o el nombre más parecido.
  if (Array.isArray(spec._unmatched) && unmatched.length) {
    const dots = fc.features.length > 100 && !spec.microstates && features.some((f) => f.properties?.iso3) ? featureIndex(microstateFeatures(features, 1)) : new Map();
    spec._unmatched.push(...[...new Set(unmatched)].map((u, i) => {
      if (dots.has(normKey(u))) return `${u} (microstates: true)`;
      const near = i < 5 && closestName(u, idx, locale);
      return near ? `${u} (${isEn(locale) ? '' : '¿'}${near}?)` : u;
    }));
  }
  // Categorías ordenadas por cuántas áreas cubren (o el orden dado en `order`).
  const count = new Map();
  for (const v of values.values()) count.set(v, (count.get(v) || 0) + 1);
  const categories = categorical ? spec._mapCats ?? (Array.isArray(spec.order) ? spec.order.map(String).filter((c) => count.has(c)).concat([...count.keys()].filter((c) => !spec.order.map(String).includes(c))) : [...count.keys()].sort((a, b) => count.get(b) - count.get(a))) : null;
  const ranked = categorical ? [] : [...values.entries()].sort((a, b) => b[1] - a[1]);
  const rank = new Map();
  ranked.forEach(([f, v], i) => rank.set(f, i && ranked[i - 1][1] === v ? rank.get(ranked[i - 1][0]) : i + 1)); // empate: el mismo lugar
  // Proyección: la pedida; si no, una según la geometría (coordenadas fuera de
  // lon/lat → plano cartesiano, p. ej. UTM; mundo → Equal Earth; resto → Mercator).
  const projName = typeof spec.projection === 'string' ? spec.projection : fc.projection ?? (/^(world|mundo|countries|paises|países)$/i.test(String(spec.geo)) ? 'equalEarth' : null);
  const [lon0, lat0, lon1, lat1] = boxOfFeatures(features);
  const latMax = Math.max(Math.abs(lat0), Math.abs(lat1));
  const projected = Math.max(Math.abs(lon0), Math.abs(lon1)) > 180.5 || latMax > 90.5;
  let raw = makeProjection(spec.projection) ?? (projName && projections[projName] ? projections[projName]() : projected ? planar() : lon1 - lon0 > 100 ? equalEarth() : mercator());
  // Geometría ya proyectada con y hacia arriba: `identity` + `flipY` es el plano cartesiano.
  if (spec.flipY && /^(identity|none|pixels)$/i.test(String(spec.projection))) raw = planar();
  // El mundo entero se corta en el estrecho de Bering. No con `fitTo` (su caja va
  // en longitudes corridas), un `sprite` (el archivo ya publicado) ni la Antártida.
  if (fc.features.length > 100 && lon1 - lon0 > 350 && !spec.antarctica && !spec._sprite && !spec.sprite && (!spec.fitTo || splitBy180(features, spec.fitTo)) && (spec.projection === undefined || typeof spec.projection === 'string') && projections[projName] === equalEarth) raw = pacificCut(raw);
  // Un cuarto de vuelta después de proyectar (Chile acostado): encuadre, zonas de
  // clic, marcadores y etiquetas quedan en el espacio de la pantalla y el texto, derecho.
  const raw0 = raw; // sin el giro: el espacio de un `sprite`
  const turn = mapTurn(spec, features, raw);
  if (turn) raw = rotated(raw, turn);
  // `dashed`: por nombre de región (con los mismos alias) o por un campo de los datos.
  const dm = dashedMatcher(spec, data, key, null, normKey);
  const dashed = new Set(dm ? features.filter((f) => featureKeys(f).some((k) => dm(k))) : []);
  return { fc, features, values, rank, ranked, unmatched: [...new Set(unmatched)], key, valueF, raw, raw0, turn, data, dashed, categorical, categories, keyOf, idx, rowsOf };
}

/**
 * Cuánto girar el mapa ya proyectado, en grados (horario, y hacia abajo).
 * `rotate: 90 | -90 | 180`; `orientation: "landscape"` acuesta una forma más
 * alta que ancha con el norte a la izquierda (el orden norte→sur se lee de
 * izquierda a derecha) y `"portrait"` para la que es más ancha que alta.
 */
export function mapTurn(spec, features, raw) {
  const r = Number(spec.rotate);
  if ([90, -90, 180, 270, -180].includes(r)) return r === 270 ? -90 : r === -180 ? 180 : r;
  const o = String(spec.orientation ?? '').toLowerCase();
  if (o !== 'landscape' && o !== 'portrait') return 0;
  const a = aspectOf(features, raw);
  if (o === 'landscape' && a > 1) return -90;
  if (o === 'portrait' && a < 1) return 90;
  return 0;
}

const GIRO = { 90: ([x, y]) => [-y, x], '-90': ([x, y]) => [y, -x], 180: ([x, y]) => [-x, -y] };

/** La proyección `raw` seguida de un giro de `deg` grados (90, -90 o 180). */
export function rotated(raw, deg) {
  const turn = GIRO[deg] ?? GIRO[180];
  const f = (p) => turn(raw(p));
  f.continuous = raw.continuous;
  f.wrap = raw.wrap;
  f.inset = raw.inset;
  f.turn = deg;
  return f;
}

/** Dónde se ancla lo que nombra a una región (línea, rótulo, círculo), en la pantalla: su `labelAt` o su centroide. */
function anchorOf(f, proj) {
  if (f.properties?.labelAt) return proj(f.properties.labelAt);
  const c = centroid(f.geometry, proj);
  return [c.x, c.y];
}

/** El formato de los valores de un modelo: números, o el texto tal cual en un mapa de categorías. */
function valueFormat(m, spec, locale) {
  const vals = m.categorical ? [] : [...m.values.values()];
  const num0 = makeFormat(spec.format, locale, vals);
  return { vals, fmt: m.categorical ? (v) => (typeof v === 'number' ? num0(v) : String(v ?? '')) : num0 };
}

/** La clave estable de una región: la de los datos; si no tiene datos, su código, ISO o nombre. */
function regionKey(m, f, locale) {
  const p = f.properties || {};
  return m.keyOf.get(f) ?? String(p.code ?? p.iso3 ?? p.iso_a3 ?? f.id ?? nameOf(f, locale) ?? '');
}

// ── Líneas entre lugares (`links`) ─────────────────────────────────────────
//
// Una línea es una relación entre dos lugares (comercio, migración, vuelos),
// no una ruta: va curva, sin punta de flecha, de un solo color y con ancho
// proporcional al valor. Los extremos son claves de región (las mismas que
// `key`) o [lon, lat].

/**
 * `links`: [{ from, to, value }] o { data, from, to, value, color, curveness,
 * width: [min, max], widthScale ("linear" | "sqrt"), opacity, label,
 * fromLabel / toLabel (campos con el nombre de un extremo), format (el de la
 * tarjeta de la línea), ends (un punto en cada extremo) }.
 */
function linkList(spec, m, theme, locale) {
  const lk = spec.links;
  if (!lk) return null;
  const o = Array.isArray(lk) ? {} : lk;
  const rows = ensureData({ data: Array.isArray(lk) ? lk : lk.data || [] });
  const fields = fieldsOf(rows);
  const fromF = o.from ?? pick(fields, ['from', 'source', 'origen', 'desde']);
  const toF = o.to ?? pick(fields, ['to', 'target', 'destino', 'hasta']);
  const valF = o.value ?? pick(fields, ['value', 'valor', 'weight', 'peso']);
  if (!fromF || !toF) throw new PlotError(T(locale, 'Las líneas (`links`) necesitan un origen y un destino.', 'Lines (`links`) need an origin and a destination.'), 'links: [{ from: "CHL", to: "CHN", value: 120 }]');
  // Un punto suelto: [lon, lat] se nombra «lat, lon»; en trazos ya proyectados (identity, planar), «x, y».
  const flat = !!m.raw0?.flat;
  const end = (v, label) => {
    let e = null;
    if (Array.isArray(v) && v.length === 2 && v.every((x) => Number.isFinite(num(x)))) {
      const [x, y] = [coord(v[0]), coord(v[1])];
      e = { lonlat: [x, y], name: flat ? `${x}, ${y}` : `${y}, ${x}`, key: `${x},${y}` };
    } else {
      const f = v === undefined || v === null ? null : m.idx.get(normKey(v));
      e = f ? { f, name: nameOf(f, locale), key: String(v) } : null;
    }
    if (e && label !== undefined && label !== null && label !== '') e.name = String(label);
    return e;
  };
  const labelOf = (r, F) => (typeof F === 'string' && fields.includes(F) ? r[F] : undefined);
  const items = [];
  const unmatched = [];
  for (const r of rows) {
    const a = end(r[fromF], labelOf(r, o.fromLabel)), b = end(r[toF], labelOf(r, o.toLabel));
    if (!a || !b) { unmatched.push(String(!a ? r[fromF] : r[toF])); continue; }
    const v = valF ? num(r[valF]) : 1;
    if (valF && !(Number.isFinite(v) && v > 0)) continue;
    items.push({ a, b, v, row: r });
  }
  const w = Array.isArray(o.width) && o.width.length === 2 ? o.width.map(Number) : [0.75, 6];
  const color = (typeof o.color === 'string' && !fields.includes(o.color) && o.color) || theme.categorical[0];
  const colorF = typeof o.color === 'string' && fields.includes(o.color) ? o.color : null;
  const ws = o.widthScale ?? 'linear';
  if (ws !== 'linear' && ws !== 'sqrt') throw new PlotError(T(locale, `\`links.widthScale\` es "linear" o "sqrt": "${ws}".`, `\`links.widthScale\` is "linear" or "sqrt": "${ws}".`), 'widthScale: "sqrt"');
  const fmt = o.format === undefined || o.format === null ? null : makeFormat(o.format, locale, items.map((i) => i.v));
  const ends = endsOf(o.ends, locale);
  return { items, unmatched: [...new Set(unmatched)], valF, width: w, widthScale: ws, color, colorF, curveness: Number.isFinite(+o.curveness) ? +o.curveness : 0.2, opacity: o.opacity ?? 0.7, label: o.label ?? o.legend ?? null, fmt, ends };
}

/**
 * `links.ends`: true (radio 2,5) o { radius, scale, skip, skipPoints }.
 * `radius: [min, max]` da a cada punto un radio según la suma de las líneas
 * que llegan a él (área ∝ suma con `scale: "sqrt"`, por omisión; o lineal);
 * `skip` son claves sin punto (las mismas de `from`/`to`) y `skipPoints: true`
 * deja sin punto a las regiones que ya son un punto.
 */
function endsOf(v, locale) {
  if (!v) return null;
  if (v === true) return { r: 2.5, range: null, scale: 'sqrt', skip: [], skipPoints: false };
  if (typeof v !== 'object') return null;
  const bad = (k, msg, fix) => new PlotError(T(locale, `\`links.ends.${k}\` ${msg[0]}`, `\`links.ends.${k}\` ${msg[1]}`), fix);
  let r = 2.5, range = null;
  if (Array.isArray(v.radius)) {
    const [a, b] = v.radius.map(Number);
    if (!(v.radius.length === 2 && Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= a)) throw bad('radius', ['es un número o [mín, máx] con 0 ≤ mín ≤ máx.', 'is a number or [min, max] with 0 ≤ min ≤ max.'], 'radius: [1.5, 6]');
    range = [a, b];
  } else if (Number.isFinite(+v.radius) && v.radius !== null && v.radius !== '') r = +v.radius;
  const scale = v.scale ?? 'sqrt';
  if (scale !== 'sqrt' && scale !== 'linear') throw bad('scale', [`es "sqrt" o "linear": "${scale}".`, `is "sqrt" or "linear": "${scale}".`], 'scale: "sqrt"');
  const skip = v.skip === undefined || v.skip === null ? [] : [].concat(v.skip).map(normKey);
  return { r, range, scale, skip, skipPoints: v.skipPoints === true };
}

function drawLinks(L, proj, theme, fmt0, locale, paint) {
  if (!L || !L.items.length) return '';
  const fmt = L.fmt || fmt0;
  const at = (e) => (e.lonlat ? proj(e.lonlat) : anchorOf(e.f, proj));
  const maxV = Math.max(...L.items.map((i) => i.v), 1e-9);
  const out = [];
  const dots = new Map(); // extremo → [x, y, color]: un punto por lugar
  const sums = new Map(); // extremo → suma de las líneas que llegan a él
  const E = L.ends;
  const skipEnd = (e) => !!E && ((E.skip.length && (E.skip.includes(normKey(e.key)) || (e.f && featureIndexHas(e.f, E.skip)))) || (E.skipPoints && e.f && isPointGeom(e.f.geometry)));
  // Las gruesas atrás: las finas quedan encima y se pueden señalar.
  for (const it of [...L.items].sort((p, q) => q.v - p.v || (p.b.key < q.b.key ? -1 : 1))) {
    const [x0, y0] = at(it.a), [x1, y1] = at(it.b);
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (!(len > 0.5)) continue;
    // Curva hacia la izquierda del sentido origen → destino: ida y vuelta no se pisan.
    const mx = (x0 + x1) / 2 - dy * L.curveness, my = (y0 + y1) / 2 + dx * L.curveness;
    const t = it.v / maxV;
    const sw = L.valF ? Math.max(L.width[0], L.width[1] * (L.widthScale === 'sqrt' ? Math.sqrt(t) : t)) : L.width[0] + 0.75;
    const c = (L.colorF && it.row[L.colorF]) || L.color;
    const tip = `${it.a.name} → ${it.b.name}` + (L.valF ? `\n${fmt(it.v)}` : '');
    out.push(el('path', { class: 'pa-m pa-link', d: `M${r1(x0)},${r1(y0)}Q${r1(mx)},${r1(my)} ${r1(x1)},${r1(y1)}`, fill: 'none', stroke: c, strokeWidth: Math.round(sw * 100) / 100, strokeLinecap: 'round', strokeOpacity: L.opacity, 'data-tip': tip, 'data-color': c, 'data-key': `${it.a.key}→${it.b.key}`, 'data-from': it.a.key, 'data-to': it.b.key }));
    if (E) for (const [e, x, y] of [[it.a, x0, y0], [it.b, x1, y1]]) {
      if (skipEnd(e)) continue;
      if (!dots.has(e.key)) dots.set(e.key, [x, y, c]);
      sums.set(e.key, (sums.get(e.key) || 0) + it.v);
    }
  }
  // `ends`: un punto en cada lugar que une una línea (encima de las líneas, sin tarjeta propia).
  // El color va en el grupo (uno) o en una clase por color (varios): una regla de la página lo cambia sin !important.
  let endDots = '';
  if (E && dots.size) {
    let list = [...dots].map(([k, [x, y, c]]) => ({ k, x, y, c, r: E.r }));
    if (E.range) {
      const top = Math.max(...sums.values(), 1e-12);
      for (const d of list) { const t = sums.get(d.k) / top; d.r = Math.round(Math.max(E.range[0], E.range[1] * (E.scale === 'linear' ? t : Math.sqrt(t))) * 100) / 100; }
      // Los grandes atrás: un punto chico junto a uno grande queda a la vista.
      list = list.sort((p, q) => q.r - p.r || (p.k < q.k ? -1 : 1));
    }
    const P = paint.plan(list.map((d) => (d.c = dotColorOk(d.c) ? d.c : L.color)));
    endDots = g({ class: 'pa-link-ends' + (P.group.class ? ' ' + P.group.class : ''), fill: P.group.fill, stroke: theme.surface, strokeWidth: 1, 'pointer-events': 'none' }, list.map((d) => el('circle', { class: P.cls(d.c), cx: r1(d.x), cy: r1(d.y), r: d.r, 'data-key': d.k })));
  }
  return g({ class: 'pa-links' }, endDots ? [...out, endDots] : out);
}

// ── Capas extra: marcadores (lon/lat) y GeoJSON superpuesto ─────────────────

/**
 * `markers`: [{ lon, lat, label, value }] o { data, lon, lat, label, size,
 * color, legend, radius, maxRadius, minRadius, labels, stroke, strokeWidth,
 * opacity, precision, tooltip, format }.
 */
function markerList(spec, theme, locale = spec.locale || 'es') {
  const mk = spec.markers;
  if (!mk) return null;
  const o = Array.isArray(mk) ? {} : mk;
  const rows = ensureData({ data: Array.isArray(mk) ? mk : mk.data || [] });
  const fields = fieldsOf(rows);
  const lonF = o.lon ?? findField(fields, LON_NAMES) ?? pick(fields, ['x']);
  const latF = o.lat ?? findField(fields, LAT_NAMES) ?? pick(fields, ['y']);
  const labelF = o.label ?? pick(fields, ['label', 'name', 'nombre', 'city', 'ciudad', 'title']);
  const sizeF = o.size ?? pick(fields, ['size', 'value', 'valor']);
  const colorF = typeof o.color === 'string' && fields.includes(o.color) ? o.color : pick(fields, ['color']);
  const keyF = o.key ?? pick(fields, ['key', 'id', 'code', 'codigo', 'código']);
  if (!lonF || !latF) throw new PlotError(T(locale, 'Los marcadores necesitan longitud y latitud.', 'Markers need longitude and latitude.'), 'markers: [{ lon: -73.05, lat: -36.82, label: "Concepción" }]');
  const items = rows.map((r) => ({ lon: coord(r[lonF]), lat: coord(r[latF]), label: labelF ? r[labelF] : undefined, size: sizeF ? num(r[sizeF]) : NaN, color: (colorF && r[colorF]) || (typeof o.color === 'string' && !fields.includes(o.color) ? o.color : null), row: r, key: keyF && r[keyF] !== undefined && r[keyF] !== null ? String(r[keyF]) : labelF && r[labelF] !== undefined ? String(r[labelF]) : null }))
    .filter((m) => Number.isFinite(m.lon) && Number.isFinite(m.lat));
  const bad = (k, want, fix) => new PlotError(T(locale, `\`markers.${k}\` ${want[0]}: "${o[k]}".`, `\`markers.${k}\` ${want[1]}: "${o[k]}".`), fix);
  const pos = (k, d, zero = true) => {
    if (o[k] === undefined || o[k] === null) return d;
    const n = +o[k];
    if (!(Number.isFinite(n) && (zero ? n >= 0 : n > 0))) throw bad(k, zero ? ['es un número de 0 o más', 'is a number of 0 or more'] : ['es un número mayor que 0', 'is a number above 0'], `${k}: 2`);
    return n;
  };
  // `minRadius`: el radio del punto más chico de un tamaño por valor (3 por omisión).
  const minR = pos('minRadius', 3);
  const maxS = Math.max(0, ...items.map((m) => Math.abs(m.size)).filter(Number.isFinite));
  for (const m of items) m.r = Number.isFinite(m.size) && maxS ? Math.max(minR, Math.sqrt(Math.abs(m.size) / maxS) * (o.maxRadius ?? 14)) : o.radius ?? 4.5;
  // `stroke`: false (sin borde), un color, o el del fondo (lo de siempre).
  const stroke = o.stroke === false || o.stroke === 'none' ? null : o.stroke === undefined || o.stroke === null || o.stroke === true ? theme.surface : String(o.stroke);
  const opacity = o.opacity === undefined || o.opacity === null ? null : +o.opacity;
  if (opacity !== null && !(Number.isFinite(opacity) && opacity >= 0 && opacity <= 1)) throw bad('opacity', ['es un número entre 0 y 1', 'is a number from 0 to 1'], 'opacity: 0.8');
  const precision = o.precision ?? spec.pathPrecision;
  if (precision !== undefined && precision !== null && ![0, 1, 2, 3].includes(+precision)) throw bad('precision', ['es 0, 1, 2 o 3 decimales', 'is 0, 1, 2 or 3 decimals'], 'precision: 1');
  return {
    items, rows, color: (typeof o.color === 'string' && !fields.includes(o.color) && dotColorOk(o.color) && o.color) || (numericValue(spec) ? markerOnRamp(theme) : theme.ink), legend: o.legend ?? o.title ?? null, labels: o.labels !== false, sizeF,
    stroke, strokeWidth: pos('strokeWidth', 1.5), opacity, precision: precision === undefined || precision === null ? null : +precision,
    tooltip: o.tooltip, format: o.format, locale,
    // `inset`: el margen (px) que se deja en el borde del mapa para un punto y su rótulo (12).
    inset: pos('inset', 12),
  };
}

/**
 * Color de los marcadores sobre un mapa pintado con una rampa: el
 * segundo color de la paleta (terracota), de otro tono que cualquier clase, con el borde del
 * fondo. En tinta (navy) se perdían sobre las regiones más altas.
 */
const markerOnRamp = (theme) => theme.categorical?.[1] || theme.ink;
const numericValue = (spec) => {
  if (!spec.value || !Array.isArray(spec.data)) return false;
  const r = spec.data.find((d) => d && d[spec.value] !== undefined && d[spec.value] !== null && d[spec.value] !== '');
  return !!r && Number.isFinite(+r[spec.value]);
};

/** Un color que puede ir en una regla CSS: literal o `var(--x, respaldo)`, sin llaves ni punto y coma. */
const dotColorOk = (c) => isColor(c) || (typeof c === 'string' && /^var\(\s*--[\w-]+\s*(,\s*[^;{}<>"]+)?\)$/.test(c.trim()));

/**
 * El relleno de las regiones en mapas con muchas (> `FILL_CLASSES_FROM`): una
 * clase por color (`pf0`, `pf1`…) y una regla en el <style> del mapa, con
 * alcance en la clase `<gid>-fc` del grupo, en vez de un `fill` en cada
 * <path>. El grupo lleva `data-fills` (la lista de colores, por número de
 * clase) para que la leyenda conectada y el tooltip sepan el color sin leer
 * estilos. Un color que no cabe en una regla (un patrón, `url(#…)`) sigue en
 * su `fill`. `fillClasses: false` lo apaga.
 */
const FILL_CLASSES_FROM = 1500;
function fillPainter(gid) {
  const idx = new Map();
  const scope = `${gid}-fc`;
  return {
    scope,
    cls(c) { if (!dotColorOk(c)) return null; if (!idx.has(c)) idx.set(c, idx.size); return 'pf' + idx.get(c); },
    used: () => idx.size > 0,
    fills: () => JSON.stringify([...idx.keys()]),
    css() { return [...idx].map(([c, i]) => `.${scope} .pf${i}{fill:${c}}`).join(''); },
  };
}

/**
 * Los colores de los puntos (marcadores, extremos de líneas): una clase por
 * color (`pk0`, `pk1`…) y una regla en el <style> del mapa, con alcance en la
 * clase `<gid>-dots` del grupo. Así un punto lleva sólo su posición, su radio
 * y su tarjeta; con `skins` cambia de color la regla, no cada punto, y el
 * CSS de la página lo pisa sin !important. Un grupo de un solo color literal
 * lo lleva en su `fill`, sin reglas.
 */
function dotPainter(gid) {
  const idx = new Map();
  const scope = `${gid}-dots`;
  return {
    scope,
    /** Atributos del grupo y la clase de cada punto, para estos colores. */
    plan(colors) {
      const uniq = [...new Set(colors)];
      if (uniq.length === 1 && isColor(uniq[0])) return { group: { fill: uniq[0] }, cls: () => null };
      for (const c of colors) if (!idx.has(c)) idx.set(c, idx.size);
      return { group: { class: scope }, cls: (c) => 'pk' + idx.get(c) };
    },
    css() { return [...idx].map(([c, i]) => `.${scope} .pk${i}{fill:${c}}`).join(''); },
  };
}

function drawMarkers(mk, proj, theme, fmt0, placed, paint, W = Infinity) {
  const dots = [], labs = [];
  const hl = halo(theme);
  const k = mk.precision === null ? null : 10 ** mk.precision;
  const rp = (v) => (k === null ? v : Math.round(v * k) / k);
  const fmt = mk.format === undefined || mk.format === null ? fmt0 : makeFormat(mk.format, mk.locale, mk.items.map((m) => m.size).filter(Number.isFinite));
  // `tooltip`: como el del resto de la biblioteca, sobre la fila del marcador (título: su rótulo; línea: su tamaño).
  const TT = tipper({ tooltip: mk.tooltip, format: mk.format ?? undefined }, mk.rows, mk.locale);
  const sorted = [...mk.items].sort((a, b) => b.r - a.r);
  for (const m of sorted) { m.c = m.color || mk.color; if (!dotColorOk(m.c)) m.c = mk.color; }
  const P = paint.plan(sorted.map((m) => m.c));
  for (const m of sorted) {
    const [x, y] = proj([m.lon, m.lat]);
    m.x = x; m.y = y;
    const sizeLine = Number.isFinite(m.size) && mk.sizeF ? fmt(m.size) : null;
    const tipT = TT([m.row], m.label === undefined || m.label === null ? undefined : String(m.label), sizeLine);
    dots.push(el('circle', { class: P.cls(m.c) ? `pa-m ${P.cls(m.c)}` : 'pa-m', cx: rp(x), cy: rp(y), r: rp(m.r), fillOpacity: mk.opacity === null && m.r > 6 ? 0.8 : null, 'data-tip': tipT || null, 'data-color': mk.legend && P.cls(m.c) && m.c === mk.color ? m.c : null, 'data-key': m.key }));
  }
  for (const m of mk.items) placed.push([m.x - m.r - 2, m.y - m.r - 2, m.x + m.r + 2, m.y + m.r + 2]);
  if (mk.labels) for (const m of mk.items) {
    if (m.label === undefined || m.label === null || m.label === '') continue;
    const w = measure(String(m.label), 11, 600);
    // Un rótulo que se saldría del lienzo (`W`, su ancho) cuenta como choque.
    const hit = (box) => box[0] < 0 || box[2] > W || hitsAny(box, placed);
    // A la derecha del punto; si choca, a la izquierda; si no, encima.
    const cands = [
      { box: [m.x + m.r + 3, m.y - 8, m.x + m.r + 6 + w, m.y + 8], x: m.x + m.r + 4, y: m.y + 4, anchor: 'start' },
      { box: [m.x - m.r - 6 - w, m.y - 8, m.x - m.r - 3, m.y + 8], x: m.x - m.r - 4, y: m.y + 4, anchor: 'end' },
      { box: [m.x - w / 2 - 2, m.y - m.r - 20, m.x + w / 2 + 2, m.y - m.r - 3], x: m.x, y: m.y - m.r - 7, anchor: 'middle' },
    ];
    const c = cands.find((q) => !hit(q.box));
    if (!c) continue;
    placed.push(c.box);
    labs.push(text(c.x, c.y, String(m.label), { fill: theme.ink, fontSize: 11, fontWeight: 600, textAnchor: c.anchor, ...hl }));
  }
  // Lo que comparten todos los puntos va en el grupo: borde, opacidad y (si es uno) el color.
  const group = { class: 'pa-markers' + (P.group.class ? ' ' + P.group.class : ''), fill: P.group.fill, fillOpacity: mk.opacity, stroke: mk.stroke, strokeWidth: mk.stroke ? mk.strokeWidth : null };
  return [g(group, dots), g({ class: 'pa-map-label pa-marker-labels', 'pointer-events': 'none' }, labs)];
}

/** `layers`: [{ geo, stroke, fill, width, dash, opacity, label, below }]. */
function layerList(spec, theme) {
  return [].concat(spec.layers || []).filter(Boolean).map((L, i) => {
    const fc = getGeo(L.geo ?? L.data, L.object ?? L.geoObject, spec.locale);
    const fs = fc.features.filter((f) => f && f.geometry && rings(f.geometry).length);
    const lines = fs.every((f) => isLineGeom(f.geometry));
    return { ...L, features: fs, i, stroke: L.stroke ?? L.color ?? (lines ? theme.ink : theme.lede), width: L.width ?? L.strokeWidth ?? (lines ? 1.5 : 1), fill: L.fill ?? 'none', compact: compactOf(spec) };
  });
}

function drawLayer(L, proj, theme, locale) {
  return g({ class: 'pa-layer', 'pointer-events': L.label || L.tooltip !== false ? null : 'none' }, L.features.map((f) => {
    const pt = isPointGeom(f.geometry);
    const nm = nameOf(f, locale);
    const tipT = [L.label, nm && nm !== String(f.id ?? '') ? nm : null].filter(Boolean).join('\n');
    return el('path', {
      class: tipT ? 'pa-m' : null, 'data-tip': tipT || null, d: pathD(f.geometry, proj, { r: L.radius ?? 3, compact: L.compact }),
      fill: pt ? (L.fill !== 'none' ? L.fill : L.stroke) : L.fill, fillOpacity: L.fillOpacity ?? null,
      stroke: pt ? theme.surface : L.stroke, strokeWidth: pt ? 1 : L.width, strokeDasharray: L.dash === true ? '5 4' : L.dash || null,
      strokeLinejoin: 'round', strokeLinecap: 'round', opacity: L.opacity ?? null, 'data-color': L.stroke,
    });
  }));
}

/** Una clave de leyenda: el cuadro de color y su texto. */
const swatch = (x, y, key, attrs, label, fill, size) => g({ class: 'pa-key', 'data-color': key }, [
  el('rect', { x, y, width: 10, height: 10, rx: 2, ...attrs }),
  text(x + 14, y + 9, label, { fill, fontSize: size }),
]);
/** El rayado de lo que no tiene dato, como relleno de una clave. */
const noDataKey = (gid, theme) => ({ fill: `url(#${gid}-nd)`, stroke: theme.axis, strokeWidth: 0.5 });
/** La clave de lo provisional (borde discontinuo y rayado). */
const dashedSwatch = (x, y, dashed, theme, size) => g({ class: 'pa-key', 'data-color': 'dashed' }, [
  el('rect', { x: x + 0.6, y, width: 9.8, height: 9.8, rx: 2, fill: dashed.fill, stroke: dashed.stroke, strokeWidth: 1.1, strokeDasharray: DASH.legend }),
  text(x + 15, y + 8.4, dashed.label, { fill: theme.lede, fontSize: size }),
]);

/** Leyenda de categorías (mapas con valores de texto): cuadros enlazados con las regiones. */
function catLegend(sc, x, y, maxW, theme, { title, missing, locale, gid, dashed }) {
  const out = [];
  const size = theme.type?.axis ?? 11.5;
  let lx = x, ly = y, rows = 1;
  if (title) { out.push(text(lx, ly + 9.5, title, { fill: theme.lede, fontSize: 12, fontWeight: 500 })); lx += measure(title, 12, 500) + 14; }
  const item = (label, attrs, key) => {
    const w = 14 + measure(label, size) + 16;
    if (lx + w > x + maxW && lx > x) { lx = x; ly += 20; rows++; }
    out.push(swatch(lx, ly, key, attrs, label, theme.lede, size));
    lx += w;
  };
  for (const c of sc.cats) item(c, { fill: sc.color(c) }, sc.color(c));
  if (missing) item(T(locale, 'Sin dato', 'No data'), noDataKey(gid, theme), `url(#${gid}-nd)`);
  if (dashed) item(dashed.label, { fill: dashed.fill, stroke: dashed.stroke, strokeWidth: 1.1, strokeDasharray: DASH.legend }, 'dashed');
  return { svg: g({ class: 'pa-legend pa-map-legend' }, out), h: rows * 20 + 2 };
}

/**
 * Columna de etiquetas para mapas altos: una fila por región a la altura de
 * su centroide (separadas si chocan), con línea guía, barra y valor.
 */
function labelColumn(items, x, y0, y1, w, theme, fmt, { bars = true, maxV }) {
  const out = [];
  const n = items.length;
  // Si no caben todas las filas, quedan las que más importan: lo destacado y los valores más altos.
  const most = Math.max(1, Math.floor((y1 - y0) / 11));
  if (n > most) items = [...items].sort((a, b) => !!b.on - !!a.on || !!a.missing - !!b.missing || Math.abs(b.v) - Math.abs(a.v)).slice(0, most);
  const rowH = Math.max(11, Math.min(18, (y1 - y0) / Math.max(1, items.length)));
  const fs = rowH < 12.5 ? 9.5 : rowH < 14 ? 10.5 : 11.5;
  // Separación vertical (orden norte → sur se conserva).
  const rows = items.map((it) => ({ ...it, y: it.cy })).sort((a, b) => a.cy - b.cy);
  dodge1D(rows, rowH, y0 + rowH / 2, y1 - rowH / 2);
  const valW = Math.max(...rows.map((r) => measure(r.label, fs, 600)));
  const diverging = rows.some((r) => r.v < 0);
  // El nombre toma lo que necesita mientras quede una barra de 36 px; sin barras, todo.
  const full = Math.max(...rows.map((r) => measure(r.name, fs)));
  const left = w - valW * (diverging ? 2 : 1) - (diverging ? 26 : 18);
  const showBars = bars && left - Math.min(full, w * 0.46) >= 36;
  const nameW = Math.min(full, showBars ? Math.max(w * 0.46, left - 36) : w - valW - 10);
  const barMax = left - nameW;
  const barX = x + nameW + 8;
  const negMax = diverging ? Math.max(0, ...rows.filter((r) => r.v < 0).map((r) => -r.v)) : 0;
  const posMax = Math.max(0, ...rows.filter((r) => r.v > 0).map((r) => r.v));
  // Con valores negativos, eje en cero y barras hacia ambos lados.
  const zeroX = diverging ? barX + valW + 6 + (barMax * negMax) / (negMax + posMax || 1) : barX;
  const scaleW = diverging ? barMax / (negMax + posMax || 1) : barMax / (maxV || 1);
  if (showBars && diverging) out.push(el('line', { x1: zeroX, x2: zeroX, y1: y0, y2: y1, stroke: theme.axis, strokeWidth: 1 }));
  for (const r of rows) {
    const parts = [];
    // Línea guía: horizontal desde el centroide y quiebre suave a la fila.
    parts.push(el('path', { d: `M${r.cx.toFixed(1)},${r.cy.toFixed(1)}L${(x - 14).toFixed(1)},${r.cy.toFixed(1)}L${(x - 4).toFixed(1)},${r.y.toFixed(1)}`, fill: 'none', stroke: theme.muted, strokeWidth: 0.6, opacity: 0.55 }));
    parts.push(el('circle', { cx: r.cx, cy: r.cy, r: 1.8, fill: theme.ink, opacity: 0.7 }));
    parts.push(text(x, r.y + fs * 0.36, truncate(r.name, nameW, fs), { fill: r.on ? theme.ink : r.missing || r.dim ? theme.muted : theme.lede, fontSize: fs, fontWeight: r.on ? 600 : null }));
    if (r.missing) parts.push(text(showBars ? barX : x + nameW + 8, r.y + fs * 0.36, r.label, { fill: theme.muted, fontSize: fs }));
    else if (showBars) {
      const bw = Math.max(2, Math.abs(r.v) * scaleW);
      const bx = r.v < 0 ? zeroX - bw : zeroX;
      parts.push(el('rect', { x: bx, y: r.y - 3.5, width: bw, height: 7, rx: 2, fill: r.barColor || r.color, fillOpacity: r.dim ? 0.35 : null }));
      parts.push(text(r.v < 0 ? bx - 6 : bx + bw + 6, r.y + fs * 0.36, r.label, { fill: r.dim ? theme.muted : theme.ink, fontSize: fs, fontWeight: 600, textAnchor: r.v < 0 ? 'end' : 'start' }));
    } else parts.push(text(x + nameW + 8, r.y + fs * 0.36, r.label, { fill: r.dim ? theme.muted : theme.ink, fontSize: fs, fontWeight: 600 }));
    out.push(g({ class: 'pa-m', 'data-tip': r.tip }, parts));
  }
  return out;
}

// Nombres oficiales largos → el corto con que se rotulan sobre el mapa.
const SHORT_NAMES = {
  'United States of America': 'United States', 'United Kingdom of Great Britain and Northern Ireland': 'United Kingdom',
  'Democratic Republic of the Congo': 'DR Congo', 'Central African Republic': 'Central African Rep.', 'Bosnia and Herzegovina': 'Bosnia and Herz.',
  'Dominican Republic': 'Dominican Rep.', 'Republic of the Congo': 'Congo', 'Russian Federation': 'Russia', 'República Democrática del Congo': 'RD del Congo',
  'República Centroafricana': 'Rep. Centroafricana',
};

/** ¿Cabe dentro de la forma un texto centrado en `x`, de ancho `w`, a cada una de esas alturas? */
const fitsShape = (it, proj, x, w, ys) => ys.every((y) => { const c = chordAt(it.f.geometry, proj, x, y); return !!c && x - w / 2 >= c[0] && x + w / 2 <= c[1]; });

/** Etiquetas sobre el mapa (mapas anchos): solo las elegidas y sin choques. */
function mapLabels(items, theme, proj, placedBoxes = [], bounds = null) {
  const out = [];
  for (const it0 of items) {
    const name = SHORT_NAMES[it0.name] || it0.name;
    const w = Math.max(measure(name, 11, 600), measure(it0.label, 11));
    // Un centroide que cae lejos del encuadre (`fitTo`) no se rotula.
    if (bounds && (it0.cy < bounds.y - 30 || it0.cy > bounds.y + bounds.h + 30)) continue;
    // Un círculo se rotula encima; si ahí hay otra cosa, debajo o a un lado.
    const at = it0.r > 0 ? [[0, -it0.r - 17], [0, it0.r + 16], [it0.r + w / 2 + 5, 0], [-it0.r - w / 2 - 5, 0]] : [[0, 0]];
    let it, box;
    const free = at.some(([dx, dy]) => {
      const cx = it0.cx + dx, cy = it0.cy + dy;
    // Dentro del área: un rótulo junto al borde (Arica en un Chile acostado, la
    // Araucanía bajo un encuadre) se corre hacia adentro, en x y en y.
      it = { ...it0, cx, cy, ...(bounds ? { cx: Math.max(bounds.x + w / 2 + 2, Math.min(bounds.x + bounds.w - w / 2 - 2, cx)), cy: Math.max(bounds.y + 12, Math.min(bounds.y + bounds.h - 18, cy)) } : {}) };
      box = [it.cx - w / 2 - 2, it.cy - 14, it.cx + w / 2 + 2, it.cy + 15];
      return !hitsAny(box, placedBoxes);
    });
    if (!free) continue;
    placedBoxes.push(box);
    // Una línea que cabe en su región lleva el halo del propio relleno, y texto
    // claro si la región es oscura. Si se sale (una región angosta), tinta con el
    // halo del fondo: un texto claro se perdería fuera de ella.
    const line = (dy, s, attrs) => {
      const inside = it.onFill && isColor(it.color) && fitsShape(it, proj, it.cx, measure(s, 11, attrs.fontWeight), [it.cy + dy - 9, it.cy + dy]);
      const fill = inside && contrast(theme.ink, it.color) < 4.5 ? textOn(it.color, theme) : theme.ink;
      return text(it.cx, it.cy + dy, s, { fill, fontSize: 11, ...halo(theme), ...(inside ? { stroke: it.color } : {}), textAnchor: 'middle', ...attrs });
    };
    // Dos líneas con aire entre ellas: con el halo, 13 px las juntaba en una mancha.
    out.push(g({ class: 'pa-map-label', 'pointer-events': 'none' }, [line(-3, name, { fontWeight: 600 }), line(12, it.label, it.onFill ? {} : { fill: theme.lede })]));
  }
  return out;
}

function chooseLabeled(m, spec, locale, defaultN) {
  const hl = spec.highlight === undefined ? [] : [].concat(spec.highlight).map(normKey);
  const isHl = (f) => hl.length && featureIndexHas(f, hl);
  if (Array.isArray(spec.labels)) { const want = spec.labels.map(normKey); return m.features.filter((f) => featureIndexHas(f, want)); }
  // `labels: false` es sin texto, también para lo destacado (antes se rotulaba igual).
  if (spec.labels === false) return [];
  const n = typeof spec.labels === 'number' ? spec.labels : defaultN;
  const top = m.ranked.slice(0, n).map(([f]) => f);
  return [...new Set([...m.features.filter(isHl), ...top])];
}
const OWN = new WeakMap();
/** Las claves con que se indexó cada región (las de siempre, más `featureKey` o la propiedad detectada). */
function ownKeys(idx) {
  const by = new Map();
  for (const [k, f] of idx) push(by, f, k);
  for (const [f, ks] of by) OWN.set(f, ks);
}
function featureKeys(f) {
  if (OWN.has(f)) return OWN.get(f);
  const p = f.properties || {};
  return [p.code, p.num, p.id, p.iso3, p.fips, p.name, p.nameEn, ...(p.aliases || []), p.iso2 ?? p.iso_a2 ?? ISO2[p.iso3 ?? p.iso_a3]].filter((v) => v !== undefined && v !== null).map(normKey);
}
function featureIndexHas(f, keys) {
  const own = featureKeys(f);
  return keys.some((k) => own.includes(k));
}

/**
 * Siglas sobre el mapa (estados de EE. UU. u otra geometría con `abbr`): la
 * sigla va dentro si cabe, con el valor debajo cuando hay espacio. Las
 * marcadas `callout` (estados chicos) van en una columna a la derecha con
 * línea guía, ordenadas por altura.
 */
function abbrLabels(items, proj, theme, { calloutX, showValues, top, bottom }) {
  const inside = [], callouts = [];
  const fs = Math.max(8.5, Math.min(11, proj.bounds.w / 62));
  for (const it of items) {
    const p = it.f.properties || {};
    if (!p.abbr) continue;
    const at = p.labelAt ? proj(p.labelAt) : [it.cx, it.cy];
    if (p.callout && calloutX) { callouts.push({ ...it, ax: it.cx, ay: it.cy }); continue; }
    const s = Math.sqrt(it.area);
    const aw = measure(p.abbr, fs, 600);
    if (aw + 3 > s * 0.95) {
      if (p.callout) continue; // sin columna, sólo el tooltip
      // Islas chicas (Hawái, Puerto Rico): la sigla al lado, fuera de la forma.
      if (!proj.inset || !proj.inset(p.labelAt || it.f.geometry && rings(it.f.geometry)[0][0])) continue;
      let x1 = -Infinity;
      for (const r of rings(it.f.geometry)) for (const pt of r) x1 = Math.max(x1, proj(pt)[0]);
      inside.push(text(x1 + 5, at[1] + fs * 0.36, p.abbr, { fill: theme.lede, fontSize: fs, fontWeight: 600 }));
      continue;
    }
    const ink = it.dashedShape ? theme.ink : textOn(it.color, theme);
    const valW = measure(it.label, fs - 1);
    const val = showValues && !it.missing && s > fs * 3.4 && valW + 4 < s * 0.92 && fitsShape(it, proj, at[0], valW, [at[1] + 1, at[1] + fs]);
    const y0 = at[1] + (val ? -1 : fs * 0.36);
    const halo = it.dashedShape ? { stroke: theme.surface, strokeWidth: 2.5, paintOrder: 'stroke', strokeLinejoin: 'round' } : {};
    inside.push(text(at[0], y0, p.abbr, { fill: ink, fontSize: fs, fontWeight: 600, textAnchor: 'middle', ...halo }));
    if (val) inside.push(text(at[0], y0 + fs + 0.5, it.label, { fill: ink, fontSize: fs - 1, textAnchor: 'middle', opacity: 0.88, ...halo }));
  }
  const out = [g({ class: 'pa-map-label pa-zoom-hide', 'pointer-events': 'none' }, inside)];
  if (callouts.length) {
    const rowH = fs + 5.5;
    const rows = callouts.sort((a, b) => a.ay - b.ay).map((c) => ({ ...c, y: c.ay }));
    // Si no caben, se quedan desde arriba (antes la última pasada faltaba y se salían por arriba).
    dodge1D(rows, rowH, top + rowH / 2, bottom - rowH / 2);
    const parts = rows.map((r) => {
      const p = r.f.properties;
      const ax = r.ax.toFixed(1), ay = r.ay.toFixed(1);
      return g({ class: 'pa-m', 'data-tip': r.tip, 'data-color': r.color }, [
        el('path', { d: `M${ax},${ay}L${(calloutX - 12).toFixed(1)},${r.y.toFixed(1)}L${(calloutX - 3).toFixed(1)},${r.y.toFixed(1)}`, fill: 'none', stroke: theme.muted, strokeWidth: 0.6, opacity: 0.7 }),
        el('circle', { cx: ax, cy: ay, r: 1.6, fill: theme.ink, opacity: 0.75 }),
        el('rect', { x: calloutX, y: r.y - 4.5, width: 9, height: 9, rx: 2, ...(r.dashedShape ? { fill: r.fill, stroke: r.stroke, strokeWidth: 1, strokeDasharray: DASH.legend } : { fill: r.missing ? r.fill : r.color }) }),
        text(calloutX + 13, r.y + fs * 0.36, p.abbr, { fill: theme.ink, fontSize: fs, fontWeight: 600 }),
        showValues ? text(calloutX + 18 + measure(p.abbr, fs, 600), r.y + fs * 0.36, r.label, { fill: theme.lede, fontSize: fs }) : '',
      ]);
    });
    out.push(g({ class: 'pa-callouts pa-zoom-hide' }, parts));
  }
  return out;
}

/** Recuadros (Alaska, Hawái, Puerto Rico): un marco fino y discontinuo. */
function insetFrames(features, proj, theme) {
  if (!proj.inset) return '';
  const boxes = new Map();
  for (const f of features) for (const r of rings(f.geometry)) {
    const k = proj.inset(r[0]);
    if (k) boxes.set(k, boxOf([r], proj, boxes.get(k)));
  }
  const pad = 7;
  return g({ class: 'pa-insets', 'pointer-events': 'none' }, [...boxes.values()].map((b) => el('rect', { x: b[0] - pad, y: b[1] - pad, width: b[2] - b[0] + 2 * pad, height: b[3] - b[1] + 2 * pad, rx: 6, fill: 'none', stroke: theme.axis, strokeWidth: 0.8, strokeDasharray: '2 3' })));
}

function baseChart(spec, theme, kind, views = null) {
  const locale = spec.locale || 'es';
  const m = prepare(spec, locale);
  // Vistas: cada una con sus valores, sobre las mismas formas (la primera es `m`).
  if (views) views.forEach((v, i) => { Object.assign(v, viewModel(v, i ? null : m, m, locale)); v.hl = spotKeys(v.hl, m.features); });
  if (m.categorical && kind === 'symbol') throw new PlotError(T(locale, `"${m.valueF}" tiene texto, no números: un mapa de símbolos necesita cantidades.`, `"${m.valueF}" holds text, not numbers: a symbol map needs quantities.`), T(locale, 'Usa type: "choropleth" para colorear por categoría.', 'Use type: "choropleth" to color by category.'));
  const { vals, fmt } = valueFormat(m, spec, locale);
  const W = spec.width || 720;
  const layers = layerList(spec, theme);
  const markers = markerList(spec, theme);
  // `fitTo`: encuadra unas regiones (nombres o códigos), una caja [lon0, lat0, lon1, lat1] o "markers".
  let fitFeats = m.features;
  const fitPad = fitPadding(spec, locale);
  if (spec.fitTo !== undefined && spec.fitTo !== null) {
    const ft = spec.fitTo;
    let frame0 = null; // [lon0, lat0, lon1, lat1]
    if (Array.isArray(ft) && ft.length === 4 && ft.every((v) => typeof v === 'number')) frame0 = boxOf([[ft.slice(0, 2), ft.slice(2)]]);
    else if (ft === 'mainland') frame0 = mainlandBox(m.features);
    else if (ft === 'markers' && markers?.items.length) frame0 = boxOf([markers.items.map((x) => [x.lon, x.lat])]);
    if (!frame0) {
      const want = [].concat(ft).map(normKey);
      const hit = m.features.filter((f) => featureIndexHas(f, want));
      if (hit.length && m.raw.inset) { fitFeats = hit; if (!fitPad.px) fitPad.px = fitPad.frac * (spec.width || 720); } // recuadros: se encuadran las formas, no las esquinas de su caja lon/lat
      else if (hit.length) frame0 = boxOfFeatures(hit, m.raw.wrap ? ([x, y]) => [m.raw.wrap(x), y] : null);
    }
    // Un margen (`fitPadding`, 6 % por omisión) para que lo encuadrado no toque el borde.
    if (frame0) {
      const [a, b, c, d] = frame0;
      const k = fitPad.frac;
      const px = (c - a) * k || (c - a ? 0 : 0.5), py = (d - b) * k || (d - b ? 0 : 0.5);
      let corners = [[a - px, b - py], [c + px, d + py], [a - px, d + py], [c + px, b - py]];
      if (m.raw.inset) {
        // Con recuadros, sólo los puntos de la caja que caen en el del centro (una esquina a 50° N saltaría al de Alaska).
        const at = m.raw.inset([(a + c) / 2, (b + d) / 2]);
        corners = Array.from({ length: 21 * 21 }, (_, i) => [a - px + ((c - a + 2 * px) * (i % 21)) / 20, b - py + ((d - b + 2 * py) * Math.floor(i / 21)) / 20]).filter((p) => m.raw.inset(p) === at);
      }
      fitFeats = [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: corners } }];
    }
  }
  const aspect = aspectOf(fitFeats, m.raw);
  const edge = edgeLabelList(spec, locale);
  const tall = aspect > 1.6 && m.features.length <= 40 && fitFeats === m.features && spec.tall !== false && !edge;
  // Alto por defecto según la forma del territorio.
  // (En una grilla, la columna de rótulos manda: 16 filas y el mapa al lado.)
  const defH = tall ? (spec._panel ? 420 : W < 560 ? 660 : 740) : Math.round(W * Math.min(1.1, aspect) + 150);
  const frame = createFrame(spec, theme, { height: defH });
  let area = frame.layout([]);
  const D = spec._domains; // lo que una grilla (facet) pregunta: valores, categorías y leyenda
  if (D) Object.assign(D, { fits: true, vals }, m.categorical ? { share: { _mapCats: m.categories } } : vals.length ? { v: [Math.min(...vals), Math.max(...vals)] } : {});
  const gid = mapId(spec, kind, W, m, views);
  const missingOf = (sp, mv) => sp.missing !== 'plain' && sp.missing !== 'context' && m.features.some((f) => !mv.values.has(f));
  if (D) D.gap = missingOf(spec, m);
  const body = [];
  let sc = null;
  const H = hatcher(theme, gid);
  const dashedLabel = spec.dashedLabel ?? dashedDefaultLabel(locale);
  const dashedKey = m.dashed.size && spec.legend !== false ? { label: dashedLabel, fill: H.fill(theme.muted), stroke: H.stroke(theme.muted) } : null;
  /** La escala de color y su leyenda (null si no hay qué pintar). */
  const tell = (s1, th, mv, sp, fm) => { if (D) D.legend = gridLegend(s1, th, fm, sp.legendTitle ?? humanize(mv.valueF), sp._gap || missingOf(sp, mv), locale); };
  const scaleLegend = (sp, th, mv, vv, fm, gradId, label = null) => {
    if (kind === 'choropleth' && mv.categorical && mv.values.size) {
      const cmap = colorMap(mv.categories, th, sp.colors);
      const s1 = { mode: 'categories', cats: mv.categories, color: (v) => cmap.get(String(v)) || th.other };
      tell(s1, th, mv, sp, fm);
      return { sc: s1, lg: sp.legend === false ? { svg: '', h: 0 } : catLegend(s1, area.x, area.y, area.w, th, { title: sp.legendTitle ?? label ?? null, missing: missingOf(sp, mv), locale, gid, dashed: dashedKey }) };
    }
    if (kind === 'choropleth' && vv.length) {
      // En una grilla, los cortes salen de los valores de todos los paneles: un color, un valor.
      const s1 = colorScale(sp._vAll ?? vv, sp, th);
      tell(s1, th, mv, sp, fm);
      //: `legend: false` también quita la barra de una escala numérica (antes se ignoraba)
      return { sc: s1, lg: sp.legend === false ? { svg: '', h: 0 } : legendBar(s1, area.x, area.y, area.w, th, fm.tick ? (v) => fm(v) : fm, { title: sp.legendTitle ?? label ?? humanize(mv.valueF), missing: missingOf(sp, mv), locale, gid, gradId, dashed: dashedKey }) };
    }
    return null;
  };
  // La barra de color de una escala numérica va bajo el mapa (como un eje),
  // salvo `legend: "top"`; la de categorías sigue arriba. Se dibuja en su
  // lugar cuando el alto del mapa está decidido (`legDown`).
  const down = (one) => one && one.lg.h > 0 && (one.sc.mode === 'categories' ? legendAsked(spec) && legendPosition(spec, W) !== 'top' : !(legendAsked(spec) && legendPosition(spec, W) === 'top'));
  let legDown = null;
  const place = (svg, h, below) => {
    if (below) legDown = { at: body.length, y0: area.y, h: h + 2 };
    body.push(svg);
    area = below ? { ...area, h: area.h - legDown.h } : { ...area, y: area.y + h, h: area.h - h };
  };
  if (!views) {
    const one = scaleLegend(spec, theme, m, vals, fmt);
    if (one) {
      sc = one.sc;
      place(one.lg.svg, one.lg.h + 8, down(one));
    }
  } else {
    // Una leyenda por vista, en el mismo lugar; el alto reservado es el de la más alta.
    const all = views.map((v, i) => scaleLegend(v.spec, v.theme, v.m, v.vals, v.fmt, i ? `${gid}-grad${i}` : undefined, v.label));
    views.forEach((v, i) => { v.sc = all[i]?.sc ?? null; });
    sc = views[0].sc;
    const h = Math.max(0, ...all.map((x) => (x ? x.lg.h + 8 : 0)));
    const svgs = all.map((x, i) => (x && x.lg.svg ? g({ class: `pv${i}` }, x.lg.svg) : '')).join('');
    place(svgs, h, h && all.some(down));
  }
  // Mapa de símbolos ancho: la leyenda de tamaños va arriba, en fila (abajo chocaría con Alaska o la Antártida).
  let rMax = null;
  if (kind === 'symbol') {
    const N = m.values.size;
    const wEst = area.w, hEst = wEst * Math.min(1.1, aspect);
    rMax = spec.maxRadius ?? Math.max(8, Math.min(30, Math.sqrt(tall ? (area.h / aspect) * area.h : wEst * hEst) / (tall ? 9 : N > 30 ? 22 : 16)));
  }
  let lx = area.x;
  const rowItems = [];
  const sizeKey = spec._sizeKey ?? spec.legend !== false;
  if (kind === 'symbol' && !tall && vals.length && sizeKey) {
    const maxV = maxOf(spec, vals);
    const size = theme.type?.axis ?? 11.5;
    const ttl = truncate(spec.legendTitle ?? humanize(m.valueF), area.w * 0.35, 12, 500);
    rowItems.push(text(lx, area.y + 2 * rMax + 1, ttl, { fill: theme.lede, fontSize: 12, fontWeight: 500 }));
    lx += measure(ttl, 12, 500) + 12;
    const base = area.y + 2 * rMax + 2;
    for (const v of sizeSteps(maxV)) {
      const r = Math.sqrt(v / maxV) * rMax;
      rowItems.push(el('circle', { cx: lx + r, cy: base - r, r, fill: 'none', stroke: theme.muted, strokeWidth: 0.8 }));
      rowItems.push(text(lx + 2 * r + 5, base - 1, fmt(v), { fill: theme.muted, fontSize: size }));
      lx += 2 * r + 12 + measure(fmt(v), size);
    }
    if (vals.some((v) => v < 0)) {
      const neg = T(locale, 'Negativo', 'Negative');
      rowItems.push(el('circle', { cx: lx + 5, cy: base - 5, r: 5, ...hollow(theme.muted, theme) }), text(lx + 15, base - 1, neg, { fill: theme.muted, fontSize: size }));
      lx += 22 + measure(neg, size);
    }
    lx += 10;
  }
  // Claves de las capas y marcadores con nombre (`label` / `legend`).
  {
    const size = theme.type?.axis ?? 11.5;
    const ky = rowItems.length ? area.y + 2 * (rMax || 0) - 9 : area.y + 4.6;
    for (const L of layers) {
      if (!L.label) continue;
      const pts = L.features.every((f) => isPointGeom(f.geometry)), poly = !pts && !L.features.every((f) => isLineGeom(f.geometry));
      rowItems.push(g({ class: 'pa-key', 'data-color': L.stroke }, [
        pts ? el('circle', { cx: lx + 5, cy: ky + 4.9, r: 3.5, fill: L.fill !== 'none' ? L.fill : L.stroke })
          : poly ? el('rect', { x: lx + 0.5, y: ky + 0.5, width: 9.5, height: 9.5, rx: 2, fill: L.fill === 'none' ? 'none' : L.fill, stroke: L.stroke, strokeWidth: 1.2, strokeDasharray: L.dash === true ? '3 2' : L.dash || null })
            : el('line', { x1: lx, x2: lx + 14, y1: ky + 4.9, y2: ky + 4.9, stroke: L.stroke, strokeWidth: Math.min(3, L.width + 0.5), strokeDasharray: L.dash === true ? '4 3' : L.dash || null, strokeLinecap: 'round' }),
        text(lx + (pts || poly ? 15 : 19), ky + 8.4, L.label, { fill: theme.lede, fontSize: size }),
      ]));
      lx += (pts || poly ? 15 : 19) + measure(L.label, size) + 16;
    }
    if (markers?.legend) {
      rowItems.push(g({ class: 'pa-key', 'data-color': markers.color }, [
        el('circle', { cx: lx + 5, cy: ky + 4.9, r: 4.5, fill: markers.color, stroke: theme.surface, strokeWidth: 1 }),
        text(lx + 15, ky + 8.4, markers.legend, { fill: theme.lede, fontSize: size }),
      ]));
      lx += 15 + measure(markers.legend, size) + 16;
    }
  }
  if (dashedKey && !(kind === 'choropleth' && (vals.length || m.categorical))) {
    const size = theme.type?.axis ?? 11.5;
    const ky = rowItems.length ? area.y + 2 * rMax - 9 : area.y + 4.6;
    rowItems.push(dashedSwatch(lx, ky, dashedKey, theme, size));
  }
  if (rowItems.length) {
    const h = kind === 'symbol' && !tall ? 2 * rMax + 12 : 26;
    body.push(g({ class: 'pa-legend pa-size-legend' }, rowItems));
    area = { ...area, y: area.y + h, h: area.h - h };
  }
  // Columna de siglas para estados chicos (EE. UU.): se reserva a la derecha.
  let callouts = kind === 'choropleth' && !tall && spec.labels !== false ? m.features.filter((f) => f.properties?.callout && f.properties?.abbr) : [];
  const fsC = Math.max(8.5, Math.min(11, (area.w * 0.9) / 62));
  // En un mapa chico (un panel, un teléfono angosto) la columna no cabe a lo alto: el mapa toma su ancho.
  if (callouts.length * (fsC + 5.5) > (spec.height === undefined ? area.w * 0.8 * Math.min(1.1, aspect) : area.h)) callouts = [];
  // Lo que la columna ocupa a la derecha del mapa: 14 de aire, 18 del cuadro
  // (con su separación), la sigla, 4 y el valor (ver abbrLabels).
  const calloutW = callouts.length
    ? 34 + Math.max(...callouts.map((f) => measure(f.properties.abbr, fsC, 600) + 4 + measure(m.values.has(f) ? fmt(m.values.get(f)) : '—', fsC)))
    : 0;
  // Mapa ancho: el alto se ajusta al ancho si el agente no fijó `height`.
  if (!tall && spec.height === undefined) {
    const mapH = (area.w - calloutW - (edge && !edge.across ? edge.size : 0)) * Math.min(1.1, aspect);
    frame.setHeight(area.y + mapH + (edge && edge.across ? edge.size : 0) + (legDown ? legDown.h : 0) + frame.chrome);
    area = { ...area, h: frame.bottom - area.y - (legDown ? legDown.h : 0) };
  }
  // La barra de color baja a su lugar: justo bajo el área del mapa.
  if (legDown && body[legDown.at]) {
    const dy = area.y + area.h + 10 - legDown.y0;
    body[legDown.at] = `<g transform="translate(0,${r1(dy)})">${body[legDown.at]}</g>`;
  }
  let box;
  if (tall) {
    const colMin = W < 480 ? 0.56 : 0.5;
    // Sin columna de rótulos, el mapa tiene todo el ancho y va al centro.
    const mapW = Math.min(spec.labels === false ? area.w : area.w * (1 - colMin), area.h / aspect);
    if (spec.labels === false) area = { ...area, x: area.x + (area.w - mapW) / 2, w: mapW + (area.w - mapW) / 2 };
    box = [area.x, area.y, area.x + mapW, area.y + area.h];
  } else box = [area.x, area.y, area.x + area.w - calloutW, area.y + area.h];
  // `edgeLabels`: una franja fuera de la tierra, del lado pedido.
  if (edge) {
    const k = { bottom: 3, top: 1, right: 2, left: 0 }[edge.side];
    box[k] += k < 2 ? edge.size : -edge.size;
  }
  // Puntos y marcadores en el borde: margen para el círculo y su etiqueta.
  // (Los puntos de un mapa de áreas —microestados, `points` de unos trazos— no piden margen.)
  const pts = m.features.some((f) => isPointGeom(f.geometry) && !f.properties?.dot);
  const inset = pts ? (spec.pointRadius ?? 5) + 18 : markers?.items.length ? markers.inset : 0;
  if (inset) box = [box[0] + inset * (tall ? 0 : 1), box[1] + inset + (pts ? 12 : 0), box[2] - inset, box[3] - Math.min(inset, 10)];
  // `fitPadding: "12px"`: el margen en píxeles, dentro de la caja del mapa.
  if (fitPad.px && fitFeats !== m.features) { const q = Math.min(fitPad.px, (box[2] - box[0]) / 2 - 1, (box[3] - box[1]) / 2 - 1); if (q > 0) box = [box[0] + q, box[1] + q, box[2] - q, box[3] - q]; }
  const proj = fit(fitFeats, m.raw, box, { align: tall ? 'left' : 'center' });
  const calloutX = calloutW ? proj.bounds.x + proj.bounds.w + 14 : 0;
  return { locale, m, vals, fmt, frame, area, gid, sizeKey, body, sc, proj, tall, H, dashedLabel, calloutX, rMax, layers, markers, views, edge, box };
}

// ── Rótulos en el borde (`edgeLabels`) ───────────────────────────────────
//
// Un riel de nombres a lo largo de un lado del mapa, fuera de la tierra: una
// marca a la altura de cada lugar y su nombre debajo (o al lado). Chile
// acostado lleva sus regiones bajo la tira, donde no tapan nada. Los nombres
// se reparten en el orden dado (el primero es el que más importa) y uno que
// choca con otro, o pasa de `max`, queda escrito pero oculto (display="none",
// clase pa-edge-off): el CSS de la página lo muestra al pasar el puntero.

const EDGE_SIDES = ['bottom', 'top', 'right', 'left'];
const EDGE_FS = 10.5;

/** `edgeLabels`: [{ at, label, key? }] o { data, at, label, key, side, max, ticks }. */
function edgeLabelList(spec, locale) {
  const v = spec.edgeLabels;
  if (v === undefined || v === null || v === false) return null;
  const o = Array.isArray(v) ? { data: v } : v;
  const bad = (msg, fix) => new PlotError(T(locale, `\`edgeLabels\` ${msg[0]}`, `\`edgeLabels\` ${msg[1]}`), fix);
  if (!o || typeof o !== 'object' || !Array.isArray(o.data)) throw bad(['es una lista [{ at, label }] o { data, side, max }.', 'is a list [{ at, label }] or { data, side, max }.'], 'edgeLabels: [{ at: "13", label: "Santiago" }]');
  const side = o.side ?? 'bottom';
  if (!EDGE_SIDES.includes(side)) throw bad([`side es "bottom", "top", "right" o "left": "${side}".`, `side is "bottom", "top", "right" or "left": "${side}".`], 'side: "bottom"');
  const atF = o.at ?? 'at', labelF = o.label ?? 'label', keyF = o.key ?? 'key';
  const items = o.data.filter((r) => r && typeof r === 'object').map((r) => ({ at: r[atF], label: r[labelF] === undefined || r[labelF] === null ? '' : String(r[labelF]), key: r[keyF] ?? (Array.isArray(r[atF]) ? null : r[atF]) }))
    .filter((it) => it.at !== undefined && it.at !== null);
  const max = o.max === undefined || o.max === null ? Infinity : Math.max(0, Math.floor(+o.max) || 0);
  const across = side === 'bottom' || side === 'top';
  // La franja: la marca (6 px) y una línea de texto; de lado, el nombre más largo.
  const size = across ? 22 : Math.min(160, 14 + Math.max(0, ...items.map((it) => measure(it.label, EDGE_FS))));
  return { items, side, across, max, ticks: o.ticks !== false, size };
}

function drawEdgeLabels(E, m, proj, box, area, theme, locale) {
  const out = [];
  const taken = [];
  let shown = 0;
  const pos = (at) => {
    if (Array.isArray(at) && at.length === 2 && at.every((x) => Number.isFinite(num(x)))) return proj([coord(at[0]), coord(at[1])]);
    const f = m.idx.get(normKey(at));
    return f ? anchorOf(f, proj) : null;
  };
  const lo = E.across ? area.x : area.y, hi = E.across ? area.x + area.w : area.y + area.h;
  for (const it of E.items) {
    const p = pos(it.at);
    if (!p) continue;
    const u = E.across ? p[0] : p[1];
    if (!(u >= lo - 0.5 && u <= hi + 0.5)) continue;
    const w = E.across ? measure(it.label, EDGE_FS) : EDGE_FS + 2;
    const a = Math.max(lo, Math.min(hi - w, u - w / 2));
    const free = it.label && shown < E.max && !taken.some(([p0, p1]) => a < p1 + 6 && a + w > p0 - 6);
    if (free) { taken.push([a, a + w]); shown++; }
    let tick, label;
    if (E.across) {
      const y0 = E.side === 'bottom' ? box[3] + 2 : box[1] - 2, d = E.side === 'bottom' ? 1 : -1;
      tick = el('line', { x1: r1(u), x2: r1(u), y1: r1(y0), y2: r1(y0 + 6 * d), stroke: theme.axis });
      const tx = Math.max(lo + w / 2, Math.min(hi - w / 2, u));
      label = it.label ? text(r1(tx), r1(E.side === 'bottom' ? y0 + 17 : y0 - 9), it.label, { textAnchor: 'middle', display: free ? null : 'none' }) : '';
    } else {
      const x0 = E.side === 'right' ? box[2] + 2 : box[0] - 2, d = E.side === 'right' ? 1 : -1;
      tick = el('line', { x1: r1(x0), x2: r1(x0 + 6 * d), y1: r1(u), y2: r1(u), stroke: theme.axis });
      label = it.label ? text(r1(x0 + 9 * d), r1(u + EDGE_FS * 0.36), it.label, { textAnchor: E.side === 'right' ? 'start' : 'end', display: free ? null : 'none' }) : '';
    }
    out.push(g({ class: free || !it.label ? 'pa-edge' : 'pa-edge pa-edge-off', 'data-key': it.key === null || it.key === undefined ? null : String(it.key) }, [E.ticks ? tick : '', label]));
  }
  return out.length ? g({ class: 'pa-edge-labels', fill: theme.muted, fontSize: EDGE_FS, 'pointer-events': 'none' }, out) : '';
}

/**
 * `fitPadding`: el margen alrededor de lo encuadrado con `fitTo`. Un número es
 * una fracción del largo de lo encuadrado, a cada lado (0.06 por omisión; 0 =
 * a ras); "12px", píxeles dentro de la caja del mapa.
 */
function fitPadding(spec, locale) {
  const v = spec.fitPadding;
  if (v === undefined || v === null) return { frac: 0.06, px: 0 };
  const m = typeof v === 'string' ? /^\s*(\d+(?:\.\d+)?)\s*px\s*$/i.exec(v) : null;
  if (m) return { frac: 0, px: +m[1] };
  const n = typeof v === 'number' ? v : NaN;
  if (!(Number.isFinite(n) && n >= 0 && n <= 1)) throw new PlotError(T(locale, `\`fitPadding\` es una fracción entre 0 y 1 (0.06) o píxeles ("12px"): "${v}".`, `\`fitPadding\` is a fraction from 0 to 1 (0.06) or pixels ("12px"): "${v}".`), 'fitPadding: 0.02');
  return { frac: n, px: 0 };
}

/**
 * Base de los ids internos (recorte, patrón sin dato, degradados): `idPrefix`
 * si viene; si no, un hash de lo que distingue un mapa de otro del mismo ancho
 * en la misma página —título, tipo, ancho, alto, encuadre, sprite, las vistas y
 * qué valor tiene cada región—. Nada de colores: las pieles dibujan el mismo
 * mapa con otros y tienen que dar el mismo id.
 */
function mapId(spec, kind, W, m, views) {
  const base = idBase(spec);
  if (base) return base + '-map';
  // Cada región por su código (no por cómo la nombran los datos: "CL" y "CHL" son el mismo mapa).
  const vals = [];
  for (const f of m.features) if (m.values.has(f)) vals.push(normKey(f.properties?.code ?? f.properties?.iso3 ?? nameOf(f, 'es')) + '=' + m.values.get(f));
  const sig = [spec.title, kind, W, spec.height, JSON.stringify(spec.fitTo ?? null), spec.sprite, m.turn, m.features.length, views ? views.map((V) => V.id + ':' + V.m.valueF + ':' + V.m.values.size).join(',') : '', vals.join(';'), ...(spec.only !== undefined && spec.only !== null ? [JSON.stringify(spec.only)] : [])].join('|');
  return 'pa-map-' + Math.abs(hash(sig)).toString(36);
}

/**
 * `fitTo: "mainland"`: la caja de lo que no está separado del resto por mar.
 * Las islas lejanas (Rapa Nui, Juan Fernández) y un reclamo antártico se
 * hallan por el salto que las separa, no por lista ni por su distancia al
 * centro (en un país largo, los extremos fallarían esa prueba): en cada eje,
 * el territorio de un extremo sale si su salto al siguiente supera 30 veces la
 * mediana de los saltos y el 6 % del largo, y su caja no toca la de ningún
 * otro (hay mar de por medio). Se repite hasta que nada sale. Un
 * territorio se ubica por su polígono más grande; de los que quedan, cuentan
 * los polígonos que no caen lejos de ese rango. Sale del encuadre, no del
 * dibujo. Null con menos de cinco territorios.
 */
export function mainlandBox(features) {
  const items = [];
  for (const f of features) {
    let big = null, bigA = -1;
    const polys = polygonsOf(f.geometry);
    const parts = polys.length ? polys.map((p) => p[0]) : rings(f.geometry);
    const boxes = parts.map((r) => boxOf([r]));
    for (const bx of boxes) { const ar = (bx[2] - bx[0]) * (bx[3] - bx[1]); if (ar > bigA) { bigA = ar; big = bx; } }
    if (big) items.push({ cen: [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2], big, boxes });
  }
  if (items.length < 5) return null;
  const mid = (arr) => { const a = [...arr].sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; };
  const cuts = [0, 0];
  const trim = (keep, axis) => {
    for (;;) {
      const order = [...keep].sort((a, b) => a.cen[axis] - b.cen[axis]);
      const gaps = order.slice(1).map((it, i) => it.cen[axis] - order[i].cen[axis]);
      if (gaps.length < 4) return order;
      const cut = Math.max(mid(gaps) * 30, (order[order.length - 1].cen[axis] - order[0].cen[axis]) * 0.06);
      cuts[axis] = cut;
      // Y con mar de por medio: su caja no toca la de ningún otro (una comuna
      // grande del borde salta lejos de su vecina, pero la toca).
      const lo = (it) => it.big[axis], hi = (it) => it.big[axis + 2];
      const out = new Set();
      if (gaps[0] > cut && hi(order[0]) < Math.min(...order.slice(1).map(lo))) out.add(order[0]);
      const last = order[order.length - 1];
      if (gaps[gaps.length - 1] > cut && lo(last) > Math.max(...order.slice(0, -1).map(hi))) out.add(last);
      if (!out.size) return order;
      keep = order.filter((it) => !out.has(it));
    }
  };
  const kept = trim(trim(items, 0), 1);
  const lo = [0, 1].map((ax) => Math.min(...kept.map((it) => it.cen[ax])) - cuts[ax]);
  const hi = [0, 1].map((ax) => Math.max(...kept.map((it) => it.cen[ax])) + cuts[ax]);
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const it of kept) for (const bx of it.boxes) {
    const cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
    if (cx < lo[0] || cx > hi[0] || cy < lo[1] || cy > hi[1]) continue;
    a = Math.min(a, bx[0]); b = Math.min(b, bx[1]); c = Math.max(c, bx[2]); d = Math.max(d, bx[3]);
  }
  return Number.isFinite(a) ? [a, b, c, d] : null;
}

// ── Geometría en un archivo aparte (`sprite`) ─────────────────────────────
//
// Un sitio con el mismo mapa en cientos de páginas no tiene por qué repetir
// sus contornos en cada una. mapSprite(spec) escribe un SVG con un <path id>
// por región, proyectado pero sin encuadre ni giro (el lado mayor mide 1000);
// el sitio lo publica una vez (/maps/chile.svg) y el navegador lo guarda. Con
// `sprite: "/maps/chile.svg"`, cada región del mapa es un <use> que apunta a
// su contorno, dentro de un grupo con la transformación que lo encuadra y lo
// gira: el mismo archivo sirve al mapa ancho, al de teléfono y a cada
// encuadre. Los colores, clases, tooltips y enlaces quedan en el <use>; los
// puntos (microestados) se siguen dibujando en la página.

const SPRITE_SIDE = 1000;
/** El id del grupo con todas las áreas del sprite (los de región empiezan con "g" + código). */
const SPRITE_ALL = 'all';

/** El id de una región en el sprite: su código (o ISO, id, nombre), sin tildes ni signos. */
export const spriteId = (f) => { const p = f.properties || {}; return 'g' + normKey(p.code ?? p.iso3 ?? p.iso_a3 ?? f.id ?? p.id ?? p.name ?? p.nameEn ?? ''); };

/** Las formas que van al sprite: todas las de `geo` (territorios opcionales incluidos), sin importar los datos. */
function spriteModel(spec) {
  return prepare({ ...spec, _sprite: true, data: [{ __k: '', __v: 0 }], key: '__k', value: '__v', territories: true, microstates: false, fitTo: undefined, only: undefined }, spec.locale || 'es');
}

/** Las formas del sprite y la escala que lleva lo proyectado a [0, 1000]. */
function spriteFrame(m) {
  const feats = m.features.filter((f) => !isPointGeom(f.geometry));
  const [a, b, c, d] = boxOfFeatures(feats, m.raw0);
  const s = SPRITE_SIDE / Math.max(c - a, d - b, 1e-12);
  const N = (pt) => { const [x, y] = m.raw0(pt); return [(x - a) * s, (y - b) * s]; };
  N.continuous = m.raw0.continuous;
  return { feats, a, b, s, N };
}

/** La transformación (matrix) que lleva el sprite a la pantalla de este mapa. */
function spriteMatrix(m, proj, F) {
  const rot = m.turn ? GIRO[m.turn] : (q) => q;
  const at = ([qx, qy]) => proj.post(rot([qx / F.s + F.a, qy / F.s + F.b]));
  const [e, f] = at([0, 0]), [x1, y1] = at([1, 0]), [x2, y2] = at([0, 1]);
  const r = (v) => +v.toFixed(6);
  return `matrix(${[x1 - e, y1 - f, x2 - e, y2 - f, e, f].map(r).join(' ')})`;
}

/** El href de un sprite: sólo rutas y http(s), sin fragmento. */
function spriteHref(spec, locale) {
  const h = String(spec.sprite ?? '').trim();
  if (!/^(https?:\/\/|\/(?!\/)|\.{1,2}\/)[^#"<>\s]*$/i.test(h)) throw new PlotError(T(locale, `\`sprite\` debe ser la ruta de un archivo (/maps/chile.svg), sin #: "${h}".`, `\`sprite\` must be a file path (/maps/chile.svg), without #: "${h}".`), 'sprite: "/maps/chile.svg"');
  return h;
}

/**
 * El archivo de contornos para `sprite`: un SVG con un <path id> por región.
 * Toma el mismo spec que el mapa (geo, projection, pathPrecision, simplify;
 * los datos no hacen falta).
 */
export function mapSprite(spec0) {
  const spec = resolve({ ...spec0, type: 'choropleth', views: undefined, sprite: undefined });
  const F = spriteFrame(spriteModel(spec));
  const seen = new Set();
  const compact = compactOf(spec);
  const out = [], lines = [];
  for (const f of F.feats) {
    const id = spriteId(f);
    if (seen.has(id)) throw new PlotError(T(spec.locale, `Dos regiones darían el mismo id en el sprite: "${id}".`, `Two regions would get the same id in the sprite: "${id}".`), T(spec.locale, 'Cada región necesita un código propio (code, iso3 o id).', 'Each region needs its own code (code, iso3 or id).'));
    seen.add(id);
    (isLineGeom(f.geometry) ? lines : out).push(el('path', { id, d: pathD(f.geometry, F.N, { compact }), 'vector-effect': 'non-scaling-stroke' }));
  }
  // Las áreas van dentro de un grupo con id: `spriteBase` lo dibuja entero con
  // un solo <use> (el fondo de un mapa donde casi nada tiene dato). Un <use> a
  // una región sigue encontrando su <path id> ahí dentro.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SPRITE_SIDE} ${SPRITE_SIDE}"><defs><g id="${SPRITE_ALL}">${out.join('')}</g>${lines.join('')}</defs></svg>`;
}

const rankText = (r, n, locale) => (isEn(locale) ? `#${r} of ${n}` : `${r}.º de ${n}`);

/** Las claves de `highlight`, o null si no nombra ninguna región (si no, todo quedaría atenuado). */
function spotKeys(v, features) {
  const keys = v === undefined || v === null ? [] : [].concat(v).map(normKey).filter(Boolean);
  return keys.length && features.some((f) => featureIndexHas(f, keys)) ? keys : null;
}

/** `highlightWidth`: el ancho del anillo de lo destacado, en píxeles (1,5 por omisión). */
function ringWidth(v, locale) {
  if (v === undefined || v === null) return 1.5;
  const n = +v;
  if (!(Number.isFinite(n) && n > 0)) throw new PlotError(T(locale, `\`highlightWidth\` es un ancho en píxeles mayor que 0: "${v}".`, `\`highlightWidth\` is a width in pixels above 0: "${v}".`), 'highlightWidth: 3');
  return n;
}

/** Capa del mapa con recorte: el navegador la escala y desplaza (zoom). */
function zoomLayer(B, children) {
  const { area, gid } = B;
  const box = [area.x, area.y, area.w, area.h].map((v) => Math.round(v * 10) / 10);
  return [
    el('clipPath', { id: `${gid}-clip` }, el('rect', { x: box[0], y: box[1] - 2, width: box[2], height: box[3] + 4 })),
    // Fondo transparente: la rueda, el arrastre y el pellizco funcionan también sobre el mar.
    g({ class: 'pa-zoom-clip', 'clip-path': `url(#${gid}-clip)` }, [el('rect', { x: box[0], y: box[1], width: box[2], height: box[3], fill: 'transparent' }), g({ class: 'pa-zoom', 'data-zoom': box.join(',') }, children)]),
  ];
}

export function choropleth(spec0, theme0) {
  // `views`: la primera vista es el dibujo de siempre; las otras viajan como clases y CSS.
  const views = spec0.views === undefined || spec0.views === null ? null : viewStates(spec0);
  const spec = views ? views[0].spec : spec0;
  const theme = views ? views[0].theme : theme0;
  const B = baseChart(spec, theme, 'choropleth', views);
  const { locale, m, fmt, frame, area, gid, body, sc, proj, tall, H, dashedLabel, calloutX, layers, markers } = B;
  const TT = tipper(spec, m.data, locale);
  const borderC = spec.borderColor ?? theme.surface, borderW = spec.borderWidth ?? 0.75;
  const ptR = spec.pointRadius ?? 5;
  const compact = compactOf(spec);
  const hl = spotKeys(spec.highlight, m.features);
  const isHl = (f) => hl && featureIndexHas(f, hl);
  // En la columna de rótulos, lo destacado va en tinta y lo demás se atenúa con su región.
  const spot = (keys, sp, f) => (keys && featureIndexHas(f, keys) ? { on: true } : { dim: !!keys && (sp.highlightMode ?? 'dim') === 'dim' });
  // `highlightMode`: "dim" (lo de siempre: el resto a la mitad) u "outline" (sólo el borde).
  const hlMode = spec.highlightMode ?? 'dim';
  if (hlMode !== 'dim' && hlMode !== 'outline') throw new PlotError(T(locale, `\`highlightMode\` es "dim" u "outline": "${hlMode}".`, `\`highlightMode\` is "dim" or "outline": "${hlMode}".`), 'highlightMode: "outline"');
  const ringOf = (sp, th) => ({ stroke: sp.highlightColor ?? th.accent ?? th.ink, width: ringWidth(sp.highlightWidth, locale) });
  const ring0 = ringOf(spec, theme);
  const N = m.values.size;
  // Hasta dónde llega el rótulo de un marcador: el borde, o la columna de nombres.
  const labelEnd = tall && spec.labels !== false ? proj.bounds.x + proj.bounds.w + 20 : frame.width;
  const regions = [], dashedRegions = [], outlines = [];
  const items = [];
  // `href: "campo"`: la región enlaza a la URL de su fila (sólo rutas y http(s)).
  const hrefOf = (f) => (spec.href ? (m.rowsOf.get(f) || [])[0]?.[spec.href] : undefined);
  if (views) for (const V of views) { V.TT = tipper(V.spec, V.m.data, locale); V.items = []; V.rules = new Map(); }
  // Una vista sin datos, como la primera y con su mismo fondo, no repinta regiones
  // (las vistas que sólo cambian `markers` o `links`): sin clases ni reglas. Si
  // todas son así y la tarjeta de una región es la misma en todas, la región
  // lleva sólo data-tip.
  if (views) for (const V of views.slice(1)) V.flat = !V.m.values.size && !m.values.size && (V.spec.missing ?? null) === (spec.missing ?? null) && V.theme.tint === theme.tint && V.theme.muted === theme.muted;
  const allFlat = !!views && views.slice(1).every((V) => V.flat);
  const valueLine = (V, fm, v) => (V?.label ? `${V.label}: ${fm(v)}` : fm(v));
  // `sprite`: los contornos viven en un archivo aparte; aquí, un <use> por región.
  const sprite = spec.sprite !== undefined && spec.sprite !== null && spec.sprite !== false ? { href: spriteHref(spec, locale) } : null;
  const spriteF = sprite ? spriteFrame(spriteModel(spec)) : null;
  if (sprite) sprite.matrix = spriteMatrix(m, proj, spriteF);
  // `spriteBase`: las áreas sin dato, sin tooltip y sin enlace no llevan un <use>
  // cada una: un solo <use> al grupo del archivo las dibuja todas, y las que
  // tienen algo propio van encima. Sólo si el mapa dibuja todas las áreas del
  // archivo (sin `only` ni territorios omitidos) y nada de lo que va encima deja
  // ver lo de abajo (atenuado de `highlight`, rayado de lo provisional).
  const fillP = spec.fillClasses !== false && !sprite && m.features.length > FILL_CLASSES_FROM ? fillPainter(gid) : null;
  // `merge: true`: las regiones que se pintan igual en todas las vistas y no
  // llevan nada propio (tooltip, enlace, atenuado, rayado) van juntas en un
  // solo <path> por pintura. Miles de manzanas pesan entonces lo que pesan sus
  // coordenadas; a cambio esas regiones no tienen elemento propio (`data-key`).
  const mergeOn = spec.merge === true && !sprite;
  const merged = new Map();
  const mergeable = (f, common) => mergeOn && !hrefOf(f) && (common.opacity ?? null) === null && !isHl(f)
    && Object.entries(common).every(([k, v]) => !(k === 'data-tip' || k.startsWith('data-vtip-')) || (v ?? '') === '')
    && !(views && views.some((V) => V.hl && featureIndexHas(f, V.hl)));
  let baseOn = false, baseFill = null, baseN = 0;
  // Con vistas, una región sin dato en todas (clases pv<i>-n) que esas vistas
  // pintan igual que la base también cabe en el fondo de una pieza.
  const viewsFold = (cl, fill) => cl.split(' ').slice(1).every((k) => {
    const mv = /^pv(\d+)-n$/.exec(k);
    return mv && views[+mv[1]] && views[+mv[1]].rules.get(k) === `fill:${fill}!important`;
  });
  if (sprite && spec.spriteBase) {
    const isArea = (f) => !isPointGeom(f.geometry) && !isLineGeom(f.geometry);
    const mine = new Set(m.features.filter(isArea).map(spriteId));
    const theirs = spriteF.feats.filter(isArea);
    baseOn = theirs.length > 0 && theirs.length === mine.size && theirs.every((f) => mine.has(spriteId(f))) && !(hl && hlMode === 'dim') && !m.dashed.size;
  }
  const viaSprite = (f) => sprite && !isPointGeom(f.geometry);
  const shape = (f, attrs) => (viaSprite(f) ? el('use', { ...attrs, d: undefined, href: `${sprite.href}#${spriteId(f)}` }) : el('path', attrs));
  const spriteRegions = [], spriteDashed = [], spriteOutlines = [];
  for (const f of m.features) {
    const v = m.values.get(f);
    const has = v !== undefined;
    const base = has ? sc.color(v) : null;
    const isDashed = m.dashed.has(f);
    const name = nameOf(f, locale);
    const tipTxt = (has ? `${name}\n${valueLine(views?.[0], fmt, v)}${m.categorical ? '' : ' · ' + rankText(m.rank.get(f), N, locale)}` : `${name}\n${T(locale, 'Sin dato', 'No data')}`) + (isDashed ? `\n${dashedLabel}` : '');
    const d = viaSprite(f) ? undefined : pathD(f.geometry, proj, { r: f.properties?.dot && f.properties.r ? f.properties.r : ptR, compact });
    const isLine = isLineGeom(f.geometry);
    // `missing: "context"`: lo que no tiene dato es fondo, sin tooltip.
    const quiet = !has && spec.missing === 'context';
    // El borde, su ancho y la unión van en el grupo (.pa-regions); cada región lleva lo que la distingue.
    const common = { class: 'pa-m', d, opacity: hl && hlMode === 'dim' && !isHl(f) ? 0.5 : null, 'data-tip': quiet ? undefined : TT(m.rowsOf.get(f) || [], ...tipTxt.split('\n')), 'data-key': spec.regionKeys === false ? undefined : regionKey(m, f, locale) };
    if (views) {
      // Las demás vistas: una clase por vista (su clase de color) y su tooltip en data-vtip-<id>.
      const cls = [];
      const vtips = {};
      const shape = isDashed ? 'd' : isLine ? 's' : '';
      views.forEach((V, i) => {
        const vv = V.m.values.get(f), hv = vv !== undefined && !!V.sc;
        const bv = hv ? V.sc.color(vv) : null;
        const miss = V.spec.missing === 'plain' || V.spec.missing === 'context' ? V.theme.tint : `url(#${gid}-nd)`;
        if (!i) return;
        const txt = (hv ? `${name}\n${valueLine(V, V.fmt, vv)}${V.m.categorical ? '' : ' · ' + rankText(V.m.rank.get(f), V.m.values.size, locale)}` : `${name}\n${T(locale, 'Sin dato', 'No data')}`) + (isDashed ? `\n${dashedLabel}` : '');
        const c = centroidOf(f);
        V.items.push({ f, name, v: vv, cx: c.x, cy: c.y, area: c.area, label: hv ? V.fmt(vv) : '—', color: hv ? bv : V.theme.tint, fill: hv ? bv : miss, stroke: null, dashedShape: isDashed, missing: !hv, tip: txt, ...spot(V.hl, V.spec, f) });
        const quietI = !hv && V.spec.missing === 'context';
        vtips[`data-vtip-${V.id}`] = quietI ? '' : V.TT(V.m.rowsOf.get(f) || [], ...txt.split('\n')) ?? '';
        if (V.flat) return;
        const k = `pv${i}-${hv ? classIndex(V, vv) : 'n'}${shape}`;
        cls.push(k);
        if (!V.rules.has(k)) {
          let decl;
          if (shape === 's') decl = { stroke: hv ? bv : V.theme.muted };
          else if (shape === 'd') { const a = hv ? dashedAttrs(H, bv, { width: 1.2 }) : null; decl = a ? { fill: a.fill, stroke: a.stroke } : { fill: miss, stroke: V.theme.muted }; }
          else decl = { fill: hv ? bv : miss };
          V.rules.set(k, Object.entries(decl).map(([p, c2]) => `${p}:${c2}!important`).join(';'));
        }
      });
      // Sin tooltip en ninguna vista, la marca no lleva data-vtip-*: vacíos en
      // todas dicen lo mismo que ausentes (activeTip, setView) y eran ~20 bytes
      // por vista en cada región.
      // Una vista cuyo tooltip es el mismo de data-tip no lo repite: activeTip
      // y setView vuelven a data-tip cuando falta data-vtip-<id> (vacío sí
      // dice «sin tooltip en esta vista»). Sin tooltip en ninguna vista, nada.
      const t0 = common['data-tip'] ?? '';
      for (const [k, t] of Object.entries(vtips)) if (t !== t0) common[k] = t;
      if (cls.length) common.class += ' ' + cls.join(' ');
    }
    const wrap = (x) => linkWrap(hrefOf(f), x);
    const R = viaSprite(f) ? spriteRegions : regions, RD = viaSprite(f) ? spriteDashed : dashedRegions;
    let fill = has ? base : spec.missing === 'plain' || spec.missing === 'context' ? theme.tint : `url(#${gid}-nd)`;
    let stroke = null;
    if (isDashed && has) {
      // Rayado del color de su clase + borde discontinuo: se lee igual en la escala.
      const a = dashedAttrs(H, base, { width: 1.2 });
      fill = a.fill; stroke = a.stroke;
      RD.push(wrap(shape(f, { ...common, ...a })));
    } else if (isDashed) {
      stroke = theme.muted;
      RD.push(wrap(shape(f, { ...common, fill, stroke, strokeWidth: 1.1, strokeDasharray: DASH.outline, 'data-dashed': '1' })));
    } else if (isLine) R.push(wrap(shape(f, { ...common, fill: 'none', stroke: has ? base : theme.muted, strokeWidth: spec.lineWidth ?? 2.5, strokeLinecap: 'round', 'data-color': has ? base : fill })));
    else if (isPointGeom(f.geometry)) R.push(wrap(shape(f, { ...common, fill, stroke: theme.surface, strokeWidth: 1.2 })));
    else if (baseOn && !has && !hrefOf(f) && (common['data-tip'] ?? '') === '' && (common.class === 'pa-m' || (views && viewsFold(common.class, fill))) && !Object.keys(common).some((k) => k.startsWith('data-vtip-')) && (baseFill === null || baseFill === fill)) { baseFill = fill; baseN++; }
    else {
      const fc = fillP && !viaSprite(f) ? fillP.cls(fill) : null;
      if (d && mergeable(f, common)) {
        // La misma clase de cada vista y el mismo relleno: un solo trazo.
        const cls = common.class.replace(/^pa-m\b/, 'pa-merged') + (fc ? ' ' + fc : '');
        const k = cls + '|' + (fc ? '' : fill);
        if (!merged.has(k)) merged.set(k, { class: cls, fill: fc ? undefined : fill, d: [] });
        merged.get(k).d.push(d);
      } else R.push(wrap(shape(f, fc ? { ...common, class: `${common.class} ${fc}` } : { ...common, fill })));
    }
    // El anillo de lo destacado: color, ancho y demás en su grupo (.pa-outlines).
    const ring = () => shape(f, { d });
    if (isHl(f)) (viaSprite(f) ? spriteOutlines : outlines).push(ring());
    if (views) views.forEach((V) => { if (V.hl && featureIndexHas(f, V.hl)) (viaSprite(f) ? V.spriteOutlines ??= [] : V.outlines).push(ring()); });
    const c = centroidOf(f);
    items.push({ f, name, v, cx: c.x, cy: c.y, area: c.area, label: has ? fmt(v) : '—', color: has ? base : theme.tint, fill, stroke, dashedShape: isDashed, missing: !has, tip: tipTxt, ...spot(views ? views[0].hl : hl, spec, f) });
  }
  function centroidOf(f) {
    if (!centroidOf.memo) centroidOf.memo = new Map();
    if (!centroidOf.memo.has(f)) centroidOf.memo.set(f, centroid(f.geometry, proj));
    return centroidOf.memo.get(f);
  }
  // Con sprite, los <use> van en un grupo con la transformación que encuadra y gira el archivo.
  const viaT = (list) => (list.length ? g({ transform: sprite.matrix }, list) : '');
  // Los trazos unidos van debajo de las regiones que conservan su elemento.
  if (merged.size) regions.unshift(...[...merged.values()].map((M) => el('path', { class: M.class, d: M.d.join(''), fill: M.fill })));
  if (baseN) spriteRegions.unshift(el('use', { class: 'pa-base', fill: baseFill, href: `${sprite.href}#${SPRITE_ALL}` }));
  if (sprite) { regions.unshift(viaT(spriteRegions)); dashedRegions.unshift(viaT(spriteDashed)); outlines.unshift(viaT(spriteOutlines)); }
  const shared = { stroke: borderC, strokeWidth: borderW, strokeLinejoin: 'round' };
  const ringG = (R0) => ({ fill: 'none', stroke: R0.stroke, strokeWidth: R0.width, strokeLinejoin: 'round', 'pointer-events': 'none' });
  const layer = [...layers.filter((L) => L.below).map((L) => drawLayer(L, proj, theme, locale)), g(fillP && fillP.used() ? { class: `pa-regions pa-fc ${fillP.scope}`, 'data-fills': fillP.fills(), ...shared } : { class: 'pa-regions', ...shared }, regions), dashedRegions.some(Boolean) ? g({ class: 'pa-regions pa-dashed', ...shared }, dashedRegions) : '', g({ class: 'pa-outlines', ...(outlines.some(Boolean) ? ringG(ring0) : {}) }, outlines), insetFrames(m.features, proj, theme),
    ...layers.filter((L) => !L.below).map((L) => drawLayer(L, proj, theme, locale))];
  if (views) views.forEach((V, i) => { const o = [...(V.spriteOutlines ? [viaT(V.spriteOutlines)] : []), ...V.outlines]; if (o.length) layer.push(g({ class: `pa-outlines pv${i}`, ...ringG(ringOf(V.spec, V.theme)) }, o)); });
  // Líneas: comunes a todas las vistas, o una tanda por vista si alguna trae las suyas.
  // Los puntos (marcadores, extremos de líneas) comparten una clase por color en todo el mapa.
  const paint = dotPainter(gid);
  const links = linkList(views && views.some((V) => V.hasLinks) ? { ...spec, links: views[0].hasLinks ? views[0].links : spec.links } : spec, m, theme, locale);
  if (views && views.some((V) => V.hasLinks)) {
    views.forEach((V, i) => {
      const Li = i ? linkList({ ...V.spec, links: V.hasLinks ? V.links : spec.links }, m, V.theme, locale) : links;
      if (Li && Li.items.length) layer.push(g({ class: `pv${i}` }, drawLinks(Li, proj, V.theme, V.fmt, locale, paint)));
    });
  } else if (links) layer.push(drawLinks(links, proj, theme, fmt, locale, paint));
  const placed = [];
  // Marcadores: comunes a todas las vistas, o una tanda por vista si alguna trae los suyos
  // (`views[].markers`; `markers: false` en una vista la deja sin puntos).
  if (views && views.some((V) => V.hasMarkers)) {
    views.forEach((V, i) => {
      const Mi = i ? markerList(V.spec, V.theme, locale) : markers;
      V.placed = [...placed];
      if (Mi && Mi.items.length) layer.push(g({ class: `pv${i}` }, drawMarkers(Mi, proj, V.theme, V.fmt, V.placed, paint, labelEnd)));
    });
  } else if (markers) layer.push(...drawMarkers(markers, proj, theme, fmt, placed, paint, labelEnd));
  const after = [];
  /** Rótulos de una vista: columna (mapas altos), siglas o etiquetas sobre el mapa. */
  const labelParts = (its, mv, sp, fm, th, boxes) => {
    const inLayer = [], outside = [];
    if (tall && sp.labels !== false) {
      const x = proj.bounds.x + proj.bounds.w + 26;
      const maxV = Math.max(...[...mv.values.values()].map(Math.abs));
      outside.push(...labelColumn(its, x, area.y, area.y + area.h, area.x + area.w - x, th, fm, { bars: sp.bars !== false && !mv.categorical, maxV }));
    } else if (sp.labels !== false && m.features.some((f) => f.properties?.abbr) && !Array.isArray(sp.labels) && typeof sp.labels !== 'number') {
      const [lab, ...rest] = abbrLabels(its, proj, th, { calloutX, showValues: sp.values !== false, top: area.y, bottom: area.y + area.h });
      inLayer.push(lab);
      outside.push(...rest);
    } else {
      const chosen = new Set(chooseLabeled(mv, sp, locale, m.features.length <= 30 ? m.features.length : 0));
      const ordered = its.filter((it) => chosen.has(it.f) && !it.missing).sort((a, b) => b.area - a.area)
        .map((it) => (isPointGeom(it.f.geometry) ? { ...it, cy: it.cy - ptR - 12 } : { ...it, onFill: true }));
      inLayer.push(g({ class: 'pa-zoom-hide' }, mapLabels(ordered, th, proj, boxes, area)));
    }
    return { inLayer, outside };
  };
  if (!views) {
    const L = labelParts(items, m, spec, fmt, theme, placed);
    layer.push(...L.inLayer);
    after.push(...L.outside);
  } else {
    views.forEach((V, i) => {
      const its = i ? V.items : items;
      const L = labelParts(its, V.m, V.spec, V.fmt, V.theme, [...(V.placed || placed)]);
      layer.push(g({ class: `pv${i}` }, L.inLayer));
      if (L.outside.length) after.push(g({ class: `pv${i}` }, L.outside));
    });
  }
  if (B.edge) after.push(drawEdgeLabels(B.edge, m, proj, B.box, area, theme, locale));
  body.push(...(tall ? layer : zoomLayer(B, layer)), ...after);
  let desc = describeMap(m, fmt, locale, say(locale, ['Mapa coroplético', 'Choropleth map', 'Mapa coroplético', 'Carte choroplèthe', 'Choroplethenkarte'])) + describeExtras(markers, layers, locale, links);
  if (!views) return frame.finish(body, { desc, type: 'choropleth', defs: noDataPattern(`${gid}-nd`, theme) + H.defs(), css: paint.css() + (fillP ? fillP.css() : '') });
  const names = views.map((V) => V.label ?? V.id);
  desc += T(locale, ` ${views.length} vistas: ${names.join(', ')}.`, ` ${views.length} views: ${names.join(', ')}.`);
  // El alcance de las reglas: una clase propia de este mapa (dos mapas con vistas en la misma página no se pisan).
  const scope = chartId(spec0, 'v');
  const sel = viewSelectorOf(spec0, locale);
  // Sin `viewSelector`, la vista la dice `data-view` en la raíz; con él, un
  // ancestro (un radio :checked, una clase): la primera se ve si ninguno calza.
  const css = paint.css() + (fillP ? fillP.css() : '') + viewCSS(scope, views.map((V) => V.id), sel, views.map((V) => V.rules));
  return frame.finish(body, { desc, type: 'choropleth', defs: noDataPattern(`${gid}-nd`, theme) + H.defs(), css, root: { class: `pa-views ${scope}`, 'data-view': views[0].id, 'data-views': views.map((V) => V.id).join(' ') } });
}

// ── Vistas (`views`) ───────────────────────────────────────────────────────
//
// Un mapa, varias lecturas (indicadores, años): la geometría se dibuja una vez
// y cada vista llega como datos. La primera vista es el dibujo de siempre, con
// sus colores en los atributos; cada región lleva además una clase por vista
// (`pv2-3`: vista 2, clase de color 3) y su tooltip (`data-vtip-<id>`). Un
// <style> dentro del SVG pinta la vista que diga `data-view` en la raíz y
// esconde las leyendas, rótulos y líneas de las otras. Cambiar de vista es
// cambiar un atributo: no hay código de la biblioteca en el navegador.

// Lo que una vista no puede cambiar: las formas, el encuadre y el marco son de todas.
const VIEW_FIXED = ['type', 'sprite', 'spriteBase', 'geo', 'geoObject', 'key', 'region', 'featureKey', 'nameKey', 'width', 'height', 'projection', 'rotate', 'orientation', 'flipY', 'fitTo', 'views', 'skins', 'facet', 'col', 'layers', 'time', 'only', 'padding', 'title', 'subtitle', 'source', 'dashed', 'href', 'microstates', 'pathPrecision', 'simplify', 'pointRadius', 'antarctica', 'territories', 'viewSelector', 'highlightMode', 'fitPadding', 'idPrefix', 'ariaLabel', 'merge'];

/** `views` → [{ id, label, spec, theme, hl, links, hasLinks }]; la vista 0 sin su highlight/links (van aparte). */
export function viewStates(spec) {
  const locale = spec.locale || 'es';
  const EX = 'views: [{ id: "poblacion", label: "Población", value: "poblacion" }, { id: "inmigrantes", value: "pct_inmigrantes" }]';
  return checkViews(spec.views, VIEW_FIXED, locale, EX, ['las vistas comparten las formas, el encuadre y el marco', 'views share the shapes, the framing and the frame']).map(({ id, label, patch: p }) => {
    const { highlight, links, ...patch } = p;
    const raw = { ...spec, views: undefined, ...patch };
    // Un punto medio que se calculó con los datos de la base no vale para otra medida.
    if (spec._autoMid && !('midpoint' in patch) && !('diverging' in patch)) { delete raw.midpoint; delete raw.diverging; delete raw._autoMid; }
    const si = resolve(raw);
    return { id, label, spec: si, theme: themeFor(si), hl: highlight === undefined ? null : [].concat(highlight).map(normKey), hasLinks: 'links' in p, links, hasMarkers: 'markers' in p, outlines: [] };
  });
}

// `viewSelectorOf` vive en ../viewcss.js (lo comparte la pirámide); se sigue exportando desde aquí.
export { viewSelectorOf };

/** Valores de una vista sobre las formas de la base (misma lista, mismo orden). */
function viewModel(V, own, m, locale) {
  let mv = own;
  if (!mv) {
    const mi = prepare(V.spec, locale);
    if (mi.features.length !== m.features.length) throw new PlotError(T(locale, `La vista "${V.id}" deja ${mi.features.length} formas y la primera ${m.features.length}.`, `View "${V.id}" keeps ${mi.features.length} shapes and the first one ${m.features.length}.`), T(locale, 'Las vistas comparten las formas: no cambies lo que decide cuáles se dibujan.', 'Views share the shapes: do not change what decides which are drawn.'));
    const at = new Map(mi.features.map((f, i) => [f, m.features[i]]));
    const remap = (mp) => new Map([...mp].map(([f, x]) => [at.get(f), x]));
    mv = { ...mi, features: m.features, values: remap(mi.values), rank: remap(mi.rank), ranked: mi.ranked.map(([f, x]) => [at.get(f), x]), rowsOf: remap(mi.rowsOf), keyOf: remap(mi.keyOf), idx: m.idx, dashed: m.dashed };
  }
  return { m: mv, ...valueFormat(mv, V.spec, locale) };
}

/** La clase de color de un valor en una vista: su clase, su categoría o (continua) su lugar entre los distintos. */
function classIndex(V, v) {
  const sc = V.sc;
  if (sc.mode === 'classes') return sc.cls(v);
  if (sc.mode === 'categories') { const k = sc.cats.indexOf(String(v)); return k < 0 ? 'o' : k; }
  if (!V.distinct) V.distinct = [...new Set(V.vals)].sort((a, b) => a - b);
  return V.distinct.indexOf(v);
}

/** El valor del círculo más grande: el mayor de todos los paneles si el mapa es uno de una grilla. */
const maxOf = (spec, vals) => Math.max(0, ...(spec._vDomain ?? vals).map(Math.abs)) || 1;
/** Valores redondos de la leyenda de tamaños, de menor a mayor. */
const sizeSteps = (maxV) => [...new Set([maxV / 16, maxV / 4, maxV].map(niceDown))];
/** Un valor negativo: el círculo vacío, con el color en el borde (el área dice cuánto, no el signo). */
const hollow = (color, theme) => ({ fill: theme.surface, fillOpacity: 0.7, stroke: color, strokeWidth: 1.75 });

/** Mapa de símbolos: círculos de área proporcional en el centroide. */
export function symbolMap(spec, theme) {
  if (spec.views !== undefined && spec.views !== null) throw new PlotError(T(spec.locale, '`views` es para mapas coropléticos: un círculo cambia de tamaño, no sólo de color.', '`views` is for choropleth maps: a circle changes size, not just color.'), T(spec.locale, 'Usa type: "choropleth", o un mapa de símbolos por vista.', 'Use type: "choropleth", or one symbol map per view.'));
  const B = baseChart(spec, theme, 'symbol');
  const { locale, m, fmt, frame, area, body, proj, tall, gid, H, dashedLabel, rMax, layers, markers, sizeKey } = B;
  const TT = tipper(spec, m.data, locale);
  const N = m.values.size;
  const maxV = maxOf(spec, B.vals);
  // `highlight`: lo destacado en el acento (que llega en `colors`), lo demás atenuado.
  const want = spec.highlight === undefined || spec.highlight === null ? [] : [].concat(spec.highlight);
  const isHl = (f) => featureIndexHas(f, want.map(normKey));
  const hl = want.length > 0 && m.features.some((f) => m.values.has(f) && isHl(f));
  const spot = new Set(want.map(String));
  const color = (spec.colors && Object.entries(spec.colors).find(([k]) => !spot.has(k))?.[1]) || theme.categorical[0];
  const colorOf = (f) => (!hl ? color : isHl(f) ? (want.length === 1 && spec.colors?.[String(want[0])]) || color : theme.muted);
  const layer = [...layers.filter((L) => L.below).map((L) => drawLayer(L, proj, theme, locale)), g({ class: 'pa-regions pa-base', fill: theme.tint, stroke: spec.borderColor ?? theme.surface, strokeWidth: spec.borderWidth ?? 0.75, strokeLinejoin: 'round' }, m.features.map((f) => el('path', { d: pathD(f.geometry, proj, { r: 2.5, compact: compactOf(spec) }), ...(isLineGeom(f.geometry) ? { fill: 'none', stroke: theme.axis, strokeWidth: 1.5 } : {}), 'data-key': regionKey(m, f, locale) }))), insetFrames(m.features, proj, theme),
    ...layers.filter((L) => !L.below).map((L) => drawLayer(L, proj, theme, locale))];
  const items = m.features.map((f) => {
    const c = centroid(f.geometry, proj);
    const v = m.values.get(f);
    const name = nameOf(f, locale);
    const isDashed = m.dashed.has(f);
    const at = f.properties?.labelAt ? proj(f.properties.labelAt) : [c.x, c.y];
    return { f, name, v, cx: at[0], cy: at[1], area: c.area, r: v === undefined ? 0 : Math.sqrt(Math.abs(v) / maxV) * rMax, label: v === undefined ? '—' : fmt(v), color: colorOf(f), barColor: colorOf(f), missing: v === undefined, dashedShape: isDashed, ...(!hl ? {} : isHl(f) ? { on: true } : { dim: true }),
      tip: (v === undefined ? `${name}\n${T(locale, 'Sin dato', 'No data')}` : `${name}\n${fmt(v)} · ${rankText(m.rank.get(f), N, locale)}`) + (isDashed ? `\n${dashedLabel}` : '') };
  });
  const circles = items.filter((it) => !it.missing).sort((a, b) => !!a.on - !!b.on || b.r - a.r)
    .map((it) => el('circle', { class: 'pa-m', cx: it.cx, cy: it.cy, r: Math.max(it.on ? 4 : 1.5, it.r), 'data-tip': TT(m.rowsOf.get(it.f) || [], ...it.tip.split('\n')), 'data-color': it.color, 'data-key': regionKey(m, it.f, locale),
      ...(it.dashedShape ? { ...dashedAttrs(H, it.color, { width: 1.3 }) } : it.v < 0 ? { ...hollow(it.color, theme), ...(it.dim ? { strokeOpacity: 0.45 } : {}) } : { fill: it.color, fillOpacity: it.dim ? 0.45 : theme.mode === 'dark' ? 0.9 : 0.75, stroke: theme.surface, strokeWidth: 1.5 }) }));
  const links = linkList(spec, m, theme, locale);
  const paint = dotPainter(gid);
  if (links) layer.push(drawLinks(links, proj, theme, fmt, locale, paint));
  layer.push(g({ class: 'pa-symbols' }, circles));
  if (markers) layer.push(...drawMarkers(markers, proj, theme, fmt, [], paint, tall && spec.labels !== false ? proj.bounds.x + proj.bounds.w + 20 : frame.width));
  // Leyenda de tamaños (tres círculos anidados) en la esquina libre.
  const sizes = sizeSteps(maxV).reverse().map((v) => ({ v, r: Math.sqrt(v / maxV) * rMax }));
  const lx = tall ? proj.bounds.x + proj.bounds.w + 26 : area.x + 4, ly = area.y + area.h - 4;
  const leg = sizes.map((s) => [
    el('circle', { cx: lx + rMax, cy: ly - s.r, r: s.r, fill: 'none', stroke: theme.muted, strokeWidth: 0.75 }),
    el('line', { x1: lx + rMax, x2: lx + rMax * 2 + 8, y1: ly - 2 * s.r, y2: ly - 2 * s.r, stroke: theme.muted, strokeWidth: 0.5 }),
    text(lx + rMax * 2 + 11, ly - 2 * s.r + 3.5, fmt(s.v), { fill: theme.muted, fontSize: 10.5 }),
  ]);
  if (tall && spec.labels !== false) {
    const x = proj.bounds.x + proj.bounds.w + 26;
    const legH = sizeKey ? rMax * 2 + 38 : 0;
    body.push(...layer, ...labelColumn(items, x, area.y, area.y + area.h - legH, area.x + area.w - x, theme, fmt, { bars: spec.bars !== false, maxV }));
  } else {
    const chosen = new Set(chooseLabeled(m, spec, locale, Math.min(5, m.values.size)));
    // Un rótulo no tapa otro círculo que se vea (el cuadro inscrito: las esquinas quedan libres).
    const taken = items.filter((it) => it.r > 3).map((it) => { const q = it.r * 0.75; return [it.cx - q, it.cy - q, it.cx + q, it.cy + q]; });
    layer.push(g({ class: 'pa-zoom-hide' }, mapLabels(items.filter((it) => chosen.has(it.f) && !it.missing).sort((a, b) => !!b.on - !!a.on || Math.abs(b.v) - Math.abs(a.v)), theme, proj, taken, area)));
    body.push(...zoomLayer(B, layer));
  }
  if (tall && sizeKey && B.vals.length) body.push(g({ class: 'pa-legend pa-size-legend' }, [text(lx, ly - 2 * rMax - 9, truncate(spec.legendTitle ?? humanize(m.valueF), area.x + area.w - lx, 12, 500), { fill: theme.lede, fontSize: 12, fontWeight: 500 }), ...leg]));
  if (B.edge) body.push(drawEdgeLabels(B.edge, m, proj, B.box, area, theme, locale));
  const desc = describeMap(m, fmt, locale, say(locale, ['Mapa de símbolos', 'Proportional symbol map', 'Mapa de símbolos', 'Carte à symboles', 'Symbolkarte'])) + describeExtras(markers, layers, locale, links);
  return frame.finish(body, { desc, type: 'symbolmap', defs: H.defs(), css: paint.css() });
}

function describeExtras(markers, layers, locale, links) {
  let s = '';
  const by = (label) => (label ? ` (${label})` : '');
  if (links?.items.length) s += say(locale, [' {0 línea|líneas}{1}.', ' {0 line|lines}{1}.', ' {0 linha|linhas}{1}.', ' {0 ligne|lignes}{1}.', ' {0 Linie|Linien}{1}.'], links.items.length, by(links.label));
  if (links?.unmatched.length) s += say(locale, [' Líneas con un extremo desconocido: {0}.', ' Lines with an unknown end: {0}.', ' Linhas com um extremo desconhecido: {0}.', ' Lignes à extrémité inconnue : {0}.', ' Linien mit unbekanntem Ende: {0}.'], listText(links.unmatched, 6, locale));
  if (markers?.items.length) s += say(locale, [' {0 marcador|marcadores}{1}.', ' {0 marker|markers}{1}.', ' {0 marcador|marcadores}{1}.', ' {0 repère|repères}{1}.', ' {0 Markierung|Markierungen}{1}.'], markers.items.length, by(markers.legend));
  const named = layers.filter((L) => L.label).map((L) => L.label);
  if (named.length) s += say(locale, [' Capas: {0}.', ' Layers: {0}.', ' Camadas: {0}.', ' Couches : {0}.', ' Ebenen: {0}.'], named.join(', '));
  return s;
}

function describeMap(m, fmt, locale, what) {
  const lost = m.unmatched.length ? say(locale, [' Sin coincidencia: {0}.', ' Unmatched: {0}.', ' Sem correspondência: {0}.', ' Sans correspondance : {0}.', ' Ohne Zuordnung: {0}.'], listText(m.unmatched, 8, locale)) : '';
  if (!m.categorical && !m.ranked.length) return `${what}.${lost}`;
  const head = say(locale, ['{0} de {1} en {2 territorio|territorios}', '{0} of {1} across {2 area|areas}', '{0} de {1} em {2 território|territórios}', '{0} : {1}, {2 territoire|territoires}', '{0}: {1}, {2 Gebiet|Gebiete}'], what, fieldName(null, m.valueF, locale), m.values.size);
  if (m.categorical) {
    const cnt = new Map();
    for (const v of m.values.values()) cnt.set(v, (cnt.get(v) || 0) + 1);
    return `${head}: ${listText(m.categories.map((c) => `${c} (${cnt.get(c)})`), 10, locale)}.` + lost;
  }
  return `${head}.` + extremesText(m.ranked.map(([f, v]) => [nameOf(f, locale), v]), fmt, locale) + lost;
}
