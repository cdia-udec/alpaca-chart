// Revisión de un spec ANTES de dibujar: errores que impiden el gráfico y
// sugerencias de diseño (de los cursos de visualización para la gestión).
// Pensado para que un agente corrija su propio spec en un segundo intento.
import { ensureData, fieldsOf, hasField, fieldKind, uniq, num, blank, PlotError, toRows, seriesField, resetKinds, dayMonthOrder, readsEn, aggregateName, ordinalOrder, yearRole, inferXY, coord, findField, LON_NAMES, LAT_NAMES } from './data.js';
import { inferType, inferSeries, inferWide, TYPES, typeNames, normalizeType } from './infer.js';
import { validatePalette } from './palette.js';
import { themeFor, themes, palettes, ramps, isColor, familyNames, familyOf } from './theme.js';
import { byName, resolveColorScale, colorScaleNames, RAINBOW, binnedScale, withMidClass } from './colorscales.js';
import { schema, optionTypes } from './schema.js';
import { parseDate, isDateLike, percentScale } from './format.js';
import { autoLocale, isEn } from './i18n.js';
import { COLUMN_TYPES, columnType } from './charts/table.js';
import { VIEW_ID } from './viewcss.js';
import { NETWORK_LAYOUTS, NETWORK_ALIASES, TILE_PROVIDERS, TILE_FAMILY, TILE_ALIASES } from './enums.js';
import { parseAspect, NO_ASPECT } from './aspect.js';
import { childSpecs, mosaic } from './subplots.js';
import { rowFacet } from './facet.js';
import { rampHue } from './axes.js';

/** El índice registra aquí un dibujo de prueba (para revisar coincidencias de mapas). */
let RENDER_PROBE = null;
export const _setProbe = (fn) => { RENDER_PROBE = fn; };

/** Nunca lanza: si la revisión misma falla con un spec raro, lo dice como aviso y sigue. */
export function lint(spec = {}) {
  resetKinds(); // los datos pudieron cambiar desde la última llamada
  try { return lintSpec(spec); }
  catch (e) {
    const type = spec && typeof spec === 'object' && typeof spec.type === 'string' ? spec.type : 'auto';
    const why = String(e && e.message).split('\n')[0], en = isEn(spec?.locale);
    return { ok: true, type, errors: [], warnings: [{ code: 'lint-failed', message: en ? `The spec could not be fully checked: ${why}` : `No se pudo revisar el spec por completo: ${why}`, fix: en ? 'Check that every option has the type of the schema (`toolDefinition()`): strings where strings go, lists where lists go.' : 'Revisa que cada opción tenga el tipo del schema (`toolDefinition()`): textos donde van textos, listas donde van listas.' }], suggestions: [] };
  }
}

