// Elige el tipo de gráfico cuando el agente no lo indica (type: "auto").
import { fieldsOf, fieldKind, findField, inferXY, num, seriesField, uniq, LON_NAMES, LAT_NAMES } from './data.js';

export const TYPES = ['bar', 'column', 'count', 'line', 'area', 'scatter', 'bubble', 'treemap', 'sunburst', 'donut', 'pie', 'heatmap', 'sankey', 'kpi', 'hist', 'kde', 'ecdf', 'regplot', 'residplot', 'jointplot', 'box', 'violin', 'strip', 'swarm', 'point', 'radar', 'network', 'chord', 'pyramid', 'flowchart', 'gantt', 'wordcloud', 'choropleth', 'symbolmap', 'pointmap', 'table', 'corr', 'pairplot', 'spark', 'bump', 'waffle', 'dendrogram', 'dotplot', 'rail', 'ribbon', 'dumbbell', 'alluvial', 'subplots', 'waterfall', 'ridgeline', 'hexbin', 'calendar'];

// Alias de nombres comunes: el agente puede usar el que conozca. No hace falta
// listar variantes con espacios, guiones, tildes ni "chart": normalizeType() las reduce.
export const ALIASES = {
  barplot: ['bar', { ci: true }], barh: ['bar', { horizontal: true }], stackedbar: ['bar', { stack: true }], groupedbar: 'bar', countplot: 'count', columns: 'column', lineplot: 'line', areaplot: 'area', stackedarea: ['area', { stack: true }],
  step: ['line', { curve: 'step' }], streamgraph: ['area', { stack: 'center' }], stream: ['area', { stack: 'center' }],
  lollipop: ['bar', { mark: 'lollipop' }], likert: ['bar', { stack: 'diverging' }], marimekko: ['bar', { stack: 'marimekko' }], mekko: ['bar', { stack: 'marimekko' }], mosaic: ['bar', { stack: 'marimekko' }], funnel: ['bar', { mark: 'funnel' }], embudo: ['bar', { mark: 'funnel' }], pareto: ['bar', { pareto: true }],
  waterfallchart: 'waterfall', cascada: 'waterfall', ridge: 'ridgeline', joyplot: 'ridgeline', ridgeplot: 'ridgeline', hist2d: ['hexbin', { shape: 'square' }], histogram2d: ['hexbin', { shape: 'square' }], calendarheatmap: 'calendar', calendario: 'calendar',
  scatterplot: 'scatter', histplot: 'hist', histogram: 'hist', histograma: 'hist', kdeplot: 'kde', density: 'kde', ecdfplot: 'ecdf',
  lmplot: 'regplot', reg: 'regplot', regression: 'regplot', joint: 'jointplot', boxplot: 'box', violinplot: 'violin',
  stripplot: 'strip', swarmplot: 'swarm', beeswarm: 'swarm', pointplot: 'point', forest: ['point', { horizontal: true, forest: true }], forestplot: ['point', { horizontal: true, forest: true }], spider: 'radar', doughnut: 'donut',
  areas: 'area', calor: 'heatmap', mapadecalor: 'heatmap', barrashorizontales: ['bar', { horizontal: true }], horizontalbar: ['bar', { horizontal: true }], barrasapiladas: ['bar', { stack: true }], serietemporal: 'line', timeseries: 'line', trend: 'line',
  barras: 'bar', columnas: 'column', lineas: 'line', dispersion: 'scatter', torta: 'pie', dona: 'donut', burbujas: 'bubble', cajas: 'box',
  dotmap: 'pointmap', tilemap: 'pointmap', basemap: 'pointmap', 'mapa-puntos': 'pointmap', 'mapa-de-puntos': 'pointmap', latlon: 'pointmap',
  graph: 'network', force: 'network', red: 'network', cuerdas: 'chord',
  populationpyramid: 'pyramid', population: 'pyramid', piramide: 'pyramid',
  diagram: 'flowchart', process: 'flowchart', diagrama: 'flowchart',
  map: 'choropleth', mapa: 'choropleth', choroplethmap: 'choropleth', symbol: 'symbolmap', bubblemap: 'symbolmap', 'mapa-simbolos': 'symbolmap',
  words: 'wordcloud', wordclouds: 'wordcloud', tagcloud: 'wordcloud', nube: 'wordcloud', 'nube-de-palabras': 'wordcloud', cloud: 'wordcloud',
  timeline: 'gantt', roadmap: 'gantt', schedule: 'gantt', cronograma: 'gantt', 'carta-gantt': 'gantt', planning: 'gantt',
  tabla: 'table', tables: 'table', datatable: 'table', grid: 'table', tableau: 'table', tabelle: 'table', tabela: 'table', spreadsheet: 'table', planilla: 'table',
  correlation: 'corr', correlations: 'corr', corrplot: 'corr', corrmatrix: 'corr', 'correlation-matrix': 'corr', correlogram: 'corr', correlograma: 'corr',
  correlacion: 'corr', 'matriz-correlacion': 'corr', 'matriz-de-correlacion': 'corr', clustermap: ['corr', { cluster: true }],
  pairs: 'pairplot', pairgrid: 'pairplot', splom: 'pairplot', scattermatrix: 'pairplot', 'scatterplot-matrix': 'pairplot', 'matriz-de-dispersion': 'pairplot',
  sparkline: 'spark', sparklines: 'spark', microchart: 'spark',
  alluvium: 'alluvial', bumpchart: 'bump', rank: 'bump', ranking: 'bump', slope: ['bump', { ends: 'first-last', scale: 'value' }], slopegraph: ['bump', { ends: 'first-last', scale: 'value' }],
  squares: 'waffle', unitchart: 'waffle', cuadros: 'waffle',
  dendrograma: 'dendrogram', linkage: 'dendrogram', hclust: 'dendrogram', 'cluster-tree': 'dendrogram',
  riel: 'rail', cinta: 'ribbon', pesas: 'dumbbell', mancuerna: 'dumbbell', dumbell: 'dumbbell', 'dot-range': 'dumbbell', 'range-dot': 'dumbbell', 'connected-dot': 'dumbbell', cintas: 'ribbon', 'range-rail': 'rail', 'field-rail': 'rail',
  wilkinson: 'dotplot', 'dot-histogram': 'dotplot', 'puntos-apilados': 'dotplot',
  subplot: 'subplots', multiplot: 'subplots', figure: 'subplots', 'subplot-mosaic': 'subplots',
  icicle: ['sunburst', { layout: 'icicle' }], partition: ['sunburst', { layout: 'icicle' }], tree: 'treemap', stat: 'kpi', stats: 'kpi', number: 'kpi', heat: 'heatmap', flow: 'sankey',
};

