// alpaca-chart · cinta sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { ribbon } from '../charts/ribbon.js';

registerRenderer('ribbon', (s, t) => ribbon(s, t));

export * from '../base.js';
export { default } from '../base.js';
