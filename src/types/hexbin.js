// alpaca-chart · hexbin sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { hexbin } from '../charts/hexbin.js';

registerRenderer('hexbin', (s, t) => hexbin(s, t));

export * from '../base.js';
export { default } from '../base.js';
