# alpaca-chart · guía para agentes de IA

La biblioteca básica de visualización de datos para crear artifacts: una función, un objeto JSON. Tú das los datos y dices qué campo va dónde; la biblioteca lo dibuja (disposición, colores, rótulos, formato de cifras, accesibilidad).

Todos los gráficos salen con el estilo **Alpaca**: tinta navy `#082959` sobre el suelo pálido `#F4F8F7`, facetas azul hielo para las rampas, Geist y Geist Mono, y magenta `#DC008D` sólo para lo que destacas con `highlight`. No configuras nada de eso; no toques colores ni fuentes salvo que la persona lo pida.

```js
import { plot, safePlot } from 'alpaca-chart';
const svg = plot({ type: 'bar', data, x: 'region', y: 'ventas' });
```

## Cómo usarla

1. **`data` + los campos (+ `type`) ya es un gráfico completo.** Todo lo demás es opcional: agrega una opción cuando la persona la pide o los datos la necesitan, no por defecto.
2. **Sin `title`, `subtitle` ni `source` si no los piden.** Cada uno agrega una línea arriba o abajo del gráfico y lo achica, así que cambia la disposición de la página donde va. Úsalos cuando la persona los quiere o el gráfico sale solo (un archivo, una lámina), con la redacción que prefiera.
3. **Elige la forma de `data` según la tabla.** Filas (`[{ region: "Biobío", ventas: 1240 }]`) para pocas. Para muchas, los nombres de campo una vez: encabezado + filas `[["region", "ventas"], ["Biobío", 1240]]`, columnas `{ region: [...], ventas: [...] }` o texto CSV. Para una tabla ancha, `y: ["ingresos", "costos"]`.
4. **Llama a `safePlot(spec)`**: nunca lanza excepciones. Si `ok` es `false`, aplica el `fix` de cada error y vuelve a llamarla. `warnings` y `suggestions` son propuestas: toma una sólo si resuelve un problema que la persona tiene, y no cambies el tipo, la disposición ni los textos de un gráfico sólo para acallarlas.
5. `locale: "en"` para cifras en inglés (por defecto, español: `1.234,5`); también `"pt"`, `"fr"`, `"de"` o `"auto"`. `padding` es 8 px arriba y abajo, 0 a los lados.

## Qué tipo usar

Un punto de partida, no una regla: sirve cualquier tipo que calce con los datos y lo pedido.

