# Dashboards

`dashboard(spec)` convierte un puñado de especificaciones de gráficos en un dashboard HTML terminado y autocontenido. Igual que en un gráfico individual, las decisiones de diseño vienen incluidas: tú dices qué va en la página y la biblioteca decide dónde y cómo.

```js
import { dashboard } from 'alpaca-chart';
import { writeFileSync } from 'node:fs';

writeFileSync('sales.html', dashboard({
  title: 'How are southern sales doing?',
  subtitle: 'Sales by month, region and channel, 2024–2025, CLP millions',
  source: 'Commercial ERP',
  updated: '2026-01-05',
  locale: 'en',
  data: sales,                              // shared rows
  kpis: [
    { label: 'Sales 2025', field: 'sales', agg: 'sum', format: 'compact',
      compare: { field: 'year', current: 2025, previous: 2024 }, trendBy: 'month' },
    { label: 'Orders 2025', field: 'orders', agg: 'sum', format: 'compact',
      compare: { field: 'year', current: 2025, previous: 2024 } },
    { label: 'Online share', value: 0.361, delta: 0.13, format: 'percent', period: 'vs 2024' },
  ],
  filters: ['region', 'channel'],
  charts: [
    { type: 'line', x: 'month', y: 'sales', series: 'region', highlight: 'Ñuble',
      title: 'Ñuble grew 37% this year, faster than any other region' },
    { type: 'choropleth', geo: 'chile', key: 'region', value: 'sales', fitTo: ['Biobío', 'Ñuble', 'Maule', 'Araucanía'],
      title: 'Biobío makes 36% of sales' },
    { type: 'bar', x: 'channel', y: 'sales', series: 'year',
      title: 'Online is the only channel growing strongly' },
    { type: 'treemap', path: ['region', 'channel'], value: 'sales',
      title: 'Physical stores are still half the business' },
  ],
}));
```

La página funciona sin JavaScript: cada gráfico se dibuja en el servidor, así que se abre en cualquier navegador, se imprime y se convierte a PDF. Cuando la versión para navegador está disponible (lo está, en Node), la página también recibe tooltips, ampliación de mapas y filtros en vivo. En una aplicación web, `renderDashboard('#board', spec)` dibuja el mismo dashboard dentro de un elemento.

## Lo que decide por ti

Estos valores por defecto vienen de la práctica del diseño de dashboards: *Information Dashboard Design* de Stephen Few, el patrón de lectura en Z y lo que hace difíciles de leer los dashboards de negocio.

| Regla | Lo que hace alpaca-chart |
|---|---|
| **Tamaño** | Cabe cualquier número de gráficos; sobre 6 gráficos o 5 KPI, `lintDashboard` sugiere (sin bloquear) dividir en páginas. |
| **Primero los números** | Los KPI van en una fila arriba, como máximo 5 (advertencia sobre eso). Cada uno tiene una etiqueta, la cifra, su cambio con una flecha **y** un signo (nunca solo color), el período de comparación y una minilínea opcional. |
| **Lectura en Z** | El gráfico principal va justo después de los KPI, a todo el ancho: el marcado con `primary: true` o, si no, la primera serie de tiempo. |
| **Filas completas, sin huecos** | Una cuadrícula de 12 columnas en filas equilibradas: 2 gráficos → 6 + 6 (8 + 4 cuando uno es ancho), 3 → 4 + 4 + 4, 4 → dos filas de dos, 5 → 3 + 2. Los paneles de una fila comparten la altura. |
| **El ancho sigue al gráfico** | Las series de tiempo, las cartas Gantt, los mapas de calor y los flujos se leen de izquierda a derecha, así que reciben paneles anchos. Las donas, los KPI y los rankings cortos reciben paneles angostos. El mapa de Chile recibe una columna angosta. |
| **Lo mismo, del mismo color** | Un solo mapa de colores para todos los gráficos: "Ñuble" tiene el mismo color en la línea, el treemap y las barras. `colors` fija colores para toda la página. |
| **Una sola voz** | Un tema, un idioma y una tipografía para todos los paneles. La fuente aparece una vez, abajo; un gráfico conserva su propia fuente solo cuando es distinta. |
| **Filtros como botones** | `filters` se convierten en botones cuando un campo tiene hasta 6 valores, y en una lista desplegable cuando tiene más. Filtran todos los gráficos que tienen el campo, recalculan los KPI y dicen qué está filtrado en cada subtítulo. Un filtro sobre el campo `time` de un gráfico lleva ese gráfico al período elegido. |
| **Teléfonos** | Una columna en orden de lectura; los KPI en dos columnas. |
| **Impresión** | Los paneles no se cortan entre páginas; la barra de filtros no queda fija en papel. |

