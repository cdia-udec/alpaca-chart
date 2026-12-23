// Navegador: render() con ancho adaptable, tooltips, slider temporal
// (periodo con "play" o rango con vista general) y navegación por niveles
// en treemap/sunburst. Todo se vuelve a dibujar con plot(): sin estado oculto.
import { attach, releaseChart, asButton } from './interact.js';
import { themeFor, FONT_CSS } from './theme.js';
import { ensureData, fieldKind, uniq, num, PlotError } from './data.js';
import { parseDate, formatDate } from './format.js';
import { dateUnit } from './scale.js';
import { words, esEn } from './i18n.js';
import { paddingSides } from './frame.js';
import { timeValues } from './base.js';

let plotFn = null;
let resolveFn = null;
/** index.js registra plot/resolve aquí (evita una importación circular). */
export function _bind(plot, resolve) { plotFn = plot; resolveFn = resolve; }
// Mapas por URL: la prueba de URL y el loader llegan con los mapas (index.js,
// o la página que dibuja uno): una página sin mapas no carga ninguno de los dos.
let remote = null;
export function _bindRemote(r) { remote = r; }

const RANGE_TYPES = new Set(['line', 'area']);
const SNAP_EXCLUDE = new Set(['line', 'area', 'ecdf']);

/** Hoja de estilo externa (una vez por URL). */
function stylesheet(href, id) {
  if (typeof document === 'undefined' || (id ? document.getElementById(id) : document.querySelector(`link[href="${href}"]`))) return;
  const l = document.createElement('link');
  if (id) l.id = id;
  l.rel = 'stylesheet'; l.href = href;
  document.head.appendChild(l);
}
/** Variables de color del tema para los controles fuera del SVG (slider, búsqueda). */
const themeVars = (th) => `--pa-accent:${th.categorical[0]};--pa-surface:${th.surface};--pa-ink:${th.ink};--pa-muted:${th.muted};--pa-tint:${th.tint};--pa-line:${th.axis};font-family:${(th.font?.family || 'system-ui').replace(/"/g, "'")}`;

