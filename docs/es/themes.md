# Temas

Un tema es un objeto JSON. Pasa un nombre o un objeto; los objetos se combinan en profundidad sobre un tema base, así que solo escribes lo que cambia.

```js
plot({ ...spec, theme: 'noche' });                         // built-in dark theme
plot({ ...spec, theme: { extends: 'noche', marks: { lineWidth: 3 } } });
plot({ ...spec, palette: 'okabe-ito' });                    // shortcut for theme.categorical
plot({ ...spec, palette: 'nordico' });                      // una familia: rampas a juego, claro y oscuro
plot({ ...spec, palettes: ['alpaca', 'arcilla', 'tinta'] });  // alternativas en un SVG
plot({ ...spec, ramp: 'teal' });                            // shortcut for theme.sequential
```

## Valores por defecto de toda la biblioteca

```js
configure({ font: 'Poppins', textScale: 1.4, theme: { extends: 'papel', marks: { lineWidth: 2.5 } } });
```

Cada `plot()`, `render()`, `toHTML()` y dashboard posterior parte de estos valores; la especificación siempre manda. El objeto `theme` propio de una especificación se combina en profundidad **sobre** el tema global, así que `configure({ theme: 'noche' })` más `theme: { marks: { barRadius: 0 } }` sigue siendo oscuro. `configure()` devuelve los valores por defecto actuales y `configure(null)` los borra.

## Tu propio tema, en todas partes

El tema por defecto (`papel`) nunca cambia a menos que lo pidas. Para cambiar el estilo de todos los gráficos, registra un tema una vez y déjalo como predeterminado:

```js
import { registerTheme, configure } from 'alpaca-chart';

registerTheme('acme', {
  extends: 'papel',              // or 'noche', or another registered theme
  background: '#FFFFFF',         // alias of surface
  text: '#111827',               // alias of ink
  lede: '#4B5563',
  muted: '#6B7280',
  grid: { color: '#EEF0F4', dash: '2 3', width: 1 },
  axis: '#C7CBD6',
  categorical: 'tab10',          // any palette or matplotlib qualitative map
  sequential: 'viridis',         // any colormap name
  tooltip: { bg: '#111827', ink: '#FFFFFF' },
  radius: 2,                     // bar, tile and swatch corners
  font: 'Inter',                 // Google Fonts name or CSS stack
});

configure({ theme: 'acme' });
```

`theme: 'acme'` también funciona en cada gráfico, y `{ extends: 'acme', … }` se construye sobre él. Los colores se validan: todo lo que no sea un color CSS (hex, `rgb()`, `hsl()` o un nombre de color) se descarta y se mantiene el valor base.

## Temas incluidos

| Nombre | Modo | Superficie | Uso |
|---|---|---|---|
| `papel` (alias `light`, `cantaria`, `alpaca`) | claro | `#FFFFFF` blanco, tinta azul marino | por defecto |
| `noche` (alias `dark`, `cantaria-noche`, `alpaca-noche`) | oscuro | `#071D40` azul marino profundo, texto vellón | páginas oscuras, presentaciones |

Ambos comparten los mismos ocho tonos, escalonados por separado para cada superficie y validados sobre ella. Es el estilo **Cantaria**. Se llamaba Alpaca hasta la 0.19.0, y los nombres viejos siguen funcionando: el tema, la paleta o la rampa `alpaca` es el mismo que `cantaria` (que necesita una versión posterior a la 0.19.0). Su idea es la lana: una serie se tiñe y lo que no importa queda sin teñir. Tinta azul marino `#082959` sobre blanco, ocho tintes para las series (índigo, coral, lila, turquesa, ámbar, ciruela, verde agua, cobre), rampas de lana cruda a índigo, y magenta cochinilla `#DC008D` sólo para lo que destacas con `highlight` (`highlightColor` lo cambia): el resto vuelve a la lana `#D2CEC7`. Una sola línea tiene peso, la base de 1,5 px en tinta; la grilla son filetes finos. El texto va en Archivo, ancha para los títulos y angosta para los rótulos, nunca bajo 11,5 px; Chivo Mono es sólo para código.

## Claves