| Para mostrar | `type` | Campos clave |
|---|---|---|
| Comparar categorías | `bar` | `x`, `y`, `series?`, `stack?` (`true` / `"percent"`), `top?` |
| Dos valores por fila y la distancia entre ellos (hombres y mujeres, antes y después) | `dumbbell` | `x` fila, `y`, `series` (2+), `diff?` (última − primera, con signo), `sort?: "gap"`, `xDomain?` / `zero?` |
| Contar filas por categoría | `countplot` | `x` |
| Media por categoría con un IC | `barplot` o `point` | `x`, `y`, `hue?` |
| Cambio en el tiempo | `line` | `x` fecha (`"2024-03"`) o año, `y`, `series?`; `ci: true` con varias observaciones por x |
| Un plan de proyecto o un cronograma | `gantt` | `task`, `start`, `end` (o `duration`), `group?`, `progress?`, `dependsOn?`, `today?`, `collapsed?` |
| Volumen en el tiempo | `area` | como `line`; se apila con `series` |
| La forma de una serie en una celda de tabla | `spark` | `x`, `y`, `width`/`height` de cualquier tamaño (p. ej. 108×26), `fill?`, `series?` |
| Una fila de una distribución en una celda de tabla | `rail` | `value`, `min`, `max`, `band?: [lo, hi]`, `median?`, `refs?: [{ field \| value, label }]`, `clip?` / `domain?` (pasado un extremo → chevrón); 160×18 por defecto; `bare: true` si la página lo repite en cada fila |
| Quién pasó a quién en el tiempo | `bump` (`slope` para primero vs último) | `x` periodo, `y` valor (o `rank`), `series`, `top?`, `ends?: "first-last"` |
| Medidas en escalas distintas | `line` + `index: true`, o `facet` | **no hay doble eje** |
| Crecimiento exponencial | `line` + `yScale: "log"` | |
| Relación entre dos medidas | `regplot` (ajuste + IC) / `scatter` / `bubble` | `x`, `y`, `hue?`, `size?`, `label?` |
| Relación + marginales | `jointplot` | `x`, `y` |
| Qué medidas se mueven juntas | `corr` (`correlation`) | `vars?` (por defecto: todos los campos numéricos), `method?` (`"spearman"`), `alpha?: 0.05`; `cluster: true` o `type: "clustermap"` las agrupa con un dendrograma |
| Todos los pares de medidas a la vez | `pairplot` (`splom`) | `vars` (3–6), `hue?`, `corner?`, `kind?: "reg"` |
| Distribución de una medida | `hist` (`kde: true`), `kde`, `ecdf` | `x`, `hue?` |
| Distribución por categoría | `box`, `violin`, `strip`, `swarm` | `x` categoría, `y` medida, `hue?` |
| Una distribución en que cada cosa sigue siendo una | `dotplot` | `x`, `bin?`, `label?`, `series?`, `highlight?`, `ticks?: [[valor, rótulo]]` |
| Perfil multidimensional | `radar` | `axis`, `value`, `series` (≤ 4 series) |
| Parte de un todo jerárquico | `treemap` o `sunburst` | `path: [level1, level2, …]`, `value` |
| Cada fila, un todo partido en muchas partes que cambian de fila a fila (provincias por censo) | `ribbon` | `row`, `label`, `value`, `scale?: "share"`, `rows?`, `breaks?` |
| Parte de un todo, ≤ 6 partes | `donut` / `pie` | `label`, `value`; `half: true` para un semicírculo |
| Magnitud en una grilla | `heatmap` | `x`, `y`, `value` |
| Una cuenta como número de cosas | `waffle` | `series`, `value?` (o un cuadro por fila), `columns?`, `unit?` |
| Cómo se agrupan las cosas, y a qué altura | `dendrogram` | filas `id`, `parent`, `heightField?` o `linkage` + `labels`; `cut?`, `clusters?` |
| Un valor por región, estado o país | `choropleth` (`symbolmap` para totales) | `geo: "chile" \| "usa" \| "world"` o cualquier objeto GeoJSON/TopoJSON, `key`, `value` (texto → un color por categoría) |
| Puntos en lugares reales sobre un mapa de calles | `pointmap` | `lon`, `lat` (se detectan solos), `size?`, `hue?`, `value?`, `label?`; `tiles: "osm"` (por defecto) / `"esri-gray"` / `"esri-dark"`, o carto-* / mapbox-* con `tilesKey` |
| Quién se conecta con quién | `network` | aristas `from`, `to`, `value?`; `nodes?` con `group`; `layout?` |
| Intercambios entre pocos grupos | `chord` | `from`, `to`, `value` |
| Estructura por edad | `pyramid` | `age`, `sex`, `value` |
| Un proceso con decisiones | `flowchart` | `nodes` (`type`, `lane`), `edges` (`label`) |
| Flujos entre etapas | `sankey` | `from`, `to`, `value` |
| Cómo cambia una composición de un periodo al siguiente | `alluvial` | `x` periodo, `y` valor, `series`; `scale: "share"`, `breaks: [{ before, label }]` donde dos conteos no se comparan, `orientation: "vertical"` para el teléfono. Las cintas nunca cambian de serie: `sankey` sólo para flujos medidos |
| Una o más cifras | `kpi` | `items: [{ label, value, delta, period, trend, target, good }]` |
| Valores exactos para consultar | `table` | `columns?: [field \| { field, type, label, format, good, target }]`, `sortBy?`, `total?`, `group?`; los tipos `bar`, `delta`, `heat`, `sparkline`, `progress`, `badge` y `check` se infieren cuando se omiten |
| Lo que más aparece en un texto | `wordcloud` | `text` (campo o texto sin procesar), `value?`, `series?`; para comparar con exactitud, prefiere `bar` + `top` |

Los nombres de seaborn funcionan (`histplot`, `kdeplot`, `boxplot`, `violinplot`, `lmplot`, `stripplot`, `swarmplot`, `pointplot`), y `hue` es un alias de `series`. Omite `type` para que se infiera de los datos.

## Opciones más útiles

