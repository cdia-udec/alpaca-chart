import { esEn } from './i18n.js';
import { isColor, isHex, isRgbFn, parseRgb, gam, unit, toOklab, rgbToHex } from './rgb.js';
// Escalas de color (colormaps) con nombre: todas las de matplotlib, más las
// propias de alpaca-chart y escalas a medida.
//
//   plot({ type: 'heatmap', …, colorScale: 'viridis' })      // secuencial
//   plot({ type: 'choropleth', …, colorScale: 'RdBu_r' })    // divergente, invertida
//   plot({ …, colorScale: ['#FFF7EC', '#7F0000'] })          // propia (2+ colores)
//   plot({ …, colorScale: { colors: [...], reverse: true } })
//   plot({ type: 'bar', …, palette: 'tab10' })               // categórica
//
// Los mapas se muestrearon de matplotlib 3.9 en puntos equiespaciados y se
// interpolan en OKLab (error p99 ≤ 2 ΔE×100 frente al original).
import { PlotError } from './data.js';

export const COLORMAPS = {
  // Perceptually uniform sequential
  viridis: '440154472D7B3B528B2C728E21918C28AE805EC962ADDC30FDE725',
  plasma: '0D08874C02A17E03A8AA2395CC4778E66C5CF89540FDC527F0F921',
  inferno: '0000040B0724210C4A3D096557106E71196E8A226AA32C61BC3754D24644E45A31F1731DF98E09FCAC11F9CB35F2EA69FCFFA4',
  magma: '0000040A08221D114736106B51127C6A1C818326819C2E7FB73779D0416FE75263F56B5CFC8961FEA772FEC488FDE2A3FCFDBF',
  cividis: '00224E002E6A1A386F32436D434E6C535A6D61656F6F70737D7C788C88789B9476ABA072BCAE6CCDBB63DEC958F0D846FEE838',
  // Sequential (ColorBrewer)
  Greys: 'FFFFFFFBFBFBF7F7F7F4F4F4F0F0F0EAEAEAE4E4E4DFDFDFD9D9D9D2D2D2CBCBCBC4C4C4BDBDBDB3B3B3A9A9A99F9F9F9595958D8D8D8484847B7B7B7272726A6A6A6262625A5A5A5151514646463A3A3A2F2F2F2424241B1B1B111111080808000000',
  Purples: 'FCFBFDEFEDF5DADAEBBCBDDC9E9AC8807CBA6950A353268F3F007D',
  Blues: 'F7FBFFDEEBF7C6DBEF9DCAE16AAED64191C62070B408509B08306B',
  Greens: 'F7FCF5E5F5E0C7E9C0A0D99B73C47640AA5D228A44006C2C00441B',
  Oranges: 'FFF5EBFEE6CEFDD0A2FDAE6AFD8C3BF16813D84801A536037F2704',
  Reds: 'FFF5F0FEE0D2FCBBA1FC9272FB694AEE3A2CCA181DA30F1567000D',
  YlOrBr: 'FFFFE5FFF7BCFEE390FEC34FFE9829EB6F14CB4B02983404662506',
  YlOrRd: 'FFFFCCFFEDA0FED976FEB24CFD8C3CFC4D2AE2191CBB0026800026',
  OrRd: 'FFF7ECFEE8C8FDD49EFDBA83FC8C59EF6447D62F1EB200007F0000',
  PuRd: 'F7F4F9E7E1EFD4B9DAC993C7DF64AFE72989CD125697004267001F',
  RdPu: 'FFF7F3FDE0DDFCC5C0FA9EB5F767A1DC3397AD017E79017749006A',
  BuPu: 'F7FCFDE0ECF4BFD3E69EBCDA8C95C68C6AB188409C800F7B4D004B',
  GnBu: 'F7FCF0E0F3DBCCEBC5A7DDB57ACCC44DB2D32A8BBE0867AB084081',
  PuBu: 'FFF7FBECE7F2D0D1E6A5BDDB73A9CF358FC0056FAF04598C023858',
  YlGnBu: 'FFFFD9EDF8B1C6E9B47ECDBB40B5C41D90C0225DA8243392081D58',
  PuBuGn: 'FFF7FBECE2F0D0D1E6A5BDDB66A9CF3590BF028189016B58014636',
  BuGn: 'F7FCFDE5F5F9CCECE698D8C965C2A340AD75228A44006C2C00441B',
  YlGn: 'FFFFE5F7FCB9D9F0A3ACDD8E77C67940AA5C228343006737004529',
  // Sequential (2)
  binary: 'FFFFFFF7F7F7EFEFEFE7E7E7DFDFDFD7D7D7CFCFCFC7C7C7BFBFBFB7B7B7AFAFAFA7A7A79F9F9F9797978F8F8F8787877F7F7F7777776F6F6F6767675F5F5F5757574F4F4F4747473F3F3F3737372F2F2F2727271F1F1F1717170F0F0F070707000000',
  gist_yarg: 'FFFFFFF7F7F7EFEFEFE7E7E7DFDFDFD7D7D7CFCFCFC7C7C7BFBFBFB7B7B7AFAFAFA7A7A79F9F9F9797978F8F8F8787877F7F7F7777776F6F6F6767675F5F5F5757574F4F4F4747473F3F3F3737372F2F2F2727271F1F1F1717170F0F0F070707000000',
  gist_gray: '000000080808101010181818202020282828303030383838404040484848505050585858606060686868707070787878808080888888909090989898A0A0A0A8A8A8B0B0B0B8B8B8C0C0C0C8C8C8D0D0D0D8D8D8E0E0E0E8E8E8F0F0F0F8F8F8FFFFFF',
  gray: '000000080808101010181818202020282828303030383838404040484848505050585858606060686868707070787878808080888888909090989898A0A0A0A8A8A8B0B0B0B8B8B8C0C0C0C8C8C8D0D0D0D8D8D8E0E0E0E8E8E8F0F0F0F8F8F8FFFFFF',
  bone: '00000007070A0E0E1315151D1C1C272323312A2A3A31314438384E3F3F584646614D4D6B5455745B5F7B626882697289707B907785977E8F9E8598A58CA2AC93ACB39AB5BAA1BFC1A9C8C8B4CFCFBFD6D6CADDDDD5E4E4E0EBEBEAF2F2F5F9F9FFFFFF',
  pink: '1E0000402525553434664040744A4A8152528D5A5A976262A16868AB6F6FB47575BC7A7AC38280C68E85CA988ACDA28FD0AC94D4B598D7BD9CDAC5A1DDCDA5E0D5A9E3DCADE6E3B1E9E9B6ECECC1EFEFCBF2F2D5F4F4DEF7F7E7FAFAF0FDFDF8FFFFFF',
  spring: 'FF00FFFF20DFFF40BFFF609FFF807FFFA05FFFC03FFFE01FFFFF00',
  summer: '00806620906640A06660B06680C066A0D066C0E066E0F066FFFF66',
  autumn: 'FF0000FF2000FF4000FF6000FF8000FFA000FFC000FFE000FFFF00',
  winter: '0000FF0020EF0040DF0060CF0080BF00A0AF00C09F00E08F00FF80',
  cool: '00FFFF20DFFF40BFFF609FFF807FFFA05FFFC03FFFE01FFFFF00FF',
  Wistia: 'E4FF7AF2F34AFFE81AFFD20DFFBD00FFAE00FFA000FD8F00FC7F00',
  hot: '0B00005F0000B30000FF0800FF5C00FFB000FFFF07FFFF85FFFFFF',
  afmhot: '000000100000200000300000400000500000600000700000800000901000A02000B03000C04000D05000E06000F07000FF8001FF9011FFA021FFB031FFC041FFD051FFE061FFF071FFFF81FFFF91FFFFA1FFFFB1FFFFC1FFFFD1FFFFE1FFFFF1FFFFFF',
  gist_heat: '0000000C00001800002400003000003C00004800005400006000006C00007800008400009000009C0000A80000B40000C00100CC1100D82100E43100F04100FC5100FF6100FF7100FF8103FF9123FFA143FFB163FFC183FFD1A3FFE1C3FFF1E3FFFFFF',
  copper: '0000000A0604140C081E130C281910311F143B2518452C1C4F3220593824633E286D452C774B308051348A5738945E3C9E6440A86A44B27048BC774CC67D50D08354D98958E3905CED9660F79C64FFA267FFA96BFFAF6FFFB573FFBB77FFC27BFFC77F',
  // Diverging
  PiYG: '8E0152CB3289E897C4FAD6EAF7F7F6D9F0BC9ACD61589B28276419',
  PRGn: '40004B621A6E7F3C8D9568A6AE8BBDC7ABD2DEC9E2EDE2EEF6F7F6E4F2E0CBEAC5ABDDA57EC37F50A65A29844010632B00441B',
  BrBG: '543005774508995D13B97B29CFA256E2C787F1DFB3F6EDD7F4F5F5D7EEEBB4E2DB87D0C558B0A72D8F870C716901554B003C30',
  PuOr: '7F3B08BE630AEF9E3CFED7A2F6F6F7CECDE4988DBE5D37902D004B',
  RdGy: '67001FBB2A34E58368FBCEB7FEFEFED6D6D69F9F9F5A5A5A1A1A1A',
  RdBu: '67001FBB2A34E58368FBCEB7F6F7F7C0DCEB68ABD02870B1053061',
  RdYlBu: 'A50026DE402EF98E52FED485FEFFC0D1ECF48EC2DC4F81BA313695',
  RdYlGn: 'A50026DE402EF98E52FED481FEFFBECBE98284CA662AA054006837',
  Spectral: '9E0142C1274ADD4A4CF06744F98E52FDB567FED481FEEC9FFFFFBEEFF9A6D6EE9BB1DFA386CFA55EB9A93D95B84471B25E4FA2',
  coolwarm: '3B4CC06282EA8DB0FEB9D0F9DDDCDCF5C4ACF4987ADD5F4BB40426',
  bwr: '0000FF4040FF8080FFC0C0FFFFFEFEFFBEBEFF7E7EFF3E3EFF0000',
  seismic: '00004C0000790000A60000D30101FF4141FF8181FFC1C1FFFFFDFDFFBDBDFF7D7DFF3D3DFE0000DE0000BE00009E0000800000',
  // Cyclic
  twilight: 'E2D9E2C4CED495B5C77297C16276BA5E51AD592A8F45135C2F14364A1342741E4F983550B25652C27C63CCA389D8C7BEE2D9E2',
  twilight_shifted: '30143745135C592A8F5E51AD6276BA7297C195B5C7C4CED4E2D9E2D8C7BECCA389C27C63B25652983550741E4F4A13422F1436',
  hsv: 'FF0000FF2F00FF5F00FF8E00FFBD00FFEC00E2FF00B3FF0084FF0055FF0025FF0002FF0C00FF3900FF6800FF9700FFC700FFF600D9FF00AAFF007AFF004BFF001CFF1300FF4300FF7200FFA100FFD000FFFA00F9FF00CFFF00A0FF0071FF0041FF0018',
  // Miscellaneous
  ocean: '0080000068100050200038300020400008500010600028700040800058900070A01288B042A0C072B9D0A2D0E0D2E8F0FFFFFF',
  gist_earth: '0000000502740B15751027771539781B497A20597B25677D2B737E30808034857638896C3B8E623F925843974F4C9C475EA04B6FA4507FA8538CAB5699AF58A7B25BB4B65DB9B260BDAB62C0A465C8A779D1AE8CDAB7A0E3C3B6ECD3CEF5E7E6FDFBFB',
  terrain: '3333992848AE1E5EC41373D90888EE009CF400ACC400BC9401CC6621D36D41D97361DF7981E680A1EC86C1F38DE1F993FEFE98EEE990DED587CEC07FBEAC76AE976D9E83658E6E5C815E5691726CA18781B19B96C1B0ACD1C4C1E1D9D7F1EDECFFFFFF',
  gist_stern: '000000920810F51020CD1830A520407D28505530602D38704040804848905050A05858B06060C06868D07070E07878F08080FD8888DB9090B9989897A0A075A8A853B0B031B8B80FC0C011C8C82FD0D04ED8D86CE0E08AE8E8A8F0F0C6F8F8E5FFFFFF',
  gnuplot: '0000002D00324000624E008E5A01B56501D56F02EC7703FA8004FF8706FA8F08EB960AD39C0EB3A3118CA9165FAF1B2FB52000BA2700C02E00C53600CA3F00CF4900D45400D96000DD6D00E27B00E68A00EB9B00EFAD00F3C000F7D500FBEB00FFFF00',
  gnuplot2: '0000000000200000400000600000800000A00000C00000E00100FF1A00FF3300FF4C00FF6500FF7E00FF970AF5B01AE5C92AD5E23AC5FB4AB5FF5AA5FF6A95FF7A85FF8A75FF9A65FFAA55FFBA45FFCA35FFDA25FFEA15FFFA05FFFF43FFFFA7FFFFFF',
  CMRmap: '0000000A0A201313401D1D602626803026903A26A04326B04D26BF602AAF732D9F87308F9A337EB43668CD3A52E73D3BFF4126F8511CF26112EB7109E68100E69107E6A10DE6B114E6C01CE6CA36E6D34FE6DD69E6E683EDEDA3F3F3C3F9F9E3FFFFFF',
  cubehelix: '0000000C050E150B1D19132D1B1E3B192A4617374D15464E16534C1A6046236A3E3172364477315A7A2F727B328A7A3BA1794AB5795EC57A76CF7E8FD484A9D48DC1D198D4CCA6E4C6B4EEC2C3F2C1D1F3C4DDF2CBE8F0D6F0EFE3F6F0F2FBF6FFFFFF',
  brg: '0000FF4000BF80007FC0003FFE0100BE41007E81003EC10000FF00',
  gist_rainbow: 'FF0029FF0200FF2D00FF5800FF8400FFAF00FFDA00F9FF00CDFF00A2FF0077FF004CFF0020FF0000FF0B00FF3600FF6100FF8C00FFB700FFE200F1FF00C6FF009AFF006FFF0043FF0018FF1400FF3F00FF6B00FF9600FFC200FFED00FFFF00E5FF00BF',
  rainbow: '8000FF6032FE4062FA208EF400B5EB20D5E140ECD460FAC580FFB4A0FAA1C0EB8DE0D377FFB360FF8C49FF5F30FF2F18FF0000',
  jet: '0000800000A40000C80000ED0000FF0020FF0040FF0060FF0080FF00A0FF00C0FF00E0FB16FFE130FFC749FFAD63FF947DFF7A97FF60B1FF46CAFF2CE4FF13FEED00FFD000FFB200FF9400FF7700FF5900FF3B00FF1E00E80000C400009F0000800000',
  turbo: '30123B4040A2466BE34294FF28BCEB18DDC232F2986DFE62A4FC3CCDEC34EECF3AFDAC34FB7E21EB500ED02F05A916017A0403',
  nipy_spectral: '0000004B00557B008C8600974300A20000B10000D1002FDD0078DD008DDD009ECF00A8AF00AA9800A773009D1D00A70000BC0000D20000E70000FC0067FF00C4FC00E4F100F5DF00FFC900FFA900FF6900FF0900EC0000DA0000CF0000CC5C5CCCCCCC',
  gist_ncar: '000080003A35004B370014BC0047FF00B8FF00E0FF00FFE500FBB000FB6806FF1539E50068D50078EF0092FF18B6FF38DBFF20FFF800FFE400FFD004FFBC0DFF8107FF4300FF1D00FF0047FF00D5D615FF9F33FECE62F4EE8DF0F3B3F5F9D8FAFEF8FE',
};
export const QUALITATIVE = {
  Pastel1: 'FBB4AEB3CDE3CCEBC5DECBE4FED9A6FFFFCCE5D8BDFDDAECF2F2F2',
  Pastel2: 'B3E2CDFDCDACCBD5E8F4CAE4E6F5C9FFF2AEF1E2CCCCCCCC',
  Paired: 'A6CEE31F78B4B2DF8A33A02CFB9A99E31A1CFDBF6FFF7F00CAB2D66A3D9AFFFF99B15928',
  Accent: '7FC97FBEAED4FDC086FFFF99386CB0F0027FBF5B17666666',
  Dark2: '1B9E77D95F027570B3E7298A66A61EE6AB02A6761D666666',
  Set1: 'E41A1C377EB84DAF4A984EA3FF7F00FFFF33A65628F781BF999999',
  Set2: '66C2A5FC8D628DA0CBE78AC3A6D854FFD92FE5C494B3B3B3',
  Set3: '8DD3C7FFFFB3BEBADAFB807280B1D3FDB462B3DE69FCCDE5D9D9D9BC80BDCCEBC5FFED6F',
  tab10: '1F77B4FF7F0E2CA02CD627289467BD8C564BE377C27F7F7FBCBD2217BECF',
  tab20: '1F77B4AEC7E8FF7F0EFFBB782CA02C98DF8AD62728FF98969467BDC5B0D58C564BC49C94E377C2F7B6D27F7F7FC7C7C7BCBD22DBDB8D17BECF9EDAE5',
  tab20b: '393B795254A36B6ECF9C9EDE6379398CA252B5CF6BCEDB9C8C6D31BD9E39E7BA52E7CB94843C39AD494AD6616BE7969C7B4173A55194CE6DBDDE9ED6',
  tab20c: '3182BD6BAED69ECAE1C6DBEFE6550DFD8D3CFDAE6BFDD0A231A35474C476A1D99BC7E9C0756BB19E9AC8BCBDDCDADAEB636363969696BDBDBDD9D9D9',
};
// Kind drives defaults: diverging maps center on `mid`; qualitative maps are
// rejected as continuous scales; misc rainbow maps get a lint warning.
const DIVERGING = new Set('PiYG PRGn BrBG PuOr RdGy RdBu RdYlBu RdYlGn Spectral coolwarm bwr seismic'.split(' '));
const CYCLIC = new Set('twilight twilight_shifted hsv'.split(' '));
export const RAINBOW = new Set('jet rainbow gist_rainbow hsv nipy_spectral gist_ncar gist_stern'.split(' '));

