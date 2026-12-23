// alpaca-chart/types/choropleth · la base más coropletas y mapas de símbolos (sin geometrías incluidas).
import { registerRenderer } from '../base.js';
import { choropleth, symbolMap } from '../charts/choropleth.js';

registerRenderer('choropleth', (s, t) => choropleth(s, t));
registerRenderer('symbolmap', (s, t) => symbolMap(s, t));

export * from '../base.js';
export { default } from '../base.js';
