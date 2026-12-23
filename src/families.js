// Familias de paletas: alternativas que combinan entre sí, de sobrias (arcilla,
// nordico, tinta, hielo) a vivas (fiesta, joya). Ocho colores por
// familia (más allá, gris), con su versión para fondo claro y para fondo
// oscuro, y rampas a juego.
//
//   plot({ ...spec, palette: 'nordico' })                     // una familia
//   plot({ ...spec, palettes: ['alpaca', 'arcilla', 'tinta'] })  // alternativas en un SVG
//
// Validadas con validatePalette() en su orden: banda de luminosidad,
// separación para daltonismo entre vecinos y entre los tres primeros, visión
// normal (ΔE ≥ 15) y, en oscuro, 3:1 contra el fondo. Las que traen
// `minChroma` son apagadas a propósito. Claro y oscuro comparten tonos y
// orden. El ORDEN es parte de la seguridad: no lo cambies sin volver a validar
// (test/theme.test.js lo comprueba).

export const MUTED_CHROMA = 0.04;

export const FAMILIES = {
  arcilla: {
    label: { es: 'Arcilla', en: 'Clay' },
    minChroma: MUTED_CHROMA,
    // arcilla, oliva clara, vino, cielo gris, avena, pino gris, ciruela gris, mostaza
    colors: ['#A6603C', '#859C7B', '#6C4953', '#649CC2', '#D6A57E', '#526344', '#816E99', '#AB9117'],
    dark: ['#C35100', '#71A378', '#9A6667', '#589EC3', '#A88344', '#3A7F75', '#927CAE', '#D67660'],
    sequential: ['#FEF0EB', '#FCD4C6', '#E7B3A2', '#CA927F', '#A97563', '#845A4C', '#5F4339', '#362B27'],
    sequentialDark: ['#2B1A14', '#4A291D', '#6B3C2C', '#8A5340', '#A9705C', '#C69482', '#DFBBAE', '#F1E1DB'],
    diverging: ['#632A15', '#986250', '#D6B6AB', '#ECEBE6', '#AEC1CB', '#628698', '#295366'],
    divergingDark: ['#FDC1AC', '#E29276', '#BA6B4F', '#5C646D', '#268FB8', '#5BB5DF', '#9EDBF9'],
  },
  nordico: {
    label: { es: 'Nórdico', en: 'Nordic' },
    minChroma: MUTED_CHROMA,
    // azul nórdico, rosa seco, pino claro, gris azulado, mostaza suave, violeta gris, ladrillo, musgo
    colors: ['#345481', '#B78C8C', '#3A725E', '#96B1D3', '#D2A863', '#72679B', '#A75B3E', '#7B9D66'],
    dark: ['#4876B5', '#B0898C', '#5F7C56', '#689CBB', '#A06C07', '#8E7CB4', '#B8594C', '#8D9D4F'],
    sequential: ['#EBF6F9', '#BADAE2', '#93BDBF', '#70A09C', '#528376', '#396555', '#264838', '#172C21'],
    sequentialDark: ['#3B6459', '#497970', '#5B8E87', '#70A29F', '#88B7B8', '#A2CBD0', '#C2DEE5', '#E3F1F6'],
    diverging: ['#213E63', '#597396', '#B0BFD3', '#ECEBE6', '#CABCA4', '#967C50', '#64470C'],
    divergingDark: ['#B0D4FF', '#7BACEB', '#5485C4', '#5C646D', '#A67B28', '#CCA258', '#EBCC99'],
  },
  tinta: {
    label: { es: 'Tinta', en: 'Ink' },
    minChroma: MUTED_CHROMA,
    // tinta, tinta clara, óxido suave, ámbar, tinta media, salvia, ciruela, ocre
    colors: ['#39508A', '#929EBA', '#844B40', '#DDA271', '#5E75A7', '#6AA388', '#73547E', '#907227'],
    dark: ['#3970D7', '#7F98AE', '#A85F61', '#C78500', '#6B739B', '#3CA07F', '#9A76C0', '#827730'],
    sequential: ['#EFF4FE', '#D0DEFD', '#AEC1E8', '#8DA1CC', '#7083AB', '#576686', '#404A60', '#292E37'],
    sequentialDark: ['#191F2C', '#26324C', '#394A6E', '#4F628D', '#6B80AB', '#8FA2C8', '#B7C4E0', '#DFE5F1'],
    diverging: ['#283B67', '#5E719A', '#B2BED6', '#ECEBE6', '#D0B9A7', '#9F7756', '#6D4119'],
    divergingDark: ['#BCD0FF', '#8DA7EC', '#6780C5', '#5C646D', '#B5703D', '#DC9767', '#F8C5A2'],
  },
  fiesta: {
    label: { es: 'Fiesta', en: 'Fiesta' },
    // violeta, ámbar, menta, naranja, azul, pistacho, ladrillo, turquesa
    colors: ['#6C3EBD', '#E99B08', '#00A57F', '#D94100', '#2877D0', '#9EB85B', '#A8321E', '#43B5CD'],
    dark: ['#855AE7', '#C68500', '#2D9A70', '#DA3600', '#528BF3', '#8C9C47', '#AC5E58', '#00A8B7'],
    sequential: ['#FAF4DD', '#FAD28A', '#F6A651', '#E87937', '#CC4E2D', '#A23232', '#75202F', '#491123'],
    sequentialDark: ['#9C2A2B', '#BD3B27', '#D7551D', '#E7761A', '#F1982C', '#F6B94D', '#F6D78A', '#FAF1C4'],
    diverging: ['#41267B', '#7B5BCC', '#BBAEF1', '#ECEFEF', '#E5AA83', '#B05A01', '#5E2C00'],
    divergingDark: ['#D2C8FF', '#AE95FE', '#876CD6', '#5C646D', '#C06616', '#EE8E45', '#FFC299'],
  },
  tierra: {
    label: { es: 'Tierra', en: 'Earth' },
    minChroma: MUTED_CHROMA,
    // arcilla quemada, ocre, oliva, rosa barro, laguna, cacao, cielo polvo, ciruela
    colors: ['#9B2704', '#DAA623', '#677A35', '#AF8B7C', '#007B79', '#67483D', '#7EAABD', '#71527E'],
    dark: ['#D14209', '#C18900', '#5A7D4B', '#AD8C83', '#427B91', '#A36534', '#56A1B1', '#856BAC'],
    sequential: ['#F8F1E5', '#EBD1A2', '#D4B163', '#AE943E', '#837A30', '#5D6025', '#3E441D', '#232A11'],
    sequentialDark: ['#576129', '#707431', '#8E8638', '#AD9842', '#CBAB55', '#E3C077', '#F0D6A7', '#FAEDD5'],
    diverging: ['#004642', '#2A847E', '#96C3BF', '#ECEFEF', '#E3AA93', '#B25630', '#672301'],
    divergingDark: ['#A6DED8', '#6ABAB2', '#42918A', '#5C646D', '#BE6643', '#EB8D69', '#FEC1A9'],
  },
  bosque: {
    label: { es: 'Bosque', en: 'Forest' },
    minChroma: MUTED_CHROMA,
    // pino, polen, corteza, musgo, violeta silvestre, helecho, piel, río
    colors: ['#416A4D', '#D9A517', '#A34102', '#69A038', '#6B4A85', '#3FA1A0', '#CD8364', '#346F94'],
    dark: ['#547D63', '#B49006', '#C84B1F', '#07B071', '#8A68A7', '#5D9D97', '#B87853', '#5587C3'],
    sequential: ['#F3F3E9', '#CFDCAD', '#A4C280', '#76A75D', '#4C8947', '#276B37', '#104C29', '#002F1A'],
    sequentialDark: ['#196944', '#397E4A', '#58914F', '#79A55B', '#99B86A', '#B8CA85', '#D4DDA7', '#EEF0CB'],
    diverging: ['#004921', '#358751', '#9AC6A4', '#ECEFEF', '#C4AFD9', '#8662A6', '#492D5F'],
    divergingDark: ['#ABE1B8', '#71BD87', '#4A9461', '#5C646D', '#9370B1', '#BC97DC', '#DFC4F8'],
  },
  joya: {
    label: { es: 'Joya', en: 'Jewel' },
    // amatista, topacio, esmeralda, granate, zafiro, peridoto, turquesa, cornalina
    colors: ['#5A3B9C', '#CC9110', '#00866F', '#9F2A28', '#4665B8', '#747C00', '#3EB2C2', '#D77857'],
    dark: ['#875BD5', '#BF8902', '#39A082', '#BD5446', '#7788DA', '#6C7B05', '#1AA5C4', '#D77655'],
    sequential: ['#EAF5F2', '#ACE2D4', '#76C8B3', '#40AC93', '#0D8C73', '#036B57', '#004C3C', '#002F23'],
    sequentialDark: ['#036954', '#157F68', '#24967D', '#43AB93', '#5DC1A9', '#84D4C0', '#AAE5D6', '#CFF7ED'],
    diverging: ['#004738', '#02896D', '#90C7B4', '#ECEFEF', '#BFAFE5', '#7F60B9', '#442B6D'],
    divergingDark: ['#9DE2CB', '#59BFA2', '#2D957B', '#5C646D', '#8B6FC3', '#B396F0', '#D7C7FE'],
  },
  pastel: {
    label: { es: 'Pastel', en: 'Pastel' },
    minChroma: MUTED_CHROMA,
    // coral, azul lavanda, salvia, mantequilla, lila, pizarra, pistacho, cacao rosa
    colors: ['#E46F51', '#6795E0', '#60C09D', '#DCA102', '#BDA1EB', '#73999A', '#A2B858', '#9B685F'],
    dark: ['#B35953', '#6970BB', '#34A993', '#BB8C22', '#A583C7', '#3F8094', '#69801A', '#A78077'],
    sequential: ['#F5F0F8', '#DDCBF3', '#BEA9E2', '#9D88CC', '#7B6BAE', '#5B518B', '#3E3964', '#242240'],
    sequentialDark: ['#555287', '#6C639F', '#8574B7', '#9E89CA', '#B89DDE', '#CEB4EB', '#E3CDF6', '#F5E6FF'],
    diverging: ['#323667', '#666DB1', '#AFB6E0', '#ECEFEF', '#DFAAA3', '#AC594F', '#622620'],
    divergingDark: ['#C6CDFE', '#9AA3E8', '#747BBC', '#5C646D', '#B7685F', '#E48F84', '#FFBFB6'],
  },
  costa: {
    label: { es: 'Costa', en: 'Coast' },
    minChroma: MUTED_CHROMA,
    // mar, coral, espuma, arena, noche, junco, jacaranda, ladrillo
    colors: ['#1A7B84', '#CD4C0D', '#67BAAD', '#E2A14B', '#32517D', '#979468', '#848DCF', '#8A4734'],
    dark: ['#027F96', '#CC462B', '#00AD91', '#B98C35', '#6790C0', '#83733F', '#796DB7', '#B57466'],
    sequential: ['#ECF5F1', '#B1E0D4', '#7CC5BD', '#46A8A8', '#1C8891', '#006775', '#004957', '#002C38'],
    sequentialDark: ['#1A6378', '#207A89', '#2D9198', '#4AA7A5', '#67BDB2', '#8CD1C0', '#B3E3D2', '#D7F5E7'],
    diverging: ['#02444D', '#0D8393', '#91C3CC', '#ECEFEF', '#E6A897', '#B65237', '#691F09'],
    divergingDark: ['#9FDDE9', '#5DB9C9', '#32909F', '#5C646D', '#C16349', '#EF8A6E', '#FEC0AF'],
  },
  ocaso: {
    label: { es: 'Ocaso', en: 'Sunset' },
    minChroma: MUTED_CHROMA,
    // crepúsculo, sol, brasa, lavanda, madera, durazno, azul tarde, oliva
    colors: ['#5D418A', '#F09C21', '#A21E09', '#A98BCB', '#89603C', '#D87D6D', '#3D6698', '#8D9840'],
    dark: ['#8758E0', '#B98B4B', '#D33E18', '#A187BC', '#8F6D51', '#E96910', '#4878B6', '#759F6B'],
    sequential: ['#FEF2DF', '#FDCB9E', '#EEA07C', '#D37A71', '#AE5B6F', '#85436F', '#582F65', '#2F1C4F'],
    sequentialDark: ['#624991', '#865A99', '#AB6896', '#C97986', '#E3917E', '#F9AC7E', '#FCCD9B', '#FEEDC9'],
    diverging: ['#472A6B', '#845EB6', '#C2AEE3', '#ECEFEF', '#DEAF82', '#A66200', '#583100'],
    divergingDark: ['#DBC5FE', '#B995ED', '#906DC1', '#5C646D', '#B76E0D', '#E39641', '#FEC48C'],
  },
  cobre: {
    label: { es: 'Cobre', en: 'Copper' },
    minChroma: MUTED_CHROMA,
    // cobre, arena, cacao, cobre rosa, bronce y, desde la 6.ª, pátina, acero y salvia
    colors: ['#B55D46', '#D4A84F', '#753F35', '#DA7F61', '#835F12', '#3D9FA3', '#4A6987', '#7F9F6B'],
    dark: ['#E44D00', '#999679', '#B6565A', '#CA8400', '#836E84', '#55985D', '#8A85BD', '#928028'],
    sequential: ['#F8F1EA', '#EECDB0', '#DBA983', '#C3865B', '#A46640', '#824A2C', '#5D321E', '#3B1D11'],
    sequentialDark: ['#7F4934', '#965C3F', '#AE704A', '#C2875C', '#D69E70', '#E4B78D', '#F1D0AE', '#FFE9D1'],
    diverging: ['#2B3E4F', '#5D788F', '#ABBBCA', '#ECEFEF', '#DDAD94', '#A95E2F', '#612A00'],
    divergingDark: ['#A8D7FF', '#6EB0E7', '#4389C1', '#5C646D', '#B76E43', '#DF956C', '#FAC3A5'],
  },
  // La paleta de fábrica anterior, para quien la quiera de vuelta.
  hielo: {
    label: { es: 'Hielo', en: 'Ice' },
    minChroma: MUTED_CHROMA,
    colors: ['#2E5297', '#7BB7DA', '#1D777B', '#9D99C2', '#435A73', '#50AC90', '#A5664C', '#715CA6'],
    dark: ['#416FD9', '#57A0BC', '#32825E', '#A184D0', '#55798C', '#B68D45', '#7C70C8', '#B0695A'],
    sequential: ['#EAF4FA', '#AEDCFB', '#7FBDED', '#579DDA', '#3E7BBA', '#2C5C96', '#20406C', '#132645'],
    sequentialDark: ['#1E5A96', '#306EAB', '#4684BF', '#5D99D0', '#78AFE0', '#94C5EE', '#B4DAFA', '#D5EFFF'],
    diverging: ['#082959', '#3F6AA3', '#97BAD9', '#ECEFEF', '#E3B9A0', '#B86E4B', '#7A3A1F'],
    divergingDark: ['#9ECEFF', '#6FA7EE', '#5985BE', '#5C646D', '#B2714F', '#DF8E63', '#FEB894'],
  },
};

