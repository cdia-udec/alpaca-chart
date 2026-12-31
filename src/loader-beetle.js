// El loader de Cantaria: el ciervo volante de la marca con los élitros abiertos
// y las alas batiendo. El cuerpo va del color del texto, así se lee sobre claro
// y oscuro; el magenta, sólo en el borde de los élitros. viewBox de 64.
const WING = 'fill="currentColor" fill-opacity="0.5"';
const LEG = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
export const BEETLE = `<path class="pa-ld-wr" ${WING} d="M37 42.6L49 40L59.5 43L63.4 48.4L61 53.6L52 54.6L43 51L37.6 46.8Z"/>` +
  `<path class="pa-ld-wl" ${WING} d="M27 42.6L15 40L4.5 43L0.6 48.4L3 53.6L12 54.6L21 51L26.4 46.8Z"/>` +
  `<path ${LEG} d="M41 37L50.5 33.5L54 24"/><path ${LEG} d="M23 37L13.5 33.5L10 24"/>` +
  '<path fill="currentColor" fill-opacity="0.72" d="M26.5 40.3L37.5 40.3L39 46.5L36.8 54.5L32 60L27.2 54.5L25 46.5Z"/>' +
  '<g transform="translate(2.6 0) rotate(-110 36.5 41.5)"><path fill="currentColor" d="M33.1 40.3L41.6 40.3L44.4 45.2L43.8 52.4L39.8 58.9L34.6 63L33.1 62.6Z"/><path fill="#dc008d" d="M32 40.3L35.1 40.3L34.5 63L32 63.4Z"/></g>' +
  '<g transform="translate(-2.6 0) rotate(110 27.5 41.5)"><path fill="currentColor" d="M30.9 40.3L22.4 40.3L19.6 45.2L20.2 52.4L24.2 58.9L29.4 63L30.9 62.6Z"/><path fill="#dc008d" d="M32 40.3L28.9 40.3L29.5 63L32 63.4Z"/></g>' +
  '<path fill="currentColor" d="M28 28L36 28L37.6 31.3L42.4 39.2L21.6 39.2L26.4 31.3Z"/>' +
  '<path fill="currentColor" d="M36.8 29L37.6 19L40.4 10.5L38 4L32.6 1L33 5L35.8 10.8L33.5 19L32.9 29Z"/>' +
  '<path fill="currentColor" d="M27.2 29L26.4 19L23.6 10.5L26 4L31.4 1L31 5L28.2 10.8L30.5 19L31.1 29Z"/>';
export const BEETLE_CSS =
  '.pa-ld-wr{transform-origin:37px 43.6px;animation:pa-ld-wr .42s ease-in-out infinite alternate}' +
  '.pa-ld-wl{transform-origin:27px 43.6px;animation:pa-ld-wl .42s ease-in-out infinite alternate}' +
  '@keyframes pa-ld-wr{from{transform:rotate(-13deg)}to{transform:rotate(29deg)}}' +
  '@keyframes pa-ld-wl{from{transform:rotate(13deg)}to{transform:rotate(-29deg)}}' +
  '@media (prefers-reduced-motion:reduce){.pa-ld-wr,.pa-ld-wl{animation:none}}';