| Clave | Tipo | Significado |
|---|---|---|
| `extends` | nombre u objeto de tema | Base sobre la que se combina (por defecto `papel`, o `noche` cuando `mode: 'dark'`). |
| `mode` | `'light' \| 'dark'` | Afecta los tooltips y el contraste del texto sobre rellenos. |
| `surface` (alias `background`) | color | Fondo del gráfico. También se usa en las separaciones de 2 px y en los anillos alrededor de las marcas. |
| `ink` (alias `text`), `lede`, `muted` | color | Texto principal, texto secundario, texto de ejes y de la fuente. |
| `grid` | color o `{ color, dash, width }` | Líneas de cuadrícula (por defecto 1 px, continuas). `dash: '2 3'` dibuja líneas de cuadrícula punteadas. |
| `axis` | color o `{ color, width }` | Líneas base. |
| `baseline` | color | La línea donde se apoyan barras y áreas (1,5 px, en tinta). |
| `tooltip` | `{ bg, ink }` | Colores de la tarjeta del tooltip en el navegador (por defecto: tarjeta blanca en temas claros, azul marino en oscuros). |
| `radius`, `barRadius` | número | Radio de las esquinas de las barras (por defecto 1,5). `radius` lo fija para todas las marcas que tienen esquinas. |
| `tint`, `tint2` | color | Rellenos discretos: tarjetas KPI, rieles de deslizadores, medidores. |
| `dim` | color | Marcas atenuadas cuando se usa `highlight`. |
| `other` | color | El grupo "Otros" y las series desde la novena. |
| `categorical` | colores, paleta o nombre de mapa de colores | Colores de identidad, asignados en este orden. |
| `sequential` | colores, rampa o nombre de mapa de colores | De claro → oscuro, para mapas de calor y mapas. |
| `diverging` | colores, rampa o nombre de mapa de colores | Dos polos con un punto medio neutro. |
| `status` | `{ good, warning, critical }` | Deltas y medidores de KPI. Nunca se usa para series. |
| `font` | `{ family, mono, import, stretch, titleStretch }` | Pila de fuentes y URL opcional de su hoja de estilos (`fontImport: true` la incrusta en el SVG). Desde un spec, `import` debe ser https en Google Fonts, Bunny Fonts, Adobe Fonts (Typekit) o cdnfonts; otros hosts se descartan. Los temas registrados con `registerTheme()` conservan cualquier URL https, y `configure({ fontHosts: ['fonts.ejemplo.com'] })` permite más hosts. `stretch` y `titleStretch` son el ancho de rótulos y títulos, en %, para fuentes variables con eje de ancho (Archivo: 90 y 104). |
| `type` | `{ title, subtitle, label, axis, legend, source, titleWeight }` | Tamaños de letra en px. Los títulos se achican de forma automática en anchos angostos. |
| `marks` | `{ barRadius, barMax, barMaxH, lineWidth, pointRadius, gap, ring, areaOpacity, bandOpacity, dotOpacity }` | Geometría de las marcas. |
| `axes` | `{ inside, grid }` | `inside: true` pone las etiquetas de y sobre sus líneas de cuadrícula, dentro del gráfico (más ancho para los datos). |
| `layout` | `{ padding }` | Margen exterior de todos los gráficos con este tema (mismas formas que la opción `padding`). Por defecto 8 arriba y abajo, 0 a los lados. |

## Familias de paletas

Catorce familias de ocho colores cada una. Todas tienen una versión para fondo claro y otra para fondo oscuro, y sus propias rampas secuencial y divergente. Desde la 9ª serie, las marcas van en gris («Otros») y `lint` sugiere `highlight` o dividir el gráfico.

```js
plot({ ...spec, palette: 'nordico' });                    // categórica + rampas a juego
plot({ ...spec, palette: 'nordico', theme: 'noche' });    // la misma familia, escalonada para fondo oscuro
configure({ palette: 'arcilla' });                        // todos los gráficos
```