// ── Interpolación en OKLab ─────────────────────────────────────────────────
function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return rgbToHex([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam));
}

/** Color en t ∈ [0, 1] a lo largo de `stops` (equiespaciados), en OKLab. */
export function interpolate(stops, t) {
  t = unit(t);
  if (stops.length === 1) return stops[0];
  const p = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(p)), f = p - i;
  const A = toOklab(stops[i]), B = toOklab(stops[i + 1]);
  return fromLab(A.map((v, k) => v + (B[k] - v) * f));
}

/** `n` colores equiespaciados de una escala (incluye ambos extremos). */
export function sample(stops, n) {
  if (n <= 1) return [interpolate(stops, 0.5)];
  return Array.from({ length: n }, (_, i) => interpolate(stops, i / (n - 1)));
}

// Rampas propias, por nombre (las registra theme.js).
let OWN = {};
export const registerScales = (book) => { OWN = book; };
const plain = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/** La entrada propia de un objeto por nombre, sin importar mayúsculas ni tildes. */
export function byName(book, name) {
  if (typeof name !== 'string') return undefined;
  if (Object.hasOwn(book, name)) return book[name];
  const k = plain(name);
  return Object.hasOwn(book, k) ? book[k] : undefined;
}

const LOWER = new Map();
for (const k of [...Object.keys(COLORMAPS), ...Object.keys(QUALITATIVE)]) LOWER.set(k.toLowerCase(), k);
const unpack = (s) => s.match(/.{6}/g).map((h) => '#' + h);
// Nombres CSS comunes en listas de colores (["white", "steelblue"]): antes se
// descartaban en silencio y la escala caía a la por defecto.
const NAMED = {
  black: '#000000', white: '#ffffff', gray: '#808080', grey: '#808080', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9', darkgrey: '#a9a9a9', silver: '#c0c0c0',
  red: '#ff0000', darkred: '#8b0000', crimson: '#dc143c', tomato: '#ff6347', salmon: '#fa8072', pink: '#ffc0cb', maroon: '#800000',
  orange: '#ffa500', darkorange: '#ff8c00', gold: '#ffd700', yellow: '#ffff00', khaki: '#f0e68c', beige: '#f5f5dc', ivory: '#fffff0', wheat: '#f5deb3', brown: '#a52a2a',
  green: '#008000', darkgreen: '#006400', lime: '#00ff00', limegreen: '#32cd32', olive: '#808000', seagreen: '#2e8b57', forestgreen: '#228b22', teal: '#008080',
  cyan: '#00ffff', aqua: '#00ffff', turquoise: '#40e0d0', lightblue: '#add8e6', skyblue: '#87ceeb', steelblue: '#4682b4', blue: '#0000ff', darkblue: '#00008b', navy: '#000080', royalblue: '#4169e1', cornflowerblue: '#6495ed', dodgerblue: '#1e90ff',
  purple: '#800080', indigo: '#4b0082', violet: '#ee82ee', magenta: '#ff00ff', fuchsia: '#ff00ff', orchid: '#da70d6', lavender: '#e6e6fa', plum: '#dda0dd',
};
// `rgb()` / `rgba()` también (sin el alfa): antes se descartaban en silencio y
// la escala caía a la del tema.
const toHex = (c) => {
  if (typeof c !== 'string') return undefined;
  const t = c.trim();
  return isHex(t) ? t : isRgbFn(t) ? rgbToHex(parseRgb(t)) : NAMED[t.toLowerCase()];
};