// Rampas sueltas por modo (en oscuro van de oscuro a claro).
export const RAMPS = {
  laguna: { light: ['#F6F3E3', '#C7DFB2', '#86C8A7', '#50AAA0', '#248A98', '#14688C', '#0E4773', '#062856'],
    dark: ['#2B5C8C', '#1F7799', '#22929F', '#3DAAA1', '#69C19E', '#9AD49A', '#CCE3A7', '#F6F3C5'] },
  verde: { light: ['#EEF5EB', '#BEE2B6', '#8CC88A', '#5BAD67', '#2E8D4D', '#006E39', '#014D2A', '#002F1A'],
    dark: ['#016B41', '#22814B', '#3E9756', '#5EAB66', '#7CC177', '#9ED393', '#BFE4B1', '#DDF6D1'] },
  ciruela: { light: ['#F7EFF9', '#E8C7F6', '#CFA2E6', '#B37ED0', '#915FB1', '#70458D', '#4F3066', '#301B41'],
    dark: ['#6B4688', '#8257A1', '#9B69BA', '#B37FCF', '#CB95E4', '#DDAFF0', '#EECAFB', '#F9E5FF'] },
  terracota: { light: ['#FBF0E8', '#FDC9AB', '#EEA17A', '#D97B51', '#B85936', '#933E24', '#69291A', '#43160E'],
    dark: ['#8D3E30', '#A75138', '#C16440', '#D77D51', '#ED9564', '#F8B185', '#FECDAC', '#FEE8D8'] },
  miel: { light: ['#F6F2E7', '#EDD39F', '#DEAE62', '#CA8921', '#AA6801', '#864C01', '#613200', '#3F1B00'],
    dark: ['#894401', '#9F5901', '#B37006', '#C68823', '#D7A23F', '#E2BB6B', '#EDD497', '#FAECC2'] },
  oliva: { light: ['#F2F3EA', '#D4DAAC', '#B3BE7A', '#92A04C', '#72812B', '#546313', '#3A460B', '#222B04'],
    dark: ['#51611E', '#65752A', '#7B8A37', '#929F4E', '#AAB464', '#C0C885', '#D7DCAA', '#EDF1CD'] },
  gris: { light: ['#F1F2F3', '#CED2D7', '#ADB3BA', '#8E959D', '#70777F', '#555B62', '#3C4045', '#24272A'],
    dark: ['#555A60', '#676E74', '#7B8289', '#8F969E', '#A4ABB3', '#BBC1C8', '#D2D7DC', '#EAEDF1'] },
};
export const DIVERGING_RAMPS = {
  'laguna-terracota': { light: ['#024644', '#1C8582', '#93C4C1', '#ECEFEF', '#E5A992', '#B4542C', '#682200'],
    dark: ['#A2DEDB', '#63BAB7', '#3A928E', '#5C646D', '#C06540', '#ED8C65', '#FFC0A8'] },
  'verde-ciruela': { light: ['#00491E', '#36884D', '#9AC6A2', '#ECEFEF', '#C9ACDC', '#8E5BAC', '#4E2863'],
    dark: ['#AAE1B5', '#71BE82', '#4A945D', '#5C646D', '#9A6BB6', '#C491E2', '#E5C0FC'] },
  'ciruela-miel': { light: ['#4B2966', '#8A5DAF', '#C6ADDF', '#ECEFEF', '#D4B385', '#9C6900', '#533500'],
    dark: ['#E1C2FF', '#BF93E6', '#966CBA', '#5C646D', '#AA761D', '#D59E4A', '#F3C991'] },
  'oliva-violeta': { light: ['#384100', '#6F7D21', '#B5BF8F', '#ECEFEF', '#B9B0E7', '#7763BD', '#3F2D70'],
    dark: ['#CCD99D', '#A3B35F', '#7C8A39', '#5C646D', '#8472C7', '#AB99F4', '#D1C9FE'] },
  'gris-terracota': { light: ['#353D45', '#6B7682', '#B3BAC1', '#ECEFEF', '#E8A790', '#B95027', '#6A1F00'],
    dark: ['#C9D2DB', '#9FABB7', '#78838E', '#5C646D', '#C4613D', '#F28863', '#FEC1AB'] },
};