| Nombre | Familia | Claro (orden fijo) |
|---|---|---|
| `alpaca`, `cantaria` | Cantaria: la de fábrica | `#3A3DC1` `#F37255` `#B094E2` `#009399` `#E3A638` `#763E7F` `#5CBE96` `#AD5B33` |
| `cdia` | CDIA: viva | `#3A47B8` `#D42A5E` `#E8A33D` `#1E9C89` `#7B5CD6` `#B5562E` `#5BA3E0` `#8E9A2F` |
| `arcilla` | Arcilla: cálida y apagada | `#A6603C` `#859C7B` `#6C4953` `#649CC2` `#D6A57E` `#526344` `#816E99` `#AB9117` |
| `nordico` | Nórdico: verdes y azules apagados | `#345481` `#B78C8C` `#3A725E` `#96B1D3` `#D2A863` `#72679B` `#A75B3E` `#7B9D66` |
| `tinta` | Tinta: suave y apagada | `#39508A` `#929EBA` `#844B40` `#DDA271` `#5E75A7` `#6AA388` `#73547E` `#907227` |
| `fiesta` | Fiesta: viva | `#6C3EBD` `#E99B08` `#00A57F` `#D94100` `#2877D0` `#9EB85B` `#A8321E` `#43B5CD` |
| `tierra` | Tierra: cálida | `#9B2704` `#DAA623` `#677A35` `#AF8B7C` `#007B79` `#67483D` `#7EAABD` `#71527E` |
| `bosque` | Bosque: verde | `#416A4D` `#D9A517` `#A34102` `#69A038` `#6B4A85` `#3FA1A0` `#CD8364` `#346F94` |
| `joya` | Joya: viva | `#5A3B9C` `#CC9110` `#00866F` `#9F2A28` `#4665B8` `#747C00` `#3EB2C2` `#D77857` |
| `pastel` | Pastel: clara | `#E46F51` `#6795E0` `#60C09D` `#DCA102` `#BDA1EB` `#73999A` `#A2B858` `#9B685F` |
| `costa` | Costa: mar | `#1A7B84` `#CD4C0D` `#67BAAD` `#E2A14B` `#32517D` `#979468` `#848DCF` `#8A4734` |
| `ocaso` | Ocaso: cálida | `#5D418A` `#F09C21` `#A21E09` `#A98BCB` `#89603C` `#D87D6D` `#3D6698` `#8D9840` |
| `cobre` | Cobre: cálida | `#B55D46` `#D4A84F` `#753F35` `#DA7F61` `#835F12` `#3D9FA3` `#4A6987` `#7F9F6B` |
| `hielo` | Hielo: de azul marino a hielo | `#2E5297` `#7BB7DA` `#1D777B` `#9D99C2` `#435A73` `#50AC90` `#A5664C` `#715CA6` |

Todas pasan las mismas pruebas en su orden fijo, en claro y en oscuro: banda de luminosidad, separación para daltonismo entre vecinos (ΔE ≥ 8) y visión normal (ΔE ≥ 15). Las apagadas usan un piso de croma de 0,04 en vez de 0,10 (`validatePalette(colores, { minChroma: 0.04 })`). Dos colores que no son vecinos pueden parecerse para una persona con daltonismo: deja los nombres en el gráfico. Un color claro dibujado como línea o punto se oscurece hasta llegar a 3:1 contra el fondo.

Las rampas de la familia sólo reemplazan a las de fábrica: `ramp`, `colorScale` o un tema con su propia `sequential` / `diverging` siguen mandando. Cada nombre sirve también suelto: `theme: { categorical: 'nordico' }`, `'nordico-noche'` para la lista oscura, `ramp: 'nordico'` y `'nordico-diverging'`. `paletteFamilies` las exporta todas y `familyColors(nombre, modo)` devuelve `{ categorical, sequential, diverging }` para un modo.

### Varias alternativas en un SVG

`palettes` escribe las alternativas en el mismo archivo, para que el lector (o tu página) cambie el aspecto sin un SVG nuevo:

```js
plot({ ...spec, palettes: ['alpaca', 'arcilla', 'nordico', 'tinta'] });   // o palettes: true para todas las familias
```

```html
<html data-palette="nordico">   <!-- sirve cualquier ancestro; sin el atributo se ve la primera -->
```