/** Nombres disponibles, por tipo. */
export function colorScaleNames() {
  const all = Object.keys(COLORMAPS);
  return {
    sequential: all.filter((k) => !DIVERGING.has(k) && !CYCLIC.has(k)),
    diverging: [...DIVERGING],
    cyclic: [...CYCLIC],
    qualitative: Object.keys(QUALITATIVE),
  };
}

/**
 * Resuelve una escala: nombre de matplotlib (insensible a mayúsculas, `_r`
 * invierte), lista de colores u objeto { colors | name, reverse }.
 * Devuelve { name, stops, kind: 'sequential' | 'diverging' | 'cyclic' | 'qualitative' } o null.
 */
export function resolveColorScale(v, mode = 'light') {
  if (!v) return null;
  if (Array.isArray(v)) {
    const stops = v.map(toHex).filter(Boolean);
    return stops.length >= 2 ? { name: 'custom', stops, kind: 'sequential' } : null;
  }
  if (typeof v === 'object') {
    const base = resolveColorScale(v.colors ?? v.name ?? v.scale, mode);
    if (!base) return null;
    const kind = v.diverging === true || v.mid !== undefined ? 'diverging' : base.kind;
    return { ...base, kind, stops: v.reverse ? [...base.stops].reverse() : base.stops };
  }
  let name = String(v).trim();
  let rev = false;
  if (/_r$/i.test(name) && !LOWER.has(name.toLowerCase())) { name = name.slice(0, -2); rev = true; }
  const key = LOWER.get(name.toLowerCase());
  if (!key) {
    // Las rampas de la casa: cada una trae su versión para fondo oscuro.
    const r = byName(OWN, name);
    if (!r) return null;
    const stops = [...(mode === 'dark' ? r.dark : r.light)];
    return { name: name.toLowerCase() + (rev ? '_r' : ''), stops: rev ? stops.reverse() : stops, kind: r.kind || 'sequential', own: true };
  }
  const qual = key in QUALITATIVE;
  const stops = unpack(qual ? QUALITATIVE[key] : COLORMAPS[key]);
  if (rev) stops.reverse();
  return { name: key + (rev ? '_r' : ''), stops, kind: qual ? 'qualitative' : DIVERGING.has(key) ? 'diverging' : CYCLIC.has(key) ? 'cyclic' : 'sequential' };
}

