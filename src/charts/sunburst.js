// Sunburst: la misma jerarquía que el treemap, en anillos concéntricos. El
// anillo interior es el primer nivel (color por categoría); los exteriores
// heredan el color. Total al centro. Con `layout: "icicle"`, los mismos
// niveles en columnas de izquierda a derecha: el largo es comparable y los
// nombres van derechos.
import { sum } from '../stats.js';
import { el, g, text, tip, arcPath, circlePath, json, r2 } from '../svg.js';
import { measure, truncate } from '../text.js';
import { makeFormat } from '../format.js';
import { textOn } from '../theme.js';
import { highlightSet } from '../data.js';
import { createFrame, legendAsked } from '../frame.js';
import { ctx } from '../context.js';
import { buildHierarchy, focusNode, assignColors, shareFmt, breadcrumb, height, familyLegend, skippedNote, skippedText, SEP } from '../hierarchy.js';
import { esEn as T, isEn, say } from '../i18n.js';
import { fieldName } from '../meta.js';
import { tileLabel } from './treemap.js';

/** El canal entre hermanas: una marca de 1 px no lleva (muchas finas se veían pálidas, como otro tono). */
const slit = (px, sep) => Math.max(0, Math.min(sep, (px - 1) * 0.3));
const MIN_PX = 1; // una marca más fina no se ve: las hermanas así van juntas en una sola

/**
 * Marcas de los niveles bajo `focus`: { n, a, b, d } con a y b como fracción
 * del total. `len(d)`: px que mide el nivel d de punta a punta. Los hermanos
 * que no llegan a MIN_PX se dibujan como uno («37 más»), sin bajar a sus hijos.
 */
function partition(focus, levels, len, en) {
  const out = [];
  (function layout(n, a0, a1, d) {
    if (d >= levels) return;
    const min = MIN_PX / len(d), k = (a1 - a0) / (n.value || 1);
    let a = a0;
    for (let i = 0; i < n.children.length; i++) {
      const c = n.children[i], b = a + c.value * k;
      if (b - a < min && i < n.children.length - 1) { // ordenados de mayor a menor: el resto también es ínfimo
        const tail = n.children.slice(i), value = tail.reduce((s, x) => s + x.value, 0), end = a + value * k;
        const name = `${tail.length} ${en ? 'more' : 'más'}`;
        if (end - a >= min) out.push({ n: { name, path: [...n.path, name], value, children: [], parent: n, color: c.color, like: tail }, a, b: end, d });
        return;
      }
      if (b - a >= min) out.push({ n: c, a, b, d });
      layout(c, a, b, d + 1);
      a = b;
    }
  })(focus, 0, 1, 0);
  return out;
}

/** Radios de los anillos: el del hueco y el borde de cada nivel; el exterior, más delgado cuando hay muchos. */
function ringsOf(area, spec, levels) {
  const R = Math.max(40, Math.min(area.w, area.h) / 2 - 2), r0 = R * (spec.hole ?? 0.3);
  const weights = Array.from({ length: levels }, (_, i) => (levels >= 3 && i === levels - 1 ? 0.62 : 1));
  const wsum = sum(weights), radii = [r0];
  weights.forEach((w) => radii.push(radii[radii.length - 1] + ((R - r0) * w) / wsum));
  return radii;
}

/** ¿Caben enteros los nombres de todo el primer anillo? Entonces la leyenda sobra. */
function ringNamed(focus, area, spec, levels) {
  const [r0, r1] = ringsOf(area, spec, levels);
  let a = 0;
  return focus.children.every((c) => {
    const f = c.value / (focus.value || 1), mid = (a + f / 2 - 0.25) * 2 * Math.PI;
    a += f;
    return !!arcLabel(c.name, mid, f * Math.PI, r0, r1, false);
  });
}

