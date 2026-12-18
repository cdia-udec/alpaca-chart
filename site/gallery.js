// Galería: filtra las miniaturas por sección o por texto. Los gráficos en vivo
// están en la página de cada ejemplo; aquí sólo hay imágenes estáticas.
(function () {
  var chips = [].slice.call(document.querySelectorAll('.chips .chip'));
  var input = document.querySelector('.search input');
  var secs = [].slice.call(document.querySelectorAll('.g-sec'));
  var empty = document.querySelector('.empty');
  var current = 'all';
  function norm(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function filter() {
    var q = norm(input.value.trim());
    var total = 0;
    secs.forEach(function (sec) {
      var okSec = current === 'all' || sec.id === current;
      var n = 0;
      sec.querySelectorAll('.tcard').forEach(function (c) {
        var ok = okSec && (!q || norm(c.getAttribute('data-search')).indexOf(q) >= 0);
        c.hidden = !ok;
        if (ok) n++;
      });
      sec.hidden = n === 0;
      total += n;
    });
    empty.hidden = total > 0;
  }
  function pick(id) {
    current = id;
    chips.forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-sec') === id ? 'true' : 'false'); });
    filter();
  }
  chips.forEach(function (ch) {
    ch.addEventListener('click', function () {
      pick(ch.getAttribute('data-sec'));
      try { history.replaceState(null, '', current === 'all' ? location.pathname : '#' + current); } catch (e) {}
      var top = document.querySelector('.g-tools');
      if (top && window.scrollY > top.offsetTop) window.scrollTo({ top: top.offsetTop - 60, behavior: 'smooth' });
    });
  });
  // examples/#sec-mapas abre con esa sección elegida.
  var h = location.hash.slice(1);
  if (h && chips.some(function (c) { return c.getAttribute('data-sec') === h; })) pick(h);
  input.addEventListener('input', filter);
  window.addEventListener('keydown', function (e) {
    if (e.key === '/' && document.activeElement !== input && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
  });
})();
