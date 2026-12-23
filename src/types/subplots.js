// alpaca-chart · subplots sobre la base (ver src/base.js). Los tipos de sus paneles se importan aparte.
import { registerRenderer, resolve, plot } from '../base.js';
import { subplots } from '../subplots.js';

registerRenderer('subplots', (s, t) => subplots(s, t, { plot, resolve }));

export * from '../base.js';
export { default } from '../base.js';