/** "Gráfico de líneas", "bar_chart" → "graficodelineas", "barchart": sin tildes, espacios ni guiones. */
const squash = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s_-]+/g, '');
const BY_NAME = new Map([...Object.entries(ALIASES).map(([k, v]) => [squash(k), v]), ...TYPES.map((t) => [t, t])]);
/** Nombres que se entienden (para sugerir el más parecido a uno desconocido). */
export const typeNames = () => [...BY_NAME.keys()];

/**
 * Tipo canónico + opciones implícitas del alias (p. ej. barplot → bar con ci).
 * `spec` decide los que dependen de lo que trae: un ranking sin series son
 * barras ordenadas, y un mosaico con `plots` es una grilla de paneles.
 */
export function normalizeType(t, spec = {}) {
  const k = squash(t ?? '');
  const bare = k.replace(/^(grafico|diagrama|carta)de/, '').replace(/(chart|plot|graph|graphic|diagram|diagrama)s?$/, '');
  if (k === 'mosaic' && Array.isArray(spec.plots)) return ['subplots', {}];
  if (/^rank(ing)?$/.test(bare) && !seriesField(spec) && !Array.isArray(spec.y)) return ['bar', { sort: 'desc' }];
  // Funciones de figura de seaborn: el tipo lo dice `kind`.
  const figure = { catplot: 'strip', relplot: 'scatter', displot: 'hist' }[k];
  if (figure) return normalizeType(typeof spec.kind === 'string' && BY_NAME.has(squash(spec.kind)) ? spec.kind : figure);
  const hit = BY_NAME.get(k) ?? BY_NAME.get(bare);
  if (!hit) return [String(t ?? '').trim().toLowerCase(), {}];
  return Array.isArray(hit) ? hit : [hit, {}];
}

const SEX = /^(sexo?|g[eé]nero|gender)$/i, AGE = /^(edad|age|grupo_?edad|age_?group|tramo_?(edad|etario)?)$/i;

/** Serie que falta: la única otra categoría (de 2 a 12 valores) que vuelve única cada fila de x. */
export function inferSeries(data, x, y) {
  // ¿Todas las filas distintas? Corta en la primera repetida: con miles de filas casi siempre es enseguida.
  const unique = (key) => { const seen = new Set(); return data.every((r) => { const k = key(r); return seen.size < seen.add(k).size; }); };
  const few = (f) => { const seen = new Set(); return data.every((r) => seen.add(r[f]).size <= 12) && seen.size > 1; };
  if (unique((r) => String(r[x]))) return undefined;
  const hit = fieldsOf(data).filter((f) => f !== x && f !== y && (fieldKind(data, f) === 'category' || f === 'series') && unique((r) => `${r[x]}\u0000${r[f]}`) && few(f));
  return hit.length === 1 ? hit[0] : undefined;
}

/**
 * Medidas de una tabla ancha sin campos dados (año, ingresos, costos): todas las
 * numéricas, si hay una fila por periodo y se pueden leer en un mismo eje.
 */
