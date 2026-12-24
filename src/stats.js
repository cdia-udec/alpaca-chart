// Estadística liviana para los gráficos tipo seaborn: cuantiles, intervalos
// de confianza, histogramas, densidad (KDE), regresiones y ECDF.
// Determinista (sin bootstrap aleatorio) para que el SVG sea reproducible.
import { niceStep } from './scale.js';
import { esEn } from './i18n.js';

export const finite = (vs) => vs.filter((v) => Number.isFinite(v));
export const sum = (vs) => vs.reduce((a, b) => a + b, 0);
export const mean = (vs) => (vs.length ? sum(vs) / vs.length : NaN);

/**
 * [mín, máx] de los valores finitos con un bucle: `Math.min(...arr)` desborda
 * la pila con ~150 mil elementos. Vacío → [Infinity, -Infinity] (como Math.min()).
 */
export function extent(vs) {
  let lo = Infinity, hi = -Infinity;
  for (const v of vs) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}

function variance(vs) {
  const n = vs.length;
  if (n < 2) return 0;
  const m = mean(vs);
  return vs.reduce((a, v) => a + (v - m) ** 2, 0) / (n - 1);
}
export const sd = (vs) => Math.sqrt(variance(vs));

/** Cuantil con interpolación lineal (tipo 7, como numpy/R). `sorted` ordenado. */
export function quantile(sorted, p) {
  if (!sorted.length) return NaN;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}
/**
 * Los valores finitos ordenados de menor a mayor, en un Float64Array: su
 * `sort()` nativo es ~4× más rápido que `sort((a, b) => a - b)` en 200 mil.
 */
export function sortedNums(vs) {
  const a = new Float64Array(vs.length);
  let n = 0;
  for (const v of vs) if (Number.isFinite(v)) a[n++] = v;
  return (n < a.length ? a.subarray(0, n) : a).sort();
}
export const median = (vs) => quantile(sortedNums(vs), 0.5);

/** Cuantil de la normal estándar (Acklam). */
function zQuantile(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** ln Γ(x) (Lanczos, g = 7). */
function lnGamma(x) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Beta incompleta regularizada I_x(a, b) (fracción continua de Lentz). */
export function betaInc(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx, aa, bb) => {
    const tiny = 1e-300;
    let c = 1, d = 1 - ((aa + bb) * xx) / (aa + 1);
    d = 1 / (Math.abs(d) < tiny ? tiny : d);
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let k = (m * (bb - m) * xx) / ((aa + m2 - 1) * (aa + m2));
      d = 1 + k * d; d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + k / c; if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
      k = (-(aa + m) * (aa + bb + m) * xx) / ((aa + m2) * (aa + m2 + 1));
      d = 1 + k * d; d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + k / c; if (Math.abs(c) < tiny) c = tiny;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (front * cf(x, a, b)) / a : 1 - (front * cf(1 - x, b, a)) / b;
}

/** Cuantil de la t de Student (p > 0,5): expansión de Cornish-Fisher, ajustada con la distribución exacta si hay pocos grados de libertad. */
function tQuantile(df, p = 0.975) {
  if (df <= 0) return NaN;
  if (df === 1) return Math.tan(Math.PI * (p - 0.5));
  if (df === 2) { const a = 4 * p * (1 - p); return (2 * p - 1) * Math.sqrt(2 / a); }
  const z = zQuantile(p);
  const z3 = z ** 3, z5 = z ** 5, z7 = z ** 7, z9 = z ** 9;
  let t = z + (z3 + z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * z) / (96 * df ** 2) + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df ** 3) + (79 * z9 + 776 * z7 + 1482 * z5 - 1920 * z3 - 945 * z) / (92160 * df ** 4);
  if (df < 30 && t > 0) {
    // Newton sobre la cola: P(|T| > t) = I_{df/(df+t²)}(df/2, ½), cuya derivada es −2·f(t).
    const k = Math.exp(lnGamma((df + 1) / 2) - lnGamma(df / 2)) / Math.sqrt(df * Math.PI);
    for (let i = 0; i < 4; i++) t += (betaInc(df / (df + t * t), df / 2, 0.5) - 2 * (1 - p)) / (2 * k * (1 + (t * t) / df) ** (-(df + 1) / 2));
  }
  return t;
}

/** Intervalo de confianza de la media (t de Student). */
export function meanCI(vs, level = 0.95) {
  const v = finite(vs);
  const m = mean(v);
  if (v.length < 2) return [m, m];
  const h = tQuantile(v.length - 1, 0.5 + level / 2) * sd(v) / Math.sqrt(v.length);
  return [m - h, m + h];
}

