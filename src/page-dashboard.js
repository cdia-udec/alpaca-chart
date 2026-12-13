// alpaca-chart · entrada mínima para la página de dashboard(): la de toHTML()
// más el montaje del tablero (filtros, KPIs que se recalculan, tablas). El
// plan y el marcado ya vienen hechos en la página (src/dashboard-node.js).
export * from './page.js';
export { mountDashboard } from './dashboard.js';
