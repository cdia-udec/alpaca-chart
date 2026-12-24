// Registro de geometrías. El núcleo no trae mapas pesados: se registran al
// importar 'alpaca-chart/geo/chile', 'alpaca-chart/geo/usa' o 'alpaca-chart/geo/world', o se pasa un
// GeoJSON propio en spec.geo.
//
// `geo` acepta, además de un nombre registrado:
//   · un GeoJSON FeatureCollection, un Feature, un arreglo de Features o una geometría suelta
//   · un TopoJSON (Topology); `geoObject` elige el objeto (por defecto, el primero)
//   · en el navegador, una URL (render() la descarga; ver runtime.js)
import { PlotError } from '../data.js';
import { esEn as T } from '../i18n.js';
import { isPathsGeo, pathsToFeatures } from './paths.js';

const REG = new Map();

export function registerGeo(name, geo, aliases = []) {
  const fc = toFeatureCollection(geo);
  for (const n of [name, ...aliases]) REG.set(String(n).toLowerCase(), fc);
  return fc;
}

/** ¿Parece una URL o una ruta a un archivo .json / .geojson / .topojson? */
export const isGeoUrl = (s) => typeof s === 'string' && (/^(https?:)?\/\//i.test(s) || /^(\.{0,2}\/|data:)/.test(s) || /\.(geo|topo)?json(\?.*)?$/i.test(s));

export function getGeo(geo, objectName, locale = 'es') {
  if (geo && typeof geo === 'object') return toFeatureCollection(geo, objectName, locale);
  if (isGeoUrl(geo)) {
    throw new PlotError(
      T(locale, `"${geo}" es una URL o un archivo: plot() es sincrónico y no descarga nada.`, `"${geo}" is a URL or a file: plot() is synchronous and downloads nothing.`),
      T(locale, "En Node, lee el archivo y pásalo como objeto: geo: JSON.parse(fs.readFileSync('mapa.geojson', 'utf8')). En el navegador, render(el, spec) sí acepta la URL.", "In Node, read the file and pass it as an object: geo: JSON.parse(fs.readFileSync('map.geojson', 'utf8')). In the browser, render(el, spec) does accept the URL.")
    );
  }
  const fc = REG.get(String(geo || '').toLowerCase());
  if (!fc) {
    const known = [...new Set(REG.keys())];
    throw new PlotError(
      T(locale, `No hay una geometría registrada con el nombre "${geo}".`, `No geometry is registered under the name "${geo}".`),
      known.length ? T(locale, `Disponibles: ${known.join(', ')}. O pasa un GeoJSON o TopoJSON en \`geo\`.`, `Available: ${known.join(', ')}. Or pass a GeoJSON or TopoJSON in \`geo\`.`)
        : T(locale, "Importa 'alpaca-chart/geo/chile', 'alpaca-chart/geo/usa' o 'alpaca-chart/geo/world', o pasa un GeoJSON en `geo`.", "Import 'alpaca-chart/geo/chile', 'alpaca-chart/geo/usa' or 'alpaca-chart/geo/world', or pass a GeoJSON in `geo`.")
    );
  }
  return fc;
}

export const registeredGeo = () => [...new Set(REG.keys())];

const GEOMS = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection']);
const cache = new WeakMap();

/** Cualquier forma de GeoJSON / TopoJSON → FeatureCollection. */
export function toFeatureCollection(geo, objectName, locale = 'es') {
  if (!geo || typeof geo !== 'object') throw new PlotError(T(locale, '`geo` debe ser un nombre registrado, un GeoJSON o un TopoJSON.', '`geo` must be a registered name, a GeoJSON or a TopoJSON.'), 'geo: "chile" | "usa" | "world" | { type: "FeatureCollection", features: [...] }');
  if (Array.isArray(geo)) return { type: 'FeatureCollection', features: geo.map((f) => asFeature(f, locale)) };
  if (geo.type === 'FeatureCollection') {
    if (!Array.isArray(geo.features)) throw new PlotError(T(locale, 'El FeatureCollection no tiene `features`.', 'The FeatureCollection has no `features`.'));
    return geo.features.every((f) => f && f.type === 'Feature') ? geo : { ...geo, features: geo.features.map((f) => asFeature(f, locale)) };
  }
  if (geo.type === 'Feature') return { type: 'FeatureCollection', features: [geo] };
  // Trazos SVG ya proyectados por id ({ paths, points?, names? }): se leen una vez por objeto.
  if (isPathsGeo(geo)) {
    const memo = cache.get(geo) || {};
    if (!memo.paths) { memo.paths = pathsToFeatures(geo, locale); cache.set(geo, memo); }
    return memo.paths;
  }
  if (GEOMS.has(geo.type)) return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: geo }] };
  if (geo.type === 'Topology') {
    const key = objectName ?? '';
    const memo = cache.get(geo) || {};
    if (!memo[key]) { memo[key] = topoFeatures(geo, objectName, locale); cache.set(geo, memo); }
    return memo[key];
  }
  throw new PlotError(T(locale, `No reconozco este \`geo\` (type: "${geo.type}").`, `This \`geo\` is not recognized (type: "${geo.type}").`), T(locale, 'Usa un GeoJSON (FeatureCollection, Feature o geometría), un TopoJSON (type: "Topology") o trazos ya proyectados ({ paths: { id: "M…Z" } }).', 'Use a GeoJSON (FeatureCollection, Feature or geometry), a TopoJSON (type: "Topology") or projected paths ({ paths: { id: "M…Z" } }).'));
}

