// La demo del loader: los dos tipos (el ícono de la alpaca y el spinner) en
// el tema claro y el oscuro, animados en vivo, y un botón que muestra el
// loader 1,5 s y luego dibuja un gráfico en su lugar (el traspaso real).
// La usan la galería del repo (examples/build.js), la del sitio y la página
// de la API (scripts/build-site.js).
import { loader } from '../src/loader.js';
import { plot } from '../src/index.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** El gráfico que aparece cuando termina la carga simulada. */
export const LOADER_CHART = {
  type: 'bar',
  data: [
    { region: 'Biobío', ventas: 1240 }, { region: 'Ñuble', ventas: 860 }, { region: 'Maule', ventas: 1010 },
    { region: 'Araucanía', ventas: 720 }, { region: 'Los Ríos', ventas: 540 },
  ],
  x: 'region', y: 'ventas',
};

const TXT = {
  en: { name: 'Loading', note: 'While data loads, `loader()` shows the Alpaca icon with light running over its facets (`kind: "alpaca"`) or six triangles (`kind: "spinner"`), on the light ground and in the dark theme. The button shows it for 1.5 s and then draws the chart in its place.',
    label: 'Loading data…', light: 'Light', dark: 'Dark', button: 'Simulate loading', after: 'Then the chart takes its place' },
  es: { name: 'Carga', note: 'Mientras llegan los datos, `loader()` muestra el ícono de la alpaca con la luz recorriendo sus facetas (`kind: "alpaca"`) o seis triángulos (`kind: "spinner"`), sobre el suelo claro y en el tema oscuro. El botón lo muestra 1,5 s y luego dibuja el gráfico en su lugar.',
    label: 'Cargando datos…', light: 'Claro', dark: 'Oscuro', button: 'Simular carga', after: 'Luego el gráfico ocupa su lugar' },
};
export const loaderText = (lang = 'en') => TXT[lang === 'es' ? 'es' : 'en'];

/** El código que muestra la tarjeta. */
export function loaderSnippet(lang = 'en') {
  const t = loaderText(lang);
  const loc = lang === 'es' ? '' : ", locale: 'en'";
  return `import { loader, render } from 'alpaca-chart';

const el = document.getElementById('chart');
// ${lang === 'es' ? 'mientras llegan los datos (o { kind: \'spinner\' })' : 'while the data loads (or { kind: \'spinner\' })'}
el.innerHTML = loader({ label: '${t.label}'${loc} });
const data = await fetch('/ventas.json').then((r) => r.json());
// ${lang === 'es' ? 'el gráfico reemplaza al loader' : 'the chart replaces the loader'}
render(el, { type: 'bar', data, x: 'region', y: 'ventas' });`;
}

// Estilos con prefijo propio: viven dentro de la tarjeta y no tocan la página.
const CSS = `<style>
.pa-ldx{display:grid;gap:12px;margin:4px 0 6px}
.pa-ldx-panes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px}
.pa-ldx-pane{border-radius:12px;padding:12px 12px 14px;display:grid;gap:4px}
.pa-ldx-pane.l{background:#F4F8F7;color:#082959;box-shadow:inset 0 0 0 1px rgba(8,41,89,.12)}
.pa-ldx-pane.d{background:#051D4A;color:#E6EEF6;box-shadow:inset 0 0 0 1px rgba(230,238,246,.14)}
.pa-ldx-cap{font:500 11px/14px 'Geist Mono',ui-monospace,Menlo,monospace;letter-spacing:.06em;text-transform:uppercase;opacity:.7}
.pa-ldx-row{display:flex;align-items:center;justify-content:space-around;gap:12px;min-height:150px}
.pa-ldx-it{display:grid;justify-items:center;gap:2px}
.pa-ldx-k{font:11px/14px 'Geist Mono',ui-monospace,Menlo,monospace;opacity:.7}
.pa-ldx-it .pa-loader{padding:6px 0!important}
.pa-ldx-stage{border-radius:12px;min-height:120px}
.pa-ldx-stage[aria-busy="true"]{display:grid;place-items:center}
.pa-ldx-stage .pa-ctl[hidden]{display:none!important}
.pa-ldx-bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.pa-ldx-btn{font:500 13px/1 'Geist',system-ui,sans-serif;color:inherit;background:transparent;border:1px solid currentColor;border-radius:999px;padding:9px 14px;cursor:pointer;opacity:.9}
.pa-ldx-btn:hover{opacity:1}
.pa-ldx-btn:focus-visible{outline:2px solid #2E5297;outline-offset:2px}
.pa-ldx-btn[aria-disabled="true"]{opacity:.45;cursor:progress}
.pa-ldx-hint{font-size:12.5px;opacity:.65}
</style>`;

