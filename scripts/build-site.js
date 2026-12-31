// Genera el sitio de GitHub Pages en _site/: portada, documentación (docs/*.md
// y AGENTS.md), galería de ejemplos en vivo y playground.
//   node scripts/build-site.js            → _site/        (inglés)
//   node scripts/build-site.js --lang es  → _site/es/     (español; correr después del inglés)
//   SITE_BASE=/alpaca-chart/ node scripts/build-site.js
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plot, lint, safePlot, describe, loader, resolve as resolveSpec, TYPES, colorScaleNames, resolveColorScale } from '../src/index.js';
import { FONT_CSS, themes } from '../src/theme.js';
import { makeFormat } from '../src/format.js';
import { gallery, nameOf, noteOf, sectionName, snippet } from '../examples/gallery.js';
import { markdown, highlight, esc } from '../site/md.js';
import { planDashboard } from '../src/dashboard-node.js';
import { salesStory } from '../examples/dashboard.js';
import { homeSpecs } from '../site/home-specs.js';
import { zip } from '../site/zip.js';
import { loaderDemo, loaderSnippet, loaderText, LOADER_JS } from '../examples/loader-demo.js';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Idioma: el inglés vive en la raíz del sitio y el español en /es/, con la misma estructura.
const li = process.argv.indexOf('--lang');
const LANG = li > 0 && process.argv[li + 1] === 'es' ? 'es' : 'en';
const ES = LANG === 'es';
/** Texto en el idioma de esta compilación. */
const t = (en, es) => (ES ? es : en);
// SITE_OUT puede ser relativo al repo o absoluto (p. ej. una carpeta temporal).
const SITE_ROOT = resolve(root, process.env.SITE_OUT || '_site');
const OUT = ES ? join(SITE_ROOT, 'es') : SITE_ROOT;
const BASE = process.env.SITE_BASE || '/alpaca-chart/';
const ORIGIN = 'https://cdia-udec.github.io';
/** URL absoluta de una ruta del sitio en el idioma `lang`. */
const abs = (path, lang = LANG) => `${ORIGIN}${BASE}${lang === 'es' ? 'es/' : ''}${path}`;
const HOME = homeSpecs(LANG);
const { heroSpec, quickSpec, ganttSpec, trendSpec, exchanges, badSpec, fixedSpec, languageSpec } = HOME;
const SKILL_CMD = 'npx skills add cdia-udec/alpaca-chart';
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const REPO = 'https://github.com/cdia-udec/alpaca-chart';
const BRANCH = 'master';
const read = (p) => readFileSync(join(root, p), 'utf8');

rmSync(OUT, { recursive: true, force: true });
const write = (p, s) => { mkdirSync(dirname(join(OUT, p)), { recursive: true }); writeFileSync(join(OUT, p), s); if (p.endsWith('.html')) PAGES.push(p); };
/** Páginas HTML de esta compilación, para revisarlas al final (título, descripción, canonical, enlaces). */
const PAGES = [];
const copy = (from, to) => { mkdirSync(dirname(join(OUT, to)), { recursive: true }); copyFileSync(join(root, from), join(OUT, to)); };

// ── Recursos ───────────────────────────────────────────────────────────────
copy('dist/alpaca-chart.js', 'assets/alpaca-chart.js');
copy('dist/alpaca-chart-geo.js', 'assets/alpaca-chart-geo.js');
for (const f of ['site.css', 'site.js', 'gallery.js', 'playground.js', 'home.js']) copy('site/' + f, 'assets/' + f);
copy('schema.json', 'schema.json');
copy('AGENTS.md', 'AGENTS.md');
write('.nojekyll', '');
// La Agent Skill: el SKILL.md suelto y un .zip con la carpeta, listo para subir a la app de Claude.
// El .zip trae la biblioteca empaquetada y un ejecutor para Node: el sandbox de claude.ai no
// deja instalar paquetes de npm ni cargar scripts desde jsDelivr o unpkg.
// (npm run build copia dist/ a skills/alpaca-chart/scripts/; se lee de dist/ por si no se corrió.)
const skillMd = read('skills/alpaca-chart/SKILL.md');
write('skill/SKILL.md', skillMd);
write('skill/alpaca-chart-skill.zip', zip([
  { name: 'alpaca-chart/SKILL.md', data: skillMd },
  { name: 'alpaca-chart/scripts/plot.cjs', data: read('skills/alpaca-chart/scripts/plot.cjs') },
  { name: 'alpaca-chart/scripts/alpaca-chart.js', data: read('dist/alpaca-chart.js') },
  { name: 'alpaca-chart/scripts/alpaca-chart-geo.js', data: read('dist/alpaca-chart-geo.js') },
]));

// La skill alpaca-dashboard: su .zip trae el script que arma la página, la biblioteca y tres
// ejemplos con datos reales. Los ejemplos del sitio se construyen con ese mismo script, así que
// son exactamente lo que alguien obtiene al instalarla.
const DASH_SKILL = 'skills/alpaca-dashboard';
const DASH_EXAMPLES = [
  { id: 'us-midterms-2026', title: 'US midterms 2026', name: t('US midterm elections 2026', 'Elecciones de mitad de período en EE. UU., 2026'),
    note: t('House, Senate and governors after November 3: KPIs, the president\'s party since 1946, two maps, the closest flips and every Senate race.', 'Cámara, Senado y gobernaciones tras el 3 de noviembre: KPI, el partido del presidente desde 1946, dos mapas, los cambios más ajustados y cada carrera al Senado.') },
  { id: 'chile-desempleo-juvenil', title: 'Desempleo juvenil en Chile', name: t('Youth unemployment in Chile, 2021–2026', 'Desempleo juvenil en Chile, 2021–2026'),
    note: t('INE rolling quarters for ages 15–24 against 25–34 and the national rate, by age, sex and region, and young people neither studying nor working.', 'Trimestres móviles del INE de 15 a 24 años frente a 25 a 34 y el total nacional, por edad, sexo y región, y jóvenes que ni estudian ni trabajan.') },
  { id: 'neurips-2026', title: 'NeurIPS 2026', name: 'NeurIPS 2026',
    note: t('Submissions and acceptance since 2016, the topics and institutions of the 7,899 accepted papers, and the best paper awards.', 'Envíos y aceptación desde 2016, los temas e instituciones de los 7.899 trabajos aceptados y los premios a mejor trabajo.') },
];
{
  const files = [
    { name: 'alpaca-dashboard/SKILL.md', data: read(`${DASH_SKILL}/SKILL.md`) },
    { name: 'alpaca-dashboard/scripts/dashboard.cjs', data: read(`${DASH_SKILL}/scripts/dashboard.cjs`) },
    { name: 'alpaca-dashboard/scripts/alpaca-chart.js', data: read('dist/alpaca-chart.js') },
    { name: 'alpaca-dashboard/scripts/alpaca-chart-geo.js', data: read('dist/alpaca-chart-geo.js') },
    ...DASH_EXAMPLES.map((d) => ({ name: `alpaca-dashboard/examples/${d.id}.json`, data: read(`${DASH_SKILL}/examples/${d.id}.json`) })),
  ];
  write('skill/alpaca-dashboard-skill.zip', zip(files));
  write('skill/alpaca-dashboard/SKILL.md', files[0].data);
  if (!ES) for (const d of DASH_EXAMPLES) {
    write(`dashboard/examples/${d.id}.json`, read(`${DASH_SKILL}/examples/${d.id}.json`));
    execFileSync(process.execPath, [join(root, DASH_SKILL, 'scripts/dashboard.cjs'), join(root, DASH_SKILL, 'examples', `${d.id}.json`),
      '-o', join(OUT, 'dashboard/examples', `${d.id}.html`), '--title', d.title], { stdio: ['ignore', 'ignore', 'pipe'] });
    // Es la salida cruda de la skill (lo que recibe quien la usa); la página indexable es dashboard/<id>/.
    const f = join(OUT, 'dashboard/examples', `${d.id}.html`);
    writeFileSync(f, readFileSync(f, 'utf8').replace(/<head>/i, `<head>\n<meta name="robots" content="noindex,follow">\n<link rel="canonical" href="${abs(`dashboard/${d.id}/`)}">`));
  }
}
const DASH_SKILL_CMD = `curl -sL https://cdia-udec.github.io${BASE}skill/alpaca-dashboard-skill.zip -o /tmp/alpaca-dashboard.zip && unzip -oq /tmp/alpaca-dashboard.zip -d ~/.claude/skills`;

// ── Ejemplos: SVG estáticos claro y oscuro (miniaturas y primera pintura) ──
const isFixed = (spec) => spec.theme === 'noche' || spec.theme === 'dark' || (spec.theme && typeof spec.theme === 'object');
const typeOf = (spec) => { try { return resolveSpec(spec).type; } catch { return spec.type || 'auto'; } };
const viewBox = (svg) => { const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg); return m ? [Math.round(+m[1]), Math.round(+m[2])] : [640, 400]; };
const examples = gallery.map((ex) => {
  const fixed = isFixed(ex.spec);
  // El dibujo va al ancho de su columna, para que el texto se lea a su tamaño; una chispa de 96 px de alto quedaría como una raya.
  const tw = ex.spec.type === 'spark' ? { width: 420, height: 200, padding: 0 } : { width: 420, padding: 0 };
  const light = plot({ ...ex.spec, ...tw });
  const dark = fixed ? light : plot({ ...ex.spec, theme: 'noche', ...tw });
  write(`svg/${ex.id}.svg`, light);
  if (!fixed) write(`svg/${ex.id}-dark.svg`, dark);
  const report = lint(ex.spec);
  for (const i of [...report.errors, ...report.warnings]) console.warn(`[${ex.id}] ${i.message}`);
  return { ...ex, fixed, type: typeOf(ex.spec), size: viewBox(light), name: ES ? ex.name : nameOf(ex), note: ES ? ex.note : noteOf(ex) };
});
const exById = Object.fromEntries(examples.map((e) => [e.id, e]));
const secName = (sec) => (ES ? sec : sectionName(sec));

/** <img> claro y oscuro de un ejemplo; `p` es el prefijo relativo a la raíz. */
function pics(ex, p, { eager = false } = {}) {
  const [w, h] = ex.size;
  const attrs = `width="${w}" height="${h}" alt="${esc(ex.name)}" ${eager ? '' : 'loading="lazy" '}decoding="async"`;
  if (ex.fixed) return `<img class="ph" src="${p}svg/${ex.id}.svg" ${attrs}>`;
  return `<img class="ph only-l" src="${p}svg/${ex.id}.svg" ${attrs}><img class="ph only-d" src="${p}svg/${ex.id}-dark.svg" ${attrs}>`;
}

// ── Plantilla ──────────────────────────────────────────────────────────────
// Favicon y logo = el ícono de la alpaca (guía de marca Alpaca, assets/brand).
const ALPACA_ICON = read('site/alpaca-icon.svg');
write('favicon.svg', ALPACA_ICON);
write('assets/alpaca-icon.svg', ALPACA_ICON);

/** El cierre de cada página: hilos de lana cruda que cuelgan de la cuerda (siempre los mismos). */
const FRINGE = (() => {
  let d = '', r = 7;
  for (let x = 6; x < 1368; x += 12) { r = (r * 73 + 41) % 233; d += `M${x} 0V${17 + Math.round((r / 233) * 34)}`; }
  return `<div class="fringe"><svg aria-hidden="true" viewBox="0 0 1368 56" preserveAspectRatio="none"><path d="${d}" stroke="var(--line)" stroke-width="3" fill="none"/></svg></div>`;
})();
/** Quién lo hace: el proyecto es del CDIA; va en su propia línea, sin logo combinado. */
const CDIA = t('A project of CDIA, Faculty of Engineering, Universidad de Concepción.', 'Un proyecto del CDIA, Facultad de Ingeniería, Universidad de Concepción.');

