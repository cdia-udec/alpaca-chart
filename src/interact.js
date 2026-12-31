// Capa de interacción para el navegador: tooltip por marca, crosshair en
// líneas, leyenda conectada y, en mapas, contorno al pasar, zoom con clic,
// Ctrl/⌘ + rueda, pellizco y arrastre, con botones +/−/restablecer.
// Autocontenida (sin imports) para poder incrustarla en HTML.


/**
 * Suelta los oyentes que un gráfico dejó fuera de su SVG (en su contenedor o
 * en `document`). Con `renew`, devuelve un AbortController nuevo para los
 * que se agreguen ahora.
 */
export function releaseChart(root, renew = false) {
  if (!root) return null;
  if (root.__paAbort) root.__paAbort.abort();
  root.__paAbort = renew ? new AbortController() : null;
  return root.__paAbort;
}

/**
 * Un elemento del SVG que hace de botón: Tab llega a él y responden el clic,
 * Enter y Espacio. `role` null deja el suyo (un encabezado de columna).
 */
export function asButton(n, go, role = 'button') {
  n.setAttribute('tabindex', '0');
  if (role) n.setAttribute('role', role);
  n.addEventListener('click', go);
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
}

export function attach(root) {
  if (!root || root.__pa) return;
  root.__pa = true;
  const svg = root.querySelector('svg.pa-chart');
  if (!svg) return;
  // El <title> de la raíz (src/meta.js) es para quien lee el SVG como texto; con
  // el tooltip propio, el nativo del navegador saldría encima. El nombre sigue en aria-label.
  for (const t of svg.querySelectorAll(':scope > title')) t.remove();
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  const dark = svg.getAttribute('data-pa-mode') === 'dark';
  const tipEl = document.createElement('div');
  tipEl.setAttribute('role', 'tooltip');
  tipEl.className = 'pa-tip';
  tipEl.id = 'pa-tip-' + Math.random().toString(36).slice(2, 8);
  // Los colores del tema que dejó el marco en la raíz: fondo, tinta, texto suave y tinte.
  const ui = (svg.getAttribute('data-pa-ui') || '').split('|').map((c) => (/^[#\w\s(),.%-]+$/.test(c) ? c : ''));
  const surface = ui[0] || 'Canvas', ink = ui[1] || 'CanvasText', muted = ui[2] || ink;
  const veil = (c, k) => `color-mix(in srgb,${c} ${k}%,transparent)`;
  // Tooltip como tarjeta: fondo del tema (o `theme.tooltip`), con un cordón del color de la marca arriba.
  const custom = (svg.getAttribute('data-pa-tip') || '').split(',');
  const tipBg = custom[0] || (dark ? ui[3] || surface : '#FFFFFF');
  const tipInk = custom[1] || ink;
  tipEl.style.cssText = [
    'position:absolute', 'pointer-events:none', 'z-index:10', 'opacity:0', 'transition:opacity .12s',
    'padding:9px 12px 10px', 'border-radius:4px', 'font:12.5px/1.45 ' + (svg.getAttribute('font-family') || 'system-ui'),
    // Holgado: un ancho mínimo cómodo (que la cifra no quede pegada a su nombre) y más tope.
    'width:max-content', 'min-width:min(136px,calc(100% - 8px))', 'max-width:min(340px,max(240px,calc(100% - 8px)))', 'box-sizing:border-box', 'overflow:hidden', 'overflow-wrap:anywhere', 'font-variant-numeric:tabular-nums',
    `background:${tipBg};color:${tipInk}`,
    'border:1px solid ' + veil(ink, dark ? 14 : 10),
    'box-shadow:0 8px 28px ' + (dark ? 'rgba(0,0,0,.45)' : veil(ink, 16)),
  ].join(';');
  root.appendChild(tipEl);
  const NS = 'http://www.w3.org/2000/svg';
  const overlay = document.createElementNS(NS, 'g');
  overlay.setAttribute('pointer-events', 'none');
  svg.appendChild(overlay);
  // El navegador rodea con un recuadro todo SVG enfocado, también con un clic:
  // el foco solo se marca al usar el teclado. En papel no van el tooltip, los
  // botones ni el atenuado que dejó el puntero (el de una clave fija, sí).
  // Pasar por encima señala (el resto baja un poco); elegir en la leyenda separa.
  const sheet = document.createElementNS(NS, 'style');
  sheet.textContent = '.pa-chart:focus:not(:focus-visible),.pa-chart :focus:not(:focus-visible){outline:none}.pa-hover .pa-m{opacity:.62}.pa-hover .pa-net .pa-m{opacity:.2}.pa-hover .pa-m.pa-on,.pa-hover .pa-net .pa-m.pa-on{opacity:1}@media print{.pa-tip,.pa-zoomctl{display:none!important}.pa-focus:not(.pa-pin) .pa-m{opacity:1!important}}';
  svg.appendChild(sheet);
  let on = null;
  let pinned = null;
  // Lo que el puntero tiene encima: la marca con su tooltip (`cur`) y, en
  // crosshair y capas densas, el punto realzado (`overKey`) con su texto y la
  // serie más cercana al puntero (`overNear`).
  let cur = null, overKey = null, overNear = null, overHtml = '';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Colores que llegan desde atributos de datos: solo hex o rgb() (nada que rompa el HTML).
  const col = (c) => (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(String(c || '').trim()) ? String(c).trim() : '#888888');
  // Posición: junto a la marca (no al cursor), nunca sobre el título ni la
  // bajada, y dentro del gráfico. Prueba arriba, derecha, izquierda y abajo
  // (en barras horizontales, derecha primero) y conserva el lado anterior
  // mientras siga sirviendo, para que no salte.
  let lastSide = null;
  // El mismo contenido (el puntero sigue sobre la misma marca) no se vuelve a
  // escribir ni a medir: cada movimiento solo recalcula la posición.
  let tipHtml = null, tipSize = null;
  const headerBottom = (r) => {
    const t = +svg.getAttribute('data-pa-top');
    const m = svg.getScreenCTM && svg.getScreenCTM();
    return t && m ? t * m.d + m.f - r.top : 0;
  };
  // Lo que se ve de la página alrededor del gráfico, en sus coordenadas.
  const visibleBox = (r) => {
    const de = document.documentElement;
    let l = 0, t = 0, R = de?.clientWidth ?? Infinity, B = de?.clientHeight ?? Infinity;
    for (let n = root; n && n !== document.body && n !== de; n = n.parentElement) {
      if (getComputedStyle(n).overflow === 'visible') continue;
      const b = n.getBoundingClientRect();
      l = Math.max(l, b.left); t = Math.max(t, b.top); R = Math.min(R, b.right); B = Math.min(B, b.bottom);
    }
    return [l - r.left, t - r.top, R - r.left, B - r.top];
  };
  const show = (html, ev, anchor, order) => {
    if (html !== tipHtml) { tipEl.innerHTML = tipHtml = html; tipSize = null; }
    tipEl.style.opacity = '1';
    listen(true);
    const r = root.getBoundingClientRect();
    const [w, h] = tipSize || (tipSize = [tipEl.offsetWidth, tipEl.offsetHeight]);
    const G = 10, M = 4;
    const cx = ev.clientX - r.left, cy = ev.clientY - r.top;
    let a = null;
    if (anchor && anchor.l !== undefined) a = anchor;
    else if (anchor && anchor.getBoundingClientRect) {
      const b = anchor.getBoundingClientRect(), sb = svg.getBoundingClientRect();
      // Marcas grandes (celdas de treemap, regiones, sectores): mejor el puntero.
      if (b.width > 0 && b.width * b.height < 0.2 * sb.width * sb.height) a = { l: b.left - r.left, r: b.right - r.left, t: b.top - r.top, b: b.bottom - r.top };
    }
    if (!a) a = { l: cx - 8, r: cx + 8, t: cy - 8, b: cy + 8 };
    const head = headerBottom(r), minY = Math.min(Math.max(M, head + M), Math.max(M, r.height - h - M));
    const maxY = Math.max(minY, r.height - h - M), maxX = Math.max(M, r.width - w - M);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    // Una marca ancha (una barra horizontal): el tooltip no se sale por su izquierda, donde está su nombre.
    const wide = a.r - a.l > a.b - a.t && a.r - a.l > 40;
    const hx = Math.max(clamp(cx, a.l, a.r) - w / 2, wide ? a.l : -Infinity), vy = clamp(cy, a.t, a.b) - h / 2;
    // El primer lado que cabe entre (x0, y0) y (x1, y1).
    const fit = (sides, x0, y0, x1, y1) => {
      const C = {
        top: [clamp(hx, x0, x1), a.t - G - h],
        bottom: [clamp(hx, x0, x1), a.b + G],
        right: [a.r + G, clamp(vy, y0, y1)],
        left: [a.l - G - w, clamp(vy, y0, y1)],
      };
      const sd = x1 >= x0 && y1 >= y0 && sides.find((s) => s && C[s][0] >= x0 - 0.5 && C[s][0] <= x1 + 0.5 && C[s][1] >= y0 - 0.5 && C[s][1] <= y1 + 0.5);
      return sd ? [sd, ...C[sd]] : null;
    };
    const sides = order || (wide ? ['right', 'top', 'bottom', 'left'] : ['top', 'right', 'left', 'bottom']);
    const [vl, vt, vR, vB] = visibleBox(r);
    let pick = fit([lastSide, ...sides], Math.max(M, vl + M), Math.max(minY, vt + M), Math.min(r.width, vR) - w - M, Math.min(r.height, vB) - h - M);
    if (!pick) {
      // Un gráfico chico (minilínea, riel, barras en una fila): el tooltip sale
      // de su cuadro, sin tapar la marca, hasta donde llega la página visible.
      const [l, t, R, B] = [vl, vt, vR, vB];
      pick = fit(['bottom'], l + M, t + M, R - w - M, B - h - M) || fit(['top', 'right', 'left'], l + M, Math.max(t, head) + M, R - w - M, B - h - M);
    }
    let x, y;
    if (pick) [lastSide, x, y] = pick;
    else { x = clamp(cx + 14, M, maxX); y = clamp(cy + 14, minY, maxY); lastSide = null; }
    tipEl.style.left = x + 'px';
    tipEl.style.top = y + 'px';
  };
  const type = svg.getAttribute('data-pa-type') || '';
  // Un mapa dentro de una grilla (facet, subplots) lleva contorno al pasar, sin zoom.
  const mapAt = (n) => /^(choropleth|symbolmap|pointmap)$/.test((frameOf(n).getAttribute && frameOf(n).getAttribute('data-pa-type')) || type);
  const isMap = type === 'choropleth' || type === 'symbolmap' || type === 'pointmap';
  const zoomG = isMap ? svg.querySelector('.pa-zoom') : null;
  const mapOverlay = document.createElementNS(NS, 'g');
  mapOverlay.setAttribute('pointer-events', 'none');
  if (zoomG) zoomG.appendChild(mapOverlay);
  // Red: al pasar sobre un nodo se encienden sus vecinos y sus aristas ; el
  // resto se apaga.
  let extraOn = [];
  // Una clave fija de la leyenda deja encendidas sus marcas: pasar sobre una no la apaga.
  let kept = new Set();
  const off = (n) => { if (n && !kept.has(n)) n.classList.remove('pa-on'); };
  const adjacency = (node) => {
    extraOn.forEach(off);
    extraOn = [];
    const id = node && node.getAttribute && node.getAttribute('data-node');
    const net = id !== null && id !== undefined && node.closest && node.closest('.pa-net');
    if (!net) return;
    const near = new Set([id]);
    for (const e of net.querySelectorAll('.pa-links [data-s]')) {
      const a = e.getAttribute('data-s'), b = e.getAttribute('data-to');
      if (a === id || b === id) { near.add(a); near.add(b); e.classList.add('pa-on'); extraOn.push(e); }
    }
    for (const c of net.querySelectorAll('.pa-nodes [data-node]')) if (near.has(c.getAttribute('data-node')) && c !== node) { c.classList.add('pa-on'); extraOn.push(c); }
  };
  // El atenuado es del panel de la marca, no de toda la grilla.
  let dimmed = null;
  const dim = (n) => {
    const f = n ? frameOf(n) : null;
    if (dimmed && dimmed !== f && !(pinned && frameOf(pinned) === dimmed)) { dimmed.classList.remove('pa-focus'); dimmed.classList.remove('pa-hover'); }
    dimmed = f;
    if (f) { f.classList.add('pa-focus'); if (!pinned) f.classList.add('pa-hover'); }
  };
  // Apaga la marca encendida (el tooltip y el realce de un punto, no).
  const unlight = () => {
    extraOn.forEach(off);
    extraOn = [];
    off(on);
    on = null; cur = null;
    mapOverlay.innerHTML = '';
    dim(null);
  };
  // Un clic en una marca deja fijo su tooltip (`held`), que entonces se puede
  // seleccionar y copiar; lo sueltan otro clic en la marca, uno afuera o Esc.
  let held = null, listening = false;
  const hold = (what) => {
    held = what;
    tipEl.style.pointerEvents = what ? 'auto' : 'none';
    tipEl.style.outline = what ? `1.5px solid ${tipInk}` : '';
    tipEl.classList.toggle('pa-tip-held', !!what);
  };
  const onEsc = (ev) => { if (ev.key === 'Escape') { hold(null); hide(); } };
  const onOutside = (ev) => { if (held && !root.contains(ev.target)) { hold(null); hide(); } };
  // Estos dos, en el documento sólo mientras hay un tooltip a la vista.
  const listen = (yes) => {
    if (yes === listening || !document.addEventListener) return;
    listening = yes;
    const how = yes ? 'addEventListener' : 'removeEventListener';
    document[how]('keydown', onEsc);
    document[how]('pointerdown', onOutside, true);
  };
  const hide = () => {
    if (held) hold(null);
    listen(false);
    pointAt(null);
    tipEl.style.opacity = '0';
    tipSize = null; overKey = null;
    overlay.innerHTML = '';
    unlight();
  };
  // Con `skins`, el atributo trae la piel por defecto y el style la variable
  // de la piel que rige: el cordón lleva el color que el lector ve.
  const skinned = (n, attr) => {
    const st = n && n.getAttribute ? n.getAttribute('style') || '' : '';
    const m = st.match(new RegExp('(?:^|;)\\s*' + attr + ':var\\((--pa-s\\d+)\\)'));
    if (!m || typeof getComputedStyle !== 'function') return null;
    return getComputedStyle(svg).getPropertyValue(m[1]).trim() || null;
  };
  const isLit = (c) => !!c && (/^#/.test(c) || /^rgba?\(/i.test(c));
  const markColor = (node) => {
    if (!node) return null;
    const dc = node.getAttribute && (node.getAttribute('data-color') || (node.querySelector('[data-color]') || { getAttribute: () => null }).getAttribute('data-color'));
    // Una región pintada por clase (`pf3`): su color es el 3.º de `data-fills` del grupo.
    const fc = node.closest && node.closest('.pa-fc');
    const pf = fc && /(?:^|\s)pf(\d+)(?:\s|$)/.exec(node.getAttribute('class') || '');
    if (pf) { try { const c = JSON.parse(fc.getAttribute('data-fills') || '[]')[+pf[1]]; if (isLit(c)) return c; } catch (e) {} if (typeof getComputedStyle === 'function') { const f = getComputedStyle(node).fill; if (isLit(f)) return f; } }
    // Un rótulo o una guía no dan el color de la marca.
    const cands = [node, ...node.querySelectorAll('[fill],[stroke]')].filter((n) => !/^(text|tspan|line)$/i.test(n.tagName || ''));
    if (dc && /^#/.test(dc)) {
      for (const n of cands) if (norm(n.getAttribute && n.getAttribute('fill')) === norm(dc)) return skinned(n, 'fill') || dc;
      return dc;
    }
    for (const n of cands) {
      const f = n.getAttribute && n.getAttribute('fill');
      if (isLit(f)) return skinned(n, 'fill') || f;
    }
    for (const n of cands) {
      const st = n.getAttribute && n.getAttribute('stroke');
      if (isLit(st) && norm(st) !== norm(surface)) return skinned(n, 'stroke') || st;
    }
    // Un punto de mapa (marcador, extremo de línea) lleva el color en su grupo o
    // en una clase: el que se ve es el calculado.
    if (node.closest && node.closest('.pa-markers,.pa-link-ends') && typeof getComputedStyle === 'function') {
      const f = getComputedStyle(node).fill;
      if (isLit(f)) return f;
    }
    // `leanDots`: el color va en el grupo de los puntos.
    const grp = node.closest && node.closest('.pa-dots');
    if (grp && isLit(grp.getAttribute('fill'))) return skinned(grp, 'fill') || grp.getAttribute('fill');
    return null;
  };
  // Las claves de la leyenda (nombre → color): una línea «Serie: valor» de un
  // tooltip cuyo nombre es una clave lleva su muestra de color y va en el
  // bloque de claves, al pie del tooltip.
  let keys = null;
  const keyColors = () => {
    if (keys) return keys;
    const m = (keys = new Map());
    for (const k of svg.querySelectorAll('.pa-key[data-color]')) {
      const c = k.getAttribute('data-color');
      const name = (k.getAttribute('data-value') || k.textContent || '').trim();
      if (name && /^(#[0-9a-f]{3,8}|rgba?\()/i.test(c || '')) m.set(name, c);
    }
    return m;
  };
  const sep = veil(tipInk, dark ? 14 : 10), soft = veil(tipInk, 74);
  const dot = (c) => `<span style="flex:none;width:8px;height:8px;border-radius:50%;background:${col(c)}"></span>`;
  // `near`: la serie más cercana al puntero (true), otra (false) o sin puntero (null).
  // `change`: el cambio desde el punto anterior, en una columna de `w` caracteres.
  const keyRow = (c, name, val, { near = null, change = null } = {}) => `<div style="display:flex;gap:8px;align-items:baseline${near === false ? `;color:${soft}` : ''}"><span style="flex:none;align-self:center;width:8px;height:8px;border-radius:50%;background:${col(c)}"></span><span style="flex:1${near ? ';font-weight:600' : ''}">${esc(name)}</span><b style="font-weight:${near === false ? 500 : 650};margin-left:16px${near ? ';font-size:15px;line-height:1.2' : ''}">${esc(val)}</b>${change === null ? '' : `<span style="min-width:${change.w}ch;text-align:right;font-size:11.5px;color:${soft}">${esc(change.t)}</span>`}</div>`;
  // El bloque de claves: al pie, con un filete que lo separa de lo de arriba.
  const keyBlock = (rows, after) => (rows.length ? `<div class="pa-tip-key" style="${after ? `margin-top:6px;padding-top:6px;border-top:1px solid ${sep};` : ''}display:grid;gap:2px">${rows.join('')}</div>` : '');
  // Las piezas del tooltip: el cordón del color de la marca, su nombre, el valor en grande y una nota.
  const cordHtml = (c) => (c ? `<div class="pa-tip-cord" style="height:4px;margin:-9px -12px 8px;background:${col(c)};box-shadow:0 1px 0 ${sep}"></div>` : '');
  /** «Chile › Biobío»: el camino, chico, sobre el nombre. */
  const nameHtml = (t) => {
    const at = t.lastIndexOf(' › ');
    return (at > 0 ? `<div style="font-size:11.5px;color:${soft}">${esc(t.slice(0, at))}</div>` : '') + `<div style="font-weight:600">${esc(at > 0 ? t.slice(at + 3) : t)}</div>`;
  };
  const valueHtml = (v) => `<div class="pa-tip-value" style="font-size:20px;line-height:1.2;font-weight:650;margin-top:2px">${esc(v)}</div>`;
  const noteHtml = (t) => `<div style="color:${soft}">${esc(t)}</div>`;
  const linesHtml = (txt, color) => {
    const keys = keyColors();
    const [name, ...rest] = String(txt).split('\n');
    // "Etiqueta: valor" → etiqueta a la izquierda y valor en negrita a la derecha.
    const pair = /^(.{1,40}?):\s+(.+)$/;
    const body = [], foot = [];
    let head = cordHtml(color) + (name ? nameHtml(name) : '');
    // De una distribución, el valor grande es la mediana.
    const med = rest.findIndex((l) => /^m[eé]dian[ae]?n?:\s/i.test(l));
    if (med >= 0) { const m = pair.exec(rest.splice(med, 1)[0]); head += valueHtml(m[2]) + noteHtml(m[1]); }
    rest.forEach((l, i) => {
      const m = pair.exec(l);
      // La primera línea sin etiqueta y con cifra es el valor; lo que sigue a « · », su nota.
      if (!m && i === 0 && med < 0 && /\d/.test(l) && !/^n\s?=/.test(l) && l.length < 60) {
        const [v, ...more] = l.split(' · ');
        head += valueHtml(v);
        if (more.length) body.push(noteHtml(more.join(' · ')));
        return;
      }
      if (m && rest.length === 1 && m[2].length < 16) {
        const c = keys.get(m[1].trim());
        head += valueHtml(m[2]) + `<div style="display:flex;gap:7px;align-items:center;color:${soft}">${c ? dot(c) : ''}<span>${esc(m[1])}</span></div>`;
        return;
      }
      if (m && keys.has(m[1].trim())) { foot.push(keyRow(keys.get(m[1].trim()), m[1], m[2])); return; }
      body.push(m
        ? `<div style="display:flex;gap:16px;justify-content:space-between"><span style="color:${soft}">${esc(m[1])}</span><b style="font-weight:600">${esc(m[2])}</b></div>`
        : noteHtml(l));
    });
    return head + (body.length ? `<div style="margin-top:3px">${body.join('')}</div>` : '') + keyBlock(foot, body.length > 0);
  };

  // Paneles (`facet`): cada panel es un <svg> anidado con su propio origen. Las
  // coordenadas de `data-cross` / `data-near` son las de su panel, así que el
  // puntero se lleva a ese sistema y el realce (overlay) se dibuja dentro de él;
  // con el SVG raíz, todo panel que no fuera el primero leía la x corrida.
  const frameOf = (n) => (n && n.ownerSVGElement) || svg;
  const toSvg = (ev, ref = svg) => {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    return pt.matrixTransform(ref.getScreenCTM().inverse());
  };
  const overlayIn = (ref) => { if (overlay.parentNode !== ref) ref.appendChild(overlay); };

  const isOf = (t, c) => !!(t && t.classList && t.classList.contains(c));
  // El JSON de cada capa se lee una vez; el realce y el texto, una vez por punto.
  const crossOf = (t) => t.__cross || (t.__cross = JSON.parse(t.getAttribute('data-cross')));
  const nearOf = (t) => t.__near || (t.__near = (() => { const j = JSON.parse(t.getAttribute('data-near')); return Array.isArray(j) ? j : j.p.map((q) => [q[0], q[1], q[2], j.c[q[3]]]); })());
  const ringAt = (x, y, r, c) => `<circle cx="${+x}" cy="${+y}" r="${r}" fill="${col(c)}" stroke="${esc(surface)}" stroke-width="2"/>`;

  /** El crosshair en el punto `d` de la capa `t`. Sin `ev` (teclado), el tooltip va junto al punto. */
  const showCross = (t, d, ev) => {
    const ref = frameOf(t), m = ref.getScreenCTM(), rr = root.getBoundingClientRect();
    overlayIn(ref);
    // Con varias series, la más cercana al puntero va en negrita y con el punto más grande.
    const py = ev && d.v.length > 1 && typeof ev.clientY === 'number' ? toSvg(ev, ref).y : null;
    const near = py === null ? null : d.v.reduce((a, b) => (Math.abs(b[2] - py) < Math.abs(a[2] - py) ? b : a));
    if (overKey !== d || overNear !== near) {
      if (on) unlight();
      overKey = d; overNear = near; cur = null;
      overlay.innerHTML =
        `<line x1="${+d.x}" x2="${+d.x}" y1="${+t.getAttribute('data-y0')}" y2="${+t.getAttribute('data-y1')}" stroke="${esc(muted)}" stroke-width="1"/>` +
        [...d.v].sort((a, b) => (a === near) - (b === near)).map((v) => ringAt(d.x, v[2], v === near ? 6 : 4, v[1])).join('');
      const rows = [...d.v].sort((a, b) => a[2] - b[2]);
      if (rows.length === 1) {
        const [name, c, , val, change] = rows[0];
        overHtml = cordHtml(c) + nameHtml(String(d.t)) + valueHtml(val)
          + (change || name ? noteHtml([change && d.p ? `${change} ${lang ? 'vs.' : 'desde'} ${d.p}` : '', name].filter(Boolean).join(' · ')) : '');
      } else {
        // Las series (muestra de color, nombre, valor y cambio) son el bloque de claves.
        const w = Math.max(0, ...rows.map((v) => String(v[4] || '').length));
        overHtml = `<div style="font-weight:600;margin-bottom:4px">${esc(d.t)}</div>`
          + keyBlock(rows.map((v) => keyRow(v[1], v[0], v[3], { near: near ? v === near : null, change: w && d.p ? { t: v[4] || '', w } : null })), false)
          + (w && d.p ? `<div style="margin-top:5px;font-size:11.5px;color:${soft}">${lang ? 'Change since' : 'Cambio desde'} ${esc(d.p)}</div>` : '');
      }
    }
    if (!ev) ev = { clientX: d.x * m.a + m.e, clientY: (d.v[0] ? d.v[0][2] : +t.getAttribute('data-y0')) * m.d + m.f };
    const lx = m ? d.x * m.a + m.e - rr.left : ev.clientX - rr.left, ly = ev.clientY - rr.top;
    show(overHtml, ev, { l: lx - 6, r: lx + 6, t: ly - 4, b: ly + 4 }, ['right', 'left', 'top', 'bottom']);
  };
  /** Lo mismo en una capa densa: el punto `q` = [x, y, texto, color]. */
  const showNear = (t, q, ev) => {
    const ref = frameOf(t), m = ref.getScreenCTM(), rr = root.getBoundingClientRect();
    overlayIn(ref);
    if (overKey !== q) {
      if (on) unlight();
      overKey = q; cur = null;
      overlay.innerHTML = ringAt(q[0], q[1], 6, q[3]);
      overHtml = q[2] ? linesHtml(q[2], q[3]) : '';
    }
    const px = q[0] * m.a + m.e - rr.left, py = q[1] * m.d + m.f - rr.top;
    if (q[2]) show(overHtml, ev || { clientX: px + rr.left, clientY: py + rr.top }, { l: px - 6, r: px + 6, t: py - 6, b: py + 6 });
    else tipEl.style.opacity = '0';
  };
  // Un puntero sobre la barra de color de la leyenda: dónde cae la marca que se mira.
  const pointer = document.createElementNS(NS, 'path');
  pointer.setAttribute('pointer-events', 'none');
  const ramps = new Map();
  /** La barra de color de un marco (o sus clases): { bar, y, at: [[x, color]] }, o null. */
  const rampIn = (ref) => {
    if (ramps.has(ref)) return ramps.get(ref);
    let out = null;
    const bar = ref.querySelector('.pa-ramp');
    if (bar) {
      const id = (/url\(#(.+?)\)/.exec(bar.getAttribute('fill')) || [])[1];
      const cs = id ? [...svg.querySelectorAll('stop')].filter((s) => s.parentNode.id === id).map((s) => shade(s.getAttribute('stop-color'))) : [];
      const x = +bar.getAttribute('x'), w = +bar.getAttribute('width');
      if (cs.length > 1 && cs.every(Boolean)) out = {
        bar, y: +bar.getAttribute('y'),
        at: Array.from({ length: 201 }, (_, i) => {
          const p = (i / 200) * (cs.length - 1), k = Math.min(cs.length - 2, Math.floor(p)), f = p - k;
          return [x + (w * i) / 200, cs[k].map((v, j) => v + (cs[k + 1][j] - v) * f)];
        }),
      };
    } else {
      const steps = [...ref.querySelectorAll('.pa-key[data-color]')].filter((k) => !k.textContent && k.lastElementChild);
      if (steps.length > 2) out = {
        bar: steps[0], y: +steps[0].lastElementChild.getAttribute('y'),
        at: steps.map((k) => { const r = k.lastElementChild; return [+r.getAttribute('x') + r.getAttribute('width') / 2, shade(k.getAttribute('data-color'))]; }).filter((q) => q[1]),
      };
    }
    ramps.set(ref, out);
    return out;
  };
  /** Un color hex o rgb() en luz lineal (aprox.), para medir qué tan lejos queda de otro. */
  const shade = (c) => {
    c = String(c || '').trim();
    const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c), m = /^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(c);
    const x = h && (h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1]);
    const v = x ? [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) : m ? [+m[1], +m[2], +m[3]] : null;
    return v && v.map((n) => (n / 255) ** 2.2);
  };
  const pointAt = (color, node) => {
    if (pointer.parentNode && pointer.remove) pointer.remove();
    const c = color && node && svg.querySelector('.pa-legend') ? shade(color) : null;
    const sc = c && (rampIn(frameOf(node)) || (frameOf(node) !== svg ? rampIn(svg) : null));
    if (!sc) return;
    let x = null, bd = 0.0016;
    for (const [px, q] of sc.at) { const d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (d < bd) { bd = d; x = px; } }
    if (x === null) return;
    pointer.setAttribute('d', `M${x.toFixed(1)} ${sc.y + 3}l-5 -8h10z`);
    pointer.setAttribute('fill', ink);
    pointer.setAttribute('stroke', surface);
    pointer.setAttribute('stroke-width', '1.5');
    sc.bar.parentNode.appendChild(pointer);
  };
  /** De una marca con varias piezas (fila entera, barra, rótulo), la pintada: junto a ella va el tooltip. */
  const anchorOf = (mark, color) => {
    if (!mark || !mark.children || mark.children.length < 2) return mark;
    const lit = [...mark.querySelectorAll('rect,path,circle,polygon')].filter((n) => isLit(n.getAttribute('fill')));
    return lit.find((n) => color && norm(n.getAttribute('fill')) === norm(color)) || lit[0] || mark;
  };
  /** Una marca con su `data-tip`: la enciende, atenúa el resto y muestra su texto. */
  const showMark = (tg, ev) => {
    // Sobre la misma marca, solo se mueve el tooltip: su marca, su color y su texto ya están.
    if (cur && cur.tg === tg) { show(cur.html, ev, cur.at); return; }
    if (overKey) { overKey = null; overlay.innerHTML = ''; }
    const ms = isOf(tg, 'pa-m') ? [tg] : tg.querySelectorAll('.pa-m');
    const mark = ms.length === 1 ? ms[0] : null;
    if (mark !== on) {
      off(on);
      on = mark;
      mapOverlay.innerHTML = '';
      if (on && mapAt(on)) {
        const home = on.closest && on.closest('.pa-zoom') || frameOf(on);
        if (home.appendChild && mapOverlay.parentNode !== home) home.appendChild(mapOverlay);
        // Mapas: sin atenuar el resto; un contorno marcado sobre la región (o su círculo).
        const line = `fill="none" stroke="${esc(ink)}" stroke-width="2" vector-effect="non-scaling-stroke"`;
        if (on.tagName === 'path') mapOverlay.innerHTML = `<path d="${esc(on.getAttribute('d'))}" ${line} stroke-linejoin="round"/>`;
        else if (on.tagName === 'circle') mapOverlay.innerHTML = `<circle cx="${+on.getAttribute('cx') || 0}" cy="${+on.getAttribute('cy') || 0}" r="${+on.getAttribute('r') || 0}" ${line}/>`;
      } else if (on) { on.classList.add('pa-on'); dim(on); adjacency(on); } else dim(null);
    }
    const color = markColor(mark || tg);
    cur = { tg, mark, html: linesHtml(tg.getAttribute('data-tip'), color), at: anchorOf(mark || tg, color) };
    pointAt(color, mark || tg);
    show(cur.html, ev, cur.at);
  };
  /**
   * La marca chica (un punto, un cuadrado) más cercana al puntero, a `reach` px
   * o menos: acertarle a un punto de 6 px con el ratón, o con el dedo, cansa.
   */
  const closeMark = (ev, reach) => {
    let best = null, bd = Infinity;
    for (let r = reach > 12 ? reach / 3 : reach / 2; r <= reach + 0.1 && !best; r += reach > 12 ? reach / 3 : reach / 2) {
      for (let i = 0; i < 8; i++) {
        const n = document.elementFromPoint(ev.clientX + r * Math.cos((i * Math.PI) / 4), ev.clientY + r * Math.sin((i * Math.PI) / 4));
        const tg = n && n !== svg && svg.contains(n) && n.closest('.pa-body [data-tip]');
        if (!tg || tg === best) continue;
        const b = tg.getBoundingClientRect();
        if (b.width > 32 || b.height > 32) continue;
        const d = Math.hypot(b.left + b.width / 2 - ev.clientX, b.top + b.height / 2 - ev.clientY);
        if (d < bd) { bd = d; best = tg; }
      }
    }
    return best;
  };
  /** Lo que hay bajo el puntero; `reach`, a cuántos px se busca en una capa densa. ¿Mostró algo? */
  const hover = (ev, reach) => {
    const t = ev.target;
    if (isOf(t, 'pa-cross')) {
      const data = crossOf(t), p = toSvg(ev, frameOf(t));
      let best = data[0];
      for (const d of data) if (Math.abs(d.x - p.x) < Math.abs(best.x - p.x)) best = d;
      if (best) showCross(t, best, ev);
      return !!best;
    }
    if (isOf(t, 'pa-near')) {
      const p = toSvg(ev, frameOf(t));
      let best = null, bd = reach * reach;
      for (const q of nearOf(t)) { const d = (q[0] - p.x) ** 2 + (q[1] - p.y) ** 2; if (d < bd) { bd = d; best = q; } }
      if (best) showNear(t, best, ev); else hide();
      return !!best;
    }
    const tg = t && t.closest ? t.closest('[data-tip]') || closeMark(ev, reach > 14 ? reach : 10) : null;
    if (tg) showMark(tg, ev); else hide();
    return !!tg;
  };
  svg.addEventListener('pointermove', (ev) => {
    if (held || (ev.target && ev.target.closest && ev.target.closest('.pa-key'))) return; // la leyenda maneja su propio foco
    hover(ev, ev.pointerType === 'touch' ? 24 : 14);
  });
  // Táctil: un toque muestra el tooltip y lo deja abierto hasta otro toque fuera.
  // Sobre un crosshair, arrastrar a los lados lo recorre (arriba y abajo desplaza la página).
  let touchTip = false;
  if (!zoomG && svg.querySelector('.pa-cross')) svg.style.touchAction = 'pan-y pinch-zoom';
  const away = (ev) => {
    if (svg.isConnected && svg.contains(ev.target)) return;
    document.removeEventListener('pointerdown', away, true);
    if (svg.isConnected) { touchTip = false; hide(); }
  };
  svg.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'touch') return;
    touchTip = hover(ev, 24);
    if (touchTip) document.addEventListener('pointerdown', away, true);
  });
  svg.addEventListener('pointerleave', (ev) => { if (held || (ev.pointerType === 'touch' && touchTip)) return; hide(); });
  // Clic: fija el tooltip de la marca. No en un mapa con zoom (ahí el clic acerca) ni sobre algo que ya responde al clic.
  if (!zoomG) svg.addEventListener('click', (ev) => {
    if (ev.pointerType === 'touch') return;
    const t = ev.target;
    if (t && t.closest && t.closest('a,.pa-key,[data-drill],[data-href],[role="button"]')) return;
    const was = held;
    if (was) hold(null);
    if (!hover(ev, 14)) return;
    const now = cur ? cur.tg : overKey;
    if (now && now !== was) hold(now);
  });

  // Teclado: Tab entra al gráfico; las flechas recorren las marcas con datos (y
  // los puntos de una línea o de una capa densa, por su x), Re Pág y Av Pág
  // saltan de a muchos, Inicio y Fin van al extremo y Esc cierra.
  const lang = svg.getAttribute('data-pa-lang') !== 'es';
  svg.setAttribute('role', 'graphics-document');
  svg.setAttribute('aria-roledescription', lang ? 'chart' : 'gráfico');
  if (!svg.hasAttribute('tabindex')) svg.setAttribute('tabindex', '0');
  const live = document.createElement('div');
  live.setAttribute('aria-live', 'polite');
  live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
  root.appendChild(live);
  // Cada parada: [mostrarla, su texto].
  let kIdx = -1, kList = null;
  const kStops = () => kList || (kList = [...svg.querySelectorAll('.pa-body [data-tip],.pa-cross,.pa-near')].flatMap((n) => {
    if (isOf(n, 'pa-cross')) return crossOf(n).map((d) => [() => showCross(n, d), () => [d.t, ...d.v.map((v) => `${v[0]}: ${v[3]}`)].join('. ')]);
    if (isOf(n, 'pa-near')) return nearOf(n).filter((q) => q[2]).sort((a, b) => a[0] - b[0]).map((q) => [() => showNear(n, q), () => q[2]]);
    if (!n.getAttribute('data-tip') || n.parentElement.closest('[data-tip]')) return [];
    return [[() => showMark(n, middle(n)), () => n.getAttribute('data-tip')]];
  }));
  const middle = (n) => { const b = n.getBoundingClientRect(); return { clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }; };
  svg.addEventListener('keydown', (ev) => {
    // Esc suelta primero la clave fija de la leyenda.
    if (ev.key === 'Escape' && pinned) { ev.stopPropagation(); hide(); pin(null); return; }
    if (ev.target !== svg) return;
    if (ev.key === 'Escape') { kIdx = -1; hide(); return; }
    const n = kStops().length, page = Math.max(10, Math.round(n / 20));
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e9, End: 1e9 }[ev.key];
    if (!d || !n) return;
    ev.preventDefault();
    kIdx = Math.max(0, Math.min(n - 1, kIdx < 0 ? (d > 0 && d < 1e9 ? 0 : d < -1e8 ? 0 : n - 1) : kIdx + d));
    const [go, say] = kStops()[kIdx];
    go();
    live.textContent = say().replace(/\n/g, '. ');
  });
  svg.addEventListener('blur', () => { kIdx = -1; hide(); });
  // Un nodo de red con el foco del teclado muestra lo mismo que al pasar sobre él.
  svg.addEventListener('focusin', (ev) => { const n = ev.target; if (n !== svg && n.matches && n.matches('[data-node][data-tip]:focus-visible')) showMark(n, middle(n)); });
  svg.addEventListener('focusout', (ev) => { if (ev.target !== svg && ev.target.hasAttribute('data-node')) hide(); });

  // Leyenda conectada: pasar sobre una clave destaca sus marcas (mismo color);
  // un clic la deja fija, otro clic la suelta.
  const norm = (c) => String(c || '').trim().toLowerCase();
  // La leyenda de un panel manda en su panel; la de la grilla, en todos.
  const marksOf = (color, body) => {
    const c = norm(color);
    const out = new Set();
    if (!body) return out;
    // Clave "punteado": todas las formas marcadas con data-dashed.
    if (c === 'dashed') { for (const n of body.querySelectorAll('[data-dashed]')) out.add(n.closest('.pa-m') || n); return out; }
    // Regiones pintadas por clase: las que comparten el color de la clave.
    for (const grp of body.querySelectorAll('.pa-fc[data-fills]')) {
      let fl = []; try { fl = JSON.parse(grp.getAttribute('data-fills')) || []; } catch (e) {}
      fl.forEach((f, i) => { if (norm(f) === c) grp.querySelectorAll('.pf' + i).forEach((x) => out.add(x)); });
    }
    for (const n of body.querySelectorAll('[fill],[stroke],[data-color]')) {
      if (n.closest('.pa-legend')) continue;
      if (norm(n.getAttribute('fill')) === c || norm(n.getAttribute('stroke')) === c || norm(n.getAttribute('data-color')) === c) {
        // Un grupo de marcadores de un color lo lleva en su `fill`: las marcas son sus puntos.
        if (n.classList && n.classList.contains('pa-markers')) { if (norm(n.getAttribute('fill')) === c) n.querySelectorAll('.pa-m').forEach((x) => out.add(x)); continue; }
        // `leanDots`: el grupo lleva el color; se iluminan sus puntos.
        if (n.classList.contains('pa-dots')) { for (const d of n.querySelectorAll('.pa-m')) out.add(d); continue; }
        const m = n.closest('.pa-m') || n;
        out.add(m);
      }
    }
    return out;
  };
  const focusColor = (color, scope = svg) => {
    const body = scope.querySelector('.pa-body');
    kept = new Set();
    scope.querySelectorAll('.pa-m.pa-on').forEach((n) => n.classList.remove('pa-on'));
    scope.querySelectorAll('.pa-key').forEach((k) => (k.style.opacity = color && norm(k.getAttribute('data-color')) !== norm(color) ? '0.4' : ''));
    scope.classList.remove('pa-hover');
    if (!color) { scope.classList.remove('pa-focus'); scope.classList.remove('pa-pin'); return; }
    const ms = marksOf(color, body);
    // Marcas sin clase pa-m (p. ej. etiquetas) no se atenúan: solo las que tienen datos.
    for (const n of body ? body.querySelectorAll('[fill],[stroke],[data-color]') : []) if (ms.has(n) && !n.classList.contains('pa-m')) n.classList.add('pa-m');
    ms.forEach((m) => m.classList.add('pa-on'));
    scope.classList.add('pa-focus');
    if (pinned) { kept = ms; scope.classList.add('pa-pin'); }
  };
  // La clave fija se recuerda en `root`: un redibujo (reproducir los periodos,
  // cambiar el ancho) no la suelta.
  const frames = [svg, ...svg.querySelectorAll('svg')];
  const idOf = (k) => [k.getAttribute('data-value') || k.getAttribute('data-color'), frames.indexOf(frameOf(k))].join('\n');
  const pin = (k) => {
    if (pinned) { pinned.setAttribute('aria-pressed', 'false'); const f = frameOf(pinned); pinned = null; focusColor(null, f); }
    pinned = k;
    root.__paPin = k ? idOf(k) : null;
    if (k) { k.setAttribute('aria-pressed', 'true'); focusColor(k.getAttribute('data-color'), frameOf(k)); }
  };
  const keyNodes = [...svg.querySelectorAll('.pa-key')];
  for (const k of keyNodes) {
    if (!k.hasAttribute('aria-pressed')) k.setAttribute('aria-pressed', 'false');
    // Los tramos de una escala de color no llevan texto: su nombre es su lugar en la escala.
    if (!k.textContent && !k.hasAttribute('aria-label')) {
      const own = keyNodes.filter((n) => !n.textContent && n.parentNode === k.parentNode);
      k.setAttribute('aria-label', lang ? `Color range ${own.indexOf(k) + 1} of ${own.length}` : `Tramo ${own.indexOf(k) + 1} de ${own.length}`);
    }
    k.addEventListener('pointerenter', () => { if (!pinned) focusColor(k.getAttribute('data-color'), frameOf(k)); });
    k.addEventListener('pointerleave', () => { if (!pinned) focusColor(null, frameOf(k)); });
    asButton(k, (e) => {
      // render() puede tomar el clic (zoom en treemap, shift + clic = excluir).
      if (root.__paLegend && root.__paLegend(k, e || {})) return;
      pin(pinned === k ? null : k);
    });
  }
  if (root.__paPin) pin(keyNodes.find((k) => idOf(k) === root.__paPin && !k.classList.contains('pa-key-off')) || null);
  // Un clic donde no hay nada también la suelta.
  svg.addEventListener('click', (ev) => { if (pinned && !(ev.target.closest && ev.target.closest('.pa-key,[data-tip],[data-drill],.pa-cross,.pa-near,a'))) pin(null); });

  if (zoomG) mapZoom(root, svg, zoomG, { dark, hide, surface, ink, veil });
}

/**
 * Zoom y paneo de mapas. La rueda sola desplaza la página; el zoom pide
 * Ctrl/⌘, para no secuestrar el scroll.
 * - clic en una región: acerca hasta encuadrarla; otro clic (o Esc, o doble
 *   clic, o el botón) vuelve a la vista completa. Con el dedo, el primer
 *   toque muestra el dato y el segundo, en la misma región, acerca.
 * - Ctrl/⌘ + rueda: zoom alrededor del puntero. Pellizco en pantallas táctiles.
 * - arrastre con zoom > 1: desplaza. Botones +, − y restablecer (teclado).
 * El estado sobrevive a los redibujos (slider temporal) en root.__paZoom.
 */
function mapZoom(root, svg, z, { dark, hide, surface, ink, veil }) {
  const [bx, by, bw, bh] = z.getAttribute('data-zoom').split(',').map(Number);
  const en = svg.getAttribute('data-pa-lang') !== 'es';
  const L = en ? { in: 'Zoom in', out: 'Zoom out', reset: 'Reset zoom', hint: 'Use Ctrl + scroll to zoom the map' } : { in: 'Acercar', out: 'Alejar', reset: 'Restablecer zoom', hint: 'Usa Ctrl + rueda para hacer zoom en el mapa' };
  const MAX = 14;
  // El zoom anterior solo vale si el mapa tiene el mismo cuadro (no tras cambiar el ancho).
  let st = root.__paZoom && root.__paZoom.box === String([bx, by, bw, bh]) ? root.__paZoom : { k: 1, x: 0, y: 0, key: null };
  let raf = 0;
  const clamp = (s) => {
    const k = Math.max(1, Math.min(MAX, s.k));
    // Sin dejar el mapa fuera del cuadro: el desplazamiento se limita al borde.
    const minX = bx + bw - (bx + bw) * k, maxX = bx - bx * k;
    const minY = by + bh - (by + bh) * k, maxY = by - by * k;
    return { ...s, k, x: Math.min(maxX, Math.max(minX, s.x)), y: Math.min(maxY, Math.max(minY, s.y)) };
  };
  const apply = (s) => {
    z.setAttribute('transform', `translate(${s.x.toFixed(2)},${s.y.toFixed(2)}) scale(${s.k.toFixed(4)})`);
    svg.classList.toggle('pa-zoomed', s.k > 1.02);
    svg.style.touchAction = s.k > 1.02 ? 'none' : 'pan-x pan-y';
    z.style.cursor = s.k > 1.02 ? 'grab' : '';
    btnReset.hidden = s.k <= 1.02;
  };
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = (target, animate = true) => {
    const to = clamp(target);
    cancelAnimationFrame(raf);
    const from = { ...st };
    st = to; root.__paZoom = { ...st, box: String([bx, by, bw, bh]) };
    if (!animate || reduced) { apply(to); return; }
    const t0 = performance.now(), D = 520;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / D), e = 1 - (1 - t) ** 3;
      // Interpola en escala logarítmica: el zoom se siente parejo.
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
      const cx = (bx + bw / 2 - from.x) / from.k + ((bx + bw / 2 - to.x) / to.k - (bx + bw / 2 - from.x) / from.k) * e;
      const cy = (by + bh / 2 - from.y) / from.k + ((by + bh / 2 - to.y) / to.k - (by + bh / 2 - from.y) / from.k) * e;
      apply({ k, x: bx + bw / 2 - cx * k, y: by + bh / 2 - cy * k });
      if (t < 1) raf = requestAnimationFrame(step); else apply(to);
    };
    raf = requestAnimationFrame(step);
  };
  const zoomAt = (k, px, py, animate) => {
    // Mantiene fijo el punto (px, py) del SVG mientras cambia la escala.
    const lx = (px - st.x) / st.k, ly = (py - st.y) / st.k;
    go({ ...st, k, x: px - lx * k, y: py - ly * k, key: null }, animate);
  };
  const reset = () => go({ k: 1, x: 0, y: 0, key: null });
  const toSvg = (cx, cy) => { const p = svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(svg.getScreenCTM().inverse()); };

  // Controles: + / − / restablecer, arriba a la derecha del mapa.
  const box = document.createElement('div');
  box.className = 'pa-zoomctl';
  const bg = dark ? veil(surface, 94) : 'rgba(255,255,255,.96)', bd = veil(ink, dark ? 22 : 14);
  box.style.cssText = `position:absolute;display:flex;gap:4px;z-index:5;opacity:.0;transition:opacity .15s`;
  const mk = (label, svgIcon) => {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-label', label);
    // Tamaño fijo en línea: hojas como `figure svg{width:100%}` no deben estirar el ícono.
    b.innerHTML = svgIcon.replace('<svg ', '<svg style="width:12px;height:12px;display:block;flex:none" ');
    b.style.cssText = `width:28px;height:28px;display:grid;place-items:center;padding:0;border-radius:7px;border:1px solid ${bd};background:${bg};color:${ink};cursor:pointer;box-shadow:0 1px 3px ${veil(dark ? '#000' : ink, 12)}`;
    box.appendChild(b);
    return b;
  };
  const btnIn = mk(L.in, '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 2v8M2 6h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>');
  const btnOut = mk(L.out, '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 6h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>');
  const btnReset = mk(L.reset, '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6a3.5 3.5 0 1 0 1.1-2.55M2.5 1.8v2.2h2.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  const hint = document.createElement('div');
  hint.style.cssText = `position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:8px 12px;border-radius:8px;background:${ink};color:${surface};font:12.5px/1.4 ${svg.getAttribute('font-family') || 'system-ui'};pointer-events:none;opacity:0;transition:opacity .2s;z-index:6`;
  hint.textContent = L.hint;
  root.appendChild(box); root.appendChild(hint);
  svg.style.userSelect = 'none';
  svg.style.webkitUserSelect = 'none';
  const place = () => {
    const r = svg.getBoundingClientRect(), rr = root.getBoundingClientRect();
    const s = r.width / (svg.viewBox.baseVal.width || r.width);
    box.style.left = (r.left - rr.left + (bx + bw) * s - 3 * 32) + 'px';
    box.style.top = (r.top - rr.top + by * s + 4) + 'px';
  };
  place();
  // Los oyentes en `root` y en `document` viven más que este SVG (un redibujo
  // reemplaza el SVG y vuelve a llamar aquí): se sueltan juntos al redibujar,
  // y en update()/destroy() (releaseChart), para no retener los mapas viejos.
  const { signal } = releaseChart(root, true);
  root.addEventListener('pointerenter', () => { place(); box.style.opacity = '1'; }, { signal });
  root.addEventListener('pointerleave', () => { box.style.opacity = st.k > 1.02 ? '1' : '0'; }, { signal });
  root.addEventListener('focusin', () => { place(); box.style.opacity = '1'; }, { signal });
  const center = () => [bx + bw / 2, by + bh / 2];
  btnIn.addEventListener('click', () => zoomAt(st.k * 1.6, ...center(), true));
  btnOut.addEventListener('click', () => zoomAt(st.k / 1.6, ...center(), true));
  btnReset.addEventListener('click', reset);
  apply(st);

  // Clic en una región: encuadrarla (otro clic en la misma, volver).
  let moved = false, touch = false, tapped = null;
  svg.addEventListener('click', (ev) => {
    if (moved) { moved = false; return; }
    if (!(ev.target.closest && ev.target.closest('.pa-zoom'))) return;
    const m = ev.target.closest && ev.target.closest('.pa-m');
    if (!m || !m.getBBox) return;
    const key = m.getAttribute('data-key') || m.getAttribute('d') || m.getAttribute('cx');
    if (st.key === key) { reset(); return; }
    if (touch && tapped !== key) { tapped = key; return; }
    tapped = null;
    const b = m.getBBox();
    const k = Math.max(1.4, Math.min(MAX, 0.62 * Math.min(bw / Math.max(b.width, 4), bh / Math.max(b.height, 4))));
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    hide();
    go({ k, x: bx + bw / 2 - cx * k, y: by + bh / 2 - cy * k, key });
  });
  svg.addEventListener('dblclick', (ev) => { if (!touch && ev.target.closest && ev.target.closest('.pa-zoom')) { ev.preventDefault(); reset(); } });
  const onKey = (e) => { if (e.key === 'Escape' && st.k > 1.02 && root.isConnected) reset(); };
  document.addEventListener('keydown', onKey, { signal });

  // Ctrl/⌘ + rueda (o gesto de trackpad, que llega con ctrlKey): zoom en el puntero.
  let hintT = 0;
  svg.addEventListener('wheel', (ev) => {
    if (!(ev.target.closest && ev.target.closest('.pa-zoom-clip'))) return;
    if (!ev.ctrlKey && !ev.metaKey) {
      if (st.k > 1.02) return;
      hint.style.opacity = '1'; clearTimeout(hintT); hintT = setTimeout(() => (hint.style.opacity = '0'), 1100);
      return;
    }
    ev.preventDefault();
    const p = toSvg(ev.clientX, ev.clientY);
    zoomAt(st.k * Math.exp(-ev.deltaY * 0.004), p.x, p.y, false);
  }, { passive: false });

  // Arrastre (zoom > 1) y pellizco (dos dedos).
  const ptrs = new Map();
  let drag = null, pinch = null;
  svg.addEventListener('pointerdown', (ev) => {
    if (!(ev.target.closest && ev.target.closest('.pa-zoom-clip'))) return;
    moved = false; touch = ev.pointerType === 'touch';
    ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const mid = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: st.k, mid };
      drag = null;
    } else if (st.k > 1.02) {
      ev.preventDefault(); // sin selección de texto al arrastrar
      drag = { x: ev.clientX, y: ev.clientY, sx: st.x, sy: st.y };
    }
  });
  svg.addEventListener('pointermove', (ev) => {
    if (!ptrs.has(ev.pointerId)) return;
    ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const s = (svg.viewBox.baseVal.width || 1) / svg.getBoundingClientRect().width;
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      zoomAt(pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / (pinch.d || 1), pinch.mid.x, pinch.mid.y, false);
      moved = true;
    } else if (drag) {
      const dx = (ev.clientX - drag.x) * s, dy = (ev.clientY - drag.y) * s;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        moved = true;
        z.style.cursor = 'grabbing';
        if (!svg.hasPointerCapture(ev.pointerId)) svg.setPointerCapture(ev.pointerId);
        go({ ...st, x: drag.sx + dx, y: drag.sy + dy, key: null }, false);
        hide();
      }
    }
  });
  const up = (ev) => {
    ptrs.delete(ev.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (!ptrs.size) { drag = null; z.style.cursor = st.k > 1.02 ? 'grab' : ''; }
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
}

// Fuente autocontenida (toHTML sin bundle): attach más sus ayudantes.
export const attachSource = `(function(){${releaseChart.toString()}\n${asButton.toString()}\n${mapZoom.toString()}\nreturn ${attach.toString()};})()`;
