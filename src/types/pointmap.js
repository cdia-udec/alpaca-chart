// alpaca-chart/types/pointmap · la base más el mapa de puntos sobre calles.
import { registerRenderer } from '../base.js';
import { pointmap } from '../charts/pointmap.js';

registerRenderer('pointmap', (s, t) => pointmap(s, t));

export * from '../base.js';
export { default } from '../base.js';
