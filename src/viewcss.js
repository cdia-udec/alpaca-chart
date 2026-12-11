// Vistas (`views`) que cambian sólo con CSS: lo que comparten el mapa y la
// pirámide. Cada vista dibuja sus marcas en un grupo `.pv<i>`; un <style>
// dentro del SVG muestra la que diga `data-view` en la raíz o, con
// `viewSelector`, la que diga un ancestro (un radio :checked). Sin código de
// la biblioteca en el navegador; `alpaca-chart/views` (currentView, activeTip)
// lee estas mismas reglas.
import { PlotError } from './data.js';
import { esEn as T } from './i18n.js';

/** Un id de vista va en `data-view` y en `data-vtip-<id>`. */
export const VIEW_ID = /^[a-z0-9][a-z0-9_-]*$/;

/**
 * `viewSelector`: el selector CSS de un ancestro bajo el que se ve cada vista.
 * Un texto con {id} ("#mapa:has(input[value={id}]:checked)") o, desde JS, una
 * función (id, i) => selector. Devuelve null si no viene.
 */
export function viewSelectorOf(spec, locale = 'es') {
  const v = spec.viewSelector;
  if (v === undefined || v === null || v === false) return null;
  const bad = (msg) => new PlotError(T(locale, `\`viewSelector\` ${msg[0]}`, `\`viewSelector\` ${msg[1]}`), 'viewSelector: "#mapa:has(input[value={id}]:checked)"');
  if (typeof v === 'string' && !v.includes('{id}')) throw bad(['necesita {id}: si no, todas las vistas tendrían el mismo selector.', 'needs {id}: otherwise every view would get the same selector.']);
  if (typeof v !== 'string' && typeof v !== 'function') throw bad(['es un texto con {id} o una función (id) => selector.', 'is a string with {id} or a function (id) => selector.']);
  return (id, i) => {
    const s = String(typeof v === 'function' ? v(id, i) : v.split('{id}').join(id)).trim();
    // Va dentro del <style> del SVG: sin llaves, punto y coma, comentarios, "<" ni "&".
    if (!s || /[<&{};]|\/\*/.test(s)) throw bad([`no sirve como selector: "${s}".`, `is not a usable selector: "${s}".`]);
    // Una lista ("a, b") se agrupa para que " .clase" se aplique a cada parte.
    return /,/.test(s) ? `:is(${s})` : s;
  };
}

/**
 * Las reglas que muestran una vista y esconden las demás. `scope` es una clase
 * propia del SVG (dos gráficos con vistas en la misma página no se pisan).
 * La forma de las reglas es la que lee `currentView` (views-client.js).
 */
export function viewCSS(scope, ids, sel, rules = []) {
  // `rules[i]`: [clase, declaraciones] que rigen sólo en la vista i (i ≥ 1), p. ej. los colores de un mapa.
  const extra = (i, a) => [...(rules[i] || [])].map(([k, decl]) => `${a} .${k}{${decl}}`).join('');
  if (!sel) return ids.map((id, i) => `.${scope}:not([data-view="${id}"]) .pv${i}{display:none}`).join('')
    + ids.slice(1).map((id, j) => extra(j + 1, `.${scope}[data-view="${id}"]`)).join('');
  return ids.slice(1).map((_, j) => `.${scope} .pv${j + 1}`).join(',') + '{display:none}'
    + ids.slice(1).map((id, j) => { const a = `${sel(id, j + 1)} .${scope}`; return `${a} .pv0{display:none}${a} .pv${j + 1}{display:inline}` + extra(j + 1, a); }).join('');
}

/** Valida `views` (ids únicos y aptos para un atributo; nada de lo que es del marco). */
export function checkViews(vs, fixed, locale, example, why = ['las vistas comparten el marco', 'views share the frame']) {
  if (!Array.isArray(vs) || !vs.length) throw new PlotError(T(locale, '`views` debe ser una lista de vistas.', '`views` must be a list of views.'), example);
  const seen = new Set();
  return vs.map((v, i) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new PlotError(T(locale, `views[${i}] debe ser un objeto.`, `views[${i}] must be an object.`), example);
    const id = v.id === undefined || v.id === null ? String(i) : String(v.id);
    if (!VIEW_ID.test(id)) throw new PlotError(T(locale, `views[${i}].id "${id}" no sirve en un atributo: usa minúsculas, dígitos, "-" o "_".`, `views[${i}].id "${id}" cannot go in an attribute: use lowercase letters, digits, "-" or "_".`), 'id: "c1895"');
    if (seen.has(id)) throw new PlotError(T(locale, `Dos vistas se llaman "${id}".`, `Two views are called "${id}".`), T(locale, 'Cada vista necesita un `id` distinto.', 'Each view needs its own `id`.'));
    seen.add(id);
    for (const k of fixed) if (k in v) throw new PlotError(T(locale, `views[${i}] no puede cambiar \`${k}\`: ${why[0]}.`, `views[${i}] cannot change \`${k}\`: ${why[1]}.`), T(locale, 'Muévelo al spec.', 'Move it to the spec.'));
    const { id: _id, label, ...patch } = v;
    return { id, label: label === undefined || label === null ? null : String(label), patch };
  });
}
