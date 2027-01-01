# Tableros

`dashboard(spec)` convierte datos en un tablero HTML terminado y autónomo. Todos los tableros salen en la misma plantilla Cantaria, así que se ven parecidos y funcionan igual: tú pones los datos y unas pocas frases, y la biblioteca decide el resto.

```js
import { dashboard } from 'alpaca-chart';
import { writeFileSync } from 'node:fs';

writeFileSync('ventas.html', dashboard({
  title: 'Ñuble lidera el crecimiento de ventas en el sur',    // el hallazgo principal, como oración
  subtitle: 'Ventas mensuales por región y canal, 2024–2025, millones de pesos',
  source: 'ERP comercial',
  data: ventas,                                                // con eso basta
}));
```

Con solo `data` el tablero se arma solo: encuentra el campo de tiempo, las medidas y las dimensiones, y elige los KPIs, el gráfico principal, los desgloses, los filtros y algunos hallazgos calculados de los datos. Lo que escribas tú (`kpis`, `charts`, `filters`) reemplaza lo que elegiría.

La página funciona sin JavaScript: cada gráfico se dibuja en el servidor, así que abre en cualquier navegador, se imprime y pasa a PDF. Con la versión para el navegador (en Node siempre está) suma tooltips, zoom en los mapas y filtros en vivo. En una aplicación web, `renderDashboard('#tablero', spec)` dibuja el mismo tablero dentro de un elemento.

## La plantilla

Un solo diseño para cada tablero y cada informe:

| Parte | Qué es |
|---|---|
| **Encabezado** | Bajo una línea de tinta de 3 px: el antetítulo (Tablero o Informe, la fecha de actualización, el número de gráficos), el `title` como titular, el `subtitle` y la `source`. |
| **KPIs** | Hasta 5 en una fila bajo una línea de 1,5 px, sin cajas: etiqueta, cifra, variación con flecha **y** signo (nunca solo color), el periodo de comparación y un minigráfico. |
| **Intro y lo principal** | `intro` en una columna de lectura; lo principal en una lista numerada sobre un tinte suave, cada hallazgo enlazado a su gráfico. |
| **Filtros** | Botones de 44 px de alto (una lista desplegable sobre 6 valores), fijos arriba al bajar por la página. |
| **Gráficos** | Directo sobre la página, sin tarjeta, borde ni sombra: su titular y bajada en HTML, un selector Gráfico / Tabla / Fuentes a la derecha (funciona sin JavaScript) y descargas SVG / CSV. |
| **Secciones** | En un informe, secciones numeradas: un titular que dice un hallazgo, su texto, un recuadro opcional, sus KPIs y sus gráficos. |
| **Pie** | Fuentes y notas, una vez. |

Las filas se calculan solas en una grilla de 12 columnas: el gráfico principal (la primera serie de tiempo, o `primary: true`) va a todo el ancho; tablas, flujos, cartas Gantt, calendarios y treemaps de dos niveles van solos en su fila; el resto, en pares, o tres angostos juntos. La misma entidad conserva su color en todos los gráficos. En el teléfono es una columna, con los KPIs en dos; en papel, sin filtros ni selectores y con los gráficos enteros. De noche la página es azul marino profundo.

## El tablero automático

| Rol | Cómo se encuentra | Pista en el `spec` |
|---|---|---|
| Tiempo | El primer campo de fechas o años (o uno numérico llamado año, mes, periodo…). | `time: "mes"` o `false` |
| Medidas | Campos numéricos que no son identificadores ni coordenadas (hasta 4). Tasas, promedios, precios y puntajes se promedian; el resto se suma. | `measures: ["ventas", "margen"]` |
| Dimensiones | Campos de texto con 2 a 60 valores, los más cortos primero (hasta 4). | `dimensions: ["region", "canal"]` |

Con esos roles: un KPI por medida (el último periodo frente al anterior, con su tendencia), la línea principal por la dimensión más corta, barras por cada dimensión (las 10 primeras si hay más), la segunda medida por otra dimensión, una dispersión cuando no hay tiempo y filtros en las dimensiones de hasta 8 valores. Los hallazgos van activados (`insights: true`). `auto: false` apaga todo esto. El script de la skill dice lo que eligió (`auto: time "mes" · measures … → 2 KPIs, 4 charts`).

## Spec

