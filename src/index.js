// alpaca-chart · gráficos bellos con una sola llamada, pensados para agentes.
//
//   import { plot } from 'alpaca-chart';
//   const svg = plot({ data, x: 'region', y: 'ventas', title: 'Biobío lidera las ventas' });
//
import { getTheme, themeFor, themes, palettes, ramps, paletteFamilies, familyColors, familyNames, familyOf, registerTheme, FONT_CSS } from './theme.js';
import { validatePalette } from './palette.js';
import { squarify } from './charts/treemap.js';
import { countWords } from './charts/wordcloud.js';
import { mapSprite } from './charts/choropleth.js';
import { embedTiles, TILE_PROVIDERS } from './charts/pointmap.js';
import { registerGeo, getGeo, registeredGeo, toFeatureCollection, isGeoUrl } from './geo/registry.js';
// Mapas incluidos (Chile por regiones, estados de EE. UU. y países del mundo): listos sin importar nada más.
// El bundle del navegador los separa en dist/alpaca-chart-geo.js.
import './geo/chile.js';
import './geo/world.js';
import './geo/usa.js';
import { correlations } from './charts/corr.js';
import { detectLocale, autoLocale, isEn } from './i18n.js';
import { PlotError, toRows, packTable, ensureData } from './data.js';
import { TYPES, ALIASES } from './infer.js';
import { lint, _setProbe } from './lint.js';
import { schema, toolDefinition, dashboardSchema } from './schema.js';
import { attach, attachSource } from './interact.js';
import { render, _bind, _bindRemote, loadGeo } from './runtime.js';
import { mountDashboard } from './dashboard.js';
import { dashboard, lintDashboard, safeDashboard, renderDashboard, planDashboard, packRows, balancedRows, _bindDashboard } from './dashboard-node.js';
import { makeFormat, formatNumber, formatCompact } from './format.js';
import { childSpecs } from './subplots.js';
import { esc, unesc } from './svg.js';
import { metaOf, stripMeta, pageMeta } from './meta.js';
import { pageBundle } from './page-bundle.js';
import { loader, loaderSVG } from './loader.js';
import { paletteAlternatives } from './skins.js';
import { resolveColorScale, colorScaleNames, interpolate as interpolateColor, COLORMAPS, QUALITATIVE } from './colorscales.js';

import './core.js';
// La entrada completa: el núcleo más mapas (con sus geometrías) y tablas.
import './types/choropleth.js';
import './types/pointmap.js';
import './table-entry.js';
import { RENDERERS, resolve, plot, configure, timeValues, withDefaults, registerRenderer, skinCSS, baseCSS } from './base.js';

export { resolve, plot, configure, timeValues, registerRenderer, skinCSS, baseCSS };

/**
 * Versión que nunca lanza: ideal como herramienta de un agente.
 * Devuelve { ok, svg, type, description, errors, warnings, suggestions }.
 */
export function safePlot(spec) {
  const report = lint(spec || {});
  try {
    const svg = plot(spec);
    // Se dibujó (con valores de respaldo), pero los errores de lint igual se devuelven: ok = sin errores.
    return { ok: report.errors.length === 0, svg, type: report.type, description: describeSvg(svg), errors: report.errors, warnings: report.warnings, suggestions: report.suggestions };
  } catch (e) {
    const errors = report.errors.length ? report.errors : [{ code: 'render', message: e.message.split('\n')[0], fix: e.hint || (isEn(spec?.locale) ? 'Check the spec against the schema (`toolDefinition()`): strings where strings go, lists where lists go.' : 'Revisa los campos del spec contra el schema (`toolDefinition()`): textos donde van textos, listas donde van listas.') }];
    return { ok: false, svg: null, type: report.type, description: '', errors, warnings: report.warnings, suggestions: report.suggestions };
  }
}

/** Descripción en texto del gráfico (también va en <desc> del SVG). */
export function describe(spec) {
  return describeSvg(plot(spec));
}

function describeSvg(svg) {
  const m = /<desc[^>]*>([\s\S]*?)<\/desc>/.exec(svg);
  return m ? unesc(m[1]) : '';
}

// Lo que la página trae de fábrica; un tema o una geometría registrados viajan enteros en su spec.
const STOCK_GEO = new Set(registeredGeo()), STOCK_THEME = new Set(['papel', 'noche', 'light', 'dark', 'alpaca', 'alpaca-noche', 'cantaria', 'cantaria-noche']);
/** ¿El spec trae funciones (format, tooltip…)? No viajan en JSON: ese gráfico queda como lo dibujó Node. */
const hasFn = (v, k) => typeof v === 'function' || (v !== null && typeof v === 'object' && k !== 'data' && k !== 'geo' && !(v instanceof Date) && Object.entries(v).some(([n, x]) => hasFn(x, n)));
/** El spec que se incrusta en una página: con lo de configure() y sin nombres que sólo conoce este proceso. */
function portable(spec) {
  const s = withDefaults(spec);
  // Fechas de JS → texto: el JSON las pasaría a UTC y el navegador leería otro día.
  const dated = (o) => (Array.isArray(o.data) && o.data.slice(0, 20).some((r) => r && typeof r === 'object' && Object.values(r).some((v) => v instanceof Date)) ? { ...o, data: ensureData(o) } : o);
  s.data = dated(s).data;
  if (s.data === undefined) delete s.data;
  if (Array.isArray(s.plots)) s.plots = s.plots.map((p) => (p && typeof p === 'object' ? dated(p) : p));
  if (typeof s.theme === 'string' && !STOCK_THEME.has(s.theme)) s.theme = themeFor(s);
  if (typeof s.geo === 'string' && !isGeoUrl(s.geo) && !STOCK_GEO.has(s.geo.toLowerCase())) { try { s.geo = getGeo(s.geo); } catch { /* plot() ya dio el error */ } }
  return s;
}

