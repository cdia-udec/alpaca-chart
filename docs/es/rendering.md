# Renderizado: ¿SVG o Canvas?

**Decisión: SVG en todas partes, con agrupación automática de trazados para marcas densas.** Evaluamos Canvas y lo descartamos: el SVG agrupado es más rápido que Canvas en todos los tamaños que probamos y conserva las propiedades que importan en una biblioteca que usan agentes.

## Qué medimos

Gráfico de dispersión, dos colores, 720 × 420 px, Chromium (Playwright), tiempo desde que se inserta el marcado hasta el segundo cuadro de animación. Misma máquina, mismos datos.

| Puntos | SVG, un `<circle>` por punto | Canvas 2D (`arc` + `fill`) | SVG, un `<path>` por color | alpaca-chart (SVG agrupado, gráfico completo) |
|---|---|---|---|---|
| 1.000 | 32 ms | 29 ms | 22 ms | 26 ms |
| 5.000 | 62 ms | 30 ms | 13 ms | 12 ms |
| 20.000 | 671 ms · 2,9 MB | 100 ms | 37 ms | 38 ms · 2,1 MB |
| 50.000 | 1.468 ms · 7,2 MB | 357 ms | 138 ms | 123 ms · 3,4 MB |

El costo del SVG ingenuo es el DOM: un elemento por marca. Dibujar todos los círculos de un color como arcos dentro de un solo `<path>` elimina ese costo, y el navegador rasteriza un trazado más rápido de lo que un script puede emitir decenas de miles de llamadas a Canvas.

Reprodúcelo con `node scripts/bench.js` (necesita Playwright con Chromium instalado).

## Por qué SVG gana en esta biblioteca

| Necesidad | SVG | Canvas |
|---|---|---|
| Renderizar en un servidor, en Node, sin dependencias | Sí: el SVG es una cadena de texto | Necesita un módulo nativo (`node-canvas`) o un navegador headless |
| Que un agente pueda leer y revisar lo que generó | Sí: títulos, etiquetas y valores son texto | No: es un mapa de bits |
| Accesibilidad (`aria-label`, `<desc>`, lectores de pantalla, selección de texto) | Incluida | Hay que reconstruirla a mano junto al canvas |
| Nitidez con cualquier zoom, en impresión y en PDF | Vectorial | Resolución fija; hay que volver a renderizar para cada densidad de píxeles |
| Pegar en diapositivas, Word, Figma, Markdown o correo | Funciona como archivo | Solo como imagen |
| Temas con CSS, modo oscuro, estados al pasar el cursor | Clases CSS | Redibujo manual |
| 50.000 puntos o más | Rápido con agrupación (ver arriba) | Rápido |

Canvas solo gana cuando un gráfico necesita redibujar cientos de miles de marcas en cada cuadro, como en transmisiones en vivo o campos de partículas animados. Eso está fuera de lo que necesita un gráfico para tomar decisiones, y mucho más allá del punto en que un mapa de calor o un gráfico de densidad (`kde`, `hist`) cuenta la historia mejor que puntos superpuestos.

## Cómo funciona la agrupación

`dotLayer()` en `src/svg.js` recibe los círculos que un gráfico quiere dibujar:

- **Hasta 1.500 puntos:** un `<circle>` por punto, cada uno con su propio tooltip y estado al pasar el cursor.
- **Más de 1.500 puntos:** los círculos se agrupan por estilo (color, radio, opacidad) y cada grupo se convierte en un `<path>` de arcos. Un `<rect class="pa-near">` transparente lleva las coordenadas y el texto del tooltip de hasta 20.000 puntos, y la capa del navegador busca el punto más cercano dentro de 14 px al pasar el cursor y lo marca con un anillo.

Scatter, bubble, regplot, residplot, jointplot, strip y swarm la usan automáticamente. No hace falta ninguna opción.

## Otras decisiones de rendimiento

- **Medición de texto sin DOM.** Tablas de anchos calibradas para tipografías sans humanistas permiten ajustar, partir y truncar las etiquetas de la misma forma en Node y en el navegador.
- **Números redondeados a dos decimales** en todas las coordenadas, para que los archivos sean livianos.
- **Un solo archivo para el navegador.** `toHTML()` y `dashboard()` incrustan la biblioteca (sin dependencias), así que las páginas interactivas funcionan sin conexión, desde un archivo local o dentro de un artifact. Incrustan solo los módulos que la página usa: sus tipos de gráfico y, en los mapas, solo la geometría que dibujan. Una página con un gráfico de líneas lleva unos 170 kB en vez de la biblioteca entera (670 kB, minificada al compilar; el paquete publicado sigue sin dependencias). Los datos que comparten varios gráficos van una sola vez, con los nombres de campo escritos una vez.