function ensureAssets() {
  if (typeof document === 'undefined') return;
  stylesheet(FONT_CSS, 'pa-font');
  if (document.getElementById('pa-runtime-css')) return;
  const st = document.createElement('style');
  st.id = 'pa-runtime-css';
  st.textContent = `
.pa-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:8px 0 4px;font-size:12.5px;color:var(--pa-muted);user-select:none;font-variant-numeric:tabular-nums}
.pa-play{flex:none;width:28px;height:28px;border-radius:50%;border:1px solid var(--pa-line);background:transparent;color:var(--pa-ink);cursor:pointer;display:grid;place-items:center;padding:0 0 0 1px;transition:border-color .15s}
.pa-play[aria-pressed=true]{padding:0}
.pa-play:hover{border-color:var(--pa-ink)}
.pa-play:focus-visible,.pa-seg button:focus-visible{outline:2px solid var(--pa-accent);outline-offset:2px}
.pa-play svg{display:block}
.pa-seg{display:flex;flex-wrap:wrap;gap:2px 4px}
.pa-seg button{font:inherit;font-size:12.5px;color:var(--pa-muted);background:none;border:0;border-radius:0;padding:5px 6px;cursor:pointer;box-shadow:inset 0 -1px 0 transparent;transition:color .15s}
.pa-seg button:hover{color:var(--pa-ink)}
.pa-seg button[aria-checked=true]{color:var(--pa-ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--pa-accent)}
.pa-track{position:relative;flex:1 1 200px;min-width:0;height:34px}
.pa-track input[type=range]{position:absolute;left:0;width:100%;top:4px;margin:0;height:16px;-webkit-appearance:none;appearance:none;background:linear-gradient(to right,var(--pa-ink) var(--pa-p,100%),var(--pa-line) var(--pa-p,100%)) center/100% 2px no-repeat;cursor:pointer}
.pa-dual input[type=range]{background:none;pointer-events:none}
.pa-dual::before,.pa-dual::after{content:'';position:absolute;top:11px;height:2px;border-radius:1px}
.pa-dual::before{left:0;right:0;background:var(--pa-line)}
.pa-dual::after{left:var(--pa-a,0%);right:calc(100% - var(--pa-b,100%));background:var(--pa-ink)}
.pa-track input[type=range]::-webkit-slider-runnable-track{background:transparent;height:16px}
.pa-track input[type=range]::-moz-range-track{background:transparent;height:16px}
.pa-track input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;width:12px;height:12px;margin-top:2px;border-radius:50%;background:var(--pa-ink);border:2px solid var(--pa-surface);box-shadow:0 0 0 1px var(--pa-ink);cursor:grab;position:relative;z-index:1}
.pa-track input[type=range]::-moz-range-thumb{pointer-events:auto;width:10px;height:10px;border-radius:50%;background:var(--pa-ink);border:2px solid var(--pa-surface);box-shadow:0 0 0 1px var(--pa-ink);cursor:grab}
.pa-track input[type=range]:focus-visible{outline:none}
.pa-track input[type=range]:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 1px var(--pa-ink),0 0 0 4px color-mix(in srgb,var(--pa-accent) 35%,transparent)}
.pa-ends{position:absolute;left:0;right:0;top:22px;display:flex;justify-content:space-between;font-size:10.5px;color:var(--pa-muted);pointer-events:none}
.pa-now{flex:none;font-weight:600;color:var(--pa-ink);font-size:12.5px;min-width:4ch;text-align:right}
.pa-chart [data-drill],.pa-chart [data-node],.pa-chart [data-group]{cursor:pointer}
.pa-chart [data-group]:focus-visible,.pa-chart .pa-key:focus-visible{outline:2px solid var(--pa-accent);outline-offset:1px}
.pa-live .pa-chev{opacity:1!important}
.pa-chart .pa-gh:hover .pa-hit{fill:var(--pa-tint);fill-opacity:.5}
.pa-chart [data-drill]:focus-visible{outline:2px solid var(--pa-accent);outline-offset:-2px}
.pa-chart [data-node]:focus-visible{outline:none;stroke:var(--pa-accent);stroke-width:3px}
.pa-search{position:absolute;z-index:2;box-sizing:border-box;margin:0;font:inherit;font-size:13px;color:var(--pa-ink);background-color:var(--pa-surface);background-repeat:no-repeat;background-position:10px center;border:1px solid var(--pa-line);border-radius:8px;padding:0 10px 0 32px;outline:none;transition:border-color .15s,box-shadow .15s;-webkit-appearance:none;appearance:none}
.pa-search::placeholder{color:var(--pa-muted);opacity:1}
.pa-search:hover{border-color:var(--pa-muted)}
.pa-search:focus-visible,.pa-search:focus{border-color:var(--pa-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--pa-accent) 22%,transparent)}
.pa-chart .pa-th[data-sort]:focus-visible,.pa-chart .pa-pg:focus-visible{outline:2px solid var(--pa-accent);outline-offset:-2px}
@media print{.pa-ctl,.pa-search{display:none!important}}
@media (prefers-reduced-motion: reduce){.pa-m{transition:none!important}.pa-search{transition:none}}`;
  document.head.appendChild(st);
}

const geoCache = new Map();
/** Descarga (una vez por URL) un GeoJSON o TopoJSON. */
export function loadGeo(url) {
  // Sólo http(s) o rutas relativas: nada de data:, blob: ni javascript:. Las credenciales no viajan a otros orígenes.
  let u;
  try { u = new URL(url, globalThis.location?.href); } catch { return Promise.reject(new PlotError(`URL de mapa inválida: ${url}`)); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return Promise.reject(new PlotError(`El mapa debe venir por http(s): ${url}`));
  if (!geoCache.has(url)) {
    const p = fetch(u.href, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new PlotError(`No pude descargar el mapa (${r.status}): ${url}`); return r.json(); });
    p.catch(() => geoCache.delete(url)); // un fallo (red caída) no queda guardado para siempre
    geoCache.set(url, p);
  }
  return geoCache.get(url);
}

/**
 * `geo` como URL ("/mapas/comunas.geojson", "https://…/x.topojson"): se
 * descarga y luego se dibuja. Devuelve el mismo objeto que render(), con
 * `ready` (una promesa) mientras llega el archivo.
 */
