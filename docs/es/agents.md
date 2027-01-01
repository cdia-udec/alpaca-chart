# alpaca-chart · guía para agentes de IA

Una función, un objeto JSON: tú das los datos y dices qué campo va dónde; la biblioteca lo dibuja (disposición, colores, rótulos, formato de cifras, accesibilidad). Todos los gráficos salen con el estilo **Cantaria** (ocho tintes de lana sobre blanco, Archivo, magenta sólo para lo que destacas mientras el resto queda sin teñir, con `highlight`): no toques colores ni fuentes salvo que la persona lo pida. El estilo se llamaba Alpaca hasta la 0.19.0: `alpaca` y `cantaria` nombran el mismo tema y la misma paleta, y los nombres viejos siguen funcionando.

```js
import { plot, safePlot } from 'alpaca-chart';
const svg = plot({ type: 'bar', data, x: 'region', y: 'ventas' });
```

## Reglas

1. **`data` + los campos (+ `type`) ya es un gráfico completo.** Agrega una opción sólo cuando la persona la pide o los datos la necesitan.
2. **Sin `title`, `subtitle` ni `source` si no los piden** (o si el gráfico sale solo: un archivo, una lámina). Cada uno hace más alto el gráfico; con `height` o `aspect` fijos, achica el trazado.
3. **`data` en la forma que calce:** filas `[{ region: "Biobío", ventas: 1240 }]` para pocas; encabezado + filas `[["region", "ventas"], ["Biobío", 1240]]`, columnas `{ region: [...], ventas: [...] }` o texto CSV para muchas. Tabla ancha: `y: ["ingresos", "costos"]`.
4. **Llama a `safePlot(spec)`**: nunca lanza excepciones. Si `ok` es `false`, aplica el `fix` de cada error y vuelve a llamarla. `warnings` y `suggestions` son propuestas: no cambies el tipo, la disposición ni los textos sólo para acallarlas.
5. **`locale: "en"`** para cifras en inglés (por defecto español, `1.234,5`; también `"pt"`, `"fr"`, `"de"`, `"auto"`).

## Qué tipo usar

Un punto de partida; sirve cualquier tipo que calce. `?` = opcional. Los nombres de seaborn funcionan (`histplot`, `boxplot`, `lmplot`, `pointplot`…), `hue` = `series`, y sin `type` se infiere.

| Para mostrar | `type` | Campos clave |
|---|---|---|
| Comparar categorías | `bar` (`column`) | `x`, `y`, `series?`, `stack?: true \| "percent"`, `top?`, `line?` o `target?` (una meta, mismo eje) |
| Partes de un total, escalas de encuesta, etapas | `pareto`, `funnel`, `likert`, `marimekko`, `lollipop` (variantes de `bar`) | `x`, `y`, `series?`, `order?` |
| Cómo se arma un total | `waterfall` | `x` paso, `y` cambio, `total?` |
| Dos valores por fila y su distancia | `dumbbell` | `x`, `y`, `series` (2+), `diff?`, `sort?: "gap"` |
| Conteo o media (+IC) por categoría | `count` / `barplot`, `point` (`forest` con intervalos) | `x` (+ `y` para la media), `hue?` |
| Cambio en el tiempo | `line` (`area` para volumen, `streamgraph` para muchas) | `x` fecha o año, `y`, `series?`, `ci?` |
| Valores en fechas irregulares (censos) | `line` + `connect: false` | `mark?: "column"`, `spans?: true \| "growth"` |
| Escalas distintas | `line` + `index: true`, o `facet` | **no hay doble eje**; `yScale: "log"` para crecimiento |
| Posiciones en el tiempo / primero vs último | `bump` / `slope` | `x`, `y`, `series`, `top?` |
| Una serie o el rango de una fila en una celda | `spark` / `rail` | `x`, `y` / `value`, `min`, `max`, `band?` |
| Relación | `scatter`, `bubble`, `regplot`, `residplot`, `jointplot` | `x`, `y`, `hue?`, `size?`, `label?`, `connect?`, `quadrants?` |
| Miles de puntos | `hexbin` | `x`, `y` |
| Qué medidas se mueven juntas | `corr`, `clustermap`, `pairplot` | `vars?`, `method?`, `hue?` |
| Distribución | `hist` (`kde: true`), `kde`, `ecdf`, `dotplot` | `x`, `hue?` |
| Distribución por categoría | `box`, `violin`, `strip`, `swarm` / `ridgeline` | `x` categoría, `y`, `hue?` / `x` medida, `y` categoría |
| Perfil | `radar` | `axis`, `value`, `series` (≤ 4) |
| Parte del todo | `donut` / `pie` (≤ 6), `waffle`, `treemap` / `sunburst` / `icicle` | `label`, `value` · `path: [niv1, niv2]`, `value` |
| Muchas partes por fila / composición que cambia | `ribbon` / `alluvial` | `row`, `label`, `value` / `x`, `y`, `series` |
| Grilla de magnitudes | `heatmap` | `x`, `y`, `value` |
| Valores diarios en meses o años | `calendar` | `x` fecha, `value` |
| Grupos | `dendrogram` | `id`, `parent` o `linkage` + `labels`, `cut?` |
| Valor por región | `choropleth` (`symbolmap` para totales) | `geo: "chile" \| "usa" \| "world"` o GeoJSON/TopoJSON, `key`, `value` |
| Lugares sobre un mapa de calles | `pointmap` | `lon`, `lat`, `size?`, `hue?` |
| Conexiones / flujos | `network`, `chord`, `sankey` | `from`, `to`, `value?` |
| Estructura por edad | `pyramid` | `age`, `sex`, `value` |
| Plan, proceso | `gantt`, `flowchart` | `task`, `start`, `end` · `nodes`, `edges` |
| Cifras / valores exactos | `kpi` / `table` | `items: [{ label, value, delta }]` / `columns?`, `total?` |
| Palabras en un texto | `wordcloud` | `text`, `value?` (mejor `bar` + `top`) |

