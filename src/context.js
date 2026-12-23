// Contexto de dibujo: valores globales que plot() fija mientras dibuja un
// gráfico (todo es sincrónico, así que no hay mezcla entre gráficos).
// `locale`: el del gráfico, para los mensajes de error.
// `noX` / `noY`: un panel interior no repite los rótulos del eje que comparte.
// `noCats`: ni los nombres de las filas (barras horizontales, mapa de calor).
export const ctx = { textScale: 1, noX: false, noY: false, noCats: false, locale: undefined };

/** Ejecuta fn con un contexto temporal y lo restaura después. */
export function withContext(values, fn) {
  const prev = { ...ctx };
  Object.assign(ctx, values);
  try { return fn(); } finally { Object.assign(ctx, prev); }
}