function renderRemote(host, spec, opts) {
  let inner = null, dead = false, now = spec, geo = null;
  const isUrl = (s) => !!s && typeof s.geo === 'string' && remote.isGeoUrl(s.geo);
  const handle = {
    get svg() { return inner?.svg ?? null; },
    get spec() { return inner?.spec ?? now; },
    get view() { return inner?.view ?? {}; },
    // El mismo mapa: se redibuja con lo ya descargado. Otro: se descarga antes.
    update(s) {
      const same = isUrl(s) && s.geo === now.geo;
      now = s;
      if (same) { if (inner) inner = inner.update({ ...s, geo }); return handle; }
      inner?.destroy();
      inner = null;
      if (isUrl(s)) load(); else inner = render(host, s, opts);
      return handle;
    },
    destroy() { dead = true; inner?.destroy(); },
  };
  function load() {
    const url = now.geo, s = now;
    host.setAttribute('aria-busy', 'true');
    // Mientras llega el archivo: el loader de la alpaca (spec.loading: false lo apaga).
    if (s.loading !== false) host.innerHTML = remote.loader({ locale: s.locale, label: typeof s.loading === 'string' && s.loading !== 'spinner' ? s.loading : undefined, kind: s.loading === 'spinner' ? 'spinner' : 'alpaca' });
    const stale = () => dead || now.geo !== url;
    handle.ready = loadGeo(url).then((g) => {
      if (stale()) return handle;
      host.removeAttribute('aria-busy');
      geo = g;
      inner = render(host, { ...now, geo }, opts);
      return handle;
    }, (e) => {
      if (stale()) return handle;
      host.removeAttribute('aria-busy');
      host.innerHTML = `<p role="alert" style="font:13px system-ui;color:${themeFor(now).status.critical}">${String(e.message).replace(/</g, '&lt;')}</p>`;
      throw e;
    });
  }
  load();
  return handle;
}

// Lo que un lector cambia al usar un gráfico (periodo, orden, foco…).
const VIEW = ['timeValue', 'xRange', 'exclude', 'focus', 'collapsed', 'query', 'sortBy', 'sort', 'sortOrder', 'page'];
/** Lo que cambió entre `a` (como se dibujó) y `b` (como quedó), también por panel en subplots. */
const viewDiff = (a, b) => {
  const d = {};
  for (const k of VIEW) if (a[k] !== b[k]) d[k] = b[k];
  if ('exclude' in d) d.colors = b.colors; // excluir fija los colores de lo que queda
  if (Array.isArray(b.plots) && b.plots !== a.plots) d.plots = b.plots.map((p, i) => viewDiff(a.plots[i], p));
  return d;
};
/** Une dos cambios de vista (el último manda), panel por panel. */
export const mergeView = (a, b) => ({ ...a, ...b, ...(a.plots && b.plots ? { plots: b.plots.map((p, i) => ({ ...a.plots[i], ...p })) } : {}) });
/** El spec con los cambios del lector encima. */
export const withView = (spec, view) => ({ ...spec, ...view, ...(view.plots && Array.isArray(spec.plots) ? { plots: spec.plots.map((p, i) => ({ ...p, ...view.plots[i] })) } : { plots: spec.plots }) });

/**
 * Dibuja `spec` en un elemento (o selector) del navegador.
 * Devuelve { svg, spec, view, update(spec), destroy() }.
 */