export function inferWide(data, x) {
  const kind = fieldKind(data, x);
  if (kind !== 'date' && kind !== 'year') return undefined;
  const fields = fieldsOf(data).filter((f) => f !== x);
  if (fields.length < 2 || fields.length > 8 || fields.some((f) => fieldKind(data, f) !== 'number') || uniq(data.map((r) => String(r[x]))).length < data.length) return undefined;
  const peaks = fields.map((f) => data.reduce((m, r) => { const v = Math.abs(num(r[f])); return v > m ? v : m; }, 0));
  return Math.min(...peaks) > 0 && Math.max(...peaks) / Math.min(...peaks) <= 10 ? fields : undefined;
}

export function inferType(spec, data = []) {
  if (Array.isArray(spec.plots)) return 'subplots';
  if (spec.items) return 'kpi';
  if (Array.isArray(spec.linkage)) return 'dendrogram';
  if (Array.isArray(spec.columns) || spec.pageSize !== undefined) return 'table';
  if (spec.geo) return 'choropleth';
  if (spec.lat || spec.lon || spec.tiles !== undefined) return 'pointmap';
  { const f = fieldsOf(data); if (findField(f, LAT_NAMES) && findField(f, LON_NAMES)) return 'pointmap'; }
  if ((typeof spec.text === 'string' && !(data[0] && spec.text in data[0])) || (Array.isArray(spec.text) && spec.text.length && typeof spec.text[0] === 'string') || spec.textField) return 'wordcloud';
  if (spec.start !== undefined && (spec.end !== undefined || spec.duration !== undefined) && typeof spec.start === 'string') return 'gantt';
  if (spec.nodes && spec.nodes.some?.((n) => n && n.type)) return 'flowchart';
  if (Array.isArray(spec.edges)) return 'flowchart';
  if (spec.nodes) return 'network';
  if (spec.matrix) return 'chord';
  if (spec.from || spec.to) return 'sankey';
  if (spec.path || spec.group) return 'treemap';
  if (spec.triangle !== undefined || spec.cluster !== undefined || spec.method !== undefined) return 'corr';
  if (Array.isArray(spec.vars) && !spec.x) return seriesField(spec) ? 'pairplot' : 'corr';
  if (spec.diag !== undefined || spec.corner !== undefined || spec.upper !== undefined) return 'pairplot';
  if (spec.size) return 'bubble';
  const fields = fieldsOf(data);
  if ((fields.includes('source') && fields.includes('target')) || (fields.includes('from') && fields.includes('to'))) return 'sankey';
  const kinds = Object.fromEntries(fields.map((f) => [f, fieldKind(data, f)]));
  // Dos fechas por fila (inicio y fin) y un nombre: un cronograma.
  if (fields.filter((f) => kinds[f] === 'date').length >= 2 && fields.some((f) => kinds[f] === 'category') && !spec.y && !spec.series) return 'gantt';
  const of = (kind) => fields.filter((f) => kinds[f] === kind);
  const cats = of('category'), nums = of('number');
  // Edad × sexo con una cuenta: una pirámide.
  if (!spec.x && !spec.y && !spec.series && nums.length) {
    const sex = fields.find((f) => SEX.test(f));
    // Con otra medida además de la edad son personas (estatura, peso…), no una cuenta por tramo.
    if (sex && fields.some((f) => AGE.test(f)) && nums.filter((f) => !AGE.test(f)).length === 1 && uniq(data.map((r) => r[sex])).length === 2) return 'pyramid';
  }
  // Una sola columna, de medidas: su distribución.
  if (fields.length === 1 && nums.length === 1 && !spec.y) return 'hist';
  if (!spec.x && spec.label && spec.value) return 'bar';
  // Dos medidas primero (precio, superficie, comuna): una dispersión.
  // Una sola medida pedida, entre varias columnas: su distribución (con dos columnas, la otra es `y`).
  const only = spec.x ?? spec.y;
  if (fields.length > 2 && typeof only === 'string' && !(spec.x && spec.y) && kinds[only] === 'number' && spec.value === undefined && uniq(data.map((r) => r[only])).length > 12 && !(spec.y && (of('date').length || of('year').length || cats.length))) return 'hist';
  // Dos categorías y una medida en `value`: una grilla. Y sin una medida clara y muchas filas por categoría, se cuentan.
  if (spec.x && spec.y && spec.value && kinds[spec.y] !== 'number') return 'heatmap';
  if (kinds[spec.x] === 'category' && !spec.y && !spec.value && (!nums.length || (nums.length > 1 && data.length >= 5 * uniq(data.map((r) => r[spec.x])).length))) return 'count';
  const pair = !spec.x && !spec.y && nums.length > 1 && kinds[fields[0]] === 'number' && !of('date').length && !of('year').length;
  const { x, y } = inferXY(pair ? { x: fields[0] } : spec, data);
  const xk = kinds[x];
  if (xk === 'date' || xk === 'year') return uniq(data.map((r) => r[x])).length > 1 ? 'line' : 'bar';
  if (xk === 'number' && kinds[y] === 'number' && x !== y) return 'scatter';
  if (cats.length >= 2 && !spec.series && nums.length && spec.value) return 'heatmap';
  return 'bar';
}