function asFeature(f, locale) {
  if (f && f.type === 'Feature') return f;
  if (f && GEOMS.has(f.type)) return { type: 'Feature', properties: {}, geometry: f };
  throw new PlotError(T(locale, 'Cada elemento de `geo` debe ser un Feature de GeoJSON.', 'Each item of `geo` must be a GeoJSON Feature.'));
}

// ── TopoJSON (decodificador mínimo, sin dependencias) ──────────────────────
function topoFeatures(topo, objectName, locale) {
  const names = Object.keys(topo.objects || {});
  if (!names.length) throw new PlotError(T(locale, 'El TopoJSON no tiene objetos.', 'The TopoJSON has no objects.'));
  const name = objectName ?? names[0];
  const obj = topo.objects[name];
  if (!obj) throw new PlotError(T(locale, `El TopoJSON no tiene el objeto "${name}".`, `The TopoJSON has no object "${name}".`), T(locale, `Objetos disponibles: ${names.join(', ')}. Indícalo con \`geoObject\`.`, `Available objects: ${names.join(', ')}. Name it with \`geoObject\`.`));
  const tf = topo.transform;
  // Arcos absolutos (deshace la cuantización y la codificación delta).
  const arcs = (topo.arcs || []).map((arc) => {
    if (!tf) return arc.map((p) => p.slice(0, 2));
    let x = 0, y = 0;
    return arc.map((p) => { x += p[0]; y += p[1]; return [x * tf.scale[0] + tf.translate[0], y * tf.scale[1] + tf.translate[1]]; });
  });
  const point = (p) => (tf ? [p[0] * tf.scale[0] + tf.translate[0], p[1] * tf.scale[1] + tf.translate[1]] : p.slice(0, 2));
  const line = (ids) => {
    const out = [];
    for (const i of ids) {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
      if (!a) continue;
      for (let k = out.length ? 1 : 0; k < a.length; k++) out.push(a[k]);
    }
    return out;
  };
  const ring = (ids) => { const r = line(ids); if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push(r[0]); return r; };
  const geom = (o) => {
    switch (o.type) {
      case 'Point': return { type: 'Point', coordinates: point(o.coordinates) };
      case 'MultiPoint': return { type: 'MultiPoint', coordinates: o.coordinates.map(point) };
      case 'LineString': return { type: 'LineString', coordinates: line(o.arcs) };
      case 'MultiLineString': return { type: 'MultiLineString', coordinates: o.arcs.map(line) };
      case 'Polygon': return { type: 'Polygon', coordinates: o.arcs.map(ring) };
      case 'MultiPolygon': return { type: 'MultiPolygon', coordinates: o.arcs.map((p) => p.map(ring)) };
      case 'GeometryCollection': return { type: 'GeometryCollection', geometries: (o.geometries || []).map(geom).filter(Boolean) };
      default: return null;
    }
  };
  const feat = (o) => ({ type: 'Feature', id: o.id, properties: { ...(o.properties || {}), ...(o.id !== undefined && (o.properties || {}).id === undefined ? { id: o.id } : {}) }, geometry: geom(o) });
  const list = obj.type === 'GeometryCollection' ? obj.geometries.map(feat) : [feat(obj)];
  return { type: 'FeatureCollection', features: list.filter((f) => f.geometry) };
}
