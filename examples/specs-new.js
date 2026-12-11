// Los tipos que llegaron en los últimos aportes (dumbbell, bump, spark, rail,
// waffle, ribbon, alluvial, dendrogram, dotplot) y la dispersión simple.
// Datos ILUSTRATIVOS.
const SRC = 'datos ilustrativos';

// Esperanza de vida (años) por sexo.
const vida = [
  ['1992', 71.4, 77.6], ['2002', 74.4, 80.4], ['2012', 76.1, 81.6], ['2017', 77.3, 82.1], ['2024', 78.6, 83.4],
].flatMap(([censo, h, m]) => [{ censo, sexo: 'Hombres', años: h }, { censo, sexo: 'Mujeres', años: m }]);

// Exportaciones por región: puesto de cada una año a año.
const expo = {
  Biobío: [610, 640, 655, 690, 720], Maule: [420, 470, 520, 560, 610], Araucanía: [380, 390, 400, 395, 420],
  'Los Lagos': [500, 480, 510, 540, 560], Ñuble: [300, 340, 390, 470, 580]
};
const bump = Object.entries(expo).flatMap(([region, v]) => v.map((usd, i) => ({ año: 2021 + i, region, usd })));

// Ventas mensuales de una sucursal (sparkline).
const meses = ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12'];
const spark = meses.map((mes, i) => ({ mes, ventas: Math.round(118 + i * 3 + Math.sin(i / 1.6) * 12) }));

// Una fila de una distribución comunal (rail).
const rail = [{ comuna: 'Concepción', valor: 11.8, min: 4.2, max: 31.5, q1: 9.1, q3: 17.4, med: 12.6, region: 14.9, menor: 'Vitacura', mayor: 'Colchane' }];

// Viviendas por material del muro (waffle).
const waffle = [['Albañilería', 41], ['Hormigón', 23], ['Madera', 19], ['Tabique', 11], ['Adobe', 6]].map(([material, viviendas]) => ({ material, viviendas }));

// Población por provincia en cada censo (cinta).
const provincias = {
  1907: [['Concepción', 98], ['Arauco', 61], ['Biobío', 88], ['Ñuble', 166]],
  1952: [['Concepción', 284], ['Arauco', 72], ['Biobío', 136], ['Ñuble', 243]],
  1992: [['Concepción', 812], ['Arauco', 147], ['Biobío', 334], ['Ñuble', 405]],
  2017: [['Concepción', 1001], ['Arauco', 167], ['Biobío', 396], ['Ñuble', 481]],
};
const cinta = Object.entries(provincias).flatMap(([censo, ps]) => ps.map(([provincia, miles]) => ({ censo, provincia, miles })));

// Matrícula por área en cada año (alluvial).
const areas = { Tecnología: [14, 20, 26, 31], Salud: [24, 26, 27, 27], Educación: [22, 18, 16, 14], Administración: [22, 21, 19, 18], Humanidades: [18, 15, 12, 10] };
const aluvial = Object.entries(areas).flatMap(([area, v]) => v.map((miles, i) => ({ año: String(2010 + i * 5), area, miles })));

// Árbol ya calculado (dendrograma): regiones por perfil productivo.
const arbol = [
  { id: 'raíz', parent: null, h: 9.2 },
  { id: 'sur', parent: 'raíz', h: 5.1 }, { id: 'centro', parent: 'raíz', h: 6.4 },
  { id: 'forestal', parent: 'sur', h: 2.3 }, { id: 'agro', parent: 'centro', h: 3.0 },
  { id: 'Biobío', parent: 'forestal', h: 0 }, { id: 'Araucanía', parent: 'forestal', h: 0 }, { id: 'Los Ríos', parent: 'sur', h: 0 },
  { id: 'Ñuble', parent: 'agro', h: 0 }, { id: 'Maule', parent: 'agro', h: 0 }, { id: 'Los Lagos', parent: 'centro', h: 0 },
];

