// Registra las 16 regiones de Chile como 'chile' (alias 'chile-regiones').
import { registerGeo } from './registry.js';
import regiones, { attribution } from './data/chile-regiones.js';

// Códigos ISO 3166-2 ("CL-BI") y un nombre corto que falta.
const ISO = { XV: 'AP', I: 'TA', II: 'AN', III: 'AT', IV: 'CO', V: 'VS', XIII: 'RM', VI: 'LI', VII: 'ML', XVI: 'NB', VIII: 'BI', IX: 'AR', XIV: 'LR', X: 'LL', XI: 'AI', XII: 'MA' };
for (const { properties: p } of regiones.features) p.aliases = [...p.aliases, `CL-${ISO[p.code]}`, ...(p.code === 'XII' ? ['Magallanes y Antártica'] : [])];
registerGeo('chile', regiones, ['chile-regiones', 'regiones']);
export { regiones, attribution };
export default regiones;
