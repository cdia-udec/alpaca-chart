// Gráficos distintos en un solo SVG:
//
//   plot({ type: 'subplots', data, x: 'año', plots: [
//     { type: 'line', y: 'ventas', title: 'Ventas' },
//     { type: 'bar', y: 'costos', title: 'Costos' },
//   ], columns: 2, layout: ['AAB', 'CCB'], letters: true })
//
// Cada panel es un spec corriente. Lo que no dice lo hereda del de afuera.
import { sum } from './stats.js';
import { g, text } from './svg.js';
import { createFrame, narrowScale } from './frame.js';
import { truncate } from './text.js';
import { periodSlots } from './scale.js';
import { colorMap, themeFor } from './theme.js';
import { ensureData, fieldsOf, uniq, seriesField, entityField, blank, PlotError } from './data.js';
import { nest, crop, heightOf, panelTheme, evenOut, isFacet, snugDomain } from './facet.js';
import { withContext, ctx } from './context.js';
import { esEn as T, say } from './i18n.js';
import { panelsText } from './meta.js';

const MAX_PLOTS = 24;
// Lo que es de la grilla (o del SVG entero) y un panel no hereda.
const OWN = new Set(['type', 'plots', 'columns', 'layout', 'widths', 'heights', 'letters', 'sharex', 'sharey', 'shareX', 'shareY', 'panelGap', 'panelHeight', 'title', 'subtitle', 'source', 'ariaLabel',
  'width', 'height', 'aspect', 'padding', 'legend', 'legendPosition', 'idPrefix', 'meta', 'skins', 'palettes', 'baseCSS', 'fontImport', 'inlineSize', 'annotations', 'refLines', 'span', 'rowSpan', 'slider', 'controls', 'play']);
// Campos de los datos: un panel con `data` propia los hereda sólo si existen en ella.
const FIELDS = ['x', 'y', 'series', 'hue', 'color', 'label', 'value', 'size', 'group', 'path', 'time', 'from', 'to', 'facet', 'col', 'row'];
const SERIES_TYPES = new Set(['bar', 'column', 'count', 'line', 'area', 'scatter', 'bubble', 'hist', 'kde', 'ecdf', 'box', 'violin', 'strip', 'swarm', 'point', 'regplot', 'radar', 'dumbbell']);
const LINE_LIKE = new Set(['line', 'area', 'kde', 'ecdf', 'point', 'regplot']);

/** Los specs de los paneles, con lo heredado (sin dibujar): también los usan lint y las páginas. */
export function childSpecs(spec) {
  const base = Object.fromEntries(Object.entries(spec).filter(([k]) => !OWN.has(k) && !k.startsWith('_')));
  if (spec._childType) base.type = spec._childType;
  return (Array.isArray(spec.plots) ? spec.plots : []).map((p) => {
    if (!p || typeof p !== 'object') return p;
    const s = { ...base, ...p };
    // La serie heredada que ya es el eje de categorías no divide nada: serían
    // barras a un tercio de su ancho, corridas de su nombre.
    if (base.series !== undefined && s.series === s.x && p.series === undefined) delete s.series;
    if (base.hue !== undefined && s.hue === s.x && p.hue === undefined) delete s.hue;
    if (p.data !== undefined) {
      let has;
      try { has = new Set(fieldsOf(ensureData({ data: p.data }))); } catch { has = null; }
      if (has) for (const k of FIELDS) if (p[k] === undefined && base[k] !== undefined && ![].concat(base[k]).every((f) => has.has(f))) delete s[k];
    }
    return s;
  });
}

/**
 * `layout: ["AAB", "CCB"]` (o "AAB;CCB"): una letra por panel, en orden
 * alfabético (A = plots[0]); "." es un hueco. Devuelve los lugares
 * [{ r, c, rs, cs }] o lanza PlotError.
 */
