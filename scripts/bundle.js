// Empaqueta src/ para el navegador, sin dependencias:
//   dist/alpaca-chart.js      → <script> que define window.alpacaChart y window.cantariaChart, el mismo objeto (sin mapas)
//   dist/alpaca-chart-geo.js  → registra Chile, EE. UU. y el mundo en window.alpacaChart
// Cada módulo queda en su propio ámbito; los import/export se reescriben.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const GEO = ['src/geo/chile.js', 'src/geo/world.js', 'src/geo/usa.js'];
// Id de cada módulo en el bundle: su ruta sin "src/" ni ".js" ("charts/line").
// Va en cada __req y en cada marca: más corto, unos 10 kB menos en total.
const modId = (path) => path.replace(/^src\//, '').replace(/\.js$/, '');

// Cada módulo se minifica por separado con terser (solo al compilar: es una
// devDependency; el paquete publicado sigue sin dependencias). Así cada uno
// conserva su marca //#pa-mod y las páginas pueden armarse con solo los suyos.
// `node scripts/bundle.js --no-minify` deja el código legible para depurar.
const MINIFY = !process.argv.includes('--no-minify');
async function minifyAll(mods) {
  if (!MINIFY) return;
  const { minify } = await import('terser');
  for (const [file, m] of mods) {
    const out = await minify(m.code, { compress: { passes: 2 }, mangle: true, format: { comments: false }, ecma: 2020 });
    m.code = out.code;
  }
}

// En el navegador el esquema va sin sus descripciones (unos 70 kB): lo que lint lee de
// ellas (qué tipos usan cada opción) va resuelto en `optionTypes`. El completo está en
// schema.json y en la entrada de Node.
const SCHEMA = join(root, 'src/schema.js');
const full = await import(pathToFileURL(SCHEMA).href);
const { packOptionTypes } = await import(pathToFileURL(join(root, 'src/lint.js')).href);
let slim = true; // la copia de las skills lo lleva entero: `--schema` lo imprime
function slimSchema(code) {
  if (!slim) return code;
  for (const name of ['schema', 'dashboardSchema']) {
    const re = new RegExp(`^export const ${name} = \\{\\n[\\s\\S]*?^\\};$`, 'm');
    if (!re.test(code)) throw new Error(`bundle: no encontré ${name} en src/schema.js`);
    code = code.replace(re, () => `export const ${name} = ${JSON.stringify(full.stripDocs(full[name]))};`);
  }
  if (!code.includes('export const optionTypes = null;')) throw new Error('bundle: no encontré optionTypes en src/schema.js');
  return code.replace('export const optionTypes = null;', () => `export const optionTypes = ${JSON.stringify(packOptionTypes())};`);
}

function build(entries, { exclude = new Set(), external = {} } = {}) {
  const mods = new Map();
  const deps = new Map(); // id → ids que pide con __req (para armar páginas con solo lo que usan)
  function load(file) {
    if (mods.has(file)) return;
    mods.set(file, null);
    let code = readFileSync(file, 'utf8');
    if (file === SCHEMA) code = slimSchema(code);
    const id = modId(relative(root, file));
    const exportsList = [];
    const need = new Set();
    deps.set(file, need);
    code = code.replace(/^import\s+['"]([^'"]+)['"];?/gm, (_, from) => {
      const dep = relative(root, resolve(dirname(file), from));
      if (exclude.has(dep)) return '';
      load(resolve(dirname(file), from));
      return `__req(${JSON.stringify(modId(dep))});`;
    });
    // Reexportaciones (entradas livianas: src/core.js, src/types/*.js, src/maps.js).
    let star = 0, reN = 0;
    code = code.replace(/^export\s*\*\s*from\s*['"]([^'"]+)['"];?/gm, (_, from) => {
      const dep = relative(root, resolve(dirname(file), from));
      load(resolve(dirname(file), from));
      star++;
      return `__star.push(__req(${JSON.stringify(modId(dep))}));`;
    });
    code = code.replace(/^export\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?/gm, (_, names, from) => {
      const dep = relative(root, resolve(dirname(file), from));
      load(resolve(dirname(file), from));
      const v = `__re${reN++}`;
      for (const part of names.split(',').map((x) => x.trim()).filter(Boolean)) {
        const [local, as] = part.split(/\s+as\s+/);
        exportsList.push([as || local, `${v}[${JSON.stringify(local)}]`]);
      }
      return `const ${v} = __req(${JSON.stringify(modId(dep))});`;
    });
    code = code.replace(/^import\s+(\w+)\s*,\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?/gm, (_, def, names, from) => `import { default as ${def}, ${names} } from '${from}';`);
    code = code.replace(/^import\s+(\w+)\s+from\s*['"]([^'"]+)['"];?/gm, (_, def, from) => `import { default as ${def} } from '${from}';`);
    code = code.replace(/^import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?/gm, (_, names, from) => {
      const dep = relative(root, resolve(dirname(file), from));
      const binds = names.split(',').map((n) => n.trim()).filter(Boolean).map((n) => n.replace(/\s+as\s+/, ': ')).join(', ');
      if (external[dep]) return `const { ${binds} } = ${external[dep]};`;
      load(resolve(dirname(file), from));
      return `const { ${binds} } = __req(${JSON.stringify(modId(dep))});`;
    });
    code = code.replace(/^export\s+(async\s+)?function\s+(\w+)/gm, (_, a, n) => { exportsList.push([n, n]); return `${a || ''}function ${n}`; });
    code = code.replace(/^export\s+(const|let|class)\s+(\w+)/gm, (_, k, n) => { exportsList.push([n, n]); return `${k} ${n}`; });
    code = code.replace(/^export\s+default\s+(\w+);?\s*$/gm, (_, n) => { exportsList.push(['default', n]); return ''; });
    code = code.replace(/^export\s+default\s+/gm, () => { exportsList.push(['default', '__default']); return 'const __default = '; });
    code = code.replace(/^export\s*\{([^}]*)\};?/gm, (_, names) => {
      for (const part of names.split(',').map((x) => x.trim()).filter(Boolean)) {
        const [local, as] = part.split(/\s+as\s+/);
        exportsList.push([as || local, local]);
      }
      return '';
    });
    code = code.replace(/import\.meta\.url/g, '"about:blank"');
    for (const m of code.matchAll(/__req\("([^"]+)"\)/g)) need.add(m[1]);
    const ret = exportsList.map(([k, v]) => `${JSON.stringify(k)}: ${v}`).join(', ');
    const body = star ? `var __star = [];\n${code}\nreturn Object.assign({}, ...__star, { ${ret} });` : `${code}\nreturn { ${ret} };`;
    // Marca por módulo (id y dependencias): toHTML y dashboard arman con ella una
    // página que lleva solo los módulos de sus tipos de gráfico (src/page-bundle.js).
    mods.set(file, { id, need: [...need], code: `__def(${JSON.stringify(id)}, function () {\n${body}\n});` });
  }
  for (const e of entries) load(join(root, e));
  return mods;
}

const wrap = (mods, tail, meta = '') => `/*! alpaca-chart ${pkg.version} · MIT · https://github.com/cdia-udec/alpaca-chart */
(function (global) {
'use strict';
var __defs = {}, __cache = {};
function __def(id, fn) { __defs[id] = fn; }
function __req(id) { if (!__cache[id]) { __cache[id] = { loading: true }; __cache[id] = __defs[id](); } return __cache[id]; }
${meta}${[...mods.values()].map((m) => `//#pa-mod ${m.id} ${m.need.join(',')}\n${m.code}`).join('\n')}
//#pa-tail
${tail}
})(typeof window !== 'undefined' ? window : globalThis);
`;

// Qué módulo registra cada tipo de gráfico y cada geometría con nombre (para las páginas).
const TYPE_ENTRIES = [...readdirSync(join(root, 'src/types')).filter((f) => f.endsWith('.js')).map((f) => 'src/types/' + f), 'src/table-entry.js'];
const typeMap = {};
for (const f of TYPE_ENTRIES) for (const m of readFileSync(join(root, f), 'utf8').matchAll(/registerRenderer\('([\w-]+)'/g)) typeMap[m[1]] = modId(f);
const geoMap = {};
for (const f of GEO) {
  const line = readFileSync(join(root, f), 'utf8').match(/registerGeo\(([^\n]*)\);/)[1];
  for (const m of line.matchAll(/'([^']+)'/g)) geoMap[m[1].toLowerCase()] = modId(f);
}

mkdirSync(join(root, 'dist'), { recursive: true });
async function buildCore() {
  const mods = build(['src/index.js', 'src/page.js', 'src/page-dashboard.js', ...TYPE_ENTRIES], { exclude: new Set(GEO) });
  await minifyAll(mods);
  return [mods, wrap(mods, `global.cantariaChart = global.alpacaChart = __req("index");`, `//#pa-types ${JSON.stringify(typeMap)}\n`)];
}
const [core, coreOut] = await buildCore();
slim = false;
const [, skillOut] = await buildCore();
writeFileSync(join(root, 'dist/alpaca-chart.js'), coreOut);

