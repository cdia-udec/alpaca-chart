// alpaca-chart · ridgeline sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { ridgeline } from '../charts/ridgeline.js';

registerRenderer('ridgeline', (s, t) => ridgeline(s, t));

export * from '../base.js';
export { default } from '../base.js';