export function mosaic(layout, n, locale) {
  const rows = (Array.isArray(layout) ? layout.map((r) => (Array.isArray(r) ? r.map(String) : String(r).replace(/\s+/g, ''))) : String(layout).trim().split(/\s*[;\n/|]\s*/).map((r) => r.replace(/\s+/g, ''))).map((r) => [...r]);
  const sample = n === 1 ? '"A"' : n === 2 ? '"AB"' : n === 3 ? '"AAB", "CCB"' : Array.from({ length: Math.ceil(n / 2) }, (_, i) => `"${String.fromCharCode(65 + 2 * i)}${2 * i + 1 < n ? String.fromCharCode(66 + 2 * i) : '.'}"`).join(', ');
  const bad = (es, en) => { throw new PlotError(T(locale, es, en), `layout: [${sample}]`); };
  if (!rows.length || !rows[0].length || rows.some((r) => r.length !== rows[0].length)) bad('Las filas de `layout` deben tener el mismo largo.', 'The rows of `layout` must have the same length.');
  const box = new Map();
  rows.forEach((row, r) => row.forEach((k, c) => {
    if (k === '.') return;
    const b = box.get(k);
    if (!b) box.set(k, { r, c, r1: r, c1: c }); else { b.r1 = Math.max(b.r1, r); b.c1 = Math.max(b.c1, c); b.c = Math.min(b.c, c); }
  }));
  for (const [k, b] of box) for (let r = b.r; r <= b.r1; r++) for (let c = b.c; c <= b.c1; c++) if (rows[r][c] !== k) bad(`En \`layout\`, "${k}" no forma un rectángulo.`, `In \`layout\`, "${k}" is not a rectangle.`);
  const keys = [...box.keys()].sort();
  if (keys.length !== n) bad(`\`layout\` nombra ${keys.length} paneles y \`plots\` trae ${n}.`, `\`layout\` names ${keys.length} panels and \`plots\` has ${n}.`);
  return { places: keys.map((k) => { const b = box.get(k); return { r: b.r, c: b.c, rs: b.r1 - b.r + 1, cs: b.c1 - b.c + 1 }; }), cols: rows[0].length, rows: rows.length };
}

/** Los paneles en orden, de izquierda a derecha, con `span` columnas cada uno. */
function flow(list, cols) {
  const places = [];
  const taken = new Set();
  let r = 0, c = 0;
  for (const s of list) {
    const cs = Math.max(1, Math.min(cols, Math.round(+s.span) || 1)), rs = Math.max(1, Math.min(6, Math.round(+s.rowSpan) || 1));
    const free = () => { for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) if (c + j >= cols || taken.has(`${r + i},${c + j}`)) return false; return true; };
    while (!free()) { c++; if (c >= cols) { c = 0; r++; } }
    for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) taken.add(`${r + i},${c + j}`);
    places.push({ r, c, rs, cs });
  }
  return { places, cols, rows: Math.max(...places.map((p) => p.r + p.rs)) };
}

const ratios = (v, n) => { const a = Array.from({ length: n }, (_, i) => (Array.isArray(v) && +v[i] > 0 ? +v[i] : 1)); const t = a.reduce((x, y) => x + y, 0); return a.map((x) => x / t); };