// Tiempo de traslado por comuna (dotplot).
const comunas = ['Concepción', 'Talcahuano', 'Hualpén', 'San Pedro', 'Chiguayante', 'Penco', 'Tomé', 'Coronel', 'Lota', 'Hualqui', 'Florida', 'Santa Juana', 'Arauco', 'Lebu', 'Cañete', 'Los Ángeles', 'Nacimiento', 'Mulchén', 'Chillán', 'San Carlos', 'Bulnes', 'Quillón', 'Yungay', 'Coelemu'];
const MIN = [22, 31, 27, 35, 29, 33, 41, 38, 44, 36, 47, 52, 49, 61, 55, 40, 46, 51, 34, 43, 39, 45, 48, 50];
const traslado = comunas.map((comuna, i) => ({ comuna, minutos: MIN[i] }));

// Ingreso y escolaridad por comuna (dispersión).
const ESC = [13.8, 11.9, 12.4, 13.1, 13.5, 11.2, 10.6, 10.9, 10.1, 9.8, 9.4, 9.1, 10.2, 9.6, 9.9, 11.7, 10.4, 9.7, 12.3, 10.5, 9.9, 9.5, 9.3, 9.0];
const disp = comunas.map((comuna, i) => ({ comuna, escolaridad: ESC[i], ingreso: Math.round(120 + ESC[i] * 78 + ((i * 53) % 90) - 45) }));