El primer nombre (o `palette`, si viene) es la de por defecto y va en los atributos, así que un `<img>` la muestra. Cada una de las otras es una [piel](#pieles-varios-juegos-de-colores-en-un-svg) bajo `[data-palette="nombre"]`; los mapas de calor, mapas y treemaps cambian también sus rampas. `toHTML()` agrega una fila de botones que pone `data-palette` en la página, los dashboards pasan `palettes` a cada gráfico y `configure({ palettes })` lo activa en todos (`palettes: null` lo apaga en uno). `data-palette` lleva el nombre que escribiste en la lista; con `palettes: true`, la familia de fábrica va como `alpaca`.

## Paletas y rampas con nombre

| Paletas (`categorical`) | Rampas (`sequential` / `diverging`) |
|---|---|
| las 14 familias de arriba (`alpaca` por defecto) y cada `-noche`, `okabe-ito`, `tableau10`, `udec`, más las de matplotlib `tab10`, `tab20`, `tab20b`, `tab20c`, `Set1`, `Set2`, `Set3`, `Pastel1`, `Pastel2`, `Paired`, `Accent`, `Dark2` | `alpaca` (también `cantaria`), `laguna`, `verde`, `teal`, `ciruela`, `terracota`, `miel`, `amber`, `oliva`, `indigo`, `magenta`, `gris`, `indigo-magenta`, `teal-rust`, `laguna-terracota`, `verde-ciruela`, `ciruela-miel`, `oliva-violeta`, `gris-terracota`, cada familia y `<familia>-diverging`, más todos los mapas de colores de matplotlib (consulta [Escalas de color](colorscales.md)) |

## Validar una paleta

```js
import { validatePalette } from 'alpaca-chart';

validatePalette(['#223C6A', '#E69B0A', '#D21428'], { mode: 'light', surface: '#FFFFFF', locale: 'en' });
// { ok: false, checks: [
//   { name: 'lightness', status: 'fail', detail: 'Outside the lightness band 0.43–0.77: #223C6A' }, … ] }
```

| Prueba | Umbral | Por qué |
|---|---|---|
| Banda de luminosidad | OKLCH L 0.43–0.77 (claro), 0.48–0.67 (oscuro) | Demasiado claro desaparece; demasiado oscuro se lee como texto. |
| Croma mínimo | OKLCH C ≥ 0.10 | Por debajo, un tono se lee como gris. |
| Separación para daltonismo | ΔE OKLab × 100 ≥ 8 entre vecinos, con protanopía y deuteranopía simuladas (Machado 2009) | Los vecinos deben seguir distinguiéndose con deficiencias de visión del color. |
| Separación con visión normal | ΔE ≥ 15 | Los vecinos deben ser fáciles de distinguir para todos. |
| Contraste con la superficie | ≥ 3:1, solo advertencia | Por debajo, las marcas necesitan etiquetas visibles. |

Usa `pairs: 'all'` para diagramas de dispersión y mapas, donde dos colores cualesquiera pueden quedar uno al lado del otro. La paleta incluida pasa la prueba de todos los pares para sus tres primeros colores; por eso `lint` advierte sobre diagramas de dispersión con más de tres grupos.

`lint(spec)` ejecuta esta validación de forma automática cada vez que una especificación trae su propia paleta. Los mensajes siguen `locale` (español por defecto, `'en'` para inglés).

## Colores que decide la página

Cualquier color de un spec (`colors`, `palette`, `ramp`, `colorScale`, cualquier clave del tema) puede ser una variable CSS con un respaldo:

```js
plot({ ...spec, palette: ['var(--accent, #3A47B8)'], theme: { ink: 'var(--ink, #141A3F)', grid: 'var(--rule, #E9EBF3)' } });
```

La marca se escribe con la variable, así que una sección, un modo oscuro o un cambio de marca en la página la recolorea sin un SVG nuevo. Con el respaldo calcula la biblioteca (el texto sobre una marca elige blanco u oscuro a partir de él, los tintes se mezclan desde él), y es lo que muestra el SVG fuera de la página, en un `<img>` o en un archivo. Una variable sin respaldo hex o `rgb()` es un error.

## Pieles: varios juegos de colores en un SVG

Un sitio estático no puede entregar otro relleno cuando el lector cambia de aspecto: el relleno ya está en el archivo. `skins` escribe todos los juegos en el mismo SVG y deja que el CSS de la página elija:

```js
plot({
  ...spec,
  skins: [
    { palette: ['#6E86C8', '#D9714F'] },                                     // la de siempre, en los atributos
    { when: 'html.classic', palette: ['#0B3F8C', '#D52B1E'], theme: { surface: '#FFFFFF' } },
  ],
});
```

Cada piel cambia sólo colores (`theme`, `palette`, `ramp`, `colorScale`, `colors`) y se dibuja aparte; donde dos pieles difieren, la marca recibe una variable CSS definida en el `<style>` del propio SVG bajo el selector `when` de cada piel. Los atributos conservan la primera piel, así que un `<img>` y el resaltado desde la leyenda siguen funcionando. Posiciones, textos y orden tienen que salir iguales en todas las pieles; si no, `plot` lanza un error. Las pieles se combinan con los colores como variables CSS, y `configure({ skins })` las fija para todos los gráficos (`skins: null` las apaga en uno).

## Marcas livianas (`bare`)

Una página que dibuja un riel o una sparkline en cada fila de una tabla (cientos por página, cada uno dos veces para ancho y angosto) paga un marco que una celda no necesita. `bare: true` escribe el SVG más chico que todavía dibuja las mismas marcas:

- sin bloque `<style>` (el CSS propio del tipo se queda: las vistas de un mapa, las fichas de una tabla), sin `role`, `aria-label` ni `<desc>` pero con `aria-hidden="true"`: el HTML de alrededor (el nombre de la fila, su cifra) lleva el sentido;
- sin grupos vacíos, sin fondo (salvo `background: true`), sin atributos `data-pa-*` (no hay runtime), sin `max-width:100%` en línea (que le da al SVG un ancho mínimo de cero y encoge la columna de una tabla automática), y `font-family` sólo si hay texto y no es `inherit`;
- un riel pone su `data-tip` en la raíz, así que responde la caja entera sin un rectángulo invisible; los trazos rectos son `<path d="M x y H x2">` y las referencias de un mismo color comparten un trazo.

Un color `var(--x, #respaldo)` se escribe una vez, en el style, sin el atributo de presentación: `style="stroke:var(--x, #eee4d4)"`. Es seguro en cualquier página (el style en línea acepta `var()` y el respaldo cubre una variable no definida), pero no en archivos SVG ni rasterizadores que ignoran el CSS: ahí, sin `bare`.

**Pieles.** Con `bare`, cada piel se dibuja aparte y se unen así:

- la misma variable de la página en todas las pieles (`var(--ground-2, #eee4d4)` y `var(--ground-2, #eef2f7)`) es de la página, que ya la reasigna en cada piel: se escribe una vez, con el respaldo de la primera piel, y no necesita reglas;
- un color que cambia entre pieles (dos literales, o `--azul` en una y `--accent` en otra) pasa a una variable con nombre por sus colores, `--pa-<hash>`, sobre la clase `pa-skins`. Sus reglas van en un `<style>` de cada SVG; con `bare: { skinCSS: false }` no van, y `skinCSS(specs)` las devuelve para escribirlas una vez en la página. Todos los SVG con los mismos colores comparten la variable, así que una hoja sirve a todos.

```js
import { plot, skinCSS } from 'alpaca-chart';
const rieles = filas.map((f) => ({ type: 'rail', data: [f], value: 'v', domain: ['lo', 'hi'], bare: { skinCSS: false }, skins }));
const css = skinCSS(rieles);   // ".pa-skins{--pa-k1:#6e86c8}html.classic .pa-skins{--pa-k1:#0b3f8c}", o "" si sólo cambian variables de la página
const celdas = rieles.map(plot);
```

Sin las reglas de las pieles, una marca se ve con la primera piel, nunca con un relleno negro. Un color que es `var()` en una piel y literal en otra no se puede unir y lanza un error: usa una variable en ambas (o en ninguna).

## El color sigue a la entidad

Los colores se asignan a entidades, nunca a posiciones:

- Con `time`, los colores se calculan sobre todos los períodos, así que un grupo mantiene su color mientras se mueve el deslizador aunque cambie su posición en el ranking.
- Con `focus` (navegación en profundidad), el subárbol mantiene la familia de colores de su padre.
- Con `facet`, todos los paneles comparten un mismo mapa de colores.
- `colors: { "Copper": "#B5562E" }` fija cualquier entidad a un color.