/** IC de la mediana por orden de estadísticos (aproximación normal binomial). */
function medianCI(vs, level) {
  const st = sortedNums(vs), n = st.length;
  // El −0,5 es la corrección de continuidad: sin ella, con n = 50 o 100 cubre menos del 95%.
  const k = Math.max(0, Math.floor((n - 1 - zQuantile(0.5 + level / 2) * Math.sqrt(n)) / 2));
  return [st[k], st[n - 1 - k]];
}

/** Resume los valores finitos en uno: suma por defecto. NaN si no hay ninguno. */
export function aggregate(values, how = 'sum') {
  const v = finite(values);
  if (!v.length) return NaN;
  switch (how) {
    case 'mean': case 'avg': return mean(v);
    case 'median': return median(v);
    case 'max': return extent(v)[1];
    case 'min': return extent(v)[0];
    case 'count': return v.length;
    case 'last': return v[v.length - 1];
    case 'first': return v[0];
    default: return sum(v);
  }
}

/**
 * Valor resumido con su intervalo, para barras, líneas y puntos por igual.
 * `errorbar`: 'ci' (del estimador, no siempre de la media), 'sd', 'se' o 'pi'
 * (percentiles). `level`: 0,95 o 95. Devuelve { value, lo, hi, label }: `lo` y
 * `hi` son null cuando no hay intervalo que mostrar (una suma o un máximo, un
 * solo dato, sin `errorbar`) y `label` lo nombra ("IC 95%", "± DE"…).
 */
export function estimate(values, { estimator = 'mean', errorbar = 'ci', level = 0.95, locale } = {}) {
  const v = finite(values), n = v.length;
  const none = { value: aggregate(v, estimator), lo: null, hi: null, label: '' };
  const isMedian = estimator === 'median';
  if (n < 2 || !(isMedian || estimator === 'mean' || estimator === 'avg')) return none;
  const lv = Math.min(0.9999, level >= 1 ? level / 100 : level);
  const e = none.value, pc = `${+(lv * 100).toFixed(2)}%`;
  const out = (lo, hi, label) => ({ value: e, lo, hi, label });
  if (errorbar === 'ci') return out(...(isMedian ? medianCI(v, lv) : meanCI(v, lv)), esEn(locale, `IC ${pc}`, `${pc} CI`));
  if (errorbar === 'sd') { const d = sd(v); return out(e - d, e + d, esEn(locale, '± DE', '± SD')); }
  if (errorbar === 'se') { const d = sd(v) / Math.sqrt(n); return out(e - d, e + d, esEn(locale, '± EE', '± SE')); }
  if (errorbar === 'pi') { const st = sortedNums(v); return out(quantile(st, 0.5 - lv / 2), quantile(st, 0.5 + lv / 2), esEn(locale, `rango ${pc}`, `${pc} range`)); }
  return none;
}

/** Resumen para cajas: cuartiles, bigotes a 1,5·RIC y atípicos. */
export function fiveNumber(vs) {
  const s = sortedNums(vs);
  const q1 = quantile(s, 0.25), med = quantile(s, 0.5), q3 = quantile(s, 0.75);
  const iqr = q3 - q1;
  const loF = q1 - 1.5 * iqr, hiF = q3 + 1.5 * iqr;
  // Ordenados: los atípicos están en las puntas y lo de adentro es un tramo continuo.
  let i0 = 0, i1 = s.length - 1, tot = 0;
  while (i0 < s.length && s[i0] < loF) i0++;
  while (i1 >= i0 && s[i1] > hiF) i1--;
  for (let i = 0; i < s.length; i++) tot += s[i];
  return {
    n: s.length, min: s[0], max: s[s.length - 1], q1, median: med, q3, iqr, mean: s.length ? tot / s.length : NaN,
    // Con pocos datos el cuartil interpolado puede pasar al último dato no atípico: el bigote no entra en la caja.
    whiskerLo: i1 >= i0 ? Math.min(s[i0], q1) : q1, whiskerHi: i1 >= i0 ? Math.max(s[i1], q3) : q3,
    outliers: [...s.subarray(0, i0), ...s.subarray(i1 + 1)],
  };
}

/**
 * Histograma con anchos "bonitos". Por defecto, regla de Freedman–Diaconis
 * acotada a 5–50 barras. Opciones: bins (número), binWidth, domain [a,b].
 * Enteros de rango corto (notas, hijos): una barra centrada en cada valor; con
 * bordes enteros, el último valor se sumaría al penúltimo.
 */
