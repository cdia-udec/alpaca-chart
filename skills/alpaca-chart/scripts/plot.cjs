#!/usr/bin/env node
// Offline runner for the alpaca-chart skill. Needs only Node: no npm install, no network.
//   node plot.cjs spec.json -o chart.svg     SVG (a spec)
//   node plot.cjs spec.json -o page.html     self-contained interactive page (a spec or an array)
//   node plot.cjs board.json -o board.html   dashboard (a spec with `charts: [...]`)
//   node plot.cjs spec.json --lint           errors, warnings and suggestions as JSON
//   node plot.cjs --schema [dashboard]       JSON Schema of every option
//   cat spec.json | node plot.cjs > chart.svg
// It loads alpaca-chart.js (and alpaca-chart-geo.js for maps) from this folder; when they are
// missing it falls back to an installed `alpaca-chart` package.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

function load() {
  const here = (f) => path.join(__dirname, f);
  if (fs.existsSync(here('alpaca-chart.js'))) {
    require(here('alpaca-chart.js'));
    if (fs.existsSync(here('alpaca-chart-geo.js'))) require(here('alpaca-chart-geo.js'));
    return globalThis.alpacaChart;
  }
  try {
    require('alpaca-chart/browser');
    try { require('alpaca-chart/browser/geo'); } catch {}
    return globalThis.alpacaChart;
  } catch {}
  console.error('alpaca-chart.js is not next to plot.cjs and the alpaca-chart package is not installed.\n' +
    'Use `npx -y alpaca-chart spec.json -o chart.svg` instead, or reinstall the skill from https://cdia-udec.github.io/alpaca-chart/#skill');
  process.exit(2);
}

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const out = (() => { const i = args.findIndex((a) => a === '-o' || a === '--out'); return i >= 0 ? args[i + 1] : undefined; })();
const input = args.find((a, i) => !a.startsWith('-') && args[i - 1] !== '-o' && args[i - 1] !== '--out');

if (flag('-h') || flag('--help')) {
  console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 10).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

if (flag('--schema')) {
  const pa = load();
  console.log(JSON.stringify(args.includes('dashboard') ? pa.dashboardSchema : pa.schema, null, 2));
  process.exit(0);
}

let spec;
try { spec = JSON.parse(fs.readFileSync(input || 0, 'utf8').replace(/^\uFEFF/, '')); }
catch (e) { console.error(`Could not read the spec: ${e.message}`); process.exit(2); }

const pa = load();
const isDashboard = (s) => !!s && typeof s === 'object' && !Array.isArray(s) && (Array.isArray(s.charts) || (s.type === undefined && (Array.isArray(s.kpis) || Array.isArray(s.sections))));
const list = Array.isArray(spec) ? spec : [spec];

// Same checks as safePlot / safeDashboard: never draw a spec with errors.
const drawn = (s) => { const { svg, description, ...r } = pa.safePlot(s); return r; };
const reports = list.map((s) => (isDashboard(s) ? pa.lintDashboard(s) : flag('--lint') ? drawn(s) : pa.lint(s)));
if (flag('--lint')) {
  console.log(JSON.stringify(Array.isArray(spec) ? reports : reports[0], null, 2));
  process.exit(reports.every((r) => r.ok) ? 0 : 1);
}
for (const r of reports) {
  // Avisos y sugerencias: propuestas, no órdenes (el gráfico se dibuja igual).
  for (const w of [...(r.warnings || []), ...(r.suggestions || [])]) console.error(`optional: ${w.message || w}${w.fix ? ` → ${w.fix}` : ''}`);
  if (!r.ok) {
    for (const e of r.errors || []) console.error(`error: ${e.message || e}${e.fix ? ` → ${e.fix}` : ''}`);
    process.exit(1);
  }
}

try {
  let result;
  if (isDashboard(spec)) result = pa.dashboard(spec);
  else if (/\.html?$/i.test(out || '') || flag('--html') || Array.isArray(spec)) result = pa.toHTML(spec, { title: list[0].title || 'alpaca-chart' });
  else result = pa.plot(spec);
  if (out) { fs.writeFileSync(out, result); console.error(`✓ ${out}`); } else process.stdout.write(result);
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exit(1);
}