/**
 * Escala por clases: `colorScale: { colors: [...], breaks: [...] }` (o un
 * `name` muestreado en tantas clases como cortes + 1). Un valor cae en la clase
 * i si breaks[i − 1] ≤ v < breaks[i] (con `closed: 'right'`, breaks[i − 1] < v ≤
 * breaks[i]); los cortes repetidos se funden; sin cortes, una sola clase. Devuelve { breaks, colors, cls, color } o
 * null si la escala no trae cortes. Lanza si los cortes y los colores no calzan.
 */
/**
 * `midClass` con los colores divergentes sin el del medio: si
 * `colorScale.colors` trae tantos colores como cortes (uno menos de lo que
 * piden las clases), y el 0 cae dentro de una clase (no es un corte y hay
 * cortes a ambos lados), `midColor` se inserta en la clase que contiene el 0:
 * en la posición k = número de cortes negativos (contando desde abajo; con
 * `reverse`, desde arriba, porque la lista se invierte después). Así una
 * paleta divergente de 6 pasa tal cual con 6 cortes y un neutro en medio.
 * Cualquier otro caso devuelve el spec sin tocar.
 */
export function withMidClass(spec, midColor) {
  const cs = spec.colorScale ?? spec.cmap ?? spec.colormap;
  if (!spec.midClass || !midColor || !cs || typeof cs !== 'object' || Array.isArray(cs) || !Array.isArray(cs.breaks) || !Array.isArray(cs.colors)) return spec;
  const breaks = cs.breaks.map(Number);
  if (cs.colors.length !== breaks.length || breaks.some((b) => !Number.isFinite(b)) || breaks.includes(0) || !(breaks[0] < 0 && breaks[breaks.length - 1] > 0)) return spec;
  const k = breaks.filter((b) => b < 0).length;
  const at = cs.reverse ? breaks.length - k : k;
  const colors = [...cs.colors.slice(0, at), midColor, ...cs.colors.slice(at)];
  const key = spec.colorScale !== undefined ? 'colorScale' : spec.cmap !== undefined ? 'cmap' : 'colormap';
  return { ...spec, [key]: { ...cs, colors } };
}

