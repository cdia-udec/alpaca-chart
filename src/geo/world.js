// Registra los países del mundo (Natural Earth 1:110m) como 'world' (alias 'mundo').
import { registerGeo } from './registry.js';
import world, { attribution } from './data/world.js';

// Nombres con que otras fuentes (ONU, Banco Mundial, OCDE, prensa) llaman a un país.
const ALIASES = {
  ARE: ['EAU', 'UAE'], BHS: ['Bahamas, The'], BOL: ['Bolivia (Plurinational State of)', 'Estado Plurinacional de Bolivia'], BRN: ['Brunei Darussalam'],
  COD: ['DRC', 'RDC', 'Congo, Dem. Rep.', 'Congo, Democratic Republic of the'], COG: ['Congo, Rep.'], DOM: ['Rep. Dominicana'], EGY: ['Egypt, Arab Rep.'],
  GMB: ['Gambia, The'], IRN: ['Iran (Islamic Republic of)', 'Iran, Islamic Rep.', 'Islamic Republic of Iran'], KGZ: ['Kyrgyz Republic'],
  KOR: ['Korea', 'Korea, Rep.', 'Korea, Republic of', 'República de Corea', 'Republic of Korea'], PRK: ["Korea, Dem. People's Rep.", "Democratic People's Republic of Korea"],
  LAO: ['Lao PDR', "Lao People's Democratic Republic"], MDA: ['Republic of Moldova', 'República de Moldova'], NLD: ['Países Bajos (Reino de los)', 'Netherlands (Kingdom of the)'],
  NZL: ['Nueva Zelandia'], PSE: ['West Bank and Gaza', 'State of Palestine', 'Estado de Palestina'], SOM: ['Somalia, Fed. Rep.'], SVK: ['Slovak Republic'],
  SYR: ['Syrian Arab Republic', 'República Árabe Siria'], TLS: ['East Timor'], TUR: ['Türkiye'], TWN: ['Taiwan, China', 'Chinese Taipei'],
  TZA: ['Tanzania, United Republic of', 'United Republic of Tanzania', 'República Unida de Tanzanía'], VEN: ['Venezuela, RB', 'Venezuela (Bolivarian Republic of)'], YEM: ['Yemen, Rep.'],
};
for (const { properties: p } of world.features) if (ALIASES[p.iso3]) p.aliases = [...(p.aliases || []), ...ALIASES[p.iso3]];
registerGeo('world', world, ['mundo', 'countries', 'paises', 'países']);
export { world, attribution };
export default world;
