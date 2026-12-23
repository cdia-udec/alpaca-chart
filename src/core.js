// alpaca-chart · núcleo: la base más todos los tipos que no necesitan mapas ni tablas.
//
//   import { plot } from 'alpaca-chart/core';
//
// No importa las geometrías incluidas (Chile, EE. UU., mundo), ni las tablas, ni
// el lint, el esquema o los tableros. Los mapas se suman con 'alpaca-chart/maps',
// las tablas con 'alpaca-chart/table'; un solo tipo, con 'alpaca-chart/types/<tipo>'.
// `alpaca-chart` (la entrada de siempre) lo trae todo.
import './types/bar.js';
import './types/line.js';
import './types/scatter.js';
import './types/treemap.js';
import './types/sunburst.js';
import './types/donut.js';
import './types/dist.js';
import './types/regplot.js';
import './types/categorical.js';
import './types/radar.js';
import './types/network.js';
import './types/chord.js';
import './types/pyramid.js';
import './types/flowchart.js';
import './types/gantt.js';
import './types/wordcloud.js';
import './types/heatmap.js';
import './types/corr.js';
import './types/sankey.js';
import './types/kpi.js';
import './types/spark.js';
import './types/bump.js';
import './types/waffle.js';
import './types/dendrogram.js';
import './types/dotplot.js';
import './types/rail.js';
import './types/ribbon.js';
import './types/dumbbell.js';
import './types/alluvial.js';
import './types/waterfall.js';
import './types/ridgeline.js';
import './types/hexbin.js';
import './types/calendar.js';
import './types/subplots.js';

export * from './base.js';
export { default } from './base.js';
