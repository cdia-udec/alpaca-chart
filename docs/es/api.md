# Referencia de la API

```js
import {
  plot, safePlot, lint, describe, render, toHTML, configure,
  dashboard, safeDashboard, renderDashboard, lintDashboard, planDashboard,
  schema, dashboardSchema, toolDefinition, validatePalette, registerGeo, countWords,
} from 'alpaca-chart';
```

Los tipos completos están en [`index.d.ts`](../index.d.ts) y cada opción del spec, en [`schema.json`](../schema.json).

## Dibujo

### `plot(spec)`

Dibuja un gráfico y devuelve una cadena SVG. Funciona en Node, Deno, Bun y el navegador. Lanza un `PlotError` cuando el spec no se puede dibujar; el `hint` del error dice cómo corregirlo.

```js
const svg = plot({ type: 'bar', data, x: 'region', y: 'sales', title: 'Biobío leads with 30%' });
```

La raíz `<svg>` lleva `style="max-width:100%;height:auto;…"` para achicarse con su contenedor. `inlineSize: false` deja fuera esas dos (width, height y viewBox quedan), y el CSS de la página fija el tamaño sin `!important`.

### `safePlot(spec)`

La versión que debes exponer como herramienta de un agente: nunca lanza excepciones.

```js
const { ok, svg, type, description, errors, warnings, suggestions } = safePlot(spec);
```

| Campo | Significado |
|---|---|
| `ok` | `true` cuando el gráfico se dibujó y `errors` está vacío. |
| `svg` | La cadena SVG, o `null`. |
| `type` | El tipo de gráfico resuelto (útil cuando `type` se infirió). |
| `description` | Texto alternativo del gráfico. |
| `errors` | Problemas que impiden dibujar el gráfico: `{ code, message, fix }`. |
| `warnings` | Problemas que vuelven el gráfico engañoso o difícil de leer. |
| `suggestions` | Mejoras de diseño, como un mejor título o `highlight`. |

### `lint(spec)`

Revisa un spec sin dibujarlo y devuelve `{ ok, type, errors, warnings, suggestions }`. Los mensajes siguen el `locale` del spec (español por defecto, inglés con `locale: "en"`); cada uno trae un `fix` con el cambio que hay que hacer.

### `dashboard(spec)` · `safeDashboard(spec)` · `renderDashboard(el, spec)`

Un dashboard HTML autocontenido con una disposición según buenas prácticas, colores compartidos, KPI y filtros. `safeDashboard` nunca lanza excepciones y devuelve `{ ok, html, plan, errors, warnings, suggestions }`; un gráfico que no se puede dibujar da `ok: false` con un error que lo nombra, y aun así el `html` con los demás; `renderDashboard` dibuja dentro de un elemento en el navegador; `lintDashboard` revisa; `planDashboard` devuelve las decisiones de disposición. Consulta [Tableros](dashboards.md).

### `describe(spec)`

Devuelve una descripción en texto del gráfico, como "Mayor: Biobío con 1.240 (30%)…". El mismo texto va en el `<desc>` del SVG para los lectores de pantalla.

### `skinCSS(specs)`