export function sunburst(spec, theme) {
  const locale = spec.locale || 'es';
  const en = isEn(locale);
  const { root, fields, valueField, skipped } = buildHierarchy(spec);
  const focus = focusNode(root, spec.focus);
  const levels = Math.max(1, height(focus));
  assignColors(root, theme, spec); // colores estables al navegar
  const vals = [];
  (function walk(n) { vals.push(n.value); n.children.forEach(walk); })(root);
  const fmt = makeFormat(spec.format, locale, vals);
  const share = shareFmt(locale);
  const hl = highlightSet(spec);
  const dim = (n) => !!hl && (n.like || [n]).every((m) => !m.path.some((p) => hl.has(p)));
  const legend = root.children.length > 1 ? familyLegend(root, theme, spec, { dim, active: focus.path[0] }) : [];
  const icicle = spec.layout === 'icicle';

  const frame = createFrame(spec, theme, icicle ? { plot: 440 } : { height: (spec.width || 720) < 560 ? Math.round(spec.width) : Math.min(560, Math.max(460, (spec.width || 720) * 0.7)) });
  let area = frame.layout([]);
  // En el icicle la primera columna ya nombra a cada familia sobre su color: la
  // leyenda va sólo si alguna caja es muy baja para su nombre, o si se pide.
  const named = icicle && (focus.path.length > 0 || focus.children.every((c) => (c.value / focus.value) * area.h - 2 >= 11 * ctx.textScale));
  const ringed = !icicle && ringNamed(focus, area, spec, levels);
  if (!(named || ringed) || legendAsked(spec) || spec.legend === true) area = frame.layout(legend);
  const body = [];
  const bc = breadcrumb(focus, area.x, area.y, area.w, theme, locale);
  if (bc.h) { body.push(bc.svg); area = { ...area, y: area.y + bc.h, h: area.h - bc.h }; }
  const note = skippedNote(skipped, area, theme, locale);
  body.push(note.svg);
  area = note.area;

  const total = focus.value, grand = root.value;
  const sep = Math.min(theme.marks?.gap ?? 2, 1.75);
  const fillOf = (n) => (dim(n) ? theme.dim : n.color);
  const tipOf = (n) => {
    const parent = n.parent && n.parent.depth > 0 ? n.parent : null;
    return tip(n.path.join(SEP), `${fmt(n.value)} · ${share(n.value, grand)} ${T(locale, 'del total', 'of total')}`, parent ? `${share(n.value, parent.value)} ${en ? 'of' : 'de'} ${parent.name}` : '');
  };
  const drillOf = (n) => (n.children.length ? json(n.path) : undefined);
  // El total (o el nodo en foco): clic ahí sube un nivel.
  const big = spec.centerValue ?? fmt(total);
  const small = spec.centerLabel ?? (focus.path.length ? focus.name : 'Total');
  const up = focus.path.length ? json(focus.path.slice(0, -1)) : undefined;
  const center = (kids) => g({ class: 'pa-center', 'data-drill': up, style: up ? 'cursor:pointer' : undefined }, kids);
  const done = () => {
    const top3 = focus.children.slice(0, 3).map((c) => `${c.name} ${share(c.value, total)}`).join(', ');
    const what = fieldName(null, valueField, locale) || T(locale, 'número de filas', 'number of rows');
    const desc = say(locale, ['{0} de {1} en {2 nivel|niveles}, total {3}. Mayores grupos: {4}.', '{0} of {1} in {2 level|levels}, total {3}. Largest groups: {4}.', '{0} de {1} em {2 nível|níveis}, total {3}. Maiores grupos: {4}.', '{0} : {1}, {2 niveau|niveaux}, total {3}. Plus grands groupes : {4}.', '{0}: {1}, {2 Ebene|Ebenen}, Summe {3}. Größte Gruppen: {4}.'],
      icicle ? 'Icicle' : 'Sunburst', what, fields.length, fmt(total), top3);
    return frame.finish(body, { desc: `${desc} ${skippedText(skipped, locale)}`.trim(), type: 'sunburst' });
  };

  if (icicle) {
    drawIcicle({ body, area, theme, levels, marks: partition(focus, levels, () => area.h, en), total, share, fmt, fillOf, tipOf, drillOf, big, small, center, sep });
    return done();
  }

  const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
  const radii = ringsOf(area, spec, levels), r0 = radii[0];

  const marks = partition(focus, levels, (d) => 2 * Math.PI * radii[d + 1], en);
  const labels = [];
  // Entre familias, un canal de fondo de ancho parejo en todos los anillos.
  const canal = focus.children.length > 1 ? 5 : 0;
  const famOf = new Map(marks.filter((m) => m.d === 0).map(({ n, a, b }) => [n.path[focus.depth], [a, b]]));
  for (const { n, a, b, d } of marks) {
    const ri = radii[d], ro = radii[d + 1];
    const [fa, fb] = famOf.get(n.path[focus.depth]) ?? [0, 1];
    const cede = Math.min(canal / 2 / ((ri + ro) / 2), (b - a) * Math.PI * 0.5);
    const c0 = a - fa < 1e-9 && fb - fa < 1 - 1e-6 ? cede : 0, c1 = fb - b < 1e-9 && fb - fa < 1 - 1e-6 ? cede : 0;
    const a0 = (a - 0.25) * 2 * Math.PI + c0, a1 = (b - 0.25) * 2 * Math.PI - c1;
    const fill = fillOf(n);
    const full = b - a > 1 - 1e-6; // un solo hijo: el anillo entero, sin costura
    body.push(el('path', {
      class: 'pa-m', d: full ? circlePath(cx, cy, ro) + circlePath(cx, cy, ri) : arcPath(cx, cy, ri, ro, a0, a1), fillRule: full ? 'evenodd' : undefined, fill,
      // El borde separa sin borrar los arcos muy finos.
      stroke: theme.surface, strokeWidth: r2(slit((a1 - a0) * ro, sep)), strokeLinejoin: 'round',
      'data-tip': tipOf(n), 'data-drill': drillOf(n),
    }));
    const lab = arcLabel(n.name, (a0 + a1) / 2, (a1 - a0) / 2, ri, ro, d === 0);
    if (!lab) continue;
    const { lines, size, r, rot } = lab, lh = size * ctx.textScale * 1.15, mid = (a0 + a1) / 2;
    const at = `translate(${r2(cx + r * Math.cos(mid))},${r2(cy + r * Math.sin(mid))}) rotate(${r2(rot)})`;
    lines.forEach((l, i) => labels.push(text(0, 0, l, { transform: at, textAnchor: 'middle', dy: r2(size * ctx.textScale * 0.35 + (i - (lines.length - 1) / 2) * lh), fill: textOn(fill, theme), fontSize: size, fontWeight: 600, pointerEvents: 'none' })));
  }
  body.push(g({ class: 'pa-labels' }, labels));

  let bigSize = Math.min(30, r0 * 0.46);
  while (bigSize > 12 && measure(big, bigSize, 600) > r0 * 1.7) bigSize -= 1;
  body.push(center([
    el('circle', { cx, cy, r: Math.max(0, r0 - 2), fill: theme.surface }),
    text(cx, cy + bigSize * 0.3, big, { fill: theme.ink, fontSize: bigSize, fontWeight: 600, textAnchor: 'middle' }),
    measure(small, 11.5) <= r0 * 1.7 ? text(cx, cy + bigSize * 0.3 + 16, small, { fill: theme.lede, fontSize: 11.5, textAnchor: 'middle' }) : '',
  ]));
  return done();
}

