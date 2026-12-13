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
- **Un solo archivo para el navegador.** `toHTML()` y `dashboard()` incrustan la biblioteca (sin dependencias), así que las páginas interactivas funcionan sin conexión, desde un archivo local o dentro de un artifact. Incrustan solo los módulos que la página usa: sus tipos de gráfico y, en los mapas, solo la geometría que dibujan. Una página con un gráfico de líneas lleva unos 190 kB y la de un tablero unos 235 kB, en vez de la biblioteca entera (830 kB, minificada al compilar; el paquete publicado sigue sin dependencias). Los mapas suman su geometría, el registro de geometrías y el loader; la página de un tablero lleva solo el código que monta filtros, KPIs y tablas, porque la disposición ya viene dibujada. Los datos que comparten varios gráficos van una sola vez, con los nombres de campo escritos una vez.

## Legible para LLM y buscadores

Los buscadores indexan páginas HTML, no el interior de un SVG; por eso el gráfico no crece por omisión. Lo que todo SVG ya trae le basta a un LLM que lo lee como texto: un `aria-label` con el nombre del gráfico (el `title`, el `ariaLabel` o un nombre generado de la descripción, en vez del tipo `"bar"`) y el `<desc>` con el resumen que devuelve `describe(spec)`, ambos antes del CSS y de la geometría.

La indexación pasa en las páginas. `toHTML()` y `dashboard()` ponen el resumen en el HTML como texto y los datos en el `<head>` como JSON-LD (abajo). Para llevar el mismo bloque dentro de un SVG suelto (un archivo que le pasarás a un modelo, por ejemplo), pídelo con `meta: true`:

```xml
<svg … role="img" aria-label="Biobío lidera las ventas" aria-describedby="pa…-d">
  <title>Biobío lidera las ventas</title>
  <desc id="pa…-d">Gráfico de barras de ventas en 2 categorías. Mayor: Biobío con 1.240,5 (56 %)…</desc>
  <metadata class="pa-meta" data-type="application/ld+json">{"@context":"https://schema.org","@type":"Dataset","name":"Biobío lidera las ventas","variableMeasured":["ventas"],"distribution":{"@type":"DataDownload","encodingFormat":"text/csv","contentSize":"2 rows","text":"region,ventas\nBiobío,1240.5\nÑuble,980"}}</metadata>
  <style>…</style> … geometría …
```

- **`<title>`**: el nombre del gráfico. La capa del navegador (`render()`, `toHTML`, dashboards) lo quita al poner su propio tooltip, así que el nativo nunca aparece encima. Spark y rail no lo llevan.
- **`<metadata>`**: un `Dataset` de schema.org en JSON-LD, con los datos como CSV en `distribution.text`: sólo los campos que usa el gráfico, valores crudos (`1240.5`, no `1.240,5`; fechas en ISO), hasta 50 filas y 4.000 caracteres, con `contentSize` diciendo cuántas filas hay y cuántas van. Las columnas de enlaces (`href`) y los valores `javascript:` no van. En el JSON, `<`, `>` y `&` van escapados: ningún dato cierra el elemento, un `<script>` o una sección CDATA.

Costo de `meta: true` en los 97 gráficos de la galería: una mediana de 885 bytes (7,7 %) por SVG; en mapas, menos de 1 %. Por omisión no cuesta nada.

| Opción | Efecto |
|---|---|
| por omisión | el SVG como antes, con un `aria-label` con nombre; las páginas llevan el resumen y el JSON-LD |
| `meta: true` | además `<title>` y JSON-LD con hasta 50 filas dentro del SVG |
| `meta: { rows: 200 }` | lo mismo con más (o menos) filas; `rows: 0` deja el JSON-LD sin datos |
| `meta: { title: false }` | sin `<title>` (el nombre sigue en `aria-label`) |
| `meta: false` | nada: `aria-label` es el tipo y las páginas dejan el gráfico fuera de su JSON-LD; `configure({ meta: false })` para todos |
| `bare: true` | nada: la marca liviana para celdas de tabla sigue `aria-hidden` |

Las páginas de `toHTML()` lo llevan siempre en el `<head>`: `<title>` (la opción `title` o el nombre del primer gráfico), `<meta name="description">` y un `<script type="application/ld+json">` con el `Dataset` de cada gráfico (en `@graph` si son varios). Cada figura lleva un `<figcaption>` con su descripción: texto HTML de verdad, oculto a la vista, que leen buscadores y LLM. `dashboard()` hace lo mismo, con las filas compartidas una sola vez.
