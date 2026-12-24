// Jerarquías para treemap y sunburst: filas planas + campos de ruta → árbol
// agregado, ordenado de mayor a menor. También colores por familia, foco
// (drill-down) y migas de pan.
import { ensureData, requireField, num, fieldsOf, fieldKind, PlotError, highlightSet, blank } from './data.js';
import { shareFmt } from './format.js';

export { shareFmt };
import { el, g, text, json } from './svg.js';
import { measure, truncate } from './text.js';
import { ctx } from './context.js';
import { legendAsked } from './frame.js';
import { isEn, esEn as T } from './i18n.js';

/** Resuelve los campos de ruta y valor desde el spec (path | group+label | label | x). */
function hierarchyFields(spec, data) {
  const fields = fieldsOf(data);
  const cats = fields.filter((f) => fieldKind(data, f) === 'category');
  let path = spec.path ? [].concat(spec.path) : null;
  if (!path) {
    const leaf = spec.label ?? spec.x;
    path = spec.group ? [spec.group, leaf ?? cats.find((f) => f !== spec.group)] : [leaf ?? cats[0]];
  }
  path = path.filter(Boolean);
  const value = spec.value ?? spec.y ?? (typeof spec.size === 'string' ? spec.size : null) ?? fields.find((f) => fieldKind(data, f) === 'number');
  if (!path.length) throw new PlotError(T(spec.locale, 'No encontré un campo de categorías para la jerarquía.', 'No category field found for the hierarchy.'), T(spec.locale, 'Indica path: ["grupo", "elemento"] o label: "campo".', 'Set path: ["group", "item"] or label: "field".'));
  path.forEach((p, i) => requireField(data, p, `path[${i}]`));
  requireField(data, value, 'value');
  return { path, value };
}

/**
 * Construye el árbol. Nodo: { name, path, depth, value, children, parent }.
 * `depth` (opcional) agrega todo bajo ese nivel. Una fila sin los últimos
 * niveles termina en su padre; `rest` le da a ese resto un hijo "(sin dato)"
 * cuando tiene hermanos (el treemap llena el grupo entero con sus hijos).
 * `skipped`: valores negativos o infinitos que no tienen área.
 */
export function buildHierarchy(spec, { rest = false, allowEmpty = false } = {}) {
  const data = ensureData(spec);
  const none = T(spec.locale, '(sin dato)', '(no data)');
  let skipped = 0;
  const { path, value } = hierarchyFields(spec, data);
  const levels = Math.max(1, Math.min(path.length, spec.depth ?? path.length));
  const root = { name: '', path: [], depth: 0, value: 0, children: [], map: new Map() };
  for (const r of data) {
    const v = num(r[value]);
    if (!(v > 0) || v === Infinity) { if (v < 0 || v === Infinity) skipped++; continue; }
    let node = root;
    root.value += v;
    let last = levels;
    while (last > 1 && blank(r[path[last - 1]])) last--;
    for (let d = 0; d < last; d++) {
      const raw = r[path[d]];
      const name = blank(raw) ? none : String(raw);
      if (!node.map.has(name)) {
        const child = { name, path: [...node.path, name], depth: d + 1, value: 0, children: [], map: new Map(), parent: node };
        node.map.set(name, child);
        node.children.push(child);
      }
      node = node.map.get(name);
      node.value += v;
    }
  }
  if (!root.children.length && !allowEmpty) throw new PlotError(value ? T(spec.locale, `No hay valores positivos en \`${value}\`.`, `No positive values in \`${value}\`.`) : T(spec.locale, 'La tabla no tiene ninguna columna de números (`value`).', 'The table has no column of numbers (`value`).'), T(spec.locale, 'Una jerarquía parte un total: necesita al menos un valor mayor que 0 (se omiten ceros, negativos y vacíos).', 'A hierarchy splits a total: it needs at least one value greater than 0 (zero, negative and empty values are skipped).'));
  if (rest) (function fill(n) {
    if (!n.children.length) return;
    n.children.forEach(fill);
    const left = n.value - n.children.reduce((a, c) => a + c.value, 0);
    if (left > n.value * 1e-9) n.children.push({ name: none, path: [...n.path, none], depth: n.depth + 1, value: left, children: [], parent: n });
  })(root);
  const sortRec = (n) => { n.children.sort((a, b) => b.value - a.value); n.children.forEach(sortRec); delete n.map; };
  sortRec(root);
  return { root, fields: path.slice(0, levels), valueField: value, data, skipped };
}

/** Lo que quedó fuera por no tener área (negativos, infinitos), dicho en palabras; '' si nada. */
export const skippedText = (n, locale) => (!n ? '' : n > 1
  ? T(locale, `Se omiten ${n} valores negativos.`, `${n} negative values left out.`)
  : T(locale, 'Se omite 1 valor negativo.', '1 negative value left out.'));

/** La misma nota, dibujada al pie del área: { svg, area } con el área que queda. */
export function skippedNote(n, area, theme, locale) {
  if (!n) return { svg: '', area };
  const h = 16 * ctx.textScale;
  return { svg: text(area.x, area.y + area.h - 2, skippedText(n, locale), { fill: theme.muted, fontSize: 11.5 }), area: { ...area, h: area.h - h - 4 } };
}

