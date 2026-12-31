// Genera la galería: examples/svg/*.svg y examples/index.html (interactiva).
//   node examples/build.js
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plot, lint, bundleSource } from '../src/index.js';
import { attachSource } from '../src/interact.js';
import { FONT_CSS } from '../src/theme.js';
import { gallery, ORDER, SECTIONS_EN, NOTES_EN, slug, esc, snippet } from './gallery.js';
import { loaderDemo, loaderSnippet, loaderText, LOADER_JS } from './loader-demo.js';

const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(here, 'svg'), { recursive: true });

const cards = [];
const specsJSON = [];
for (const ex of gallery) {
  writeFileSync(join(here, 'svg', ex.id + '.svg'), plot(ex.spec));
  // Un SVG estático (tema claro) para la primera pintura; en el navegador
  // render() lo reemplaza en el tema del lector, con slider y tooltips.
  const fixedDark = ex.spec.theme === 'noche' || ex.spec.theme?.extends === 'noche';
  const svg = plot({ ...ex.spec, width: 640, padding: fixedDark ? 18 : 0 });
  const report = lint(ex.spec);
  const issues = [...report.errors, ...report.warnings];
  if (issues.length) console.warn(`[${ex.id}]`, issues.map((i) => i.message).join(' | '));
  specsJSON.push({ id: ex.id, spec: ex.spec, fixed: fixedDark || (ex.spec.theme && typeof ex.spec.theme === 'object') });
  cards.push({ section: ex.section, html: `<article class="card${fixedDark ? ' always-dark' : ''}" id="${ex.id}">
  <header><h2>${esc((NOTES_EN[ex.id] || [ex.nameEn || ex.name])[0])}</h2><p>${esc((NOTES_EN[ex.id] || [, ex.noteEn || ex.note])[1]).replace(/`([^`]+)`/g, '<code>$1</code>')}</p></header>
  <figure class="pa" data-id="${ex.id}">${svg}</figure>
  <details><summary>Show code</summary><pre><code>${esc(snippet(ex.spec))}</code></pre></details>
</article>` });
}

// La tarjeta del loader (no es un gráfico: no va en la lista de specs).
{
  const t = loaderText('en');
  cards.push({ section: 'Configuración', html: `<article class="card" id="loader">
  <header><h2>${esc(t.name)}</h2><p>${esc(t.note).replace(/`([^`]+)`/g, '<code>$1</code>')}</p></header>
  ${loaderDemo('en')}
  <details><summary>Show code</summary><pre><code>${esc(loaderSnippet('en'))}</code></pre></details>
</article>` });
}

const head = `<title>alpaca-chart</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="${FONT_CSS}">
<style>
/* Estilo Cantaria: fondo blanco, tinta azul marino, sin tarjetas; el magenta sólo en lo destacado. Dos columnas que se apilan en el teléfono. */
:root{
  --page:#FFFFFF; --card:#FFFFFF; --ink:#082959; --lede:#4A5975; --src:#66718A;
  --tint:#F4F3F1; --line:#D2CEC7; --accent:#082959;
  --dark-card:#071D40; --dark-ink:#F2F0EC; --dark-lede:#B3BED0; --dark-tint:#0E2850; --dark-accent:#F2F0EC;
  --show-l:block; --show-d:none;
  --sans:'Archivo',system-ui,-apple-system,'Segoe UI',sans-serif;
  --mono:'Chivo Mono',ui-monospace,'SFMono-Regular',Menlo,monospace;
}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){
  --page:#071D40; --card:#071D40; --ink:#F2F0EC; --lede:#B3BED0; --src:#93A2BA;
  --tint:#0E2850; --line:#35507F; --accent:#F2F0EC; --show-l:none; --show-d:block; color-scheme:dark}}
:root[data-theme="dark"]{
  --page:#071D40; --card:#071D40; --ink:#F2F0EC; --lede:#B3BED0; --src:#93A2BA;
  --tint:#0E2850; --line:#35507F; --accent:#F2F0EC; --show-l:none; --show-d:block; color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font-family:var(--sans);-webkit-font-smoothing:antialiased}
.wrap{max-width:1440px;border-top:0;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
.top{padding-block:48px 20px}
.top h1{font-size:clamp(38px,5.2vw,76px);line-height:1;font-weight:600;font-stretch:114%;letter-spacing:-.025em;margin:0 0 12px;text-wrap:balance}
.top p{font-size:18px;color:var(--lede);max-width:62ch;line-height:1.5;margin:0 0 20px}
.install{display:inline-block;font-family:var(--mono);font-size:14px;background:var(--tint);padding:10px 14px}
nav{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
nav a{font-size:16px;color:var(--ink);text-underline-offset:4px;padding:10px 12px 10px 0}
nav a:focus-visible{outline:3px solid #3A3DC1;outline-offset:3px}
main{padding-block:4px 36px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,560px),1fr));gap:56px 48px;align-items:start}
.card{--cp:0px;background:var(--card);border-top:1px solid var(--line);padding:14px 0 8px;min-width:0;color:var(--ink)}
@media (max-width:520px){.wrap{padding-left:max(10px,env(safe-area-inset-left,0px));padding-right:max(10px,env(safe-area-inset-right,0px))}}
.card.always-dark{--cp:18px;padding:18px 18px 8px;background:var(--dark-card);color:var(--dark-ink);--lede:var(--dark-lede);--tint:var(--dark-tint);--accent:var(--dark-accent);--ink:var(--dark-ink)}
.card header h2{font-size:17px;font-weight:600;margin:0 0 4px;color:var(--accent)}
.card header p{font-size:16px;line-height:1.45;color:var(--lede);margin:0 0 6px;max-width:70ch}
.card code{font-family:var(--mono);font-size:.92em}
figure.pa{margin:4px calc(-1 * var(--cp)) 0}
figure.pa svg{width:100%;height:auto;display:block}
details{margin-top:4px}
summary{cursor:pointer;font-size:16px;color:var(--ink);text-decoration:underline;text-underline-offset:4px;padding:10px 0}
summary:focus-visible{outline:3px solid #3A3DC1;outline-offset:3px}
pre{background:var(--tint);padding:20px;overflow:auto;font-size:14px;line-height:1.65;margin:4px 0 8px;color:var(--ink)}
pre code{font-family:var(--mono)}
.sec-t{font-size:36px;line-height:1.1;font-weight:600;font-stretch:110%;letter-spacing:-.02em;margin:72px 0 28px;display:flex;align-items:baseline;gap:10px}
.sec-t span{font-size:18px;font-weight:400;color:var(--src)}
footer{margin-top:72px;border-top:3px solid var(--ink);padding-block:24px 48px;color:var(--lede);font-size:16px}
</style>`;

