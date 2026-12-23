// Los tipos y variantes nuevos: cascada, Pareto, embudo, Likert, Marimekko,
// slope con valores, streamgraph, crestas, forest, hexágonos, cuadrantes,
// calendario, icicle y subplots. Datos ILUSTRATIVOS.
const SRC = 'datos ilustrativos';
const meses = (a, n = 12) => Array.from({ length: n }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}`);

// Generador determinista: la galería sale idéntica en cada build.
const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// Del ingreso al resultado, millones de pesos.
const resultado = [['Ventas', 1840], ['Devoluciones', -95], ['Costo de ventas', -870], ['Sueldos', -410], ['Arriendo', -120], ['Otros ingresos', 65]]
  .map(([partida, monto]) => ({ partida, monto }));

// Reclamos por causa.
const reclamos = [['Entrega tardía', 412], ['Producto dañado', 268], ['Cobro errado', 141], ['Talla equivocada', 74], ['Mala atención', 46], ['Sitio caído', 31], ['Otros motivos', 28]]
  .map(([causa, casos]) => ({ causa, casos }));

// Del aviso al contrato.
const seleccion = [['Vieron el aviso', 4200], ['Postularon', 1180], ['Pasaron el filtro', 390], ['Entrevista', 120], ['Contratados', 34]]
  .map(([etapa, personas]) => ({ etapa, personas }));

// Encuesta de clima: respuestas por afirmación.
const ESCALA = ['Muy en desacuerdo', 'En desacuerdo', 'Neutral', 'De acuerdo', 'Muy de acuerdo'];
const encuesta = Object.entries({
  'Mi jefatura me escucha': [6, 12, 18, 41, 23],
  'Tengo las herramientas que necesito': [9, 21, 17, 38, 15],
  'Sé qué se espera de mí': [3, 7, 11, 45, 34],
  'El sueldo es justo': [24, 31, 19, 20, 6],
  'Recomendaría trabajar aquí': [8, 13, 24, 36, 19],
}).flatMap(([afirmacion, v]) => v.map((personas, i) => ({ afirmacion, respuesta: ESCALA[i], personas })));

// Generación eléctrica por zona y fuente, GWh.
const FUENTES = ['Solar', 'Hidráulica', 'Eólica', 'Térmica'];
const energia = Object.entries({ Norte: [420, 15, 160, 210], Centro: [180, 260, 60, 150], Sur: [30, 390, 140, 80], Austral: [4, 46, 38, 52] })
  .flatMap(([zona, v]) => v.map((gwh, i) => ({ zona, fuente: FUENTES[i], gwh })));

// Uso de internet en el hogar, dos encuestas.
const internet = Object.entries({ Metropolitana: [79, 91], Biobío: [66, 85], Araucanía: [48, 77], 'Los Lagos': [57, 79], Maule: [51, 72] })
  .flatMap(([region, [a, b]]) => [{ año: 2017, region, hogares: a }, { año: 2024, region, hogares: b }]);

// Escuchas por género musical, miles de horas al mes.
const escuchas = ['Urbano', 'Pop', 'Rock', 'Folclor', 'Clásica'].flatMap((genero, g) => {
  const [base, alza, onda] = [[40, 3.1, 14], [95, 0.3, 18], [88, -1.4, 12], [24, 0.2, 16], [15, 0.1, 4]][g];
  return [...meses(2023), ...meses(2024), ...meses(2025)].map((mes, i) => ({ mes, genero, horas: Math.round(base + alza * i + onda * Math.sin(i / 1.9 + g * 1.7)) }));
});

// Temperatura máxima diaria por mes, °C.
const temperaturas = meses(2025).flatMap((mes, m) => {
  const r = rng(101 + m * 37), media = 17.5 + 6.2 * Math.cos((m - 0.4) * Math.PI / 6);
  return Array.from({ length: 30 }, () => ({ mes: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][m], maxima: +(media + normal(r) * 2.1).toFixed(1) }));
});

// Efecto de una tutoría en cada escuela: diferencia en puntos e intervalo 95 %.
const efectos = [['Escuela A', 6.2, 1.1, 11.3, 84], ['Escuela B', 2.4, -3.6, 8.4, 61], ['Escuela C', 8.9, 4.8, 13.0, 128], ['Escuela D', -1.3, -8.1, 5.5, 47], ['Escuela E', 5.1, 1.9, 8.3, 206], ['Escuela F', 3.8, -0.4, 8.0, 119]]
  .map(([escuela, puntos, bajo, alto, alumnos]) => ({ escuela, puntos, bajo, alto, alumnos }));

// Viajes: distancia y duración (miles de puntos).
const viajes = (() => {
  const r = rng(7);
  return Array.from({ length: 4000 }, () => { const km = Math.exp(1.45 + 0.55 * normal(r)); return { km: +km.toFixed(2), minutos: +Math.max(2, 6 + km * 2.5 + normal(r) * (2.5 + km * 0.35)).toFixed(1) }; }).filter((v) => v.km < 16 && v.minutos < 50);
})();

// Sucursales: margen y crecimiento.
const sucursales = [['Concepción', 24, 6], ['Talcahuano', 19, -2], ['Chillán', 15, 14], ['Los Ángeles', 21, 11], ['Temuco', 12, 9], ['Valdivia', 17, 3], ['Osorno', 9, -4], ['Puerto Montt', 26, 13], ['Curicó', 11, 2], ['Talca', 18, 8], ['Coronel', 8, 12], ['Angol', 22, 1]]
  .map(([sucursal, margen, crecimiento]) => ({ sucursal, margen, crecimiento }));

// Préstamos diarios de una biblioteca: baja en verano, cierra los domingos.
const prestamos = (() => {
  const r = rng(29), out = [];
  for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2026, 0, 1); t += 864e5) {
    const d = new Date(t), dow = d.getUTCDay(), m = d.getUTCMonth();
    if (dow === 0) continue;
    const mes = [40, 18, 95, 130, 145, 160, 85, 140, 120, 150, 170, 110][m];
    out.push({ dia: d.toISOString().slice(0, 10), préstamos: Math.round(mes * (dow === 6 ? 0.45 : 1) * (0.85 + r() * 0.3)) });
  }
  return out;
})();

// Presupuesto por área, unidad y destino, millones de pesos.
const presupuesto = [
  ['Docencia', 'Pregrado', 'Honorarios', 310], ['Docencia', 'Pregrado', 'Laboratorios', 145], ['Docencia', 'Postgrado', 'Becas', 160], ['Docencia', 'Postgrado', 'Honorarios', 90],
  ['Investigación', 'Proyectos', 'Equipos', 210], ['Investigación', 'Proyectos', 'Personal', 180], ['Investigación', 'Publicaciones', 'Traducción', 35],
  ['Gestión', 'Edificios', 'Mantención', 120], ['Gestión', 'Edificios', 'Energía', 85], ['Gestión', 'Sistemas', 'Licencias', 70],
].map(([area, unidad, destino, monto]) => ({ area, unidad, destino, monto }));

// Ventas por mes y zona, con meta por zona.
const ventas = ['Norte', 'Centro', 'Sur'].flatMap((zona, z) => meses(2025).map((mes, i) => ({ mes, zona, ventas: Math.round([62, 88, 54][z] + [1.2, 0.4, 3.4][z] * i + 6 * Math.sin(i / 1.4 + z)), meta: [70, 95, 65][z] })));

export const variantsGallery = [
  {
    id: 'cascada', section: 'Comparar',
    name: 'Cómo se llega a un total (waterfall)', nameEn: 'How a total builds up (waterfall)',
    note: 'Cada barra parte donde terminó la anterior: se ve cuánto suma o resta cada paso. El total del final se agrega solo.',
    noteEn: 'Each bar starts where the last one ended, so you see how much every step adds or takes away. The final total is added for you.',
    spec: { type: 'waterfall', title: 'El costo de ventas se lleva casi la mitad del ingreso', subtitle: 'Millones de pesos, 2025', source: SRC, data: resultado, x: 'partida', y: 'monto', totalLabel: 'Resultado' },
  },
  {
    id: 'pareto', section: 'Comparar',
    name: 'Las pocas causas que pesan (Pareto)', nameEn: 'The few causes that matter (Pareto)',
    note: 'Barras de mayor a menor y la suma acumulada, en un solo eje de 0 a 100 %. `pareto: 80` marca ese nivel y apaga las causas que quedan después.',
    noteEn: 'Bars from largest to smallest plus the running total, on one axis from 0 to 100%. `pareto: 80` marks that level and mutes the causes past it.',
    spec: { type: 'bar', title: 'Tres causas explican ocho de cada diez reclamos', subtitle: 'Reclamos de 2025, % del total', source: SRC, data: reclamos, x: 'causa', y: 'casos', pareto: 80 },
  },
  {
    id: 'embudo', section: 'Comparar',
    name: 'Embudo por etapas (funnel)', nameEn: 'Funnel by stage',
    note: 'Las etapas van en el orden dado, con la cifra, su parte de la primera y su parte de la anterior.',
    noteEn: 'Stages keep the given order, each with its figure, its share of the first and its share of the previous one.',
    spec: { type: 'funnel', title: 'Uno de cada 35 postulantes queda contratado', subtitle: 'Personas en cada etapa de la selección', source: SRC, data: seleccion, x: 'etapa', y: 'personas' },
  },
  {
    id: 'likert', section: 'Comparar',
    name: 'Respuestas en una escala (Likert)', nameEn: 'Answers on a scale (Likert)',
    note: '`stack: "diverging"` pone el desacuerdo a la izquierda del cero y el acuerdo a la derecha, con el neutro partido en dos. `order` da la escala de un extremo al otro.',
    noteEn: '`stack: "diverging"` puts disagreement left of zero and agreement right of it, with the neutral answer split in two. `order` gives the scale from one end to the other.',
    spec: { type: 'bar', stack: 'diverging', title: 'El sueldo es lo único con más desacuerdo que acuerdo', subtitle: '% de las respuestas de cada afirmación', source: SRC, data: encuesta, x: 'afirmacion', y: 'personas', series: 'respuesta', order: ESCALA },
  },
  {
    id: 'marimekko', section: 'Comparar',
    name: 'Tamaño y composición (Marimekko)', nameEn: 'Size and composition (Marimekko)',
    note: 'El ancho de cada columna es su total y el alto de cada segmento, su parte: el área compara todo con todo.',
    noteEn: 'Each column is as wide as its total and each segment as tall as its share, so areas compare across the whole chart.',
    spec: { type: 'marimekko', title: 'El norte genera con sol; el sur, con agua', subtitle: 'Generación por zona y fuente, GWh', source: SRC, data: energia, x: 'zona', y: 'gwh', series: 'fuente' },
  },
  {
    id: 'pendiente', section: 'Tiempo',
    name: 'Antes y después (slope)', nameEn: 'Before and after (slope)',
    note: 'Dos momentos y una línea por serie, con el valor en cada extremo. `scale: "rank"` muestra el puesto en vez del valor.',
    noteEn: 'Two moments and one line per series, with the value at each end. `scale: "rank"` shows the position instead of the value.',
    spec: { type: 'slope', title: 'La Araucanía casi alcanzó a Los Lagos', subtitle: 'Hogares con internet, %', source: SRC, data: internet, x: 'año', y: 'hogares', series: 'region', highlight: 'Araucanía', format: { suffix: '%' } },
  },
  {
    id: 'corriente', section: 'Tiempo',
    name: 'Áreas en torno a un eje (streamgraph)', nameEn: 'Areas around an axis (streamgraph)',
    note: 'El grosor de cada franja es su valor. Sirve para ver qué crece y qué se achica, no para leer cifras: por eso no lleva eje vertical.',
    noteEn: 'The thickness of each band is its value. It shows what grows and what shrinks, not exact figures, so there is no vertical axis.',
    spec: { type: 'streamgraph', title: 'La música urbana pasó de tercera a primera', subtitle: 'Miles de horas de escucha al mes', source: SRC, data: escuchas, x: 'mes', y: 'horas', series: 'genero' },
  },
  {
    id: 'icicle', section: 'Partes de un todo',
    name: 'Jerarquía en columnas (icicle)', nameEn: 'Hierarchy in columns (icicle)',
    note: 'La misma jerarquía de un sunburst, con cada nivel en una columna: los nombres largos caben y los altos se comparan.',
    noteEn: 'The hierarchy of a sunburst with one column per level: long names fit and heights compare.',
    spec: { type: 'icicle', title: 'La docencia usa la mitad del presupuesto', subtitle: 'Millones de pesos por área, unidad y destino', source: SRC, data: presupuesto, path: ['area', 'unidad', 'destino'], value: 'monto' },
  },
  {
    id: 'crestas', section: 'Distribuciones',
    name: 'Una distribución por fila (ridgeline)', nameEn: 'One distribution per row (ridgeline)',
    note: 'Una curva por mes en un mismo eje. El color sigue a la mediana y la marca corta la señala; los meses se ordenan solos.',
    noteEn: 'One curve per month on a shared axis. Color follows the median, which the short tick marks; months sort themselves.',
    spec: { type: 'ridgeline', title: 'Las máximas bajan de 24 a 12 grados entre febrero y julio', subtitle: 'Días de 2025 según su temperatura máxima', source: SRC, data: temperaturas, x: 'maxima', y: 'mes', xLabel: 'Temperatura máxima, °C' },
  },
  {
    id: 'forest', section: 'Distribuciones',
    name: 'Efectos con su intervalo (forest)', nameEn: 'Effects with intervals (forest)',
    note: 'Una fila por estudio: el cuadrado crece con el peso (`size`), la línea es el intervalo y las cifras van a la derecha. Si el intervalo cruza el cero, el efecto no se distingue de nada.',
    noteEn: 'One row per study: the square grows with its weight (`size`), the line is the interval and the figures sit on the right. An interval that crosses zero cannot be told apart from no effect.',
    spec: { type: 'forest', title: 'La tutoría mejora el puntaje con claridad en tres de seis escuelas', subtitle: 'Diferencia en puntos e intervalo de 95 %', source: SRC, data: efectos, x: 'escuela', y: 'puntos', band: { lower: 'bajo', upper: 'alto' }, size: 'alumnos', format: { decimals: 1 } },
  },
  {
    id: 'hexagonos', section: 'Relaciones',
    name: 'Miles de puntos por celda (hexbin)', nameEn: 'Thousands of points by cell (hexbin)',
    note: 'Con miles de puntos una dispersión se vuelve una mancha. Aquí cada hexágono cuenta los que caen dentro.',
    noteEn: 'With thousands of points a scatter turns into a blot. Here each hexagon counts the ones that fall inside.',
    spec: { type: 'hexbin', title: 'Lo más común es un viaje de 3 km en un cuarto de hora', subtitle: 'Viajes por celda de distancia y duración', source: SRC, data: viajes, x: 'km', y: 'minutos', xLabel: 'Distancia, km', yLabel: 'Duración, minutos' },
  },
  {
    id: 'cuadrantes', section: 'Relaciones',
    name: 'Dispersión en cuadrantes', nameEn: 'Scatter in quadrants',
    note: '`quadrants` corta el plano en dos valores y nombra cada zona. Sin `x` ni `y`, corta en las medianas.',
    noteEn: '`quadrants` cuts the plane at two values and names each zone. Without `x` and `y` it cuts at the medians.',
    spec: { type: 'scatter', title: 'Puerto Montt y Los Ángeles crecen con buen margen', subtitle: 'Sucursales: margen y crecimiento anual, %', source: SRC, data: sucursales, x: 'margen', y: 'crecimiento', label: 'sucursal', labels: 12, xLabel: 'Margen, %', yLabel: 'Crecimiento, %', quadrants: { x: 16, y: 5, labels: ['Crecen con poco margen', 'Crecen y rinden', 'En revisión', 'Rinden sin crecer'] } },
  },
  {
    id: 'calendario', section: 'Flujos y números',
    name: 'Un valor por día (calendar)', nameEn: 'One value per day (calendar)',
    note: 'Una celda por día y una columna por semana. Los domingos sin dato quedan vacíos, no en cero.',
    noteEn: 'One cell per day and one column per week. Sundays without data stay empty, not at zero.',
    spec: { type: 'calendar', title: 'La biblioteca presta más en junio y noviembre, y casi nada en febrero', subtitle: 'Préstamos por día, 2025', source: SRC, data: prestamos, x: 'dia', value: 'préstamos' },
  },
  {
    id: 'subplots', section: 'Configuración',
    name: 'Varios gráficos en uno (subplots)', nameEn: 'Several charts in one (subplots)',
    note: '`plots` junta gráficos distintos en un SVG: heredan los datos, comparten colores y leyenda, y `layout` dice cuánto ocupa cada uno. `letters` los numera.',
    noteEn: '`plots` puts different charts in one SVG: they inherit the data, share colors and legend, and `layout` says how much room each takes. `letters` labels them.',
    spec: {
      type: 'subplots', title: 'El sur es la zona que más crece en el año', subtitle: 'Ventas de 2025, millones de pesos', source: SRC, data: ventas, layout: ['AA', 'BC'], letters: true,
      plots: [
        { type: 'line', x: 'mes', y: 'ventas', series: 'zona', title: 'Ventas por mes' },
        { type: 'bar', x: 'zona', y: 'ventas', aggregate: 'mean', target: 'meta', sort: 'none', title: 'Promedio mensual y meta' },
        { type: 'box', x: 'zona', y: 'ventas', title: 'Variación entre meses' },
      ],
    },
  },
];