// Tope de barras: un `bins` o `binWidth` absurdo (1e7) no debe agotar la memoria.
export const MAX_BINS = 2000;
export function histogram(vs, { bins, binWidth, domain } = {}) {
  bins = bins > 0 ? Math.min(MAX_BINS, Math.round(bins)) || 1 : undefined;
  const s = sortedNums(vs);
  if (!s.length) return [];
  let [lo, hi] = domain || [s[0], s[s.length - 1]];
  if (lo === hi && !domain && !bins && !(binWidth > 0)) {
    // Un solo valor: su barra al centro, con un tramo vacío a cada lado.
    const w = Number.isInteger(lo) ? 1 : 10 ** Math.floor(Math.log10(Math.abs(lo)));
    return [-1, 0, 1].map((i) => ({ x0: +(lo + (i - 0.5) * w).toPrecision(15), x1: +(lo + (i + 0.5) * w).toPrecision(15), count: i ? 0 : s.length }));
  }
  if (lo === hi) { lo -= 0.5; hi += 0.5; }
  let step = binWidth > 0 && (hi - lo) / binWidth <= MAX_BINS ? binWidth : binWidth > 0 ? (hi - lo) / MAX_BINS : 0;
  if (!step) {
    let n = bins;
    if (!n) {
      const iqr = quantile(s, 0.75) - quantile(s, 0.25);
      const fd = iqr > 0 ? 2 * iqr / Math.cbrt(s.length) : 0;
      n = fd > 0 ? Math.ceil((hi - lo) / fd) : Math.ceil(Math.log2(s.length) + 1);
      n = Math.max(5, Math.min(50, n));
    }
    step = bins ? (hi - lo) / bins : niceStep(hi - lo, n);
  }
  const unit = !bins && !domain && (binWidth > 0 ? step === 1 : step <= 1 || hi - lo <= 12) && s.every(Number.isInteger);
  if (unit) { step = 1; lo -= 0.5; hi += 0.5; }
  const start = bins || unit ? lo : +(Math.floor(lo / step + 1e-9) * step).toPrecision(15);
  const count = Math.max(1, Math.ceil((hi - start) / step - 1e-9));
  const out = Array.from({ length: count }, (_, i) => ({ x0: +(start + i * step).toPrecision(15), x1: +(start + (i + 1) * step).toPrecision(15), count: 0 }));
  for (const v of s) {
    // Con `domain`, lo que cae fuera no se cuenta (antes se apilaba en la última barra).
    if (domain && (v < domain[0] || v > domain[1])) continue;
    let i = Math.floor((v - start) / step + 1e-9);
    if (i >= count) i = count - 1;
    if (i >= 0) out[i].count++;
  }
  return out;
}

/** Ancho de banda de Scott (el de seaborn por defecto). */
export function scottBandwidth(vs) {
  const v = finite(vs);
  const s = sd(v);
  const sorted = sortedNums(v);
  const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25);
  const sigma = Math.min(s, iqr / 1.349) || s || 1;
  return 1.06 * sigma * v.length ** -0.2;
}

const extentOf = extent;
/** Sobre este número de valores, la KDE usa binning lineal. */
const KDE_BIN_MIN = 2048;

/**
 * Límites naturales de una medida: sin negativos no hay densidad bajo 0, y una
 * proporción (`percent`) no pasa de 1. [-Infinity, Infinity] si no hay ninguno.
 */
export const naturalBounds = (lo, hi, percent = false) => [lo >= 0 ? 0 : -Infinity, percent && lo >= 0 && hi <= 1 ? 1 : Infinity];

/**
 * Densidad por kernel gaussiano. Devuelve [[x, densidad], ...] en una grilla.
 * `cut` extiende la grilla `cut` anchos de banda más allá de los extremos.
 * `bounds` [a, b]: fuera no hay densidad, y lo que el kernel pondría allí se
 * refleja hacia adentro (el área sigue siendo 1 y el borde no cae a la mitad).
 */