/** Busca un nodo por ruta; si no existe, devuelve el más profundo que coincida. */
export function findNode(root, focus = []) {
  let node = root;
  for (const name of Array.isArray(focus) ? focus : focus == null || typeof focus === 'object' ? [] : [focus]) {
    const next = node.children.find((c) => c.name === String(name));
    if (!next) break;
    node = next;
  }
  return node;
}

/** Nodo de foco para dibujar: una hoja no se puede "abrir" (quedaría vacío), se usa su padre. */
export function focusNode(root, focus = []) {
  const n = findNode(root, focus);
  return !n.children.length && n.parent ? n.parent : n;
}

// Un bucle y no `Math.max(...hijos)`: con ~150 mil hijos el spread desborda la pila.
export const height = (n) => {
  let h = -1;
  for (const c of n.children) { const k = height(c); if (k > h) h = k; }
  return h + 1;
};

/**
 * Colores por familia: el primer nivel visible toma la paleta categórica en
 * orden de tamaño (desde el 8.º, "Otros" en gris); los descendientes heredan
 * el color. `colors` manda por nombre sólo en el primer nivel: más abajo, un
 * nombre que se repite entre familias (o que otro gráfico de la página ya
 * pintó) no le quita el color a su grupo; ahí vale la ruta entera
 * ("Minería › Cobre") o el nombre destacado con `highlight`.
 */
export function assignColors(displayRoot, theme, spec, { single = false } = {}) {
  const top = displayRoot.children;
  const own = spec.colors || {};
  const hl = highlightSet(spec);
  const n = theme.categorical.length;
  const fold = top.length > n;
  top.forEach((c, i) => {
    const fixed = own[c.name];
    c.color = fixed || (single ? theme.categorical[0] : fold && i >= n - 1 ? theme.other : theme.categorical[i] || theme.other);
    c.folded = !fixed && !single && fold && i >= n - 1;
  });
  const rec = (node) => node.children.forEach((c, i) => {
    // Color sólido por categoría completa: sin degradé entre hermanos.
    if (node !== displayRoot) c.color = (spec.colors && own[c.path.join(SEP)]) || (hl && hl.has(c.name) && own[c.name]) || node.color;
    rec(c);
  });
  rec(displayRoot);
}

/**
 * Entradas de leyenda del primer nivel. Con `highlight` (`dim`: ¿nodo apagado?)
 * una familia sin ninguna marca de su color va atenuada, como sus marcas; si
 * todas lo están (se destaca algo de más abajo), la leyenda no dice nada y no va.
 */
export function familyLegend(root, theme, spec, { dim = () => false, active, label = (c) => c.name } = {}) {
  const locale = spec.locale || 'es';
  const lit = (n, color) => (!dim(n) && n.color === color) || n.children.some((c) => lit(c, color));
  const out = root.children.filter((c) => !c.folded).map((c) => ({ label: label(c), value: c.name, color: lit(c, c.color) ? c.color : theme.dim, shape: 'square', active: active === undefined ? undefined : active === c.name }));
  if (!legendAsked(spec) && spec.legend !== true && highlightSet(spec) && out.every((it) => it.color === theme.dim)) return [];
  if (root.children.some((c) => c.folded)) out.push({ label: T(locale, 'Otros', 'Other'), color: theme.other, shape: 'square' });
  return out;
}

export const SEP = ' › ';

/**
 * Migas de pan de foco: "Todo › Minería › Cobre". Cada miga lleva data-drill
 * con la ruta de su ancestro (la raíz, "[]"). Devuelve { svg, h }.
 */
export function breadcrumb(focusNode, x, y, w, theme, locale = 'es') {
  if (!focusNode || !focusNode.path.length) return { svg: '', h: 0 };
  const en = isEn(locale);
  const crumbs = [{ name: en ? 'All' : 'Todo', path: [] }, ...focusNode.path.map((name, i) => ({ name, path: focusNode.path.slice(0, i + 1) }))];
  const out = [];
  let cx = x;
  const size = 12.5;
  crumbs.forEach((c, i) => {
    const last = i === crumbs.length - 1;
    const label = truncate(c.name, Math.max(60, w / crumbs.length), size, last ? 600 : 400);
    const wLab = measure(label, size, last ? 600 : 400);
    const attrs = { fill: last ? theme.ink : theme.lede, fontSize: size, fontWeight: last ? 600 : 400 };
    if (last) out.push(text(cx, y + 13, label, attrs));
    else out.push(g({ class: 'pa-crumb', 'data-drill': json(c.path) }, [
      el('rect', { x: cx - 3, y, width: wLab + 6, height: 18, fill: 'transparent' }),
      text(cx, y + 13, label, { ...attrs, textDecoration: 'underline', 'text-decoration-color': theme.axis }),
    ]));
    cx += wLab;
    if (!last) {
      out.push(text(cx + 6, y + 13, '›', { fill: theme.muted, fontSize: size }));
      cx += 18;
    }
  });
  return { svg: g({ class: 'pa-breadcrumb' }, out), h: 26 };
}