| Opción | Qué es |
|---|---|
| `title`, `subtitle`, `source` | El titular (un hallazgo), qué, dónde y cuándo, y de dónde salen las cifras. |
| `updated`, `note`, `kicker` | La fecha del antetítulo, una nota al pie y la primera palabra del antetítulo (por defecto Tablero / Informe). |
| `locale`, `theme`, `font`, `palette` | Para todos los gráficos (`theme: "noche"` para uno oscuro). |
| `data` | Filas compartidas. Los gráficos sin `data` las usan; los KPIs y los filtros trabajan sobre ellas. |
| `time`, `measures`, `dimensions`, `auto` | Pistas para el tablero automático, o `auto: false`. |
| `kpis` | Fijos: `[{ label, value, delta, previous, period, note, trend, good, format, deltaFormat }]`. Calculados: `[{ label, field, agg, over, scale, compare, trendBy, format }]`. `agg`: `sum`, `mean`, `median`, `min`, `max`, `count`, `distinct`, `ratio` (con `over`). `compare: { field, current, previous }`; `trendBy: "mes"` dibuja el minigráfico. Una tasa con `deltaFormat: "points"` cambia en puntos ("+0,4 pts"); una variación que redondea a cero dice "sin cambio". |
| `charts` | Specs de gráficos, como en `plot()`. `primary: true` marca el principal; `about` agrega una nota a su vista Fuentes; `tabs: false` lo deja sin selector. |
| `filters` | `["region"]` o `[{ field, label, control: "buttons" \| "select", value }]`. |
| `colors` | `{ "Biobío": "#3A3DC1" }` para todos los gráficos. También una medida, por el nombre de su campo: `{ "ventas": "#3A3DC1" }`. |
| `intro`, `sections` | Un informe: párrafos de apertura y `[{ title, text, insight, kpis, charts, note, id }]`. |
| `insights` | `["oración", …]`, `true` (calculados) o `false`. |

Las opciones de diseño anteriores siguen funcionando pero ya no hacen falta: `span` y `size` por gráfico, `layout: "executive" | "grid"`, `tabs: true` y `cards: false` para los gráficos sueltos de versiones anteriores.

## Un informe

Cuando la página tiene que explicar qué cambió y por qué, agrega `intro` y `sections`. Misma plantilla, con secciones numeradas:

```js
dashboard({
  title: 'Ñuble es la región que más crece en el sur',
  subtitle: 'Ventas por mes, región y canal, 2024–2025, millones de pesos',
  source: 'ERP comercial',
  data: ventas,
  intro: 'Las ventas del sur crecieron 19% en 2025. El alza fue desigual: …',
  kpis: [{ label: 'Ventas 2025', field: 'ventas', compare: { field: 'año', current: 2025, previous: 2024 }, trendBy: 'mes' }],
  sections: [
    { title: 'Ñuble creció 37% en 2025, más que cualquier otra región',   // un hallazgo, como oración
      text: 'Las cuatro regiones venden más que hace un año, pero …',
      charts: [{ type: 'line', x: 'mes', y: 'ventas', series: 'region', highlight: 'Ñuble',
                 title: 'Ventas mensuales por región', subtitle: 'Millones de pesos' }] },
    { title: 'Internet es el único canal que crece con fuerza',
      insight: 'La participación de internet pasó de 32% en 2024 a 36% en 2025.',
      charts: [{ type: 'bar', x: 'canal', y: 'ventas', series: 'año', title: 'Ventas por canal y año' }] },
  ],
});
```

Los hallazgos calculados (`insights: true`, y por defecto en un informe sin texto propio) son hechos modestos de una línea sacados de los datos: el mayor cambio entre el primer y el último periodo (en puntos para las tasas), quién encabeza y su parte del total (solo cuando sumar tiene sentido), el más alto y el más bajo de un mapa, la mayor distancia de un dumbbell. Nada se inventa, y la tarjeta dice que fueron calculados. `lintDashboard` marca los titulares de sección que parecen etiquetas.

## Para agentes

```js
import { safeDashboard, toolDefinition } from 'alpaca-chart';

const tool = toolDefinition({ kind: 'dashboard' });   // JSON Schema del spec del tablero
const { ok, html, plan, errors, warnings, suggestions } = safeDashboard(input);
```

`safeDashboard` nunca lanza. Cuando un gráfico no se puede dibujar, `ok` es `false` y su error dice cuál (`{ code, message, fix, chart }`, contando desde 0); `html` trae igual el resto de la página. Revisa el tablero entero (demasiados gráficos o KPIs, varias tortas, temas mezclados, filtros sobre campos que ningún gráfico tiene) y cada gráfico, marcando cada problema con el número y el título del gráfico. `planDashboard(spec)` devuelve las decisiones (paneles, anchos, filas, colores, filtros y, en un tablero automático, `auto: { time, measures, dimensions }`) sin dibujar nada.