export const newGallery = [
  {
    id: 'pesas-sexo', section: 'Comparar',
    name: 'Dos valores por fila (dumbbell)', nameEn: 'Two values per row (dumbbell)',
    note: 'Una fila por censo, un punto por sexo y la distancia entre ambos. `diff` escribe la brecha al final de cada fila; nada une una fila con la siguiente.',
    noteEn: 'One row per census, one dot per sex and the distance between them. `diff` writes the gap at the end of each row; nothing joins one row to the next.',
    spec: { type: 'dumbbell', title: 'Las mujeres viven cinco años más, y la brecha se achica', subtitle: 'Esperanza de vida al nacer, años', source: SRC, data: vida, x: 'censo', y: 'años', series: 'sexo', diff: 'Mujeres − hombres', format: { decimals: 1 } },
  },
  {
    id: 'ranking-bump', section: 'Tiempo',
    name: 'Quién pasó a quién (bump)', nameEn: 'Who passed whom (bump)',
    note: 'El eje vertical es el puesto, 1 arriba. Con `highlight` una región va en el acento y las demás se apagan; ▲/▼ al final dice cuántos puestos se movió cada una.',
    noteEn: 'The vertical axis is the rank, 1 on top. With `highlight` one region takes the accent and the rest fade; ▲/▼ at the end says how many places each one moved.',
    spec: { type: 'bump', title: 'Ñuble pasó del quinto al tercer puesto exportador', subtitle: 'Puesto por exportaciones, millones de US$', source: SRC, data: bump, x: 'año', y: 'usd', series: 'region', highlight: 'Ñuble' },
  },
  {
    id: 'sparkline', section: 'Tiempo',
    name: 'La forma de una serie (spark)', nameEn: 'The shape of a series (spark)',
    note: 'Sin ejes ni rótulos, en su propia escala mín–máx: cabe en la celda de una tabla o junto a una cifra. Un punto marca el último valor.',
    noteEn: 'No axes or labels, on its own min–max scale: it fits a table cell or sits next to a figure. A dot marks the last value.',
    spec: { type: 'spark', title: 'Ventas mensuales, sucursal centro', data: spark, x: 'mes', y: 'ventas', fill: true, width: 320, height: 64 },
  },
  {
    id: 'riel', section: 'Tablas',
    name: 'Una fila de una distribución (rail)', nameEn: 'One row of a distribution (rail)',
    note: 'De la comuna más baja a la más alta, la banda del medio sombreada, la mediana, la regional como referencia y el valor de la fila como punto. Hecho para repetirse fila a fila.',
    noteEn: 'From the lowest commune to the highest, the middle band shaded, the median, the regional figure as a reference and the row\'s value as a dot. Made to repeat row by row.',
    spec: { type: 'rail', title: 'Concepción · pobreza, %', data: rail, value: 'valor', min: 'min', max: 'max', band: ['q1', 'q3'], median: 'med', refs: [{ field: 'region', label: 'Región' }], valueLabel: 'Concepción', minLabel: 'menor', maxLabel: 'mayor', width: 320, height: 24 },
  },
  {
    id: 'waffle-viviendas', section: 'Partes de un todo',
    name: 'Una cifra como cantidad de cosas (waffle)', nameEn: 'A count as a number of things (waffle)',
    note: 'Cien cuadrados, uno por cada 1 % de las viviendas: la parte se lee como una cantidad, no sólo como una proporción.',
    noteEn: 'A hundred squares, one per 1% of homes: the part reads as an amount, not only a share.',
    spec: { type: 'waffle', title: 'Cuatro de cada diez viviendas son de albañilería', subtitle: 'Viviendas por material del muro, %', source: SRC, data: waffle, series: 'material', value: 'viviendas' },
  },
  {
    id: 'cinta-provincias', section: 'Partes de un todo',
    name: 'Muchas partes por fila (ribbon)', nameEn: 'Many parts per row (ribbon)',
    note: 'Cada censo es un todo partido en sus provincias, con el nombre dentro de cada parte. Sin leyenda ni un color por parte: los tonos alternan.',
    noteEn: 'Each census is a whole split into its provinces, with the name inside each part. No legend and no color per part: tones alternate.',
    spec: { type: 'ribbon', title: 'Concepción pasó de un cuarto a la mitad de la población', subtitle: 'Población por provincia, % de cada censo; el total, en miles', source: SRC, data: cinta, row: 'censo', label: 'provincia', value: 'miles', scale: 'share' },
  },
  {
    id: 'aluvial-matricula', section: 'Redes y flujos',
    name: 'Cómo cambia una composición (alluvial)', nameEn: 'How a composition shifts (alluvial)',
    note: 'Una columna por año; cada área es una cinta que crece o se achica. Las cintas nunca cambian de categoría: no afirma que alguien se cambió de área (eso es un sankey).',
    noteEn: 'One column per year; each area is a ribbon that grows or shrinks. Ribbons never switch category: it does not claim anyone changed areas (that is a sankey).',
    spec: { type: 'alluvial', title: 'Tecnología pasó de la menor a la mayor matrícula', subtitle: 'Matrícula por área, % del total', source: SRC, data: aluvial, x: 'año', y: 'miles', series: 'area', scale: 'share' },
  },
  {
    id: 'dendrograma', section: 'Relaciones',
    name: 'Cómo se agrupan (dendrogram)', nameEn: 'How things group (dendrogram)',
    note: 'El árbol llega calculado (filas id, parent, altura). `cut` corta a una altura y cada grupo toma su color, nombrado junto a sus hojas.',
    noteEn: 'The tree comes in computed (rows id, parent, height). `cut` cuts at a height and each group takes its color, named along its leaves.',
    spec: { type: 'dendrogram', title: 'Las regiones del sur se agrupan por su perfil forestal', subtitle: 'Distancia entre perfiles productivos', source: SRC, data: arbol, id: 'id', parent: 'parent', heightField: 'h', cut: 4, xLabel: 'Altura de unión' },
  },
  {
    id: 'dotplot-traslado', section: 'Distribuciones',
    name: 'Cada cosa sigue siendo una (dotplot)', nameEn: 'Each thing stays one thing (dotplot)',
    note: 'Un histograma donde cada comuna es un punto: se puede señalar, nombrar y destacar. `refLines` marca un valor de referencia sin que sea un punto más.',
    noteEn: 'A histogram where each commune is a dot: it can be pointed at, named and highlighted. `refLines` marks a reference value without making it one more dot.',
    spec: { type: 'dotplot', title: 'En Lebu el traslado al trabajo dura casi el triple que en Concepción', subtitle: 'Minutos de traslado, mediana por comuna', source: SRC, data: traslado, x: 'minutos', label: 'comuna', bin: 4, highlight: 'Lebu', refLines: [{ x: 42, label: 'Región' }] },
  },
  {
    id: 'dispersion', section: 'Relaciones',
    name: 'Relación entre dos medidas (scatter)', nameEn: 'Two measures (scatter)',
    note: 'Un punto por comuna. Con `label` y `highlight` se nombra la que importa y el resto queda de contexto.',
    noteEn: 'One dot per commune. With `label` and `highlight` the one that matters is named and the rest is context.',
    spec: { type: 'scatter', title: 'Más años de escolaridad, más ingreso', subtitle: 'Por comuna; ingreso mensual, miles de pesos', source: SRC, data: disp, x: 'escolaridad', y: 'ingreso', label: 'comuna', highlight: 'Concepción' },
  },
];