/**
 * El nombre dentro de un arco (`mid` ± `half` rad, entre los radios r0 y r1):
 * a lo largo del arco o del radio, en una línea y si no en dos. Con `cut` (el
 * primer nivel), al final recortado con «…» antes que nada. Devuelve
 * { lines, size, r, rot } (r = radio del centro del texto) o null.
 */
function arcLabel(name, mid, half, r0, r1, cut) {
  const X = ctx.textScale, deg = (mid * 180) / Math.PI;
  const tan = half < Math.PI / 2 - 1e-6 ? Math.tan(half) : Infinity;
  const chord = 2 * r0 * Math.sin(Math.min(half, Math.PI / 2));
  // Texto recto sobre un arco: su borde interior no cruza r0 ni los lados, y sus puntas no salen por r1.
  const along = (w, h) => {
    const lo = Math.max(r0 + 2, (w / 2 + 4) / tan), hi = Math.sqrt(Math.max(0, (r1 - 2) ** 2 - (w / 2 + 3) ** 2)) - h;
    return hi >= lo ? { r: (lo + hi) / 2 + h / 2, rot: Math.sin(mid) > 0 ? deg - 90 : deg + 90 } : null;
  };
  const across = (w, h) => (w + 10 <= r1 - r0 && chord >= h + 3 ? { r: (r0 + r1) / 2, rot: Math.cos(mid) < 0 ? deg + 180 : deg } : null);
  const fit = (lines, size) => {
    const w = Math.max(...lines.map((l) => measure(l, size, 600))), h = size * X * (1 + (lines.length - 1) * 1.15);
    const at = along(w, h) || across(w, h);
    return at && { lines, size, ...at };
  };
  if ((r1 - r0) < 10 * X || 2 * r1 * Math.sin(Math.min(half, Math.PI / 2)) < 10 * X) return null;
  // La letra mide lo que su arco, de 20 a 10.
  const sizes = [];
  for (let s = Math.max(12, Math.min(20, Math.sqrt((r1 - r0) * Math.min(half, Math.PI / 2) * (r0 + r1)) / 7)); s > 10; s -= 1) sizes.push(s);
  sizes.push(10);
  for (const size of sizes) { const f = fit([name], size); if (f) return f; }
  const words = name.split(/\s+/);
  if (words.length > 1) for (const size of sizes) {
    // El corte que deja las dos líneas más parejas.
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(...lines.map((l) => measure(l, size, 600)));
      if (!best || w < best.w) best = { lines, w };
    }
    const f = fit(best.lines, size);
    if (f) return f;
  }
  if (cut) for (let w = measure(name, 10, 600) - 4; w > 34 * X; w -= 4) {
    const short = truncate(name, w, 10, 600);
    if (short.length < 5) break;
    const f = fit([short], 10);
    if (f) return f;
  }
  return null;
}