const content = `<div class="wrap">
<section class="top">
  <h1>alpaca-chart</h1>
  <p>Beautiful charts from one JSON spec. Data and field names go in; an accessible SVG comes out, with careful typography, colorblind-safe colors and tooltips. Built so an AI agent can chart anything without thinking about design.</p>
  <span class="install">npm install alpaca-chart</span>
  <nav>${ORDER.filter((sec) => cards.some((c) => c.section === sec)).map((sec) => `<a href="#sec-${slug(sec)}">${esc(SECTIONS_EN[sec] || sec)}</a>`).join('')}</nav>
</section>
${ORDER.filter((sec) => cards.some((c) => c.section === sec)).map((sec) => `<section class="sec" id="sec-${slug(sec)}"><h2 class="sec-t">${esc(SECTIONS_EN[sec] || sec)} <span>${cards.filter((c) => c.section === sec).length}</span></h2>
<main>
${cards.filter((c) => c.section === sec).map((c) => c.html).join('\n')}
</main></section>`).join('\n')}
<footer>A project of CDIA, Faculty of Engineering, Universidad de Concepción. All data in this gallery is illustrative. Chart text uses the default Spanish (Chile) locale; set <code>locale: "en"</code> for English formats. Hover for values, drag the time sliders, and click a treemap or sunburst group to drill down. The page follows your system's light or dark mode.</footer>
</div>
<script>${(bundleSource() + '\n' + bundleSource('alpaca-chart-geo.js')).replace(/<\/(script)/gi, '<\\/$1')}</script>
<script>${LOADER_JS}</script>
<script type="application/json" id="pa-specs">${JSON.stringify(specsJSON).replace(/</g, '\\u003c')}</script>
<script>
(function () {
  var specs = JSON.parse(document.getElementById('pa-specs').textContent);
  var root = document.documentElement;
  function isDark() {
    var t = root.getAttribute('data-theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
  }
  var handles = {};
  function drawAll() {
    var dark = isDark();
    specs.forEach(function (e) {
      var fig = document.querySelector('figure.pa[data-id="' + e.id + '"]');
      if (!fig) return;
      var s = Object.assign({}, e.spec);
      if (!e.fixed) s.theme = dark ? 'noche' : 'papel';
      // El margen del gráfico es el mismo de la tarjeta: texto alineado y todo el ancho para los datos.
      if (s.padding === undefined) s.padding = e.fixed && s.theme === 'noche' ? 18 : 0;
      if (handles[e.id]) handles[e.id].destroy();
      handles[e.id] = alpacaChart.render(fig, s);
    });
  }
  drawAll();
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawAll);
  new MutationObserver(drawAll).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
</script>`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${head}
</head>
<body>
${content}
</body></html>`;

// Variante fragmento (sin <html>/<head>) para publicar como página.
const outArg = process.argv.indexOf('--fragment');
if (outArg > 0) writeFileSync(process.argv[outArg + 1], head + '\n' + content);
writeFileSync(join(here, 'index.html'), html);
console.log(`Galería: ${gallery.length} gráficos en ${ORDER.length} secciones → examples/index.html y examples/svg/`);
