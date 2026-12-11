// alpaca-chart · dumbbell sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { dumbbell } from '../charts/dumbbell.js';

registerRenderer('dumbbell', (s, t) => dumbbell(s, t));

export * from '../base.js';
export { default } from '../base.js';