## Especificación

| Opción | Significado |
|---|---|
| `title`, `subtitle` | Opcionales. Un encabezado para la página y una línea bajo él. |
| `source`, `updated`, `note` | Metadatos del pie y del encabezado. |
| `locale`, `theme`, `font`, `palette` | Se aplican a todos los gráficos (`theme: "noche"` para un dashboard oscuro). |
| `data` | Filas compartidas. Los gráficos sin `data` las usan; los KPI calculados y los filtros trabajan sobre ellas. |
| `kpis` | `[{ label, value, delta, period, trend, good, format }]` (fijos) o `[{ label, field, agg, over, scale, compare, trendBy, format }]` (calculados). `agg`: `sum`, `mean`, `median`, `min`, `max`, `count`, `distinct`, `ratio` (con `over`). `compare: { field, current, previous }` muestra el período actual y su cambio. `trendBy: "month"` dibuja la minilínea. |
| `charts` | Especificaciones de gráficos, como en `plot()`. Por gráfico: `primary: true`, `size: "full" \| "large" \| "medium" \| "small"` o `span` (de 12). |
| `filters` | `["region"]` o `[{ field, label, control: "buttons" \| "select", value }]`. |
| `layout` | `"auto"` (por defecto), `"executive"` (gráfico principal a todo el ancho y luego pares) o `"grid"` (paneles iguales). |
| `colors` | `{ "Biobío": "#3A47B8" }` para todos los gráficos. |
| `intro` | Modo artículo: párrafo(s) de entrada, texto plano. |
| `sections` | Modo artículo: `[{ title, text, insight, kpis, charts, note, id }]`. Un titular que dice un hallazgo, su texto, un recuadro opcional, sus KPI y sus gráficos. |
| `insights` | `["oración", …]`, `true` (calculados de los datos) o `false`. |
| `tabs` | Tarjetas con pestañas Gráfico / Tabla / Fuentes y descargas (por defecto, en el modo artículo). Por gráfico: `tabs: false`, y `about` para la pestaña Fuentes. |

## Modo artículo: un dashboard que se lee como un reportaje

Un dashboard responde "¿cómo vamos?" de un vistazo. A veces la página tiene que explicar: qué cambió, dónde y por qué importa, como un artículo de Our World in Data o un reportaje de datos de un diario. Agrega `intro` y `sections` y la misma llamada arma la página como artículo:

```js
dashboard({
  title: 'Ñuble es la región que más crece en el sur',              // el hallazgo principal
  subtitle: 'Ventas por mes, región y canal, 2024–2025, millones de pesos',
  source: 'ERP comercial', updated: '2026-01-05', locale: 'es',
  data: ventas,
  intro: 'Las ventas del sur crecieron 19% en 2025. El alza no fue pareja: …',
  kpis: [ /* como antes */ ],
  filters: ['region', 'channel'],
  insights: true,                                                   // lo principal, calculado de los datos
  sections: [
    {
      title: 'Ñuble creció 37% en 2025, más rápido que las demás regiones', // un hallazgo, en una oración
      text: 'Las cuatro regiones venden más que hace un año, pero …',        // uno o dos párrafos breves
      charts: [{ type: 'line', x: 'month', y: 'sales', series: 'region', highlight: 'Ñuble',
                 title: 'Ventas mensuales por región', subtitle: 'Millones de pesos' }],
    },
    {
      title: 'El canal online es el único que sube con fuerza',
      text: 'Tienda y mayorista crecen poco …',
      insight: 'La participación online pasó de 32% en 2024 a 36% en 2025.', // recuadro "Lo principal"
      charts: [{ type: 'bar', x: 'channel', y: 'sales', series: 'year',
                 title: 'Ventas por canal y año', about: 'Descontadas las devoluciones.' }],
    },
  ],
});
```