export function kde(vs, { bandwidth, adjust = 1, gridSize = 160, extent, cut = 3, clip, bounds } = {}) {
  const v = finite(vs);
  if (!v.length) return [];
  const bw = (bandwidth ?? scottBandwidth(v)) * adjust || 1;
  const [vmin, vmax] = extentOf(v);
  let [lo, hi] = extent || [vmin - cut * bw, vmax + cut * bw];
  if (clip) { lo = Math.max(lo, clip[0]); hi = Math.min(hi, clip[1]); }
  const [bLo, bHi] = bounds || [-Infinity, Infinity];
  if (!extent) { lo = Math.max(lo, bLo); hi = Math.min(hi, bHi); }
  const k = 1 / (v.length * bw * Math.sqrt(2 * Math.PI));
  // Muchos valores: binning lineal en ~1024 nodos (cada valor reparte su peso
  // entre los dos nodos vecinos). Error despreciable frente al ancho de banda.
  let xsK = v, ws = null;
  if (v.length > KDE_BIN_MIN && vmax > vmin) {
    const B = 1024, dx = (vmax - vmin) / (B - 1);
    ws = new Float64Array(B);
    for (const xi of v) {
      const t = (xi - vmin) / dx, j = Math.min(B - 2, Math.floor(t)), f = t - j;
      ws[j] += 1 - f; ws[j + 1] += f;
    }
    xsK = Array.from({ length: B }, (_, j) => vmin + j * dx);
  }
  const at = (x) => {
    let d = 0;
    if (ws) {
      for (let j = 0; j < xsK.length; j++) { if (!ws[j]) continue; const u = (x - xsK[j]) / bw; if (u > -6 && u < 6) d += ws[j] * Math.exp(-0.5 * u * u); }
    } else for (const xi of v) { const u = (x - xi) / bw; if (u > -6 && u < 6) d += Math.exp(-0.5 * u * u); }
    return d;
  };
  const out = [];
  for (let i = 0; i < gridSize; i++) {
    const x = lo + ((hi - lo) * i) / (gridSize - 1);
    let d = 0;
    if (x >= bLo && x <= bHi) {
      d = at(x);
      if (2 * bLo - x > vmin - 6 * bw) d += at(2 * bLo - x);
      if (2 * bHi - x < vmax + 6 * bw) d += at(2 * bHi - x);
    }
    out.push([x, d * k]);
  }
  return out;
}

/** Función de distribución empírica: [[x, proporción acumulada], ...]. */
export function ecdf(vs) {
  const s = sortedNums(vs);
  return Array.from(s, (x, i) => [x, (i + 1) / s.length]);
}

// ── Regresión ──────────────────────────────────────────────────────────────

function solve(A, b) {
  // Gauss-Jordan con pivoteo parcial. Devuelve x tal que A·x = b.
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let k = c; k <= n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((row) => row[n]);
}

function inverse(A) {
  const n = A.length;
  return A.map((_, j) => solve(A, A.map((__, i) => (i === j ? 1 : 0)))).reduce((acc, col, j) => {
    col.forEach((v, i) => { acc[i][j] = v; });
    return acc;
  }, A.map(() => new Array(n).fill(0)));
}

/**
 * Regresión polinomial por mínimos cuadrados (order 1 = lineal), con banda de
 * confianza para la media de y. Devuelve { ok, coef, predict(x), band(x) → [lo,hi], r2, n }.
 * Con tantos puntos como coeficientes el ajuste pasa por todos (banda de ancho 0).
 * `ok: false`: sin ajuste posible (faltan puntos, o todos tienen el mismo x); predice la media.
 */
export function polyfit(xs, ys, { order = 1, level = 0.95 } = {}) {
  const pts = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const n = pts.length;
  const p = order + 1;
  if (new Set(pts.map((q) => q[0])).size < p) {
    const my = mean(pts.map((q) => q[1]));
    return { ok: false, coef: [my], predict: () => my, band: () => [my, my], r2: 0, n };
  }
  // Centrar x mejora la estabilidad numérica.
  const mx = mean(pts.map((q) => q[0]));
  const row = (x) => Array.from({ length: p }, (_, k) => (x - mx) ** k);
  const X = pts.map(([x]) => row(x));
  const XtX = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => X.reduce((a, r) => a + r[i] * r[j], 0)));
  const Xty = Array.from({ length: p }, (_, i) => X.reduce((a, r, k) => a + r[i] * pts[k][1], 0));
  const beta = solve(XtX, Xty);
  const predict = (x) => row(x).reduce((a, v, k) => a + v * beta[k], 0);
  const resid = pts.map(([x, y]) => y - predict(x));
  const sse = sum(resid.map((r) => r * r));
  const my = mean(pts.map((q) => q[1]));
  const sst = sum(pts.map(([, y]) => (y - my) ** 2));
  const s2 = n > p ? sse / (n - p) : 0;
  const inv = inverse(XtX);
  const t = n > p ? tQuantile(n - p, 0.5 + level / 2) : 0;
  const band = (x) => {
    const r = row(x);
    let v = 0;
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) v += r[i] * inv[i][j] * r[j];
    const h = t * Math.sqrt(Math.max(0, s2 * v));
    const yh = predict(x);
    return [yh - h, yh + h];
  };
  return { ok: true, coef: beta, center: mx, predict, band, r2: sst ? 1 - sse / sst : 0, n };
}