export function binnedScale(spec) {
  const cs = spec.colorScale ?? spec.cmap ?? spec.colormap;
  if (!cs || typeof cs !== 'object' || Array.isArray(cs) || !Array.isArray(cs.breaks)) return null;
  const L = (es, en) => esEn(spec.locale, es, en);
  let breaks = cs.breaks.map(Number);
  // `breaks: []` es una sola clase (pocos datos para cortar): todo de un color.
  if (breaks.some((b) => !Number.isFinite(b))) throw new PlotError(L('`colorScale.breaks` debe ser una lista de números.', '`colorScale.breaks` must be a list of numbers.'), 'breaks: [-1, 0, 1]');
  for (let i = 1; i < breaks.length; i++) if (breaks[i] < breaks[i - 1]) throw new PlotError(L('`colorScale.breaks` debe ir en orden creciente.', '`colorScale.breaks` must be in ascending order.'), `breaks: [${[...new Set(breaks)].sort((a, b) => a - b).join(', ')}]`);
  if (cs.closed !== undefined && cs.closed !== 'left' && cs.closed !== 'right') throw new PlotError(L('`colorScale.closed` es "left" (un valor igual a un corte va a la clase de arriba) o "right" (a la de abajo).', '`colorScale.closed` is "left" (a value equal to a break goes to the class above) or "right" (to the one below).'), 'closed: "right"');
  let colors;
  if (Array.isArray(cs.colors)) {
    colors = cs.colors.map(String);
    const bad = colors.find((c) => !isColor(c));
    if (bad !== undefined) throw new PlotError(L(`"${bad.slice(0, 40)}" no es un color.`, `"${bad.slice(0, 40)}" is not a color.`), L('Usa hex ("#1f77b4"), rgb()/hsl() o un nombre CSS.', 'Use hex ("#1f77b4"), rgb()/hsl() or a CSS name.'));
    if (colors.length !== breaks.length + 1) throw new PlotError(L(`Con ${breaks.length} cortes van ${breaks.length + 1} colores (hay ${colors.length}).`, `${breaks.length} breaks need ${breaks.length + 1} colors (got ${colors.length}).`), 'colors.length = breaks.length + 1');
  } else {
    const base = resolveColorScale(cs.name ?? 'Blues');
    if (!base) throw new PlotError(L(`Escala "${cs.name}" desconocida.`, `Unknown scale "${cs.name}".`), 'colorScale: { name: "Blues", breaks: [...] }');
    colors = sample(base.stops, breaks.length + 1);
  }
  if (cs.reverse) colors = [...colors].reverse();
  // Cortes repetidos (cuantiles de datos con empates): la clase entre dos
  // cortes iguales no puede tener valores; se funden y su color se va.
  if (breaks.some((b, i) => i > 0 && b === breaks[i - 1])) {
    const keep = breaks.map((b, i) => i === 0 || b !== breaks[i - 1]);
    colors = colors.filter((_, i) => i >= breaks.length || keep[i]); // la clase i va de breaks[i − 1] a breaks[i]
    breaks = breaks.filter((_, i) => keep[i]);
  }
  // `closed`: 'left' (por omisión) → breaks[i − 1] ≤ v < breaks[i]; 'right' →
  // breaks[i − 1] < v ≤ breaks[i] (un valor igual a un corte, en la clase de abajo).
  const cls = cs.closed === 'right'
    ? (v) => { let i = 0; while (i < breaks.length && v > breaks[i]) i++; return i; }
    : (v) => { let i = 0; while (i < breaks.length && v >= breaks[i]) i++; return i; };
  return { breaks, colors, cls, color: (v) => colors[cls(v)], closed: cs.closed === 'right' ? 'right' : 'left' };
}
