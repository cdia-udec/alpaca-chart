// alpaca-chart · waterfall sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { waterfall } from '../charts/waterfall.js';

registerRenderer('waterfall', (s, t) => waterfall(s, t));

export * from '../base.js';
export { default } from '../base.js';