export function render(target, spec, opts = {}) {
  const host = typeof target === 'string' ? document.querySelector(target) : target;
  if (!host) throw new PlotError(esEn(spec?.locale, 'No encontré el elemento destino.', 'Target element not found.'), 'render("#grafico", spec) o render(elemento, spec)');
  if (spec && typeof spec.geo === 'string' && typeof fetch !== 'undefined' && remote && remote.isGeoUrl(spec.geo)) return renderRemote(host, spec, opts);
  ensureAssets();
  let state = resolveFn ? resolveFn(spec) : { ...spec };
  const first = state;
  // Fuente propia (configure({ font }) o spec.font): se carga una sola vez.
  const theme = themeFor(state);
  if (theme.font?.import) stylesheet(theme.font.import);
  host.innerHTML = '';
  const chart = document.createElement('div');
  chart.style.cssText = themeVars(theme);
  const ctl = document.createElement('div');
  host.appendChild(chart);
  host.appendChild(ctl);
  let timer = null, ro = null, raf = 0;
  const W = words(state.locale);

  const width = () => state.width ?? Math.max(280, Math.round(chart.clientWidth || host.clientWidth || 720));
  // Tabla: caja de búsqueda (sobre 20 filas, o `search: true`), pegada a la franja que la tabla reserva.
  let search = null, searchTimer = 0;
  if (state.type === 'table' && state.search !== false) {
    let n = 0;
    try { n = ensureData(state).length; } catch { n = 0; }
    if (state.search === true || n > 20) {
      search = document.createElement('input');
      search.type = 'search'; search.className = 'pa-search';
      search.placeholder = W.search + '…'; search.setAttribute('aria-label', W.search);
      search.autocomplete = 'off'; search.spellcheck = false;
      if (state.query) search.value = state.query;
      const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14"><circle cx="6" cy="6" r="4.25" fill="none" stroke="${theme.muted}" stroke-width="1.5"/><path d="M9.2 9.2l3.3 3.3" stroke="${theme.muted}" stroke-width="1.5" stroke-linecap="round"/></svg>`;
      search.style.cssText = `${themeVars(theme)};background-image:url("data:image/svg+xml,${encodeURIComponent(icon)}")`;
      search.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { state = { ...state, query: search.value.trim() || undefined, page: 1 }; draw(); }, 120);
      });
      search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; state = { ...state, query: undefined, page: 1 }; draw(); } });
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.appendChild(search);
    }
  }
  const placeSearch = () => {
    if (!search) return;
    const slot = chart.querySelector('.pa-search-slot');
    if (!slot) { search.hidden = true; return; }
    search.hidden = false;
    const r = slot.getBoundingClientRect(), h = host.getBoundingClientRect();
    search.style.left = r.left - h.left + 'px'; search.style.top = r.top - h.top + 'px';
    search.style.width = r.width + 'px'; search.style.height = r.height + 'px';
  };
  // Posiciones anteriores de los nodos (para animar el cambio de foco).
  const nodePos = () => {
    const m = new Map();
    for (const c of chart.querySelectorAll('circle[data-node]')) m.set(c.getAttribute('data-node'), [+c.getAttribute('cx'), +c.getAttribute('cy')]);
    return m;
  };
  // Subplots: el estado de un clic (foco, orden, página…) es del panel donde
  // ocurrió; en cualquier otro gráfico (y en la leyenda común), del spec.
  const panelOf = (n) => {
    if (state.type !== 'subplots' || !n) return -1;
    let i = -1;
    for (let p = n.closest('[data-pa-panel]'); p; p = p.parentNode && p.parentNode.closest ? p.parentNode.closest('[data-pa-panel]') : null) i = +p.getAttribute('data-pa-panel');
    return i;
  };
  const viewOf = (n) => { const i = panelOf(n); return i < 0 ? state : { ...state.plots[i], type: chart.querySelector(`[data-pa-panel="${i}"]`)?.getAttribute('data-pa-type') }; };
  const patch = (n, p) => { const i = panelOf(n); state = i < 0 ? { ...state, ...p } : { ...state, plots: state.plots.map((s, j) => (j === i ? { ...s, ...p } : s)) }; };
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animateFrom = (before) => {
    if (reduced || !before.size || typeof Element === 'undefined' || !Element.prototype.animate) return;
    const ease = 'cubic-bezier(.2,.7,.2,1)';
    for (const c of chart.querySelectorAll('circle[data-node]')) {
      const old = before.get(c.getAttribute('data-node'));
      if (!old) continue;
      const dx = old[0] - +c.getAttribute('cx'), dy = old[1] - +c.getAttribute('cy');
      c.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { duration: 650, easing: ease });
    }
    for (const sel of ['.pa-links', '.pa-labels']) {
      const n = chart.querySelector(sel);
      if (n) n.animate([{ opacity: 0 }, { opacity: 0 }, { opacity: 1 }], { duration: 750, easing: 'ease-out' });
    }
  };
  // Colores anteriores de las regiones (mapas): al mover el slider, el color
  // de cada región transita al nuevo en vez de saltar.
  const regionFills = () => {
    const m = new Map();
    for (const n of chart.querySelectorAll('.pa-regions [data-key]')) { const f = n.getAttribute('fill'); if (/^#/.test(f || '')) m.set(n.getAttribute('data-key'), f); }
    return m;
  };
  const tweenFills = (before) => {
    if (reduced || !before.size || typeof Element === 'undefined' || !Element.prototype.animate) return;
    for (const n of chart.querySelectorAll('.pa-regions [data-key]')) {
      const old = before.get(n.getAttribute('data-key')), now = n.getAttribute('fill');
      if (old && /^#/.test(now || '') && old.toLowerCase() !== now.toLowerCase()) n.animate([{ fill: old }, { fill: now }], { duration: 420, easing: 'ease-out' });
    }
  };
  // Leyenda: en treemap y sunburst, clic = ver solo esa categoría en todo el
  // plano (otro clic vuelve); en todos los gráficos, shift + clic la excluye
  // (o la vuelve a sumar). Devuelve true si tomó el clic.
  const onLegend = (key, e) => {
    const v = key.getAttribute('data-value');
    if (v === null || key.getAttribute('data-color') === 'dashed') return false;
    const st = viewOf(key);
    const ex = [].concat(st.exclude ?? []).map(String);
    if (e.shiftKey || key.classList.contains('pa-key-off')) {
      const next = ex.includes(v) ? ex.filter((x) => x !== v) : [...ex, v];
      // Colores fijos: los de la leyenda actual, para que nada cambie de color.
      const colors = { ...(st.colors || {}) };
      for (const k of (key.ownerSVGElement || chart).querySelectorAll('.pa-key[data-value]')) {
        const c = k.getAttribute('data-color');
        if (/^#/.test(c || '') && !k.classList.contains('pa-key-off') && !(k.getAttribute('data-value') in colors)) colors[k.getAttribute('data-value')] = c;
      }
      const f = Array.isArray(st.focus) && st.focus[0] === v ? undefined : st.focus;
      patch(key, { exclude: next.length ? next : undefined, colors, focus: f });
      draw();
      return true;
    }
    if (st.type === 'treemap' || st.type === 'sunburst') {
      const cur = Array.isArray(st.focus) ? st.focus : [];
      patch(key, { focus: cur.length === 1 && cur[0] === v ? [] : [v] });
      draw();
      return true;
    }
    return false;
  };
  // Un redibujo reemplaza el SVG: el foco del teclado vuelve al mismo control
  // (o al gráfico, si ya no está), para que Tab sigan donde iban y Esc funcione.
  const keepFocus = () => {
    const el = document.activeElement;
    if (!el || el === chart || !chart.contains(el)) return () => {};
    const k = ['data-node', 'data-group', 'data-drill', 'data-sort', 'data-arrow', 'data-page', 'data-value'].find((a) => el.hasAttribute(a));
    const v = k && el.getAttribute(k), p = panelOf(el);
    return () => {
      const same = k ? [...chart.querySelectorAll(`[${k}][tabindex]`)].find((n) => n.getAttribute(k) === v && panelOf(n) === p && (k !== 'data-page' || !n.hasAttribute('data-arrow'))) : null;
      const n = same || (k === 'data-arrow' || k === 'data-page' ? chart.querySelector('.pa-pg-on[tabindex]') : null) || chart.querySelector('svg');
      if (n) n.focus({ preventScroll: true });
    };
  };
  // Red: una sola parada de tabulación; las flechas van al nodo más cercano hacia ese lado.
  const roving = () => {
    const nets = new Map();
    for (const n of chart.querySelectorAll('circle[data-node]')) { const k = n.ownerSVGElement; if (!nets.has(k)) nets.set(k, []); nets.get(k).push(n); }
    for (const list of nets.values()) {
      const at = list.map((n) => [+n.getAttribute('cx'), +n.getAttribute('cy')]);
      const stop = (i) => list.forEach((n, j) => n.setAttribute('tabindex', j === i ? '0' : '-1'));
      stop(Math.max(0, list.findIndex((n) => n.getAttribute('data-node') === String(viewOf(n).focus))));
      list.forEach((n, i) => {
        n.addEventListener('focus', () => stop(i));
        n.addEventListener('keydown', (e) => {
          const [dx, dy] = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key] || [0, 0];
          let to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
          if (dx || dy) {
            let best = Infinity;
            at.forEach(([x, y], j) => {
              const u = (x - at[i][0]) * dx + (y - at[i][1]) * dy, w = Math.abs((x - at[i][0]) * dy) + Math.abs((y - at[i][1]) * dx);
              if (u > 0.5 && u + 2 * w < best) { best = u + 2 * w; to = j; }
            });
          } else if (to < 0) return;
          e.preventDefault();
          if (to >= 0) list[to].focus();
        });
      });
    }
  };
  const draw = () => {
    const refocus = keepFocus();
    const before = nodePos();
    const fills = regionFills();
    chart.innerHTML = plotFn({ ...state, width: width(), _search: !!search });
    animateFrom(before);
    tweenFills(fills);
    chart.__pa = false;
    chart.__paLegend = onLegend;
    attach(chart);
    const svgNode = chart.querySelector('svg');
    if (svgNode) svgNode.classList.add('pa-live');
    // Red: clic en un nodo lo lleva al centro y destaca sus conexiones; otro clic (o Esc) vuelve.
    for (const n of chart.querySelectorAll('[data-node]')) {
      const id = n.getAttribute('data-node');
      const go = () => { patch(n, { focus: String(viewOf(n).focus) === id ? undefined : id }); draw(); };
      // Solo los círculos son paradas de tabulación; las etiquetas también responden al clic.
      if (n.tagName.toLowerCase() !== 'circle') { n.addEventListener('click', go); continue; }
      n.setAttribute('aria-label', (n.getAttribute('data-tip') || id).replace(/\n/g, '. '));
      asButton(n, go);
    }
    roving();
    for (const n of chart.querySelectorAll('[data-drill]')) {
      // Un sector del sunburst no lleva texto: su nombre es lo que dice su tooltip.
      if (!n.textContent && n.hasAttribute('data-tip')) n.setAttribute('aria-label', n.getAttribute('data-tip').replace(/\n/g, '. '));
      asButton(n, () => { patch(n, { focus: JSON.parse(n.getAttribute('data-drill')) }); draw(); });
    }
    // Gantt: clic en una fase la pliega en una barra-resumen; otro clic la despliega.
    // Alt + clic pliega o despliega todas.
    const groups = [...chart.querySelectorAll('[data-group]')];
    const groupsAll = groups.map((n) => n.getAttribute('data-group'));
    for (const n of groups) {
      if (!n.querySelector('.pa-chev')) continue; // collapsible: false
      const name = n.getAttribute('data-group');
      n.setAttribute('aria-expanded', n.getAttribute('data-collapsed') === 'true' ? 'false' : 'true');
      asButton(n, (e) => {
        const st = viewOf(n);
        let cur = st.collapsed === true ? [...groupsAll] : [].concat(st.collapsed || []).map(String);
        if (e && e.altKey) cur = cur.length === groupsAll.length ? [] : [...groupsAll];
        else cur = cur.includes(name) ? cur.filter((g) => g !== name) : [...cur, name];
        patch(n, { collapsed: cur });
        draw();
      });
    }
    // Tabla: paso de página y orden por columna (clic o Enter/Espacio; ←/→ en el paginador).
    placeSearch();
    for (const n of chart.querySelectorAll('[data-page]')) {
      const p = +n.getAttribute('data-page');
      asButton(n, () => { patch(n, { page: p }); draw(); });
      // ←/→ recorren el paginador.
      n.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        const pages = [...chart.querySelectorAll('[data-page]')].filter((m) => panelOf(m) === panelOf(n));
        const k = pages.indexOf(n) + d;
        if (pages[k]) { e.preventDefault(); pages[k].focus(); }
      });
    }
    for (const n of chart.querySelectorAll('.pa-th[data-sort]')) {
      const f = n.getAttribute('data-sort');
      n.setAttribute('aria-label', `${words(state.locale).sort} ${n.textContent}`);
      // Primer clic: el orden natural (cifras de mayor a menor, texto A→Z); segundo: al revés; tercero: el orden original.
      const go = () => {
        const cur = n.getAttribute('aria-sort');
        const numeric = n.getAttribute('data-num') === '1';
        const first = numeric ? 'desc' : 'asc';
        const firstAria = first === 'desc' ? 'descending' : 'ascending';
        let next;
        if (cur === 'none' || !cur) next = { sortBy: f, sort: first };
        else if (cur === firstAria) next = { sortBy: f, sort: first === 'desc' ? 'asc' : 'desc' };
        else next = { sortBy: undefined, sort: undefined };
        patch(n, { ...next, sortOrder: undefined, page: 1 });
        draw();
      };
      asButton(n, go, null); // un encabezado de columna sigue siéndolo
    }
    refocus();
  };
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };

  const pad = paddingSides(state.padding ?? theme.layout?.padding);
  ctl.className = 'pa-ctl';
  ctl.style.cssText = `${themeVars(theme)};background:${theme.surface};padding-left:${pad.left}px;padding-right:${pad.right}px;padding-bottom:6px`;
  ctl.hidden = true;

  // Controles de tiempo: SOLO si se piden (`slider: true`, "buttons" o "slider").
  // Con pocos periodos van botones; con muchos, un slider mínimo.
  const want = controlMode(state, opts);
  if (want) {
    if (state.time && !SNAP_EXCLUDE.has(state.type) && state.x !== state.time) buildPeriod(want);
    else if (RANGE_TYPES.has(state.type)) buildRange();
  }

  // ── Periodo único: botones o slider, con un play sobrio ─────────────────
  function buildPeriod(mode) {
    const vals = timeValues(state);
    if (vals.length < 2) return;
    let i = vals.findIndex((v) => String(v) === String(state.timeValue ?? vals[vals.length - 1]));
    if (i < 0) i = vals.length - 1;
    ctl.hidden = false;
    const labels = vals.map(String);
    const buttons = mode === 'buttons' || (mode === 'auto' && vals.length <= 8 && labels.join('').length <= 64);
    const play = state.play === false ? null : button(W);
    if (play) ctl.append(play);
    let setUI;
    if (buttons) {
      const group = document.createElement('div');
      group.className = 'pa-seg'; group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', String(state.time));
      const btns = labels.map((l, k) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = l; b.setAttribute('role', 'radio');
        b.addEventListener('click', () => { stop(); set(k); });
        b.addEventListener('keydown', (e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
          if (!d) return;
          e.preventDefault(); stop();
          const k2 = Math.max(0, Math.min(vals.length - 1, i + d)); set(k2); btns[k2].focus();
        });
        group.appendChild(b);
        return b;
      });
      ctl.append(group);
      setUI = (k) => btns.forEach((b, j) => { b.setAttribute('aria-checked', j === k ? 'true' : 'false'); b.tabIndex = j === k ? 0 : -1; });
    } else {
      const track = document.createElement('div'); track.className = 'pa-track';
      const input = range(0, vals.length - 1, i, String(state.time));
      input.style.setProperty('--pa-p', '100%');
      const ends = document.createElement('div'); ends.className = 'pa-ends';
      ends.innerHTML = '<span></span><span></span>';
      ends.children[0].textContent = labels[0]; ends.children[1].textContent = labels[labels.length - 1];
      track.append(input, ends);
      const now = document.createElement('span'); now.className = 'pa-now';
      ctl.append(track, now);
      input.addEventListener('input', () => { stop(); set(+input.value); });
      setUI = (k) => { input.value = k; input.style.setProperty('--pa-p', (100 * k) / (vals.length - 1) + '%'); now.textContent = labels[k]; input.setAttribute('aria-valuetext', labels[k]); };
    }
    const set = (k) => {
      i = k; setUI(k);
      state = { ...state, timeValue: vals[k] };
      schedule();
    };
    if (play) play.addEventListener('click', () => {
      if (timer) return stop();
      if (i >= vals.length - 1) set(0);
      setIcon(play, 'pause', W);
      // Un contenedor sacado de la página sin destroy(): el reloj no sigue redibujando un gráfico suelto.
      timer = setInterval(() => { if (!host.isConnected) return teardown(); if (i >= vals.length - 1) return stop(); set(i + 1); }, state.playInterval ?? 1200);
    });
    function stop() { clearInterval(timer); timer = null; if (play) setIcon(play, 'play', W); }
    setUI(i);
  }

  // ── Rango (series de tiempo): dos tiradores sobre una línea fina ────────
  function buildRange() {
    const data = ensureData(state);
    const xf = state.x;
    if (!xf || !data.length || !(xf in data[0])) return;
    const kind = fieldKind(data, xf);
    if (!['date', 'year', 'number'].includes(kind)) return;
    const raw = uniq(data.map((r) => r[xf]));
    const val = (v) => (kind === 'date' ? parseDate(v) : num(v));
    const xs = raw.map((v) => ({ v, t: val(v) })).filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
    if (xs.length < 3) return;
    ctl.hidden = false;
    const fmtX = (p) => (kind === 'date' ? formatDate(p.t, dateUnit(xs.map((q) => q.t)), state.locale || 'es') : String(p.v));
    let lo = 0, hi = xs.length - 1;
    if (state.xRange) {
      const a = xs.findIndex((p) => p.t >= val(state.xRange[0])), b = xs.map((p) => p.t <= val(state.xRange[1])).lastIndexOf(true);
      if (a >= 0) lo = a; if (b >= 0) hi = b;
    }
    const track = document.createElement('div'); track.className = 'pa-track pa-dual';
    const a = range(0, xs.length - 1, lo, W.from), b = range(0, xs.length - 1, hi, W.to);
    const ends = document.createElement('div'); ends.className = 'pa-ends';
    ends.innerHTML = '<span></span><span></span>';
    ends.children[0].textContent = fmtX(xs[0]); ends.children[1].textContent = fmtX(xs[xs.length - 1]);
    track.append(a, b, ends);
    const now = document.createElement('span'); now.className = 'pa-now';
    ctl.append(track, now);
    const n = xs.length - 1;
    const set = () => {
      let i0 = +a.value, i1 = +b.value;
      if (i1 - i0 < 1) { if (document.activeElement === a) a.value = i0 = Math.max(0, i1 - 1); else b.value = i1 = Math.min(n, i0 + 1); }
      track.style.setProperty('--pa-a', (100 * i0) / n + '%');
      track.style.setProperty('--pa-b', (100 * i1) / n + '%');
      a.setAttribute('aria-valuetext', fmtX(xs[i0])); b.setAttribute('aria-valuetext', fmtX(xs[i1]));
      now.textContent = `${fmtX(xs[i0])} – ${fmtX(xs[i1])}`;
      state = { ...state, xRange: i0 === 0 && i1 === n ? undefined : [xs[i0].v, xs[i1].v] };
      schedule();
    };
    a.addEventListener('input', set); b.addEventListener('input', set);
    set();
  }

  // El oyente se guarda para quitarlo en update()/destroy(): si no, cada redibujo (filtros de un dashboard) suma uno más.
  const onEsc = (e) => {
    if (e.key !== 'Escape') return;
    // Red: suelta el nodo. Treemap/sunburst: sube un nivel. En la raíz, vuelve a sumar lo excluido.
    const undo = (st) => (st.focus !== undefined && st.focus !== null && !Array.isArray(st.focus) ? { focus: undefined }
      : Array.isArray(st.focus) && st.focus.length ? { focus: st.focus.slice(0, -1) }
      : st.exclude && [].concat(st.exclude).length ? { exclude: undefined } : null);
    // En subplots, el panel que tiene el foco; si no lo tiene ninguno, el primero con algo que deshacer.
    const own = panelOf(e.target);
    const at = [own, -1, ...(state.type === 'subplots' ? state.plots.keys() : [])].find((i) => undo(i < 0 ? state : state.plots[i]));
    if (at === undefined) return;
    const p = undo(at < 0 ? state : state.plots[at]);
    state = at < 0 ? { ...state, ...p } : { ...state, plots: state.plots.map((s, j) => (j === at ? { ...s, ...p } : s)) };
    draw();
  };
  host.addEventListener('keydown', onEsc);

  draw();
  if (state.width === undefined && typeof ResizeObserver !== 'undefined') {
    let last = host.clientWidth;
    ro = new ResizeObserver(() => { if (Math.abs(host.clientWidth - last) > 8) { last = host.clientWidth; schedule(); } });
    ro.observe(host);
  }
  // Todo lo que vive fuera del SVG: relojes, un redibujo pendiente, el
  // observador de tamaño y los oyentes en el contenedor y en `document`.
  function teardown() {
    clearInterval(timer); timer = null;
    clearTimeout(searchTimer);
    cancelAnimationFrame(raf);
    ro && ro.disconnect();
    host.removeEventListener('keydown', onEsc);
    releaseChart(chart);
  }
  return {
    get svg() { return chart.querySelector('svg'); },
    get spec() { return state; },
    /** Lo que el lector cambió desde que se dibujó: { timeValue, sortBy, focus… }. */
    get view() { return viewDiff(first, state); },
    update(next) { teardown(); return render(host, next, opts); },
    destroy() { teardown(); host.innerHTML = ''; },
  };
}