/** Icicle horizontal: una columna por nivel, el alto de cada caja es su valor. */
function drawIcicle({ body, area, theme, levels, marks, total, share, fmt, fillOf, tipOf, drillOf, big, small, center, sep }) {
  const X = ctx.textScale;
  // La raíz, una columna angosta con el total; en un teléfono el ancho es para los niveles.
  const rootW = area.w >= 520 ? Math.min(area.w * 0.2, Math.max(72, measure(big, 20, 600) + 20, Math.min(120, measure(small, 11.5) + 20))) : 0;
  const x0 = area.x + rootW, cw = (area.w - rootW) / levels;
  const rx = Math.min(theme.marks?.barRadius ?? 4, 3);
  if (rootW) {
    const cy = area.y + area.h / 2;
    let size = 20;
    while (size > 12 && measure(big, size, 600) > rootW - 14) size -= 1;
    body.push(center([
      el('rect', { x: area.x, y: area.y, width: rootW - sep, height: area.h, rx, fill: theme.tint }),
      text(area.x + (rootW - sep) / 2, cy, big, { fill: theme.ink, fontSize: size, fontWeight: 600, textAnchor: 'middle' }),
      text(area.x + (rootW - sep) / 2, cy + 17 * X, truncate(small, rootW - 14, 11.5), { fill: theme.lede, fontSize: 11.5, textAnchor: 'middle' }),
    ]));
  }
  // Dónde termina cada familia: ahí el canal es más ancho, en todas las columnas.
  const ends = new Map(marks.filter((m) => m.d === 0).map(({ n, b }) => [n.path[n.path.length - 1], b]));
  for (const { n, a, b, d } of marks) {
    const x = x0 + d * cw, full = (b - a) * area.h, y = area.y + a * area.h;
    const last = b < 1 - 1e-9 && Math.abs(b - ends.get(n.path[n.path.length - 1 - d])) < 1e-9;
    const h = full - slit(full, sep + (last ? 4 : 0)), w = cw - (d < levels - 1 ? sep : 0);
    // Toda la familia va en su color, sin matices: se lee como un solo bloque.
    const fill = fillOf(n), ink = textOn(fill, theme);
    const sub = share(n.value, total);
    const kids = [el('rect', { x: r2(x), y: r2(y), width: r2(w), height: r2(h), rx: r2(Math.min(rx, h / 4)), fill })];
    // Nombre y cifra en dos líneas sólo si salen a buen tamaño: una caja mayor no lleva letra más chica que sus vecinas.
    if (h >= 44 * X && (Math.sqrt(w * h) >= 106 || measure(n.name, 12.5, 600) > w - 14)) kids.push(...tileLabel(n.name, [`${sub} · ${fmt(n.value)}`, sub], x, y, w, h, ink, null, d + 2, false, true));
    else if (h >= 11 * X) {
      // Una caja baja: nombre y participación en una sola línea, al medio.
      const size = Math.min(12.5, Math.max(9.5, h / X - 4)), room = w - 14;
      const name = truncate(n.name, room, size, 600), nw = measure(name, size, 600), by = y + h / 2 + size * X * 0.35;
      if (name === n.name || name.length >= 5) kids.push(text(x + 7, by, name, { fill: ink, fontSize: size, fontWeight: 600 }));
      if (name === n.name && nw + 7 + measure(sub, size) <= room) kids.push(text(x + 7 + nw + 7, by, sub, { fill: ink, fontSize: size }));
    }
    body.push(g({ class: 'pa-m', 'data-tip': tipOf(n), 'data-drill': drillOf(n) }, kids));
  }
}
