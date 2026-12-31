#!/usr/bin/env node
// Builds a dashboard page for a claude.ai Artifact with alpaca-chart, in the Alpaca style.
// Needs only Node: no npm install, no network.
//   node dashboard.cjs board.json -o board.html --title "Ventas regionales"
//   node dashboard.cjs board.json -o board.html --title "Ventas en vivo" --live
//   node dashboard.cjs board.json --lint         errors, warnings and suggestions as JSON
//   node dashboard.cjs --schema                  JSON Schema of the dashboard spec
// board.json is a safeDashboard spec. { title, data } is enough: KPIs, charts and filters
// are worked out from the data; anything you write (kpis, charts, filters) takes over.
// The page shows the Alpaca loader, then draws the dashboard light or dark to match the viewer.
// --live adds an empty `window.loadData = async () => rows` to fill with a runtime capability.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

function load() {
  const here = (f) => path.join(__dirname, f);
  const sibling = (f) => path.join(__dirname, '..', '..', 'alpaca-chart', 'scripts', f);
  for (const at of [here, sibling]) {
    if (fs.existsSync(at('alpaca-chart.js'))) {
      const core = fs.readFileSync(at('alpaca-chart.js'), 'utf8');
      const geo = fs.existsSync(at('alpaca-chart-geo.js')) ? fs.readFileSync(at('alpaca-chart-geo.js'), 'utf8') : '';
      require(at('alpaca-chart.js'));
      if (geo) require(at('alpaca-chart-geo.js'));
      return { ac: globalThis.alpacaChart, core, geo };
    }
  }
  console.error('alpaca-chart.js is not next to dashboard.cjs. Reinstall the alpaca-dashboard skill, or run `npm run build` in the alpaca-chart repo.');
  process.exit(2);
}

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (...names) => { const i = args.findIndex((a) => names.includes(a)); return i >= 0 ? args[i + 1] : undefined; };
const out = opt('-o', '--out');
const title = opt('--title');
const input = args.find((a, i) => !a.startsWith('-') && !['-o', '--out', '--title'].includes(args[i - 1]));

if (flag('-h') || flag('--help')) {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 11).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

const { ac, core, geo } = load();
if (flag('--schema')) { console.log(JSON.stringify(ac.dashboardSchema, null, 2)); process.exit(0); }

let spec;
try { spec = JSON.parse(fs.readFileSync(input || 0, 'utf8')); }
catch (e) { console.error(`Could not read the spec: ${e.message}`); process.exit(2); }
if (!spec || typeof spec !== 'object' || Array.isArray(spec)) { console.error('The spec must be one dashboard object: { data, kpis, charts, filters }.'); process.exit(2); }

// The page says when it was built unless the spec says when the data was updated.
if (spec.updated == null) spec.updated = new Date().toISOString().slice(0, 10);

// The same checks as safeDashboard: never publish a dashboard with errors.
const report = ac.lintDashboard(spec);
if (flag('--lint')) { console.log(JSON.stringify(report, null, 2)); process.exit(report.ok ? 0 : 1); }
for (const w of [...(report.warnings || []), ...(report.suggestions || [])]) console.error(`optional: ${w.message || w}${w.fix ? ` → ${w.fix}` : ''}`);
if (!report.ok) {
  for (const e of report.errors || []) console.error(`error: ${e.message || e}${e.fix ? ` → ${e.fix}` : ''}`);
  process.exit(1);
}
// Draw it once here too: a chart that cannot be drawn fails now, not in the viewer's browser.
const plan = ac.planDashboard(spec);
// Built on its own from the data: say what it chose, so the agent can check it.
if (plan.auto) {
  const a = plan.auto;
  console.error(`auto: time ${a.time ? `"${a.time}"` : '(none)'} · measures ${a.measures.join(', ') || '(none)'} · dimensions ${a.dimensions.join(', ') || '(none)'} → ${plan.kpis.length} KPIs, ${plan.panels.length} charts${plan.filters.length ? `, filters ${plan.filters.map((f) => f.field).join(', ')}` : ''}`);
}
const broken = (plan.panels || []).filter((p) => p.error);
for (const p of broken) console.error(`error: ${p.id}: ${p.error}`);
if (broken.length) process.exit(1);