/**
 * ¿Qué control de tiempo dibujar? Ninguno por defecto: el gráfico muestra el
 * último periodo (o `timeValue`). `slider: true` (o `controls: true`) elige
 * botones o slider según cuántos periodos haya; "buttons" y "slider" fuerzan
 * uno. `render(el, spec, { controls: false })` los apaga siempre.
 */
export function controlMode(s, opts = {}) {
  if (opts.controls === false) return null;
  const v = s.slider ?? s.controls ?? opts.controls;
  if (v === true || v === 'auto') return 'auto';
  if (v === 'buttons' || v === 'button' || v === 'botones') return 'buttons';
  if (v === 'slider' || v === 'range') return 'slider';
  return null;
}


function range(min, max, value, label) {
  const i = document.createElement('input');
  i.type = 'range'; i.min = min; i.max = max; i.step = 1; i.value = value;
  i.setAttribute('aria-label', label);
  return i;
}
function button(W) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'pa-play';
  setIcon(b, 'play', W);
  return b;
}
function setIcon(b, kind, W) {
  b.setAttribute('aria-label', W[kind]);
  b.setAttribute('aria-pressed', kind === 'play' ? 'false' : 'true');
  b.innerHTML = kind === 'play'
    ? '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.6 1.4v7.2L8.6 5z" fill="currentColor" stroke="currentColor" stroke-width=".8" stroke-linejoin="round"/></svg>'
    : '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.6v6.8M7 1.6v6.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
}
