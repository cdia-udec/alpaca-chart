// Árboles binarios de agrupamiento: { leaf } en las hojas, { left, right, h } en
// los nodos. Los usan el clustermap (corr) y el dendrograma.
import { push, num, blank } from './data.js';
import { r1 } from './svg.js';
import { esEn as T } from './i18n.js';

/** Nodos con los hijos antes que su padre (izquierda, derecha, nodo). Con pila propia: un árbol muy hondo no agota la de llamadas. */
export const postorder = (tree) => {
  const stack = [tree], out = [];
  while (stack.length) {
    const nd = stack.pop();
    out.push(nd);
    if (nd.left) stack.push(nd.left, nd.right);
  }
  return out.reverse();
};

/** Hojas en el orden en que se dibujan. */
export const leaves = (node) => postorder(node).filter((nd) => !nd.left).map((nd) => nd.leaf);

/**
 * Codos de un dendrograma. `leafPos(leaf)` da la posición de una hoja a lo largo
 * del eje de las hojas; `hPos(h)` la de una altura a lo largo del otro eje.
 * Con `horizontal`, las hojas van en y y las alturas en x (raíz a la izquierda
 * o a la derecha, según hPos). `colorOf(node)` (opcional) agrupa los codos por
 * color. Devuelve [{ color, d }] con un path por color, en orden de aparición.
 */
export function elbows(tree, leafPos, hPos, { horizontal = false, colorOf = () => null } = {}) {
  const byColor = new Map();
  const at = new Map(); // nodo → [posición, altura]
  const h0 = hPos(0);
  for (const nd of postorder(tree)) {
    if (!nd.left) { at.set(nd, [leafPos(nd.leaf), nd.h ? hPos(nd.h) : h0]); continue; }
    const [pl, hl] = at.get(nd.left), [pr, hr] = at.get(nd.right);
    const hh = hPos(nd.h);
    const d = horizontal
      ? `M${r1(hl)},${r1(pl)}H${r1(hh)}V${r1(pr)}H${r1(hr)}`
      : `M${r1(pl)},${r1(hl)}V${r1(hh)}H${r1(pr)}V${r1(hr)}`;
    push(byColor, colorOf(nd), d);
    at.set(nd, [(pl + pr) / 2, hh]);
  }
  return [...byColor.entries()].map(([color, ds]) => ({ color, d: ds.join('') }));
}

/**
 * Cortes a una altura: los subárboles maximales con h ≤ cut. Devuelve una lista
 * de nodos (cada uno, un grupo), en el orden de las hojas.
 */
export function cutTree(tree, cut) {
  const out = [], stack = [tree];
  while (stack.length) {
    const nd = stack.pop();
    if (!nd.left || nd.h <= cut) out.push(nd);
    else stack.push(nd.right, nd.left);
  }
  return out;
}

/**
 * Árbol desde una matriz de enlace estilo scipy (n − 1 filas [a, b, altura, n]):
 * los índices < n son hojas; n + i es el nodo formado en la fila i.
 */
export function fromLinkage(Z, n = Z.length + 1, locale = 'es') {
  const nodes = [];
  for (let i = 0; i < n; i++) nodes.push({ leaf: i, h: 0 });
  for (const row of Z) {
    const [a, b, h] = row.map(Number);
    const L = nodes[a], R = nodes[b];
    if (!L || !R) throw new Error(T(locale, `linkage: índice fuera de rango (${a}, ${b})`, `linkage: index out of range (${a}, ${b})`));
    nodes.push({ left: L, right: R, h: Math.max(Number.isFinite(h) ? h : 0, L.h, R.h) });
  }
  return nodes[nodes.length - 1];
}

/**
 * Árbol desde filas { id, parent, height }: un nodo con más de dos hijos se
 * dibuja como una sucesión de codos a la misma altura. Las hojas son las filas
 * sin hijos; su `leaf` es el id. Si ninguna fila trae una altura mayor que 0,
 * cada unión sube un nivel sobre sus hijos y el árbol sale con `levels: true`.
 */
export function fromParents(rows, idF = 'id', parentF = 'parent', hF = 'height', locale = 'es') {
  const kids = new Map();
  const h = new Map();
  const ids = [];
  for (const r of rows) {
    if (blank(r[idF])) continue; // sin id no es un nodo ("null")
    const id = String(r[idF]);
    ids.push(id);
    const v = blank(r[hF]) ? 0 : num(r[hF]);
    h.set(id, Number.isFinite(v) ? v : 0);
    const p = r[parentF];
    if (p !== null && p !== undefined && p !== '') {
      const k = String(p);
      push(kids, k, id);
    }
  }
  const known = new Set(ids);
  // Un padre que no tiene fila propia también es un nodo (altura 0 si no hay otra).
  for (const p of kids.keys()) if (!known.has(p)) { ids.push(p); known.add(p); h.set(p, h.get(p) || 0); }
  const levels = ![...h.values()].some((v) => v > 0);
  let built = 0;
  const childOf = new Set([...kids.values()].flat());
  const roots = ids.filter((id) => !childOf.has(id));
  const build = (root) => {
    // Primero los ids de arriba abajo; después se arma cada nodo con sus hijos ya listos.
    const seen = new Set(), stack = [root], made = new Map();
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) throw new Error(T(locale, `El árbol tiene un ciclo en "${id}".`, `The tree has a cycle at "${id}".`));
      seen.add(id); built++;
      for (const c of kids.get(id) || []) stack.push(c);
    }
    for (const id of [...seen].reverse()) made.set(id, join(id, (kids.get(id) || []).map((c) => made.get(c))));
    return made.get(root);
  };
  const join = (id, sub) => {
    if (!sub.length) return { leaf: id, h: 0 };
    // Un solo hijo: el nodo no agrupa nada, pasa directo al hijo.
    if (sub.length === 1) return sub[0];
    const top = levels ? 1 + sub.reduce((m, x) => Math.max(m, x.h), 0) : h.get(id);
    let node = sub[0];
    for (const r of sub.slice(1)) node = { left: node, right: r, h: Math.max(top, node.h, r.h) };
    node.id = id; // el nodo de la fila (los eslabones intermedios de un codo múltiple no lo llevan)
    return node;
  };
  if (!roots.length) throw new Error(T(locale, 'El árbol no tiene raíz: cada nodo tiene un padre (hay un ciclo).', 'The tree has no root: every node has a parent (there is a cycle).'));
  const tops = roots.map((id) => build(id));
  const top = tops.reduce((m, x) => Math.max(m, x.h), 0) + (levels ? 1 : 0);
  let tree = tops[0];
  for (const r of tops.slice(1)) tree = { left: tree, right: r, h: Math.max(top, tree.h, r.h) };
  // Un ciclo aparte de las raíces no se alcanza: sin este aviso, sus nodos desaparecían.
  if (built < known.size) throw new Error(T(locale, `${known.size - built} nodos no llegan a ninguna raíz (hay un ciclo).`, `${known.size - built} nodes reach no root (there is a cycle).`));
  if (levels) tree.levels = true;
  return tree;
}