- `highlight: "Ñuble"`: destaca una categoría o serie y atenúa el resto. Un solo nombre va en magenta (el acento de Alpaca); varios conservan sus colores. `highlightColor` lo cambia. `exclude: ["Maule"]` quita entradas y recalcula el gráfico; los colores no cambian.
- `legend: "top" | "bottom" | "left" | "right" | false`: dónde va la leyenda (arriba por defecto; una barra de color, como en heatmaps, `corr`, mapas y treemaps por cambio, va abajo salvo que la fijes).
- `colorScale: "viridis"`: cualquier mapa de colores de matplotlib para mapas de calor, mapas y treemaps por variación (`"RdBu"` diverge en torno a 0; `_r` lo invierte; también sirve una lista de colores). `palette: "tab10"` para categorías.
- `palette: "nordico"`: una familia de paletas (`alpaca` es la de fábrica: cinco azules de navy a hielo, desde la 6ª serie va gris; `cdia` es la de 8 colores de antes; `arcilla`, `nordico`, `tinta` traen cinco colores apagados cada una): colores validados y rampas a juego, con variante oscura bajo `theme: "noche"` (la ventana navy de Alpaca). `palettes: ["alpaca", "arcilla", "nordico", "tinta"]` (o `true`) escribe las alternativas en un mismo SVG; `data-palette="nordico"` en cualquier ancestro cambia la que se ve, y `toHTML` agrega los botones.
- `dashed` para lo que no es una cifra firme (estimaciones, proyecciones, cifras provisionales): un nombre, una lista o un campo de los datos (`dashed: "provisional"`). Las formas mantienen su color, con relleno achurado y contorno discontinuo. En un eje de tiempo, `dashedFrom: 2025` dibuja con trazo discontinuo las líneas, áreas y columnas desde ese año. Pon `dashedLabel` ("Proyección", "Preliminar") para que la leyenda diga qué significa el achurado.
- `facet: "region"` (+ `columns`): un panel por valor, con una escala compartida.
- `time: "year"`: un período a la vez (el más reciente) con la variación % respecto del anterior. Los controles de tiempo están **desactivados por defecto**: agrega `slider: true` solo cuando la persona pida recorrer los períodos (botones para ≤ 8 períodos y un deslizador mínimo en los demás casos; `"buttons"` / `"slider"` fuerzan uno de los dos, `play: false` oculta el botón de reproducir). Los treemaps se pueden colorear por variación con `colorBy: "change"`.
- `refLines: [{ y: 600, label: "Target" }]` y `annotations: [{ x: "2024-01", label: "New branch" }]`.
- `format: "percent" | "currency" | "compact" | "integer"` o `{ prefix, suffix, decimals }`.
- `xScale` / `yScale: "log"`.
- `table`: con más de 15 filas se pagina de a diez (`pageSize`), en teléfonos cada fila se muestra como una tarjeta y el navegador agrega orden, búsqueda y paginación. Usa `good: "down"` en los costos para que ▲ se vuelva rojo, `progress` con `target: "budget"` para el gasto frente al presupuesto y `total: true` para una fila de totales.
- `theme: "noche"` o un objeto JSON (`{ extends, categorical, type, marks, font }`); `palette: [...]` para tus propios colores.
- `aspect: "16:9" | "4:3" | "1:1" | "4:5" | "reel"` (o `"W:H"`, o un número): el SVG entero en esa proporción exacta (16:9 → 960×540, reel → 540×960) y el trazado llena lo que queda. Los formatos verticales se adaptan al teléfono (texto más grande, leyenda arriba, etiquetas sobre las barras). Solo cuando la persona pide un formato (una lámina, un post, una historia); `table` y `kpi` lo ignoran.
- `font: "Poppins"` y `textScale: 1.5` (modo presentación); `configure({ font, textScale })` los define para todos los gráficos.
- `network` + `focus: "node id"`: centra un nodo y destaca sus vecinos.
- Tu propio mapa: `geo: <GeoJSON or TopoJSON>`; la propiedad que coincide se busca sola (`featureKey` para forzarla). Agrega `markers: [{ lon, lat, label }]`, `layers: [{ geo, label }]` para ríos o rutas, y `fitTo: ["Biobío"]` o una caja `[lonMin, latMin, lonMax, latMax]` para hacer zoom.
- Mapas para un sitio estático: `geo: { paths: { id: "M…Z" } }` recibe contornos ya proyectados (no corre proyección); `views: [{ id, label, value }, …]` mete varias lecturas de una geometría en un SVG (se cambia con `data-view`, `alpaca-chart/views`); `pathPrecision: 1, simplify: 0.5` achican los trazos; `fitTo: "mainland"` deja fuera islas lejanas; `microstates: true` dibuja Singapur o Malta como puntos; los países calzan también por ISO-2.
- Miles de puntos en un mapa: los `markers` son livianos (borde, opacidad y color en el grupo o una clase por color); `stroke: false`, `opacity`, `minRadius`, `precision: 1` y un `tooltip` propio los achican más. `views[].markers` le da a cada vista sus puntos (el CSS los cambia con la vista); `only: [ids]` dibuja algunas regiones de un `sprite` en el encuadre del archivo entero; `links.ends: { radius: [mín, máx], skip }` da tamaño a los puntos de los extremos o los quita; `edgeLabels: [{ at, label }]` escribe nombres a lo largo de un borde, fuera de la tierra; `inlineSize: false` deja que el CSS de la página fije el tamaño del SVG.
- `gantt`: las fechas `end` por día son inclusivas; una fila sin `end` es un hito. `today` dibuja la línea de hoy en un plan en curso. `collapsed: ["Phase 2"]` (o `true`) pliega las fases en una barra resumen; en el navegador, un clic en una fase la abre o la cierra.
- `network` + `layout: "force" | "circular" | "radial" | "concentric" | "clusters" | "tree" | "grid"` elige la disposición; `curveness: 0` endereza las aristas.
- `pointmap` dibuja sobre teselas de OpenStreetMap por defecto (`tiles: "esri-gray"`, `"mapbox-light"` + `tilesKey`, o tus propias `{ url, attribution }`). Las teselas solo se cargan cuando el SVG va incrustado en la página o en `toHTML`, no dentro de `<img>`.
- Tu propio estilo para todos los gráficos: `registerTheme("acme", { background, text, grid: { color, dash }, categorical: "tab10", font })` y luego `configure({ theme: "acme" })`.
- `geo: "usa"`: los estados coinciden por código postal ("TX"), nombre en inglés o en español, o código FIPS ("48"). Alaska y Hawái aparecen en recuadros; Puerto Rico aparece solo cuando tus datos lo incluyen. En el navegador, los mapas hacen zoom con un clic, con Ctrl/⌘ + rueda o pellizcando.