## Las opciones que más se usan

- `highlight: "Ñuble"`: esa va en magenta y el resto se apaga (varias conservan sus colores). `exclude: ["Maule"]` quita entradas y recalcula.
- `legend: "top" | "bottom" | "left" | "right" | false`.
- `format: "percent" | "currency" | "compact" | "integer"` o `{ prefix, suffix, decimals }`; `xScale` / `yScale: "log"`.
- `facet: "region"` (+ `columns`): un panel por valor, con escala común; `row` + `col`: una grilla de dos campos; `sharey: false | "row" | "col"`.
- **Gráficos distintos en una figura:** `plots: [spec, spec, …]` (tipo `subplots`), cada uno hereda datos y campos; `columns`, `layout: ["AAB", "CCB"]`, `widths`, `sharex`, `letters: true`.
- `aspect: "16:9" | "4:3" | "1:1" | "4:5" | "reel"`: sólo cuando la persona pide un formato (lámina, post, historia).
- `dashed` (un nombre, una lista o un campo) o `dashedFrom: 2025` para estimaciones y proyecciones, con `dashedLabel: "Proyección"`.
- `refLines: [{ y: 600, label: "Meta" }]`, `annotations: [{ x: "2024-01", label: "Nueva sucursal" }]`.
- `colorScale: "viridis"` (cualquier mapa de matplotlib, `"RdBu"` diverge en 0) para rampas; `palette: "tab10"`, una familia (`"nordico"`, `"arcilla"`, `"tinta"`) o `[colores]` para categorías; `theme: "noche"` para oscuro.
- `time: "year"`: el último período con su % de cambio; `slider: true` sólo cuando la persona pide recorrer períodos.
- `font`, `textScale: 1.5` para presentaciones; `configure({ … })` fija valores por defecto para todos los gráficos.

La biblioteca ya resuelve: más de 8 series (desde la 9.ª van en gris; usa `highlight` o `facet`), rótulos que chocan, donas de más de 6 partes ("Otros"), rótulos largos (horizontal), números como texto ("1.234,5", "12%"), categorías vacías ("(sin dato)") y decenas de miles de puntos.

## Dashboards

Llama a `safeDashboard({ data, kpis, charts, filters })` (herramienta: `toolDefinition({ kind: 'dashboard' })`). Anchos, filas, colores compartidos y filtros se resuelven solos.

- KPIs desde un campo: `{ label, field, agg: "sum", compare: { field: "year", current: 2025, previous: 2024 }, trendBy: "month" }`; hasta 5 por fila.
- La primera serie de tiempo (o `primary: true`) va a todo el ancho; `filters: ["region"]` filtran todos los gráficos y KPIs.
- Una página que explica: `intro` + `sections: [{ title, text, charts }]`, cada `title` un hallazgo como oración. `insights: true` agrega hallazgos calculados de los datos: revísalos antes de publicar.

## Salidas

- `plot(spec)` → SVG en texto; `toHTML([specs])` → página autocontenida con tooltips y controles; `describe(spec)` → texto alternativo.
- `loader()` → el loader de la biblioteca para cualquier espera, nunca un spinner genérico.
- CLI: `npx alpaca-chart spec.json -o chart.svg`.

Todo lo demás (cada opción de cada tipo, mapas, tablas, temas, metadatos para LLM): https://cdia-udec.github.io/alpaca-chart/es/docs/ (`docs/es/charts.md`, `docs/es/api.md`, `docs/es/dashboards.md`, `docs/es/themes.md`), y el JSON Schema completo vía `schema` / `toolDefinition()`.
