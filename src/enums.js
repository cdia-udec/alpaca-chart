// Catálogos de valores con nombre que comparten los gráficos y lint.

// ── Redes: disposiciones (`layout`) ─────────────────────────────────────────

/** Disposiciones disponibles (`layout`). `circle` es alias de `circular`. */
export const NETWORK_LAYOUTS = ['force', 'circular', 'radial', 'concentric', 'clusters', 'tree', 'grid'];
/** Alias en inglés y español; `preset` (y sus alias) usa las posiciones de `nodes`. */
export const NETWORK_ALIASES = { circle: 'circular', ring: 'circular', cluster: 'clusters', groups: 'clusters', hierarchy: 'tree', concentrico: 'concentric', arbol: 'tree', 'árbol': 'tree', grilla: 'grid', fuerzas: 'force', fixed: 'preset', fija: 'preset', posiciones: 'preset' };

// ── Mapas de puntos: proveedores de teselas (`tiles`) ───────────────────────

const OSM_ATTR = '© OpenStreetMap contributors';
/**
 * Mapas base con nombre. `dark` dice si las teselas ya vienen oscuras (el
 * filtro "muted" las invierte solo cuando no calzan con el tema). `{r}` es el
 * sufijo @2x de las teselas retina; `{key}`, la clave o token.
 */
export const TILE_PROVIDERS = {
  osm: { name: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM_ATTR, link: 'https://www.openstreetmap.org/copyright', maxZoom: 19 },
  'esri-gray': { name: 'Esri Light Gray Canvas', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors', link: 'https://www.esri.com/en-us/legal/terms/full-master-agreement', maxZoom: 16, keyParam: 'token' },
  'esri-dark': { name: 'Esri Dark Gray Canvas', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors', link: 'https://www.esri.com/en-us/legal/terms/full-master-agreement', maxZoom: 16, dark: true, keyParam: 'token' },
  // CARTO pide una clave gratuita (carto.com/basemaps/apikey): sin ella, las teselas traen una marca de agua.
  'carto-light': { name: 'CARTO Positron', url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', subdomains: 'abcd', retina: true, attribution: '© OpenStreetMap contributors © CARTO', link: 'https://carto.com/attributions', maxZoom: 20, needsKey: true, keyParam: 'key', keyHelp: 'carto.com/basemaps/apikey' },
  'carto-dark': { name: 'CARTO Dark Matter', url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', subdomains: 'abcd', retina: true, attribution: '© OpenStreetMap contributors © CARTO', link: 'https://carto.com/attributions', maxZoom: 20, dark: true, needsKey: true, keyParam: 'key', keyHelp: 'carto.com/basemaps/apikey' },
  'mapbox-light': { name: 'Mapbox Light', url: 'https://api.mapbox.com/styles/v1/mapbox/light-v11/tiles/256/{z}/{x}/{y}@2x?access_token={key}', attribution: '© Mapbox © OpenStreetMap', link: 'https://www.mapbox.com/about/maps/', maxZoom: 22, needsKey: true, keyHelp: 'account.mapbox.com' },
  'mapbox-dark': { name: 'Mapbox Dark', url: 'https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/256/{z}/{x}/{y}@2x?access_token={key}', attribution: '© Mapbox © OpenStreetMap', link: 'https://www.mapbox.com/about/maps/', maxZoom: 22, needsKey: true, dark: true, keyHelp: 'account.mapbox.com' },
};
// Atajos: el claro o el oscuro según el tema.
export const TILE_FAMILY = { esri: 'esri', carto: 'carto', mapbox: 'mapbox' };
export const TILE_ALIASES = { openstreetmap: 'osm', 'esri-light': 'esri-gray', 'esri-grey': 'esri-gray', positron: 'carto-light', 'dark-matter': 'carto-dark', darkmatter: 'carto-dark' };