function lintSpec(spec = {}) {
  if (!spec || typeof spec !== 'object') spec = {};
  if (spec.plots !== undefined || /^(subplots?|multiplot|figure|subplot-mosaic)$/i.test(String(spec.type ?? '').trim())) return lintSubplots(spec);
  if (spec.data !== undefined) { const rows = toRows(spec.data); if (rows !== spec.data) spec = { ...spec, data: rows }; }
  // flowchart: `edges` vale como `data` (las conexiones); sin ninguno, basta con `nodes`.
  if (spec.data === undefined && typeof spec.type === 'string' && normalizeType(spec.type)[0] === 'flowchart' && (Array.isArray(spec.edges) || Array.isArray(spec.nodes))) spec = { ...spec, data: spec.edges ?? [] };
  // Una red también puede traer sus conexiones en `edges`.
  if (spec.data === undefined && Array.isArray(spec.edges)) spec = { ...spec, data: spec.edges };
  // Idioma de los mensajes: el del gráfico (con `locale: "auto"`, y en tablas sin locale, el reconocido del texto).
  const autoLang = spec.locale === 'auto' || (spec.locale === undefined && /^(table|tabla|tables|datatable|data-table|grid)$/i.test(String(spec.type || '')));
  if (autoLang) spec = { ...spec, locale: autoLocale(spec, Array.isArray(spec.data) ? spec.data : []) };
  const en = isEn(spec.locale);
  /** Mensajes nuevos: se escriben directo en ambos idiomas. */
  const L = (es, english) => (en ? english : es);
  const errors = [];
  const warnings = [];
  const tips = [];
  const err = (code, message, fix) => errors.push({ code, message, fix });
  const warn = (code, message, fix, option) => warnings.push({ code, message, fix, ...(option ? { option } : {}) });
  const sug = (code, message, fix) => tips.push({ code, message, fix });

  let data = [];
  const rawWords = !spec.data && (typeof spec.text === 'string' || Array.isArray(spec.text));
  const linkageOnly = Array.isArray(spec.linkage) && !spec.data;
  // Una red con posiciones dadas puede venir sin aristas: basta la tabla `nodes`.
  const presetNodes = spec.data === undefined && Array.isArray(spec.nodes) && spec.nodes.length && /^(preset|fixed|fija|posiciones)$/i.test(String(spec.layout ?? ''));
  // Las cuerdas aceptan `matrix` + `names`, y un diagrama de flujo sólo `nodes`.
  const matrixOnly = (spec.data === undefined && Array.isArray(spec.matrix)) || (Array.isArray(spec.data) && !spec.data.length && Array.isArray(spec.nodes) && spec.nodes.length > 0 && normalizeType(String(spec.type ?? ''))[0] === 'flowchart');
  // Un riel puede venir sin filas: todos sus extremos como números.
  const railOnly = spec.data === undefined && typeof spec.type === 'string' && normalizeType(spec.type)[0] === 'rail';
  // Una pirámide con vistas puede traer los datos sólo en ellas: se revisa la primera.
  const viewData = spec.data === undefined && Array.isArray(spec.views) && spec.views[0] && typeof spec.views[0] === 'object' && spec.views[0].data !== undefined ? spec.views[0].data : undefined;
  try { data = spec.type === 'kpi' || spec.items || rawWords || presetNodes || linkageOnly || railOnly || matrixOnly ? [] : ensureData(viewData !== undefined ? { data: viewData, locale: spec.locale } : spec); } catch (e) { err('data', e.message.split('\n')[0], dataFix(spec) ?? L('Pasa `data` como arreglo de filas: [{ categoria: "A", valor: 10 }]', 'Pass `data` as an array of rows: [{ category: "A", value: 10 }]')); }
  const type = spec.type && spec.type !== 'auto' ? normalizeType(spec.type, spec)[0] : inferType(spec, data);
  if (!KNOWN_TYPES.has(type)) {
    const name = String(spec.type).toLowerCase().replace(/[\s_-]+/g, ''), near = NEAREST.find(([re]) => re.test(name))?.[1] ?? didYouMean(name, typeNames());
    // Con un tipo parecido basta ese: la lista entera tapa la respuesta.
    err('type', L(`Tipo "${spec.type}" no soportado.`, `Chart type "${spec.type}" is not supported.`), near ? L(`Lo más cercano: \`type: "${normalizeType(near)[0]}"\`.`, `Closest: \`type: "${normalizeType(near)[0]}"\`.`) : L('Usa uno de: ', 'Use one of: ') + TYPES.join(', '));
  }
  yearRole(spec.time, spec.facet ?? spec.col, ['line', 'area', 'bar', 'column', 'bump', 'alluvial'].includes(type) ? spec.x : null);
  const fields = fieldsOf(data);
  // Un campo que recién aparece después de las primeras filas también existe.
  for (const k of FIELD_ROLES) for (const f of [].concat(spec[k] ?? [])) if (typeof f === 'string' && !fields.includes(f) && data.length > 50 && hasField(data, f)) fields.push(f);
  const check = (f, role) => {
    for (const ff of [].concat(f ?? [])) if (ff && !fields.includes(ff)) err('field', L(`El campo "${ff}" (${role}) no existe.`, `The field "${ff}" (${role}) does not exist.`), nearField(ff, role, fields, L) + L(`Campos disponibles: ${fields.join(', ')}`, `Available fields: ${fields.join(', ')}`));
  };
  if (data.length) {
    check(spec.x, 'x'); check(spec.y, 'y'); check(seriesField(spec), 'series'); if (type !== 'network') check(spec.size, 'size');
    if (!(type === 'rail' && typeof spec.value !== 'string')) check(spec.value, 'value'); check(spec.label, 'label'); if (!['network', 'flowchart'].includes(type)) check(spec.group, 'group'); check(spec.path, 'path');
    check(spec.from, 'from'); check(spec.to, 'to'); if (type === 'dendrogram') check(spec.sub, 'sub');
  } else if (type !== 'kpi' && !rawWords && !linkageOnly && !railOnly && !matrixOnly && !errors.length && !(typeof spec.empty === 'string' && spec.empty) && !(type === 'network' && Array.isArray(spec.nodes) && spec.nodes.length && /^(preset|fixed|fija|posiciones)$/i.test(String(spec.layout ?? '')))) err('empty', 'No hay filas en `data`.', 'Entrega al menos una fila, o `empty: "…"` con lo que se escribe cuando no hay.');
  if (typeof spec.kind === 'string' && /^(cat|rel|dis)plot$/i.test(String(spec.type))) { const { kind, ...rest } = spec; spec = rest; }

  // Título, bajada y fuente son opcionales y libres: lint no opina sobre ellos.

  const series = seriesField(spec);
  const nSeries = series && fields.includes(series) ? uniq(data.map((r) => String(r[series]))).length : Array.isArray(spec.y) ? spec.y.length : 1;
  // Colores de la paleta en uso (8 la de fábrica, 8 las familias): desde ahí, gris.
  let nColors = 8;
  try { nColors = Math.max(1, themeFor(spec).categorical.length); } catch { /* tema roto: se avisa abajo */ }
  // Un número con muchos valores va en una rampa: no son series.
  const ramped = rampHue({ ...spec, type }, data);
  if (nSeries > nColors && !ramped) warn('series-max', `${nSeries} series: solo hay ${nColors} colores distinguibles; desde la ${nColors + 1}.ª se pintan en gris.`, 'Agrupa la cola en "Otros", usa `highlight` o divide en varios gráficos.');

  if (type === 'bar') {
    const x = spec.x ?? fields.find((f) => fieldKind(data, f) === 'category');
    const nCat = x && fields.includes(x) ? uniq(data.map((r) => String(r[x]))).length : 0;
    if (nCat === 1 && nSeries === 1) sug('one-bar', 'Una sola barra no compara nada.', 'Usa `type: "kpi"` para mostrar el número.');
    const how = spec.aggregate ?? spec.estimator ?? (spec.ci || spec.errorbar || spec.band ? 'mean' : 'sum');
    if (nCat > 40 && !spec.top && !['sum', 'count'].includes(how)) warn('bars-cut', L(`${nCat} categorías: se muestran las 25 mayores; el resto se cuenta, porque un «${how}» no se puede sumar en "Otros".`, `${nCat} categories: the 25 largest are shown; the rest are only counted, because a "${how}" cannot be added up into "Other".`), L('Fija `top: N` para resumir la cola en "Otros" con el mismo cálculo.', 'Set `top: N` to summarize the tail as "Other" with the same statistic.'));
    else if (nCat > 40 && !spec.top) warn('too-many-bars', `${nCat} categorías: se mostrarán las 25 mayores y el resto como "Otros".`, 'Fija `top: N` para controlar el corte.');
    if (spec.stack && !['diverging', 'marimekko'].includes(spec.stack) && nSeries > 5) sug('stack-many', 'Apilar más de 5 series dificulta comparar los segmentos del medio.', 'Considera barras agrupadas, `highlight` o `stack: "percent"`.');
    if (x && fieldKind(data, x) === 'date' && nCat > 24) sug('bar-time', 'Muchos periodos en barras.', 'Para tendencias largas, `type: "line"` se lee mejor.');
  }
  if (type === 'bar' || type === 'column' || type === 'count') lintBar(spec, { data, fields, check, warn, sug, L });
  if (type === 'line' || type === 'area') {
    const x = spec.x;
    // Sobre los colores de la paleta ya avisa `series-max`.
    if (nSeries > 5 && nSeries <= nColors && spec.highlight === undefined && !spec.facet && !spec.col) sug('line-many', `${nSeries} líneas: se cruzan y cuesta seguir una.`, 'Usa `highlight: "Serie"` para destacar una y atenuar el resto, o separa en varios gráficos.');
    if (x && fields.includes(x) && fieldKind(data, x) === 'category' && !ordinalOrder(data.map((r) => r[x]))) sug('line-nominal', 'El eje x tiene categorías sin orden: las líneas sugieren continuidad.', 'Para comparar categorías usa `type: "bar"`.');
    const pts = x && fields.includes(x) ? uniq(data.map((r) => String(r[x]))).length : 0;
    if (pts && pts < 3) sug('line-few', 'Menos de 3 puntos en el tiempo.', 'Con 2 periodos, barras agrupadas o un `kpi` con variación comunican mejor.');
    if (Array.isArray(spec.y) && spec.y.length === 2 && !spec.index) {
      const [a, b] = spec.y.map((f) => Math.max(...data.map((r) => Math.abs(num(r[f]))).filter(Number.isFinite)));
      if (a && b && Math.max(a, b) / Math.min(a, b) > 10) warn('dual-scale', 'Las dos medidas tienen escalas muy distintas (no hay doble eje: inventa correlaciones).', 'Usa `index: true` (base 100) o dos gráficos separados.');
    }
  }
  if (type === 'donut' || type === 'pie') {
    const shape = type === 'pie' ? 'torta' : 'dona';
    const lf = spec.label ?? spec.x ?? fields.find((f) => fieldKind(data, f) === 'category');
    const vf = spec.value ?? spec.y ?? fields.find((f) => fieldKind(data, f) === 'number');
    const n = lf ? uniq(data.map((r) => String(r[lf]))).length : 0;
    if (n > 6) warn('donut-slices', `${n} segmentos: sobre 6 la ${shape} no se lee; se agrupan en "Otros".`, 'Usa `type: "bar"` o `type: "treemap"`.');
    if (n === 2 && !data.some((r) => num(r[vf]) < 0)) sug('donut-two', 'Dos segmentos son un solo número.', 'Usa `type: "kpi"` con el porcentaje.');
    if (vf && n >= 3) {
      const vals = data.map((r) => num(r[vf])).filter((v) => v > 0).sort((a, b) => b - a);
      if (vals.length >= 3 && vals[0] / vals[vals.length - 1] < 1.35) sug('donut-close', 'Los valores son muy parecidos: los ángulos no permiten compararlos.', 'Usa `type: "bar"` ordenado.');
    }
    if (vf && data.some((r) => num(r[vf]) < 0)) err('negative', L(`La ${shape} no admite valores negativos.`, `${type === 'pie' ? 'Pies' : 'Donuts'} cannot show negative values.`), L('Usa `type: "bar"`.', 'Use `type: "bar"`.'));
  }
  if (type === 'treemap') {
    const gf = spec.group ?? (Array.isArray(spec.path) && spec.path.length > 1 ? spec.path[0] : null);
    if (gf && fields.includes(gf) && uniq(data.map((r) => String(r[gf]))).length > 8) warn('groups-max', 'Más de 8 grupos: desde el 8.º van en gris "Otros".', 'Agrupa categorías o usa otro nivel de jerarquía.');
  }
  if (type === 'scatter' || type === 'bubble') {
    if (nSeries > 3 && spec.highlight === undefined && !ramped && !spec.facet && !spec.col) sug('scatter-colors', `${nSeries} grupos de color en dispersión: solo los 3 primeros colores son distinguibles entre todos los pares para daltonismo.`, 'Usa `highlight`, agrupa o separa en varios gráficos.');
    for (const f of [spec.x, spec.y]) if (typeof f === 'string' && fields.includes(f) && fieldKind(data, f) === 'category') { err('numeric-axis', L(`"${f}" no es numérico: una dispersión necesita dos medidas.`, `"${f}" is not numeric: a scatter needs two measures.`), L('Usa `type: "strip"` para ver cada punto por categoría, o `type: "bar"` con un valor por categoría.', 'Use `type: "strip"` to see every point per category, or `type: "bar"` with one value per category.')); break; }
    if (data.length > 2000) sug('overplot', `${data.length} puntos: puede haber sobreposición.`, 'Usa `type: "hexbin"`: el color dice cuántos hay en cada celda.');
  }
  // Campos de facetas y tiempo
  if (data.length) { check(spec.facet ?? spec.col, 'facet'); if (rowFacet({ ...spec, type })) check(spec.row, 'row'); check(spec.time, 'time'); check(spec.hue, 'hue'); }

  // Paleta propia: se valida con las mismas reglas que la de fábrica.
  const custom = spec.palette || (spec.theme && typeof spec.theme === 'object' && spec.theme.categorical);
  if (custom) {
    const th = themeFor(spec);
    const n = Math.max(2, Math.min(th.categorical.length, nSeries));
    // Una familia apagada a propósito se valida con su propio piso de croma.
    const fam = familyOf(spec.palette);
    const rep = validatePalette(th.categorical.slice(0, n), { mode: th.mode, surface: th.surface, pairs: type === 'scatter' || type === 'bubble' ? 'all' : 'adjacent', locale: spec.locale, ...(fam?.minChroma ? { minChroma: fam.minChroma } : {}) });
    for (const c of rep.checks) if (c.status === 'fail') warn('palette-' + c.name, L(`Paleta: ${c.detail}`, `Palette: ${c.detail}`), L('Cambia el orden o los tonos, o usa la paleta de fábrica.', 'Change the order or the tones, or use the default palette.'));
  }

  const numericIn = (f) => f && fields.includes(f) && ['number', 'year'].includes(fieldKind(data, f));
  if (['hist', 'kde', 'ecdf'].includes(type)) {
    const f = spec.x ?? spec.y;
    if (f && fields.includes(f) && !numericIn(f)) err('numeric', `"${f}" no es numérico: ${type} necesita una medida.`, 'Para contar categorías usa `type: "countplot"`.');
    if (data.length < 20 && !(f && fields.includes(f) && !numericIn(f))) sug('few-obs', `Solo ${data.length} observaciones: la forma de la distribución es poco confiable.`, 'Con pocos datos, `type: "strip"` muestra cada punto.');
  }
  if (['regplot', 'residplot', 'jointplot'].includes(type)) {
    for (const f of [spec.x, spec.y]) if (f && fields.includes(f) && !numericIn(f)) fieldKind(data, f) === 'date' ? err('numeric-date', L(`"${f}" son fechas: este ajuste pide un número.`, `"${f}" holds dates: this fit needs a number.`), L('Usa `type: "scatter"` con `trend: true` (acepta fechas en x), o `type: "line"`.', 'Use `type: "scatter"` with `trend: true` (it takes dates on x), or `type: "line"`.')) : err('numeric', `"${f}" no es numérico: la regresión necesita dos medidas.`, 'Usa `type: "box"` para comparar una medida entre categorías.');
    if (data.length < 8) warn('few-obs', `Solo ${data.length} puntos: la recta y su intervalo son poco confiables.`, 'Muestra los puntos con `type: "scatter"`.');
  }
  if ((type === 'corr' || type === 'pairplot') && data.length) {
    const longForm = type === 'corr' && typeof spec.x === 'string' && typeof spec.y === 'string' && typeof spec.value === 'string';
    if (!longForm) {
      const list = spec.vars ?? (Array.isArray(spec.y) ? spec.y : null);
      if (spec.vars !== undefined && !Array.isArray(spec.vars)) err('corr-vars', L('`vars` debe ser una lista de campos.', '`vars` must be a list of fields.'), 'vars: ["precio", "superficie", "antiguedad"]');
      if (Array.isArray(spec.vars)) check(spec.vars, 'vars');
      const hueF = seriesField(spec);
      const nums = (Array.isArray(list) ? list : fields.filter((f) => f !== hueF && f !== spec.label && fieldKind(data, f) === 'number')).filter((f) => fields.includes(f));
      if (Array.isArray(list)) for (const f of list) if (fields.includes(f) && fieldKind(data, f) !== 'number') err('corr-numeric', L(`"${f}" no es numérico: una correlación necesita medidas.`, `"${f}" is not numeric: a correlation needs measures.`), L('Quítalo de `vars`; para comparar una medida entre categorías usa `type: "box"`.', 'Drop it from `vars`; to compare a measure across categories use `type: "box"`.'));
      if (nums.length < 2) err('corr-vars', L(`Hay ${nums.length} campo(s) numérico(s): se necesitan al menos dos.`, `There are ${nums.length} numeric field(s): at least two are needed.`), L('Entrega filas con dos o más medidas, o indícalas en `vars: [...]`.', 'Pass rows with two or more measures, or list them in `vars: [...]`.'));
      const constant = nums.filter((f) => { const vs = data.map((r) => num(r[f])).filter(Number.isFinite); return vs.length > 1 && vs.every((v) => v === vs[0]); });
      if (constant.length) warn('corr-constant', L(`Sin variación: ${constant.join(', ')}. Su correlación no está definida (celda vacía).`, `No variation: ${constant.join(', ')}. Its correlation is undefined (empty cell).`), L('Quítalos de `vars`.', 'Drop them from `vars`.'));
      if (data.length < 10) warn('corr-few-rows', L(`Solo ${data.length} filas: una correlación con tan pocos casos es inestable.`, `Only ${data.length} rows: a correlation from so few cases is unstable.`), L('Muestra los puntos con `type: "scatter"`, o agrega `alpha: 0.05` para apagar lo no significativo.', 'Show the points with `type: "scatter"`, or add `alpha: 0.05` to grey out what is not significant.'));
      if (type === 'corr' && nums.length > 12 && !spec.cluster) sug('corr-many', L(`${nums.length} variables: el orden de los datos esconde los grupos que se mueven juntos.`, `${nums.length} variables: data order hides the groups that move together.`), L('Agrega `cluster: true` (o usa `type: "clustermap"`).', 'Add `cluster: true` (or use `type: "clustermap"`).'));
      if (type === 'corr' && nums.length > 30) warn('corr-too-many', L(`${nums.length} variables: las celdas quedan demasiado chicas para leerse.`, `${nums.length} variables: cells get too small to read.`), L('Elige las que importan con `vars: [...]`.', 'Pick the ones that matter with `vars: [...]`.'));
      if (type === 'pairplot' && !Array.isArray(list) && nums.length > 6) warn('pairplot-many', L(`${nums.length} campos numéricos: se dibujan solo los 6 primeros (${nums.slice(0, 6).join(', ')}).`, `${nums.length} numeric fields: only the first 6 are drawn (${nums.slice(0, 6).join(', ')}).`), L('Elige con `vars: [...]`, o usa `type: "corr"` para verlos todos.', 'Choose with `vars: [...]`, or use `type: "corr"` to see them all.'));
      if (type === 'pairplot' && Array.isArray(list) && list.length > 7) warn('pairplot-many', L(`${list.length} variables son ${list.length * list.length} paneles diminutos.`, `${list.length} variables make ${list.length * list.length} tiny panels.`), L('Deja 3–6 en `vars`, o usa `type: "corr"`.', 'Keep 3–6 in `vars`, or use `type: "corr"`.'));
      if (type === 'pairplot' && data.length > 3000) sug('pairplot-dense', L(`${data.length} filas: los puntos se tapan en cada panel.`, `${data.length} rows: points hide each other in every panel.`), L('Usa `type: "corr"`, o `radius: 1` con una muestra.', 'Use `type: "corr"`, or `radius: 1` with a sample.'));
    }
  }
  if (['box', 'violin'].includes(type) && data.length && spec.x && fields.includes(spec.x)) {
    const counts = new Map();
    for (const r of data) counts.set(String(r[spec.x]), (counts.get(String(r[spec.x])) || 0) + 1);
    const small = [...counts].filter(([, n]) => n < 5).map(([k]) => k);
    if (small.length) sug('few-per-group', `Grupos con menos de 5 datos: ${small.slice(0, 4).join(', ')}.`, '`type: "strip"` o `points: true` muestran cada observación.');
  }
  if (spec.fixedRadius && ['strip', 'box', 'violin', 'point'].includes(type)) sug('fixedradius-swarm', L('`fixedRadius` es del enjambre (swarm): en strip el radio ya es fijo.', '`fixedRadius` belongs to swarm: in strip the radius is already fixed.'), L('Quita `fixedRadius`, o usa `type: "swarm"`.', 'Drop `fixedRadius`, or use `type: "swarm"`.'));
  if (spec.leanDots && type !== 'strip' && type !== 'swarm') sug('lean-dots-type', L('`leanDots` sólo cambia los puntos de strip y swarm.', '`leanDots` only changes the dots of strip and swarm.'), L('Quítalo, o usa `type: "swarm"`.', 'Drop it, or use `type: "swarm"`.'));
  if (type === 'heatmap' && data.length) {
    for (const k of ['rowHref', 'colHref', 'rowTip', 'cellColor']) if (typeof spec[k] === 'string') check(spec[k], k);
    if (typeof spec.cellColor === 'string' && fields.includes(spec.cellColor)) {
      const named = uniq(data.map((r) => r[spec.cellColor]).filter((v) => v !== null && v !== undefined && v !== '' && v !== false).map(String)).filter((v) => !/^(#|rgba?\(|hsla?\(|var\()/i.test(v));
      const bare = named.filter((v) => !(spec.colors && spec.colors[v]));
      if (bare.length) sug('cellcolor-no-color', L(`Las clases de \`cellColor\` sin color en \`colors\` van en gris: ${bare.slice(0, 4).join(', ')}.`, `\`cellColor\` classes without a color in \`colors\` are drawn gray: ${bare.slice(0, 4).join(', ')}.`), `colors: { ${JSON.stringify(bare[0])}: "#7A3E9D" }`);
    }
    if (spec.groupColors && typeof spec.groupColors === 'object') {
      const gf = [spec.xGroup, spec.yGroup].filter((f) => typeof f === 'string' && fields.includes(f));
      if (!gf.length) warn('groupcolors-no-group', L('`groupColors` pinta las bandas de `xGroup` / `yGroup`, y no hay grupos.', '`groupColors` paints the bands of `xGroup` / `yGroup`, and there are no groups.'), L('Agrega `xGroup: "familia"`.', 'Add `xGroup: "family"`.'));
      else {
        const names = new Set(gf.flatMap((f) => data.map((r) => String(r[f] ?? ''))));
        const stray = Object.keys(spec.groupColors).filter((k) => !names.has(k));
        if (stray.length) sug('groupcolors-unknown', L(`\`groupColors\` nombra grupos que no están en los datos: ${stray.slice(0, 4).join(', ')}.`, `\`groupColors\` names groups that are not in the data: ${stray.slice(0, 4).join(', ')}.`), L('Usa los valores del campo de grupo, tal cual.', 'Use the values of the group field, exactly.'));
      }
    }
    if (spec.groupStripe !== undefined && !(spec.groupColors && typeof spec.groupColors === 'object')) sug('groupstripe-no-colors', L('`groupStripe` ubica la franja de `groupColors`, y no hay `groupColors`: no hace nada.', '`groupStripe` places the stripe of `groupColors`, and there is no `groupColors`: it does nothing.'), 'groupColors: { "Minería": "#b5651d" }');
    if (spec.midClass && typeof spec.midClass === 'object' && !isColor(spec.midClass.color)) warn('midclass-color', L('`midClass.color` no es un color: la clase del medio va en el tinte del tema.', '`midClass.color` is not a color: the middle class takes the theme tint.'), 'midClass: { color: "#f3ece0" }');
    if (spec.diagonal && !(typeof spec.diagonal === 'string' || (typeof spec.diagonal === 'object' && spec.diagonal.label))) sug('diagonal-label', L('La diagonal va aparte pero sin nombre: la leyenda no dice qué significa.', 'The diagonal is drawn apart but unnamed: the legend does not say what it means.'), L('diagonal: { label: "Vive donde nació" }', 'diagonal: { label: "Lives where born" }'));
  }
  {
    const cs = spec.colorScale ?? spec.cmap ?? spec.colormap;
    const br = cs && typeof cs === 'object' && Array.isArray(cs.breaks) ? cs.breaks.map(Number) : [];
    const rep = br.filter((b, i) => i > 0 && b === br[i - 1]);
    if (rep.length) sug('colorscale-repeated-breaks', L(`Cortes repetidos (${uniq(rep).join(', ')}): la clase vacía entre ellos se funde y su color no se usa.`, `Repeated breaks (${uniq(rep).join(', ')}): the empty class between them is merged and its color is not used.`), L('Normal con cuantiles de datos con empates; si la leyenda es tuya, dibuja las mismas clases.', 'Expected with quantiles of tied data; if you draw your own key, draw the same classes.'));
  }
  if (type === 'dotplot' && data.length && !spec.facet && !spec.col) {
    for (const r of [].concat(spec.refLines ?? [])) {
      const f = r && typeof r === 'object' ? r.x ?? r.value : undefined;
      if (typeof f !== 'string' || !fields.includes(f)) continue;
      const vs = uniq(data.map((d) => num(d[f])).filter(Number.isFinite));
      if (vs.length !== 1) warn('refline-field', L(`La referencia lee \`${f}\`, pero sus filas no dicen un solo valor (${vs.length}): no se dibuja.`, `The reference reads \`${f}\`, but its rows do not hold one value (${vs.length}): it is not drawn.`), L('Pasa el número: refLines: [{ x: 18.4, label: "Chile" }].', 'Pass the number: refLines: [{ x: 18.4, label: "Chile" }].'));
    }
  }
  if (type === 'waffle' && spec.perSquare && data.length) {
    const vf = spec.value ?? (typeof spec.y === 'string' ? spec.y : null);
    const total = vf && fields.includes(vf) ? data.reduce((t, r) => { const v = num(r[vf]); return t + (Number.isFinite(v) && v > 0 ? v : 0); }, 0) : data.length;
    if ((spec.unit !== undefined && +spec.unit !== 1) || (spec.unit === undefined && total > (spec.maxSquares ?? 400))) warn('waffle-persquare-unit', L('`perSquare` necesita que cada cuadro sea una unidad: con este total un cuadro vale más de una y se vuelve a un tooltip por serie.', '`perSquare` needs each square to be one unit: with this total a square is worth more than one, so it falls back to one tooltip per series.'), L('Sube `maxSquares` sobre el total, o quita `perSquare`.', 'Raise `maxSquares` above the total, or drop `perSquare`.'));
  }
  if (type === 'radar' && nSeries > 4) warn('radar-many', `${nSeries} series en un radar se tapan entre sí.`, 'Usa `highlight`, `facet` o barras agrupadas.');
  if (['box', 'violin', 'strip', 'swarm', 'hist', 'kde', 'ecdf', 'ridgeline'].includes(type) && !spec.clamp && (spec.xScale === 'log' || spec.yScale === 'log')) {
    const f = [spec.y, spec.x].find(numericIn), n = f ? data.filter((r) => num(r[f]) <= 0).length : 0;
    if (n) warn('log-nonpositive', L(`${n} valor(es) ≤ 0 en \`${f}\` quedan fuera: la escala log no los puede mostrar (tampoco entran en la mediana ni en los cuartiles).`, `${n} value(s) ≤ 0 in \`${f}\` are left out: a log scale cannot show them (nor do they enter the median or the quartiles).`), L('Quita la escala log si esos valores importan.', 'Drop the log scale if those values matter.'));
  }
  if ((type === 'line' || type === 'area') && spec.yScale === 'log' && data.some((r) => num(r[Array.isArray(spec.y) ? spec.y[0] : spec.y]) <= 0)) warn('log-nonpositive', 'Hay valores ≤ 0: la escala log no los puede mostrar.', 'Quita la escala log o filtra esos valores.');

  if (type === 'choropleth' || type === 'symbolmap') {
    const _unmatched = [];
    try { RENDER_PROBE?.({ ...spec, _unmatched }); } catch { /* el error ya se reporta al dibujar */ }
    if (_unmatched.length) warn('geo-unmatched', `${_unmatched.length} fila(s) no coinciden con el mapa: ${_unmatched.slice(0, 5).join(', ')}.`, 'Revisa los nombres o usa códigos (p. ej. "XIII", "ARG", "TX"), o indica `featureKey`.');
  }
  // Formas punteadas: sin explicación, el rayado no se entiende.
  if ((spec.dashed !== undefined && spec.dashed !== false) || spec.dashedFrom !== undefined) {
    if (spec.dashedLabel === undefined) sug('dashed-label', 'Hay formas punteadas pero no se dice qué significan (la leyenda dirá "Estimado").', 'Agrega `dashedLabel: "Proyección"`, "Cifra preliminar" o lo que corresponda.');
    if (spec.dashedFrom !== undefined && !['line', 'area', 'bar', 'column', 'count'].includes(type)) warn('dashed-from-type', '`dashedFrom` solo aplica a líneas, áreas y columnas con eje de tiempo.', 'Usa `dashed` con una lista de categorías o un campo de los datos.');
  }
  if (type === 'pyramid') {
    const sf = spec.sex ?? seriesField(spec);
    if (sf && fields.includes(sf)) { const n = uniq(data.map((r) => String(r[sf]))).length; if (n !== 2) err('pyramid-sides', `La pirámide necesita exactamente 2 grupos en "${sf}" (hay ${n}).`, 'Usa `type: "bar"` con `series` para más grupos.'); }
    if (!spec.perYear && !spec.views && (spec.compareData || (spec.compare !== undefined && spec.compare !== false))) {
      const _ageGap = [];
      try { RENDER_PROBE?.({ ...spec, _ageGap }); } catch { /* el error ya se reporta al dibujar */ }
      if (_ageGap.length) warn('pyramid-ages', L(`Los dos periodos no usan los mismos tramos de edad (${_ageGap.slice(0, 5).join(', ')}${_ageGap.length > 5 ? '…' : ''}): cada uno queda en su propia fila y el contorno no se compara con las barras.`, `The two periods do not use the same age brackets (${_ageGap.slice(0, 5).join(', ')}${_ageGap.length > 5 ? '…' : ''}): each gets its own row and the outline does not compare with the bars.`), L('Agrupa los dos en los mismos tramos (y con el mismo rótulo), o usa `perYear: true`, que compara por año de edad.', 'Group both into the same brackets (with the same labels), or use `perYear: true`, which compares per year of age.'));
    }
  }
  if (type === 'chord' && data.length && uniq(data.flatMap((r) => [r[spec.from ?? 'from'], r[spec.to ?? 'to']])).length > 16) warn('chord-many', 'Más de 16 grupos en un diagrama de cuerdas: los arcos se vuelven ilegibles.', 'Agrupa los menores en "Otros" o usa `type: "sankey"`.');
  // Red: `size`, `href`, `hollow` y `filled` son campos de la tabla `nodes`.
  if (type === 'network' && Array.isArray(spec.nodes) && spec.nodes.length) {
    const nf = fieldsOf(spec.nodes);
    for (const k of ['size', 'href', 'hollow', 'filled']) if (typeof spec[k] === 'string' && !nf.includes(spec[k])) err('node-field', L(`El campo "${spec[k]}" (${k}) no existe en \`nodes\`.`, `The field "${spec[k]}" (${k}) is not in \`nodes\`.`), L(`Campos de nodes: ${nf.join(', ')}`, `Fields of nodes: ${nf.join(', ')}`));
  }
  if (type === 'network' && spec.stretch === true && !/^(preset|fixed|fija|posiciones)$/i.test(String(spec.layout ?? ''))) warn('network-stretch', L('`stretch` sólo aplica a `layout: "preset"`.', '`stretch` only applies to `layout: "preset"`.'), L('Quita `stretch` o usa posiciones dadas.', 'Drop `stretch` or use given positions.'));
  if (type === 'network' && data.length > 2000) sug('network-big', `${data.length} conexiones: la red puede verse como una mancha.`, 'Filtra las conexiones débiles o usa `layout: "circular"` o `layout: "clusters"`.');

  if (type === 'wordcloud') {
    if (!data.length && !spec.text) err('empty', 'La nube no tiene palabras.', 'Pasa filas { palabra, valor } o `text: "…"` con el texto a contar.');
    if (data.length && data.length <= 12) sug('wordcloud-few', `Con ${data.length} palabras, una nube compara mal los tamaños.`, 'Para ordenar y comparar, usa `type: "bar"` con `top: 15`.');
  }
  if (type === 'gantt' && data.length) {
    const sF = spec.start ?? fields.find((f) => /^(start|inicio|desde|begin|comienzo|from)/i.test(f));
    const eF = spec.end ?? fields.find((f) => /^(end|fin|hasta|finish|termino|término|due|vence|to)$/i.test(f));
    if (!sF) err('gantt-start', 'La carta Gantt necesita una fecha de inicio por tarea.', 'Indica `start` y `end` (o `duration`): start: "inicio", end: "fin".');
    else if (eF && fields.includes(eF)) {
      const back = data.filter((r) => { const a = parseDate(r[sF]), b = parseDate(r[eF]); return Number.isFinite(a) && Number.isFinite(b) && b < a; });
      if (back.length) warn('gantt-backwards', `${back.length} tarea(s) terminan antes de empezar.`, 'Revisa si `start` y `end` están invertidos.');
    }
    if (data.length > 40) sug('gantt-many', `${data.length} tareas en una sola carta: cuesta encontrar la ruta crítica.`, 'Agrupa por fase con `group`, resume subtareas o usa `facet` por equipo.');
    // Sólo si hoy cae dentro del plan: en uno pasado o futuro la línea no se vería.
    if (spec.today === undefined && ![].concat(spec.refLines ?? []).length && sF && fields.includes(sF)) {
      const ts = data.flatMap((r) => [r[sF], eF && r[eF]]).filter(isDateLike).map(parseDate).filter(Number.isFinite), now = Date.now();
      if (ts.some((t) => t <= now) && ts.some((t) => t >= now)) sug('gantt-today', 'Una línea de "hoy" dice de un vistazo qué va atrasado.', 'Agrega `today: true`.');
    }
  }
  if (type === 'gantt' && data.length) {
    const gF = spec.group ?? seriesField(spec);
    if (gF && fields.includes(gF)) {
      const phases = uniq(data.map((r) => String(r[gF] ?? '')));
      if (spec.collapsed !== undefined && spec.collapsed !== true && spec.collapsed !== false) {
        const bad = [].concat(spec.collapsed).map(String).filter((v) => !phases.includes(v));
        if (bad.length) warn('gantt-collapsed-unknown', L(`\`collapsed\` nombra fases que no existen: ${bad.slice(0, 4).join(', ')}.`, `\`collapsed\` names phases that do not exist: ${bad.slice(0, 4).join(', ')}.`), L(`Usa valores de \`${gF}\`: ${phases.slice(0, 6).join(', ')}.`, `Use values of \`${gF}\`: ${phases.slice(0, 6).join(', ')}.`));
      }
      if (data.length > 25 && spec.collapsed === undefined) sug('gantt-collapse', L(`${data.length} tareas: plegar las fases terminadas acorta la carta.`, `${data.length} tasks: collapsing finished phases shortens the chart.`), L(`Agrega \`collapsed: ["${phases[0]}"]\` (o \`true\` para ver solo el resumen).`, `Add \`collapsed: ["${phases[0]}"]\` (or \`true\` for the summary only).`));
    }
  }
  if (type === 'rail') {
    lintRail(spec, 'rail', { data, fields, check, err, warn, L });
    if (data.length > 1) warn('rail-rows', L(`Un riel dibuja una fila: se usa la primera de ${data.length}.`, `A rail draws one row: the first of ${data.length} is used.`), L('Un `plot` por celda, con `data: [fila]`; para una tabla entera, `type: "table"` con una columna `range`.', 'One `plot` per cell, with `data: [row]`; for a whole table, `type: "table"` with a `range` column.'));
    const has = (k) => spec[k] !== undefined && spec[k] !== null;
    if (!(has('min') && has('max')) && !Array.isArray(spec.domain)) sug('rail-no-range', L('Sin `min` y `max` (ni `domain`) el riel no tiene escala: se escribe sólo la cifra.', 'Without `min` and `max` (or `domain`) the rail has no scale: only the figure is written.'), L('Da `min` y `max` (campos o números), o `domain: [desde, hasta]`.', 'Give `min` and `max` (fields or numbers), or `domain: [from, to]`.'));
    if (spec.value === undefined && spec.x === undefined && spec.y === undefined) err('rail-value', L('El riel no dice cuál es el valor de la fila.', 'The rail does not say which value is the row\'s.'), L('Usa `value: "campo"` (o un número).', 'Use `value: "field"` (or a number).'));
  }
  if (type === 'table' && data.length) {
    const cols = Array.isArray(spec.columns) ? spec.columns : [];
    for (const c of cols) {
      const f = typeof c === 'string' ? c : c && typeof c === 'object' ? c.field ?? c.key ?? c.name : undefined;
      if (c && typeof c === 'object' && c.type !== undefined && !columnType(c.type)) {
        const near = didYouMean(String(c.type), COLUMN_TYPES);
        err('table-column-type', L(`Tipo de columna "${c.type}" desconocido${f ? ` (columna "${f}")` : ''}.`, `Unknown column type "${c.type}"${f ? ` (column "${f}")` : ''}.`), (near ? L(`¿Quisiste decir "${near}"? `, `Did you mean "${near}"? `) : '') + L(`Tipos: ${COLUMN_TYPES.join(', ')}.`, `Types: ${COLUMN_TYPES.join(', ')}.`));
      }
      if (f === undefined && !(c && typeof c === 'object' && columnType(c.type) === 'rank')) err('table-column', L('Una columna no dice qué campo muestra.', 'A column does not say which field it shows.'), L('Usa `columns: ["region", { field: "ventas", type: "bar" }]`.', 'Use `columns: ["region", { field: "sales", type: "bar" }]`.'));
      else if (f !== undefined) check(f, 'columns');
      if (c && typeof c === 'object' && typeof c.target === 'string') check(c.target, 'columns.target');
      if (c && typeof c === 'object' && columnType(c.type) === 'range') lintRail(c, `columns["${f}"]`, { data, fields, check, err, warn, L });
      if (c && typeof c === 'object' && typeof c.formatBy === 'string') check(c.formatBy, 'columns.formatBy');
      if (c && typeof c === 'object' && c.formatBy !== undefined && c.type !== undefined && !['number', 'bar', 'heat', 'delta', 'range'].includes(columnType(c.type))) warn('table-formatby-type', L(`\`formatBy\` sólo aplica a columnas number, bar, heat, delta y range (columna "${f}").`, `\`formatBy\` only applies to number, bar, heat, delta and range columns (column "${f}").`), L('Quita `formatBy` o cambia el tipo de la columna.', 'Remove `formatBy` or change the column type.'));
      if (c && typeof c === 'object' && c.formatBy !== undefined && columnType(c.type) === 'bar') sug('table-formatby-bar', L(`Barras en unidades distintas por fila (columna "${f}") se comparan entre sí aunque no midan lo mismo.`, `Bars in different units per row (column "${f}") are compared with each other although they do not measure the same thing.`), L('Usa `type: "range"` (un riel por fila) o `type: "number"`.', 'Use `type: "range"` (one rail per row) or `type: "number"`.'));
    }
    const by = spec.sortBy ?? spec.orderBy;
    if (by !== undefined && !fields.includes(by) && !cols.some((c) => c && typeof c === 'object' && String(c.label) === String(by)) && !['#', 'rank'].includes(String(by))) {
      const near = didYouMean(String(by), fields);
      err('table-sort', L(`\`sortBy: "${by}"\` no es una columna.`, `\`sortBy: "${by}"\` is not a column.`), (near ? L(`¿Quisiste decir "${near}"? `, `Did you mean "${near}"? `) : '') + L(`Campos: ${fields.join(', ')}.`, `Fields: ${fields.join(', ')}.`));
    }
    if (spec.pageSize !== undefined && spec.pageSize !== false && !(Number.isFinite(+spec.pageSize) && +spec.pageSize >= 1)) err('table-page-size', L('`pageSize` debe ser un entero positivo (o false).', '`pageSize` must be a positive integer (or false).'), 'pageSize: 10');
    const nCols = cols.length || fields.length;
    if (nCols > 8) warn('table-wide', L(`${nCols} columnas: en pantallas angostas la tabla pasa a tarjetas largas y en escritorio se aprieta.`, `${nCols} columns: on narrow screens the table turns into long cards, and it gets cramped on desktop.`), L('Deja las 4–7 columnas que responden la pregunta del título con `columns: [...]`.', 'Keep the 4–7 columns that answer the title\'s question with `columns: [...]`.'));
    if (data.length > 15 && spec.pageSize === false) sug('table-long', L(`${data.length} filas sin paginar hacen una imagen muy alta.`, `${data.length} unpaginated rows make a very tall image.`), L('Quita `pageSize: false` (páginas de 10), o usa `top: 15` con un orden.', 'Drop `pageSize: false` (pages of 10), or use `top: 15` with a sort.'));
    if (data.length > 0 && data.length <= 3 && nCols <= 2) sug('table-tiny', L('Una tabla de pocas cifras dice más como indicadores.', 'A table with so few numbers works better as indicators.'), L('Usa `type: "kpi"` con `items`.', 'Use `type: "kpi"` with `items`.'));
  }
  if (type === 'kpi' && ![].concat(spec.items || spec.data || []).length) err('items', 'El KPI necesita `items`.', 'items: [{ label: "Ventas", value: 1250, delta: 0.12, period: "vs 2025" }]');

  // `aspect`: un formato que no se reconoce, o que no manda (ancho y alto dados, tablas).
  if (spec.aspect !== undefined && spec.aspect !== null && spec.aspect !== false) {
    if (!parseAspect(spec.aspect)) warn('aspect', L(`\`aspect: ${JSON.stringify(spec.aspect)}\` no es un formato: se ignora.`, `\`aspect: ${JSON.stringify(spec.aspect)}\` is not a format: it is ignored.`), L('Usa "16:9", "4:3", "1:1", "4:5", "9:16" / "reel", un "W:H" o un número (ancho / alto).', 'Use "16:9", "4:3", "1:1", "4:5", "9:16" / "reel", any "W:H", or a number (width / height).'));
    else if (NO_ASPECT.has(type)) warn('aspect-ignored', L(`\`${type}\` se mide por su contenido: \`aspect\` se ignora.`, `\`${type}\` is sized by its content: \`aspect\` is ignored.`), L('Quita `aspect`, o fija `width`.', 'Drop `aspect`, or set `width`.'));
    else if (+spec.width > 0 && +spec.height > 0) warn('aspect-ignored', L('Con `width` y `height`, `aspect` se ignora.', 'With both `width` and `height`, `aspect` is ignored.'), L('Deja `aspect` con `width` (o `height`) solo, o quita `aspect`.', 'Keep `aspect` with `width` (or `height`) alone, or drop `aspect`.'));
  }

  if (data.length) checkValues(spec, { type, data, fields, check, err, warn, sug, L });
  checkOptions(spec, { type, data, fields, err, warn, sug, L });

  if (en) for (const list of [errors, warnings, tips]) list.forEach((it, i) => { list[i] = toEnglish(it); });
  return { ok: errors.length === 0, type, errors, warnings, suggestions: tips };
}

/** Subplots: se revisa la grilla y cada panel (con lo que hereda); un aviso dice de qué panel es. */
function lintSubplots(spec) {
  const en = isEn(spec.locale);
  const L = (es, english) => (en ? english : es);
  const out = { errors: [], warnings: [], suggestions: [] };
  const err = (code, message, fix) => out.errors.push({ code, message, fix });
  const warn = (code, message, fix) => out.warnings.push({ code, message, fix });
  const type = 'subplots', plots = spec.plots;
  const example = 'plots: [{ type: "line", x: "year", y: "sales" }, { type: "bar", x: "region", y: "sales" }]';
  if (!Array.isArray(plots) || !plots.length) { err('subplots-plots', L('`plots` debe ser una lista de gráficos.', '`plots` must be a list of charts.'), example); return { ok: false, type, ...out }; }
  if (spec.layout !== undefined) try { mosaic(spec.layout, plots.length, spec.locale); } catch (e) { err('subplots-layout', e.message.split('\n')[0], e.hint); }
  if (spec.facet !== undefined || spec.col !== undefined) warn('subplots-facet', L('`facet` va en cada panel, no en la grilla: lo hereda cada uno.', '`facet` belongs to a panel, not to the grid: every panel inherits it.'), L('Pon `facet` dentro del panel que lo necesita.', 'Put `facet` inside the panel that needs it.'));
  for (const [k, n] of [['widths', 'columns'], ['heights', 'rows']]) if (spec[k] !== undefined && !(Array.isArray(spec[k]) && spec[k].every((v) => +v > 0))) err('subplots-' + k, L(`\`${k}\` es una lista de proporciones, una por ${n === 'columns' ? 'columna' : 'fila'}.`, `\`${k}\` is a list of ratios, one per ${n === 'columns' ? 'column' : 'row'}.`), `${k}: [2, 1]`);
  // Nombres desconocidos de la grilla: una vez, no una por panel.
  const known = knownOptions(), stray = new Set();
  for (const k of Object.keys(spec)) if (!known.has(k) && !k.startsWith('_')) {
    stray.add(k);
    const near = didYouMean(k, known);
    warn('unknown-option', L(`Opción desconocida \`${k}\`: se ignora.`, `Unknown option \`${k}\`: it is ignored.`), near ? L(`¿Quisiste decir \`${near}\`?`, `Did you mean \`${near}\`?`) : L('Revisa el nombre en el schema.', 'Check the name in the schema.'));
  }
  for (const k of ['refLines', 'annotations']) if (spec[k] !== undefined && [].concat(spec[k] ?? []).length) warn('option-ignored', L(`\`${k}\` en la figura no se dibuja: es de cada panel.`, `\`${k}\` on the figure is not drawn: it belongs to each panel.`), `plots: [{ …, ${k}: […] }]`, k);
  const kids = childSpecs(spec.type && !/^(subplots?|multiplot|figure|mosaic|subplot-mosaic|auto)$/i.test(String(spec.type).trim()) ? { ...spec, _childType: spec.type } : spec);
  kids.forEach((s, i) => {
    if (!s || typeof s !== 'object') { err('subplots-plot', L(`plots[${i}] no es un gráfico.`, `plots[${i}] is not a chart.`), example); return; }
    const rep = lint(Object.fromEntries(Object.entries(s).filter(([k]) => !stray.has(k))));
    // Una opción heredada de la grilla que este panel no usa no es un error del panel.
    const own = (it) => it.code !== 'option-ignored' || (plots[i][it.option] !== undefined && it.option !== 'span' && it.option !== 'rowSpan');
    for (const k of ['errors', 'warnings', 'suggestions']) for (const it of rep[k].filter(own)) out[k].push({ ...it, message: `plots[${i}]: ${it.message}`, plot: i });
  });
  return { ok: !out.errors.length, type, ...out };
}

// ── English messages (locale: "en") ───────────────────────────────────────
// Agents read these to repair their own spec, so they follow the chart's
// language. The Spanish message is the source; dynamic parts are reused.
const qs = (s) => [...String(s).matchAll(/"([^"]*)"/g)].map((m) => m[1]);
const n0 = (s) => (/(\d+)/.exec(String(s)) || [])[1];
const after = (s) => String(s ?? '').replace(/^[^:]*:\s*/, '');
const EN = {
  empty: () => ['`data` has no rows.', 'Pass at least one row.'],
  'series-max': (m) => { const k = +(m.message.match(/solo hay (\d+)/) || [, 8])[1]; return [`${n0(m.message)} series: there are only ${k} distinguishable colors; from the ${k + 1}th on they turn gray.`, 'Fold the tail into "Other", use `highlight` or split into several charts.']; },
  'one-bar': () => ['A single bar compares nothing.', 'Use `type: "kpi"` to show the number.'],
  'too-many-bars': (m) => [`${n0(m.message)} categories: the 25 largest will be shown and the rest folded into "Other".`, 'Set `top: N` to control the cut.'],
  'stack-many': () => ['Stacking more than 5 series makes the middle segments hard to compare.', 'Consider grouped bars, `highlight` or `stack: "percent"`.'],
  'bar-time': () => ['Many periods drawn as bars.', 'For long trends, `type: "line"` reads better.'],
  'line-many': (m) => [`${n0(m.message)} lines: they cross and each one is hard to follow.`, 'Use `highlight: "Series"` to emphasize one and mute the rest, or split into several charts.'],
  'line-nominal': () => ['The x axis holds unordered categories: lines suggest continuity.', 'To compare categories, use `type: "bar"`.'],
  'line-few': () => ['Fewer than 3 points in time.', 'With 2 periods, grouped bars or a `kpi` with its change say it better.'],
  'dual-scale': () => ['The two measures have very different scales (there is no dual axis: it invents correlations).', 'Use `index: true` (base 100) or two separate charts.'],
  'donut-slices': (m) => [`${n0(m.message)} slices: beyond 6 a ${/torta/.test(m.message) ? 'pie' : 'donut'} cannot be read; the rest fold into "Other".`, 'Use `type: "bar"` or `type: "treemap"`.'],
  'donut-two': () => ['Two slices are a single number.', 'Use `type: "kpi"` with the percentage.'],
  'donut-close': () => ['The values are very similar: angles cannot tell them apart.', 'Use a sorted `type: "bar"`.'],
  'groups-max': () => ['More than 8 groups: from the 8th on they go into a gray "Other".', 'Merge categories or use another hierarchy level.'],
  'scatter-colors': (m) => [`${n0(m.message)} color groups in a scatter: only the first 3 colors stay distinct across every pair for color-blind readers.`, 'Use `highlight`, merge groups or split into several charts.'],
  overplot: (m) => [`${n0(m.message)} points: they may overlap.`, 'Use `type: "hexbin"`: color says how many fall in each cell.'],
  numeric: (m) => { const [f] = qs(m.message); return /regresi/.test(m.message) ? [`"${f}" is not numeric: a regression needs two measures.`, 'Use `type: "box"` to compare a measure across categories.'] : [`"${f}" is not numeric: this chart needs a measure.`, 'To count categories, use `type: "countplot"`.']; },
  'few-obs': (m) => (/recta/.test(m.message) ? [`Only ${n0(m.message)} points: the fit and its interval are unreliable.`, 'Show the points with `type: "scatter"`.'] : [`Only ${n0(m.message)} observations: the shape of the distribution is unreliable.`, 'With little data, `type: "strip"` shows every point.']),
  'few-per-group': (m) => [`Groups with fewer than 5 observations: ${after(m.message).replace(/\.$/, '')}.`, '`type: "strip"` or `points: true` show each observation.'],
  'radar-many': (m) => [`${n0(m.message)} series on a radar hide one another.`, 'Use `highlight`, `facet` or grouped bars.'],
  'log-nonpositive': () => ['There are values ≤ 0: a log scale cannot show them.', 'Drop the log scale or filter those values.'],
  'geo-unmatched': (m) => [`${n0(m.message)} row(s) match no shape on the map: ${after(m.message).replace(/\.$/, '')}.`, 'Check the names or use codes ("XIII", "ARG", "TX"), or set `featureKey`.'],
  'dashed-label': () => ['Some shapes are dashed but nothing says what they mean (the legend will say "Estimate").', 'Add `dashedLabel: "Projection"`, "Preliminary" or whatever applies.'],
  'dashed-from-type': () => ['`dashedFrom` only applies to lines, areas and columns on a time axis.', 'Use `dashed` with a list of categories or a data field.'],
  'pyramid-sides': (m) => { const [f] = qs(m.message); return [`A population pyramid needs exactly 2 groups in "${f}" (found ${(/hay (\d+)/.exec(m.message) || [])[1]}).`, 'Use `type: "bar"` with `series` for more groups.']; },
  'chord-many': () => ['More than 16 groups in a chord diagram: the ribbons become unreadable.', 'Fold the smallest into "Other" or use `type: "sankey"`.'],
  'network-big': (m) => [`${n0(m.message)} links: the network may look like a blob.`, 'Filter weak links or use `layout: "circular"` or `layout: "clusters"`.'],
  'gantt-start': () => ['A Gantt chart needs a start date per task.', 'Set `start` and `end` (or `duration`): start: "start", end: "end".'],
  'gantt-backwards': (m) => [`${n0(m.message)} task(s) end before they start.`, 'Check whether `start` and `end` are swapped.'],
  'gantt-many': (m) => [`${n0(m.message)} tasks in one chart: the critical path is hard to find.`, 'Group by phase with `group`, roll up subtasks or use `facet` by team.'],
  'gantt-today': () => ['A "today" line shows at a glance what is late.', 'Add `today: true`.'],
  'wordcloud-few': (m) => [`With ${n0(m.message)} words, a cloud compares sizes poorly.`, 'To rank and compare, use `type: "bar"` with `top: 15`.'],
  items: () => ['A KPI needs `items`.', 'items: [{ label: "Sales", value: 1250, delta: 0.12, period: "vs 2025" }]'],
};
function toEnglish(it) {
  const f = EN[it.code];
  if (!f) return it;
  const [message, fix] = f(it);
  return { ...it, message, fix };
}

/** Opciones propias de las barras: campos que existen, escalas compatibles, combinaciones sin sentido. */
function lintBar(spec, { data, fields, check, warn, sug, L }) {
  const nCat = spec.x && fields.includes(spec.x) ? uniq(data.map((r) => String(r[spec.x]))).length : 0;
  const list = (v) => [].concat(v ?? []).filter((f) => typeof f === 'string');
  if (data.length) { check(list(spec.line), 'line'); check(list(spec.target), 'target'); if (spec.band && typeof spec.band === 'object' && !Array.isArray(spec.band)) check([spec.band.lower, spec.band.upper], 'band'); }
  const peak = (f) => data.reduce((m, r) => { const v = Math.abs(num(r[f])); return v > m ? v : m; }, 0);
  const y = [].concat(spec.y ?? [])[0];
  if (y && fields.includes(y)) for (const f of [...list(spec.line), ...list(spec.target)]) {
    if (!fields.includes(f)) continue;
    const a = peak(y), b = peak(f);
    if (a && b && Math.max(a, b) / Math.min(a, b) > 10) warn('bar-line-scale', L(`\`${f}\` y \`${y}\` tienen escalas muy distintas: en el mismo eje, una de las dos queda aplastada (no hay doble eje: inventa correlaciones).`, `\`${f}\` and \`${y}\` have very different scales: on the same axis one of them is flattened (there is no dual axis: it invents correlations).`),
      `{ type: "subplots", columns: 1, data, plots: [{ type: "bar", x: "${spec.x ?? 'x'}", y: "${y}" }, { type: "line", x: "${spec.x ?? 'x'}", y: "${f}" }] }`);
  }
  if (spec.yScale === 'log' || spec.xScale === 'log') warn('bar-log', L('Una barra mide desde cero y una escala log no tiene cero: se dibuja en escala lineal.', 'A bar measures from zero and a log scale has no zero: it is drawn on a linear scale.'), L('Usa puntos: `type: "line", connect: false, yScale: "log"`.', 'Use dots: `type: "line", connect: false, yScale: "log"`.'));
  if (spec.pareto && y && data.some((r) => num(r[y]) < 0)) warn('pareto-negative', L('Un Pareto suma partes de un total: los valores negativos cuentan como cero.', 'A Pareto adds up parts of a total: negative values count as zero.'), L('Quita `pareto` o filtra los negativos.', 'Drop `pareto` or filter out the negatives.'));
  const s = seriesField(spec);
  if ((spec.stack === 'diverging' || spec.stack === 'marimekko') && !s && !(Array.isArray(spec.y) && spec.y.length > 1)) warn('stack-series', L(`\`stack: "${spec.stack}"\` necesita \`series\` (las partes de cada barra).`, `\`stack: "${spec.stack}"\` needs \`series\` (the parts of each bar).`), 'series: "…"');
  if (spec.stack === 'diverging' && s && fields.includes(s)) {
    const names = uniq(data.map((r) => String(r[s])));
    if (!Array.isArray(spec.order)) { if (!ordinalOrder(names)) sug('diverging-order', L('Las respuestas van en el orden en que aparecen; la del medio se toma como neutra.', 'The answers go in the order they appear; the middle one is taken as neutral.'), `order: ${JSON.stringify(names)}`); }
    else { const out = names.filter((n) => !spec.order.map(String).includes(n)); if (out.length) warn('diverging-order', L(`Respuestas fuera de \`order\`, que no se dibujan: ${out.join(', ')}.`, `Answers missing from \`order\`, not drawn: ${out.join(', ')}.`), L('Agrégalas a `order` en su lugar de la escala.', 'Add them to `order` at their place on the scale.')); }
  }
  if ((spec.horizontal === false || spec.type === 'column') && nCat > 0 && (+spec.width || 720) / nCat < 13 && fieldKind(data, spec.x) === 'category') sug('labels-thinned', L(`${nCat} columnas: ni en vertical caben todos los nombres.`, `${nCat} columns: not every name fits, even vertically.`), 'horizontal: true');
}

export { PlotError };

// ── Opciones: nombres desconocidos, valores fuera de catálogo ─────────────
// Solo avisan (warnings) salvo cuando el valor no puede funcionar (errors).

const KNOWN_TYPES = new Set(TYPES);
/** Opciones que nombran campos de `data`. */
const FIELD_ROLES = ['x', 'y', 'series', 'hue', 'color', 'size', 'value', 'label', 'group', 'path', 'from', 'to', 'vars', 'facet', 'col', 'row', 'time', 'key', 'age', 'sex', 'task', 'start', 'end', 'duration', 'progress', 'lat', 'lon', 'axis', 'text', 'rank'];

// ── Qué tipos leen cada opción ────────────────────────────────────────────
// Lo dice el schema: "rail: …", "bar/line: …; table: …". Una opción cuya
// descripción parte por tipos es solo de los que nombra; el resto es general.
// Los tipos de un mismo archivo comparten opciones: basta con que nombre uno.
const KIN = [['line', 'area'], ['bar', 'column', 'count'], ['donut', 'pie'], ['scatter', 'bubble'], ['hist', 'kde', 'ecdf'], ['box', 'violin', 'strip', 'swarm', 'point'], ['regplot', 'residplot', 'jointplot'], ['choropleth', 'symbolmap']];
const MAPS = new Set(['choropleth', 'symbolmap', 'pointmap']);
// Lecturas que la descripción no alcanza a nombrar.
const ALSO = { compareData: 'treemap', domain: 'radar', dotRadius: 'dumbbell line', labelWidth: 'alluvial', midpoint: 'pointmap table hexbin calendar', diverging: 'hexbin calendar', normalize: 'area', missingLabel: 'dumbbell', nodeWidth: 'flowchart', rowHeight: 'ribbon', scale: 'pointmap point', sort: 'table waffle', top: 'wordcloud point', total: 'ribbon', fill: 'spark hist' };
const typesIn = (w) => (/^maps?$/i.test(w) ? [...MAPS] : TYPES.includes(w) ? KIN.find((k) => k.includes(w)) ?? [w] : []);
const USED_BY = new Map();
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** La tabla `optionTypes` del bundle (que va sin descripciones), desde el schema completo. */
export const packOptionTypes = () => Object.fromEntries(Object.keys(schema.properties).map((k) => [k, usedBy(k)]).filter(([, s]) => s).map(([k, s]) => [k, [[...s], s.named].map((l) => l.map((t) => LETTERS[TYPES.indexOf(t)]).join('')).join('.')]));
/** Set de tipos que usan la opción, o null si es general (o no se sabe). */
export function usedBy(key) {
  if (USED_BY.has(key)) return USED_BY.get(key);
  if (optionTypes) {
    const [all, named] = (Object.hasOwn(optionTypes, key) ? optionTypes[key] : '').split('.').map((s) => [...s].map((c) => TYPES[LETTERS.indexOf(c)]));
    const set = all.length ? Object.assign(new Set(all), { named }) : null;
    USED_BY.set(key, set);
    return set;
  }
  const d = String(schema.properties[key]?.description ?? ''), head = d.split(':')[0];
  const typed = head.length < d.length && head.length <= 90 && typesIn(/^[A-Za-z]*/.exec(head)[0]).length && !/\b((other|every|any|all) (charts?|types?)|facet)\b/i.test(d);
  const out = typed ? new Set(`${d} ${ALSO[key] ?? ''}`.match(/[A-Za-z]+/g).flatMap(typesIn)) : null;
  // Para el aviso, sólo los nombrados como título ("bar/line: …"), no los que caen en la prosa.
  if (out) out.named = uniq([...d.matchAll(/(?:^|[.;] )([^.:;]{1,90}):/g)].flatMap((m) => m[1].match(/[A-Za-z]+/g) ?? []).flatMap((w) => (/^maps?$/i.test(w) ? typesIn(w) : TYPES.includes(w) ? [w] : [])));
  USED_BY.set(key, out);
  return out;
}

// Campo de la medida de cada tipo, y los tipos que reparten un total (un negativo no tiene tamaño).
const Y_TYPES = new Set(['bar', 'column', 'line', 'area', 'bump', 'alluvial', 'dumbbell', 'radar', 'box', 'violin', 'strip', 'swarm', 'point', 'spark', 'waterfall']);
const V_TYPES = new Set(['donut', 'pie', 'heatmap', 'treemap', 'sunburst', 'pyramid', 'choropleth', 'symbolmap', 'ribbon', 'sankey', 'chord', 'network', 'waffle', 'wordcloud', 'calendar']);
const SWARMS = new Set(KIN[5]);
const PARTS = new Set(['treemap', 'sunburst', 'waffle', 'ribbon', 'alluvial', 'wordcloud', 'chord', 'sankey', 'network']);

/** Valores que no se pueden dibujar o que se leerían mal: antes salía un gráfico vacío o equivocado sin aviso. */
function checkValues(spec, { type, data, fields, check, err, warn, sug, L }) {
  if (typeof spec.aggregate === 'string' || typeof spec.estimator === 'string') {
    try { aggregateName(spec.aggregate ?? spec.estimator, spec.locale); } catch (e) {
      const near = didYouMean(String(spec.aggregate ?? spec.estimator), ['sum', 'mean', 'median', 'max', 'min', 'count', 'first', 'last', 'average'], String(spec.aggregate ?? spec.estimator).length < 5 ? 1 : 2)?.replace('average', 'mean');
      err('enum-aggregate', e.message.split('\n')[0], (near ? L(`¿Quisiste decir \`aggregate: "${near}"\`? `, `Did you mean \`aggregate: "${near}"\`? `) : '') + e.hint);
    }
  }
  const counting = spec.aggregate === 'count' || spec.estimator === 'count';
  const swapped = SWARMS.has(type) && ['number', 'year'].includes(fieldKind(data, spec.x)); // horizontal: la medida va en x
  const vs = [].concat((Y_TYPES.has(type) ? (swapped ? spec.x : spec.y) : V_TYPES.has(type) ? spec.value ?? spec.y ?? fields.find((f) => fieldKind(data, f) === 'number') : null) ?? []).filter((f) => fields.includes(f));
  const nums = [];
  let text; // la primera celda con algo, para mostrarla
  for (const f of vs) for (const r of data) { const v = r[f], n = num(v); if (Number.isFinite(n)) nums.push(n); if (text === undefined && !blank(v)) text = v; }
  // Sin medida indicada y sin ninguna en la tabla no hay qué dibujar.
  if (['bar', 'column', 'line', 'area'].includes(type) && spec.y === undefined && spec.value === undefined && !counting && spec.type !== undefined && !/count/i.test(String(spec.type)) && !fields.some((f) => ['number', 'year'].includes(fieldKind(data, f)))) {
    err('no-values', L('La tabla no tiene ninguna columna de números.', 'The table has no column of numbers.'), L('Para contar filas por categoría usa `type: "count"`; si no, agrega una columna con números.', 'To count rows per category use `type: "count"`; otherwise add a column of numbers.'));
  }
  const numeric = fields.filter((f) => fieldKind(data, f) === 'number');
  if (vs.length && !nums.length && !counting && !(MAPS.has(type) && text !== undefined)) {
    err('no-values', text === undefined ? L(`\`${vs[0]}\` no tiene ningún valor.`, `\`${vs[0]}\` has no values.`) : L(`\`${vs[0]}\` no tiene ningún número (p. ej. ${JSON.stringify(text)}).`, `\`${vs[0]}\` has no numbers (e.g. ${JSON.stringify(text)}).`),
      !numeric.length && text !== undefined && !/^\s*[\d.,]+/.test(String(text)) ? L('No hay columnas con números: para contar filas por categoría usa `type: "count"` y quita `y`.', 'No column has numbers: to count rows per category use `type: "count"` and drop `y`.')
        : numeric.length && !/^\s*[\d.,]+/.test(String(text)) ? L(`Usa un campo con números: ${numeric.join(', ')}.`, `Use a field with numbers: ${numeric.join(', ')}.`) : L('Usa un campo con números, sin unidades escritas en la celda ("5 km" → 5).', 'Use a field with numbers, without units written in the cell ("5 km" → 5).'));
  }
  const neg = nums.filter((v) => v < 0).length;
  // Un autoenlace no tiene cinta ni arista: se dice, no se pierde en silencio.
  if (['sankey', 'chord', 'network'].includes(type) && data.length) {
    const at = (given, names, i) => given ?? names.find((k) => fields.includes(k)) ?? fields[i];
    const a = at(spec.from, ['from', 'source', 'origen', 'desde'], 0), b = at(spec.to, ['to', 'target', 'destino', 'hasta'], 1);
    const self = data.filter((r) => r[a] != null && r[a] !== '' && String(r[a]) === String(r[b])).length;
    if (self) warn('self-loop', L(`${self} fila(s) van de un nodo a sí mismo: no se dibujan ni suman al nodo.`, `${self} row(s) go from a node to itself: they are not drawn and do not add to the node.`), L('Quítalas, o usa un `heatmap` si la diagonal importa.', 'Drop them, or use a `heatmap` if the diagonal matters.'));
  }
  if (neg && PARTS.has(type)) warn('negative', L(`${neg} valor(es) negativo(s) no se dibujan: en \`${type}\` el tamaño es la cantidad.`, `${neg} negative value(s) are not drawn: in \`${type}\` size is the amount.`), L('Usa barras para datos con signo.', 'Use bars for signed data.'));
  if (neg && type === 'area' && (spec.stack === 'center' || /^stream/i.test(spec.type))) warn('negative', L(`${neg} valor(es) negativo(s) no se dibujan: en un streamgraph el ancho es la cantidad.`, `${neg} negative value(s) are not drawn: in a streamgraph the width is the amount.`), L('Usa `type: "line"` para datos con signo.', 'Use `type: "line"` for signed data.'));
  if (['bar', 'column', 'count'].includes(type) && Array.isArray(spec.yDomain) && spec.baseline === undefined && spec.stack !== 'percent') {
    const [lo, hi] = spec.yDomain.map(num), adds = [undefined, 'sum', 'count'].includes(spec.aggregate) && !spec.errorbar && !spec.ci;
    if (lo > 0) warn('bar-domain', L(`El eje parte en ${lo}: el largo de una barra ya no es proporcional a su valor.`, `The axis starts at ${lo}: bar lengths are no longer proportional to their values.`), L('Parte en 0, o usa puntos: `type: "line", connect: false`.', 'Start at 0, or use dots: `type: "line", connect: false`.'));
    else if (adds && nums.some((v) => v > hi)) warn('bar-domain', L(`Hay barras más largas que el eje (hasta ${hi}): se dibujan cortadas.`, `Some bars are longer than the axis (up to ${hi}): they are drawn cut off.`), L('Sube el máximo de `yDomain` o quítalo.', 'Raise the maximum of `yDomain` or drop it.'));
  }
  // "9,581" en español es 9581 o 9,581: con toda la columna igual, nada lo dice.
  for (const f of vs) {
    const texts = data.map((r) => r[f]).filter((v) => typeof v === 'string' && v.trim()), mark = L(',', '.');
    if (texts.length && texts.every((v) => /^\s*[+-]?[1-9]\d{0,2}[.,]\d{3}\s*$/.test(v) && v.includes(mark) && Math.abs(num(v)) >= 1000)) warn('number-ambiguous', L(`"${texts[0]}" en \`${f}\` se leyó como ${Math.trunc(num(texts[0]))} (miles), pero podría ser un decimal.`, `"${texts[0]}" in \`${f}\` was read as ${Math.trunc(num(texts[0]))} (thousands), but it could be a decimal.`), L('Entrega números en vez de textos.', 'Pass numbers instead of text.'));
  }
  if (type === 'hist' && spec.binWidth && [spec.xScale, spec.yScale].includes('log')) warn('option-ignored', L('`binWidth` no hace nada en escala log: los tramos son iguales en log.', '`binWidth` does nothing on a log scale: bins are equal in log.'), L('Usa `bins` (cuántos tramos).', 'Use `bins` (how many).'), 'binWidth');
  if (['bar', 'column', 'count'].includes(type) && typeof spec.x === 'string' && ['date', 'year'].includes(fieldKind(data, spec.x)) && [].concat(spec.refLines ?? []).some((r) => r && typeof r === 'object' && !blank(r.x) && blank(r.y) && blank(r.value))) warn('refline-x', L('En barras, `refLines` marca un valor (`y`): una fecha en `x` no se dibuja.', 'In bars, `refLines` marks a value (`y`): a date in `x` is not drawn.'), 'annotations: [{ x: "…", label: "…" }]');
  if (neg && spec.stack === 'percent') warn('stack-negative', L('Hay negativos en un apilado al 100%: las partes no suman un total.', 'There are negatives in a 100% stack: the parts do not add up to a whole.'), L('Usa `stack: true` o barras agrupadas.', 'Use `stack: true` or grouped bars.'));

  // Porcentajes: ¿0,5 es 50% o medio punto? Con un valor sobre 1,5 no es evidente.
  const fmt = spec.format && typeof spec.format === 'object' ? spec.format : { type: spec.format };
  if (fmt.type === 'percent' && fmt.scale === undefined && nums.length) {
    const max = nums.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    if (max > 1.5 && percentScale(nums) === 100) warn('percent-scale', L(`Los valores se leen como fracciones: ${max} se escribe ${Math.round(max * 100)}%.`, `Values are read as fractions: ${max} is written ${Math.round(max * 100)}%.`), L('Si ya son porcentajes, usa `format: { type: "percent", scale: 1 }`; si no, `scale: 100` lo deja dicho.', 'If they are already percentages, use `format: { type: "percent", scale: 1 }`; if not, `scale: 100` makes it explicit.'));
  }

  // Fechas: orden de día y mes sin decidir, y celdas que no se leen.
  const rows = toRows(spec.data);
  for (const f of uniq([spec.x, spec.start, spec.time].filter((f) => typeof f === 'string' && fields.includes(f)))) {
    if (Array.isArray(rows)) {
      const texts = rows.map((r) => r?.[f]).filter((v) => typeof v === 'string');
      let unsure = false;
      const order = dayMonthOrder(texts, readsEn(spec.locale) === 2, () => { unsure = true; });
      if (order && unsure) warn('date-order', L(`Las fechas de \`${f}\` ("${texts[0]}") no dicen si va primero el día o el mes: se leyó ${order === 'dmy' ? 'día/mes' : 'mes/día'}.`, `The dates in \`${f}\` ("${texts[0]}") do not say whether the day or the month goes first: read as ${order === 'dmy' ? 'day/month' : 'month/day'}.`), L('Escribe las fechas como "2024-03-15".', 'Write dates as "2024-03-15".'));
    }
    if (f === spec.x && fieldKind(data, f) === 'date') {
      const lost = data.filter((r) => !blank(r[f]) && !isDateLike(r[f]));
      if (lost.length) warn('date-dropped', L(`${lost.length} fila(s) sin una fecha legible en \`${f}\` no se dibujan: "${lost[0][f]}".`, `${lost.length} row(s) without a readable date in \`${f}\` are not drawn: "${lost[0][f]}".`), L('Corrige esas fechas o quita las filas.', 'Fix those dates or drop the rows.'));
    }
  }

  if (type === 'gantt') for (const k of ['end', 'duration', 'progress', 'dependsOn', 'milestone']) check(spec[k], k);
  if (type === 'gantt' && data.length) {
    const find = (re) => fields.find((f) => re.test(f));
    const tF = spec.task ?? spec.label ?? find(/^(task|tarea|actividad|activity|item|nombre|name)/i), dF = spec.dependsOn ?? spec.after ?? find(/^(depends|after|predecessor|predecesor|depende|despues|después)/i);
    const sF = spec.start ?? find(/^(start|inicio|desde|begin|comienzo|from)/i);
    if (sF && data.some((r) => isDateLike(r[sF]))) {
      const lost = data.filter((r) => !isDateLike(r[sF]));
      if (lost.length) warn('date-dropped', L(`${lost.length} tarea(s) sin una fecha legible en \`${sF}\` no se dibujan: "${lost[0][tF] ?? lost[0][sF]}".`, `${lost.length} task(s) without a readable date in \`${sF}\` are not drawn: "${lost[0][tF] ?? lost[0][sF]}".`), L('Corrige esas fechas o quita las filas.', 'Fix those dates or drop the rows.'));
    }
    const eF = spec.duration ?? spec.end ?? spec.x2 ?? find(/^(end|fin|hasta|finish|termino|término|due|vence|to)$/i);
    if (eF && eF !== sF) {
      const ok = (v) => blank(v) || (spec.duration ? Number.isFinite(num(v)) : isDateLike(v) || Number.isFinite(num(v)));
      const lost = data.filter((r) => !ok(r[eF]));
      if (lost.length) warn('date-dropped', L(`${lost.length} tarea(s) sin un fin legible en \`${eF}\` no se dibujan: "${lost[0][tF] ?? lost[0][eF]}".`, `${lost.length} task(s) without a readable end in \`${eF}\` are not drawn: "${lost[0][tF] ?? lost[0][eF]}".`), L('Corrige ese valor o quita las filas.', 'Fix that value or drop the rows.'));
    }
    if (tF && dF) {
      const names = new Set(data.map((r) => String(r[tF] ?? '').trim()));
      const stray = uniq(data.flatMap((r) => (blank(r[dF]) || names.has(String(r[dF]).trim()) ? [] : Array.isArray(r[dF]) ? r[dF] : String(r[dF]).split(/[,;|]/)))).map((v) => String(v).trim()).filter((v) => v && !names.has(v));
      if (stray.length) { const near = didYouMean(stray[0], names); warn('gantt-dependency', L(`\`${dF}\` nombra tareas que no existen: ${stray.slice(0, 4).join(', ')}. Su flecha no se dibuja.`, `\`${dF}\` names tasks that do not exist: ${stray.slice(0, 4).join(', ')}. Their arrow is not drawn.`), near ? L(`¿Quisiste decir "${near}"?`, `Did you mean "${near}"?`) : L('Usa el nombre exacto de la tarea.', 'Use the exact name of the task.')); }
    }
  }
  if (type === 'flowchart' && Array.isArray(spec.nodes) && spec.swimlanes !== false) {
    const at = (n) => n?.lane ?? n?.[spec.lane], bare = spec.nodes.filter((n) => n && blank(at(n)));
    if (bare.length && bare.length < spec.nodes.length) warn('lane-missing', L(`${bare.length} paso(s) sin \`lane\` quedan en el primer carril: ${bare.slice(0, 4).map((n) => n.label ?? n.id).join(', ')}.`, `${bare.length} step(s) without \`lane\` go in the first lane: ${bare.slice(0, 4).map((n) => n.label ?? n.id).join(', ')}.`), L('Di su `lane`.', 'Set their `lane`.'));
  }
  if (type === 'flowchart' && Array.isArray(spec.nodes) && spec.nodes.length) {
    const ids = new Set(spec.nodes.map((n) => String(n?.[spec.id ?? 'id'] ?? n?.label)));
    const stray = uniq(data.flatMap((r) => [r[spec.from ?? ('from' in r ? 'from' : 'source')], r[spec.to ?? ('to' in r ? 'to' : 'target')]]).filter((v) => !blank(v)).map(String)).filter((v) => !ids.has(v));
    if (stray.length) { const near = didYouMean(stray[0], ids); warn('edge-node', L(`Las conexiones nombran pasos que no están en \`nodes\`: ${stray.slice(0, 4).join(', ')}. Se dibuja una caja nueva por cada uno.`, `The edges name steps that are not in \`nodes\`: ${stray.slice(0, 4).join(', ')}. A new box is drawn for each.`), near ? L(`¿Quisiste decir "${near}"?`, `Did you mean "${near}"?`) : L('Agrégalos a `nodes` o corrige el id.', 'Add them to `nodes` or fix the id.')); }
  }
  if (type === 'regplot' && fields.includes(spec.x) && data.length > 1) {
    const xs = uniq(data.map((r) => num(r[spec.x])).filter(Number.isFinite)), need = (+spec.order || 1) + 1;
    if (xs.length && xs.length < need) warn('fit-impossible', L(`\`${spec.x}\` tiene ${xs.length} valor(es) distinto(s): no alcanza para el ajuste (necesita ${need}).`, `\`${spec.x}\` has ${xs.length} distinct value(s): not enough for the fit (it needs ${need}).`), L('Usa `type: "strip"` o `type: "box"` para comparar grupos.', 'Use `type: "strip"` or `type: "box"` to compare groups.'));
  }
  if (['hist', 'kde', 'ecdf'].includes(type) && typeof spec.x === 'string' && typeof spec.y === 'string') warn('option-ignored', L(`\`${type}\` mide un solo campo: \`y\` se ignora.`, `\`${type}\` measures one field: \`y\` is ignored.`), L('Para dos medidas a la vez usa `type: "hexbin"` (o `"scatter"`).', 'For two measures at once use `type: "hexbin"` (or `"scatter"`).'));
  // Sin `y` se dibuja la primera medida: que se sepa cuáles quedaron fuera.
  if (['line', 'area', 'bar', 'column'].includes(type) && !counting && numeric.length > 1 && ['y', 'value', 'line', 'target', 'band'].every((k) => spec[k] === undefined)) {
    const { x, y } = inferXY(spec, data), rest = numeric.filter((f) => f !== y && f !== x);
    if (rest.length && !inferWide(data, x)) sug('y-guessed', L(`Sin \`y\` se dibuja \`${y}\`; la tabla también tiene ${rest.slice(0, 5).join(', ')}.`, `Without \`y\`, \`${y}\` is drawn; the table also has ${rest.slice(0, 5).join(', ')}.`), `y: ${json(y)}`);
  }
  // Filas que se suman en silencio cuando una categoría sin usar las distingue.
  if (['line', 'area', 'bar', 'column'].includes(type) && typeof spec.x === 'string' && typeof spec.y === 'string' && fields.includes(spec.x) && !['series', 'hue', 'color', 'aggregate', 'estimator', 'ci', 'errorbar', 'facet', 'col', 'row', 'time', 'band'].some((k) => spec[k] !== undefined)) {
    const f = inferSeries(data, spec.x, spec.y);
    const perX = data.length / Math.max(1, uniq(data.map((r) => String(r[spec.x]))).length);
    // Muchas filas por categoría y nada que las distinga: puede ser una medición (estatura, nota), y sumarla no dice nada.
    if (!f && perX >= 5 && fieldKind(data, spec.x) === 'category' && fieldKind(data, spec.y) === 'number') sug('rows-summed', L(`Unas ${Math.round(perX)} filas por \`${spec.x}\` se suman en una sola barra o punto.`, `About ${Math.round(perX)} rows per \`${spec.x}\` are added up into one bar or point.`), L('Si es una medición (edad, nota, precio), usa `type: "box"` o `aggregate: "mean"`; si el total es lo que quieres, `aggregate: "sum"`.', 'If it is a measurement (age, score, price), use `type: "box"` or `aggregate: "mean"`; if the total is what you want, `aggregate: "sum"`.'));
    if (f) sug('rows-summed', L(`Varias filas por \`${spec.x}\` se suman; \`${f}\` las distingue.`, `Several rows per \`${spec.x}\` are added up; \`${f}\` tells them apart.`), L(`Agrega \`series: "${f}"\` para verlas aparte, o \`aggregate: "sum"\` si la suma es lo que quieres.`, `Add \`series: "${f}"\` to see them apart, or \`aggregate: "sum"\` if the total is what you want.`));
  }
}

/**
 * Opciones de primer nivel que el código lee y que no están en el schema
 * (alias, atajos, opciones avanzadas e internas). Mejor de más que de menos:
 * un nombre válido marcado como desconocido confunde al agente.
 */
const EXTRA_OPTIONS = `
  ageOrder antarctica axisInside barHeight bw_adjust change changeDomain colWrap col_wrap commonNorm common_norm
  compareField controls current densityNorm edgeLabel element fontFamily fontImport fontScale frac grid invert join
  labelScale labelValues lane lanes latitude legendPosition level lineWidth lng longitude mean note other panelGap
  panelLabels region scatter shareX shareY sides sizeFormat source_field span territories truncate
  valueFormat valueScale word filters kpis charts updated primary after area good minLength sizeKey x2 orderBy perPage
  paginate stacked id name description notes meta alt $schema comment
`.trim().split(/\s+/);

let KNOWN_OPTIONS = null;
const knownOptions = () => (KNOWN_OPTIONS ??= new Set([...Object.keys(schema.properties || {}), ...EXTRA_OPTIONS]));

/** Distancia de edición (Levenshtein), con corte temprano en `max`. */
export function editDistance(a, b, max = 3) {
  a = String(a); b = String(b);
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Candidato más parecido (≤ 2 ediciones, sin distinguir mayúsculas) o null. */
export function didYouMean(value, candidates, max = 2) {
  const v = String(value).toLowerCase();
  let best = null, bestD = max + 1;
  // "percentage" → "percent": un prefijo largo cuenta como parecido.
  for (const c of candidates) { const lc = String(c).toLowerCase(); if (lc.length >= 4 && v.length >= 4 && (v.startsWith(lc) || lc.startsWith(v))) return c; }
  for (const c of candidates) {
    const d = editDistance(v, String(c).toLowerCase(), max);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}

// ── Nombres que otros usan ────────────────────────────────────────────────
// Un arreglo debe poder aplicarse tal cual: la opción correcta con su valor.

/** Tipos que no hay, con el más cercano que sí. */
const NEAREST = [[/gauge|velocimetro|bullet|speedometer/, 'kpi'], [/candle|ohlc|velas/, 'line'], [/surface|contour|3d|superficie/, 'heatmap'], [/venn|euler/, 'bar'], [/parallel/, 'line'], [/polar|rose/, 'radar'], [/errorbar/, 'point']];

/** Valores de catálogo con otro nombre. */
const VALUES = { '%': ['percent'], pct: ['percent'], porcentaje: ['percent'], '100%': ['percent'], 100: ['percent'], normalize: ['percent'], fill: ['percent'], expand: ['percent'], $: ['currency'], usd: ['currency'], dollar: ['currency'], dollars: ['currency'], money: ['currency'], moneda: ['currency'], int: ['integer'], entero: ['integer'], si: ['compact'], short: ['compact'], monotone: ['smooth'], spline: ['smooth'], natural: ['smooth'], basis: ['smooth'], silhouette: ['center'], wiggle: ['center'], 'top-right': ['top'], 'top-left': ['top'], 'bottom-right': ['bottom'], 'bottom-left': ['bottom'], descending: ['desc'], descendente: ['desc'], '-y': ['desc'], ascending: ['asc'], ascendente: ['asc'], y: ['asc'], alphabetical: ['alpha'], logarithmic: ['log'], symlog: ['log'] };

const json = (v) => JSON.stringify(v);
/** "Usa `x: …`." con el valor dado. */
const use = (code, L) => L(`Usa \`${code}\`.`, `Use \`${code}\`.`);
const SAME = Object.entries({
  top: 'limit topn n head maxitems', xLabel: 'xtitle xaxislabel xaxistitle etiquetax', yLabel: 'ytitle yaxislabel yaxistitle etiquetay', legend: 'showlegend legendposition leyenda',
  xDomain: 'xlim xrange rangex', yDomain: 'ylim yrange rangey', bins: 'nbins bincount numbins', aggregate: 'agg func aggfunc estadistico', title: 'charttitle heading titulo', subtitle: 'subtitulo', source: 'caption footer footnote fuente',
  locale: 'language lang idioma', series: 'groupby breakdown split splitby serie colorfield', colors: 'colordiscretemap colormapping', x: 'xfield category categories date fecha categoria', y: 'yfield measure metric medida', label: 'labelfield namefield', value: 'valuefield valor',
  facet: 'facetcol smallmultiples panels', row: 'facetrow', stack: 'stacking', palette: 'colorpalette paleta', highlight: 'emphasize resaltar destacar', columns: 'ncols cols',
}).flatMap(([k, l]) => l.split(' ').map((n) => [n, k]));
const SYNONYMS = new Map(SAME);

/** Arreglo literal de una opción que aquí se llama de otro modo, o null. */
function synonym(k, spec, type, L) {
  const v = spec[k], n = k.toLowerCase().replace(/[_-]/g, '');
  const say = (code) => use(code, L);
  if (SYNONYMS.has(n) && spec[SYNONYMS.get(n)] === undefined) return say(`${SYNONYMS.get(n)}: ${json(v)}`);
  if (/^(y2|secondaryy|rightaxis|dualaxis|yaxis2)$/.test(n)) {
    const ys = typeof v === 'string' && typeof spec.y === 'string' ? json([spec.y, v]) : '["a", "b"]';
    return L(`No hay doble eje (inventa correlaciones). Usa \`y: ${ys}, index: true\` (base 100), o un panel por medida con \`plots\`.`, `There is no dual axis (it invents correlations). Use \`y: ${ys}, index: true\` (base 100), or one panel per measure with \`plots\`.`);
  }
  if (/^(logy|logscale|log|ylog)$/.test(n)) return say('yScale: "log"');
  if (/^(xlog|logx)$/.test(n)) return say('xScale: "log"');
  if (/^(smooth|smoothing|tension|spline|interpolate)$/.test(n)) return say('curve: "smooth"');
  if (/^(datalabels|showlabels|valuelabels|annot|showvalue)$/.test(n)) return say(`labels: ${v !== false}`);
  if (/^(darkmode|dark)$/.test(n) || v === 'dark') return say('theme: "noche"');
  if (/^(fontsize|textsize)$/.test(n)) return say('textScale: 1.5');
  if (/^(stacked|barmode)$/.test(n)) return say(/^(group|dodge)/.test(String(v)) || v === false ? 'stack: false' : 'stack: true');
  if (/^(sorted|orderby)$/.test(n)) return say('sort: "desc"');
  if (/^(bands|xband|regions|shadedregions|highlights)$/.test(n)) return say('xBands: [{ from, to, label }]');
  if (/^(goal|threshold|reference|referencelines?|refline|hlines?|markline|meta)$/.test(n)) return say(`refLines: [{ y: ${typeof v === 'number' ? v : 600}, label: ${L('"Meta"', '"Target"')} }]`);
  if (/^(vlines?|events)$/.test(n)) return say('annotations: [{ x, label }]');
  const edge = /^([xy]?)(min|max)$/.exec(n);
  if (edge && edge[1]) {
    const get = (m) => Object.entries(spec).find(([q]) => q.toLowerCase().replace(/[_-]/g, '') === edge[1] + m)?.[1];
    if (typeof (get('min') ?? get('max')) === 'number') return say(`${edge[1]}Domain: [${get('min') ?? 0}, ${get('max') ?? 'max'}]`);
  }
  // Los dos extremos de un intervalo.
  const pair = [['lo', 'hi'], ['low', 'high'], ['lower', 'upper'], ['ymin', 'ymax'], ['cilow', 'cihigh'], ['cilower', 'ciupper']].find((p) => p.includes(n));
  if (pair) {
    const get = (m) => Object.entries(spec).find(([q]) => q.toLowerCase().replace(/[_-]/g, '') === m)?.[1] ?? m;
    return say(`band: { lower: ${json(get(pair[0]))}, upper: ${json(get(pair[1]))} }`);
  }
  if (n === 'encoding' && v && typeof v === 'object') {
    const parts = Object.entries({ x: 'x', y: 'y', color: 'series', size: 'size', column: 'facet', row: 'row' }).filter(([e]) => typeof v[e]?.field === 'string').map(([e, to]) => `${to}: ${json(v[e].field)}`);
    if (parts.length) return say(parts.join(', '));
  }
  return null;
}

/** Una opción que existe, pero que en este tipo se llama de otro modo. */
function misplaced(k, v, type, fields) {
  const field = typeof v === 'string' && fields.includes(v), flows = ['sankey', 'network', 'chord', 'flowchart'].includes(type);
  if (k === 'source' && field && flows) return `from: ${json(v)}`;
  if (k === 'target' && field && flows) return `to: ${json(v)}`;
  if (k === 'group' && field) return `series: ${json(v)}`;
  if ((k === 'names' || k === 'values') && field) return `${k === 'names' ? 'label' : 'value'}: ${json(v)}`;
  if (k === 'showValues') return 'labels: true';
  if (k === 'vars' && type === 'heatmap') return 'type: "corr"';
  if (k === 'links' && type === 'network' && Array.isArray(v)) return 'data: links';
  return null;
}

/** Pista para un campo que no existe: el parecido, o el que se llama como el rol. */
function nearField(f, role, fields, L) {
  const flat = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s_-]+/g, '');
  const near = fields.find((c) => flat(c) === flat(f)) ?? didYouMean(f, fields, String(f).length < 4 ? 1 : 2) ?? (fields.includes(role) ? role : null);
  const code = /^[a-z]+$/i.test(role) && !['columns', 'vars', 'path', 'line', 'target', 'band'].includes(role) ? `\`${role}: "${near}"\`` : `"${near}"`;
  return near ? L(`¿Quisiste decir ${code}? `, `Did you mean ${code}? `) : '';
}

/** `x` e `y` como listas de valores, sin `data`: el mismo gráfico con sus columnas. */
function dataFix(spec) {
  if (spec.data !== undefined) return null;
  const cols = ['x', 'y'].filter((k) => Array.isArray(spec[k]) && spec[k].some((v) => typeof v === 'number') || (Array.isArray(spec[k]) && k === 'x'));
  if (cols.length < 2) return null;
  const list = (v) => (json(v).length > 160 ? '[…]' : json(v));
  return `data: { x: ${list(spec.x)}, y: ${list(spec.y)} }, x: "x", y: "y"`;
}

const FORMAT_TYPES = ['number', 'compact', 'percent', 'currency', 'integer', 'year'];
const SCALES = ['linear', 'log'];
const STACKS = { bar: ['percent', 'diverging', 'marimekko'], area: ['percent', 'center'] };
const CURVES = ['linear', 'smooth', 'step'];
const LEGEND_POS = ['top', 'bottom', 'left', 'right', 'arriba', 'abajo', 'izquierda', 'derecha'];
const NETWORK_LAYOUT_NAMES = [...NETWORK_LAYOUTS, 'preset', ...Object.keys(NETWORK_ALIASES)];
const TILES = [...Object.keys(TILE_PROVIDERS), ...Object.keys(TILE_FAMILY), 'none', ...Object.keys(TILE_ALIASES)];
const THEME_KEYS = 'extends mode name surface background ink text lede muted grid axis tint tint2 dim other link accent categorical sequential diverging status font type marks axes layout tooltip radius barRadius textMuted others lineWidth padding gridStyle axisStyle'.split(' ');
// Opciones con valores fijos en el schema: un nombre mal escrito se ignoraba en silencio.
const SCHEMA_ENUMS = 'errorbar stat multiple inner kind marginal missing spans orient shape sharex sharey slider labelOrientation ribbonColor linkColor midLabels direction ageBounds overflow sortOrder ends partValue density colorBy yLabelPosition mark orientation projection scale xFormat yFormat tickFormat labelFormat'.split(' ');
const MORE_VALUES = { stat: ['proportion'], xFormat: ['year'], yFormat: ['year'], tickFormat: ['year'], labelFormat: ['year', ...FORMAT_TYPES] };
const enumsOf = (p) => [...(p?.enum ?? []), ...(p?.anyOf ?? []).flatMap(enumsOf)].filter((v) => typeof v === 'string');
const NO_HIGHLIGHT = new Set(['heatmap', 'pyramid', 'flowchart', 'kpi', 'dendrogram']);
const PALETTE_NAMES = () => [...Object.keys(palettes), ...Object.values(colorScaleNames()).flat()];
function checkOptions(spec, { type, data, fields, err, warn, sug, L }) {
  const q = (v) => (typeof v === 'string' ? `"${v}"` : JSON.stringify(v));
  const enumCheck = (key, value, allowed, example) => {
    if (typeof value !== 'string' || allowed.includes(value)) return;
    const near = VALUES[value.toLowerCase()]?.find((v) => allowed.includes(v)) ?? didYouMean(value, allowed);
    err('enum-' + key, L(`\`${key}: ${q(value)}\` no es un valor válido.`, `\`${key}: ${q(value)}\` is not a valid value.`),
      (near ? L(`¿Quisiste decir \`${key}: "${near}"\`? `, `Did you mean \`${key}: "${near}"\`? `) : '') + L(`Valores: ${example ?? allowed.map((a) => `"${a}"`).join(', ')}.`, `Values: ${example ?? allowed.map((a) => `"${a}"`).join(', ')}.`));
  };

  // 1. Nombres de opciones desconocidos (probablemente un error de tipeo).
  const known = knownOptions(), said = new Set();
  for (const k of Object.keys(spec)) {
    if (k.startsWith('_')) continue;
    if (known.has(k) && !(k === 'stacked' && type !== 'table')) {
      const v = spec[k], by = v === undefined || v === null || v === false ? null : usedBy(k);
      const other = v === undefined || v === null || v === false || (by ? by.has(type) : k !== 'source') ? null : misplaced(k, v, type, fields);
      if (other) warn('option-ignored', L(`\`${k}\` no es eso en \`${type}\`.`, `\`${k}\` does not do that in \`${type}\`.`), use(other, L), k);
      else if (by && !by.has(type) && KNOWN_TYPES.has(type)) warn('option-ignored', L(`\`${k}\` no hace nada en \`${type}\`.`, `\`${k}\` does nothing in \`${type}\`.`), L(`Quítala. La usan: ${by.named.join(', ')}.`, `Drop it. Used by: ${by.named.join(', ')}.`), k);
      continue;
    }
    const same = synonym(k, spec, type, L), like = same ? null : didYouMean(k, known, k.length < 3 ? 0 : k.length < 5 ? 1 : 2);
    // Un nombre corto a dos letras de otro sólo es una errata si parten igual ("titel" sí, "style" no).
    const near = like && (k.length > 5 || k[0].toLowerCase() === like[0]) ? like : null;
    // `lo` y `hi` piden el mismo arreglo: se dice una vez.
    if (same && said.has(same)) continue;
    if (same) said.add(same);
    warn('unknown-option', L(`Opción desconocida \`${k}\`: se ignora.`, `Unknown option \`${k}\`: it is ignored.`),
      same ?? (near ? L(`¿Quisiste decir \`${near}\`?`, `Did you mean \`${near}\`?`) : L('Quítala: no hay una opción con ese nombre ni parecido.', 'Drop it: no option has that name or a similar one.')));
  }

  // Un título como objeto se escribía "[object Object]".
  for (const k of ['title', 'subtitle', 'source', 'xLabel', 'yLabel']) {
    const v = spec[k];
    if (v && typeof v === 'object') err('text-option', L(`\`${k}\` debe ser un texto.`, `\`${k}\` must be a string.`), `${k}: ${json(String(typeof v.text === 'string' ? v.text : v.title ?? v.label ?? '…'))}`);
  }

  // 2. Valores fuera de catálogo.
  // Escala por clases: cortes en orden y un color más que cortes.
  // Con `midClass`, los colores pueden venir sin el del medio (se inserta).
  try { binnedScale(withMidClass(spec, '#000')); } catch (e) {
    err('colorscale-breaks', e.message.split('\n')[0], e.hint || 'colorScale: { colors: [a, b, c], breaks: [0, 10] }');
  }
  if (spec.clamp && !(Array.isArray(spec.xDomain) || Array.isArray(spec.yDomain) || Array.isArray(spec.valueDomain))) {
    warn('clamp-no-domain', L('`clamp` lleva lo de fuera al borde de un dominio, y no hay dominio: no hace nada.', '`clamp` pulls what lies outside onto the edge of a domain, and there is none: it does nothing.'), L('Agrega `xDomain: [mín, máx]` (horizontal) o `yDomain`.', 'Add `xDomain: [min, max]` (horizontal) or `yDomain`.'));
  }
  const f = spec.format;
  if (typeof f === 'string') enumCheck('format', f, FORMAT_TYPES, '"number", "compact", "percent", "currency", "integer", { prefix, suffix, decimals }');
  else if (f && typeof f === 'object') {
    if (f.type !== undefined) enumCheck('format', f.type, FORMAT_TYPES);
    if (f.decimals !== undefined && !(Number.isInteger(f.decimals) && f.decimals >= 0 && f.decimals <= 20)) {
      err('format-decimals', L(`\`format.decimals: ${q(f.decimals)}\` debe ser un entero entre 0 y 20.`, `\`format.decimals: ${q(f.decimals)}\` must be an integer between 0 and 20.`), L('Usa entre 0 y 3 decimales: `format: { decimals: 1 }`.', 'Use 0 to 3 decimals: `format: { decimals: 1 }`.'));
    }
  } else if (f !== undefined && f !== null && typeof f !== 'function') err('enum-format', L('`format` debe ser un texto o un objeto.', '`format` must be a string or an object.'), 'format: "percent" | { prefix: "$", decimals: 0 }');
  if (spec.stack !== undefined && typeof spec.stack !== 'boolean') {
    const modes = STACKS[type === 'column' || type === 'count' ? 'bar' : type] || ['percent'];
    if (!modes.includes(spec.stack)) {
      const near = typeof spec.stack === 'string' ? VALUES[spec.stack.toLowerCase()]?.find((v) => modes.includes(v)) ?? didYouMean(spec.stack, modes) : null;
      err('enum-stack', L(`\`stack: ${q(spec.stack)}\` no es válido.`, `\`stack: ${q(spec.stack)}\` is not valid.`), (near ? L(`¿Quisiste decir \`stack: "${near}"\`? `, `Did you mean \`stack: "${near}"\`? `) : '') + L('Usa `stack: true` (apilar) o `stack: "percent"` (100%).', 'Use `stack: true` (stacked) or `stack: "percent"` (100%).'));
    }
  }
  for (const k of ['xScale', 'yScale']) if (spec[k] !== undefined) enumCheck(k, spec[k], SCALES, '"linear", "log"');
  if (type !== 'table' && spec.sort !== undefined) enumCheck('sort', spec.sort, schema.properties.sort.enum);
  if (spec.curve !== undefined) enumCheck('curve', spec.curve, CURVES);
  for (const k of SCHEMA_ENUMS) {
    const v = spec[k];
    if (typeof v !== 'string' || fields.includes(v) || (usedBy(k) && !usedBy(k).has(type))) continue;
    const allowed = [...enumsOf(schema.properties[k]), ...(MORE_VALUES[k] ?? [])];
    if (!allowed.length || allowed.some((a) => a.toLowerCase() === v.toLowerCase())) continue;
    const near = VALUES[v.toLowerCase()]?.find((a) => allowed.includes(a)) ?? didYouMean(v, allowed);
    warn('option-value', L(`\`${k}: ${q(v)}\` no es un valor conocido: se ignora.`, `\`${k}: ${q(v)}\` is not a known value: it is ignored.`), (near ? L(`¿Quisiste decir \`${k}: "${near}"\`? `, `Did you mean \`${k}: "${near}"\`? `) : '') + L(`Valores: ${allowed.map((a) => `"${a}"`).join(', ')}.`, `Values: ${allowed.map((a) => `"${a}"`).join(', ')}.`));
  }
  if (spec.highlight != null && spec.highlight !== false && NO_HIGHLIGHT.has(type)) warn('option-ignored', L(`\`highlight\` no hace nada en \`${type}\`.`, `\`highlight\` does nothing in \`${type}\`.`), L('Quítalo.', 'Drop it.'), 'highlight');
  if (spec.palette && typeof spec.palette === 'object' && !Array.isArray(spec.palette) && Object.keys(spec.palette).length && Object.values(spec.palette).every(isColor)) warn('palette-object', L('Un color por nombre va en `colors`, no en `palette`: se ignora.', 'A color per name goes in `colors`, not `palette`: it is ignored.'), `colors: ${json(spec.palette)}`);
  if (spec.groupStripe !== undefined) enumCheck('groupStripe', spec.groupStripe, ['grid', 'labels'], '"grid", "labels"');
  if (spec.subWidth !== undefined) enumCheck('subWidth', spec.subWidth, ['label', 'full'], '"label", "full"');
  if (spec.xLabelPosition !== undefined) enumCheck('xLabelPosition', spec.xLabelPosition, ['top', 'bottom'], '"top", "bottom"');
  for (const k of ['stackGap', 'rowLabelWidth']) {
    if (spec[k] !== undefined && spec[k] !== null && !(Number.isFinite(+spec[k]) && +spec[k] >= (k === 'stackGap' ? 0 : 1e-9) && typeof spec[k] !== 'boolean')) {
      err('enum-' + k, L(`\`${k}: ${q(spec[k])}\` debe ser un número ${k === 'stackGap' ? '≥ 0 (px)' : '> 0 (px, o fracción del ancho ≤ 1)'}.`, `\`${k}: ${q(spec[k])}\` must be a number ${k === 'stackGap' ? '≥ 0 (px)' : '> 0 (px, or a fraction of the width ≤ 1)'}.`), k === 'stackGap' ? 'stackGap: 0' : 'rowLabelWidth: 0.4');
    }
  }
  if (type === 'sankey' && spec.labelWidth !== undefined && spec.labelWidth !== null) {
    const lw = spec.labelWidth;
    const parts = Array.isArray(lw) ? lw : typeof lw === 'object' ? [lw.left, lw.right].filter((v) => v !== undefined) : [lw];
    if ((Array.isArray(lw) && lw.length !== 2) || !parts.every((v) => Number.isFinite(+v) && +v > 0)) err('sankey-label-width', L('`labelWidth` en un sankey es un número > 0 (px, o fracción del ancho ≤ 1), [izquierda, derecha] o { left, right }.', '`labelWidth` in a sankey is a number > 0 (px, or a fraction of the width ≤ 1), [left, right] or { left, right }.'), 'labelWidth: [0.3, 0.22]');
  }
  if (typeof spec.rowLine === 'string') enumCheck('rowLine', spec.rowLine, ['dashed'], 'true, false, "dashed"');
  if (typeof spec.clamp === 'string') enumCheck('clamp', spec.clamp, ['always'], 'true, false, "always"');
  if (spec.tileLabels !== undefined) enumCheck('tileLabels', spec.tileLabels, ['auto', 'wrap'], '"auto", "wrap"');
  if (spec.groupTitles !== undefined && typeof spec.groupTitles !== 'boolean' && spec.groupTitles !== 'auto' && !(Array.isArray(spec.groupTitles) && spec.groupTitles.every((d) => Number.isInteger(d) && d >= 1))) {
    err('enum-groupTitles', L('`groupTitles` es "auto", true, false o una lista de profundidades (1 = primer nivel).', '`groupTitles` is "auto", true, false or a list of depths (1 = first level).'), 'groupTitles: [1, 2]');
  }
  if (spec.shareOf !== undefined) enumCheck('shareOf', spec.shareOf, ['group', 'total', 'both'], '"group", "total", "both"');
  if (spec.lineWidths !== undefined && (typeof spec.lineWidths !== 'object' || Array.isArray(spec.lineWidths) || Object.values(spec.lineWidths).some((v) => !(+v > 0)))) {
    err('enum-lineWidths', L('`lineWidths` debe ser un objeto { serie: grosor en px }.', '`lineWidths` must be an object { series: width in px }.'), 'lineWidths: { "Media 1991–2020": 3.5 }');
  }
  if (spec.legend !== undefined && typeof spec.legend !== 'boolean') {
    const pos = typeof spec.legend === 'string' ? spec.legend : spec.legend && typeof spec.legend === 'object' ? spec.legend.position : undefined;
    if (pos !== undefined) enumCheck('legend', String(pos).toLowerCase(), LEGEND_POS, 'true, false, "top", "bottom", "left", "right", { position }');
  }
  if (type === 'dendrogram' && typeof spec.size === 'string' && spec.orientation === 'vertical') sug('dendrogram-size-vertical', L('En un dendrograma vertical el peso (`size`) va sólo en el tooltip.', 'In a vertical dendrogram the weight (`size`) only goes to the tooltip.'), L('Usa `orientation: "horizontal"` para ver las barras de peso.', 'Use `orientation: "horizontal"` to see the weight bars.'));
  if (type === 'sankey' && spec.relax !== undefined && spec.relax !== null && typeof spec.relax !== 'boolean' && !(typeof spec.relax === 'number' && spec.relax > 0)) err('enum-relax', L('`relax` es true o la distancia en px entre rótulos.', '`relax` is true or the distance in px between labels.'), 'relax: true | 31');
  if (type === 'network' && spec.layout !== undefined) enumCheck('layout', String(spec.layout).toLowerCase(), NETWORK_LAYOUT_NAMES, '"force", "circular", "radial", "concentric", "clusters", "tree", "grid", "preset"');
  if (type === 'corr' && spec.method !== undefined) enumCheck('method', String(spec.method).toLowerCase(), ['pearson', 'spearman']);
  if (type === 'corr' && typeof spec.triangle === 'string') enumCheck('triangle', spec.triangle, ['lower', 'full']);
  if (type === 'corr' && spec.alpha !== undefined && !(+spec.alpha > 0 && +spec.alpha < 1)) err('corr-alpha', L('`alpha` es un nivel de significancia entre 0 y 1.', '`alpha` is a significance level between 0 and 1.'), 'alpha: 0.05');
  if (type === 'pairplot' && spec.diag !== undefined) enumCheck('diag', spec.diag, ['hist', 'kde']);
  if (type === 'pairplot' && typeof spec.upper === 'string') enumCheck('upper', spec.upper, ['corr', 'scatter']);
  if (type === 'pointmap') {
    if (typeof spec.tiles === 'string') enumCheck('tiles', spec.tiles.toLowerCase(), TILES, '"osm", "esri-gray", "esri-dark", "carto-light", "carto-dark", "mapbox-light", "mapbox-dark", { url, attribution }, false');
    if (spec.tileStyle !== undefined) enumCheck('tileStyle', spec.tileStyle, ['muted', 'original']);
    // Filas que no se dibujan: sin coordenadas, o con una latitud imposible (columnas invertidas).
    const lonF = spec.lon ?? spec.lng ?? spec.longitude ?? findField(fields, LON_NAMES) ?? spec.x, latF = spec.lat ?? spec.latitude ?? findField(fields, LAT_NAMES) ?? spec.y;
    const lost = fields.includes(lonF) && fields.includes(latF) ? data.filter((r) => { const a = coord(r[lonF]), b = coord(r[latF]); return !Number.isFinite(a) || !(Math.abs(b) <= 90); }) : [];
    if (lost.length) warn('points-lost', L(`${lost.length} fila(s) sin coordenadas válidas no se dibujan.`, `${lost.length} row(s) without valid coordinates are not drawn.`), lost.some((r) => Math.abs(coord(r[latF])) > 90) ? L(`La latitud va de −90 a 90: ¿están invertidos \`lon\` y \`lat\`?`, `Latitude runs from −90 to 90: are \`lon\` and \`lat\` swapped?`) : L('Completa o quita esas filas.', 'Fill in or drop those rows.'));
  }
  // Mapas: vistas, trazos compactos y microestados.
  if (spec.views !== undefined && spec.views !== null) {
    if (type !== 'choropleth' && type !== 'pyramid') warn('views-type', L('`views` sólo aplica a mapas coropléticos y pirámides: se ignora.', '`views` only applies to choropleth maps and pyramids: it is ignored.'), L('Usa `type: "choropleth"` o `"pyramid"`, o un gráfico por vista.', 'Use `type: "choropleth"` or `"pyramid"`, or one chart per view.'));
    else if (!Array.isArray(spec.views) || !spec.views.length) err('views-list', L('`views` debe ser una lista de vistas.', '`views` must be a list of views.'), 'views: [{ id: "poblacion", value: "poblacion" }, { id: "inmigrantes", value: "pct_inmigrantes" }]');
    else {
      const ids = new Set();
      spec.views.forEach((v, i) => {
        if (!v || typeof v !== 'object') return err('views-item', L(`views[${i}] debe ser un objeto.`, `views[${i}] must be an object.`), '{ id: "inmigrantes", value: "pct_inmigrantes" }');
        const id = v.id === undefined ? String(i) : String(v.id);
        if (!VIEW_ID.test(id)) err('views-id', L(`views[${i}].id "${id}" no sirve en un atributo.`, `views[${i}].id "${id}" cannot go in an attribute.`), L('Usa minúsculas, dígitos, "-" o "_": id: "inmigrantes".', 'Use lowercase letters, digits, "-" or "_": id: "migrants".'));
        else if (ids.has(id)) err('views-id', L(`Dos vistas se llaman "${id}".`, `Two views are called "${id}".`), L('Cada vista necesita un `id` distinto.', 'Each view needs its own `id`.'));
        ids.add(id);
        const rows = Array.isArray(v.data) ? v.data : data;
        const rf = rows && rows[0] && typeof rows[0] === 'object' ? Object.keys(rows[0]) : fields;
        if (typeof v.value === 'string' && rf.length && !rf.includes(v.value)) err('views-field', L(`views[${i}]: el campo "${v.value}" no está en los datos.`, `views[${i}]: field "${v.value}" is not in the data.`), L(`Campos: ${rf.slice(0, 8).join(', ')}.`, `Fields: ${rf.slice(0, 8).join(', ')}.`));
      });
      if (spec.views.length > 12) warn('views-many', L(`${spec.views.length} vistas: cada una suma un tooltip por región al SVG.`, `${spec.views.length} views: each adds one tooltip per region to the SVG.`), L('Deja las que el lector va a elegir; el resto, en otra página o en una tabla.', 'Keep the ones readers will pick; put the rest on another page or in a table.'));
    }
  }
  if (spec.sprite !== undefined && spec.sprite !== null && spec.sprite !== false && !/^(https?:\/\/|\/|\.{0,2}\/)[^#"<>\s]*$/i.test(String(spec.sprite).trim())) err('sprite', L('`sprite` es la ruta del archivo de contornos (de mapSprite), sin #.', '`sprite` is the path of the outlines file (from mapSprite), without #.'), 'sprite: "/maps/chile.svg"');
  if (spec.pathPrecision !== undefined && !(Number.isInteger(+spec.pathPrecision) && +spec.pathPrecision >= 0 && +spec.pathPrecision <= 3)) err('path-precision', L('`pathPrecision` son los decimales de los trazos: un entero de 0 a 3.', '`pathPrecision` is the decimals of the paths: an integer from 0 to 3.'), 'pathPrecision: 1');
  if (spec.simplify !== undefined && !(+spec.simplify >= 0)) err('simplify', L('`simplify` es una tolerancia en píxeles: un número ≥ 0.', '`simplify` is a tolerance in pixels: a number ≥ 0.'), 'simplify: 0.5');
  else if (+spec.simplify > 2) warn('simplify-coarse', L(`\`simplify: ${spec.simplify}\` borra detalles que se ven: las costas y las comunas chicas pierden su forma.`, `\`simplify: ${spec.simplify}\` removes visible detail: coastlines and small regions lose their shape.`), L('Entre 0,3 y 1 px no se nota en la página.', '0.3 to 1 px is invisible on a page.'));
  if (spec.microstates !== undefined && typeof spec.microstates !== 'boolean' && spec.microstates !== 'all') err('enum-microstates', L(`\`microstates: ${q(spec.microstates)}\` no es válido.`, `\`microstates: ${q(spec.microstates)}\` is not valid.`), 'microstates: true | "all"');
  // Lo destacado, el encuadre, las vistas por selector y las líneas.
  if (spec.highlightMode !== undefined) { if (typeof spec.highlightMode !== 'string') err('enum-highlightMode', L('`highlightMode` es "dim" u "outline".', '`highlightMode` is "dim" or "outline".'), 'highlightMode: "outline"'); else enumCheck('highlightMode', spec.highlightMode, ['dim', 'outline']); }
  if (spec.highlightWidth !== undefined && !(+spec.highlightWidth > 0)) err('highlight-width', L('`highlightWidth` es un ancho en píxeles mayor que 0.', '`highlightWidth` is a width in pixels above 0.'), 'highlightWidth: 3');
  if (MAPS.has(type) && spec.highlight === undefined && !(Array.isArray(spec.views) && spec.views.some((v) => v && v.highlight !== undefined)) && ['highlightMode', 'highlightColor', 'highlightWidth'].some((k) => spec[k] !== undefined)) warn('highlight-none', L('`highlightMode`, `highlightColor` y `highlightWidth` dibujan lo destacado, y no hay `highlight`: no hacen nada.', '`highlightMode`, `highlightColor` and `highlightWidth` draw what is highlighted, and there is no `highlight`: they do nothing.'), 'highlight: "Biobío"');
  if (spec.fitPadding !== undefined && spec.fitPadding !== null) {
    const fp = spec.fitPadding;
    if (!((typeof fp === 'number' && fp >= 0 && fp <= 1) || (typeof fp === 'string' && /^\s*\d+(\.\d+)?\s*px\s*$/i.test(fp)))) err('fit-padding', L(`\`fitPadding: ${q(fp)}\` es una fracción entre 0 y 1 (0.06) o píxeles ("12px").`, `\`fitPadding: ${q(fp)}\` is a fraction from 0 to 1 (0.06) or pixels ("12px").`), 'fitPadding: 0.02');
    else if (spec.fitTo === undefined || spec.fitTo === null) warn('fit-padding-alone', L('`fitPadding` es el margen de lo encuadrado con `fitTo`, y no hay `fitTo`: no hace nada.', '`fitPadding` is the margin of what `fitTo` frames, and there is no `fitTo`: it does nothing.'), 'fitTo: ["Biobío"]');
  }
  if (spec.viewSelector !== undefined && spec.viewSelector !== null) {
    const vs = spec.viewSelector;
    if (typeof vs === 'string' && !vs.includes('{id}')) err('view-selector', L('`viewSelector` necesita {id}: si no, todas las vistas tendrían el mismo selector.', '`viewSelector` needs {id}: otherwise every view would get the same selector.'), 'viewSelector: "#mapa:has(input[value={id}]:checked)"');
    else if (typeof vs === 'string' && /[<&{};]|\/\*/.test(vs.split('{id}').join('x'))) err('view-selector', L('`viewSelector` no sirve como selector: sin llaves, punto y coma, comentarios, "<" ni "&".', '`viewSelector` is not a usable selector: no braces, semicolons, comments, "<" or "&".'), 'viewSelector: ".mostrar-{id}"');
    else if (typeof vs !== 'string' && typeof vs !== 'function') err('view-selector', L('`viewSelector` es un texto con {id}.', '`viewSelector` is a string with {id}.'), 'viewSelector: ".mostrar-{id}"');
    else if (!Array.isArray(spec.views)) warn('view-selector-alone', L('`viewSelector` cambia de vista, y no hay `views`: no hace nada.', '`viewSelector` switches views, and there are no `views`: it does nothing.'), 'views: [{ id: "a", value: "a" }, { id: "b", value: "b" }]');
  }
  for (const lk of [spec.links, ...(Array.isArray(spec.views) ? spec.views.map((v) => v && v.links) : [])]) {
    if (lk && typeof lk === 'object' && !Array.isArray(lk) && lk.widthScale !== undefined) enumCheck('widthScale', lk.widthScale, ['linear', 'sqrt']);
    const e = lk && typeof lk === 'object' && !Array.isArray(lk) ? lk.ends : null;
    if (e && typeof e === 'object') {
      if (e.scale !== undefined) enumCheck('ends.scale', e.scale, ['sqrt', 'linear']);
      if (Array.isArray(e.radius) && !(e.radius.length === 2 && +e.radius[0] >= 0 && +e.radius[1] >= +e.radius[0])) err('ends-radius', L('`links.ends.radius` es un número o [mín, máx] con 0 ≤ mín ≤ máx.', '`links.ends.radius` is a number or [min, max] with 0 ≤ min ≤ max.'), 'ends: { radius: [1.5, 6] }');
    }
  }
  // Marcadores: borde, opacidad, radios y decimales.
  for (const mk of [spec.markers, ...(Array.isArray(spec.views) ? spec.views.map((v) => v && v.markers) : [])]) {
    if (!mk || typeof mk !== 'object' || Array.isArray(mk)) continue;
    if (mk.opacity !== undefined && !(+mk.opacity >= 0 && +mk.opacity <= 1)) err('markers-opacity', L('`markers.opacity` es un número entre 0 y 1.', '`markers.opacity` is a number from 0 to 1.'), 'opacity: 0.8');
    if (mk.precision !== undefined && ![0, 1, 2, 3].includes(+mk.precision)) err('markers-precision', L('`markers.precision` son decimales: 0, 1, 2 o 3.', '`markers.precision` is decimals: 0, 1, 2 or 3.'), 'precision: 1');
    for (const k of ['minRadius', 'strokeWidth', 'inset']) if (mk[k] !== undefined && !(+mk[k] >= 0)) err('markers-' + k, L(`\`markers.${k}\` es un número de 0 o más.`, `\`markers.${k}\` is a number of 0 or more.`), `${k}: 1.5`);
    if (+mk.minRadius > +(mk.maxRadius ?? 14)) warn('markers-min-radius', L('`markers.minRadius` pasa a `maxRadius`: todos los puntos quedan del mismo tamaño.', '`markers.minRadius` is above `maxRadius`: every dot ends up the same size.'), 'minRadius: 1.5, maxRadius: 8');
  }
  if (spec.edgeLabels !== undefined && spec.edgeLabels !== null && spec.edgeLabels !== false) {
    const e = spec.edgeLabels;
    if (!Array.isArray(e) && !(e && typeof e === 'object' && Array.isArray(e.data))) err('edge-labels', L('`edgeLabels` es una lista [{ at, label }] o { data, side, max }.', '`edgeLabels` is a list [{ at, label }] or { data, side, max }.'), 'edgeLabels: [{ at: "13", label: "Santiago" }]');
    else if (!Array.isArray(e) && e.side !== undefined) enumCheck('edgeLabels.side', e.side, ['bottom', 'top', 'right', 'left']);
  }
  if (spec.inlineSize !== undefined && typeof spec.inlineSize !== 'boolean') err('inline-size', L('`inlineSize` es true o false.', '`inlineSize` is true or false.'), 'inlineSize: false');
  if (MAPS.has(type) && spec.fitTo === 'mainland' && spec.geo === 'world') warn('fit-mainland-world', L('`fitTo: "mainland"` busca islas lejanas de un país; en el mundo deja fuera continentes.', '`fitTo: "mainland"` looks for one country\'s far islands; on the world it leaves out continents.'), L('Quita `fitTo`, o encuadra con una caja [lon0, lat0, lon1, lat1].', 'Drop `fitTo`, or frame with a box [lon0, lat0, lon1, lat1].'));
  // Un token secreto de Mapbox quedaría a la vista en el SVG.
  const token = spec.tilesKey ?? (spec.tiles && typeof spec.tiles === 'object' ? spec.tiles.key ?? (/[?&]access_token=([^&]+)/.exec(String(spec.tiles.url || '')) || [])[1] : undefined);
  if (token !== undefined && token !== null && String(token).trim().startsWith('sk.')) err('tiles-secret', L('El token de Mapbox es secreto (empieza con "sk."): quedaría a la vista de cualquiera en el SVG.', 'The Mapbox token is secret (it starts with "sk."): anyone could read it in the SVG.'), L('Usa un token público ("pk.…") restringido a tu dominio, de account.mapbox.com.', 'Use a public token ("pk.…") restricted to your domain, from account.mapbox.com.'));

  // 3. Escalas de color (matplotlib).
  for (const key of ['colorScale', 'cmap', 'colormap']) {
    const v = spec[key];
    if (v === undefined || v === null || v === false) continue;
    const nameOf = typeof v === 'string' ? v : v && typeof v === 'object' && !Array.isArray(v) && typeof (v.name ?? v.colors) === 'string' ? v.name ?? v.colors : null;
    const cs = resolveColorScale(v);
    if (!cs) {
      if (nameOf !== null) {
        const all = Object.values(colorScaleNames()).flat();
        const base = String(nameOf).replace(/_r$/i, '');
        const near = didYouMean(base, all);
        err('colorscale-unknown', L(`La escala de color "${nameOf}" no existe.`, `The color scale "${nameOf}" does not exist.`), (near ? L(`¿Quisiste decir "${near}"? `, `Did you mean "${near}"? `) : '') + L('Usa un nombre de matplotlib ("viridis", "Blues", "RdBu", "coolwarm"…; `_r` invierte) o una lista de colores hex.', 'Use a matplotlib name ("viridis", "Blues", "RdBu", "coolwarm"…; `_r` reverses) or a list of hex colors.'));
      } else err('colorscale-unknown', L(`\`${key}\` no se entiende.`, `\`${key}\` is not understood.`), L('Usa un nombre ("viridis"), al menos dos colores (["#FFF", "steelblue"]) o { name, reverse, mid }.', 'Use a name ("viridis"), at least two colors (["#FFF", "steelblue"]) or { name, reverse, mid }.'));
    } else if (Array.isArray(v) || (v && typeof v === 'object' && Array.isArray(v.colors) && !Array.isArray(v.breaks))) {
      // Un color que la escala no entiende se descartaba en silencio.
      const list = Array.isArray(v) ? v : v.colors;
      const bad = list.filter((c) => !/^\s*var\(/.test(String(c)) && !resolveColorScale([c, c]));
      if (bad.length) warn('colorscale-color', L(`\`${key}\` trae colores que no se entienden y se omiten: ${bad.map(q).join(', ')}.`, `\`${key}\` has colors that are not understood and are dropped: ${bad.map(q).join(', ')}.`), L('Usa hex ("#3A47B8"), rgb() o un nombre CSS.', 'Use hex ("#3A47B8"), rgb() or a CSS name.'));
    }
    if (!cs) { /* ya dicho */ } else if (cs.kind === 'qualitative') {
      err('colorscale-qualitative', L(`"${cs.name}" es una paleta cualitativa: no sirve para una escala continua.`, `"${cs.name}" is a qualitative palette: it cannot be a continuous scale.`), L(`Usa \`palette: "${cs.name}"\` para categorías, o una escala como "viridis" o "Blues".`, `Use \`palette: "${cs.name}"\` for categories, or a scale such as "viridis" or "Blues".`));
    } else if (RAINBOW.has(cs.name.replace(/_r$/, ''))) {
      warn('colorscale-rainbow', L(`"${cs.name}" es un arcoíris: inventa bordes, no se lee en escala de grises ni con daltonismo.`, `"${cs.name}" is a rainbow map: it invents edges and fails in grayscale and for color-blind readers.`), L('Usa "viridis" (o "turbo" si necesitas muchos tonos).', 'Use "viridis" (or "turbo" if you need many hues).'));
    }
  }
  if (typeof spec.palette === 'string' && !byName(palettes, spec.palette) && !resolveColorScale(spec.palette)) {
    const near = didYouMean(spec.palette, PALETTE_NAMES());
    warn('palette-unknown', L(`La paleta "${spec.palette}" no existe: se usa la de fábrica.`, `The palette "${spec.palette}" does not exist: the default is used.`), (near ? L(`¿Quisiste decir "${near}"? `, `Did you mean "${near}"? `) : '') + L('Nombres: familias ("arcilla", "nordico", "tinta"), "okabe-ito", "tab10", "Set2"… o una lista de colores.', 'Names: families ("arcilla", "nordico", "tinta"), "okabe-ito", "tab10", "Set2"… or a list of colors.'));
  }
  if (spec.palettes != null && spec.palettes !== true && spec.palettes !== false) {
    const list = typeof spec.palettes === 'string' ? spec.palettes.split(/[\s,]+/).filter(Boolean) : spec.palettes;
    if (!Array.isArray(list)) err('palettes-type', L('`palettes` debe ser una lista de nombres de paleta o `true`.', '`palettes` must be a list of palette names or `true`.'), 'palettes: ["alpaca", "arcilla", "nordico", "tinta"]');
    else for (const n of list) {
      if (typeof n === 'string' && (Object.prototype.hasOwnProperty.call(palettes, n) || resolveColorScale(n))) continue;
      const near = typeof n === 'string' ? didYouMean(n, PALETTE_NAMES()) : null;
      warn('palette-unknown', L(`La paleta "${n}" de \`palettes\` no existe: esa alternativa usa la de fábrica.`, `The palette "${n}" in \`palettes\` does not exist: that alternative uses the default.`), (near ? L(`¿Quisiste decir "${near}"? `, `Did you mean "${near}"? `) : '') + L(`Familias: ${familyNames().join(', ')}.`, `Families: ${familyNames().join(', ')}.`));
    }
  }
  if (typeof spec.ramp === 'string' && !resolveColorScale(spec.ramp)) {
    const near = didYouMean(spec.ramp, [...Object.keys(ramps), ...Object.values(colorScaleNames()).flat()]);
    warn('ramp-unknown', L(`La rampa "${spec.ramp}" no existe: se usa la de fábrica.`, `The ramp "${spec.ramp}" does not exist: the default is used.`), near ? L(`¿Quisiste decir "${near}"?`, `Did you mean "${near}"?`) : L('Usa "indigo", "teal", "viridis", "Blues"…', 'Use "indigo", "teal", "viridis", "Blues"…'));
  }
  if (typeof spec.theme === 'string' && !themes[spec.theme]) {
    const near = didYouMean(spec.theme, Object.keys(themes));
    warn('theme-unknown', L(`El tema "${spec.theme}" no existe: se usa "papel".`, `The theme "${spec.theme}" does not exist: "papel" is used.`), (near ? L(`¿Quisiste decir "${near}"? `, `Did you mean "${near}"? `) : '') + L('Usa "papel", "noche", un tema de registerTheme() o un objeto.', 'Use "papel", "noche", a theme from registerTheme() or an object.'));
  } else if (spec.theme && typeof spec.theme === 'object') {
    for (const k of Object.keys(spec.theme)) {
      if (THEME_KEYS.includes(k)) continue;
      const near = didYouMean(k, THEME_KEYS);
      warn('theme-key', L(`\`theme.${k}\` no es un token del tema: se ignora.`, `\`theme.${k}\` is not a theme token: it is ignored.`), near ? L(`¿Quisiste decir \`theme.${near}\`?`, `Did you mean \`theme.${near}\`?`) : L(`Tokens: ${THEME_KEYS.join(', ')}.`, `Tokens: ${THEME_KEYS.join(', ')}.`));
    }
  }

  // 4. Formas: refLines y annotations van como lista.
  for (const k of ['refLines', 'annotations']) {
    const v = spec[k];
    if (v !== undefined && v !== null && !Array.isArray(v)) warn('not-a-list', L(`\`${k}\` debe ser una lista.`, `\`${k}\` must be a list.`), `${k}: [${typeof v === 'object' ? JSON.stringify(v) : '{ y: 600, label: "Meta" }'}]`);
  }

  // 5. highlight / dashed / exclude que no nombran nada de los datos.
  if (!data.length || MAPS.has(type)) return;
  let names = null;
  const has = (v) => {
    if (!names) {
      names = new Set(fields.map((x) => x.toLowerCase()));
      for (const r of data) for (const x of fields) { const c = r[x]; if (c !== null && c !== undefined && typeof c !== 'object') names.add(String(c).toLowerCase()); }
      for (const n of [].concat(spec.nodes || [])) if (n && typeof n === 'object') for (const c of [n.id, n.label, n.name]) if (c !== undefined) names.add(String(c).toLowerCase());
      for (const y of [].concat(spec.y || [])) names.add(String(y).toLowerCase());
    }
    return names.has(String(v).toLowerCase());
  };
  for (const key of ['highlight', 'exclude', 'dashed']) {
    const v = spec[key];
    if (v === undefined || v === null || typeof v === 'boolean' || (typeof v === 'object' && !Array.isArray(v))) continue;
    // Fechas y "Otros" pueden no estar escritas igual en los datos: no se marcan.
    const bad = [].concat(v).filter((x) => x !== null && x !== undefined && typeof x !== 'object' && !has(x) && !/^\d{4}(-\d{1,2}){0,2}$/.test(String(x)) && !/^(otros|other|others)$/i.test(String(x))).map(String);
    if (!bad.length) continue;
    const near = names.size < 5000 ? didYouMean(bad[0], names) : null;
    // El texto tal como va en los datos (la comparación es en minúsculas).
    const exact = near && data.flatMap((r) => fields.map((f) => r[f])).find((c) => String(c).toLowerCase() === near);
    warn(key + '-unknown', L(`\`${key}\` nombra valores que no están en los datos: ${bad.slice(0, 4).map((b) => `"${b}"`).join(', ')}.`, `\`${key}\` names values that are not in the data: ${bad.slice(0, 4).map((b) => `"${b}"`).join(', ')}.`),
      (exact ? L(`¿Quisiste decir "${exact}"? `, `Did you mean "${exact}"? `) : '') + L('Usa el texto exacto de una categoría o serie (se distinguen tildes y espacios).', 'Use the exact text of a category or series (accents and spaces count).'));
  }
}

/**
 * Un riel (tipo `rail` o columna `range`): los extremos que nombran un campo
 * existen, `refs` trae un valor o un campo en cada entrada, `domain` es un par
 * y `fallback` / `clip` tienen valores válidos.
 */
function lintRail(o, where, { data, fields, check, err, L }) {
  const named = (k, v) => { if (typeof v === 'string' && data.length) check(v, `${where}.${k}`); };
  for (const k of ['min', 'max', 'median', 'ref']) named(k, o[k]);
  if (o.band !== undefined) {
    if (!Array.isArray(o.band) || o.band.length !== 2) err('rail-band', L(`\`band\` (${where}) es un par [desde, hasta].`, `\`band\` (${where}) is a pair [from, to].`), 'band: ["q1", "q3"]');
    else o.band.forEach((v, i) => named(`band[${i}]`, v));
  }
  if (o.domain !== undefined && o.domain !== null) {
    if (!Array.isArray(o.domain) || o.domain.length !== 2) err('rail-domain', L(`\`domain\` (${where}) es un par [desde, hasta]: números o campos.`, `\`domain\` (${where}) is a pair [from, to]: numbers or fields.`), 'domain: ["p5", "p95"]');
    else o.domain.forEach((v, i) => named(`domain[${i}]`, v));
  }
  if (o.refs !== undefined) {
    if (!Array.isArray(o.refs)) err('rail-refs', L(`\`refs\` (${where}) es una lista.`, `\`refs\` (${where}) is a list.`), 'refs: [{ field: "region", label: "Región" }, { value: 12, label: "Meta" }]');
    else o.refs.forEach((r, i) => {
      if (typeof r === 'number' || typeof r === 'string') { named(`refs[${i}]`, r); return; }
      if (!r || typeof r !== 'object' || (r.value === undefined && r.field === undefined)) err('rail-refs', L(`\`refs[${i}]\` (${where}) no trae \`value\` ni \`field\`.`, `\`refs[${i}]\` (${where}) has neither \`value\` nor \`field\`.`), 'refs: [{ field: "region", label: "Región" }, { value: 12, label: "Meta" }]');
      else { named(`refs[${i}].field`, r.field); named(`refs[${i}].value`, r.value); }
    });
  }
  if (o.clip !== undefined && typeof o.clip !== 'boolean') err('rail-clip', L(`\`clip\` (${where}) es true o false.`, `\`clip\` (${where}) is true or false.`), 'clip: true');
  if (o.fallback !== undefined && !['value', 'none'].includes(o.fallback)) err('enum-fallback', L(`\`fallback\` (${where}) es "value" o "none".`, `\`fallback\` (${where}) is "value" or "none".`), 'fallback: "value"');
}