## Errores que la biblioteca ya resuelve

- Más de 5 series → de la 6.ª en adelante se pintan en gris; `lint` sugiere `highlight` o `facet` (`palette: "cdia"` trae 8 colores si de verdad hacen falta todas).
- Etiquetas de líneas que chocan → se separan con líneas guía.
- Dona con más de 6 partes → el resto se agrupa en "Otros".
- Etiquetas de categoría largas → el gráfico pasa a horizontal.
- Paleta propia difícil de distinguir → `lint` nombra el par problemático.
- Números como texto ("1.234,5", "12%", "$ 3.000") → se interpretan automáticamente.
- Decenas de miles de puntos → se dibujan como trazados agrupados y sigue siendo rápido.
- Categorías vacías (`null`, `""`) → van juntas en "(sin dato)" / "(no data)", nunca como "null".

## Tableros

Cuando alguien pida un dashboard, llama a `safeDashboard({ data, kpis, charts, filters })` (herramienta: `toolDefinition({ kind: 'dashboard' })`); aquí también `title`, `subtitle` y `source` son opcionales. Los anchos, las filas, los colores compartidos y los filtros se calculan por ti:

- Los KPI se calculan desde `data` cuando das un campo: `{ label, field, agg: "sum", compare: { field: "year", current: 2025, previous: 2024 }, trendBy: "month" }`. Hasta 5 caben en una fila.
- La primera serie de tiempo (o el gráfico con `primary: true`) va a todo el ancho; el resto llena filas equilibradas, con cualquier número de gráficos.
- `filters: ["region", "canal"]` se convierten en botones que filtran todos los gráficos y KPI.
- Para una página que explica (como un artículo de Our World in Data), agrega `intro` y `sections: [{ title, text, insight, charts }]`: cada `title` dice un hallazgo en una oración y cada gráfico es una tarjeta con pestañas Gráfico / Tabla / Fuentes. `insights: true` agrega unos pocos hallazgos calculados de los datos; revísalos antes de publicar.

## Salidas

- `plot(spec)` → cadena SVG. Insértala en HTML, Markdown, un archivo `.svg` o un PDF.
- `toHTML([spec1, spec2])` → página autocontenida con tooltips, deslizadores y drill-down.
- `describe(spec)` → texto alternativo del gráfico.
- Legible para LLM y buscadores sin costo: cada SVG se nombra en `aria-label` y se resume en `<desc>`; `toHTML` y los dashboards agregan el resumen como texto HTML y un JSON-LD `Dataset` de schema.org con los datos (≤ 50 filas) en el `<head>`. `meta: true` pone también `<title>` y ese JSON-LD dentro del SVG (+~8 %); `meta: false` para nada.
- `loader({ label?, kind?: "alpaca" | "spinner", size?, locale? })` → HTML del loader de Alpaca (el ícono con la luz recorriendo sus facetas, o el spinner de seis triángulos) para cualquier espera: datos que todavía cargan, un gráfico por dibujarse. Nunca un spinner genérico. `render()` lo muestra solo mientras descarga un mapa (`loading: false` lo apaga).
- `schema` / `toolDefinition()` → JSON Schema y definición de herramienta (Anthropic u OpenAI).
- CLI: `npx alpaca-chart spec.json -o chart.svg`.