Las reglas de las pieles de specs `bare` dibujados con `bare: { skinCSS: false }`, para escribirlas una vez en la página en vez de una vez por SVG: `".pa-skins{--pa-k1:#6e86c8}html.classic .pa-skins{--pa-k1:#0b3f8c}"`. Cada variable va una vez aunque la compartan muchos specs; vacío si sólo cambian variables de la página entre pieles. Ver [Marcas livianas](themes.md#marcas-livianas-bare).

### `compact: true` (opción del spec)

Para páginas HTML con muchos gráficos en línea y sin el código de interacción de alpaca-chart: el mismo dibujo, en un navegador, en menos bytes.

- **skins**: el color de una piel es una clase (`class="f3"`) en vez de `fill="#hex" style="fill:var(--pa-s3)"`. La regla `.f3{fill:var(--pa-s3)!important}` reemplaza al estilo en línea, así que sigue ganando a las reglas de la página sin `!important`.
- **root**: sin `xmlns`, `font-family="inherit"`, `data-pa-mode/lang/top` ni el estilo de tamaño (pasa a la clase `.pa-chart`). Sin título, el nombre accesible es el `<desc>` (`aria-labelledby`).
- **tips**: las líneas de los tooltips van una vez en la raíz (`data-tips`) y cada marca lleva sus índices en base 36 (`data-t="0 4 a"`), sólo si ocupa menos y nunca en un mapa con vistas. Se leen con `tipOf(el)`, de `alpaca-chart/views` (`TIP_SELECTOR` para `closest()`).
- **hoist**: un atributo heredable (font-size, text-anchor, stroke-width…) que declaran todos los hijos de un `<g>` pasa al `<g>`. Nunca `fill` ni `stroke`.
- Las columnas de hover de las líneas (`crosshair: false`) van en un solo `<g class="pa-cols" fill="transparent">`.

`compact: { tips: false }` (o `skins`, `root`, `hoist`) apaga una parte. Las reglas van en el `<style>` de cada SVG, o una vez en la página con `baseCSS({ compact: true })` y `baseCSS: false`. No sirve para un archivo SVG suelto ni un `<img>`.

### `baseCSS({ accent, compact })`

Las reglas que cada gráfico lleva en su `<style>` y son iguales en todos (atenuado al pasar, foco de teclado, zoom de mapas; unos 430 bytes), para escribirlas una vez en la hoja de la página cuando los gráficos se dibujan con `baseCSS: false`. A diferencia de `bare`, el gráfico conserva `role`, `aria-label` y `<desc>`, y lo propio (pieles, vistas) queda en su `<style>`. `accent` es el color del contorno de foco: cualquier color CSS o `var(--x)`; por omisión, `currentColor`.

```js
const css = baseCSS({ accent: 'var(--accent)' });   // a site.css, una vez
plot({ ...spec, baseCSS: false });                    // cada gráfico, sin ellas
```

## En el navegador

### `render(target, spec, opts?)`

Dibuja dentro de un elemento (un selector CSS o un nodo del DOM) con tooltips, ancho adaptable, controles de tiempo cuando el spec los pide (`slider: true`), drill-down en treemaps y sunbursts, clic para enfocar en redes, fases plegables en Gantt y clics en la leyenda (shift + clic excluye una entrada; en treemaps y sunbursts, un clic hace zoom en la categoría).

```js
const chart = alpacaChart.render('#chart', spec);
chart.update({ ...spec, highlight: 'Ñuble' });   // redraw
chart.destroy();                                // remove listeners and markup
```

| Opción | Significado |
|---|---|
| `controls` | `false` oculta los controles de tiempo aunque el spec los pida (`slider: true`). |

El controlador expone `svg` (el elemento `<svg>` actual), `spec` y `view`: lo que el lector cambió desde que se dibujó, como el orden, la página y la búsqueda de una tabla, el período o el grupo ampliado. `render(el, { ...spec, ...view })` recupera ese estado.

Los gráficos también se leen con el teclado y al tacto: consulta [En el navegador](charts.md#en-el-navegador).

### `attach(root)`

Agrega tooltips a un contenedor que ya tiene un SVG de alpaca-chart, por ejemplo uno generado en el servidor.

### `loader(opts?)`

El HTML del loader de la biblioteca (un `<div role="status">`, listo para `innerHTML`) para cualquier espera: datos que todavía cargan, un gráfico por dibujarse. Úsalo en vez de un spinner genérico. Respeta `prefers-reduced-motion`.

| Opción | Significado |
|---|---|
| `kind` | `"alpaca"` (por defecto: el ícono con la luz recorriendo sus facetas), `"cantaria"` (la cantaria, un ciervo volante chileno, batiendo las alas) o `"spinner"` (seis triángulos, del color del texto). |
| `label` | Una línea de estado visible debajo, en Archivo. Sin ella, "Cargando…" (o "Loading…" con `locale: "en"`) queda solo para lectores de pantalla. |
| `size` | Tamaño en px (96, o 16 el spinner). |
| `color` | Tiñe el spinner, el cuerpo del escarabajo y la línea de estado. |

`render()` lo muestra solo mientras descarga un mapa por URL; `loading: false` en el spec lo apaga (`loading: "spinner"` o un texto eligen el tipo o la etiqueta).

#### Ejemplo en vivo

El ícono (`kind: "alpaca"`), el escarabajo (`kind: "cantaria"`) y el spinner sobre fondo claro y en el tema oscuro. El botón muestra el loader 1,5 s y luego dibuja el gráfico en su lugar, como hace una página cuando llegan sus datos. El escarabajo, el spinner y la línea de estado toman el color del texto de la página, así que se leen en ambos temas; con `prefers-reduced-motion` quedan quietos, y los lectores de pantalla oyen la etiqueta (`role="status"`). Fuera del sitio, míralo en la [galería de ejemplos](https://cdia-udec.github.io/alpaca-chart/es/examples/#loader).

```js
const el = document.getElementById('chart');
// mientras llegan los datos (o { kind: 'spinner' })
el.innerHTML = loader({ label: 'Cargando datos…' });
const data = await fetch('/ventas.json').then((r) => r.json());
// el gráfico reemplaza al loader
render(el, { type: 'bar', data, x: 'region', y: 'ventas' });
```

### `toHTML(specs, opts?)`

Una página HTML autocontenida con uno o más gráficos interactivos. Incluye solo los módulos de la biblioteca que la página necesita (sus tipos de gráfico y geometrías), y los datos compartidos van una sola vez.

| Opción | Por defecto | Significado |
|---|---|---|
| `title` | `"Gráficos"` | Título de la página. |
| `lang` | `"es"` | Idioma de la página. |
| `columns` | `1` | Con dos o más, los gráficos se ordenan en una grilla. |

## Configuración

### `configure(options)`

Define valores por defecto para todos los gráficos siguientes; el spec siempre tiene prioridad.

```js
configure({ font: 'Poppins', textScale: 1.5, locale: 'en' });
configure();       // returns the current defaults
configure(null);   // clears them
```

Acepta cualquier opción del spec: `font`, `textScale`, `locale`, `theme`, `palette`, `ramp`, `colorScale`, `legend`, etc. Si un spec trae su propio objeto `theme`, este se combina sobre el global.

### `registerTheme(name, theme)`

Registra un tema con nombre (combinado sobre `extends`, `papel` por defecto) para que `theme: name` y `configure({ theme: name })` puedan usarlo. Consulta [Temas](themes.md#tu-propio-tema-en-todas-partes).

```js
registerTheme('acme', { background: '#FFF', text: '#111', categorical: 'tab10', grid: { dash: '2 3' } });
configure({ theme: 'acme' });
```

### `colorScaleNames()` · `resolveColorScale(name)`

Todos los nombres de escalas de color agrupados por tipo (`sequential`, `diverging`, `cyclic`, `qualitative`), y las paradas de una escala: `{ name, stops, kind }`. `interpolateColor(stops, t)` devuelve el color en `t ∈ [0, 1]` (OKLab).

### `validatePalette(colors, opts?)`

Revisa una paleta propia con las mismas pruebas que pasa la paleta incluida. Consulta [temas](themes.md#validar-una-paleta).

```js
validatePalette(['#223C6A', '#E69B0A', '#D21428'], { mode: 'light', surface: '#FFFFFF' });
// → { ok: false, checks: [{ name: 'lightness', status: 'fail', detail: '…' }, …] }
```

### `registerGeo(name, featureCollection, aliases?)`

Registra tu propio GeoJSON para que los specs puedan usar `geo: name`. Chile y el mundo vienen incluidos.

## Para agentes

### `toolDefinition({ name?, flavor?, kind?, compact? })`

Devuelve una definición de herramienta construida a partir del JSON Schema: `flavor: "anthropic"` (por defecto) entrega `{ name, description, input_schema }` y `flavor: "openai"` entrega `{ type: "function", function: { … } }`. `kind: "dashboard"` describe un tablero en vez de un gráfico.

La definición completa ocupa unos 109.000 caracteres. `compact: true` deja los tipos y las opciones principales en unos 9.000: úsala cuando el contexto es escaso, y deja que los errores de `safePlot` guíen lo demás.

```js
import Anthropic from '@anthropic-ai/sdk';
import { safePlot, toolDefinition } from 'alpaca-chart';

const client = new Anthropic();
const res = await client.messages.create({
  model: process.env.ANTHROPIC_MODEL,
  max_tokens: 4096,
  tools: [toolDefinition()],
  messages: [{ role: 'user', content: 'Plot the distribution of service times per clinic: …' }],
});
const call = res.content.find((b) => b.type === 'tool_use');
const { ok, svg, errors } = safePlot(call.input);
// If !ok, send `errors` back as the tool_result: every error carries a `fix`.
```

### `schema`

El JSON Schema de un spec, publicado también como [`schema.json`](../schema.json) e importable como `alpaca-chart/schema.json`.

## Utilidades

| Exportación | Significado |
|---|---|
| `TYPES` | Todos los nombres de tipos de gráfico. |
| `themes`, `getTheme(t)`, `themeFor(spec)` | Los temas incluidos y el tema resuelto de un spec. |
| `palettes`, `ramps` | Paletas categóricas con nombre y rampas secuenciales y divergentes. |
| `timeValues(spec)` | Valores ordenados del campo `time`. |
| `makeFormat(fmt, locale, values)` | El formateador de números que usaría un gráfico. |
| `formatNumber(v, decimals, locale)`, `formatCompact(v, locale)` | Formato de números según el idioma. |
| `squarify(items, x, y, w, h)` | El algoritmo de disposición del treemap. |
| `bundleSource()` | Solo en Node: la versión para navegador como cadena, para incrustarla. |

## Puntos de entrada del paquete

| Importación | Contenido |
|---|---|
| `alpaca-chart` | Todo lo anterior (módulo ES). |
| `alpaca-chart/core` | `plot()`, `configure()`, temas, pieles y todos los tipos salvo mapas y tablas. Sin geometrías incluidas, lint, esquema ni tableros: para empaquetadores sin tree-shaking. |
| `alpaca-chart/types/<archivo>` | La base más una familia: `line` (line, area), `bar` (bar, column, count), `scatter`, `treemap`, `sunburst`, `donut`, `dist`, `regplot`, `categorical`, `radar`, `network`, `chord`, `pyramid`, `flowchart`, `gantt`, `wordcloud`, `heatmap`, `corr`, `sankey`, `kpi`, `waterfall`, `ridgeline`, `hexbin`, `calendar`, `subplots`, `choropleth` (registra también `symbolmap`), `pointmap`, `bump`, `waffle`, `dendrogram`, `dotplot`, `dumbbell`, `ribbon`, `alluvial`, `rail`, `spark`. Las dos de mapas vienen sin geometrías: pasa la tuya. Se combinan importando varias. |
| `alpaca-chart/maps` | La base más `choropleth`, `symbolmap`, `pointmap` y `registerGeo()`, sin las geometrías incluidas: pasa tu propio GeoJSON/TopoJSON. |
| `alpaca-chart/table` | La base más `table`. |
| `alpaca-chart/schema.json` | El JSON Schema. |
| `alpaca-chart/browser` | `dist/alpaca-chart.js`: un `<script>` que define `window.alpacaChart`, y `window.cantariaChart` para el mismo objeto. |
| `alpaca-chart/browser/geo` | `dist/alpaca-chart-geo.js`: geometrías de Chile y del mundo para la versión de navegador. |
| `alpaca-chart/geo/chile`, `alpaca-chart/geo/world` | Las geometrías como módulos ES. |