// Primera visita con el navegador en español → la versión en español (una sola vez:
// elegir un idioma con el botón EN/ES queda guardado y manda desde ahí).
const LANG_BOOT = `<script>(function(){try{var d=document.documentElement,k='pa-lang',s=localStorage.getItem(k),a=d.getAttribute('data-alt');if(!s&&d.lang==='en'&&a&&window.top===window&&/^es\\b/i.test(navigator.language||'')&&!/[?&](lang=en|embed)/.test(location.search)){localStorage.setItem(k,'es');location.replace(a+location.hash)}}catch(e){}})()</script>`;
const THEME_BOOT = `<script>(function(){var d=document.documentElement,p='auto';try{p=localStorage.getItem('pa-theme')||'auto'}catch(e){}if(p==='light'||p==='dark')d.setAttribute('data-theme',p);d.setAttribute('data-pref',p)})()</script>`;

/** JSON-LD de una ruta de migas: [[nombre, ruta], …] desde la portada. */
const breadcrumbs = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['alpaca-chart', ''], ...items].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(path) })) });

/** Página completa. `canonical` cambia la URL canónica (por defecto, la propia); `noindex` la saca
 *  de los buscadores (y del sitemap); `md` enlaza su versión en Markdown; `jsonLd` son datos estructurados. */
function layout({ p, path = '', active = '', title, description, body, scripts = '', bodyClass = '', canonical = path, noindex = false, md = '', jsonLd = null }) {
  const nav = [['protocol', t('Protocol', 'Protocolo'), 'docs/agents.html'], ['docs', t('Docs', 'Documentación'), 'docs/'], ['examples', t('Examples', 'Ejemplos'), 'examples/'], ['dashboard', 'Dashboards', 'dashboard/'], ['playground', 'Playground', 'playground/']];
  const fullTitle = title ? `${title} · alpaca-chart` : t('alpaca-chart · charts and dashboards for AI artifacts', 'alpaca-chart · gráficos y dashboards para artifacts de IA');
  // La misma página en el otro idioma: el español cuelga de /es/.
  const other = ES ? `${p}../${path}` : `${p}es/${path}`;
  const enUrl = abs(path, 'en'), esUrl = abs(path, 'es');
  const canon = abs(canonical);
  const ld = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]).map((d) => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`).join('\n') : '';
  return `<!doctype html>
<html lang="${LANG}" data-pref="auto" data-alt="${other}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : `<link rel="canonical" href="${canon}">
<link rel="alternate" hreflang="en" href="${enUrl}">
<link rel="alternate" hreflang="es" href="${esUrl}">
<link rel="alternate" hreflang="x-default" href="${enUrl}">`}
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${path ? 'article' : 'website'}">
<meta property="og:url" content="${canon}">
<meta property="og:site_name" content="alpaca-chart">
<meta property="og:locale" content="${ES ? 'es_CL' : 'en_US'}">
<meta property="og:locale:alternate" content="${ES ? 'en_US' : 'es_CL'}">
<meta property="og:image" content="${ORIGIN}${BASE}assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(t('alpaca-chart: charts and dashboards for AI artifacts', 'alpaca-chart: gráficos y dashboards para artifacts de IA'))}">
<meta name="twitter:card" content="summary_large_image">
${md ? `<link rel="alternate" type="text/markdown" href="${md}">\n` : ''}<link rel="alternate" type="text/plain" title="llms.txt" href="${p}llms.txt">
<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#071D40" media="(prefers-color-scheme: dark)">
<link rel="icon" type="image/svg+xml" href="${p}favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONT_CSS}">
<link rel="stylesheet" href="${p}assets/site.css">
${LANG_BOOT}
${THEME_BOOT}
${ld}
</head>
<body class="${bodyClass}">
<a class="sr-only" href="#main">${t('Skip to content', 'Ir al contenido')}</a>
<header class="topbar"><div class="wrap">
  <a class="logo" href="${p || './'}"><img src="${p}assets/alpaca-icon.svg" alt="" width="30" height="30">alpaca-chart</a>
  <button class="menu-btn" type="button" aria-expanded="false" aria-controls="topnav">${t('Menu', 'Menú')}</button>
  <nav class="topnav" id="topnav" aria-label="${t('Main', 'Principal')}">
    ${nav.map(([k, label, href]) => `<a href="${p}${href}"${k === active ? ' aria-current="page"' : ''}>${label}</a>`).join('\n    ')}
    <a href="${REPO}" rel="noopener">GitHub</a>
    <a href="${other}" hreflang="${ES ? 'en' : 'es'}" lang="${ES ? 'en' : 'es'}" data-lang="${ES ? 'en' : 'es'}">${ES ? 'English' : 'Español'}</a>
  </nav>
</div></header>
<div id="main">
${body}
</div>
<footer class="foot"><div class="wrap">
  ${FRINGE}
  <div class="foot-row">
    <div><p>${CDIA}</p><p>alpaca-chart ${esc(pkg.version)}, MIT, © Carlos Navarrete. ${t('Example data is illustrative unless a source says otherwise.', 'Los datos de los ejemplos son ilustrativos, salvo que una fuente diga otra cosa.')}</p></div>
    <nav aria-label="${t('Footer', 'Pie')}"><a href="${p}docs/">${t('Docs', 'Documentación')}</a><a href="${p}llms.txt">llms.txt</a><a href="${REPO}" rel="noopener">GitHub</a><button class="link theme-btn" type="button">${t('Theme: automatic', 'Tema: automático')}</button></nav>
  </div>
</div></footer>
<script src="${p}assets/site.js"></script>
${scripts}
</body></html>
`;
}

const codeBlock = (code, lang = 'js') => `<div class="code" data-lang="${lang}"><pre><code>${highlight(code, lang)}</code></pre></div>`;
const jsonScript = (id, data) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const libScripts = (p, geo = true) => `<script src="${p}assets/alpaca-chart.js"></script>${geo ? `\n<script src="${p}assets/alpaca-chart-geo.js"></script>` : ''}`;

// ── Familias de ejemplos: un color por familia, el mismo en la portada y en la galería ──
const FAMILIES = [
  ['compare', t('Compare', 'Comparar'), ['Comparar']],
  ['time', t('Time', 'Tiempo'), ['Tiempo']],
  ['distributions', t('Distributions', 'Distribuciones'), ['Distribuciones']],
  ['relationships', t('Relationships', 'Relaciones'), ['Relaciones']],
  ['part-to-whole', t('Part to whole', 'Partes de un todo'), ['Partes de un todo']],
  ['maps', t('Maps', 'Mapas'), ['Mapas']],
  ['networks', t('Networks and flows', 'Redes y flujos'), ['Redes y flujos']],
  ['numbers', t('Plans, tables, numbers', 'Planes, tablas, números'), null],
].map(([id, name, secs], i) => ({ id, name, secs, color: themes.papel.categorical[i], dark: themes.noche.categorical[i] }));
const familyOf = (ex) => FAMILIES.find((f) => f.secs?.includes(ex.section)) || FAMILIES.at(-1);
const tick = (f) => `<span class="tick" style="--c:${f.color};--cd:${f.dark}" aria-hidden="true"></span>`;