export function subplots(spec, theme, { plot, resolve }) {
  const L = (es, en) => T(spec.locale, es, en);
  const raw = childSpecs(spec);
  const n = raw.length;
  if (!n) throw new PlotError(L('`plots` debe ser una lista de gráficos.', '`plots` must be a list of charts.'), 'plots: [{ type: "line", x: "año", y: "ventas" }, { type: "bar", x: "region", y: "ventas" }]');
  if (n > MAX_PLOTS) throw new PlotError(L(`${n} paneles: el máximo es ${MAX_PLOTS}.`, `${n} panels: the maximum is ${MAX_PLOTS}.`), L('Usa `facet` para un panel por valor, o varios gráficos.', 'Use `facet` for one panel per value, or several charts.'));
  const at = (i, fn) => {
    try { return fn(); } catch (e) {
      const m = String(e.message).split('\n')[0];
      throw new PlotError(/^plots\[/.test(m) ? m.replace(/^plots\[/, `plots[${i}].plots[`) : `plots[${i}]: ${m}`, e.hint);
    }
  };
  const kids = raw.map((s, i) => at(i, () => { if (!s || typeof s !== 'object') throw new PlotError(L('no es un gráfico.', 'is not a chart.'), '{ type: "line", x: "…", y: "…" }'); return resolve(s); }));

  // Colores: la misma entidad, el mismo color en todos los paneles.
  const keysOf = (s, f) => { try { const d = ensureData(s); return f && d.length && f in d[0] ? uniq(d.map((r) => String(r[f]))) : []; } catch { return []; } };
  const wide = (s) => (Array.isArray(s.y) && !seriesField(s) ? s.y.map(String) : null);
  const ents = kids.map((s) => (isFacet(s) || !(SERIES_TYPES.has(s.type) || /^(donut|pie|treemap|sunburst|waffle|sankey|bump|alluvial|ribbon)$/.test(s.type)) ? [] : wide(s) ?? keysOf(s, entityField(s))));
  const all = uniq(ents.flat());
  const colors = { ...(all.length && all.length <= theme.categorical.length ? Object.fromEntries(colorMap(all, theme, spec.colors)) : {}), ...(spec.colors || {}) };
  // Leyenda: una sola si dos o más paneles muestran las mismas series; si no, cada uno la suya.
  const multi = kids.map((s, i) => SERIES_TYPES.has(s.type) && ents[i].length > 1 && (wide(s) || seriesField(s)) && raw[i].legend === undefined);
  const first = multi.indexOf(true);
  const same = (i) => multi[i] && ents[i].every((k) => ents[first].includes(k) || multi.every((m, j) => !m || ents[j].some((q) => ents[i].includes(q))));
  const shared = kids.map((_, i) => spec.legend !== false && first >= 0 && same(i));
  const common = shared.filter(Boolean).length > 1 && all.length <= theme.categorical.length;
  const lkeys = common ? uniq(ents.filter((_, i) => shared[i]).flat()) : [];
  const off = new Set([].concat(spec.exclude ?? []).map(String));
  const legend = lkeys.map((k) => ({ ...(off.has(k) ? { off: true } : {}), label: k, color: colors[k] ?? theme.other, shape: kids.every((s, i) => !shared[i] || LINE_LIKE.has(s.type)) ? 'line' : 'square' }));

  const frame = createFrame({ ...spec, height: 200 }, theme);
  const area = frame.layout(legend);
  const gap = spec.panelGap ?? 20;
  const X = ctx.textScale;

  // Lugares: el mosaico, o las columnas pedidas (o 2–3 según el número). Si una
  // columna baja de 200 px (un teléfono), los paneles van uno bajo el otro.
  const MINW = 200;
  const fit = Math.max(1, Math.floor((area.w + gap) / (MINW + gap)));
  const auto = n === 1 ? 1 : n === 2 || n === 4 ? 2 : area.w >= 860 || n === 3 ? 3 : 2;
  // Columnas automáticas: el último panel ocupa el hueco que deja su fila.
  const filled = (c) => (n % c && !kids.some((s) => s.span || s.rowSpan) ? kids.map((_, i) => (i === n - 1 ? { span: c - ((n - 1) % c) } : {})) : kids);
  let P = !blank(spec.layout) ? mosaic(spec.layout, n, spec.locale) : flow(spec.columns ? kids : filled(auto), Math.max(1, Math.min(12, Math.round(+spec.columns) || auto)));
  let wr = ratios(spec.widths, P.cols), hr = Array.isArray(spec.heights) ? ratios(spec.heights, P.rows) : null;
  const colW = () => wr.map((x) => x * (area.w - gap * (P.cols - 1)));
  const widthOf = (p) => sum(colW().slice(p.c, p.c + p.cs)) + gap * (p.cs - 1);
  if (P.cols > 1 && P.places.some((p) => widthOf(p) < (blank(spec.layout) && !spec.widths ? MINW : 150))) {
    const c = Math.max(1, Math.min(fit, P.cols - 1));
    P = flow(c > 1 ? (spec.columns || !blank(spec.layout) ? kids : filled(c)) : kids.map(() => ({})), c);
    wr = ratios(null, c); hr = null;
  }
  const W = P.places.map((p) => Math.floor(widthOf(p)));

  // Letras de panel (a, b, c…): `true`, "A" para mayúsculas, "(a)" con paréntesis.
  const lt = spec.letters === true ? 'a' : spec.letters ? String(spec.letters) : '';
  const letter = (i) => { const ch = String.fromCharCode((/[A-Z]/.test(lt) ? 65 : 97) + (i % 26)); return /^\(.*\)$/.test(lt) ? `(${ch})` : `${ch})`; };
  // Los nombres, del mismo tamaño aunque un panel sea más ancho que otro.
  const nameSize = panelTheme(theme).type.title * narrowScale(Math.min(...W));
  const named = (t, w) => { const p = panelTheme(t); return { ...p, type: { ...p.type, title: nameSize / narrowScale(w) } }; };
  const base = kids.map((s, i) => ({
    ...raw[i], ...(s.data !== undefined ? { data: s.data } : {}), type: s.type,
    width: W[i], _minWidth: Math.min(240, W[i]), height: undefined, aspect: undefined, padding: raw[i].padding ?? 0,
    theme: raw[i].theme !== spec.theme ? named(themeFor(s), W[i]) : named(theme, W[i]), palette: spec.plots[i].palette, font: undefined, background: spec.background,
    title: lt ? `${letter(i)}${s.title ? ' ' + s.title : ''}` : s.title,
    // Un árbol sólo recibe los colores de su primer nivel: las hojas heredan el de su rama.
    colors: { ...(/^(treemap|sunburst)$/.test(s.type) ? Object.fromEntries(Object.entries(colors).filter(([k]) => ents[i].includes(k))) : { ...colors, ...(s.colors || {}) }), ...(spec.plots[i].colors || {}) },
    _pinned: { ...(spec._pinned ?? spec.colors ?? {}), ...(spec.plots[i].colors || {}) },
    // Leyenda común: el panel no repite la suya ni rotula cada línea.
    legend: spec.legend === false ? raw[i].legend ?? false : common && shared[i] ? false : raw[i].legend,
    labels: common && shared[i] && LINE_LIKE.has(s.type) ? raw[i].labels ?? false : raw[i].labels,
    _minHeight: 40, slider: undefined, meta: undefined, skins: null, palettes: null, bare: spec.bare, baseCSS: false, fontImport: false, exclude: raw[i].exclude,
    ...(blank(spec.idPrefix) ? {} : { idPrefix: `${spec.idPrefix}-${i}` }),
  }));

  // Encabezados parejos por fila: los trazados empiezan a la misma altura.
  const tops = base.map((s) => createFrame({ ...s, height: 200 }, themeFor(s)).top);
  const rowTop = Array.from({ length: P.rows }, (_, r) => Math.max(0, ...P.places.map((p, i) => (p.r === r ? tops[i] : 0))));
  base.forEach((s, i) => { s._headerMin = rowTop[P.places[i].r]; });

  const draw = (i, extra = {}) => at(i, () => plot({ ...base[i], ...extra }));
  // Mide un panel sin dibujarlo (`_measure`): dominios, dónde queda su trazado y su alto.
  const outer = base.map(() => ({ noX: false, noY: false })), insets = base.map(() => [0, 0, 0, 0]), extra = base.map(() => ({}));
  const measureOne = (i, more) => { const d = {}; d.h = heightOf(withContext(outer[i], () => draw(i, { ...extra[i], ...more, _inset: insets[i], _domains: d, _measure: true }))); return d; };
  const doms = base.map((_, i) => measureOne(i));
  const natural = doms.map((d) => d.h);
  // Una sparkline o un riel no dibujan su nombre ni crecen con la fila: el nombre lo pone la grilla.
  const slim = (i) => /^(spark|rail)$/.test(kids[i].type);
  kids.forEach((_, i) => { if (slim(i)) natural[i] += rowTop[P.places[i].r]; });
  const nested = (i) => kids[i].type === 'subplots' || isFacet(kids[i]);
  const fits = kids.map((s, i) => !!doms[i].fits || s.type === 'flowchart' || slim(i) || nested(i));

  // Ejes compartidos: true, "row" o "col". Los rótulos van sólo afuera.
  const share = (mode, axis) => {
    if (!mode) return;
    const groups = new Map(), isX = axis === 'x';
    const only = (i, list) => {
      const p = P.places[i];
      if (isX) { extra[i]._xShared = true; outer[i].noX = list.some((j) => P.places[j].c === p.c && P.places[j].cs === p.cs && P.places[j].r > p.r); }
      else outer[i].noY = list.some((j) => P.places[j].r === p.r && P.places[j].rs === p.rs && P.places[j].c < p.c);
    };
    P.places.forEach((p, i) => { if (!(doms[i][axis] || (isX && doms[i].slots)) || nested(i)) return; const k = mode === 'row' ? p.r : mode === 'col' ? p.c : 0; groups.set(k, [...(groups.get(k) || []), i]); });
    for (let list of groups.values()) {
      // Columnas por periodo: las mismas casillas en todos los paneles, y las líneas pasan por su centro.
      const bars = isX ? list.filter((i) => doms[i].slots) : [];
      if (bars.length) {
        const lines = list.filter((i) => !bars.includes(i)), kind = doms[bars[0]].slots.kind;
        const alike = list.length > 1 && bars.every((i) => doms[i].slots.kind === kind) && lines.every((i) => doms[i].xs?.kind === kind && !kids[i].xDomain && kids[i].xScale !== 'log');
        const slots = alike ? periodSlots(bars.flatMap((i) => doms[i].slots.at), lines.flatMap((i) => doms[i].xs.at), kind === 'date') : null;
        if (slots) {
          for (const i of list) {
            only(i, list);
            if (!bars.includes(i)) { extra[i]._xSlots = slots; extra[i].xDomain = [slots.at[0], slots.at[slots.at.length - 1]]; continue; }
            const own = new Map(doms[i].slots.at.map((v, k) => [v, doms[i].slots.cats[k]]));
            extra[i]._cats = (slots.mid ? slots.at : slots.at.slice(0, -1)).map((v) => own.get(v) ?? (kind === 'date' ? new Date(v).toISOString().replace(/T00:00:00\.000Z$/, '') : String(v)));
          }
          continue;
        }
        list = lines;
      }
      if (list.length < 2) continue;
      let d = [Math.min(...list.map((i) => doms[i][axis][0])), Math.max(...list.map((i) => doms[i][axis][1]))];
      const isLog = list.some((i) => kids[i][axis + 'Scale'] === 'log');
      if (axis === 'y' && !isLog) d = snugDomain(d, 5);
      for (const i of list) {
        extra[i][axis + 'Domain'] = kids[i][axis + 'Domain'] ?? d;
        only(i, list);
      }
    }
  };
  share(spec.sharex ?? spec.shareX, 'x');
  share(spec.sharey ?? spec.shareY, 'y');

  // Alto de cada fila: el del trazado (más ancho el panel, más alto) más lo que
  // va fuera de él (su nombre, su leyenda, su barra de color); una fila de tablas
  // o KPI, el de su contenido. Con `height` o `aspect`, se reparte el total.
  const total = spec._aspect?.height ?? (+spec.height > 0 ? +spec.height : 0);
  const unit = (spec.panelHeight ?? Math.min(360, Math.max(220, ((area.w - gap * (P.cols - 1)) / P.cols) * 0.72))) * (1 + 0.4 * (X - 1));
  const deco = doms.map((d, i) => Math.max(rowTop[P.places[i].r], d.box ? d.box[0] + d.box[2] : 0));
  // Lo que se lleva cada lado, el mayor de la fila: el eje de un panel no achica el trazado de su vecino.
  const AXES = 40 * X; // lo que un trazado corriente gasta en sus ejes, ya contado en `unit`
  const over = (list) => { const g = list.map((i) => doms[i].gaps).filter(Boolean); return Math.max(0, ...list.map((i) => deco[i]), g.length ? Math.max(...g.map((q) => q[0])) + Math.max(...g.map((q) => q[2])) - AXES : 0); };
  const plainOf = (r) => (hr ? hr[r] * P.rows : 1) * unit;
  let rowH;
  const spanH = (p) => sum(rowH.slice(p.r, p.r + p.rs)) + gap * (p.rs - 1);
  if (total) {
    const free = Math.max(80 * P.rows, total - area.y - frame.chrome - gap * (P.rows - 1));
    rowH = (hr ?? ratios(null, P.rows)).map((x) => Math.floor(x * free));
  } else {
    rowH = Array.from({ length: P.rows }, (_, r) => {
      const inRow = P.places.map((p, i) => [p, i]).filter(([p]) => p.r <= r && r < p.r + p.rs);
      const own = inRow.filter(([p]) => p.r === r && p.rs === 1);
      const need = Math.max(0, ...own.filter(([, i]) => fits[i]).map(([, i]) => natural[i]));
      const plain = own.filter(([, i]) => !fits[i]);
      return Math.ceil(Math.max(need, plain.length || !own.length ? plainOf(r) + Math.max(rowTop[r], over(own.map(([, i]) => i))) : 0));
    });
    P.places.forEach((p, i) => { const h = spanH(p); if (p.rs > 1 && fits[i] && natural[i] > h) rowH[p.r + p.rs - 1] += Math.ceil(natural[i] - h); });
  }
  // Junto a una tabla larga, una línea no se estira a su alto: guarda una
  // proporción legible, arriba. Un alto pedido (`height`, `heights`) sí manda.
  const cap = P.places.map((p, i) => {
    if (total || hr || fits[i]) return Infinity;
    const rows = Array.from({ length: p.rs }, (_, k) => plainOf(p.r + k));
    return Math.ceil(Math.max(natural[i], deco[i] + Math.max(W[i] * 1.25, sum(rows) + gap * (p.rs - 1))));
  });
  // Los de una misma fila, todos con el mismo alto: sus bases coinciden.
  const short = P.places.map((p) => Math.max(...cap.filter((c, j) => c < Infinity && P.places[j].r === p.r && P.places[j].rs === p.rs)));
  const cut = P.places.map((p, i) => cap[i] < Infinity && spanH(p) > 1.3 * short[i]);
  const H = P.places.map((p, i) => (cut[i] ? short[i] : spanH(p)));

  // Trazados alineados: el borde de arriba y el de abajo entre los paneles de
  // una fila, el izquierdo entre los de una columna (y el derecho si comparten
  // x). Uno con nombres de fila largos no le quita ancho a los demás: sólo se
  // igualan los que difieren poco. Al ceder lugar un eje puede cambiar: se mide otra vez.
  const placed = P.places.map((_, i) => i).filter((i) => doms[i].gaps && !nested(i));
  const sides = [[0, (p) => p.r], [1, (p, i) => (extra[i]._xShared ? p.c + p.cs : `solo${i}`)], [2, (p, i) => (cut[i] ? `corto${p.r}` : p.r + p.rs)], [3, (p) => p.c]];
  for (let pass = 0; pass < 2 && placed.length > 1; pass++) {
    const gaps = [];
    for (const i of placed) { const d = measureOne(i, { height: H[i] }); gaps[i] = d.gaps ?? doms[i].gaps; doms[i].xBand = d.xBand; doms[i].xPad = d.xPad; }
    for (const [s, by] of sides) {
      const groups = new Map();
      for (const i of placed) { const k = by(P.places[i], i); groups.set(k, [...(groups.get(k) || []), i]); }
      for (const list of groups.values()) {
        list.sort((a, b) => gaps[a][s] - gaps[b][s]);
        while (list.length) { const g0 = gaps[list[0]][s], k = list.findIndex((i) => gaps[i][s] > g0 + (s === 3 ? 48 : 96) * X); evenOut(gaps, insets, s, list.splice(0, k < 0 ? list.length : k)); }
      }
    }
  }

  // Lo que un trazado cede a las marcas de su eje y por dentro, lo ceden todos los que comparten x en su columna.
  const lane = (i) => P.places[i].c + '-' + P.places[i].cs;
  const xPads = base.map((_, i) => (extra[i]._xShared ? Math.max(0, ...placed.filter((j) => extra[j]._xShared && lane(j) === lane(i)).map((j) => doms[j].xPad || 0)) : 0));
  xPads.forEach((v, i) => { if (v) extra[i]._xPad = v; });

  const svgs = base.map((_, i) => withContext(outer[i], () => draw(i, { ...(slim(i) ? {} : { height: H[i] }), ...extra[i], _inset: insets[i] })));
  // Una fila cuyos paneles no rotulan el eje x no guarda la franja de esos rótulos.
  for (let r = 0; r < P.rows - 1; r++) {
    const list = P.places.map((p, i) => i).filter((i) => P.places[i].r <= r && r < P.places[i].r + P.places[i].rs);
    if (!list.length || !list.every((i) => outer[i].noX && P.places[i].rs === 1 && (doms[i].xBand || !kids[i].xLabel))) continue;
    const px = Math.min(...list.map((i) => (doms[i].xBand ? Math.round(doms[i].xBand * X) - 10 : Math.round(16 * X))));
    for (const i of list) svgs[i] = crop(svgs[i], px);
    if (!total) rowH[r] -= px;
  }
  // Un panel que creció (su contenido no cabía) empuja las filas de abajo.
  P.places.forEach((p, i) => { const over = heightOf(svgs[i]) - spanH(p); if (over > 0.5) rowH[p.r + p.rs - 1] += over; });
  const xs = colW().map((_, c, a) => area.x + sum(a.slice(0, c)) + gap * c);
  const ys = rowH.map((_, r) => area.y + sum(rowH.slice(0, r)) + gap * r);
  const need = area.y + sum(rowH) + gap * (P.rows - 1) + frame.chrome;
  frame.setHeight(total && need <= total ? total : need);
  const desc = panelsText(say(spec.locale, ['{0 gráfico|gráficos}.', '{0 chart|charts}.', '{0 gráfico|gráficos}.', '{0 graphique|graphiques}.', '{0 Diagramm|Diagramme}.'], n), svgs.map((s, i) => [`${lt ? letter(i) : i + 1 + '.'}${kids[i].title ? ' ' + kids[i].title : ''}`, s]), spec.locale);
  return frame.finish(g({ class: 'pa-subplots' }, svgs.map((s, i) => {
    const { r, c } = P.places[i], name = slim(i) && base[i].title;
    return (name ? text(xs[c], ys[r] + nameSize * X * 0.9, truncate(name, W[i], nameSize, 600), { fill: theme.ink, fontSize: nameSize, fontWeight: 600 }) : '') + nest(s, xs[c], ys[r] + (slim(i) ? rowTop[r] : 0), i);
  })), { desc, type: 'subplots' });
}