/** Pearson r. */
export function pearson(xs, ys) {
  const ok = (i) => Number.isFinite(xs[i]) && Number.isFinite(ys[i]);
  let n = 0, mx = 0, my = 0, sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < xs.length; i++) if (ok(i)) { n++; mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  for (let i = 0; i < xs.length; i++) if (ok(i)) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

/**
 * LOWESS (Cleveland): suavizado local robusto. Devuelve [[x, y], ...] ordenado.
 * Como x está ordenado, los r vecinos más cercanos forman una ventana contigua
 * (dos punteros, sin ordenar distancias). Con muchos puntos (> 400) se ajusta
 * solo en ~200 anclas y se interpola entre ellas (el `delta` de statsmodels).
 * `anchorsOnly`: sólo las anclas (la misma línea, sin sus puntos intermedios).
 */
export function lowess(xs, ys, { frac = 2 / 3, iters = 2, delta, anchorsOnly = false } = {}) {
  const pts = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).sort((a, b) => a[0] - b[0]);
  const n = pts.length;
  if (n < 3) return pts;
  // Desde el primer x: con x grandes y juntos (marcas de tiempo) las sumas de cuadrados pierden todos los decimales.
  const x00 = pts[0][0], X = pts.map((p) => p[0] - x00), Y = pts.map((p) => p[1]);
  const r = Math.min(n, Math.max(2, Math.ceil(frac * n)));
  const dl = delta ?? (n > 400 ? (X[n - 1] - X[0]) / 200 : 0);
  // Anclas: el primero, luego el primer punto a más de `dl` del ancla anterior, y el último.
  const anchors = [0];
  if (dl > 0) {
    for (let i = 1; i < n; i++) if (X[i] > X[anchors[anchors.length - 1]] + dl) anchors.push(i);
    if (anchors[anchors.length - 1] !== n - 1) anchors.push(n - 1);
  } else for (let i = 1; i < n; i++) anchors.push(i);
  let robust = new Array(n).fill(1);
  const fit = new Array(n).fill(0);
  for (let it = 0; it <= iters; it++) {
    let lo = 0;
    for (const i of anchors) {
      const x0 = X[i];
      while (lo + r < n && X[lo + r] - x0 < x0 - X[lo]) lo++;
      const hiI = lo + r - 1;
      const h = Math.max(x0 - X[lo], X[hiI] - x0) || 1e-12;
      let sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0;
      for (let j = lo; j <= hiI; j++) {
        // Multiplicar y no `**`: es el bucle que más cuesta (anclas × vecinos × pasadas).
        const x = X[j], u = Math.abs(x - x0) / h, c = 1 - u * u * u;
        const w = u < 1 ? c * c * c * robust[j] : 0, wx = w * x;
        sw += w; swx += wx; swy += w * Y[j]; swxx += wx * x; swxy += wx * Y[j];
      }
      const den = sw * swxx - swx * swx;
      fit[i] = Math.abs(den) < 1e-12 ? swy / (sw || 1) : ((swxx * swy - swx * swxy) + (sw * swxy - swx * swy) * x0) / den;
    }
    // Entre anclas: interpolación lineal (mismo x → mismo valor).
    for (let a = 0; a < anchors.length - 1; a++) {
      const i0 = anchors[a], i1 = anchors[a + 1];
      for (let i = i0 + 1; i < i1; i++) {
        const span = X[i1] - X[i0];
        fit[i] = span ? fit[i0] + ((fit[i1] - fit[i0]) * (X[i] - X[i0])) / span : fit[i0];
      }
    }
    const res = pts.map(([, y], i) => Math.abs(y - fit[i]));
    const m = median(res) || 1e-12;
    robust = res.map((e) => { const u = e / (6 * m); return u < 1 ? (1 - u * u) ** 2 : 0; });
  }
  return (anchorsOnly ? anchors : [...pts.keys()]).map((i) => [pts[i][0], fit[i]]);
}