/**
 * Página HTML autónoma (un archivo) con uno o varios gráficos interactivos:
 * tooltips, slider temporal y navegación por niveles. Incluye la biblioteca
 * en línea (dist/alpaca-chart.js) cuando está disponible; si no, solo tooltips.
 */
export function toHTML(specs, { title, lang, columns = 1 } = {}) {
  const list = Array.isArray(specs) ? specs : [specs];
  // El idioma de la página: el pedido o el del primer gráfico.
  if (lang === undefined) { const s = withDefaults(list[0] ?? {}); lang = s.locale === 'auto' ? autoLocale(s, Array.isArray(s.data) ? s.data : []) : s.locale ?? 'es'; }
  if (!list.length || list.some((s) => !s || typeof s !== 'object')) throw new PlotError(isEn(lang) ? 'toHTML() needs at least one spec.' : 'toHTML() necesita al menos un spec.', 'toHTML([{ type: "bar", data, x: "region", y: "ventas" }])');
  const themesOf = list.map((s) => themeFor(withDefaults(s)));
  const dark = themesOf.every((t) => t.mode === 'dark');
  // Fondo de la página = fondo del tema (también uno global de configure()).
  const same = themesOf.every((t) => t.surface === themesOf[0].surface);
  const page = same ? themesOf[0] : getTheme(dark ? 'noche' : 'papel'), bg = page.surface;
  const live = list.map(portable), bundle = pageScript(live);
  const safeJSON = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
  // Datos incrustados una sola vez por tabla (varios gráficos de la misma tabla
  // la comparten) y como encabezado + filas: los nombres de campo no se repiten.
  const tables = [], tableIdx = new Map();
  const embed = (s) => {
    if (!s || typeof s !== 'object' || s.data === undefined || typeof s.data === 'string') return s;
    const rows = toRows(s.data);
    if (!Array.isArray(rows)) return s;
    if (!tableIdx.has(rows)) { tableIdx.set(rows, tables.length); tables.push(packTable(rows)); }
    const { data: _d, ...rest } = s;
    return { ...rest, _paData: tableIdx.get(rows) };
  };
  // Paletas alternativas (`palettes`): botones que ponen data-palette en <html>.
  const alts = [...new Set(list.flatMap((s) => { try { return paletteAlternatives(withDefaults(s), familyNames()) || []; } catch { return []; } }))];
  const en = isEn(lang);
  const switcher = alts.length > 1
    ? `<nav class="pa-palettes" aria-label="${en ? 'Color palette' : 'Paleta de colores'}">${alts.map((n, i) => {
      const f = familyOf(n);
      const sw = (f ? (dark ? f.dark : f.colors) : palettes[n] || []).slice(0, 4).map((c) => `<i style="background:${cssText(c)}"></i>`).join('');
      return `<button type="button" data-palette="${esc(n)}" aria-pressed="${i === 0}">${sw}<span>${esc(f ? f.label[en ? 'en' : 'es'] : n)}</span></button>`;
    }).join('')}</nav>`
    : '';
  const switcherJS = switcher
    ? `<script>(function(){var b=document.querySelectorAll('.pa-palettes button');b.forEach(function(x,i){x.addEventListener('click',function(){if(i)document.documentElement.setAttribute('data-palette',x.dataset.palette);else document.documentElement.removeAttribute('data-palette');b.forEach(function(y){y.setAttribute('aria-pressed',String(y===x))});});});})();</script>`
    : '';
  // Cada gráfico: el SVG sin su <metadata> (el JSON-LD de todos va una vez en
  // el <head>) y su descripción en un <figcaption> que no se ve pero se lee.
  const drawn = list.map((s) => { const svg = plot(s); return { svg, ld: metaOf(svg, withDefaults(s)) }; });
  const charts = drawn.map(({ svg, ld }, i) => `<figure class="pa" id="pa-${i}"><div class="pa-host">${stripMeta(svg)}</div>${ld?.description ? `<figcaption class="pa-sr">${esc(ld.description)}</figcaption>` : ''}</figure>` + (bundle ? `<script type="application/json" id="pa-spec-${i}">${safeJSON(hasFn(list[i]) ? { _static: true } : embed(live[i]))}</script>` : '')).join('\n');
  const head = pageMeta(drawn.map((d) => d.ld), { title, fallback: en ? 'Charts' : 'Gráficos' });
  const boot = bundle
    ? `<script>${bundle.replace(/<\/(script)/gi, '<\\/$1')}</script>\n<script type="application/json" id="pa-data">${safeJSON(tables)}</script>\n<script>(function(){var D=JSON.parse(document.getElementById('pa-data').textContent);document.querySelectorAll('figure.pa').forEach(function(f,i){var s=JSON.parse(document.getElementById('pa-spec-'+i).textContent);if(s._paData!=null){s.data=D[s._paData];delete s._paData;}var h=f.querySelector('.pa-host')||f,was=h.innerHTML;if(s._static)return alpacaChart.attach(h);try{alpacaChart.render(h,s);}catch(e){h.innerHTML=was;alpacaChart.attach(h);console.error(e);}});})();</script>`
    : `<script>document.querySelectorAll('figure.pa').forEach(function(f){(${attachSource})(f)});</script>`;
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${head}
${[...new Set([FONT_CSS, ...list.map((s) => themeFor(withDefaults(s)).font?.import).filter(Boolean)])].map((u) => `<link rel="stylesheet" href="${esc(u)}">`).join('\n')}
<style>
:root{color-scheme:${dark ? 'dark' : 'light'}}
body{margin:0;background:${cssText(bg)};font-family:${cssText(themeFor(withDefaults(list[0])).font?.family || "'Archivo',system-ui,sans-serif")}}
main{max-width:${columns > 1 ? 1500 : 820}px;margin:0 auto;padding:24px 16px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,${columns > 1 ? 560 : 320}px),1fr));gap:24px}
figure.pa{margin:0;min-width:0;break-inside:avoid}
figure.pa svg{width:100%;height:auto;display:block}
.pa-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}${switcher ? `
.pa-palettes{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}
.pa-palettes button{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:15px;min-height:44px;color:inherit;background:transparent;border:1px solid ${cssText(page.axis)};border-radius:4px;padding:0 14px 0 10px;cursor:pointer}
.pa-palettes button[aria-pressed="true"]{border-color:currentColor}
.pa-palettes i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:-3px}
.pa-palettes span{margin-left:5px}` : ''}
</style></head>
<body${switcher ? ` style="color:${esc(cssText(page.ink))}"` : ''}><main>
${switcher}
${charts}
</main>
${boot}
${switcherJS}
</body></html>`;
}

/** Texto dentro de <style>: las entidades HTML no se decodifican ahí (esc() rompería las comillas), así que se quitan los caracteres que cierran la regla o la etiqueta. */
const cssText = (v) => String(v ?? '').replace(/[<>{};\\&]/g, '');

/**
 * Script para incrustar en una página: solo los módulos de sus tipos de gráfico
 * y geometrías (una página con una línea pesa una fracción de la biblioteca).
 * Si algo no se puede resolver, la biblioteca entera, como antes.
 */
const deepResolve = (s) => { const r = resolve(s); return r.type === 'subplots' ? [r, ...childSpecs(r).flatMap(deepResolve)] : [r]; };

function pageScript(specs, { dashboard = false } = {}) {
  const lib = bundleSource();
  if (!lib) return null;
  try {
    const resolved = specs.flatMap(deepResolve);
    const light = pageBundle(resolved, (f) => (f === 'alpaca-chart.js' ? lib : bundleSource(f)), { dashboard });
    if (light) return light;
  } catch { /* abajo: la biblioteca entera */ }
  const needsGeo = specs.some((s) => { try { return deepResolve(s).some((r) => ['choropleth', 'symbolmap', 'pointmap'].includes(r.type)); } catch { return false; } });
  return needsGeo ? lib + '\n' + (bundleSource('alpaca-chart-geo.js') || '') : lib;
}

/** Código de la biblioteca en un archivo (para incrustar en HTML). */
export function bundleSource(file = 'alpaca-chart.js') {
  try {
    const fs = globalThis.process?.getBuiltinModule?.('node:fs');
    if (!fs) return null;
    return fs.readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8');
  } catch {
    return null;
  }
}

_bind(plot, resolve);
_bindRemote({ isGeoUrl, loader });
_bindDashboard({ plot, resolve, lint, bundleSource, pageScript, resolveDefaults: withDefaults, configure, portable });
_setProbe((s) => plot(s));
export { render, loader, loaderSVG, FONT_CSS };

export { countWords, dashboardSchema, detectLocale, correlations, toRows, packTable };
export { resolveColorScale, colorScaleNames, interpolateColor, COLORMAPS, QUALITATIVE };
export { dashboard, renderDashboard, planDashboard, lintDashboard, safeDashboard, mountDashboard, packRows, balancedRows };
export { RENDERERS, ALIASES, registerGeo, getGeo, registeredGeo, toFeatureCollection, loadGeo, mapSprite };
export { registerTheme, withDefaults as resolveDefaults, embedTiles, TILE_PROVIDERS };
export { lint, schema, toolDefinition, themes, palettes, ramps, paletteFamilies, familyColors, validatePalette, getTheme, themeFor, attach, PlotError, TYPES, squarify, makeFormat, formatNumber, formatCompact };
export default plot;