const MAPS = ['choropleth', 'symbolmap', 'pointmap'];
// Charts at the top and in every section (`sections: [{ title, text, charts }]`).
const allCharts = [...[].concat(spec.charts || []), ...[].concat(spec.sections || []).flatMap((s) => (s && s.charts) || [])];
const needsGeo = allCharts.some((c) => c && MAPS.includes(c.type) && typeof c.geo !== 'object');
const locale = String(spec.locale || 'es');
const en = /^en/i.test(locale);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const inline = (js) => js.replace(/<\/(script)/gi, '<\\/$1');
const json = JSON.stringify(spec).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const pageTitle = title || spec.title || (en ? 'Dashboard' : 'Tablero');
const loading = ac.loader({ label: en ? 'loading data' : 'cargando datos', locale });

const live = flag('--live') ? `<script>
// Live data: return the rows (same fields as the sample in "data"). Use a runtime
// capability here (load the artifact-capabilities skill first). The Alpaca loader
// stays up until this resolves.
window.loadData = async function () {
  return null; // null keeps the sample rows from the spec
};
</script>
` : '';

const html = `<!doctype html>
<html lang="${esc(locale.slice(0, 2))}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pageTitle)}</title>
<link rel="stylesheet" href="${esc(ac.FONT_CSS)}">
<style>
:root{--ground:#FFFFFF;--ink:#082959;--ink-soft:#4A5975;--alert:#B3192B;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--ground:#071D40;--ink:#F2F0EC;--ink-soft:#B3BED0;--alert:#FF9C94;color-scheme:dark}}
:root[data-theme="dark"]{--ground:#071D40;--ink:#F2F0EC;--ink-soft:#B3BED0;--alert:#FF9C94;color-scheme:dark}
html,body{margin:0;background:var(--ground);color:var(--ink);font-family:'Archivo',system-ui,-apple-system,'Segoe UI',sans-serif}
#board{box-sizing:border-box;min-height:100vh;overflow-x:hidden}
#board>.pa-loader{min-height:70vh}
#board>.pa-loader span{color:var(--ink-soft)!important}
.board-error{font:16px/24px 'Archivo',system-ui,sans-serif;color:var(--alert);padding:24px 0}
</style>
</head><body>
<main id="board" aria-busy="true">${loading}</main>
<script>${inline(core)}</script>
${needsGeo && geo ? `<script>${inline(geo)}</script>\n` : ''}<script type="application/json" id="board-spec">${json}</script>
${live}<script>
(function () {
  var el = document.getElementById('board');
  var spec = JSON.parse(document.getElementById('board-spec').textContent);
  var rows = null, handle = null;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function dark() { var t = document.documentElement.getAttribute('data-theme'); return t ? t === 'dark' : !!(mq && mq.matches); }
  function draw() {
    if (handle && handle.destroy) handle.destroy();
    el.innerHTML = '';
    handle = alpacaChart.renderDashboard(el, Object.assign({}, spec, rows ? { data: rows } : {}, { theme: dark() ? 'noche' : 'papel' }));
    el.removeAttribute('aria-busy');
  }
  function fail(e) {
    el.removeAttribute('aria-busy');
    el.innerHTML = '<p class="board-error" role="alert"></p>';
    el.firstChild.textContent = ${JSON.stringify(en ? 'Could not load the data: ' : 'No se pudieron cargar los datos: ')} + (e && e.message ? e.message : e);
  }
  Promise.resolve(typeof window.loadData === 'function' ? window.loadData() : null).then(function (d) {
    if (Array.isArray(d) || (d && typeof d === 'object')) rows = d;
    draw();
    if (mq && mq.addEventListener) mq.addEventListener('change', draw);
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }).catch(fail);
})();
</script>
</body></html>
`;

if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); fs.writeFileSync(out, html); console.error(`✓ ${out} · ${(html.length / 1024).toFixed(0)} kB`); }
else process.stdout.write(html);