/** Lo que el modelo escribe además de los datos y los textos (título, bajada, fuente, idioma). */
const PROSE = new Set(['data', 'compareData', 'items', 'nodes', 'edges', 'title', 'subtitle', 'source', 'locale']);
const bare = (v) => (Array.isArray(v) ? v.map(bare) : v && typeof v === 'object' ? Object.fromEntries(options(v)) : v);
const options = (spec) => Object.entries(spec).filter(([k, v]) => !PROSE.has(k) && v !== undefined && !(k === 'geo' && typeof v === 'object')).map(([k, v]) => [k, bare(v)]);
const literal = (v) => JSON.stringify(v).replace(/"(\w+)":/g, '$1: ').replace(/,(?=["\w{[])/g, ', ');

/** Un spec como lo escribiría el modelo: líneas de hasta 58 caracteres, datos abreviados. */
function callText({ spec, data = '', geo, omit = [], extra = {}, max = 52 }) {
  const lines = ['plot({'];
  let row = '';
  const flush = () => { if (row) lines.push('  ' + row); row = ''; };
  const put = (piece) => {
    if (row && (row + ' ' + piece).length > max) flush();
    row += (row ? ' ' : '') + piece;
    if (piece.length > max * 0.7) flush();
  };
  for (const [k, v] of Object.entries(spec)) {
    if (omit.includes(k)) continue;
    if (k === 'data') { if (data) { flush(); lines.push(`  data: ${data},`); } else put('data,'); continue; }
    if (k === 'geo' && typeof v === 'object') { put(geo ? `geo: ${geo},` : 'geo,'); continue; }
    if (['items', 'nodes', 'edges'].includes(k)) { put(`${k},`); continue; }
    if (PROSE.has(k)) continue;
    const s = literal(bare(v));
    put(`${k}: ${s.length > 220 ? (Array.isArray(v) ? '[…]' : '{…}') : s},`);
  }
  for (const [k, v] of Object.entries(extra)) put(`${k}: ${v},`);
  flush();
  lines[lines.length - 1] = lines.at(-1).replace(/,$/, '');
  return [...lines, '})'].join('\n');
}

// ── Documentación ──────────────────────────────────────────────────────────
// `file` es el original en inglés (base de los enlaces); `es` es su traducción en docs/es/.
// Título (único en el sitio) y descripción para buscadores de cada página, en ≤ 155 caracteres.
const DOC_META = {
  'getting-started': { seo: t('Getting started with alpaca-chart', 'Primeros pasos con alpaca-chart'),
    desc: t('Install alpaca-chart and draw your first chart from one JSON spec in Node, the browser, the CLI or an AI agent.', 'Instala alpaca-chart y dibuja tu primer gráfico con un spec JSON en Node, el navegador, la terminal o un agente de IA.') },
  charts: { seo: t('Chart reference: every type and option', 'Referencia de gráficos: cada tipo y opción'),
    desc: t('Every alpaca-chart type with its fields and options: bars, lines, maps, treemaps, sankeys, Gantt charts and seaborn-style plots.', 'Cada tipo de gráfico de alpaca-chart con sus campos y opciones: barras, líneas, mapas, treemaps, sankeys, cartas Gantt y gráficos estilo seaborn.') },
  themes: { seo: t('Themes, palettes and fonts', 'Temas, paletas y fuentes'),
    desc: t('The Alpaca look and how to change it: themes, dark mode, palettes, fonts, text scale and a custom theme for every chart.', 'El estilo Alpaca y cómo cambiarlo: temas, modo oscuro, paletas, fuentes, tamaño del texto y un tema propio para todos los gráficos.') },
  colorscales: { seo: t('Color scales for heatmaps and maps', 'Escalas de color para heatmaps y mapas'),
    desc: t('Sequential, diverging and cyclic color scales for heatmaps, maps and ramps, with every name you can pass to colorScale.', 'Escalas de color secuenciales, divergentes y cíclicas para heatmaps, mapas y rampas, con cada nombre que acepta colorScale.') },
  dashboards: { seo: t('Dashboards from one spec', 'Dashboards con un solo spec'),
    desc: t('Build a dashboard from one spec: KPIs, charts, maps and filters laid out for you, as a live page or a single HTML file.', 'Arma un dashboard con un solo spec: KPI, gráficos, mapas y filtros ordenados solos, como página viva o un solo archivo HTML.') },
  api: { seo: t('API reference: plot, safePlot, render', 'Referencia de la API: plot, safePlot, render'),
    desc: t('Every alpaca-chart function: plot, safePlot, render, describe, lint, toHTML, dashboard, toolDefinition, configure and the loader.', 'Cada función de alpaca-chart: plot, safePlot, render, describe, lint, toHTML, dashboard, toolDefinition, configure y el loader.') },
  agents: { seo: t('Guide for AI agents', 'Guía para agentes de IA'),
    desc: t('The short guide to paste into an AI agent\'s system prompt: rules, which chart type to pick and the options agents need most.', 'La guía breve para el prompt de sistema de un agente de IA: reglas, qué tipo de gráfico elegir y las opciones que más usa.') },
  rendering: { seo: t('SVG rendering and performance', 'Renderizado SVG y rendimiento'),
    desc: t('Why alpaca-chart draws SVG, how it stays fast with tens of thousands of points, and how charts stay accessible to screen readers.', 'Por qué alpaca-chart dibuja SVG, cómo sigue rápido con decenas de miles de puntos y cómo los gráficos son accesibles para lectores de pantalla.') },
};
const DOCS = [
  { slug: 'getting-started', file: 'docs/getting-started.md', label: t('Getting started', 'Primeros pasos'), group: t('Guide', 'Guía') },
  { slug: 'charts', file: 'docs/charts.md', label: t('Chart reference', 'Referencia de gráficos'), group: t('Guide', 'Guía') },
  { slug: 'themes', file: 'docs/themes.md', label: t('Themes and colors', 'Temas y colores'), group: t('Guide', 'Guía') },
  { slug: 'colorscales', file: 'docs/colorscales.md', label: t('Color scales', 'Escalas de color'), group: t('Guide', 'Guía') },
  { slug: 'dashboards', file: 'docs/dashboards.md', label: 'Dashboards', group: t('Guide', 'Guía') },
  { slug: 'api', file: 'docs/api.md', label: t('API reference', 'Referencia de la API'), group: t('Reference', 'Referencia') },
  { slug: 'agents', file: 'AGENTS.md', es: 'docs/es/agents.md', label: t('Guide for AI agents', 'Guía para agentes de IA'), group: t('Reference', 'Referencia'), title: t('Guide for AI agents', 'Guía para agentes de IA') },
  { slug: 'rendering', file: 'docs/rendering.md', label: t('SVG and performance', 'SVG y rendimiento'), group: t('Reference', 'Referencia') },
].map((d) => ({ ...d, es: d.es || d.file.replace(/^docs\//, 'docs/es/'), ...DOC_META[d.slug] }));

/** Texto de una página en el idioma del sitio. La traducción toma los anclajes del inglés,
 *  título por título, para que los enlaces `archivo.md#ancla` sigan funcionando. */
function docSource(d) {
  const en = read(d.file);
  if (!ES) return en;
  if (!existsSync(join(root, d.es))) { console.warn(`[es] falta ${d.es}: uso el inglés`); return en; }
  const ids = [...markdown(en, { link: (h) => h }).html.matchAll(/<h[1-6] id="([^"]+)"/g)].map((m) => m[1]);
  const lines = read(d.es).split('\n');
  let fence = false, k = 0;
  const heads = [];
  lines.forEach((l, i) => { if (/^\s*(```|~~~)/.test(l)) fence = !fence; else if (!fence && /^#{1,6}\s/.test(l)) heads.push(i); });
  if (heads.length !== ids.length) { console.warn(`[es] ${d.es}: ${heads.length} títulos y el inglés tiene ${ids.length}; anclajes sin fijar`); return lines.join('\n'); }
  for (const i of heads) if (!/\{#[\w-]+\}\s*$/.test(lines[i])) lines[i] = lines[i].replace(/\s*#*\s*$/, '') + ` {#${ids[k++]}}`; else k++;
  return lines.join('\n');
}
const docByFile = Object.fromEntries(DOCS.map((d) => [d.file, d]));

/** Enlace del Markdown (relativo a su archivo en el repo) → enlace del sitio desde /docs/. */
function docLink(srcFile) {
  return (href) => {
    if (/^(https?:|mailto:|#)/.test(href)) return href;
    const [path, hash = ''] = href.split('#');
    const h = hash ? '#' + hash : '';
    let rp = posix.normalize(posix.join(posix.dirname(srcFile), path));
    if (path.endsWith('/') && !rp.endsWith('/')) rp += '/';
    if (docByFile[rp]) return `${docByFile[rp].slug}.html${h}`;
    if (rp === 'README.md') return '../' + h;
    if (rp === 'schema.json' || rp === 'llms.txt') return '../' + rp;
    if (rp === 'examples/' || rp === 'examples/index.html') return '../examples/' + h;
    if (rp === 'playground/') return '../playground/' + h;
    if (/^examples\/svg\/[\w-]+\.svg$/.test(rp)) return '../svg/' + rp.slice('examples/svg/'.length);
    return `${REPO}/blob/${BRANCH}/${rp}${h}`;
  };
}

/** En la referencia de gráficos, miniaturas de los ejemplos de cada tipo. */
function examplesFor(level, text) {
  if (level !== 3) return '';
  const names = [...text.matchAll(/`([\w-]+)`/g)].map((m) => m[1]);
  const types = new Set(names.map((n) => typeOf({ type: n })).filter((t) => TYPES.includes(t)));
  const list = examples.filter((e) => types.has(e.type)).slice(0, 6);
  if (!list.length) return '';
  return `<div class="doc-ex" aria-label="${t('Examples', 'Ejemplos')}">${list.map((e) => `<a href="../examples/${e.id}.html"><span class="img">${pics(e, '../')}</span><span class="t">${esc(e.name)}</span></a>`).join('')}</div>`;
}

const sidebar = (cur) => {
  const groups = [...new Set(DOCS.map((d) => d.group))];
  return `<aside class="side" aria-label="${t('Documentation', 'Documentación')}">${groups.map((g) => `<p>${g}</p><ul>${DOCS.filter((d) => d.group === g).map((d) => `<li><a href="${d.slug}.html"${d === cur ? ' aria-current="page"' : ''}>${esc(d.label)}</a></li>`).join('')}</ul>`).join('')}
<p>${t('More', 'Más')}</p><ul><li><a href="../#skill">${t('Install the Agent Skill', 'Instalar la Agent Skill')}</a></li><li><a href="../dashboard/">${t('Dashboards', 'Dashboards')}</a></li><li><a href="../examples/">${t('Examples', 'Ejemplos')}</a></li><li><a href="../playground/">Playground</a></li><li><a href="../schema.json">schema.json</a></li></ul></aside>`;
};

/** Franjas de todas las escalas de color, agrupadas por tipo (página Color scales). */
function colorScaleGallery() {
  const groups = colorScaleNames();
  const title = { sequential: t('Sequential', 'Secuenciales'), diverging: t('Diverging', 'Divergentes'), cyclic: t('Cyclic', 'Cíclicas'), qualitative: t('Qualitative (for palette)', 'Cualitativas (para palette)') };
  return Object.entries(groups).map(([kind, names]) => `<h3 id="cs-${kind}">${title[kind]}</h3>\n<div class="cscales">${names.map((n) => {
    const cs = resolveColorScale(n);
    const bg = kind === 'qualitative'
      ? `linear-gradient(to right,${cs.stops.map((c, i) => `${c} ${(i / cs.stops.length) * 100}% ${((i + 1) / cs.stops.length) * 100}%`).join(',')})`
      : `linear-gradient(to right,${cs.stops.map((c, i) => `${c} ${(i / (cs.stops.length - 1)) * 100}%`).join(',')})`;
    return `<div class="cs"><span class="cs-bar" style="background:${bg}"></span><code>${esc(n)}</code></div>`;
  }).join('')}</div>`).join('\n');
}

for (const [i, d] of DOCS.entries()) {
  const md = markdown(docSource(d), { link: docLink(d.file), afterHeading: d.slug === 'charts' ? examplesFor : () => '' });
  let html = md.html;
  if (d.title) html = html.replace(/<h1 id="[^"]*">[\s\S]*?<\/h1>/, `<h1 id="top">${esc(d.title)}</h1>`);
  // La demo del loader va al final de su sección "Live example" (antes del próximo ###).
  if (d.slug === 'api') html = html.replace(/(<h4 id="live-example">[\s\S]*?)(?=<h3 )/, (m) => `${m}${loaderDemo(LANG)}\n`);
  if (d.slug === 'colorscales') html = html.replace(/<p>\{\{colorscales\}\}<\/p>/, colorScaleGallery());
  if (d.slug === 'agents') html = html.replace('</h1>', `</h1>\n<p>${t(`A short guide meant to be pasted into an agent's system prompt. The same text is published as plain Markdown at <a href="../AGENTS.md">AGENTS.md</a>. To have your AI follow it on its own, <a href="../#skill">install the Agent Skill</a>.`, `Una guía breve pensada para pegarla en el prompt de sistema de un agente. El mismo texto está en Markdown en <a href="agents.md">agents.md</a> (y en inglés en <a href="../AGENTS.md">AGENTS.md</a>). Para que tu IA la siga sola, <a href="../#skill">instala la Agent Skill</a>.`)}</p>`);
  const prev = DOCS[i - 1], next = DOCS[i + 1];
  const toc = md.toc.filter((t) => t.level >= 2);
  const title = d.title || md.title;
  const body = `<div class="wrap docs">
${sidebar(d)}
<article class="prose">
<div class="doc-nav-mobile field"><label for="docsel">${t('Page', 'Página')}</label><select id="docsel">${DOCS.map((x) => `<option value="${x.slug}.html"${x === d ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>
${html}
<nav class="pager" aria-label="${t('Pages', 'Páginas')}">${prev ? `<a class="prev" href="${prev.slug}.html">${t('Previous', 'Anterior')}: ${esc(prev.label)}</a>` : ''}${next ? `<a class="next" href="${next.slug}.html">${t('Next', 'Siguiente')}: ${esc(next.label)}</a>` : ''}</nav>
<p class="edit"><a href="${REPO}/blob/${BRANCH}/${ES ? d.es : d.file}" rel="noopener">${t('Edit this page on GitHub', 'Editar esta página en GitHub')}</a></p>
</article>
${toc.length > 1 ? `<nav class="toc" aria-label="${t('On this page', 'En esta página')}"><p>${t('On this page', 'En esta página')}</p><ul>${toc.map((t) => `<li><a class="l${t.level}" href="#${t.id}">${t.html}</a></li>`).join('')}</ul></nav>` : ''}
</div>`;
  write(`docs/${d.slug}.md`, docSource(d).replace(/\s*\{#[\w-]+\}\s*$/gm, ''));
  write(`docs/${d.slug}.html`, layout({ p: '../', path: `docs/${d.slug}.html`, active: d.slug === 'agents' ? 'protocol' : 'docs', title: d.seo || title, description: d.desc, body, md: `${d.slug}.md`,
    jsonLd: breadcrumbs([[t('Docs', 'Documentación'), 'docs/'], [d.label, `docs/${d.slug}.html`]]),
    scripts: d.slug === 'api' ? `${libScripts('../', false)}\n<script>${LOADER_JS}</script>` : '' }));
}

// Índice de la documentación: cada página con lo que trae.
{
  const groups = [...new Set(DOCS.map((d) => d.group))];
  const body = `<div class="wrap docs">
${sidebar(null)}
<article class="prose">
<h1 id="top">${t('Documentation', 'Documentación')}</h1>
<p>${t('Everything alpaca-chart does, one page per topic. Each page is also published as Markdown for AI agents, and <a href="../llms.txt">llms.txt</a> lists them all.', 'Todo lo que hace alpaca-chart, una página por tema. Cada página está publicada también en Markdown para agentes de IA, y <a href="../llms.txt">llms.txt</a> las lista todas.')}</p>
${groups.map((g) => `<h2>${esc(g)}</h2>\n<ul class="doc-index">${DOCS.filter((d) => d.group === g).map((d) => `<li><a href="${d.slug}.html">${esc(d.label)}</a><span>${esc(d.desc)}</span></li>`).join('')}</ul>`).join('\n')}
</article>
</div>`;
  write('docs/index.html', layout({ p: '../', path: 'docs/', active: 'docs', title: t('Documentation', 'Documentación'),
    description: t('alpaca-chart documentation: getting started, every chart type, themes, color scales, dashboards, the API and the guide for AI agents.', 'Documentación de alpaca-chart: primeros pasos, cada tipo de gráfico, temas, escalas de color, dashboards, la API y la guía para agentes de IA.'),
    body, jsonLd: breadcrumbs([[t('Docs', 'Documentación'), 'docs/']]) }));
}

// ── Galería ────────────────────────────────────────────────────────────────
// El índice es liviano: una grilla de dibujos (SVG estáticos, sin la biblioteca), cada uno con
// su código a un clic. Cada ejemplo tiene además su página, con el gráfico en vivo.
/** Texto cortado en palabra completa a `n` caracteres (descripciones para buscadores). */
const clip = (s, n = 155) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const MAP_TYPES = new Set(['choropleth', 'symbolmap', 'pointmap']);
// Tipos que en un teléfono se leen mejor con ancho mínimo y desplazamiento horizontal.
const WIDE_TYPES = new Set(['gantt', 'heatmap', 'corr', 'clustermap', 'pairplot', 'sankey', 'alluvial', 'flowchart', 'ribbon', 'bump', 'dendrogram', 'jointplot']);
const exUrl = (e) => `${e.id}.html`;
const isNight = (e) => e.fixed && (e.spec.theme === 'noche' || e.spec.theme?.extends === 'noche');
/** Un ejemplo de la grilla; `p` lleva a la raíz y `code` agrega su spec, plegado. */
const thumb = (e, p, { code = false } = {}) => {
  const f = familyOf(e);
  return `<li class="tcard${isNight(e) ? ' always-dark' : ''}" data-fam="${f.id}" data-search="${esc([e.name, e.note, e.type, e.id, secName(e.section), f.name].join(' '))}">
  <a class="tc-img" href="${exUrl(e)}" tabindex="-1" aria-hidden="true">${pics(e, p)}</a>
  <div class="tc-row">${tick(f)}<h2><a href="${exUrl(e)}">${esc(e.name)}</a></h2>${code ? `<button class="link" type="button" data-code aria-expanded="false" aria-controls="code-${e.id}">${t('See code', 'Ver código')}</button>` : ''}</div>
  ${code ? `<div id="code-${e.id}" hidden>${codeBlock(callText({ spec: e.spec }))}</div>` : ''}
</li>`;
};
{
  const p = '../';
  const lt = loaderText(LANG);
  const last = FAMILIES.at(-1);
  const loaderThumb = `<li class="tcard" data-fam="${last.id}" data-search="${esc([lt.name, lt.note, 'loader spinner loading carga'].join(' '))}">
  <div class="tc-loader">${loader({ label: t('loading', 'cargando'), locale: LANG })}</div>
  <div class="tc-row">${tick(last)}<h2><a href="${p}docs/api.html#loaderopts">${esc(lt.name)}</a></h2></div>
</li>`;
  const ids = examples.map((e) => e.id);
  const count = (f) => examples.filter((e) => familyOf(e) === f).length;
  const body = `<main class="wrap page-head">
<div class="g-head"><h1 class="h1">${t(`${examples.length} examples, each with its code.`, `${examples.length} ejemplos, cada uno con su código.`)}</h1>
<div class="field search"><label for="q">${t('Find an example', 'Buscar un ejemplo')}</label><input id="q" type="search" placeholder="${t('Type, field or idea', 'Tipo, campo o idea')}" autocomplete="off"></div></div>
<div class="tabs chips" role="group" aria-label="${t('Filter by family', 'Filtrar por familia')}">
  <button type="button" data-fam="all" aria-pressed="true">${t('All', 'Todos')} <span class="n">${examples.length}</span></button>
  ${FAMILIES.map((f) => `<button type="button" data-fam="${f.id}" aria-pressed="false">${tick(f)}${esc(f.name)} <span class="n">${count(f)}</span></button>`).join('\n  ')}
</div>
<ul class="t-grid">
${examples.map((e) => thumb(e, p, { code: true })).join('\n')}
${loaderThumb}
</ul>
<p class="empty" role="status" hidden>${t(`No example matches. Try another word, or <a href="${p}playground/">write your own in the playground</a>.`, `Ningún ejemplo coincide. Prueba otra palabra o <a href="${p}playground/">escribe el tuyo en el playground</a>.`)}</p>
</main>`;
  write('examples/index.html', layout({
    p, path: 'examples/', active: 'examples', title: t('Chart examples', 'Ejemplos de gráficos'),
    description: t(`${examples.length} chart examples with their spec: bars, lines, treemaps, maps, networks, Gantt charts, seaborn-style distributions and more.`, `${examples.length} ejemplos de gráficos con su spec: barras, líneas, treemaps, mapas, redes, cartas Gantt, distribuciones al estilo seaborn y más.`),
    jsonLd: breadcrumbs([[t('Examples', 'Ejemplos'), 'examples/']]),
    // Los enlaces viejos (examples/#id) llevan a la página del ejemplo.
    body, scripts: `<script>(function(){var h=location.hash.slice(1),ids=${JSON.stringify(ids)};if(ids.indexOf(h)>=0)location.replace(h+'.html');})()</script>\n<script src="${p}assets/gallery.js"></script>`,
  }));

  // Una página por ejemplo.
  examples.forEach((e, i) => {
    const prev = examples[(i - 1 + examples.length) % examples.length], next = examples[(i + 1) % examples.length];
    const same = examples.filter((x) => x !== e && x.type === e.type);
    const related = [...same, ...examples.filter((x) => x !== e && x.section === e.section && !same.includes(x))].slice(0, 4);
    const fam = familyOf(e);
    let alt = '';
    try { alt = describe(e.spec); } catch { /* sin descripción */ }
    const geo = MAP_TYPES.has(e.type) || !!e.spec.geo;
    const body = `<main class="wrap">
<nav class="ex-crumbs" aria-label="${t('Breadcrumb', 'Ruta')}"><a href="./">${t('Examples', 'Ejemplos')}</a><span aria-hidden="true">/</span><a href="./#${fam.id}">${esc(fam.name)}</a></nav>
<header class="ex-head">
  <h1 class="h1">${esc(e.name)}</h1>
  <p class="ex-note">${esc(e.note).replace(/`([^`]+)`/g, '<code>$1</code>')}</p>
  <p class="ex-meta"><a href="${p}playground/#ex=${e.id}">${t('Edit in the playground', 'Editar en el playground')}</a><a href="${p}docs/charts.html">${t('Chart reference', 'Referencia de gráficos')}</a>${(String(e.spec.locale || 'es').slice(0, 2) === 'en') !== !ES ? `<span class="ex-lang">${t('This example is in Spanish', 'Este ejemplo está en inglés')}</span>` : ''}</p>
</header>
<div class="ex-body">
  <figure class="pa ex-fig${isNight(e) ? ' always-dark' : ''}" id="ex-chart">${pics(e, p, { eager: true })}</figure>
  <div class="ex-side">
    <h2>Spec</h2>
    ${codeBlock(snippet(e.spec, { more: t('more rows', 'filas más') }))}
    ${alt ? `<h2>${t('What it says without seeing it', 'Lo que dice sin verlo')}</h2>\n    <p class="ex-alt">${esc(alt)}</p>\n    <p class="ex-small">${t('Written by <code>describe(spec)</code>: the same alt text the SVG carries.', 'Lo escribe <code>describe(spec)</code>: el mismo texto alternativo que lleva el SVG.')}</p>` : ''}
  </div>
</div>
${related.length ? `<section class="ex-rel"><h2>${t('Related', 'Relacionados')}</h2><ul class="t-grid">${related.map((x) => thumb(x, p)).join('\n')}</ul></section>` : ''}
<nav class="pager" aria-label="${t('Examples', 'Ejemplos')}"><a class="prev" href="${exUrl(prev)}">${t('Previous', 'Anterior')}: ${esc(prev.name)}</a><a class="next" href="${exUrl(next)}">${t('Next', 'Siguiente')}: ${esc(next.name)}</a></nav>
</main>`;
    write(`examples/${e.id}.html`, layout({
      p, path: `examples/${e.id}.html`, active: 'examples', title: `${e.name} · ${t('example', 'ejemplo')} ${e.type}`,
      // La nota (única por ejemplo) y, si queda espacio, lo que muestra el gráfico.
      description: clip(`${e.note.replace(/`/g, '')} ${e.note.length < 110 ? alt : ''}`),
      jsonLd: breadcrumbs([[t('Examples', 'Ejemplos'), 'examples/'], [e.name, `examples/${e.id}.html`]]),
      body, scripts: `${libScripts(p, geo)}\n${jsonScript('pa-spec', { spec: e.spec, fixed: e.fixed, minWidth: WIDE_TYPES.has(e.type) ? 600 : 0 })}\n<script>(function(){var d=JSON.parse(document.getElementById('pa-spec').textContent);site.mount(document.getElementById('ex-chart'),d.spec,{fixed:d.fixed,minWidth:d.minWidth});})()</script>`,
    }));
  });
}

// De un tablero, lo que decide la biblioteca y la llamada que lo pide (portada y página de dashboards).
const dashFacts = t(`<li><b>Numbers first.</b> Up to five indicators per row, computed from the data, with the change against last year and a sparkline.</li>
<li><b>Read in a Z.</b> The trend goes wide; the rest fills balanced rows of a 12-column grid.</li>
<li><b>Filters move everything.</b> One click changes every chart and every number at once.</li>
<li><b>One file.</b> It works offline, prints, and turns into a PDF.</li>`, `<li><b>Primero las cifras.</b> Hasta cinco indicadores por fila, calculados de los datos, con el cambio respecto del año anterior y una sparkline.</li>
<li><b>Se lee en Z.</b> La tendencia va a lo ancho; el resto llena filas equilibradas de una grilla de 12 columnas.</li>
<li><b>Los filtros mueven todo.</b> Un clic cambia cada gráfico y cada cifra a la vez.</li>
<li><b>Un solo archivo.</b> Funciona sin conexión, se imprime y se convierte en PDF.</li>`);
const dashCode = codeBlock(`dashboard({
  title: '${t('How are southern sales doing?', '¿Cómo van las ventas del sur?')}',
  data: sales,
  kpis: [{
    label: '${t('Sales 2025', 'Ventas 2025')}', field: 'sales', agg: 'sum',
    compare: { field: 'year', current: 2025, previous: 2024 },
    trendBy: 'month'
  }, orders, ticket, onlineShare],
  charts: [trend, map, byChannel, treemap],
  filters: ['region', 'channel']
})`);

// ── Dashboards: una galería y una página por ejemplo ───────────────────────
// La galería muestra cada dashboard vivo en miniatura (la misma página, escalada); cada
// ejemplo vive en su propia página, que baja su spec.json y lo dibuja en el navegador,
// claro u oscuro según el tema, con el loader de Alpaca mientras tanto.
{
  const story = salesStory(LANG);
  const boards = [
    { id: 'ventas-del-sur', spec: story, name: t('Southern sales, 2024–2025', 'Ventas del sur, 2024–2025'),
      kind: t('Data story', 'Reportaje'),
      note: t('The same dashboard as an article: a headline with the finding, insights computed from the data and three sections. Click a region or a channel and every chart, table and KPI follows.', 'El mismo tablero como artículo: un titular con el hallazgo, lo principal calculado de los datos y tres secciones. Haz clic en una región o un canal y todos los gráficos, tablas y KPI lo siguen.') },
    ...DASH_EXAMPLES.map((d) => ({ ...d, spec: JSON.parse(read(`${DASH_SKILL}/examples/${d.id}.json`)), skill: true, kind: t('Made with the skill', 'Hecho con la skill') })),
  ];
  for (const b of boards) {
    const plan = planDashboard(b.spec);
    const types = plan.panels.map((x) => x.spec && x.spec.type).filter(Boolean);
    const maps = types.filter((x) => ['choropleth', 'symbolmap', 'pointmap'].includes(x)).length;
    // Lo que el tablero dice, en texto: para buscadores y para quien no corre JavaScript.
    const loc = b.spec.locale || 'es';
    b.kpiText = (plan.kpis || []).map((k) => { let v = k.value; try { v = makeFormat(k.format, loc)(k.value); } catch { /* valor crudo */ } return `${k.label}: ${v}`; });
    b.findings = [...(b.spec.charts || []), ...(b.spec.sections || []).flatMap((x) => [x, ...(x.charts || [])])].map((c) => c && c.title).filter((x) => typeof x === 'string');
    b.facts = [`${(plan.kpis || []).length} KPI`, `${types.length} ${t('charts', 'gráficos')}`, maps ? `${maps} ${maps > 1 ? t('maps', 'mapas') : t('map', 'mapa')}` : '', (plan.filters || []).length ? `${plan.filters.length} ${t('filters', 'filtros')}` : '', b.spec.locale === 'en' ? 'EN' : 'ES'].filter(Boolean);
  }

  // Spec legible: las tablas largas se cortan en tres filas.
  const shortSpec = (spec) => JSON.stringify(spec, (k, v) => (k === 'data' && Array.isArray(v) && v.length > 4 ? [...v.slice(0, 3), `… ${v.length - 3} ${t('more rows', 'filas más')}`] : v), 2);
  const loading = loader({ label: t('loading data', 'cargando datos'), locale: LANG });
  const EMBED = `<script>if(/[?&]embed/.test(location.search))document.documentElement.classList.add('is-embed');if(/[?&]head/.test(location.search))document.documentElement.classList.add('is-head')</script>`;
  const DASH_PAGE_CSS = `<style>
.is-head .pa-hero h1{font-size:28px;line-height:1.2;max-width:none}.is-head .pa-body{display:flex;flex-direction:column;padding-bottom:32px}.is-head .pa-dash .pa-dfilters{order:-1;margin-top:0;border:0}
.is-head .pa-dash :is(.pa-prose,.pa-eyebrow,.pa-byline,.pa-ins,.pa-ins-note,.pa-sec,.pa-grid,.pa-tabs,.pa-dfoot,.pa-callout){display:none!important}
.is-embed .topbar,.is-embed .foot,.is-embed .dp-bar,.is-embed .dp-more{display:none}
.dp-board .pa-dash{border-top:0;background:transparent}
.dp-board .pa-wrap{padding-inline:0;max-width:none}
.is-embed .dp-board{padding-inline:clamp(20px,3vw,44px);min-height:0}.is-embed .pa-hero .pa-wrap{padding-top:clamp(20px,3vw,40px)}
.dp-pre{padding-block:40px 0}.dp-pre h1{margin:0 0 12px;font-size:clamp(28px,2.8vw,40px);line-height:1.1;font-stretch:108%;letter-spacing:-.015em}
.dp-pre p{color:var(--lede);margin:0 0 16px;max-width:70ch}.dp-pre ul{margin:0 0 12px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:4px 24px;font-size:16px;color:var(--lede)}
</style>`;

  boards.forEach((b, i) => {
    const p = '../../';
    const prev = boards[(i - 1 + boards.length) % boards.length], next = boards[(i + 1) % boards.length];
    write(`dashboard/${b.id}/spec.json`, JSON.stringify(b.spec));
    const body = `<div class="dp">
<div class="dp-bar"><div class="wrap">
  <a href="../">${t('All dashboards', 'Todos los dashboards')}</a>
  <div class="dp-act">
    <button class="link" type="button" data-open-spec aria-controls="dp-spec" aria-expanded="false">${t('See the spec', 'Ver el spec')}</button>
    <a href="spec.json" download="${b.id}.json">${t('Download the JSON', 'Descargar el JSON')}</a>
  </div>
</div></div>
<aside class="dp-spec" id="dp-spec" hidden><div class="wrap">
  <p>${b.skill ? t('The JSON the <a href="../#alpaca-dashboard">alpaca-dashboard skill</a> received. The page draws it with <code>renderDashboard(el, spec)</code>.', 'El JSON que recibió la <a href="../#alpaca-dashboard">skill alpaca-dashboard</a>. La página lo dibuja con <code>renderDashboard(el, spec)</code>.') : t('One call: <code>renderDashboard(el, spec)</code>. Long tables are cut to three rows here.', 'Una sola llamada: <code>renderDashboard(el, spec)</code>. Aquí las tablas largas se cortan en tres filas.')}</p>
  ${codeBlock(shortSpec(b.spec), 'json')}
</div></aside>
<main class="wrap dp-board" id="board" aria-busy="true">
<header class="dp-pre">
  <h1>${esc(b.spec.title || b.name)}</h1>
  ${b.spec.subtitle || b.note ? `<p>${esc(b.spec.subtitle || b.note)}</p>` : ''}
  ${b.kpiText.length ? `<ul>${b.kpiText.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  ${b.findings.length ? `<ul class="dp-find">${b.findings.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
</header>
${loading}</main>
<div class="wrap dp-more"><nav class="pager" aria-label="${t('More dashboards', 'Más dashboards')}"><a class="prev" href="../${prev.id}/">${t('Previous', 'Anterior')}: ${esc(prev.name)}</a><a class="next" href="../${next.id}/">${t('Next', 'Siguiente')}: ${esc(next.name)}</a></nav></div>
</div>`;
    write(`dashboard/${b.id}/index.html`, layout({
      p, path: `dashboard/${b.id}/`, active: 'dashboard', title: b.name,
      jsonLd: breadcrumbs([['Dashboards', 'dashboard/'], [b.name, `dashboard/${b.id}/`]]),
      description: b.note, bodyClass: 'is-dash',
      body: `${EMBED}${DASH_PAGE_CSS}${body}`,
      scripts: `${libScripts(p)}
<script>(function(){
var el=document.getElementById('board'),spec=null,handle=null;
function draw(){if(!spec)return;if(handle&&handle.destroy)handle.destroy();el.innerHTML='';handle=alpacaChart.renderDashboard(el,Object.assign({},spec,{theme:site.isDark()?'noche':'papel'}));el.removeAttribute('aria-busy');}
fetch('spec.json').then(function(r){if(!r.ok)throw new Error(r.status);return r.json();}).then(function(s){spec=s;draw();site.onTheme(draw);}).catch(function(e){el.removeAttribute('aria-busy');el.innerHTML='<p class="dp-err" role="alert"></p>';el.firstChild.textContent=${JSON.stringify(t('Could not load the dashboard: ', 'No se pudo cargar el dashboard: '))}+(e&&e.message||e);});
var b=document.querySelector('[data-open-spec]'),a=document.getElementById('dp-spec');
b.addEventListener('click',function(){a.hidden=!a.hidden;b.setAttribute('aria-expanded',String(!a.hidden));if(!a.hidden)a.scrollIntoView({block:'nearest',behavior:'smooth'});});
})();</script>`,
    }));
  });

  // La galería: el tablero de ventas entero, de qué spec sale y los demás.
  const p = '../';
  const [lead, ...others] = boards;
  const body = `<main class="page-head">
<div class="wrap duo">
  <h1 class="h1">${t('Ask for a dashboard. Get a good one.', 'Pide un dashboard. Recibe uno bueno.')}</h1>
  <p class="sub">${t('The model lists indicators, charts and filters. The library lays them out the way an analyst would, shares one color per entity across every panel, and hands back one HTML file that works offline.', 'El modelo enumera indicadores, gráficos y filtros. La biblioteca los ordena como lo haría un analista, usa un color por entidad en todos los paneles y devuelve un solo archivo HTML que funciona sin conexión.')}</p>
</div>
<div class="dg-band"><div class="wrap"><div class="dash-frame"><iframe src="${lead.id}/?embed" title="${esc(lead.name)}"></iframe></div>
<p class="more" style="margin:24px 0 0"><a href="${lead.id}/">${t('Open this dashboard on its own page', 'Abrir este dashboard en su propia página')}</a></p></div></div>
<section class="wrap sec duo" style="align-items:start">
  <div><h2 class="h2">${t('It comes from one spec.', 'Sale de un solo spec.')}</h2>
  <ul class="facts">${dashFacts}</ul>
  <p class="more" style="margin:12px 0 0"><a href="${p}docs/dashboards.html">${t('Read how it lays them out', 'Leer cómo los ordena')}</a></p></div>
  ${dashCode}
</section>
<section class="wrap sec">
  <h2 class="h2">${t('Three more, with real data.', 'Tres más, con datos reales.')}</h2>
  <ul class="dg-grid">
${others.map((b) => `  <li class="dg-card">
    <div class="dg-shot" aria-hidden="true"><iframe src="${b.id}/?embed" tabindex="-1" loading="lazy" title=""></iframe></div>
    <h3 class="h3"><a href="${b.id}/">${esc(b.name)}</a></h3>
    <p>${esc(b.note)}</p>
    <p class="dg-facts">${b.facts.map(esc).join(', ')}</p>
  </li>`).join('\n')}
  </ul>
</section>
<section class="band night" id="alpaca-dashboard"><div class="wrap duo" style="align-items:start">
  <div><h2 class="h2">${t('Make your own with the skill.', 'Haz el tuyo con la skill.')}</h2>
  <p class="sub" style="margin-top:24px">${t('Install alpaca-dashboard, ask your assistant for a dashboard, and it writes the spec, builds this same kind of page and publishes it as a claude.ai Artifact.', 'Instala alpaca-dashboard, pídele un dashboard a tu asistente y escribe el spec, arma esta misma clase de página y la publica como Artifact de claude.ai.')}</p>
  <p style="margin:32px 0 0"><a class="btn" href="${p}skill/alpaca-dashboard-skill.zip" download="alpaca-dashboard-skill.zip">${t('Download the skill', 'Descargar la skill')}</a></p></div>
  <ul class="facts" style="margin-top:0">
    <li><b>Claude Code</b><code>${esc(DASH_SKILL_CMD)}</code><br><button class="copy" type="button" data-copy="${esc(DASH_SKILL_CMD)}">${t('Copy the command', 'Copiar el comando')}</button></li>
    <li><b>${t('Claude app', 'App de Claude')}</b>${t('Download the .zip and upload it in Settings, Capabilities, Skills.', 'Descarga el .zip y súbelo en Configuración, Capacidades, Skills.')}</li>
    <li><b>${t('Then', 'Luego')}</b>${t('Ask for it in your own words: “a dashboard of youth unemployment in Chile”.', 'Pídelo con tus palabras: “un dashboard del desempleo juvenil en Chile”.')}</li>
  </ul>
</div></section>
</main>`;
  write('dashboard/index.html', layout({
    p, path: 'dashboard/', active: 'dashboard', title: t('Dashboard examples', 'Ejemplos de dashboards'),
    jsonLd: breadcrumbs([['Dashboards', 'dashboard/']]),
    description: t('Live dashboards built from one spec with alpaca-chart: KPIs, trends, maps and filters that move every chart at once.', 'Dashboards vivos hechos con un solo spec de alpaca-chart: KPI, tendencias, mapas y filtros que mueven todos los gráficos a la vez.'),
    body, bodyClass: 'to-band',
    // Cada miniatura es la página real a 1280 px de ancho, escalada.
    scripts: `<script>(function(){document.querySelectorAll('.dg-shot').forEach(function(b){var f=b.querySelector('iframe');function fit(){f.style.transform='scale('+(b.clientWidth/1280)+')';}fit();if(window.ResizeObserver)new ResizeObserver(fit).observe(b);});})();</script>`,
  }));
}

// ── Playground ─────────────────────────────────────────────────────────────
{
  const p = '../';
  const presets = [
    { id: 'quick-start', name: t('Bars with a highlight', 'Para empezar'), section: t('Start here', 'Empieza aquí'), spec: quickSpec },
    { id: 'hero', name: t('Treemap with a time slider', 'Treemap con slider de tiempo'), section: t('Start here', 'Empieza aquí'), spec: heroSpec },
    { id: 'gantt-en', name: t('Gantt chart', 'Carta Gantt'), section: t('Start here', 'Empieza aquí'), spec: ganttSpec },
    { id: 'geojson-en', name: t('Your own GeoJSON', 'Tu propio GeoJSON'), section: t('Start here', 'Empieza aquí'), spec: languageSpec },
    { id: 'trend-en', name: t('Lines with a highlight', 'Líneas con una destacada'), section: t('Start here', 'Empieza aquí'), spec: trendSpec },
    ...examples.map((e) => ({ id: e.id, name: e.name, section: secName(e.section), spec: e.spec })),
  ];
  // Geometrías propias fuera del editor: el spec dice geo: "file:nombre.geojson".
  const geoFiles = {};
  for (const x of presets) if (x.spec.geo && typeof x.spec.geo === 'object') {
    const name = `${x.id}.geojson`;
    geoFiles[name] = x.spec.geo;
    x.spec = { ...x.spec, geo: 'file:' + name };
  }
  const groups = [...new Set(presets.map((x) => x.section))];
  const quick = [['quick-start', t('Bars with highlight', 'Barras con destacado')], ['crestas', 'Ridgeline'], ['corriente', 'Streamgraph']];
  const body = `<main class="wrap pg-head">
<div class="duo"><h1 class="h1">${t('Write a spec. Watch it draw.', 'Escribe un spec. Mira cómo se dibuja.')}</h1>
<p class="sub">${t('Edit the JSON on the left. The chart, the alt text and any fix appear as you type.', 'Edita el JSON de la izquierda. El gráfico, el texto alternativo y cada corrección aparecen mientras escribes.')}</p></div>
<div class="pg-tabs">
  <div class="tabs" id="quick" role="group" aria-label="${t('Example', 'Ejemplo')}">${quick.map(([id, name]) => `<button type="button" data-ex="${id}" aria-pressed="false">${esc(name)}</button>`).join('')}</div>
  <div class="field"><label for="preset">${t('Another example', 'Otro ejemplo')}</label><select id="preset"><option value="">${t('Your own spec', 'Tu propio spec')}</option>${groups.map((g) => `<optgroup label="${esc(g)}">${presets.filter((x) => x.section === g).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></div>
  <div class="tabs theme" id="pg-theme" role="group" aria-label="${t('Theme', 'Tema')}"><button type="button" data-mode="light" aria-pressed="true">${t('Light', 'Claro')}</button><button type="button" data-mode="dark" aria-pressed="false">${t('Dark', 'Oscuro')}</button></div>
</div>
<div class="pg-page">
<section class="pg-editor" aria-label="${t('Spec editor', 'Editor del spec')}">
  <label for="spec">${t('Spec (JSON)', 'Spec (JSON)')}</label>
  <textarea id="spec" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="hint"></textarea>
  <div class="pg-row"><button class="link" type="button" id="format">${t('Tidy the JSON', 'Ordenar el JSON')}</button><button class="link" type="button" id="geo-btn">${t('Insert GeoJSON', 'Insertar GeoJSON')}</button><button class="link" type="button" id="share">${t('Copy the link', 'Copiar el enlace')}</button></div>
  <input type="file" id="geo-file" accept=".json,.geojson,.topojson,application/json,application/geo+json" hidden>
</section>
<section class="pg-out" aria-label="${t('Result', 'Resultado')}"><div class="pg-panel" id="panel"><figure class="pa" id="chart"></figure></div></section>
</div>
<div class="pg-foot">
  <div><div id="msgs" aria-live="polite"></div></div>
  <div><p class="pg-desc" id="desc"></p>
  <p style="margin:24px 0 0"><button class="btn" type="button" id="download">${t('Download the SVG', 'Descargar el SVG')}</button></p>
  <p class="pg-desc" id="hint" style="margin-top:24px">${t('JSON or a JavaScript object; <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with <kbd>Enter</kbd> redraws at once. Drop a <code>.geojson</code> or <code>.topojson</code> file on the editor to map your own shapes: it stays in the page and the spec names it as <code>geo: "file:name.geojson"</code>.', 'JSON o un objeto de JavaScript; <kbd>Ctrl</kbd> o <kbd>⌘</kbd> con <kbd>Enter</kbd> redibuja al instante. Suelta un archivo <code>.geojson</code> o <code>.topojson</code> sobre el editor para mapear tus propias formas: queda en la página y el spec lo nombra como <code>geo: "file:nombre.geojson"</code>.')}</p></div>
</div>
</main>`;
  write('playground/index.html', layout({
    p, path: 'playground/', active: 'playground', title: t('Playground', 'Playground en vivo'), noindex: true,
    description: t('Edit an alpaca-chart spec and see the chart, its alt text and the linter’s suggestions live.', 'Edita un spec de alpaca-chart y mira en vivo el gráfico, su texto alternativo y las sugerencias del linter.'),
    body, scripts: `${libScripts(p)}\n${jsonScript('pa-presets', presets)}\n${jsonScript('pa-geo-files', geoFiles)}\n<script src="${p}assets/playground.js"></script>`,
  }));
}

// ── Portada ────────────────────────────────────────────────────────────────
{
  const p = '';
  const { ruleSpecs, dyeSpecs, trioSpecs } = HOME;
  // Cada gráfico de la portada se dibuja aquí y home.js lo vuelve a montar en vivo.
  const live = {};
  const fig = (id, spec, { width = 640, cls = '', fixed = false } = {}) => {
    live[id] = { spec: { padding: 0, ...spec }, fixed };
    return `<figure class="pa${cls ? ' ' + cls : ''}" data-live="${id}">${plot({ padding: 0, ...spec, width })}</figure>`;
  };
  const kB = (spec) => makeFormat({ decimals: 0 }, LANG)(Math.max(1, Math.round(safePlot(spec).svg.length / 1000)));

  // Un hilo por ejemplo: el largo es lo que escribe el modelo; los nudos, las opciones que fija.
  const threads = examples.map((e) => {
    const opts = options(e.spec);
    return { e, f: familyOf(e), k: opts.length, l: opts.reduce((n, [k, v]) => n + `${k}: ${literal(v)}`.length + 2, 0) };
  }).sort((a, b) => a.l - b.l);
  const median = threads[Math.floor((threads.length - 1) / 2)].l, longest = threads.at(-1).l;
  const scale = Math.min(1.15, 440 / longest);
  const thread = ({ e, f, k, l }, i) => `<a href="examples/${e.id}.html" tabindex="-1" style="--c:${f.color};--cd:${f.dark};--h:${Math.round(l * scale)}px;--d:${i * 4}ms" data-n="${esc(e.name)}" data-t="${esc(e.type)}" data-l="${l}" data-k="${k}"><i>${Array.from({ length: k }, (_, j) => `<b style="--k:${Math.round(((j + 1) / (k + 1)) * 1000) / 10}%"></b>`).join('')}</i></a>`;

  // La conversación: la pregunta, la llamada y el gráfico.
  const talks = exchanges.map((x, i) => `<div class="talk" data-panel="${x.id}"${i ? ' hidden' : ''}>
  <div><p class="ask">${esc(x.ask)}</p>
  <p class="then">${t('The model answers with this call:', 'El modelo responde con esta llamada:')}</p>
  ${codeBlock(callText({ ...x, max: 38 }))}
  <p class="back">${t(`alpaca-chart returns the SVG, ${kB(x.spec)} kB, and its alt text.`, `alpaca-chart devuelve el SVG, de ${kB(x.spec)} kB, y su texto alternativo.`)}</p></div>
  ${fig(x.id, x.spec, { width: 800 })}
</div>`).join('\n');

  // El ciclo de reparación, con la respuesta real de la biblioteca.
  const bad = safePlot(badSpec);
  const badCall = `plot({
  type: "donut",
  data: /* 11 ${t('rows', 'filas')}: city, stores */,
  label: "city",
  value: "store_count"
})`;
  const badResp = `{
  ok: ${bad.ok}, svg: null,
${['errors', 'warnings'].filter((k) => bad[k].length).map((k) => `  ${k}: [{
    message: ${JSON.stringify(bad[k][0].message)},
    fix: ${JSON.stringify(bad[k][0].fix)}
  }]`).join(',\n')}
}`;
  const badHtml = codeBlock(badCall).replace(/(<span class="t-s">)((?:&quot;|")store_count(?:&quot;|"))/, '$1<span class="bad">$2</span>');

  const DYES = [['eight', t('Eight colors', 'Ocho colores')], ['wool', t('Raw wool', 'Lana cruda')], ['one', t('One in cochineal', 'Una en cochinilla')]];
  const TRIO = [['crestas', 'ridgeline'], ['hexagonos', 'hexbin'], ['sunburst', 'sunburst']];
  const RULES = [
    ['only', t('Only what you ask for', 'Sólo lo que pides'), t('The data and the fields are a whole chart. Title, subtitle and source appear when you write them.', 'Los datos y los campos ya son un gráfico completo. El título, la bajada y la fuente aparecen cuando los escribes.')],
    ['axis', t('One axis, always', 'Un eje, siempre'), t('Dual axes invent correlations. Different units are rebased to 100, or drawn as panels on a shared scale.', 'El doble eje inventa correlaciones. Las unidades distintas se llevan a base 100 o se dibujan en paneles con la misma escala.')],
    ['labels', t('Labels where the eye is', 'Etiquetas donde mira el ojo'), t('Lines are named at their ends. Names that collide are spread apart and tied to their point.', 'Las líneas se nombran en su extremo. Los nombres que chocan se separan y quedan unidos a su punto.')],
    ['entity', t('Color follows the entity', 'El color sigue a la entidad'), t('Mining leaves, and fruit and salmon keep their colors. A filter never repaints what stays.', 'Sale la minería, y la fruta y el salmón conservan su color. Un filtro nunca repinta lo que queda.')],
    ['doubt', t('Honest about uncertainty', 'Honesto con la incertidumbre'), t('Estimates keep their color and turn hatched, over a band that says where the known figures end.', 'Las estimaciones conservan su color y se rayan, sobre una banda que dice dónde terminan las cifras conocidas.')],
    ['alt', t('Readable without seeing it', 'Se lee sin verlo'), t('Every chart is a light SVG that also carries this sentence for screen readers, and for the model itself.', 'Cada gráfico es un SVG liviano que lleva además esta frase para lectores de pantalla, y para el propio modelo.')],
  ];
  const ruleBody = (id) => (id === 'alt' ? `<blockquote>${t('“', '“')}${esc(describe(ruleSpecs.only[0]))}${t('”', '”')}</blockquote>`
    : ruleSpecs[id].map((s, i) => fig(`${id}-${i}`, s, { width: 400 })).join(''));

  const integ = {
    claude: `import Anthropic from '@anthropic-ai/sdk';
import { safePlot, toolDefinition } from 'alpaca-chart';

const client = new Anthropic();
const res = await client.messages.create({
  model: process.env.ANTHROPIC_MODEL,
  max_tokens: 4096,
  tools: [toolDefinition()],   ${t('// the whole protocol, as JSON Schema', '// todo el protocolo, como JSON Schema')}
  messages: [{ role: 'user', content: '${t('Chart service times per clinic: …', 'Grafica los tiempos de atención por clínica: …')}' }],
});

const call = res.content.find((b) => b.type === 'tool_use');
const { ok, svg, description, errors } = safePlot(call.input);
${t('// Never throws. If !ok, return errors as the tool result:\n// each one carries a fix, and the model calls again.', '// Nunca lanza errores. Si !ok, devuelve errors como resultado:\n// cada uno trae un fix y el modelo vuelve a llamar.')}`,
    openai: `import OpenAI from 'openai';
import { safePlot, toolDefinition } from 'alpaca-chart';

const client = new OpenAI();
const res = await client.chat.completions.create({
  model: process.env.OPENAI_MODEL,
  tools: [toolDefinition({ flavor: 'openai' })],
  messages: [{ role: 'user', content: '${t('Map unemployment by region: …', 'Mapea el desempleo por región: …')}' }],
});

const call = res.choices[0].message.tool_calls[0];
const result = safePlot(JSON.parse(call.function.arguments));`,
    browser: `<script src="https://unpkg.com/alpaca-chart/dist/alpaca-chart.js"></script>
<div id="chart"></div>
<script>
  ${t('// Tooltips, drill-down and map zoom come by default.', '// Los tooltips, el drill-down y el zoom en mapas vienen incluidos.')}
  alpacaChart.render('#chart', {
    type: 'line',
    data, x: 'month', y: 'sales', series: 'region',
  });
</script>`,
    cli: `npx alpaca-chart spec.json -o chart.svg
npx alpaca-chart specs.json -o report.html
npx alpaca-chart spec.json --lint
npx alpaca-chart --tool   ${t('# the tool definition', '# la definición de la herramienta')}`,
  };
  const INTEG_TABS = [['claude', 'Claude', 'js'], ['openai', 'OpenAI', 'js'], ['browser', t('Browser', 'Navegador'), 'html'], ['cli', 'CLI', 'sh']];
  /** Pestañas con sus paneles: el botón `data-tab` muestra el `[data-panel]` del mismo nombre. */
  const tabs = (items, label) => `<div class="tabs" role="group" aria-label="${label}">${items.map(([id, name], i) => `<button type="button" data-tab="${id}" aria-pressed="${!i}">${esc(name)}</button>`).join('')}</div>`;

  const body = `<main>
<div class="wrap">
<section class="hero">
  <div class="threads" id="threads" role="img" aria-label="${t(`${threads.length} threads hanging from a cord, one per live example. Each length is the number of characters a model writes for it, besides the data and the text: the median is ${median} and the longest is ${longest}.`, `${threads.length} hilos que cuelgan de una cuerda, uno por ejemplo en vivo. El largo de cada uno es cuántos caracteres escribe el modelo, además de los datos y los textos: la mediana es ${median} y el más largo tiene ${longest}.`)}">${threads.map(thread).join('')}</div>
  <h1>${t('Charts are a language. Now AI speaks it.', 'Los gráficos son un lenguaje. Ahora la IA lo habla.')}</h1>
</section>
<section class="start" aria-label="${t('Get started', 'Para empezar')}">
  <div>
    <p class="lead">${t('The model says what a chart means: the data, the role of each field, the unit. The library answers with a finished, accessible chart, or with the exact fix it needs.', 'El modelo dice lo que un gráfico significa: los datos, el rol de cada campo, la unidad. La biblioteca responde con un gráfico terminado y accesible, o con la corrección exacta que le falta.')}</p>
    <div class="act"><a class="btn" href="#skill">${t('Install the skill', 'Instalar la skill')}</a><span class="cmd"><code>npm install alpaca-chart</code><button class="copy" type="button" data-copy="npm install alpaca-chart">${t('Copy', 'Copiar')}</button></span></div>
  </div>
  <div>
    <p class="cap" id="cap"><b>${t(`Each thread is one of the ${threads.length} live examples.`, `Cada hilo es uno de los ${threads.length} ejemplos en vivo.`)}</b> ${t(`Its length is what the model writes besides the data and the text; its knots, the options it sets. Half need ${median} characters or fewer.`, `Su largo es lo que escribe el modelo además de los datos y los textos; sus nudos, las opciones que fija. La mitad necesita ${median} caracteres o menos.`)}</p>
    <div class="fams">${FAMILIES.map((f) => `<span>${tick(f)}${esc(f.name)}</span>`).join('')}</div>
  </div>
</section>

<section class="sec" id="protocol" data-tabs>
  <div class="duo"><h2 class="h2">${t('One message each way. No pixels.', 'Un mensaje de ida y uno de vuelta. Sin píxeles.')}</h2>
  <p class="sub">${t('A model is good at knowing what the data says and bad at placing tick labels. So the protocol asks only for meaning, and keeps the craft on this side of the wire.', 'Un modelo es bueno para saber qué dicen los datos y malo para ubicar las etiquetas de un eje. Por eso el protocolo le pide sólo el significado y deja el oficio de este lado.')}</p></div>
  <div style="margin-top:40px">${tabs(exchanges.map((x) => [x.id, x.label]), t('Examples', 'Ejemplos'))}</div>
  ${talks}
</section>
</div>

<section class="band"><div class="wrap">
  <div class="duo"><h2 class="h2">${t('When a call is wrong, the answer is the fix.', 'Si la llamada viene mal, la respuesta es la corrección.')}</h2>
  <p class="sub">${t('<code>safePlot</code> never throws. Every issue carries a fix written for a model to read, so the second call is usually the last one.', '<code>safePlot</code> nunca lanza errores. Cada problema trae una corrección escrita para que la lea un modelo, así que la segunda llamada suele ser la última.')}</p></div>
  <ol class="steps">
    <li><h3 class="h3">1. ${t('Say', 'Decir')}</h3><p>${t('A wrong field name and an 11-slice donut: two classic mistakes.', 'Un campo mal escrito y una dona de 11 partes: dos errores clásicos.')}</p>${badHtml}</li>
    <li><h3 class="h3">2. ${t('Check and repair', 'Revisar y corregir')}</h3><p>${t('The library validates before it draws, and says exactly what to change.', 'La biblioteca valida antes de dibujar y dice exactamente qué cambiar.')}</p>${codeBlock(badResp)}</li>
    <li><h3 class="h3">3. ${t('Show', 'Mostrar')}</h3><p>${t('The second call comes back as a chart that makes the point.', 'La segunda llamada vuelve como un gráfico que dice lo que importa.')}</p>${fig('fixed', { ...fixedSpec, background: false }, { width: 420 })}</li>
  </ol>
</div></section>

<section class="sec" id="color" data-tabs>
  <div class="wrap duo"><h2 class="h2">${t('Undyed until it matters.', 'Sin teñir, hasta que importa.')}</h2>
  <div><p class="sub">${t('Series wear eight colors in a fixed order, so neighbors stay apart for people with color blindness too. When one thing matters, the rest goes back to raw wool and only that one is dyed in cochineal.', 'Las series usan ocho colores en un orden fijo, para que las vecinas se distingan también con daltonismo. Cuando una cosa importa, el resto vuelve a la lana cruda y sólo esa se tiñe de cochinilla.')}</p>
  <div style="margin-top:20px">${tabs(DYES, t('Color of the chart below', 'Color del gráfico de abajo')).replace('class="tabs"', 'class="tabs bare"')}</div></div></div>
  <div class="wrap dyes">${DYES.map(([id], i) => `<div data-panel="${id}"${i ? ' hidden' : ''}>${fig('dye-' + id, dyeSpecs[id], { width: 1344 })}</div>`).join('')}</div>
</section>

<section class="wrap sec" id="gallery">
  <h2 class="h2" style="font-size:clamp(38px,5.6vw,80px);line-height:1;max-width:12.5em">${t('Drawn by the library, not guessed by the model.', 'Dibujado por la biblioteca, no adivinado por el modelo.')}</h2>
  <p class="sub" style="margin-top:28px">${t('Every chart here came from a spec of a few lines. Sorting, labeling, color, spacing and the mobile layout were decided on this side.', 'Cada gráfico salió de un spec de pocas líneas. El orden, las etiquetas, el color, los espacios y la versión para teléfono se decidieron de este lado.')}</p>
  <div class="trio">${TRIO.map(([id, type]) => `<div>${fig(type, trioSpecs(exById[id].spec, id), { width: 416 })}<figcaption>type: "${type}"</figcaption></div>`).join('')}</div>
  <div class="closer"><p class="h3">${t(`Name one of ${TYPES.length} types, or leave it out and the library infers it from the data.`, `Nombra uno de los ${TYPES.length} tipos, o déjalo fuera y la biblioteca lo deduce de los datos.`)}</p><a class="more" href="examples/">${t(`See the ${examples.length} live examples`, `Ver los ${examples.length} ejemplos en vivo`)}</a></div>
</section>

<section class="band night" id="maps"><div class="wrap geo">
  <div><h2 class="h2">${t('Bring your own geometry.', 'Trae tu propia geometría.')}</h2>
  <p class="sub" style="margin-top:24px">${t('Chile, the United States and the world come built in. Anything else is one field away: comunas, school districts, sales territories, a campus, a floor plan.', 'Chile, Estados Unidos y el mundo vienen incluidos. Todo lo demás está a un campo de distancia: comunas, distritos escolares, zonas de venta, un campus, un plano.')}</p>
  <ul class="facts inline">${t(`<li><b>Any shape in <code>geo</code>.</b> GeoJSON, TopoJSON, or a URL in the browser.</li>
  <li><b>Layers on top.</b> Markers by longitude and latitude; rivers, routes or borders as lines.</li>
  <li><b>Your framing.</b> Zoom to a few regions or a box, in projections from Mercator to UTM meters.</li>`, `<li><b>Cualquier forma en <code>geo</code>.</b> GeoJSON, TopoJSON o una URL en el navegador.</li>
  <li><b>Capas encima.</b> Marcadores por longitud y latitud; ríos, rutas o límites como líneas.</li>
  <li><b>Tu encuadre.</b> Acerca a unas pocas regiones o a un recuadro, en proyecciones desde Mercator hasta UTM en metros.</li>`)}</ul></div>
  ${fig('geo', { ...languageSpec, layers: undefined, height: 530, colors: { [t('Spanish', 'Español')]: themes.noche.dim }, theme: 'noche', background: false }, { width: 600, fixed: true })}
</div></section>

<section class="wrap sec" id="rules">
  <div class="duo"><h2 class="h2">${t('Rules the model can’t break.', 'Reglas que el modelo no puede romper.')}</h2>
  <p class="sub">${t('Agents reach for dual axes, twelve-slice pies and titles that say nothing. Here the good decision is the only one available.', 'Los agentes tienden al doble eje, a las tortas de doce partes y a los títulos que no dicen nada. Aquí la buena decisión es la única disponible.')}</p></div>
  <div class="rules">${RULES.map(([id, h, text]) => `<div><div class="see${ruleSpecs[id]?.length > 1 ? ' two' : ''}">${ruleBody(id)}</div><h3 class="h3">${esc(h)}</h3><p>${esc(text)}</p></div>`).join('\n')}</div>
</section>

<section class="band" id="dashboards"><div class="wrap">
  <div class="duo"><h2 class="h2">${t('Ask for a dashboard. Get a good one.', 'Pide un dashboard. Recibe uno bueno.')}</h2>
  <div><p class="sub">${t('The model lists indicators, charts and filters. The library lays them out the way an analyst would and hands back one HTML file that works offline.', 'El modelo enumera indicadores, gráficos y filtros. La biblioteca los ordena como lo haría un analista y devuelve un solo archivo HTML que funciona sin conexión.')}</p>
  <p class="more" style="margin:16px 0 0"><a href="dashboard/">${t('See the whole dashboard', 'Ver el dashboard completo')}</a></p></div></div>
  <div class="dash-frame"><iframe src="dashboard/ventas-del-sur/?embed&amp;head" title="${t('Live dashboard built with alpaca-chart', 'Dashboard en vivo hecho con alpaca-chart')}" loading="lazy" style="height:560px"></iframe></div>
</div></section>

<section class="band night" id="skill" style="margin-top:0"><div class="wrap duo" style="align-items:start">
  <div><h2 class="h2">${t('Let your agent show, not just tell.', 'Que tu agente muestre, no sólo cuente.')}</h2>
  <p class="sub" style="margin-top:24px">${t('Install the skill once. From then on your assistant uses alpaca-chart for every chart, map, table and dashboard, and checks for a newer release before it starts.', 'Instala la skill una vez. Desde ahí tu asistente usa alpaca-chart en cada gráfico, mapa, tabla y dashboard, y revisa si hay una versión nueva antes de empezar.')}</p>
  <p style="margin:32px 0 0"><a class="btn" href="skill/alpaca-chart-skill.zip" download="alpaca-chart-skill.zip">${t('Install the skill', 'Instalar la skill')}</a></p>
  <ul class="facts">
    <li><b>Claude Code, Cursor, Codex</b><span class="cmd"><code>${SKILL_CMD}</code><button class="copy" type="button" data-copy="${SKILL_CMD}">${t('Copy', 'Copiar')}</button></span></li>
    <li><b>${t('Claude app', 'App de Claude')}</b>${t('Download the .zip and upload it in Settings, Capabilities, Skills.', 'Descarga el .zip y súbelo en Configuración, Capacidades, Skills.')}</li>
    <li><b>${t('Any other AI', 'Cualquier otra IA')}</b>${t('Paste <a href="skill/SKILL.md">SKILL.md</a> into its instructions.', 'Pega <a href="skill/SKILL.md">SKILL.md</a> en sus instrucciones.')}</li>
    <li><b>Dashboards</b>${t('<a href="dashboard/#alpaca-dashboard">alpaca-dashboard</a> builds a whole one as a claude.ai Artifact.', '<a href="dashboard/#alpaca-dashboard">alpaca-dashboard</a> arma uno completo como Artifact de claude.ai.')}</li>
  </ul></div>
  <div data-tabs>${tabs(INTEG_TABS, t('Runtime', 'Entorno'))}
  ${INTEG_TABS.map(([k, , lang], i) => `<div data-panel="${k}"${i ? ' hidden' : ''}>${codeBlock(integ[k], lang)}</div>`).join('\n  ')}
  <p style="margin:28px 0 0">${t('The guide for agents: <a href="docs/agents.html">as a page</a>, as <a href="AGENTS.md">AGENTS.md</a> and as <a href="llms.txt">llms.txt</a>.', 'La guía para agentes: <a href="docs/agents.html">en una página</a>, en <a href="AGENTS.md">AGENTS.md</a> y en <a href="llms.txt">llms.txt</a>.')}</p></div>
</div></section>
</main>`;
  write('index.html', layout({
    p, path: '', active: '', title: '', bodyClass: 'to-band',
    description: t('An open protocol for AI agents to speak in charts: the model sends one JSON spec, alpaca-chart returns a finished, accessible SVG or the exact fix it needs.', 'Un protocolo abierto para que los agentes de IA hablen en gráficos: el modelo envía un spec JSON y alpaca-chart devuelve un SVG terminado y accesible, o la corrección exacta que le falta.'),
    body,
    jsonLd: [
      { '@context': 'https://schema.org', '@type': 'WebSite', name: 'alpaca-chart', url: abs(''), inLanguage: LANG },
      { '@context': 'https://schema.org', '@type': 'SoftwareSourceCode', name: 'alpaca-chart', description: pkg.description, url: abs(''),
        codeRepository: REPO, programmingLanguage: 'JavaScript', runtimePlatform: 'Node.js, browser', license: 'https://opensource.org/licenses/MIT',
        version: pkg.version, keywords: pkg.keywords.join(', '), author: { '@type': 'Person', name: 'Carlos Navarrete' },
        publisher: { '@type': 'Organization', name: t('CDIA, Faculty of Engineering, Universidad de Concepción', 'CDIA, Facultad de Ingeniería, Universidad de Concepción') } },
    ],
    scripts: `${libScripts(p, false)}\n${jsonScript('pa-home', live)}\n<script src="${p}assets/home.js"></script>`,
  }));
}

// ── 404 (solo en la raíz: GitHub Pages usa un único 404.html) ───────────────
if (!ES) write('404.html', layout({
  p: BASE, title: 'Page not found', description: 'Page not found.', noindex: true,
  body: `<main class="wrap page-head"><h1 class="h1">This page is not here.</h1><p class="sub" style="margin-top:24px">Try the <a href="${BASE}docs/">documentation</a>, the <a href="${BASE}examples/">examples</a> or the <a href="${BASE}">home page</a>.</p></main>`,
}));

// ── Para agentes y buscadores: llms.txt, sitemap.xml y robots.txt ─────────
{
  const docLine = (d) => `- [${d.label}](${abs(`docs/${d.slug}.md`)}): ${d.desc}`;
  const order = [DOCS.find((d) => d.slug === 'agents'), ...DOCS.filter((d) => d.slug !== 'agents')];
  write('llms.txt', `# alpaca-chart

> ${t(pkg.description, 'La biblioteca de gráficos para artifacts de IA, con el estilo Alpaca: entra un spec JSON y sale un SVG, una página o un dashboard terminado y accesible. Barras, líneas, cartas Gantt, treemaps, sankeys, mapas desde cualquier GeoJSON/TopoJSON, redes y gráficos al estilo seaborn. Cero dependencias.')}

${t('Install with `npm install alpaca-chart`. Call `safePlot(spec)`: it never throws and returns `{ ok, svg, description, errors, warnings, suggestions }`; when `ok` is false, apply each error\'s `fix` and call again. Start with the guide for AI agents.', 'Se instala con `npm install alpaca-chart`. Llama a `safePlot(spec)`: nunca lanza errores y devuelve `{ ok, svg, description, errors, warnings, suggestions }`; si `ok` es false, aplica el `fix` de cada error y vuelve a llamar. Empieza por la guía para agentes de IA.')}

## ${t('Docs', 'Documentación')}

${order.map(docLine).join('\n')}

## ${t('Examples', 'Ejemplos')}

- [${t('Chart examples', 'Ejemplos de gráficos')}](${abs('examples/')}): ${t(`${examples.length} charts, each on its own page with its spec`, `${examples.length} gráficos, cada uno en su página con su spec`)}
- [Dashboards](${abs('dashboard/')}): ${t('live dashboards built from one spec, with their JSON', 'dashboards vivos hechos con un solo spec, con su JSON')}

## Optional

- [JSON Schema](${ORIGIN}${BASE}schema.json): ${t('every spec option', 'cada opción del spec')}
- [Agent Skill](${ORIGIN}${BASE}skill/SKILL.md): ${t('makes an assistant use alpaca-chart for every chart', 'hace que un asistente use alpaca-chart en cada gráfico')}
- [alpaca-dashboard skill](${ORIGIN}${BASE}skill/alpaca-dashboard/SKILL.md): ${t('builds a whole dashboard as a claude.ai Artifact', 'arma un dashboard completo como Artifact de claude.ai')}
- [${t('All docs in one file', 'Toda la documentación en un archivo')}](${abs('llms-full.txt')})
${examples.map((e) => `- [${e.name}](${abs(`examples/${e.id}.html`)}): \`type: "${e.type}"\``).join('\n')}
`);
  // Un solo archivo: los enlaces relativos de cada doc pasan a URL absolutas.
  const absLinks = (md, from) => md.replace(/\]\((?!https?:|mailto:)([^)\s]+)\)/g, (m, href) => { try { return `](${new URL(href, from).href})`; } catch { return m; } });
  write('llms-full.txt', order.map((d) => { const from = abs(`docs/${d.slug}.md`); return `<!-- ${from} -->\n\n${absLinks(docSource(d).replace(/\s*\{#[\w-]+\}\s*$/gm, '').trim(), from)}\n`; }).join('\n\n'));
  if (!ES) {
    // Las páginas indexables son las mismas en los dos idiomas: cada una va con su par en /es/.
    const urls = PAGES.filter((pg) => !/<meta name="robots" content="noindex/.test(readFileSync(join(OUT, pg), 'utf8')))
      .map((pg) => pg.replace(/(^|\/)index\.html$/, '$1'));
    write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.flatMap((u) => ['en', 'es'].map((l) => `<url><loc>${abs(u, l)}</loc><xhtml:link rel="alternate" hreflang="en" href="${abs(u, 'en')}"/><xhtml:link rel="alternate" hreflang="es" href="${abs(u, 'es')}"/><xhtml:link rel="alternate" hreflang="x-default" href="${abs(u, 'en')}"/></url>`)).join('\n')}
</urlset>
`);
    write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}${BASE}sitemap.xml\n`);
    copy('site/og.png', 'assets/og.png');
  }
}

// ── Revisión: cada página con título, descripción y canonical, y ningún enlace interno roto ──
{
  const fail = [];
  const seen = { title: new Map(), description: new Map() };
  for (const pg of PAGES) {
    const html = readFileSync(join(OUT, pg), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    const title = /<title>([^<]*)<\/title>/.exec(head)?.[1].trim();
    const description = /<meta name="description" content="([^"]*)"/.exec(head)?.[1].trim();
    const noindex = /<meta name="robots" content="noindex/.test(head);
    if (!title) fail.push(`${pg}: sin <title>`);
    if (!description) fail.push(`${pg}: sin meta description`);
    else if (description.replace(/&#?\w+;/g, '_').length > 200) fail.push(`${pg}: descripción de ${description.length} caracteres`);
    if (!noindex) {
      if (!/<link rel="canonical"/.test(head)) fail.push(`${pg}: sin canonical`);
      if (!/<h1[\s>]/.test(html)) fail.push(`${pg}: sin <h1>`);
      for (const [k, v] of [['title', title], ['description', description]]) {
        if (seen[k].has(v)) fail.push(`${pg}: ${k} repetido con ${seen[k].get(v)}`); else seen[k].set(v, pg);
      }
    }
    // Enlaces: sólo el HTML (el código de los <script> no cuenta).
    const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, '$1');
    for (const [, url] of markup.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (/^(?:[a-z]+:|#|\/\/)/i.test(url)) continue;
      let target = url.replace(/[?#].*$/, '');
      if (!target) continue;
      target = target.startsWith('/') ? join(SITE_ROOT, target.slice(BASE.length)) : join(OUT, dirname(pg), target);
      if (target.endsWith('/') || url.replace(/[?#].*$/, '').endsWith('/')) target = join(target, 'index.html');
      if (!ES && target.startsWith(join(SITE_ROOT, 'es') + '/')) continue; // el español se arma después
      if (!existsSync(target)) fail.push(`${pg}: enlace roto ${url}`);
    }
  }
  if (fail.length) { console.error(`Revisión del sitio (${LANG}): ${fail.length} problemas\n  ` + fail.join('\n  ')); process.exit(1); }
}

const n = examples.length;
console.log(`Sitio (${LANG}): ${DOCS.length} páginas de documentación, ${n} ejemplos → ${posix.relative(root.replace(/\\/g, '/'), OUT.replace(/\\/g, '/')) || OUT}/`);
if (!existsSync(join(OUT, 'index.html'))) process.exit(1);