/**
 * La demo en HTML: los paneles claro y oscuro (animados sólo con CSS, sirven
 * sin JavaScript) y el escenario con el botón (necesita alpacaChart y LOADER_JS).
 */
export function loaderDemo(lang = 'en') {
  const t = loaderText(lang);
  const locale = lang === 'es' ? 'es' : 'en';
  const item = (kind) => `<div class="pa-ldx-it">${loader({ kind, size: kind === 'spinner' ? 22 : 72, label: t.label, locale })}<span class="pa-ldx-k">kind: "${kind}"</span></div>`;
  const pane = (cls, cap) => `<div class="pa-ldx-pane ${cls}"><span class="pa-ldx-cap">${esc(cap)}</span><div class="pa-ldx-row">${item('alpaca')}${item('spinner')}</div></div>`;
  return `${CSS}<div class="pa-ldx" data-loader-demo data-label="${esc(t.label)}" data-locale="${locale}">
<div class="pa-ldx-panes">${pane('l', t.light)}${pane('d', t.dark)}</div>
<div class="pa-ldx-bar"><button type="button" class="pa-ldx-btn" data-simulate>${esc(t.button)}</button><span class="pa-ldx-hint">${esc(t.after)}</span></div>
<div class="pa-ldx-stage" data-stage>${plot({ ...LOADER_CHART, locale, width: 640, height: 300, padding: 18 })}</div>
<script type="application/json">${JSON.stringify({ ...LOADER_CHART, locale, height: 300 }).replace(/</g, '\\u003c')}</script>
</div>`;
}

/** El script de la demo: dibuja el gráfico en vivo y maneja el botón. */
export const LOADER_JS = `(function () {
  var root = document.documentElement;
  function isDark() {
    if (window.site && site.isDark) return site.isDark();
    var t = root.getAttribute('data-theme');
    if (t) return t === 'dark';
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  }
  [].forEach.call(document.querySelectorAll('[data-loader-demo]'), function (box) {
    if (!window.alpacaChart) return;
    var spec = JSON.parse(box.querySelector('script[type="application/json"]').textContent);
    var stage = box.querySelector('[data-stage]'), btn = box.querySelector('[data-simulate]');
    var handle = null, loading = false;
    function draw() {
      if (handle) handle.destroy();
      handle = alpacaChart.render(stage, Object.assign({}, spec, { theme: isDark() ? 'noche' : 'papel', padding: 18 }));
    }
    btn.addEventListener('click', function () {
      if (loading) return;
      loading = true;
      btn.setAttribute('aria-disabled', 'true');
      stage.style.minHeight = stage.offsetHeight + 'px';
      if (handle) { handle.destroy(); handle = null; }
      stage.setAttribute('aria-busy', 'true');
      stage.innerHTML = alpacaChart.loader({ label: box.getAttribute('data-label'), locale: box.getAttribute('data-locale') });
      setTimeout(function () {
        stage.removeAttribute('aria-busy');
        draw();
        stage.style.minHeight = '';
        loading = false;
        btn.removeAttribute('aria-disabled');
      }, 1500);
    });
    draw();
    var redraw = function () { if (!loading) draw(); };
    if (window.site && site.onTheme) site.onTheme(redraw);
    else {
      if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
      new MutationObserver(redraw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    }
  });
})();`;