## Legible para LLM y buscadores

Un LLM, un buscador o un lector de pantalla leen el SVG como texto, de arriba abajo. Cada gráfico pone primero lo que dice y después cómo se dibuja:

```xml
<svg … role="img" aria-label="Biobío lidera las ventas" aria-describedby="pa…-d">
  <title>Biobío lidera las ventas</title>
  <desc id="pa…-d">Gráfico de barras de ventas en 2 categorías. Mayor: Biobío con 1.240,5 (56%)…</desc>
  <metadata class="pa-meta" data-type="application/ld+json">{"@context":"https://schema.org","@type":"Dataset","name":"Biobío lidera las ventas","variableMeasured":["ventas"],"distribution":{"@type":"DataDownload","encodingFormat":"text/csv","contentSize":"2 rows","text":"region,ventas\nBiobío,1240.5\nÑuble,980"}}</metadata>
  <style>…</style> … geometría …
```

- **`<title>`**: el `title`, el `ariaLabel` o un nombre generado de la descripción ("Gráfico de barras de ventas en 2 categorías"). Un gráfico sin título lleva ese mismo nombre en `aria-label` en vez del tipo a secas (`"bar"`). La capa del navegador (`render()`, `toHTML`, dashboards) quita el `<title>` al poner su tooltip, para que el nativo no salga encima. Las sparklines y los rieles (`spark`, `rail`) viven en celdas de tabla y no llevan `<title>`.
- **`<desc>`**: el resumen que devuelve `describe(spec)`, como antes.
- **`<metadata>`**: un `Dataset` de schema.org en JSON-LD, con los datos como CSV en `distribution.text`. Sólo los campos que usa el gráfico (`x`, `y`, `series`, `value`, `path`…; todos si el spec no nombra ninguno), valores crudos (`1240.5`, no `1.240,5`; fechas en ISO), hasta 50 filas y 4.000 caracteres, con `contentSize` diciendo cuántas filas hay y cuántas van. Las columnas de enlaces (`href`) y los valores `javascript:` no van. La descripción no se repite: es el `<desc>` de al lado.

Por qué este formato: JSON-LD es el formato de datos estructurados que leen los buscadores y `Dataset` es el tipo de schema.org que indexan para tablas; CSV es el texto de tabla más compacto y el que los modelos leen con más seguridad; todo es texto plano en los primeros ~700 bytes, antes del CSS y de la geometría. En el JSON, `<`, `>` y `&` van como `<`, `>`, `&`: ningún dato cierra el elemento, un `<script>` o una sección CDATA, y el texto es JSON válido tal cual y después de leerlo como XML.

Costo, en los 97 gráficos de la galería: una mediana de 885 bytes (7,7 %) por SVG, 4,1 % sobre el total; en mapas, menos de 1 % (van los valores, no la geometría). Antes la galería no tenía `<title>` ni datos legibles por máquina (los valores sólo aparecían formateados dentro de los tooltips), y en los mapas más pesados 85–90 % de los bytes eran geometría.

| Opción | Efecto |
|---|---|
| por omisión | `<title>`, `<desc>` y JSON-LD con hasta 50 filas |
| `meta: { rows: 200 }` | más (o menos) filas; `rows: 0` deja el JSON-LD sin datos (`size` dice cuántas filas hay) |
| `meta: { title: false }` | sin `<title>` (el nombre sigue en `aria-label`) |
| `meta: false` | el SVG exactamente como antes; `configure({ meta: false })` para todos |
| `bare: true` | nada agregado: la marca liviana para celdas sigue `aria-hidden` |

Las páginas de `toHTML()` llevan lo mismo en el `<head>`: `<title>` (la opción `title` o el nombre del primer gráfico), `<meta name="description">` y un `<script type="application/ld+json">` con el `Dataset` de cada gráfico (en `@graph` si son varios). Cada SVG deja su `<metadata>` (ya está en el head) y cada figura lleva un `<figcaption>` oculto a la vista con su descripción. `dashboard()` hace lo mismo, con las filas compartidas una sola vez.
