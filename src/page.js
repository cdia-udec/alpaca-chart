// alpaca-chart · entrada mínima para las páginas de toHTML(): la base, el
// dibujo en el navegador (tooltips, sliders, búsqueda) y nada más. Cada página
// suma solo los tipos de gráfico y las geometrías que usa; las que dibujan un
// mapa suman además el registro de geometrías y el loader (src/page-bundle.js).
import { plot, resolve } from './base.js';
import { render, _bind } from './runtime.js';
import { attach } from './interact.js';

_bind(plot, resolve);

export { plot, resolve, render, attach };