Lo que obtienes:

| Parte | Qué hace |
|---|---|
| **Encabezado** | El título como titular, el subtítulo como bajada y una línea con la fecha de actualización y la fuente. |
| **Entrada** | `intro`: texto plano en una columna de lectura de unos 65 caracteres (una lista, o párrafos separados por una línea en blanco). Los gráficos quedan más anchos que el texto. |
| **Lo principal** | `insights: ["…", "…"]` muestra tus oraciones en un recuadro arriba. `insights: true` calcula unos pocos hallazgos modestos de una línea a partir de los datos, uno por gráfico y enlazado a él: el mayor cambio entre el primer y el último periodo (en puntos si es una tasa), quién encabeza y su parte del total (sólo cuando sumar tiene sentido), el más alto y el más bajo de un mapa, la mayor distancia de un dumbbell. No se inventa nada: un gráfico sin algo seguro que decir no aporta frase, y el recuadro dice que se calcularon. Por defecto aparecen en el modo artículo sólo si no escribiste texto; `insights: false` los apaga. En el idioma del tablero (es, en, pt, fr, de). |
| **Secciones** | Cada `{ title, text, insight, kpis, charts, note, id }` es una sección numerada: un titular que dice el hallazgo (una oración, no una etiqueta: `lintDashboard` avisa si tiene menos de cuatro palabras), su párrafo, un recuadro opcional, sus KPI y sus gráficos en el orden del autor. |
| **Tarjetas** | Cada gráfico es una tarjeta: su `title` y `subtitle` en HTML sobre el gráfico (se ajustan como texto) y, abajo, las pestañas **Gráfico**, **Tabla** (los datos que muestra el gráfico, agregados como él, hasta 400 filas en una caja con desplazamiento) y **Fuentes** (fuente, nota, el `about` del gráfico, filas y campos, fecha de actualización). Las pestañas son radios y CSS: funcionan sin JavaScript y en un archivo estático. Con JavaScript aparecen las descargas en **SVG** y **CSV**. La `source` propia de un gráfico va bajo él; la de la página, una vez al final, en "Fuentes y notas". |
| **Filtros** | Los mismos `filters`, como fichas. Filtran cada gráfico, su tabla y cada KPI calculado, en todas las secciones. |
| **Ritmo** | Espacio generoso entre secciones, una grilla de 12 columnas en cada una (un gráfico angosto solo en su fila se queda en 800 px), una columna en teléfonos sin desplazamiento horizontal y, al imprimir, sólo los gráficos, sin pestañas y sin cortar tarjetas. |

`kpis` y `charts` de primer nivel siguen funcionando en el modo artículo y van antes de la primera sección. Los colores se comparten entre secciones: "Ñuble" tiene el mismo color en todos los gráficos de la página.

Las tarjetas también sirven en un dashboard clásico: `tabs: true` le da a cada gráfico las pestañas Gráfico / Tabla / Fuentes y las descargas, e `insights: true` agrega el recuadro de lo principal bajo los KPI. `tabs: false` en un gráfico lo deja como gráfico simple.

## Para agentes

```js
import { safeDashboard, toolDefinition } from 'alpaca-chart';

const tool = toolDefinition({ kind: 'dashboard' });   // JSON Schema of the dashboard spec
const { ok, html, errors, warnings, suggestions } = safeDashboard(input);
```

`safeDashboard` nunca lanza errores. Revisa el dashboard como un todo (demasiados gráficos o KPI, varios gráficos de torta, temas mezclados, filtros sobre campos que ningún gráfico tiene, paneles sin título) y cada gráfico que contiene, y etiqueta cada problema con el número y el título del gráfico para que el modelo sepa cuál corregir. `planDashboard(spec)` devuelve las decisiones de diseño (paneles, anchos, filas, colores, filtros) sin dibujar nada.
