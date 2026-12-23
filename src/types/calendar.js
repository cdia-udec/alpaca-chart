// alpaca-chart · calendar sobre la base (ver src/base.js).
import { registerRenderer } from '../base.js';
import { calendar } from '../charts/calendar.js';

registerRenderer('calendar', (s, t) => calendar(s, t));

export * from '../base.js';
export { default } from '../base.js';
