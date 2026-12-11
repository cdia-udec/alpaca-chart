// alpaca-chart · alluvial sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { alluvial } from '../charts/alluvial.js';

registerRenderer('alluvial', (s, t) => alluvial(s, t));

export * from '../base.js';
export { default } from '../base.js';
