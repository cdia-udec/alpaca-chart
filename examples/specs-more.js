// Ejemplos de tiempo (slider), facetas, escala log, bandas e intervalos de
// confianza y temas JSON. Datos ILUSTRATIVOS, deterministas.
import { ventasMensuales, exportaciones, reclamos } from './specs.js';

const SRC = 'datos ilustrativos';

// Generador pseudoaleatorio con semilla (LCG + Box-Muller).
function rng(seed) {
  let s = seed % 2147483647 || 1;
  const u = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return { u, n: () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()) };
}

// Exportaciones por año (2018–2025): minería cae en participación.
export const exportacionesAnuales = [];
for (let y = 2018; y <= 2025; y++) {
  for (const r of exportaciones) {
    const k = y - 2025;
    const T = { Litio: 0.22, Cerezas: 0.14, Arándanos: 0.08, Salmón: 0.06, Cobre: -0.045, Celulosa: -0.03, Hierro: -0.06, Vino: -0.04, 'Harina de pescado': -0.07, Químicos: 0.05 };
    const trend = T[r.producto] ?? (r.sector === 'Minería' ? -0.02 : 0.02);
    exportacionesAnuales.push({ año: y, sector: r.sector, producto: r.producto, valor: +(r.valor * Math.exp(trend * k)).toFixed(2) });
  }
}
const cobre = (y) => exportacionesAnuales.filter((r) => r.año === y && r.producto === 'Cobre')[0].valor;
const totalAño = (y) => exportacionesAnuales.filter((r) => r.año === y).reduce((a, r) => a + r.valor, 0);
const shareCobre = (y) => Math.round((cobre(y) / totalAño(y)) * 100);