// Las geometrías se registran en el nombre de siempre: así sirven también con una alpaca-chart.js anterior.
const geo = build(GEO, { external: { 'src/geo/registry.js': 'global.alpacaChart' } });
await minifyAll(geo);
const geoOut = wrap(geo, GEO.map((g) => `__req(${JSON.stringify(modId(g))});`).join('\n'), `//#pa-geo ${JSON.stringify(geoMap)}\n`);
writeFileSync(join(root, 'dist/alpaca-chart-geo.js'), geoOut);

// La Agent Skill lleva su propia copia: así funciona donde no se puede instalar de npm
// ni cargar un CDN (el sandbox de claude.ai). La usa skills/alpaca-chart/scripts/plot.cjs.
// La skill alpaca-dashboard (tableros como Artifact) lleva la suya por la misma razón.
for (const skill of ['alpaca-chart', 'alpaca-dashboard']) {
  mkdirSync(join(root, `skills/${skill}/scripts`), { recursive: true });
  writeFileSync(join(root, `skills/${skill}/scripts/alpaca-chart.js`), skillOut);
  writeFileSync(join(root, `skills/${skill}/scripts/alpaca-chart-geo.js`), geoOut);
}

console.log(`dist/alpaca-chart.js · ${core.size} módulos · ${(coreOut.length / 1024).toFixed(0)} kB`);
console.log(`dist/alpaca-chart-geo.js · ${geo.size} módulos · ${(geoOut.length / 1024).toFixed(0)} kB`);