// Usuarios de una app (crecimiento exponencial) para la escala log.
const R1 = rng(11);
export const usuarios = [];
for (let m = 0; m < 48; m++) {
  const mes = `${2022 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
  usuarios.push({ mes, plataforma: 'App móvil', usuarios: Math.round(800 * Math.exp(0.105 * m) * (1 + 0.06 * R1.n())) });
  usuarios.push({ mes, plataforma: 'Sitio web', usuarios: Math.round(5200 * Math.exp(0.035 * m) * (1 + 0.05 * R1.n())) });
}
const appX = Math.round(usuarios.filter((r) => r.plataforma === 'App móvil').at(-1).usuarios / usuarios.filter((r) => r.plataforma === 'App móvil')[0].usuarios);

// Tiempos de espera por hora (muchas observaciones por hora → banda de confianza).
const R2 = rng(5);
export const esperas = [];
for (let h = 8; h <= 20; h++) for (let k = 0; k < 25; k++) {
  esperas.push({ hora: h, dia: 'Laboral', minutos: Math.max(1, 10 + 9 * Math.exp(-((h - 10) ** 2) / 4) + 11 * Math.exp(-((h - 18) ** 2) / 3) + 4 * R2.n()) });
  esperas.push({ hora: h, dia: 'Fin de semana', minutos: Math.max(1, 8 + 6 * Math.exp(-((h - 13) ** 2) / 8) + 3 * R2.n()) });
}

// Encuesta de satisfacción por sede (para barplot con IC y countplot).
const R3 = rng(23);
const sedes = ['Concepción', 'Talcahuano', 'Chillán', 'Los Ángeles'];
export const encuesta = [];
sedes.forEach((s, i) => {
  for (let k = 0; k < 60 - i * 8; k++) {
    const canal = k % 3 === 0 ? 'Teléfono' : 'Presencial';
    encuesta.push({ sede: s, canal, nota: Math.max(1, Math.min(7, 5.6 - i * 0.35 + (canal === 'Teléfono' ? -0.4 : 0) + 0.9 * R3.n())) });
  }
});
const meanBy = (s) => { const v = encuesta.filter((r) => r.sede === s).map((r) => r.nota); return v.reduce((a, b) => a + b, 0) / v.length; };
const fmt1 = (v) => v.toFixed(1).replace('.', ',');

const ultimo = ventasMensuales.filter((r) => r.mes === '2025-12');

export const moreGallery = [
  {
    id: 'slider-rango',
    section: 'Tiempo',
    name: 'Slider de rango',
    note: 'En series de tiempo, `slider: true` agrega un slider de rango: arrastra los extremos para acercarte a un periodo.',
    spec: { type: 'line', slider: true, title: 'Biobío sigue liderando, pero Ñuble acorta la distancia', subtitle: 'Ventas mensuales por región, millones de pesos', source: SRC, data: ventasMensuales, x: 'mes', y: 'ventas', series: 'region' },
  },
  {
    id: 'slider-periodo',
    section: 'Tiempo',
    name: 'Periodo con botones y play',
    note: '`time: "año"` muestra un año a la vez (el último, por defecto). Los controles son opcionales: `slider: true` los agrega: botones si hay pocos periodos, un slider mínimo si hay muchos. `slider: "buttons"` o `"slider"` fuerzan uno; `play: false` quita el play.',
    spec: { type: 'treemap', slider: true, title: `El cobre bajó de ${shareCobre(2018)}% a ${shareCobre(2025)}% de las exportaciones`, subtitle: 'Exportaciones por sector y producto, miles de millones de US$', source: SRC, data: exportacionesAnuales, path: ['sector', 'producto'], value: 'valor', time: 'año' },
  },
  {
    id: 'treemap-cambio',
    section: 'Tiempo',
    name: 'Treemap por variación',
    note: 'Con `time`, cada rectángulo muestra su participación y su variación frente al año anterior; `colorBy: "change"` pinta el crecimiento en tono frío y la caída en tono cálido.',
    spec: { type: 'treemap', slider: 'buttons', play: false, title: 'El litio y las cerezas crecen más rápido que el resto', subtitle: 'Exportaciones por sector y producto, variación anual', source: SRC, data: exportacionesAnuales, path: ['sector', 'producto'], value: 'valor', time: 'año', colorBy: 'change' },
  },
  {
    id: 'facetas',
    section: 'Tiempo',
    name: 'Paneles (facet)',
    note: '`facet: "region"` hace un panel por región con la misma escala y los mismos colores (col / col_wrap de seaborn). Mejor que muchas líneas enredadas.',
    spec: { type: 'area', title: 'Las tres regiones crecen, Ñuble desde una base menor', subtitle: 'Ventas mensuales, millones de pesos', source: SRC, data: ventasMensuales, x: 'mes', y: 'ventas', facet: 'region', columns: 3 },
  },
  {
    id: 'log',
    section: 'Tiempo',
    name: 'Escala logarítmica',
    note: '`yScale: "log"`: crecimientos exponenciales se ven como rectas y se comparan tasas, no niveles. Marcas 1-2-5 sin décadas vacías.',
    spec: { type: 'line', title: `Los usuarios de la app se multiplicaron por ${appX} en cuatro años`, subtitle: 'Usuarios activos mensuales, escala logarítmica', source: SRC, data: usuarios, x: 'mes', y: 'usuarios', series: 'plataforma', yScale: 'log' },
  },
  {
    id: 'banda',
    section: 'Distribuciones',
    name: 'Línea con banda de confianza',
    note: '`ci: true` (seaborn lineplot): con varias observaciones por x, dibuja la media y su intervalo de 95%. También `errorbar: "sd"`.',
    spec: { type: 'line', title: 'Entre semana la espera tiene dos peaks: 10:00 y 18:00', subtitle: 'Minutos de espera promedio por hora, con intervalo de confianza de 95%', source: SRC, data: esperas, x: 'hora', y: 'minutos', series: 'dia', ci: true, xLabel: 'Hora del día' },
  },
  {
    id: 'barplot',
    section: 'Distribuciones',
    name: 'Barplot con intervalo',
    note: '`type: "barplot"` (o `ci: true`): media por categoría con barras de error. El tooltip muestra el intervalo.',
    spec: { type: 'barplot', title: `Concepción tiene la mejor nota de satisfacción: ${fmt1(meanBy('Concepción'))}`, subtitle: 'Nota promedio (1 a 7) por sede y canal, intervalo de 95%', source: SRC, data: encuesta, x: 'sede', y: 'nota', series: 'canal', sort: 'none' },
  },
  {
    id: 'countplot',
    section: 'Comparar',
    name: 'Countplot',
    note: '`type: "countplot"` cuenta filas por categoría, sin agregar antes.',
    spec: { type: 'countplot', title: `Concepción concentra ${encuesta.filter((r) => r.sede === 'Concepción').length} de ${encuesta.length} respuestas`, subtitle: 'Respuestas de la encuesta por sede', source: SRC, data: encuesta, x: 'sede' },
  },
  {
    id: 'escala-texto',
    section: 'Configuración',
    name: 'Fuente y escala de texto',
    note: '`font: "Poppins"` y `textScale: 1.6` agrandan todo el texto para una presentación; el layout se recalcula. `configure({ font, textScale })` lo fija para todos los gráficos.',
    spec: { type: 'line', title: 'Ñuble crece más rápido que el resto del sur', subtitle: 'Ventas mensuales, millones de pesos', source: SRC, data: ventasMensuales, x: 'mes', y: 'ventas', series: 'region', font: 'Poppins', textScale: 1.6 },
  },
  {
    id: 'formato-16x9',
    section: 'Configuración',
    name: 'Formato 16:9 (lámina)',
    note: '`aspect: "16:9"` deja el SVG entero (título, leyenda y fuente incluidos) en 960×540 para una lámina; el trazado llena lo que queda. También `"4:3"`, `"1:1"`, `"4:5"` o cualquier `"W:H"`.',
    spec: { type: 'bar', title: 'Casi tres de cada diez reclamos son por retrasos en la entrega', subtitle: 'Reclamos recibidos por motivo, enero a junio', source: SRC, data: reclamos, x: 'servicio', y: 'casos', highlight: 'Retraso en la entrega del pedido', aspect: '16:9' },
  },
  {
    id: 'formato-reel',
    section: 'Configuración',
    name: 'Formato reel (9:16)',
    note: 'El mismo gráfico con `aspect: "reel"` (540×960) para una historia o un reel: texto más grande, el nombre de cada categoría sobre su barra y barras más gruesas que llenan el alto.',
    spec: { type: 'bar', title: 'Casi tres de cada diez reclamos son por retrasos en la entrega', subtitle: 'Reclamos recibidos por motivo, enero a junio', source: SRC, data: reclamos, x: 'servicio', y: 'casos', highlight: 'Retraso en la entrega del pedido', aspect: 'reel' },
  },
  {
    id: 'tema-json',
    section: 'Configuración',
    name: 'Tema 100% JSON',
    note: 'Colores, tipografía, grosor de líneas, radios y ejes se configuran con un objeto JSON. `palette` acepta un nombre ("okabe-ito", "tableau10", "udec") o una lista de colores; `validatePalette()` la revisa.',
    spec: {
      type: 'bar', title: 'Biobío y Araucanía suman la mitad de las ventas del sur', subtitle: 'Ventas por región y canal, 2025', source: SRC,
      data: ultimo.flatMap((r) => [{ region: r.region, canal: 'Tienda', ventas: Math.round(r.ventas * 0.6) }, { region: r.region, canal: 'Online', ventas: Math.round(r.ventas * 0.4) }]),
      x: 'region', y: 'ventas', series: 'canal', stack: true,
      theme: { extends: 'papel', categorical: 'okabe-ito', surface: '#FFFFFF', type: { title: 22, titleWeight: 700 }, marks: { barRadius: 8, barMax: 44 } },
    },
  },
];
